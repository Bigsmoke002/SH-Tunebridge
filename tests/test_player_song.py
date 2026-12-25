"""Kennt kein Dienst den Song, weiß es oft der Player: „Übernehmen“ nach „Nichts erkannt“ und in der Liste „Nicht erkannt“.
Vor dem Klick schlägt die App damit nichts nach. Ohne Netz, ohne echte Daten."""
import shutil
import time
import wave

import numpy as np
import pytest
from fastapi.testclient import TestClient

from test_soundcloud import PEACE, SDP, api, others, web        # noqa: F401 – Fixtures: Dienste und SoundCloud ohne Netz

from tunebridge import consent, linkimport, outbox, store
from tunebridge.recognize import engines, players, variants
from tunebridge.web import app as webapp

PLAYING = {"player": "firefox", "status": "Playing", "title": "SDP (MOORG BOOTLEG)", "artist": "miamoorg", "album": "",
           "url": SDP + "?utm_source=clipboard&si=0123abcd", "length_s": 111.0, "position_s": 30.0, "trackid": "/org/x"}


@pytest.fixture
def pc(monkeypatch, tmp_path, web):        # noqa: F811
    """Der PC beim Erkennen: Shazam kennt den Song nicht. playing: was der Player meldet, asked: Anfragen an Shazam."""
    p = tmp_path / "a.wav"
    with wave.open(str(p), "wb") as w:
        w.setnchannels(1), w.setsampwidth(2), w.setframerate(11025)
        w.writeframes((np.random.default_rng(3).normal(0, 6000, 11025 * 6)).astype("<i2").tobytes())

    class Pc:
        playing: dict | None = dict(PLAYING)
        looked = 0
        asked = 0
        seen = web
        client = TestClient(webapp.app)

        def listen(self, **kw):
            return self.client.post("/api/listen", json={"seconds": 5, **kw}).json()

        def take(self, offer):
            return self.client.post("/api/listen/take", json={"id": offer["id"]})

        def misses(self):
            return self.client.get("/api/misses").json()["items"]
    pc = Pc()

    async def shazam(wav, which):
        pc.asked += 1
        return engines.Result(None, 0, [], {})

    def current():
        pc.looked += 1
        return pc.playing
    monkeypatch.setattr(webapp.capture, "record", lambda src, sec: shutil.copy(p, tmp_path / "rec.wav"))
    monkeypatch.setattr(webapp, "recognize", shazam)
    monkeypatch.setattr(webapp, "_prefs", lambda: {**webapp._PREF_DEFAULTS, "mic_ack": True})
    monkeypatch.setattr(variants, "find", None)
    monkeypatch.setattr(players, "current", current)
    webapp._OFFER.clear()
    return pc


def history():
    return [(r["track"]["title"], r["track"]["genre"], r["engine"]) for r in store.history()]


def test_nothing_is_looked_up_before_the_click(pc, api, others):        # noqa: F811
    r = pc.listen()
    assert not r["found"] and (r["player"]["artist"], r["player"]["title"]) == ("miamoorg", "SDP (MOORG BOOTLEG)")
    assert api.calls == [] and others.asked == [] and pc.seen == [] and history() == []
    assert [m["take"] for m in pc.misses()] == [True]


def test_click_puts_the_song_into_the_history(pc, api):        # noqa: F811
    api.song(SDP, "SDP (MOORG BOOTLEG)", "Dubstep", "riddim")
    pc.listen()
    r = pc.take(pc.listen()["player"]).json()                    # zweimal gehört, einmal übernommen
    assert r["found"] and (r["track"]["genre"], r["track"]["subgenre"]) == ("Dubstep", "Riddim")
    assert r["track"]["ids"] == {"soundcloud": SDP} and r["extra"]["engines"] == ["player"]
    assert history() == [("SDP (MOORG BOOTLEG)", "Dubstep", "player")] and pc.misses() == []


def test_next_time_the_app_knows_the_song_itself(pc):
    """Auch wenn kein Player mehr sagt, was läuft: Die Stelle ist lokal gemerkt."""
    pc.take(pc.listen()["player"])
    pc.playing, before = None, pc.asked
    r = pc.listen()
    assert r["found"] and r["local"] and r["track"]["title"] == "SDP (MOORG BOOTLEG)" and pc.asked == before
    pc.client.post(f"/api/recognition/{r['id']}/verdict", json={"ok": False})           # „Falsch erkannt“ vergisst sie wieder
    assert not pc.listen()["found"]


@pytest.mark.parametrize("playing, offered", [
    ({"artist": "", "title": "Flourish Core - IfoundPeace"}, ("Flourish Core", "IfoundPeace")),      # Künstler steht im Titel
    ({"length_s": None}, ("miamoorg", "SDP (MOORG BOOTLEG)")),
    ({"artist": ""}, None), ({"title": ""}, None),
    ({"length_s": 5312.0, "title": "Riddim Mix 2026"}, None),                    # im Mix sagt der Titel nicht, welcher Song läuft
])
def test_offer_only_for_a_single_song_with_artist(pc, playing, offered):
    pc.playing = {**PLAYING, **playing}
    offer = pc.listen()["player"]
    assert (offer and (offer["artist"], offer["title"])) == offered and [m["take"] for m in pc.misses()] == [bool(offered)]


def test_no_player_no_offer(pc):
    pc.playing = None
    assert pc.listen()["player"] is None and not pc.misses()[0]["take"]


def test_microphone_does_not_look_at_the_player(pc):
    assert pc.listen(mode="mic", source="mic")["player"] is None and pc.looked == 0


def test_needs_consent(pc):
    consent.save({"privacy": True, "local": {"player": False}})
    assert pc.listen()["player"] is None and pc.looked == 0
    consent.save({"local": {"player": True, "misses": False}})
    listed = len(store.misses())
    offer = pc.listen()["player"]                                # die Liste ist aus, das Angebot steht nur im Arbeitsspeicher
    assert offer and pc.take(offer).json()["found"] and len(store.misses()) == listed


def test_old_offer_and_second_click(pc):
    old = pc.listen()["player"]
    new = pc.listen()["player"]
    assert pc.take(old).status_code == 409 and history() == []
    assert pc.take(new).status_code == 200 and pc.take(new).status_code == 409 and len(history()) == 1


# ------------------------------------------------------------------ Von welcher Seite läuft der Song?
def test_song_played_from_the_likes(pc, api):        # noqa: F811
    """Der Browser nennt die Adresse der Seite, nicht die des Songs. SoundCloud weiß ohnehin, was dort läuft – dort sucht die App."""
    api.song(SDP, "SDP (MOORG BOOTLEG)", "Dubstep")
    api.song("https://soundcloud.com/wer/sdp", "SDP (MOORG BOOTLEG)", "House")        # Reupload von jemand anderem
    api.search = True
    pc.playing = {**PLAYING, "url": "https://soundcloud.com/you/likes"}
    r = pc.take(pc.listen()["player"]).json()
    assert r["track"]["ids"] == {"soundcloud": SDP} and r["track"]["genre"] == "Dubstep"


@pytest.mark.parametrize("url", ["https://soundcloud.com/you/likes", "https://soundcloud.com/discover", PEACE, "https://example.org/x", ""])
def test_without_a_fitting_address_the_player_is_enough(pc, url):
    pc.playing = {**PLAYING, "url": url}
    r = pc.take(pc.listen()["player"]).json()
    assert (r["track"]["title"], r["track"]["artists"], r["track"]["ids"]) == ("SDP (MOORG BOOTLEG)", ["miamoorg"], {})


def test_asks_only_the_site_the_song_comes_from(pc, api):        # noqa: F811
    """Läuft er auf YouTube, geht SoundCloud das nichts an."""
    pc.playing = {**PLAYING, "url": "https://music.youtube.com/playlist?list=LM"}
    assert pc.take(pc.listen()["player"]).json()["found"] and api.calls == []


# ------------------------------------------------------------------ Liste „Nicht erkannt“
def test_take_from_the_list_keeps_the_time(pc, api):        # noqa: F811
    """Mix-Tracklists ordnen nach der Zeit: Der Song kommt dorthin, wo er lief."""
    api.song(SDP, "SDP (MOORG BOOTLEG)", "Dubstep")
    pc.listen()
    with store._conn() as c:
        c.execute("UPDATE misses SET ts=?", (heard := time.time() - 3 * 86400,))
    mid = pc.misses()[0]["id"]
    assert pc.client.post(f"/api/misses/{mid}/take").json()["track"]["genre"] == "Dubstep"
    assert store.history()[0]["ts"] == heard and pc.misses() == []
    assert pc.client.post(f"/api/misses/{mid}/take").status_code == 404


def test_song_without_genre_stays_on_the_list(pc):
    pc.take(pc.listen()["player"])
    m = pc.misses()
    assert [(x["kind"], x["song"]["title"], x["take"]) for x in m] == [("genre", "SDP (MOORG BOOTLEG)", False)]
    assert pc.client.post(f"/api/misses/{m[0]['id']}/take").status_code == 404


def test_entry_without_player_cannot_be_taken(pc):
    pc.playing = None
    pc.listen()
    assert pc.client.post(f"/api/misses/{pc.misses()[0]['id']}/take").status_code == 400 and history() == []


# ------------------------------------------------------------------ Nichts davon geht an den Entwickler
def test_not_sent_as_recognised_song(pc, api):        # noqa: F811
    api.song(SDP, "SDP (MOORG BOOTLEG)", "Dubstep")
    pc.take(pc.listen()["player"])
    pc.playing = None
    assert pc.listen()["local"]                                  # später lokal erkannt, das Genre stammt weiter von SoundCloud
    assert len(history()) == 2 and outbox.song_entries() == []


def test_from_player_asks_nobody(web):        # noqa: F811
    t = linkimport.from_player(players.minimal(PLAYING))
    assert (t.title, t.artists, t.album, t.duration_ms, t.ids) == ("SDP (MOORG BOOTLEG)", ["miamoorg"], None, 111_000, {}) and web == []
