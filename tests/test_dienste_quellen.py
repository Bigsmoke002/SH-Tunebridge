"""Dienste: jede Quelle lässt sich übertragen und sortieren, eine Ablage erkennt alle Dateien, Anmeldung abbrechen."""
import io
import json
import threading
import time
import zipfile

import pytest
from fastapi.testclient import TestClient

from tunebridge import dataexport, linkimport, loopback, services, store, transfer
from tunebridge.models import Track
from tunebridge.web.app import app


def _zip(files: dict) -> bytes:
    b = io.BytesIO()
    with zipfile.ZipFile(b, "w") as z:
        for name, data in files.items():
            z.writestr(name, data if isinstance(data, str) else json.dumps(data))
    return b.getvalue()


def _until(get, ok):
    for _ in range(200):
        j = get()
        if ok(j):
            return j
        time.sleep(0.02)
    raise AssertionError(j)


def _wait(get, *ends):
    return _until(get, lambda j: j["state"] in ends)


def _offline(monkeypatch):
    """Keine Abfragen ins Netz: die Analyse gibt den Song unverändert zurück."""
    monkeypatch.setattr(linkimport, "_analyse_one", lambda t: {
        "title": t.title, "artist": ", ".join(t.artists), "artists": t.artists, "isrc": t.isrc, "ids": t.ids, "genre": None})


@pytest.fixture(autouse=True)
def leer():
    store.meta_set("service_profiles", "")
    for sid in dataexport.IMPORT_SERVICES:
        dataexport.remove(sid)
    yield
    store.meta_set("service_profiles", "")
    for sid in dataexport.IMPORT_SERVICES:
        dataexport.remove(sid)


@pytest.mark.parametrize("sid,pid", [("deezer", "123"), ("deezer", "__liked__"), ("lastfm", "__liked__")])
def test_transfer_from_profile_services(monkeypatch, sid, pid):
    """Deezer und Last.fm haben keinen angemeldeten Zugang – übertragen lassen sie sich trotzdem."""
    store.meta_set("service_profiles", json.dumps({sid: {"id": "42", "name": "ich"}}))
    song = [Track(title="Rio", artists=["Netsky"])]
    monkeypatch.setattr(linkimport, "_deezer", lambda kind, i: ("Liste", song))
    monkeypatch.setattr(linkimport, "_deezer_profile", lambda i: ("Lieblingssongs", song))
    monkeypatch.setattr(linkimport, "_lastfm", lambda kind, user: ("Loved", song))
    c = TestClient(app)
    r = c.post("/api/transfer", json={"src": sid, "src_id": pid, "dst": "local", "name": f"Aus {sid} {pid}"})
    assert r.status_code == 200, r.text
    j = _wait(lambda: c.get(f"/api/transfer/{r.json()['job']}").json(), "done", "error")
    assert j["state"] == "done" and j["found"] == 1, j
    assert transfer.load("local", f"Aus {sid} {pid}")[0].title == "Rio"


def test_transfer_from_loaded_file():
    dataexport.save("apple", {"playlists": [{"name": "Laufen", "tracks": [Track(title="Close Eyes", artists=["DVRST"])]}], "liked": []}, "m.xml")
    assert services.reads_itself("apple")
    assert [t.title for t in transfer.load("apple", "p0")] == ["Close Eyes"]


def test_logged_in_services_keep_their_own_way(monkeypatch):
    class Prov:
        name, tok = "spotify", {"access_token": "x"}

        def playlist_tracks(self, pid):
            return [Track(title=pid, artists=["A"])]

        def liked(self):
            return [Track(title="Like", artists=["A"])]
    monkeypatch.setattr(transfer, "get_provider", lambda n: Prov())
    assert not services.reads_itself("spotify") and not services.reads_itself("tidal")
    assert transfer.load("spotify", "abc")[0].title == "abc" and transfer.load("tidal", "__liked__")[0].title == "Like"


def test_sort_from_link_uses_whole_list_or_selection(monkeypatch):
    _offline(monkeypatch)
    monkeypatch.setattr(linkimport, "MAX_TRACKS", 3)
    jid = linkimport.start(preset={"service": "datei", "kind": "playlist", "name": "Lang",
                                   "tracks": [Track(title=f"S{i}", artists=["A"]) for i in range(5)]})
    j = _wait(lambda: linkimport.job(jid), "done", "error")
    assert j["cut"] == 2 and len(j["items"]) == 3 and "rest" not in j
    assert [t.title for t in services.load("link", jid)[1]] == ["S0", "S1", "S2", "S3", "S4"]
    assert [t.title for t in services.load("link", f"{jid}:0,2")[1]] == ["S0", "S2"]
    assert services.load("link", jid)[0] == "Lang"
    with pytest.raises(linkimport.LinkError):
        services.load("link", "weg")


def test_auto_import_finds_out_what_it_is(monkeypatch):
    _offline(monkeypatch)
    c = TestClient(app)

    def send(name, data):
        r = c.post(f"/api/services/auto/import?name={name}", content=data, headers={"Content-Type": "application/octet-stream"})
        assert r.status_code == 200, r.text
        return _wait(lambda: c.get(f"/api/services/import/{r.json()['job']}").json(), "done", "error")

    # kompletter Datenexport -> gehört zu Spotify
    j = send("my_spotify_data.zip", _zip({
        "Spotify Account Data/Playlist1.json": {"playlists": [{"name": "Bretter", "items": [{"track": {"trackName": "AGAINST", "artistName": "Kloud"}}]}]},
        "Spotify Account Data/YourLibrary.json": {"tracks": [{"artist": "Netsky", "track": "Rio"}]}}))
    assert j["state"] == "done" and j["service"] == "spotify" and j["result"]["playlists"] == 1 and j["result"]["liked"] == 1
    assert dataexport.info("spotify")["songs"] == 2

    # einzelne Playlist-Datei -> Songs zur Auswahl, nichts gespeichert
    j = send("Sommer.m3u8", "#EXTM3U\n#EXTINF:200,Netsky - Rio\nrio.mp3\n#EXTINF:180,DVRST - Close Eyes\nce.mp3\n".encode())
    assert j["state"] == "done" and j["result"]["songs"] == 2
    link = _wait(lambda: c.get(f"/api/import-link/{j['result']['link']}").json(), "done", "error")
    assert link["name"] == "Sommer" and [x["title"] for x in link["items"]] == ["Rio", "Close Eyes"]
    assert not dataexport.info("apple") and not dataexport.info("shazam")

    j = send("urlaub.zip", _zip({"bild.txt": "kein Export"}))
    assert j["state"] == "error" and "keine Playlists" in j["error"]


def test_cancel_login_closes_the_reception(monkeypatch):
    seen = []
    monkeypatch.setattr(loopback, "done", seen.append)
    c = TestClient(app)
    for pid in ("spotify", "lastfm", "youtube"):
        assert c.post(f"/api/platforms/{pid}/login/cancel").json() == {"ok": True}
    assert seen == ["/api/spotify/callback", "/api/lastfm/callback", "/api/oauth/youtube/callback"]


def _slow(monkeypatch, frei):
    """Genre-Bestimmung, die erst nach frei.release() je einen Song weitergeht."""
    seen = []

    def one(t):
        assert frei.acquire(timeout=5)
        seen.append(t.title)
        return {"title": t.title, "artist": "A", "artists": t.artists, "genre": "Pop", "why": None}
    monkeypatch.setattr(linkimport, "_analyse_one", one)
    return seen


def _link(n):
    return linkimport.start(preset={"service": "datei", "kind": "playlist", "name": "Liste",
                                    "tracks": [Track(title=f"S{i}", artists=["A"], duration_ms=1000) for i in range(n)]})


def test_songs_are_there_before_the_genres(monkeypatch):
    frei = threading.Semaphore(0)
    _slow(monkeypatch, frei)
    c, jid = TestClient(app), _link(4)
    j = _wait(lambda: c.get(f"/api/import-link/{jid}").json(), "analysing")
    assert [x["title"] for x in j["items"]] == ["S0", "S1", "S2", "S3"] and j["done"] == 0 and j["items"][0]["genre"] is None
    assert not {"tracks", "order", "first", "cancel"} & set(j)
    frei.release(2)
    j = _until(lambda: c.get(f"/api/import-link/{jid}?since=1").json(), lambda j: j["done"] == 2)
    assert "items" not in j and [(i, t["title"], t["genre"], t["duration_ms"]) for i, t in j["neu"]] == [(1, "S1", "Pop", 1000)]
    # anhalten: die Liste bleibt und lässt sich weiter benutzen
    c.post(f"/api/import-link/{jid}/cancel")
    frei.release()
    j = _wait(lambda: linkimport.job(jid), "done")
    assert j["stopped"] and j["done"] == 3 and len(linkimport.tracks(jid)) == 4
    assert c.post(f"/api/import-link/{jid}/resume").json()["ok"] and not c.post(f"/api/import-link/{jid}/resume").json()["ok"]
    frei.release(1)
    j = _wait(lambda: linkimport.job(jid), "done")
    assert not j["stopped"] and j["done"] == 4 and all(x["genre"] == "Pop" for x in j["items"])


def test_taking_over_waits_for_the_chosen_genres(monkeypatch):
    """Auf diesen PC kommen die Songs mit Genre. Gewählte Songs kommen zuerst dran, auf die übrigen wird nicht gewartet."""
    frei = threading.Semaphore(0)
    seen, c, jid = _slow(monkeypatch, frei), TestClient(app), _link(6)
    _wait(lambda: linkimport.job(jid), "analysing")
    t = c.post("/api/transfer", json={"src": "link", "src_id": f"{jid}:4,5", "dst": "local", "name": "Zwei"}).json()["job"]
    _wait(lambda: transfer.job(t), "genres")
    frei.release(3)                                  # S0 lief schon, danach die beiden gewählten
    j = _wait(lambda: transfer.job(t), "done", "error")
    assert j["state"] == "done" and j["added"] == 2 and seen == ["S0", "S4", "S5"]
    assert [(x.title, x.genre) for x in transfer.load("local", "Zwei")] == [("S4", "Pop"), ("S5", "Pop")]
    # zu einem Dienst geht es ohne Warten; abbrechen geht auch beim Warten
    t = c.post("/api/transfer", json={"src": "link", "src_id": jid, "dst": "local", "name": "Alle"}).json()["job"]
    _wait(lambda: transfer.job(t), "genres")
    c.post(f"/api/transfer/{t}/cancel")
    assert _wait(lambda: transfer.job(t), "done", "error", "cancelled")["state"] == "cancelled"
    linkimport.cancel(jid)
    frei.release(9)


def test_one_failing_song_does_not_stop_the_list(monkeypatch):
    def one(t):
        if t.title == "S1":
            raise RuntimeError("weg")
        return {"title": t.title, "artists": t.artists, "genre": "Pop", "why": None}
    monkeypatch.setattr(linkimport, "_analyse_one", one)
    jid = _link(3)
    j = _wait(lambda: linkimport.job(jid), "done")
    assert [x["genre"] for x in j["items"]] == ["Pop", None, "Pop"] and j["items"][1]["why"] and j["done"] == 3


def test_import_counts_every_song_once():
    """Shazam-Listen gibt es zusätzlich je Jahr, Playlists überschneiden sich: vier Songs bleiben vier Songs."""
    a, b, c, d = (Track(title=t, artists=["X"]) for t in "ABCD")
    got = dataexport.save("spotify", {"playlists": [{"name": "Alle", "tracks": [a, b, c]}, {"name": "2024", "tracks": [a, b]}],
                                      "liked": [c, d]}, "daten.zip")
    assert (got["songs"], got["playlists"], got["liked"]) == (4, 2, 2)
    assert dataexport.info("spotify")["songs"] == 4
