"""Link-Import, Kauf-Links ohne Provision, KI-Musik-Hinweise, KI-Anbieter-Einwilligung."""

import pytest

from tunebridge.models import Track


@pytest.fixture
def db(tmp_path, monkeypatch):
    from tunebridge import config, store
    monkeypatch.setattr(config, "DATA", tmp_path)
    monkeypatch.setattr(store, "DB", tmp_path / "t.db")
    return store


@pytest.mark.parametrize("url,exp", [
    ("https://www.deezer.com/de/playlist/123", ("deezer", "playlist", "123")),
    ("https://open.spotify.com/intl-de/album/4aawyAB9vmqN3uQ7FjRGTy?si=x", ("spotify", "album", "4aawyAB9vmqN3uQ7FjRGTy")),
    ("https://tidal.com/browse/playlist/0b5df380-47d3-48fe-ae66-8f0dba90b1ee", ("tidal", "playlist", "0b5df380-47d3-48fe-ae66-8f0dba90b1ee")),
    ("https://music.apple.com/de/album/x/1440857781?i=1440857795", ("apple", "track", "1440857795")),
    ("https://music.youtube.com/watch?v=abc&list=RDx", ("youtube", "track", "abc")),
    ("https://www.youtube.com/playlist?list=PL1", ("youtube", "playlist", "PL1")),
])
def test_parse_links(url, exp):
    from tunebridge import linkimport
    p = linkimport.parse(url)
    assert (p["service"], p["kind"], p["id"]) == exp


def test_unknown_link():
    from tunebridge import linkimport
    with pytest.raises(linkimport.LinkError):
        linkimport.parse("https://example.com/song")


def test_split_youtube_title():
    from tunebridge.linkimport import split_title
    assert split_title("Netsky - Come Alive (Official Video)") == (["Netsky"], "Come Alive")
    assert split_title("Come Alive", "Netsky - Topic") == (["Netsky"], "Come Alive")


def test_buy_links_have_no_affiliate(db):
    from tunebridge import links
    shops = links.buy_links(Track(title="One More Time", artists=["Daft Punk"]))
    tiers = [s["tier"] for s in shops]                 # beste Qualität zuerst: Hi-Res -> verlustfrei -> MP3/AAC
    rank = {"hires": 0, "lossless": 1, "lossy": 2}
    assert tiers == sorted(tiers, key=rank.get) and tiers[0] == "hires" and tiers[-1] == "lossy"
    assert all(s["format"] for s in shops)
    for s in shops:
        assert not any(k in s["url"].lower() for k in ("tag=", "affiliate", "at=", "ref=", "partner"))


def test_ai_hints(db):
    from tunebridge import aidetect
    ai = Track(title="Dust on the Wind", artists=["The Velvet Sundown"], tags={"ai": 100, "ai slop": 60, "rock": 50})
    assert aidetect.check(ai)["status"] in ("hinweis", "wahrscheinlich")
    assert aidetect.check(Track(title="x", artists=["Y"], tags={"rock": 100}))["status"] == "kein_hinweis"
    assert aidetect.check(Track(title="Story", artists=["AI"], tags={"ai": 100, "j-pop": 80}))["status"] == "kein_hinweis"
    assert aidetect.check(Track(title="x", artists=["Y"]), {"label": "Made with Suno"})["status"] != "kein_hinweis"
    aidetect.mark(ai, "mensch")
    assert aidetect.check(ai)["status"] == "markiert_mensch"
    aidetect.mark(ai, None)
    assert aidetect.check(ai)["status"] != "markiert_mensch"


@pytest.mark.parametrize("path,body", [
    ("/api/storage/clear", {"what": ["songs", "fingerprints", "tags", "similar", "links", "other"]}),
    ("/api/privacy/clear", {"cache": True}),
])
def test_own_ai_marks_survive_clearing_caches(db, path, body):
    """Eigene Markierungen sind eine Eingabe des Nutzers, kein Zwischenspeicher: Leeren darf sie nicht mitnehmen."""
    from fastapi.testclient import TestClient
    from tunebridge import aidetect, store
    from tunebridge.web.app import app
    ki, mensch = Track(title="Eins", artists=["A"]), Track(title="Zwei", artists=["B"])
    aidetect.mark(ki, "ki")
    aidetect.mark(mensch, "mensch")
    c = TestClient(app)
    other = lambda: next(r for r in c.get("/api/storage").json()["rows"] if r["id"] == "other")["count"]  # noqa: E731
    assert other() == 0                                  # zählt auch nicht als etwas, das man leeren kann
    store.cache_set("audiofeat", "x", {"bpm": 174})
    assert other() == 1
    assert c.post(path, json=body).status_code == 200
    assert store.cache_get("audiofeat", "x") is None     # das Übrige ist wirklich weg
    assert aidetect.user_mark(ki) == "ki" and aidetect.user_mark(mensch) == "mensch"
    assert aidetect.check(ki)["status"] == "markiert_ki"


def test_cloud_ai_needs_key_and_consent(db, monkeypatch):
    from tunebridge import ai, config
    monkeypatch.delenv("TB_OPENAI_KEY", raising=False)
    monkeypatch.setattr(config, "CONFIG_FILE", db.DB.parent / "c.env")
    monkeypatch.setattr(config, "CONFIG_DIR", db.DB.parent)
    ai.save_settings({"provider": "openai"})
    assert ai.settings()["auto_genre"] is False          # Cloud: automatisch aus
    assert not ai.ready()[0] and "Schlüssel" in ai.ready()[1]
    ai.save_settings({"key": "sk-test"})
    assert not ai.ready()[0] and "zustimmen" in ai.ready()[1]
    ai.save_settings({"consent": {"openai": True}})
    assert ai.ready()[0]
    with pytest.raises(ai.AIError):
        ai.ask_auto("x") or ai.ask("x")                  # kein Modell gewählt -> sauberer Fehler


def test_spotify_public_embed_without_login_and_fallback(monkeypatch):
    import json
    import httpx
    from tunebridge import linkimport
    from tunebridge.providers import get_provider

    sp = get_provider("spotify")
    monkeypatch.setattr(sp, "tok", {})
    payload = {"props": {"pageProps": {"state": {"data": {"entity": {
        "name": "Hardstyle Remixes",
        "coverArt": {"sources": [{"url": "https://img/cover.jpg"}]},
        "trackList": [
            {"title": "Blinding Lights", "subtitle": "Unresolved,\xa0Refold",
             "uri": "spotify:track:1t3mYXwkwewpaQDUAYT8xU", "duration": 178875},
            {"title": "Iris", "subtitle": "Hardwell, Sound Rush",
             "uri": "spotify:track:2REERyq54pbjeAuddwqJkR", "duration": 203334},
        ],
    }}}}}}
    html_body = f'<html><script id="__NEXT_DATA__" type="application/json">{json.dumps(payload)}</script></html>'

    def fake_get(url, **kw):
        assert "open.spotify.com/embed/playlist/37i9dQZF1DWWz3YvZd9NIz" in url
        return httpx.Response(200, text=html_body, request=httpx.Request("GET", url))

    monkeypatch.setattr(httpx, "get", fake_get)
    res = linkimport.resolve("https://open.spotify.com/playlist/37i9dQZF1DWWz3YvZd9NIz?si=abc")
    assert res["service"] == "spotify" and res["name"] == "Hardstyle Remixes"
    assert len(res["tracks"]) == 2
    assert res["tracks"][0].artists == ["Unresolved", "Refold"]
    assert res["tracks"][0].ids == {"spotify": "1t3mYXwkwewpaQDUAYT8xU"}
    assert res["tracks"][1].duration_ms == 203334

    # Auch wenn Spotify verbunden ist, aber Web API 404/403 meldet (z. B. 37i9dQZF1D…): automatischer Embed-Fallback
    monkeypatch.setattr(sp, "tok", {"access_token": "tok"})
    monkeypatch.setattr(sp, "playlist_name", lambda pid: (_ for _ in ()).throw(RuntimeError("404")))
    res2 = linkimport.resolve("https://open.spotify.com/playlist/37i9dQZF1DWWz3YvZd9NIz")
    assert len(res2["tracks"]) == 2

    # Einzel-Song per Embed
    track_payload = {"props": {"pageProps": {"state": {"data": {"entity": {
        "name": "Blinding Lights",
        "artists": [{"name": "Unresolved"}, {"name": "Refold"}],
        "duration": 178875,
        "audioPreview": {"url": "https://p.scdn.co/mp3-preview/abc"},
    }}}}}}
    monkeypatch.setattr(sp, "tok", {})
    monkeypatch.setattr(httpx, "get", lambda url, **kw: httpx.Response(
        200, text=f'<script id="__NEXT_DATA__" type="application/json">{json.dumps(track_payload)}</script>',
        request=httpx.Request("GET", url)))
    res3 = linkimport.resolve("https://open.spotify.com/track/1t3mYXwkwewpaQDUAYT8xU")
    assert res3["tracks"][0].title == "Blinding Lights" and res3["tracks"][0].artists == ["Unresolved", "Refold"]


def test_apple_and_youtube_public_playlists_without_login(monkeypatch):
    import json
    import httpx
    from tunebridge import config, linkimport

    # Apple Music Playlist aus serialized-server-data + ld+json
    ld = {"@type": "MusicPlaylist", "name": "Today's Hits"}
    ser = [{"items": [
        {"title": "Song A", "artistName": "Artist 1 & Artist 2", "duration": 180000,
         "subtitleLinks": [{"title": "Artist 1"}, {"title": "Artist 2"}],
         "contentDescriptor": {"kind": "song", "identifiers": {"storeAdamID": "111"}}},
        {"title": "Song B", "artistName": "Artist 3", "duration": 200000, "subtitleLinks": [{"title": "Artist 3"}],
         "contentDescriptor": {"kind": "song", "identifiers": {"storeAdamID": "222"}}},
    ]}]
    apple_html = (f'<script type="application/ld+json">{json.dumps(ld)}</script>'
                  f'<script type="application/json" id="serialized-server-data">{json.dumps(ser)}</script>')
    monkeypatch.setattr(httpx, "get", lambda url, **kw: httpx.Response(200, text=apple_html, request=httpx.Request("GET", url)))
    res_a = linkimport.resolve("https://music.apple.com/de/playlist/todays-hits/pl.abc123")
    assert res_a["name"] == "Today's Hits" and len(res_a["tracks"]) == 2
    assert res_a["tracks"][0].artists == ["Artist 1", "Artist 2"] and res_a["tracks"][0].ids == {"apple": "111"}

    # YouTube Playlist ohne API-Key (2026er lockupViewModel + klassisches playlistVideoRenderer)
    monkeypatch.setattr(config, "opt", lambda k, d=None: None if k == "YOUTUBE_API_KEY" else d)
    yt_data = {
        "metadata": {"playlistMetadataRenderer": {"title": "Hardstyle Mix"}},
        "contents": [
            {"lockupViewModel": {
                "contentId": "vid1",
                "metadata": {"lockupMetadataViewModel": {
                    "title": {"content": "Ran-D - Zombie (Official Video)"},
                    "metadata": {"contentMetadataViewModel": {"metadataRows": [
                        {"metadataParts": [{"text": {"content": "Ran-D"}}]}
                    ]}},
                }},
            }},
            {"playlistVideoRenderer": {
                "videoId": "vid2",
                "title": {"runs": [{"text": "Sound Rush - Transform"}]},
                "shortBylineText": {"runs": [{"text": "Sound Rush"}]},
            }},
            {"playlistVideoRenderer": {"videoId": "vid3", "title": {"runs": [{"text": "Private video"}]}}},
        ],
    }
    yt_html = f"<script>var ytInitialData = {json.dumps(yt_data)};</script>"
    monkeypatch.setattr(httpx, "get", lambda url, **kw: httpx.Response(200, text=yt_html, request=httpx.Request("GET", url)))
    res_y = linkimport.resolve("https://www.youtube.com/playlist?list=PLtest123")
    assert res_y["name"] == "Hardstyle Mix" and [(t.artists, t.title, t.ids["youtube"]) for t in res_y["tracks"]] == [
        (["Ran-D"], "Zombie", "vid1"),
        (["Sound Rush"], "Transform", "vid2"),
    ]


def test_transfer_direct_from_public_url(db, monkeypatch):
    import time
    from fastapi.testclient import TestClient
    from tunebridge import linkimport, transfer
    from tunebridge.web import app as webapp

    monkeypatch.setattr(linkimport, "resolve", lambda url: {
        "service": "spotify", "kind": "playlist", "id": "37i9dQZF1DWWz3YvZd9NIz",
        "name": "Hardstyle Remixes",
        "tracks": [Track(title="Iris", artists=["Hardwell", "Sound Rush"], ids={"spotify": "sp1"})],
    })
    c = TestClient(webapp.app)
    r = c.post("/api/transfer/resolve", json={"url": "https://open.spotify.com/playlist/37i9dQZF1DWWz3YvZd9NIz"})
    assert r.status_code == 200
    meta = r.json()
    assert meta["service"] == "spotify" and meta["name"] == "Hardstyle Remixes" and meta["count"] == 1

    tr = c.get(f"/api/transfer/resolve/{meta['id']}/tracks")
    assert tr.status_code == 200 and tr.json()[0]["title"] == "Iris"

    go = c.post("/api/transfer", json={"src": "url", "src_id": meta["id"], "dst": "local", "name": "Meine Hardstyle"})
    assert go.status_code == 200
    jid = go.json()["job"]
    for _ in range(50):
        j = transfer.job(jid)
        if j["state"] in ("done", "error"):
            break
        time.sleep(0.02)
    assert j["state"] == "done" and j["found"] == 1 and j["added"] == 1
    pls = {p.name: p.tracks for p in db.local_playlists()}
    assert "Meine Hardstyle" in pls and pls["Meine Hardstyle"][0].title == "Iris"


@pytest.mark.parametrize("url,n,limited", [
    ("https://open.spotify.com/playlist/37i9dQZF1DWWz3YvZd9NIz", 100, True),
    ("https://open.spotify.com/playlist/37i9dQZF1DWWz3YvZd9NIz", 42, False),
    ("https://open.spotify.com/album/37i9dQZF1DWWz3YvZd9NIz", 100, False),      # Alben kürzt der Dienst nicht
    ("https://www.deezer.com/de/playlist/123", 100, False),                     # Deezer liefert alle
])
def test_link_import_says_when_playlist_is_cut_at_100(monkeypatch, url, n, limited):
    """„Link oder Datei“ sagt wie „Übertragen“ dazu, wenn der Dienst nur die ersten 100 Songs zeigt."""
    from tunebridge import linkimport
    tracks = [Track(title=f"Song {i}", artists=["A"]) for i in range(n)]
    for fn in ("_spotify", "_deezer"):
        monkeypatch.setattr(linkimport, fn, lambda kind, i: ("Liste", list(tracks)))
    monkeypatch.setattr(linkimport, "_genres", lambda job: None)
    job = {"url": url, "cancel": False, "state": "queued"}
    linkimport._run_inner(job)
    assert (job["total"], job["cut"], job["limited"]) == (n, 0, limited)
    assert "limited" not in linkimport._HIDDEN                                  # kommt in der Oberfläche an
    assert linkimport.resolve_quick(url)["limited"] is limited                  # dieselbe Regel wie beim Übertragen
