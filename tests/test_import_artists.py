"""Künstlernamen beim Import: „Chase & Status“ und „Tyler, The Creator“ sind EIN Künstler. Bis v0.14.0 trennte der
Import an „&“ und „,“. Die Künstler stecken in der Song-Kennung, wenn es keine ISRC gibt – deshalb darf dieselbe
Playlist nach der Korrektur beim erneuten Import nicht doppelt landen."""
import json
import plistlib
import re

import httpx
import pytest

from tunebridge import autosync, dataexport, linkimport, playlistfile, store
from tunebridge.models import Track


# ------------------------------------------------------------------ so trennte v0.14.0 (eingefroren, nicht ändern)
def _old_file(s):
    parts = [p.strip() for p in re.split(r"\s*(?:;|,(?=\s*\S)|\s&\s|\sfeat\.?\s|\sft\.?\s)\s*", s or "") if p.strip()]
    return parts or ([s.strip()] if s and s.strip() else [])


def _old_apple_link(s):
    return [a.strip() for a in re.split(r"\s*(?:,|&)\s*", s) if a.strip()]


# ------------------------------------------------------------------ Dateien
def _csv(cell):
    text = 'Track Name,Artist Name(s)\n"Song","' + cell + '"\n'
    return playlistfile.parse("x.csv", text.encode())[1][0].artists


@pytest.mark.parametrize("cell, want", [
    ("Chase & Status", ["Chase & Status"]),
    ("Tyler, The Creator", ["Tyler, The Creator"]),
    ("tyler, the creator, Kali Uchis", ["tyler, the creator", "Kali Uchis"]),
    ("Travis Scott, Drake", ["Travis Scott", "Drake"]),
    ("Drake, The Weeknd", ["Drake", "The Weeknd"]),                          # zwei, obwohl es so ähnlich aussieht
    ("Chase & Status, Tom Grennan", ["Chase & Status", "Tom Grennan"]),
    ("Earth\\, Wind & Fire, Guest", ["Earth, Wind & Fire", "Guest"]),        # Exportify maskiert Kommas im Namen
    ("Unbekannt\\, Der, Netsky", ["Unbekannt, Der", "Netsky"]),
    ("Earth, Wind & Fire", ["Earth, Wind & Fire"]),                          # andere Programme nicht
    ("Crosby, Stills, Nash & Young;Netsky", ["Crosby, Stills, Nash & Young", "Netsky"]),
    ("10,000 Maniacs", ["10,000 Maniacs"]),
    ("blink-182, 3 Doors Down", ["blink-182", "3 Doors Down"]),
    ("Harry Connick, Jr.", ["Harry Connick, Jr."]),
    ("Sammy Davis, Jr., Netsky", ["Sammy Davis, Jr.", "Netsky"]),
    ("Drake, JR Writer", ["Drake", "JR Writer"]),
    ("Camo & Krooked feat. Marcus Layton ft. Ayah", ["Camo & Krooked", "Marcus Layton", "Ayah"]),
    ("Kavinsky", ["Kavinsky"]),
    ("", []),
])
def test_artists_in_a_table(cell, want):
    assert _csv(cell) == want


@pytest.mark.parametrize("raw, want", [
    ("Chase & Status", ["Chase & Status"]),
    ("Tyler, The Creator", ["Tyler, The Creator"]),
    ("Black Country, New Road", ["Black Country, New Road"]),
    ("HUGEL, Topic & Arash", ["HUGEL, Topic & Arash"]),                      # Apple sagt nicht, was davon ein Name ist
    ("Chase & Status feat. Bou", ["Chase & Status", "Bou"]),
    ("A; B", ["A", "B"]),
])
def test_apple_and_shazam_files_keep_the_name_as_written(raw, want):
    xml = plistlib.dumps({"Tracks": {"1": {"Track ID": 1, "Name": "Song", "Artist": raw}},
                          "Playlists": [{"Name": "P", "Playlist Items": [{"Track ID": 1}]}]})
    assert playlistfile.parse("P.xml", xml)[1][0].artists == want
    assert dataexport.parse("Mediathek.xml", xml)["playlists"][0]["tracks"][0].artists == want
    txt = f"Name\tInterpret\tKomponist\tAlbum\r\nSong\t{raw}\t\tX\r\n".encode("utf-16")
    assert playlistfile.parse("Liste.txt", txt)[1][0].artists == want
    shz = f'Shazam Library\nIndex,TagTime,Title,Artist,URL,TrackKey\n1,2026-01-02,Song,"{raw}",https://x,1\n'
    assert dataexport.parse("shazamlibrary.csv", shz.encode())["playlists"][0]["tracks"][0].artists == want


@pytest.mark.parametrize("name", ["Chase & Status", "Tyler, The Creator", "Earth, Wind & Fire", "Black Country, New Road"])
def test_spotify_data_export_names_exactly_one_artist(name):
    pl = {"playlists": [{"name": "P", "items": [{"track": {"trackName": "Song", "artistName": name}}]}]}
    assert dataexport.parse("Playlist1.json", json.dumps(pl).encode())["playlists"][0]["tracks"][0].artists == [name]
    lib = {"tracks": [{"artist": name, "track": "Song"}]}
    assert dataexport.parse("YourLibrary.json", json.dumps(lib).encode())["liked"][0].artists == [name]


# ------------------------------------------------------------------ öffentliche Links
def _page(monkeypatch, html):
    monkeypatch.setattr(httpx, "get", lambda url, **kw: httpx.Response(200, text=html, request=httpx.Request("GET", url)))


def _apple(monkeypatch, artist, links):
    song = {"title": "Song", "artistName": artist, "contentDescriptor": {"kind": "song", "identifiers": {"storeAdamID": "1"}}}
    if links is not None:
        song["subtitleLinks"] = [{"title": x, "segue": {}} for x in links]
    _page(monkeypatch, "<title>P – Apple Music</title>"
          f'<script type="application/json" id="serialized-server-data">{json.dumps([{"items": [song]}])}</script>')
    return linkimport.resolve("https://music.apple.com/de/playlist/p/pl.abc")["tracks"][0].artists


def test_apple_link_uses_the_names_apple_gives(monkeypatch):
    many = ["Justice", "Tame Impala", "SZA", "King Gizzard & The Lizard Wizard"]
    assert _apple(monkeypatch, "Justice, Tame Impala, SZA & King Gizzard & The Lizard Wizard", many) == many
    assert _apple(monkeypatch, "Chase & Status", ["Chase & Status"]) == ["Chase & Status"]
    assert _apple(monkeypatch, "Bebe Rexha & Faithless", ["Bebe Rexha", "Faithless"]) == ["Bebe Rexha", "Faithless"]
    assert _apple(monkeypatch, "Tyler, The Creator", ["Tyler, The Creator"]) == ["Tyler, The Creator"]


def test_apple_link_without_usable_names_stays_as_written(monkeypatch):
    assert _apple(monkeypatch, "Camo & Krooked", None) == ["Camo & Krooked"]
    assert _apple(monkeypatch, "Camo & Krooked", ["Album ansehen"]) == ["Camo & Krooked"]
    assert _apple(monkeypatch, "Hardwell & Sound Rush", ["Hardwell"]) == ["Hardwell & Sound Rush"]    # nichts verlieren
    assert _apple(monkeypatch, "", []) == []


def test_spotify_link_keeps_commas_inside_a_name(monkeypatch):
    """Spotify trennt Künstler mit Komma und geschütztem Leerzeichen, im Namen steht ein normales."""
    tl = [{"title": "EARFQUAKE", "subtitle": "Tyler, The Creator"}, {"title": "Neverender", "subtitle": "Justice,\xa0Tame Impala"},
          {"title": "See You Again", "subtitle": "Tyler, The Creator,\xa0Kali Uchis"}]
    ent = {"props": {"pageProps": {"state": {"data": {"entity": {"name": "P", "trackList": tl}}}}}}
    _page(monkeypatch, f'<script id="__NEXT_DATA__" type="application/json">{json.dumps(ent)}</script>')
    got = [t.artists for t in linkimport.resolve("https://open.spotify.com/playlist/abc")["tracks"]]
    assert got == [["Tyler, The Creator"], ["Justice", "Tame Impala"], ["Tyler, The Creator", "Kali Uchis"]]


# ------------------------------------------------------------------ erneuter Import
NAMES = ["Chase & Status", "Tyler, The Creator", "Earth, Wind & Fire", "HUGEL, Topic & Arash", "Kavinsky", "AC&DC",
         "Camo & Krooked feat. Ayah", "Travis Scott, Drake", "&ME, Rampa & Adam Port", "10,000 Maniacs", "Кино & Дора",
         "Justice, Tame Impala, SZA & King Gizzard & The Lizard Wizard", "Earth\\, Wind & Fire, Guest", "Simon and Garfunkel"]


@pytest.mark.parametrize("raw", NAMES)
def test_importing_again_adds_no_duplicates(raw, monkeypatch):
    new_apple = _apple(monkeypatch, raw, None)
    for n, (old, new) in enumerate([(_old_file(raw), _csv(raw)), (_old_file(raw), playlistfile._as_written(raw)),
                                    (_old_apple_link(raw), new_apple)]):
        name = f"Import {n}"
        assert store.add_to_playlist(name, Track("Song", old))                  # mit v0.14.0 importiert
        assert not store.add_to_playlist(name, Track("Song", new)), (old, new)  # dieselbe Datei noch einmal
        assert store.add_to_playlist(name, Track("Anderer Song", new))          # Neues kommt weiter dazu
        assert not store.add_to_playlist(name, Track("Anderer Song", new))
        assert len(store.playlist_entries(name)) == 2


def test_isrc_still_decides():
    """Mit ISRC zählt nur sie: Zwei Aufnahmen gleichen Namens bleiben zwei Einträge."""
    assert store.add_to_playlist("P", Track("Song", ["Chase", "Status"], isrc="GBUM71507078"))
    assert store.add_to_playlist("P", Track("Song", ["Chase & Status"], isrc="GBUM71507079"))
    assert not store.add_to_playlist("P", Track("Song", ["Chase & Status"], isrc="GBUM71507078"))


def test_sync_does_not_report_known_songs_as_new(monkeypatch):
    """Spotify-Datenexport neu geladen: Songs mit „&“ im Künstler dürfen nicht als „Neu für dich“ auftauchen."""
    def export(artists):
        return {"playlists": [{"name": "P", "tracks": [Track("Baddadan", artists), Track("Rio", ["Netsky"])]}], "liked": []}
    monkeypatch.setattr(autosync, "sources", lambda: [{"id": "spotify", "name": "Spotify", "kind": "account"}])
    monkeypatch.setattr(linkimport, "_analyse_one", lambda t: {"title": t.title, "artists": t.artists, "ids": {}})
    dataexport.save("spotify", export(["Chase", "Status"]), "alt.zip")
    autosync.run_once()                                                         # Grundstand mit v0.14.0
    dataexport.save("spotify", export(["Chase & Status"]), "neu.zip")
    assert autosync.run_once()["found"] == 0 and autosync.inbox() == []


def test_sync_knows_songs_from_an_old_import(monkeypatch):
    """Der Song liegt schon in einer eigenen Playlist, importiert mit v0.14.0: dann ist er nicht neu."""
    store.add_to_playlist("Meine", Track("Baddadan", ["Chase", "Status"]))
    lists = {"tracks": []}
    monkeypatch.setattr(autosync, "sources", lambda: [{"id": "deezer", "name": "Deezer", "kind": "profile"}])
    monkeypatch.setattr(autosync, "_collect", lambda sid, with_lists: [("P", t) for t in lists["tracks"]])
    monkeypatch.setattr(linkimport, "_analyse_one", lambda t: {"title": t.title, "artists": t.artists, "ids": {}})
    autosync.run_once()
    lists["tracks"] = [Track("Baddadan", ["Chase & Status"])]
    assert autosync.run_once()["found"] == 0
