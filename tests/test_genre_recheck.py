"""„Neu nachschlagen“ (genres/recheck.py): Songs mit unsicherem Genre noch einmal online nachfragen – ohne Netz, ohne echte Daten."""
import threading
import time
from pathlib import Path

import httpx
import pytest

from test_namesakes import CELLDWELLER

from tunebridge import config, enrich, genredb, links, ratelimit, songcache, store
from tunebridge.genres import classify, learn, recheck
from tunebridge.genres.classify import set_learned
from tunebridge.models import Track

COARSE = {"electronic": 60.0, "usa": 20.0}                       # so stehen viele Songs im Speicher: „Electronic“, Sicherheit 0,2
DUBSTEP = {"electronic": 60.0, "dubstep": 50.0}
# Songs, bei denen eine gleichnamige Band das Genre bestimmt hat (so gespeichert, der Dienst sagt „Electronic“ und „Dance“)
LUMEN = {"electronic": 60.0, "alternative": 50.0, "russian": 10.0, "alternative rock": 3.0, "russian alternative": 0.5, "political": 0.5}
OSWALD = {"dance": 60.0, "medieval": 50.0, "gothic": 5.5, "medieval folk": 1.5, "alternative": 0.5, "taberna": 0.5, "all": 0.5}
# PRXZM – Adrenaline (Deadcrow Remix), neu nachgeschlagen: Die Angaben zeigen in viele Richtungen
PRXZM = {"dance": 60.0, "indie": 50.0, "jungle": 50.0, "drum and bass": 50.0, "uk garage": 33.0, "dubstep": 33.0, "footwork": 16.5, "pop": 12.5,
         "electropop": 8.0, "electronic": 8.0, "wave": 6.5, "grime": 6.5, "female vocalists": 4.0, "usa": 4.0}
OLD, LIST = 40 * 86400, "Meine Liste"


@pytest.fixture(autouse=True)
def _frisch(monkeypatch):
    monkeypatch.setattr(recheck, "_job", None)
    monkeypatch.setattr(recheck, "PAUSE", 0.0)
    set_learned({})
    yield
    set_learned({})


def age(title, artist="Jemand", seconds=OLD):
    """So lange ist es her, dass die App den Song nachgeschlagen hat."""
    with store._conn() as c:
        c.execute("UPDATE songs SET ts=? WHERE json_extract(track,'$.title')=? AND json_extract(track,'$.artists[0]')=?",
                  (time.time() - seconds, title, artist))


def song(title, tags=COARSE, hint="Electronic", artist="Jemand", asked=OLD, playlist=None, history=False, isrc=None, **extra):
    """Ein Song, wie er nach dem Nachschlagen vor `asked` Sekunden im Speicher steht."""
    c = classify(tags, hint)
    t = Track(title=title, artists=[artist], isrc=isrc, tags=dict(tags), genre=c.genre, subgenre=c.subgenre, niche=c.niche)
    x = {"confidence": c.confidence, "genre_source": "tags", "genre_hint": hint, "cover": "bild", "bpm": 140} | extra
    t.genre = extra.get("genre", t.genre)
    songcache.save(songcache.as_recognition(t, x), t, x)
    age(title, artist, asked)
    if playlist:
        store.add_to_playlist(playlist, Track(title=title, artists=[artist], isrc=isrc, genre=t.genre, subgenre=t.subgenre))
    if history:
        store.add_recognition("desktop", "shazam", 1, t, dict(x))
    return t


@pytest.fixture
def net(monkeypatch):
    """Nachschlagen ohne Netz. answers: Titel -> Tags, die die Dienste heute liefern; down: Titel ohne Antwort; asked: gefragt."""
    class Net:
        answers: dict = {}
        down: set = set()
        asked: list = []
        during = staticmethod(lambda title: None)
        guess: dict = {}                       # Titel -> (Genre, Herkunft): Die Dienste wissen nichts, Tempo oder KI raten
        namesakes: set = set()                 # Titel, bei denen das Nachschlagen eine gleichnamige Band erkennt

    def online(rec, retry=False):
        Net.asked.append(rec.title)
        Net.during(rec.title)
        tags = Net.answers.get(rec.title, {})
        if rec.title in Net.down:
            ratelimit.blocked("itunes", 0.01, "gestört")
            tags = {}
        hint = next((g for g in ("Electronic", "Dance") if g.lower() in tags), None)
        c = classify(tags, hint)
        t = Track(title=rec.title, artists=rec.artists, isrc=rec.isrc, ids={"deezer": "7"}, tags=dict(tags),
                  genre=c.genre, subgenre=c.subgenre, niche=c.niche)
        source = "tags"
        if rec.title in Net.guess:
            (t.genre, source), c.confidence = Net.guess[rec.title], 0.3
        return t, {"confidence": c.confidence, "genre_source": source, "genre_hint": hint, "cover": None, "bpm": None,
                   "links": {**rec.links, "deezer": "https://www.deezer.com/track/7"}, "version": None, "speed": None,
                   "namesake": rec.title in Net.namesakes}
    Net.answers, Net.down, Net.asked, Net.namesakes, Net.guess = {}, set(), [], set(), {}
    monkeypatch.setattr(enrich, "_enrich_online", online)
    return Net


def run() -> dict:
    recheck.start()
    return wait()


def wait() -> dict:
    end = time.time() + 20
    while recheck.job()["state"] == "running":
        assert time.time() < end, "Auftrag wird nicht fertig"
        time.sleep(0.005)
    return recheck.job()


def stored(title, artist="Jemand"):
    t, x, _ = store.song_get(songcache.keys(Track(title=title, artists=[artist])), used=False)
    return t, x


def listed(playlist=LIST) -> dict:
    return {t.title: (t.genre, t.subgenre) for p in store.local_playlists() if p.name == playlist for t in p.tracks}


# ------------------------------------------------------------------ Welche Songs?
def test_asks_only_about_unsure_songs(net):
    song("grob")
    song("ohne", {"usa": 20.0}, None, isrc="DEX012400001")
    song("geraten", {}, "Dance", genre="Drum & Bass", genre_source="bpm", confidence=0.3)
    song("sicher", DUBSTEP)
    song("kürzlich gefragt", asked=86400)
    d = recheck.status()
    assert (d["open"], d["recent"], d["unknown"], d["job"]) == (3, 1, 0, None) and d["seconds"] > 0
    run()
    assert sorted(net.asked) == ["geraten", "grob", "ohne"]


def test_looking_at_the_page_asks_nobody(net):
    song("grob")
    recheck.status()
    assert not net.asked


def test_never_asks_again_what_no_service_knows(net):
    """„1 Tag beim Zirkus“ aus den YouTube-Likes: kein Dienst kannte es – es noch einmal zu verschicken bringt nichts."""
    song("1 Tag beim Zirkus", {}, None)
    song("Making a block of perfectly clear ice", {"canada": 50.0}, None)      # Tag des Künstlernamens, nicht des Songs
    song("Twelfth Street Rag", {}, None, history=True)            # erkannt: sicher ein Song
    assert (recheck.status()["open"], recheck.status()["unknown"]) == (1, 2)
    run()
    assert net.asked == ["Twelfth Street Rag"]


def test_own_and_community_genres_are_not_asked(net, monkeypatch):
    song("meiner", playlist=LIST)
    genredb.vote(["Jemand"], "meiner", None, "Techno", None, "korrektur")
    song("gemeinsam")
    community = genredb.keys_of(["Jemand"], "gemeinsam")[-1]
    monkeypatch.setattr(genredb, "_load_community", lambda: {"songs": {community: ["House", None, 5]}, "version": 1})
    monkeypatch.setattr("tunebridge.consent.server", lambda k: k == "genredb")
    assert recheck.status()["open"] == 0
    run()
    assert not net.asked


def test_todays_rules_decide_not_the_stored_result(net):
    song("nach alten Regeln sicher", genre="Hardstyle / Hardcore", confidence=1.0)
    song("nach alten Regeln grob", DUBSTEP, genre="Electronic", confidence=0.2)
    run()
    assert net.asked == ["nach alten Regeln sicher"]


@pytest.mark.parametrize("tags,hint", [(LUMEN, "Electronic"), (OSWALD, "Dance")])
def test_genre_of_a_namesake(net, tags, hint):
    """Lumen und OSWALD: Der Dienst sagt „Electronic“ und „Dance“, „Indie“ kam mit Sicherheit 1,0 von gleichnamigen Bands."""
    c = classify(tags, hint)
    assert (c.genre, c.confidence) == ("Indie / Alternative", 1.0)
    for title in ("erkannt", "nicht erkannt"):
        song(title, tags, hint, playlist=LIST)
        net.answers[title] = {hint.lower(): 60.0}
    net.namesakes = {"erkannt"}
    assert recheck.status()["open"] == 2
    run()
    assert listed() == {"erkannt": ("Electronic", None), "nicht erkannt": ("Indie / Alternative", None)}      # ohne Beleg bleibt es
    assert "namesake" not in stored("erkannt")[1]


def test_namesake_only_makes_room_for_something_better(net):
    song("grob")
    song("Band", LUMEN)
    net.answers = {"grob": PRXZM, "Band": CELLDWELLER}
    c = classify(CELLDWELLER, "Electronic")
    assert c.genre == "Rock / Metal" and c.confidence <= recheck.SURE
    net.namesakes = {"grob", "Band"}
    run()
    assert (stored("grob")[0]["genre"], stored("Band")[0]["genre"]) == ("Electronic", "Indie / Alternative")


def test_recognising_a_song_stores_nothing_about_the_namesake(net):
    net.answers["erkannt"], net.namesakes = {"dance": 60.0}, {"erkannt"}
    _, extra = enrich.enrich(songcache.as_recognition(Track(title="erkannt", artists=["Jemand"]), {}))
    assert "namesake" not in extra and "namesake" not in stored("erkannt")[1]


def test_bands_the_service_knows_as_bands_are_not_asked(net):
    song("Rock", {"alternative": 60.0, "indie rock": 50.0}, "Alternative")
    song("Pop", {"pop": 60.0, "indie": 100.0}, "Pop")
    song("ohne Dienst", {"thrash metal": 100.0}, None, isrc="DEX012400003")
    assert recheck.status()["open"] == 0


def test_mixed_band_keeps_its_genre(net):
    """Celldweller – Birthright: neu nachgeschlagen steht „Trance“ mit 0,26 knapp vorn. Das reicht nicht, um „Rock“ zu ersetzen."""
    song("Birthright", CELLDWELLER, "Electronic")
    assert stored("Birthright")[0]["genre"] == "Rock / Metal" and recheck.status()["open"] == 1
    net.answers["Birthright"] = CELLDWELLER | {"trance": 100.0}
    c = classify(net.answers["Birthright"], "Electronic")
    assert c.genre == "Trance" and c.confidence <= recheck.SURE
    run()
    assert net.asked == ["Birthright"] and stored("Birthright")[0]["genre"] == "Rock / Metal"


def test_songs_from_playlists_and_history_come_first(net):
    song("a nirgends")
    song("b in Liste", playlist=LIST)
    song("c nirgends")
    song("d gehört", history=True)
    run()
    assert set(net.asked[:2]) == {"b in Liste", "d gehört"} and len(net.asked) == 4


def test_playlist_songs_that_were_never_looked_up(net):
    """Fat Lip & Co.: direkt in eine Playlist übertragen, nie nachgeschlagen – kein Eintrag im Song-Speicher."""
    for name in (LIST, "Zweite"):
        store.add_to_playlist(name, Track(title="Fat Lip", artists=["Sum 41"]))
    net.answers["Fat Lip"] = {"pop punk": 100.0, "punk rock": 60.0}
    store.add_to_playlist(LIST, Track(title="hat ein Genre", artists=["Jemand"], genre="House"))
    store.add_to_playlist(LIST, Track(title="von Hand", artists=["Jemand"]))
    genredb.vote(["Jemand"], "von Hand", None, "Techno", None, "korrektur")
    song("kürzlich gefragt", {}, "Soundtracks", asked=86400)
    store.add_to_playlist(LIST, Track(title="kürzlich gefragt", artists=["Jemand"]))
    assert run()["better"] == 1 and net.asked == ["Fat Lip"]
    assert listed()["Fat Lip"][0] == listed("Zweite")["Fat Lip"][0] == stored("Fat Lip", "Sum 41")[0]["genre"] is not None


# ------------------------------------------------------------------ Was wird übernommen?
def test_better_genre_reaches_cache_playlist_and_history(net):
    t = song("Abducted", playlist=LIST, history=True)
    t.ids = {"tidal": "5"}
    store.song_put(songcache.keys(t), t.__dict__, stored("Abducted")[1])
    age("Abducted")
    song("bleibt", DUBSTEP, playlist=LIST)
    net.answers["Abducted"] = DUBSTEP
    j = run()
    assert (j["state"], j["done"], j["total"], j["better"], j["lost"]) == ("done", 1, 1, 1, 0)
    assert j["changes"] == [{"title": "Abducted", "artist": "Jemand", "before": ("Electronic", None), "genre": "Dubstep", "subgenre": None}]
    t, x = stored("Abducted")
    assert (t["genre"], t["tags"], x["confidence"] > 0.5) == ("Dubstep", DUBSTEP, True)
    assert (x["cover"], x["bpm"], t["ids"]) == ("bild", 140, {"tidal": "5", "deezer": "7"})      # Bekanntes geht nicht verloren
    assert listed() == {"Abducted": ("Dubstep", None), "bleibt": ("Dubstep", None)}
    h = store.all_recognitions()[0]
    assert (h["track"]["genre"], h["track"]["tags"], h["extra"]["confidence"]) == ("Dubstep", DUBSTEP, x["confidence"])


@pytest.mark.parametrize("before", [COARSE, {}])
def test_reclassify_keeps_the_new_genre(net, before):
    song("Abducted", before, playlist=LIST, history=True)
    net.answers["Abducted"] = DUBSTEP
    run()
    assert learn.reclassify()["changed"] == 0 and listed()["Abducted"][0] == "Dubstep"
    assert store.all_recognitions()[0]["track"]["genre"] == "Dubstep"


def test_history_keeps_a_genre_from_the_community(net):
    song("Abducted", history=True)
    r = store.all_recognitions()[0]
    store.update_recognition(r["id"], r["track"], r["extra"] | {"genre_source": "Gemeinschafts-Datenbank"})
    net.answers["Abducted"] = DUBSTEP
    assert run()["better"] == 1 and store.all_recognitions()[0]["track"]["genre"] == "Electronic"


def test_background_work_waits_and_does_not_count_as_use(net):
    """Pausen der Dienste werden abgewartet, und „oft gehört“ steigt dadurch nicht."""
    song("grob")
    patient = []
    net.during = staticmethod(lambda t: patient.append(ratelimit.is_patient()))
    run()
    with store._conn() as c:
        assert patient == [True] and [r[0] for r in c.execute("SELECT hits FROM songs")] == [0]


def test_second_click_asks_nobody(net):
    song("wird besser")
    song("bleibt grob")
    net.answers = {"wird besser": DUBSTEP, "bleibt grob": COARSE}
    run()
    assert (recheck.status()["open"], recheck.status()["recent"]) == (0, 1)
    net.asked.clear()
    assert run()["total"] == 0 and not net.asked


@pytest.mark.parametrize("today", [{}, COARSE, {"germany": 50.0}])
def test_nothing_better_changes_nothing(net, today):
    song("grob", playlist=LIST)
    net.answers["grob"] = today
    before = stored("grob")
    assert run()["better"] == 0
    assert stored("grob") == before and listed()["grob"] == ("Electronic", None)


@pytest.mark.parametrize("before,genre", [(COARSE, "Electronic"), ({}, "Drum & Bass")])
def test_contradicting_answers_do_not_replace_a_coarse_genre(net, before, genre):
    """Für „Drum & Bass“ spricht nur gut ein Drittel der Angaben. Das ist besser als gar kein Genre, aber nicht besser als
    „Electronic“."""
    c = classify(PRXZM, "Electronic")
    assert c.genre == "Drum & Bass" and recheck.UNSURE < c.confidence <= recheck.SURE
    song("Adrenaline", before, None, isrc="DEX012400002")
    net.answers["Adrenaline"] = PRXZM
    run()
    assert stored("Adrenaline")[0]["genre"] == genre


def test_a_guess_only_gives_way_to_something_surer(net):
    guess = dict(genre="Drum & Bass", genre_source="bpm", confidence=0.3)
    song("geraten", {}, "Dance", **guess)
    song("belegt", {}, "Dance", **guess)
    net.answers = {"geraten": {"dance": 60.0}, "belegt": DUBSTEP}
    run()
    assert (stored("geraten")[0]["genre"], stored("belegt")[0]["genre"]) == ("Drum & Bass", "Dubstep")


@pytest.mark.parametrize("source", ["llm_genre", "bpm"])
def test_guess_beats_coarse_like_when_recognising(net, source):
    """Beim Erkennen ersetzt ein Tipp der KI oder aus dem Tempo das grobe „Electronic“ – sonst wären die Anfragen an sie umsonst."""
    song("grob")
    song("ohne", {}, None, isrc="DEX012400004")
    song("schon geraten", {}, "Dance", genre="Drum & Bass", genre_source="bpm", confidence=0.3)
    song("Band", CELLDWELLER)
    net.guess = {t: ("Techno", source) for t in ("grob", "ohne", "schon geraten", "Band")}
    net.answers["grob"] = COARSE
    assert run()["better"] == 2
    assert [stored(t)[0]["genre"] for t in net.guess] == ["Techno", "Techno", "Drum & Bass", "Rock / Metal"]
    assert recheck.status()["open"] == 0 and learn.reclassify()["changed"] == 0


def test_genre_set_by_hand_stays_in_the_playlist(net):
    song("grob", playlist=LIST)
    e = store.all_entries()[0]
    store.update_entry(e["id"], e["track"] | {"genre": "House", "subgenre": "Deep House"})
    net.answers["grob"] = DUBSTEP
    assert run()["better"] == 1
    assert stored("grob")[0]["genre"] == "Dubstep" and listed()["grob"] == ("House", "Deep House")


def test_own_genre_given_meanwhile_wins(net):
    song("grob", playlist=LIST)
    net.answers["grob"] = DUBSTEP
    net.during = staticmethod(lambda t: genredb.vote(["Jemand"], "grob", None, "Techno", None, "korrektur"))
    assert run()["better"] == 0
    assert stored("grob")[0]["genre"] == "Electronic" and listed()["grob"] == ("Electronic", None)


def test_playlist_entry_added_meanwhile_follows(net):
    song("erster")
    song("zweiter", playlist=LIST)
    net.answers = {"erster": DUBSTEP, "zweiter": DUBSTEP}
    net.during = staticmethod(lambda t: t == "erster" and store.add_to_playlist(LIST, Track(title=t, artists=["Jemand"], genre="Electronic")))
    run()
    assert net.asked == ["zweiter", "erster"] and listed() == {"zweiter": ("Dubstep", None), "erster": ("Dubstep", None)}


def test_song_cache_switched_off(net, monkeypatch):
    """Ohne Song-Speicher zählen nur Playlist-Songs ohne Genre, und gespeichert wird nur dort."""
    song("im Speicher")
    store.add_to_playlist(LIST, Track(title="in der Liste", artists=["Jemand"]))
    monkeypatch.setattr("tunebridge.consent.local", lambda k: k != "cache")
    net.answers["in der Liste"] = DUBSTEP
    run()
    assert net.asked == ["in der Liste"] and listed()["in der Liste"] == ("Dubstep", None)
    assert store.song_get(["jemand|in der liste"], used=False) is None


# ------------------------------------------------------------------ Abbrechen, Netzausfall, nur ein Auftrag
def test_cancel_keeps_what_is_done_and_the_next_click_goes_on(net):
    for n in range(6):
        song(f"Lied {n}")
        net.answers[f"Lied {n}"] = DUBSTEP
    net.during = staticmethod(lambda t: len(net.asked) == 3 and recheck.cancel())
    assert run()["state"] == "cancelled"
    end = time.time() + 5
    while recheck.job()["better"] < 3 and time.time() < end:       # der laufende Song wird noch fertig
        time.sleep(0.005)
    assert len(net.asked) == 3 and recheck.status()["open"] == 3
    net.during = staticmethod(lambda t: None)
    assert run()["better"] == 3 and len(net.asked) == len(set(net.asked)) == 6


def test_busy_service_is_asked_again(net):
    """MusicBrainz ist nachts öfter für ein paar Sekunden überlastet – dafür soll kein Song liegen bleiben."""
    song("Abducted")
    net.answers, net.down = {"Abducted": DUBSTEP}, {"Abducted"}
    net.during = staticmethod(lambda t: len(net.asked) == recheck.TRIES and net.down.clear())
    j = run()
    assert (j["state"], j["done"], j["better"], j["lost"], len(net.asked)) == ("done", 1, 1, 0, recheck.TRIES)


def test_song_without_answer_stays_open(net):
    song("gestört")
    song("geht")
    net.answers, net.down = {"geht": DUBSTEP, "gestört": DUBSTEP}, {"gestört"}
    j = run()
    assert (j["state"], j["done"], j["better"], j["lost"], recheck.status()["open"]) == ("done", 2, 1, 1, 1)
    assert net.asked.count("gestört") == recheck.TRIES


def test_pauses_are_short_again_after_an_answer(net, monkeypatch):
    failed = []
    monkeypatch.setattr(recheck, "_wait", lambda j, n: failed.append(n))
    for title in ("a gestört", "b geht", "c gestört"):
        song(title)
    net.down = {"a gestört", "c gestört"}
    assert run()["lost"] == 2 and net.asked[3] == "b geht" and failed == [1, 2, 3, 1, 2, 3]


def test_long_failure_does_not_end_the_job(net, monkeypatch):
    """Eine Stunde kein Internet: Der Auftrag wartet und macht danach weiter. Nur wenige Songs bleiben offen."""
    failed = []
    monkeypatch.setattr(recheck, "_wait", lambda j, n: failed.append(n))
    for i in range(9):
        song(f"Lied {i}")
        net.answers[f"Lied {i}"] = DUBSTEP
    net.down = set(net.answers)
    net.during = staticmethod(lambda t: len(net.asked) == 11 and net.down.clear())
    j = run()
    assert (j["state"], j["done"], j["better"], j["lost"], recheck.status()["open"]) == ("done", 9, 6, 3, 3)
    assert failed == list(range(1, 11))                            # zählt über die Songs hinweg weiter: die Pausen wachsen


def test_one_broken_song_does_not_end_the_job(net):
    song("kaputt")
    song("geht")
    net.answers["geht"] = DUBSTEP
    net.during = staticmethod(lambda t: t == "kaputt" and 1 / 0)
    j = run()
    assert (j["state"], j["better"], j["lost"]) == ("done", 1, 1)


def test_waits_longer_each_time_and_can_be_cancelled(net, monkeypatch):
    song("gestört")
    net.down, waits = {"gestört"}, []
    monkeypatch.setattr(recheck, "PAUSE", 40.0)                     # der Auftrag schläft danach noch, stört aber niemanden
    recheck.start()
    end = time.time() + 10
    while not recheck.job()["again"]:
        assert time.time() < end
        time.sleep(0.005)
    assert 35 <= recheck.job()["again"] <= 40 and recheck.job()["silent"] == ["Apple"]      # das zeigt die Oberfläche
    recheck.cancel()
    assert recheck.job()["state"] == "cancelled" and net.asked == ["gestört"]

    class Now:                                                      # Uhr, die beim Warten vorgeht
        t = 0.0
        time = staticmethod(lambda: Now.t)
        sleep = staticmethod(lambda s: setattr(Now, "t", Now.t + s))
    monkeypatch.setattr(recheck, "time", Now)
    monkeypatch.setattr(recheck, "PAUSE", 5.0)
    for n in range(1, 9):
        start = Now.t
        recheck._wait({"state": "running"}, n)
        waits.append(round(Now.t - start))
    assert waits == [5, 10, 20, 40, 80, 160, 300, 300]


def test_song_recognised_meanwhile_is_not_asked_again(net):
    song("erster", playlist=LIST)
    song("zweiter")
    net.during = staticmethod(lambda t: age("zweiter", seconds=-1))        # gerade erkannt, also frisch nachgeschlagen
    j = run()
    assert net.asked == ["erster"] and (j["done"], j["lost"]) == (2, 0)


def test_only_one_job_at_a_time(net):
    song("grob")
    go = threading.Event()
    net.during = staticmethod(lambda t: go.wait(10))
    first = recheck.start()
    assert first["job"]["state"] == "running" and "open" not in first and "changes" not in first["job"]
    running = recheck._job
    recheck.start()
    assert recheck._job is running
    go.set()
    wait()
    assert net.asked == ["grob"]


def test_api(net):
    from fastapi.testclient import TestClient
    from tunebridge.web.app import app
    song("grob")
    net.answers["grob"] = DUBSTEP
    c = TestClient(app)
    assert c.get("/api/genres/recheck").json()["open"] == 1 and not net.asked
    assert c.post("/api/genres/recheck").json()["job"]["state"] in ("running", "done")
    wait()
    d = c.get("/api/genres/recheck").json()
    assert (d["open"], d["job"]["better"], d["job"]["changes"][0]["genre"]) == (0, 1, "Dubstep")
    assert c.post("/api/genres/recheck/cancel").json() == {"ok": True} and recheck.job()["state"] == "done"


@pytest.mark.parametrize("key,auto,ready,use,extra,paid", [
    (None, False, True, ["openai"], [], False), ("x", True, False, ["openai"], ["Last.fm"], False),
    (None, True, True, ["lokal"], ["deine KI"], False), ("x", True, True, ["lokal", "openai"], ["Last.fm", "deine KI"], True)])
def test_page_names_everyone_who_is_asked(monkeypatch, key, auto, ready, use, extra, paid):
    monkeypatch.setattr(config, "opt", lambda k, d=None: key if k == "LASTFM_API_KEY" else d)
    monkeypatch.setattr("tunebridge.ai.settings", lambda: {"auto_genre": auto, "use": use})
    monkeypatch.setattr("tunebridge.ai.ready", lambda provider=None: (ready, ""))
    assert (recheck.status()["sources"], recheck.status()["paid"]) == (["Deezer", "Apple", "MusicBrainz", *extra], paid)


def test_privacy_notes_mention_it():
    root = Path(recheck.__file__).parents[3]
    for f, ki in ((root / "DATENSCHUTZ.md", "fragt die App die KI auch bei"), (root / "src/tunebridge/web/static/app.js", "Claude, OpenAI, Gemini (KI)")):
        lines = f.read_text(encoding="utf-8").splitlines()
        for start in ("Deezer, iTunes-Suche, Last.fm, MusicBrainz", ki):
            assert "Neu nachschlagen" in next(z for z in lines if start in z), (f.name, start)


# ------------------------------------------------------------------ Die KI nicht umsonst fragen
@pytest.fixture
def services(monkeypatch):
    """Echtes Nachschlagen, nur die Dienste sind nachgestellt: Keiner weiß Genaues, MusicBrainz schweigt beim ersten Mal."""
    asked = []

    def musicbrainz(track):
        asked.append("MusicBrainz")
        if len(asked) == 1:
            ratelimit.blocked("musicbrainz", 0.01, "HTTP 503")
            raise ratelimit.LimitReached("musicbrainz", 0.01, "Pause")
        return {}
    monkeypatch.setattr(config, "opt", lambda k, d=None: d)
    for name, answer in (("deezer", {"id": 7}), ("deezer_genres", []), ("deezer_artist_genres", [])):
        monkeypatch.setattr(enrich, name, lambda *a, _x=answer: _x)
    monkeypatch.setattr(links, "itunes_song", lambda t: {"url": "u", "genre": "Electronic"})
    monkeypatch.setattr(enrich, "mb_tags", musicbrainz)
    monkeypatch.setattr(enrich, "llm_genre", lambda t: asked.append("KI: Genre") or "Techno")
    monkeypatch.setattr(enrich, "llm_subgenre", lambda t, g, provider=None: asked.append("KI: Untergenre"))
    return asked


@pytest.mark.parametrize("apple,genre,ai", [
    ("Electronic", "Techno", ["KI: Genre", "KI: Untergenre"]), ("Dubstep", "Dubstep", ["KI: Untergenre"])])
def test_ai_waits_until_every_service_has_answered(services, monkeypatch, apple, genre, ai):
    monkeypatch.setattr(links, "itunes_song", lambda t: {"url": "u", "genre": apple})
    song("grob")
    j = run()
    assert services == ["MusicBrainz", "MusicBrainz", *ai]
    assert (j["better"], j["lost"], stored("grob")[0]["genre"]) == (1, 0, genre)


def test_ai_still_helps_at_once_when_recognising(services):
    """Beim Erkennen gibt es keinen zweiten Versuch: Dort rät die KI wie bisher auch, wenn ein Dienst schweigt."""
    track, _ = enrich.look_up(songcache.as_recognition(Track(title="neu", artists=["Jemand"]), {}))
    assert track.genre == "Techno" and services == ["MusicBrainz", "KI: Genre", "KI: Untergenre"]


# ------------------------------------------------------------------ Hat der Dienst geantwortet?
def _answer(name, *replies):
    """Fragt einen Dienst, der nacheinander so antwortet (Zahl = HTTP-Status, None = kein Internet)."""
    left = list(replies)

    def handler(request):
        if (code := left.pop(0)) is None:
            raise httpx.ConnectError("kein Netz")
        return httpx.Response(code, json={})
    ratelimit.reset_skipped()
    with httpx.Client(transport=httpx.MockTransport(handler), event_hooks=ratelimit.httpx_hooks(name)) as c:
        for _ in replies:
            try:
                c.get("https://beispiel.test/")
            except (httpx.HTTPError, ratelimit.LimitReached):
                pass
    return ratelimit.unanswered()


@pytest.mark.parametrize("name,replies,expected", [
    ("test", (200,), False), ("test", (404,), False),              # „nichts gefunden“ ist eine Antwort
    ("test", (None,), True), ("test", (500,), True), ("test", (429,), True),
    ("test", (503, 200), False),                                   # MusicBrainz ausgelastet: der zweite Versuch klappt
    ("itunes", (403,), True), ("test", (403,), False)])            # so meldet Apple „zu viele Anfragen“
def test_unanswered(monkeypatch, name, replies, expected):
    monkeypatch.setitem(ratelimit.LIMITS, name, ratelimit._Limit("Test", 99, 60, pause=0.01))
    assert _answer(name, *replies) == ([ratelimit.LIMITS[name].label] if expected else [])
    ratelimit.reset_skipped()
    assert not ratelimit.unanswered()


def test_block_counts_even_if_the_service_answers_later(monkeypatch):
    """Eine Anfrage geblockt, die nächste klappt: Die Antwort auf die erste fehlt trotzdem."""
    monkeypatch.setitem(ratelimit.LIMITS, "test", ratelimit._Limit("Test", 99, 60, pause=0.01))
    assert _answer("test", 429, 200) == ["Test"]


def test_skipped_request_counts_as_unanswered(monkeypatch):
    monkeypatch.setitem(ratelimit.LIMITS, "test", ratelimit._Limit("Test", 1, 60))
    ratelimit.reset_skipped()
    ratelimit.wait_sync("test", 0)
    with pytest.raises(ratelimit.LimitReached):
        ratelimit.wait_sync("test", 0)
    assert ratelimit.unanswered() == ["Test"] and ratelimit.skipped()


# ------------------------------------------------------------------ Apple: „nicht gefunden“ gilt nicht für immer
def test_apple_is_asked_again_after_a_month(monkeypatch):
    asked, song_ = [], Track(title="Lose Myself", artists=["SPIRIT LINK"])

    class Http:
        def get(self, url, params=None):
            asked.append(params["term"])
            found = [{"trackName": "Lose Myself", "artistName": "SPIRIT LINK", "trackViewUrl": "https://a/1", "primaryGenreName": "Electronic"}]
            return httpx.Response(200, json={"results": found if len(asked) > 1 else []})
    monkeypatch.setattr(links, "_itunes_http", Http())

    def later(days):
        with store._conn() as c:
            c.execute("UPDATE cache SET ts = ts - ? WHERE ns='itunes_song'", (days * 86400,))
        store.ram_clear()
    assert links.itunes_song(song_) is None
    later(29)
    assert links.itunes_song(song_) is None and len(asked) == 1
    later(2)
    assert links.itunes_song(song_)["genre"] == "Electronic" and len(asked) == 2
    later(400)
    assert links.itunes_song(song_)["genre"] == "Electronic" and len(asked) == 2      # Gefundenes bleibt
