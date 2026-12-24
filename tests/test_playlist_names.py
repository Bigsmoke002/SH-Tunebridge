"""Playlists mit „/“ im Namen (z. B. „Ambient / Chill“) – vorher 404 „Not Found“ beim Öffnen."""
from urllib.parse import quote

from fastapi.testclient import TestClient

from tunebridge import store
from tunebridge.models import Track
from tunebridge.web.app import app


def test_slash_in_playlist_name():
    c = TestClient(app)
    name = "Ambient / Chill – Lo-Fi"
    store.add_to_playlist(name, Track("S", ["K"], genre="Ambient"))
    r = c.get(f"/api/playlists/{quote(name, safe='')}")
    assert r.status_code == 200 and r.json()["name"] == name and len(r.json()["entries"]) == 1
    assert c.post(f"/api/playlists/{quote(name, safe='')}/rename", json={"new": "Rock / Metal"}).status_code == 200
    assert len(store.playlist_entries("Rock / Metal")) == 1
    assert c.delete(f"/api/playlists/{quote('Rock / Metal', safe='')}").status_code == 200
    assert store.playlist_entries("Rock / Metal") == []


def test_playlist_from_export_can_be_opened():
    """Playlists aus einem Datenexport standen in der Übersicht, ließen sich aber nur leer öffnen."""
    from tunebridge.models import Library, Playlist
    c = TestClient(app)
    t = Track("Song", ["Künstler"], genre="Techno", isrc="DEA000000001")
    Library(source="spotify", playlists=[Playlist(name="Aus dem Export", tracks=[t])]).save(store.config.DATA / "exports" / "spotify.json")
    d = c.get(f"/api/playlists/{quote('Aus dem Export', safe='')}").json()
    assert d["origin"] == "spotify" and [e["track"]["title"] for e in d["entries"]] == ["Song"] and d["entries"][0]["key"] == "DEA000000001"
    store.add_to_playlist("Aus dem Export", Track("Eigener", ["K"]))         # gleicher Name auf diesem PC geht vor
    d = c.get(f"/api/playlists/{quote('Aus dem Export', safe='')}").json()
    assert d["origin"] == "lokal" and [e["track"]["title"] for e in d["entries"]] == ["Eigener"]
    assert c.get("/api/playlists/Gibt%20es%20nicht").json()["entries"] == []
