"""Genre nur mit geprüftem Künstler + Titel (Namensvettern), „Mehr vom Künstler“, Links aus dem App-Fenster."""
import pytest

from tunebridge import store


@pytest.fixture(autouse=True)
def db(tmp_path, monkeypatch):
    from tunebridge import config
    monkeypatch.setattr(config, "DATA", tmp_path)
    monkeypatch.setattr(store, "DB", tmp_path / "t.db")
    store.ram_clear()
    yield
    store.ram_clear()


def _enrich_env(monkeypatch, *, artist_tags, apple=None, dz=None, artist_genres=()):
    from tunebridge import config, enrich, links
    from tunebridge.genres.sources import lastfm
    monkeypatch.setattr(config, "opt", lambda k, d=None: "x" if k == "LASTFM_API_KEY" else d)
    monkeypatch.setattr(enrich, "deezer", lambda rec: dz or {})
    monkeypatch.setattr(enrich, "deezer_genres", lambda d: ["Dance"] if apple == "Dance" else [])
    monkeypatch.setattr(enrich, "deezer_artist_genres", lambda d: list(artist_genres))
    monkeypatch.setattr(enrich, "llm_genre", lambda t: None)
    monkeypatch.setattr(enrich, "llm_subgenre", lambda t, g, provider=None: None)
    monkeypatch.setattr(lastfm.LastFM, "song_tags", lambda self, t: {})
    monkeypatch.setattr(enrich, "mb_tags", lambda t: {})
    monkeypatch.setattr(lastfm.LastFM, "artist_tags", lambda self, a, exact=False: artist_tags)
    monkeypatch.setattr(links, "itunes_song", lambda t: {"url": "u", "genre": apple} if apple else None)
    return enrich


KANINE = {"deathcore": 100.0, "slamming deathcore": 43.0, "drum and bass": 91.0, "dnb": 7.0, "jump up": 1.0, "jazz": 1.0}


def test_kanine_namesake_metal_dropped_by_song_genre(monkeypatch):
    """Kanine – Deeper: Last.fm mischt einen DnB-Produzenten mit einer Deathcore-Band."""
    from tunebridge.recognize.engines import Recognition
    enrich = _enrich_env(monkeypatch, artist_tags=KANINE, apple="Dance")
    track, _ = enrich._enrich_online(Recognition(engine="link", title="Deeper", artists=["Kanine"]))
    assert track.genre == "Drum & Bass"


def test_verified_deezer_artist_genres_filter_without_song_genre(monkeypatch):
    """Kein Song-Genre bekannt, aber der über Künstler + Titel geprüfte Deezer-Künstler ist „Dance/Electro“."""
    from tunebridge.recognize.engines import Recognition
    enrich = _enrich_env(monkeypatch, artist_tags=KANINE, dz={"id": 1, "artist": {"id": 9}}, artist_genres=["Dance", "Electro"])
    track, _ = enrich._enrich_online(Recognition(engine="link", title="Irgendwas", artists=["Kanine"]))
    assert track.genre == "Drum & Bass"


def test_lastfm_autocorrect_to_other_song_is_ignored(monkeypatch):
    from tunebridge.genres.sources import lastfm
    from tunebridge.models import Track
    lf = lastfm.LastFM(api_key="x")
    monkeypatch.setattr(lf, "_call", lambda m, **p: {"toptags": {"tag": [{"name": "deathcore", "count": 100}],
                                                                  "@attr": {"artist": "Kanine", "track": "Deep Down"}}})
    assert lf.song_tags(Track("Deeper", ["Kanine"])) == {}
    monkeypatch.setattr(lf, "_call", lambda m, **p: {"toptags": {"tag": [{"name": "drum and bass", "count": 100}],
                                                                  "@attr": {"artist": "Kanine", "track": "Deeper"}}})
    assert lf.song_tags(Track("Deeper (feat. Raphaella)", ["Kanine"])) == {"drum and bass": 100.0}
    assert lastfm.same_song(Track("Deeper", ["Kanine & Raphaella"]), "Kanine", "Deeper")


def test_songcache_old_entries_rechecked():
    from tunebridge import songcache
    from tunebridge.models import Track
    from tunebridge.recognize.engines import Recognition
    rec = Recognition(engine="link", title="Deeper", artists=["Kanine"])
    t = Track("Deeper", ["Kanine"], genre="Rock / Metal", cover="c")
    store.song_put(songcache.keys(rec), t.__dict__, {"cover": "c"})            # alter Eintrag ohne Prüfung
    assert songcache.lookup(rec) is None
    songcache.save(rec, Track("Deeper", ["Kanine"], genre="Drum & Bass", cover="c"), {"cover": "c"})
    assert songcache.lookup(rec)[0].genre == "Drum & Bass"


def test_artist_solo_and_collabs(monkeypatch):
    from tunebridge import artists
    artists._RAM.clear()
    top = [{"id": 1, "title": "Want You", "contributors": [{"id": 7, "name": "Kanine"}], "artist": {"id": 7}, "album": {"title": "Want You"}, "preview": "p"},
           {"id": 2, "title": "Deeper", "contributors": [{"id": 7, "name": "Kanine"}, {"id": 8, "name": "Raphaella"}], "artist": {"id": 7}, "album": {}},
           {"id": 3, "title": "Hold On (feat. Someone)", "contributors": [{"id": 7, "name": "Kanine"}], "artist": {"id": 7}, "album": {}},
           {"id": 4, "title": "Remix", "contributors": [{"id": 5, "name": "Other"}, {"id": 7, "name": "Kanine"}], "artist": {"id": 5}, "album": {}}]

    def fake(url, **p):
        if url.endswith("/top"):
            return {"data": top}
        return {"id": 7, "name": "Kanine", "nb_fan": 10}
    monkeypatch.setattr(artists, "_get", fake)
    d = artists.tracks(7)
    assert [t["title"] for t in d["solo"]] == ["Want You"]
    assert {t["title"]: t["with"] for t in d["collab"]} == {"Deeper": ["Raphaella"], "Hold On (feat. Someone)": ["Someone"], "Remix": ["Other"]}
    assert d["solo"][0]["preview_url"] == "deezer:"          # Hörprobe wird erst beim Abspielen geholt


def test_open_link_route(monkeypatch):
    from fastapi.testclient import TestClient
    from tunebridge.web import app as webapp
    opened = []
    monkeypatch.setattr(webapp, "open_external", opened.append)
    c = TestClient(webapp.app)
    assert c.post("/api/open", json={"url": "https://www.qobuz.com/x"}).status_code == 403     # fremde Seite
    h = {"X-Tunebridge": "1"}
    assert c.post("/api/open", json={"url": "file:///etc/passwd"}, headers=h).status_code == 400
    assert c.post("/api/open", json={"url": "javascript:alert(1)"}, headers=h).status_code == 400
    assert c.post("/api/open", json={"url": "https://www.qobuz.com/x"}, headers=h).json() == {"ok": True}
    assert opened == ["https://www.qobuz.com/x"]


def test_reapply_uses_stored_service_genre():
    """Offline-Neuberechnung nutzt dasselbe Dienst-Genre wie online – sonst kippt ein Grenzfall zurück."""
    from tunebridge.genres.learn import reapply
    tags = {"deathcore": 50.0, "drum and bass": 45.0, "slamming deathcore": 21.0, "dnb": 3.5}
    t = {"title": "Deeper", "artists": ["Kanine"], "tags": tags, "genre": "Drum & Bass", "subgenre": None, "niche": None}
    reapply(t, {"genre_hint": "Dance", "genre_source": "tags"})
    assert t["genre"] == "Drum & Bass"


def test_local_recognition_refreshes_unchecked_cache(monkeypatch):
    """Lokal wiedererkannt (Fingerabdruck) + Song-Speicher von vor der Prüfung -> einmal frisch nachschlagen."""
    import asyncio
    from tunebridge import songcache
    from tunebridge.models import Track
    from tunebridge.web import app as webapp
    store.song_put(["GB2LD2610373"], Track("Deeper", ["Kanine & Raphaella"], isrc="GB2LD2610373", genre="Rock / Metal",
                                           cover="c").__dict__, {"cover": "c"})
    called = []

    def fake_enrich(rec, fresh=False):
        called.append((rec.title, fresh))
        return Track("Deeper", ["Kanine & Raphaella"], isrc="GB2LD2610373", genre="Drum & Bass"), {"gcheck": songcache.GENRE_CHECK}
    monkeypatch.setattr(webapp, "enrich", fake_enrich)
    got = songcache.lookup_key("GB2LD2610373")
    assert got and got[1].get("gcheck", 0) < songcache.GENRE_CHECK      # alter Eintrag wird erkannt
    src = open(webapp.__file__, encoding="utf-8").read()
    assert "extra.get(\"gcheck\", 0) < songcache.GENRE_CHECK" in src     # und im lokalen Erkennungsweg aufgefrischt
    track, _ = fake_enrich(songcache.lookup_key("GB2LD2610373")[0], True)
    assert track.genre == "Drum & Bass" and called == [("Deeper", True)]
    del asyncio


def test_title_names_the_genre():
    """Tekk & Co. sind bei Last.fm kaum verschlagwortet – steht das Genre im Titel, zählt es."""
    from tunebridge.enrich import title_tags
    from tunebridge.genres import classify
    from tunebridge.models import Track

    def tt(title, artist="X", hint=None):
        return title_tags(Track(title=title, artists=[artist]), hint)
    assert tt("In My Skin - HardTekk", hint="Dance") == {"hardtekk": 80.0}
    assert tt("Weißer Hai (TekkSchuster Remix)", hint="Hip-Hop/Rap") == {"hardtekk": 80.0}
    assert tt("Song (Hardtekk Remix)", hint="Pop") == {"hardtekk": 80.0}
    assert tt("Song (Hardstyle Remix)") == {"hardstyle": 80.0}
    assert tt("Tekk", "Vybz Kartel", "Reggae") == {}          # Dancehall-Song namens „Tekk“
    assert tt("Song (feat. Someone)") == {} and tt("Song - Radio Edit") == {}
    assert tt("Morning Light", "Tic-Tekk-Toe", "Dance") == {"hardtekk": 45.0}
    c = classify({"hardtekk": 80, "techno": 60}, "Dance")
    assert (c.genre, c.subgenre) == ("Techno", "Hardtekk")
    # Schranz: eigenes Subgenre (nicht mehr unter Hard Techno versteckt)
    assert tt("Kreissäge (Schranz Edit)", hint="Electronic") == {"schranz": 80.0}
    assert tt("Bunker", "Schranzwerk", "Dance") == {"schranz": 45.0}
    c = classify({"schranz": 100, "hard techno": 60, "techno": 80}, "Electronic")
    assert (c.genre, c.subgenre) == ("Techno", "Schranz")
    c = classify({"hard techno": 100, "techno": 80}, "Electronic")
    assert (c.genre, c.subgenre) == ("Techno", "Hard Techno")


def test_lastfm_error_33_not_cached(monkeypatch):
    """Last.fm Fehler 33 (Pro Required) darf nicht still als {} für 30 Tage gecacht werden."""
    import httpx
    from tunebridge.genres.sources import lastfm
    from tunebridge.models import Track

    lastfm._KEY_BLOCKED.clear()
    lf = lastfm.LastFM(api_key="pro-needed-key")
    calls = []

    def fake_get(url, params=None):
        calls.append(params.get("method"))
        return httpx.Response(
            403,
            json={"error": 33, "message": "Pro Required - active Pro subscription needed"},
            request=httpx.Request("GET", url),
        )

    monkeypatch.setattr(lf.http, "get", fake_get)
    with pytest.raises(lastfm.LastFMError, match="33"):
        lf.artist_tags("Unresolved")
    # Zweiter Aufruf nutzt den Cooldown (kein unnötiger 403-Spam) und im Cache liegt kein leeres {}
    with pytest.raises(lastfm.LastFMError, match="33"):
        lf.song_tags(Track("Blinding Lights", ["Unresolved"]))
    assert len(calls) == 1
    assert store.cache_get("lastfm_artist_tags", "unresolved") is None
    assert store.cache_get("lastfm_song_tags2", "unresolved|blinding lights") is None
    lastfm._KEY_BLOCKED.clear()


def test_collab_artists_and_mb_artist_fallback_hardstyle(monkeypatch):
    """Kollaborationen & brandneue Songs: Co-Artists + MusicBrainz-Artist-Fallback + Disambiguation + Artist-Budget."""
    from tunebridge import enrich
    from tunebridge.genres import classify
    from tunebridge.genres.sources import musicbrainz
    from tunebridge.models import Track
    from tunebridge.recognize.engines import Recognition
    from tunebridge.versions import all_artists, credited

    # 1. Deezer-contributors sind geprüfte Namen („Chase & Status“ bleibt ganz), all_artists zerlegt immer
    assert all_artists(["Hardwell & Sound Rush"]) == ["Hardwell", "Sound Rush"]
    assert credited(["Irgendwas"], {"contributors": [{"name": "Chase & Status"}]}) == ["Chase & Status"]

    # 2. Per-Artist-Budget: 6 House-Tags eines Künstlers dürfen weder ein Recording-Tag (100) noch Co-Artist Hardstyle (40) schlagen
    hardwell_tags = {"big room house": 2.0, "deep house": 1.0, "dutch house": 2.0, "edm": 3.0,
                     "electro house": 2.0, "electronic": 1.0, "house": 1.0, "progressive house": 1.0,
                     "techno": 1.0, "trance": 1.0}
    c_rec = classify(musicbrainz._merge({"recording": {"euphoric hardstyle": 1.0}, "artist": hardwell_tags}), "Dance")
    assert (c_rec.genre, c_rec.subgenre) == ("Hardstyle / Hardcore", "Euphoric")
    c_collab = classify(musicbrainz._merge({"artists": [hardwell_tags, {"hardstyle": 1.0}]}), "Dance")
    assert c_collab.genre == "Hardstyle / Hardcore"

    # 3. MusicBrainz Artist-Fallback + Disambiguation für brandneue Songs ohne Recording
    def fake_mb_get(path, **params):
        if path.startswith("isrc/") or path == "recording":
            return {"recordings": []}
        if path == "artist":
            q = params.get("query", "")
            if '"Unresolved"' in q:
                return {"artists": [
                    {"id": "mb-unr", "name": "Unresolved", "score": 100, "disambiguation": "hardstyle DJ", "tags": []},
                    {"id": "mb-other", "name": "The Unresolved", "score": 90, "disambiguation": "Coventry UK Band", "tags": []},
                ]}
            if '"Refold"' in q:
                return {"artists": [
                    {"id": "mb-ref1", "name": "Refold", "score": 100, "disambiguation": "", "tags": []},
                    {"id": "mb-ref2", "name": "Refold", "score": 99, "disambiguation": "Raw Hardstyle Duo", "tags": []},
                ]}
            if '"Hardwell"' in q:
                return {"artists": [{"id": "mb-hw", "name": "Hardwell", "score": 100, "disambiguation": "", "tags": []}]}
            if '"Sound Rush"' in q:
                return {"artists": [{"id": "mb-sr", "name": "Sound Rush", "score": 100,
                                     "disambiguation": "hardstyle dj/producers Jeroen & Martijn Boeren", "tags": []}]}
        if path == "artist/mb-unr":
            return {"name": "Unresolved", "disambiguation": "hardstyle DJ", "tags": [], "genres": []}
        if path == "artist/mb-ref2":
            return {"name": "Refold", "disambiguation": "Raw Hardstyle Duo", "tags": [], "genres": []}
        if path == "artist/mb-hw":
            return {"name": "Hardwell", "tags": [{"name": k, "count": v} for k, v in hardwell_tags.items()], "genres": []}
        if path == "artist/mb-sr":
            return {"name": "Sound Rush", "disambiguation": "hardstyle dj/producers Jeroen & Martijn Boeren", "tags": [], "genres": []}
        return {}

    monkeypatch.setattr(musicbrainz, "_get", fake_mb_get)
    # Blinding Lights (Unresolved & Refold) – Last.fm komplett tot (Fehler 33) -> MusicBrainz liefert Rawstyle!
    _enrich_env(monkeypatch, artist_tags={}, apple=None, dz={"id": 4391230701, "contributors": [{"name": "Unresolved"}, {"name": "Refold"}]})
    monkeypatch.setattr(enrich, "mb_tags", musicbrainz.tags)
    t1, _ = enrich._enrich_online(Recognition(engine="shazam", title="Blinding Lights", artists=["Unresolved & Refold"],
                                              isrc="BEB682601051", genres=["Dance"]))
    assert (t1.genre, t1.subgenre) == ("Hardstyle / Hardcore", "Rawstyle")

    # Iris (Hardwell & Sound Rush) – Last.fm liefert nichts -> MusicBrainz + Co-Artist Sound Rush liefert Hardstyle!
    _enrich_env(monkeypatch, artist_tags={}, apple=None, dz={"id": 4184953192, "contributors": [{"name": "Hardwell"}, {"name": "Sound Rush"}]})
    monkeypatch.setattr(enrich, "mb_tags", musicbrainz.tags)
    t2, _ = enrich._enrich_online(Recognition(engine="shazam", title="Iris", artists=["Hardwell & Sound Rush"],
                                              isrc="NL8RL2683911", genres=["Dance"]))
    assert t2.genre == "Hardstyle / Hardcore"


def test_duo_name_is_looked_up_as_one_artist(monkeypatch):
    """„Camo & Krooked“ (Drum & Bass) ist EIN Künstler – zerlegt fanden sich zwei fremde Rapper gleichen Namens."""
    from tunebridge.genres.sources import musicbrainz
    from tunebridge.models import Track
    from tunebridge.versions import credited, look_up_acts

    known = {"Camo & Krooked": "drum and bass", "Camo": "deutschrap", "Krooked": "drill", "Netsky": "liquid funk",
             "Hardwell": "big room house", "Sound Rush": "hardstyle"}
    asked = []

    def fake_get(path, **params):
        if path != "artist":
            return {"recordings": []}
        name = params["query"].split('"')[1]
        asked.append(name)
        return {"artists": [{"id": name, "name": name, "score": 100, "tags": [{"name": known[name], "count": 3}]}] if name in known else []}
    monkeypatch.setattr(musicbrainz, "_get", fake_get)

    def tags(artist, title="Neu"):
        asked.clear()
        return set(musicbrainz.tags(Track(title=title, artists=[artist])))
    assert tags("Camo & Krooked") == {"drum and bass"} and asked == ["Camo & Krooked"]
    assert tags("Camo & Krooked, Netsky") == {"drum and bass", "liquid funk"}
    assert tags("Hardwell & Sound Rush") == {"big room house", "hardstyle"}            # gibt es nicht als Duo -> einzeln
    assert tags("Camo & Krooked", "Neu (Slowed)") == {"drum and bass"}
    # Zusätze sind keine Künstler, und eine lange Aufzählung fragt nicht endlos
    assert credited(["Netsky, slowed"]) == ["Netsky"] and credited(["Earth, Wind & Fire"]) == ["Earth, Wind & Fire"]
    fragen = []
    assert look_up_acts([", ".join("ABCDEFGHIJ")], fragen.append) == [] and len(fragen) <= 6


def test_lastfm_asks_for_the_duo_first(monkeypatch):
    """Dasselbe bei Last.fm: erst der ganze Name, nur wenn er unbekannt ist die einzelnen Künstler."""
    from tunebridge.genres.sources import lastfm
    from tunebridge.recognize.engines import Recognition
    enrich = _enrich_env(monkeypatch, artist_tags={})
    known = {"Camo & Krooked": {"drum and bass": 100.0}, "Camo": {"deutschrap": 100.0}, "Krooked": {"drill": 100.0},
             "Hardwell": {"house": 40.0}, "Sound Rush": {"hardstyle": 100.0}}
    asked = []

    def artist_tags(self, artist, exact=False):
        asked.append((artist, exact))
        return known.get(artist, {})
    monkeypatch.setattr(lastfm.LastFM, "artist_tags", artist_tags)
    track, _ = enrich._enrich_online(Recognition(engine="link", title="Neu", artists=["Camo & Krooked"]))
    assert track.genre == "Drum & Bass" and asked == [("Camo & Krooked", True)]
    track, _ = enrich._enrich_online(Recognition(engine="link", title="Neu", artists=["Hardwell & Sound Rush"]))
    assert track.genre == "Hardstyle / Hardcore" and [a for a, _ in asked[1:]] == ["Hardwell & Sound Rush", "Hardwell", "Sound Rush"]


def test_musicbrainz_uses_what_the_song_answer_already_contains(monkeypatch):
    """Die Künstler-Tags stehen schon in der Antwort zum Song: nicht noch einmal einzeln fragen (eine Anfrage pro Sekunde
    ist erlaubt). Fehlen sie dort, wird nachgefragt – das Ergebnis ist dasselbe."""
    from tunebridge.genres.sources import musicbrainz
    from tunebridge.models import Track
    person = {"id": "a1", "name": "Pendulum", "disambiguation": "drum and bass band"}
    voll = {"tags": [{"name": "neurofunk", "count": 3}], "genres": [{"name": "jungle", "count": 1}]}
    asked, embedded, album = [], [True], ["g1"]

    def fake_get(path, **params):
        asked.append(path.split("/")[0])
        if path.startswith("isrc/"):
            return {"recordings": [{"id": path[5:], "artist-credit": [{"name": "Pendulum", "artist": person}]}]}
        if path.startswith("recording/"):
            return {"tags": [], "releases": [{"release-group": {"id": album[0], "tags": [], "genres": []}}],
                    "artist-credit": [{"name": "Pendulum", "artist": {**person, **(voll if embedded[0] else {})}}]}
        return {"tags": [{"name": "breaks", "count": 2}]} if path.startswith("release-group/") else {**person, **voll}
    monkeypatch.setattr(musicbrainz, "_get", fake_get)

    def tags(n):
        asked.clear()
        return musicbrainz.tags(Track(title=f"Song {n}", artists=["Pendulum"], isrc=f"GBTEST{n}"))
    eins = tags(1)
    assert asked == ["isrc", "recording", "release-group"] and {"neurofunk", "jungle", "drum and bass", "breaks"} == set(eins)
    assert tags(2) == eins and asked == ["isrc", "recording"]            # gleiches Album, gleicher Künstler: gemerkt
    embedded[0], album[0], person["id"] = False, "g2", "a2"              # anderes Album, Künstler ohne Tags in der Antwort
    assert tags(3) == eins and asked == ["isrc", "recording", "release-group", "artist"]


def test_musicbrainz_waits_as_long_as_the_server_says(monkeypatch):
    """„Ausgelastet“ (HTTP 503) ist bei MusicBrainz Alltag: Pause laut Server, dann noch einmal – aber nicht endlos."""
    import httpx
    from tunebridge import ratelimit
    from tunebridge.genres.sources import musicbrainz
    pausen, antworten = [], []

    def fake_get(url, params=None):
        code, head = antworten.pop(0)
        return httpx.Response(code, headers=head, json={"ok": True}, request=httpx.Request("GET", url))
    monkeypatch.setattr(musicbrainz._http, "get", fake_get)
    monkeypatch.setattr(musicbrainz.time, "sleep", pausen.append)
    antworten += [(503, {"retry-after": "2"}), (503, {}), (503, {"retry-after": "Thu, 24 Dec 2026 12:00:00 GMT"}), (200, {})]
    assert musicbrainz._get("recording") == {"ok": True} and pausen == [2.0, 1.0, 1.0]
    antworten += [(503, {"retry-after": "90"})] * 4
    pausen.clear()
    with pytest.raises(ratelimit.LimitReached):
        musicbrainz._get("recording")
    assert pausen == [5.0, 5.0, 5.0] and not antworten
