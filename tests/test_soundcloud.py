"""Songs, die es nur bei SoundCloud gibt: Links einlesen und das Genre nehmen, das der Künstler selbst angegeben hat.
Ohne Netz – die API ist im offiziellen Format nachgebaut (developers.soundcloud.com, OpenAPI)."""
import time
from urllib.parse import unquote

import httpx
import pytest

from tunebridge import config, enrich, genredb, linkimport, links, providers, pubdir, ratelimit, services, songcache, store
from tunebridge.genres import classify, learn, recheck
from tunebridge.genres.classify import set_learned
from tunebridge.genres.sources import lastfm
from tunebridge.genres.sources import soundcloud as sc
from tunebridge.models import Track
from tunebridge.providers.soundcloud import SoundCloud, to_track
from tunebridge.recognize.engines import Recognition

SDP = "https://soundcloud.com/miamoorg/sdp-moorg-bootleg"
PEACE = "https://soundcloud.com/flourish-core/flourish-core-ifoundpeace-ft-ansiedad-auditiva"
SHARED = "?si=0123abcd&utm_source=clipboard&utm_medium=text&utm_campaign=social_sharing"
LIST = "Unsortiert"


class Api:
    """api.soundcloud.com: /resolve leitet auf den Song weiter, Künstler haben Uploads, Playlists ihre Songs."""
    def __init__(self):
        self.songs, self.sets, self.calls, self.answers = {}, {}, [], []
        self.search = False

    def song(self, url, title, genre="", tags="", artist=None):
        artist = artist or url.split("/")[3]
        n = len(self.songs) + 1
        self.songs[url] = {
            "kind": "track", "id": n, "urn": f"soundcloud:tracks:{n}", "title": title, "genre": genre, "tag_list": tags, "duration": 111_000,
            "permalink_url": url + "?utm_medium=api&utm_campaign=social_sharing&utm_source=id_12345", "artwork_url": "https://i1.sndcdn.com/a-large.jpg",
            "user": {"urn": f"soundcloud:users:{artist}", "username": artist, "city": "Irgendwo", "permalink_url": f"https://soundcloud.com/{artist}"}}
        return self.songs[url]

    def playlist(self, url, title, songs):
        self.sets[url] = {"kind": "playlist", "id": 900 + len(self.sets), "title": title, "track_count": len(songs), "tracks": [self.songs[u] for u in songs]}

    @property
    def paths(self):
        return [p for p, _ in self.calls]

    def __call__(self, request):
        path, q = unquote(request.url.path), dict(request.url.params)
        self.calls.append((path, q))
        assert request.url.host == "api.soundcloud.com" and request.headers["authorization"] == "OAuth t"
        if self.answers and (status := self.answers.pop(0)) != 200:
            return httpx.Response(status, headers={"retry-after": "0.05"} if status == 429 else {})
        if path == "/resolve":
            d = self.songs.get(q["url"]) or self.sets.get(q["url"])
            where = d and (f"/tracks/{d['id']}" if d["kind"] == "track" else f"/playlists/{d['id']}")
            return httpx.Response(302, headers={"location": f"https://api.soundcloud.com{where}"}) if d else httpx.Response(404)
        for d in (*self.songs.values(), *self.sets.values()):
            if path == f"/{d['kind']}s/{d['id']}":
                return httpx.Response(200, json=d)
        if path == "/tracks" and self.search:
            return httpx.Response(200, json={"collection": list(self.songs.values())})
        if path.startswith("/users/"):
            return httpx.Response(200, json={"next_href": None, "collection": [d for d in self.songs.values() if path == f"/users/{d['user']['urn']}/tracks"]})
        return httpx.Response(404)


@pytest.fixture
def api(monkeypatch):
    """SoundCloud mit verbundenem Konto."""
    a = Api()
    lim = ratelimit.LIMITS["soundcloud"]
    lim.hits.clear()
    monkeypatch.setattr(lim, "paused_until", 0.0)
    monkeypatch.setattr("tunebridge.providers.soundcloud._http", httpx.Client(
        transport=httpx.MockTransport(a), follow_redirects=True, event_hooks=ratelimit.httpx_hooks("soundcloud", max_wait=3)))
    for name in ("_seen", "_usual"):
        monkeypatch.setattr(sc, name, {})
    monkeypatch.setattr(sc, "_refused", ("", 0.0))
    monkeypatch.setenv("SOUNDCLOUD_CLIENT_ID", "c")
    monkeypatch.setenv("SOUNDCLOUD_CLIENT_SECRET", "s")
    a.account = SoundCloud()
    a.account.tok = {"access_token": "t", "refresh_token": "r", "expires": time.time() + 999}
    monkeypatch.setitem(providers._instances, "soundcloud", a.account)
    return a


@pytest.fixture(autouse=True)
def others(monkeypatch):
    """Die übrigen Dienste. Sie kennen die Songs nicht, wenn ein Test nichts anderes sagt; asked: wer gefragt wurde."""
    class Others:
        apple = None
        song_tags: dict = {}
        artist_tags: dict = {}
        musicbrainz: dict = {}
        ai: str | None = None
        asked: list = []
    o = Others()
    o.asked = []
    opt = config.opt
    monkeypatch.setattr(config, "opt", lambda k: "x" if k == "LASTFM_API_KEY" else opt(k))
    monkeypatch.setattr(enrich, "deezer", lambda rec, strict=False: {})
    monkeypatch.setattr(links, "itunes_song", lambda t: {"url": "u", "genre": o.apple} if o.apple else None)
    monkeypatch.setattr(lastfm, "lookup_track", lambda t: t)
    monkeypatch.setattr(lastfm.LastFM, "song_tags", lambda self, t: dict(o.song_tags))
    monkeypatch.setattr(lastfm.LastFM, "artist_tags", lambda self, a, exact=False: o.asked.append("Last.fm") or dict(o.artist_tags))
    monkeypatch.setattr(enrich, "mb_tags", lambda t: o.asked.append("MusicBrainz") or dict(o.musicbrainz))
    monkeypatch.setattr(enrich, "_ai", lambda prompt, provider=None: o.asked.append(prompt) or o.ai)
    monkeypatch.setattr("tunebridge.ai.ready", lambda *a: (o.ai is not None, ""))
    monkeypatch.setattr(recheck, "_job", None)
    monkeypatch.setattr(recheck, "PAUSE", 0.0)
    set_learned({})
    yield o
    set_learned({})


def look_up(url=SDP, title="SDP (MOORG BOOTLEG)", artist="miamoorg"):
    return enrich.look_up(Recognition("link", title, [artist], links={"soundcloud": url}))


def result(track):
    return track.genre, track.subgenre


# ------------------------------------------------------------------ Was der Künstler angibt -> Genre der App
@pytest.mark.parametrize("genre, tags, expected", [
    ("Dubstep", "", ["Dubstep", None]),
    ("Dubstep", "riddim bass heavy", ["Dubstep", "Riddim"]),
    ("Riddim", "dubstep tearout", ["Dubstep", "Riddim"]),
    ("Dubstep", '"Tearout Dubstep" free', ["Dubstep", "Brostep / Tearout"]),
    ("RIDDIM DUBSTEP", "", ["Dubstep", "Riddim"]),
    ("Dubstep Riddim Bass", "", ["Dubstep", "Riddim"]),
    ("Riddim", "dancehall reggae", ["Reggae / Dancehall", None]),            # im Reggae heißt jedes Instrumental so
    ("Drum & Bass", "jungle dnb", ["Drum & Bass", None]),                    # „jungle“ steht oft nur als Beiwort dabei …
    ("Jungle", "dnb", ["Drum & Bass", "Jungle"]),                            # … hier ist es gemeint
    ("Drum & Bass", "liquid", ["Drum & Bass", "Liquid"]),
    ("Trap", "", ["Trap / Future Bass", None]),
    ("Trap", 'rap "type beat"', ["Hip-Hop", "Trap Rap"]),
    ("House / Techno", "house deephouse", ["House", "Deep House"]),
    ("Electronic", "wave hardwave", ["Trap / Future Bass", "Wave"]),         # grobes Feld: Die Schlagwörter sagen es genauer
    ("", "drumandbass", ["Drum & Bass", None]),                              # dort ohne Leerzeichen üblich
    ("", "epic dark dubstep", ["Dubstep", None]),                            # Stimmungen stimmen nicht mit ab
    ("Techno", "house trance dubstep", ["Techno", None]),                    # breit gestreut: Es gilt das Feld
    ("Hip-hop & Rap", "", ["Hip-Hop", None]), ("R&B & Soul", "", ["R&B / Soul", None]), ("Jazz & Blues", "", ["Jazz / Funk", None]),
    ("Folk & Singer-Songwriter", "", ["Country / Folk", None]), ("Triphop", "", ["Ambient / Chill", "Downtempo / Chillout"]),
])
def test_statement_of_the_artist(genre, tags, expected):
    c = classify({}, given=sc.names({"genre": genre, "tag_list": tags}))
    assert [c.genre, c.subgenre] == expected


@pytest.mark.parametrize("genre, tags", [
    (None, None), ("", ""), ("Electronic", ""), ("Dance & EDM", ""), ("World", ""), ("Comedy", ""), ("Podcast", ""),
    ("Bootleg", "bootleg mashup remix"), ("Freestyle", ""),                  # die Art des Uploads, kein Genre
    ("", "dubstep trap house techno"), ("Dubstep, Trap", ""), ("", "chill"), ("New House Order", ""),
])
def test_statement_that_says_nothing(genre, tags):
    assert sc.names({"genre": genre, "tag_list": tags}) == []


def test_many_styles_say_nothing_about_the_style():
    """Wer alle Spielarten aufzählt, will gefunden werden."""
    assert sc.names({"genre": "Drum & Bass", "tag_list": "liquid neurofunk jumpup rollers"}) == ["drum and bass"]


@pytest.mark.parametrize("url, expected", [
    (SDP + SHARED, SDP), (SDP + "?in=miamoorg/sets/dubs", SDP), (SDP + "/#t=0:30", SDP), (SDP.replace("https://", "http://m."), SDP),
    (SDP + "/s-Ab12" + SHARED, SDP + "/s-Ab12"),                             # nicht öffentlich, nur mit diesem Link
    ("3", ""), ("", ""), ("file:///home/jemand/lied.mp3", ""),
])
def test_address_without_tracking(url, expected):
    assert sc.song_url(url) == expected


# ------------------------------------------------------------------ Links
@pytest.fixture
def web(monkeypatch):
    """Kurzlinks und oEmbed – das, was ohne Konto geht."""
    seen = []

    def head(url, **kw):
        seen.append(("HEAD", url, kw["follow_redirects"]))
        return httpx.Response(302, headers={"location": SDP + SHARED} if url.endswith("/U53I") else {}, request=httpx.Request("HEAD", url))

    def get(url, params=None, **kw):
        seen.append(("GET", url, params))
        known = {SDP: ("SDP (MOORG BOOTLEG) by miamoorg", "miamoorg", "https://i1.sndcdn.com/x-t500x500.jpg"),
                 PEACE: ("IfoundPeace (Ft. ansiedad auditiva) by Flourish Core", "Flourish Core", "https://soundcloud.com/images/fb_placeholder.png")}
        title, author, image = known.get(params["url"], ("", "", ""))
        return httpx.Response(200 if title else 404, json={"title": title, "author_name": author, "thumbnail_url": image},
                              request=httpx.Request("GET", url))
    monkeypatch.setattr(httpx, "head", head)
    monkeypatch.setattr(httpx, "get", get)
    return seen


def test_short_link_without_account(web):
    r = linkimport.resolve("https://on.soundcloud.com/U53I")
    t = r["tracks"][0]
    assert (r["service"], r["kind"], t.title, t.artists) == ("soundcloud", "track", "SDP (MOORG BOOTLEG)", ["miamoorg"])
    assert t.ids == {"soundcloud": SDP} and t.cover == "https://i1.sndcdn.com/x-t300x300.jpg"
    # Der geteilte Link trägt eine Kennung dessen, der geteilt hat: Die App ruft ihn nie damit auf
    assert web[0] == ("HEAD", "https://on.soundcloud.com/U53I", False) and all("si=" not in str(x) and "utm" not in str(x) for x in web)


def test_placeholder_is_no_cover(web):
    t = linkimport.resolve(PEACE + SHARED)["tracks"][0]
    assert (t.title, t.artists, t.cover) == ("IfoundPeace (Ft. ansiedad auditiva)", ["Flourish Core"], None)


def test_dead_links_say_so(web):
    with pytest.raises(linkimport.LinkError, match="Kurzlink nicht"):
        linkimport.resolve("https://on.soundcloud.com/weg")
    with pytest.raises(linkimport.LinkError, match="nicht gefunden oder nicht öffentlich"):
        linkimport.resolve("https://soundcloud.com/wer/weg")
    with pytest.raises(linkimport.LinkError, match="verbundenem SoundCloud-Konto"):
        linkimport.resolve("https://soundcloud.com/wer/sets/liste")
    with pytest.raises(linkimport.LinkError, match="kenne ich nicht"):
        linkimport.parse("https://soundcloud.com/miamoorg/")


def test_link_with_account_brings_everything(api, web):
    api.song(SDP, "SDP (MOORG BOOTLEG)", "Dubstep")
    t = linkimport.resolve("https://on.soundcloud.com/U53I")["tracks"][0]
    assert (t.title, t.artists, t.duration_ms, t.cover) == ("SDP (MOORG BOOTLEG)", ["miamoorg"], 111_000, "https://i1.sndcdn.com/a-t300x300.jpg")
    assert t.ids == {"soundcloud": SDP}                # ohne die Nummer der eigenen App, die die API anhängt
    assert result(look_up()[0]) == ("Dubstep", None) and api.paths == ["/resolve", "/tracks/1"]       # das Genre kam gleich mit


def test_playlist_link(api, web):
    for n in range(3):
        api.song(f"https://soundcloud.com/wer/s{n}", f"S{n}", "Riddim")
    api.playlist("https://soundcloud.com/wer/sets/dubs", "Dubs", list(api.songs))
    r = linkimport.resolve("https://soundcloud.com/wer/sets/dubs" + SHARED)
    assert (r["kind"], r["name"], [t.title for t in r["tracks"]]) == ("playlist", "Dubs", ["S0", "S1", "S2"])
    api.sets["https://soundcloud.com/wer/sets/dubs"]["track_count"] = 700                             # lang: seitenweise nachladen
    api.account.playlist_tracks = lambda pid: [Track(f"S{n}", ["wer"]) for n in range(700)] if pid == "900" else []
    assert len(linkimport.resolve("https://soundcloud.com/wer/sets/dubs")["tracks"]) == 700
    with pytest.raises(linkimport.LinkError, match="nicht gefunden oder nicht öffentlich"):
        linkimport.resolve("https://soundcloud.com/wer/sets/geheim")


@pytest.mark.parametrize("status", [401, 404, 500])
def test_single_songs_work_without_the_api_too(api, web, status):
    api.song(SDP, "SDP (MOORG BOOTLEG)")
    api.answers = [status]
    assert linkimport.resolve(SDP)["tracks"][0].title == "SDP (MOORG BOOTLEG)" and web[-1][1].endswith("/oembed")


def test_song_stays_the_same_song(api, web):
    """Ob aus Playlist, Likes, Link oder oEmbed: gleicher Schlüssel. Sonst gälten bekannte Songs als neu."""
    d = api.song(PEACE, "IfoundPeace (Ft. ansiedad auditiva)", artist="Flourish Core")
    by_api = linkimport.resolve(PEACE)["tracks"][0]
    api.account.tok = {}
    assert store.track_key(to_track(d)) == store.track_key(by_api) == store.track_key(linkimport.resolve(PEACE)["tracks"][0])


# ------------------------------------------------------------------ Genre
def test_genre_of_the_artist_counts_when_nobody_knows_the_song(api, others):
    api.song(PEACE, "IfoundPeace", "Dubstep")
    track, extra = look_up(PEACE, "IfoundPeace", "Flourish Core")
    assert result(track) == ("Dubstep", None) and extra["genre_source"] == "soundcloud" and extra["confidence"] == 1.0
    assert extra["links"] == {"soundcloud": PEACE}
    assert others.asked == ["Last.fm", "MusicBrainz"]           # nur noch nach der Unterart


def test_with_the_style_nobody_else_is_asked(api, others):
    api.song(PEACE, "IfoundPeace", "Riddim")
    assert result(look_up(PEACE, "IfoundPeace")[0]) == ("Dubstep", "Riddim") and others.asked == []


def test_others_add_the_style_but_not_the_genre(api, others):
    """Unter „Lumen“ führt Last.fm eine Punk-Band. Der Künstler sagt „Dubstep“ – dann zählt nur, was dazu passt."""
    api.song(PEACE, "IfoundPeace", "Dubstep")
    others.artist_tags = {"punk rock": 100, "house": 90, "trap": 90, "riddim": 60}
    track, _ = look_up(PEACE, "IfoundPeace")
    assert result(track) == ("Dubstep", "Riddim")


def test_usual_genre_of_the_artist_is_an_estimate(api):
    """„SDP (MOORG BOOTLEG)“ hat bei SoundCloud kein Genre. Die übrigen Uploads des Künstlers sagen, was er macht."""
    api.song(SDP, "SDP (MOORG BOOTLEG)")
    for n, genre in enumerate(["Riddim", "Dubstep", "Dubstep", "Electronic", ""]):
        api.song(f"https://soundcloud.com/miamoorg/{n}", f"Song {n}", genre)
    track, extra = look_up()
    assert result(track) == ("Dubstep", None)                   # nur das Hauptgenre, mehr wäre geraten
    assert extra["genre_source"] == "soundcloud_artist" and extra["confidence"] == 0.3
    n = len(api.calls)
    assert result(look_up("https://soundcloud.com/miamoorg/4", "Song 4")[0]) == ("Dubstep", None)
    assert len(api.calls) == n                                  # beides schon in dieser Sitzung gelesen


@pytest.mark.parametrize("uploads", [["Dubstep", "Dubstep"], ["Dubstep", "House", "Trap", "Techno"], []])
def test_no_estimate_from_few_or_mixed_uploads(api, uploads):
    api.song(SDP, "SDP (MOORG BOOTLEG)")
    for n, genre in enumerate(uploads):
        api.song(f"https://soundcloud.com/miamoorg/{n}", f"Song {n}", genre)
    track, extra = look_up()
    assert track.genre is None and extra["soundcloud"]
    assert "Künstler hat bei SoundCloud kein Genre angegeben" in linkimport.why_no_genre(track, extra)


def test_vague_statement_is_better_than_nothing(api, others):
    api.song(PEACE, "IfoundPeace", "Dance & EDM")
    track, extra = look_up(PEACE, "IfoundPeace")
    assert result(track) == ("Electronic", None) and extra["confidence"] == 0.2
    others.artist_tags = {"thrash metal": 100, "death metal": 90}         # gleichnamige Band
    assert look_up(PEACE, "IfoundPeace")[0].genre == "Electronic"
    others.artist_tags = {"dubstep": 100}
    assert look_up(PEACE, "IfoundPeace")[0].genre == "Dubstep"


@pytest.mark.parametrize("known", [{"apple": "Hip-Hop/Rap"}, {"song_tags": {"techno": 100, "hard techno": 60}}])
def test_songs_others_know_stay_as_they_are(api, others, known):
    api.song(PEACE, "IfoundPeace", "Dubstep")
    vars(others).update(known)
    track, extra = look_up(PEACE, "IfoundPeace")
    assert track.genre in ("Hip-Hop", "Techno") and api.calls == [] and "soundcloud" not in extra


def test_vague_genre_of_a_service_is_not_enough(api, others):
    others.apple = "Dance"
    api.song(PEACE, "IfoundPeace", "Dubstep", "riddim")
    assert result(look_up(PEACE, "IfoundPeace")[0]) == ("Dubstep", "Riddim")


def test_title_goes_first(api):
    api.song(PEACE, "Lied (Hardtekk Remix)", "Dubstep")
    track, extra = look_up(PEACE, "Lied (Hardtekk Remix)")
    assert result(track) == ("Techno", "Hardtekk") and extra["genre_source"] == "tags"


# ------------------------------------------------------------------ Was SoundCloud verlangt
def test_statement_is_not_stored(api, others):
    """Aufheben darf die App nur, was sie daraus macht."""
    api.song(PEACE, "IfoundPeace", "Dubstep", '"Peaceful Riddim" meditationcore')
    others.artist_tags = {"electronic": 50}
    enrich.enrich(Recognition("link", "IfoundPeace", ["Flourish Core"], links={"soundcloud": PEACE}))
    with store._conn() as c:
        rows = [tuple(r) for r in c.execute("SELECT track, extra FROM songs")] + [tuple(r) for r in c.execute("SELECT * FROM genre_terms")]
    assert rows and not any("eaceful" in str(r) or "meditationcore" in str(r) for r in rows)
    track, extra, _ = store.song_get(["flourish core|ifoundpeace"])
    assert track["subgenre"] == "Riddim" and "riddim" not in track["tags"] and extra["genre_hint"] == "dubstep"


def test_ai_gets_nothing_of_it(api, others):
    others.ai = '{"genre": "House", "subgenre": "Riddim"}'
    api.song(PEACE, "IfoundPeace", "Dubstep")
    assert result(look_up(PEACE, "IfoundPeace")[0]) == ("Dubstep", None)
    api.song(SDP, "SDP (MOORG BOOTLEG)")
    for n in range(3):
        api.song(f"https://soundcloud.com/miamoorg/{n}", f"Song {n}", "Dubstep")
    assert look_up()[0].genre == "Dubstep"
    assert not [p for p in others.asked if "Song:" in p]


def test_ai_check_leaves_those_songs_out(api, others, monkeypatch):
    others.ai = "{}"
    api.song(PEACE, "IfoundPeace", "Dubstep")
    checked = []
    monkeypatch.setattr("tunebridge.ai.review_genres", lambda items: checked.extend(items) or [{"i": 0, "genre": "Pop", "subgenre": None, "grund": "x"}])
    monkeypatch.setattr("tunebridge.audiofeat.features", lambda *a, **k: None)
    songs = [Track("IfoundPeace", ["Flourish Core"], ids={"soundcloud": PEACE}), Track("Anderer", ["Wer"])]
    jid = services.start("local", "x", ai_check=True, preset=("Liste", songs))
    while services.job(jid)["state"] not in ("done", "error"):
        time.sleep(0.01)
    assert [it["title"] for it in checked] == ["Anderer"] and [it["genre"] for it in services.job(jid)["items"]] == ["Dubstep", "Pop"]


def test_not_without_account(others):
    track, extra = look_up()
    assert track.genre is None and "soundcloud" not in extra
    assert "Mit verbundenem SoundCloud-Konto" in linkimport.why_no_genre(track, extra)


def test_expired_login_is_tried_once(api, others):
    api.song(PEACE, "IfoundPeace", "Dubstep")
    api.answers = [401]
    for _ in range(3):
        assert look_up(PEACE, "IfoundPeace")[0].genre is None
    assert len(api.calls) == 1 and not sc.ready()
    api.account.tok["access_token"] = "neu"                     # neu verbunden: gilt sofort wieder
    assert sc.ready()


def test_pause_is_waited_out_or_leaves_the_song_open(api, others):
    api.song(PEACE, "IfoundPeace", "Dubstep")
    api.answers = [429]
    assert look_up(PEACE, "IfoundPeace")[1]["incomplete"]       # beim Erkennen nicht warten – aber auch nichts Halbes speichern
    time.sleep(0.06)
    api.answers = [429]
    with ratelimit.patient():
        track, extra = look_up(PEACE, "IfoundPeace")
    assert track.genre == "Dubstep" and "incomplete" not in extra


# ------------------------------------------------------------------ Was schon in der Sammlung ist
def saved(title, url=None, artist="wer", days=5, **extra):
    """Ein Song aus einer SoundCloud-Playlist, den die App vor `days` Tagen vergeblich nachgeschlagen hat."""
    t = Track(title=title, artists=[artist])
    x = {"confidence": 0.0, "genre_source": "tags", "genre_hint": None} | extra
    songcache.save(songcache.as_recognition(t, x), t, x)
    with store._conn() as c:
        c.execute("UPDATE songs SET ts=? WHERE json_extract(track,'$.title')=?", (time.time() - days * 86400, title))
    store.add_to_playlist(LIST, Track(title=title, artists=[artist], ids={"soundcloud": url + "?utm_medium=api&utm_source=id_1"} if url else {}))


def run():
    recheck.start()
    end = time.time() + 20
    while recheck.job()["state"] == "running":
        assert time.time() < end, "Auftrag wird nicht fertig"
        time.sleep(0.005)
    return recheck.job()


def listed():
    return {t.title: result(t) for p in store.local_playlists() if p.name == LIST for t in p.tracks}


def test_new_look_up_asks_soundcloud_once(api):
    """331 von 368 SoundCloud-Songs in „Unsortiert“ kannte kein Dienst. Dort hat sie noch niemand gesucht."""
    for title, genre in (("a", "Riddim"), ("b", ""), ("c", "Dubstep")):
        api.song(f"https://soundcloud.com/wer{title}/{title}", title, genre)
        saved(title, f"https://soundcloud.com/wer{title}/{title}")
    saved("video ohne musik")
    s = recheck.status()
    assert (s["open"], s["unknown"], s["soundcloud"]) == (3, 1, 0) and "SoundCloud" in s["sources"]
    j = run()
    assert (j["better"], j["lost"]) == (2, 0)
    assert listed() == {"a": ("Dubstep", "Riddim"), "b": (None, None), "c": ("Dubstep", None), "video ohne musik": (None, None)}
    s = recheck.status()
    assert (s["open"], s["recent"], s["unknown"]) == (0, 1, 1)       # „b“ erst nach 30 Tagen wieder


def test_without_account_the_page_says_what_is_missing():
    saved("a", "https://soundcloud.com/wer/a")
    saved("video ohne musik")
    s = recheck.status()
    assert (s["open"], s["unknown"], s["soundcloud"]) == (0, 2, 1) and "SoundCloud" not in s["sources"]


def test_without_account_new_songs_are_looked_up_as_before(others):
    """Ohne SoundCloud-Konto fragt die App die anderen Dienste – auch bei Songs, die von SoundCloud stammen."""
    store.add_to_playlist(LIST, Track(title="neu", artists=["wer"], ids={"soundcloud": "https://soundcloud.com/wer/neu"}))
    others.song_tags = {"techno": 100, "hard techno": 60}
    assert recheck.status()["open"] == 1
    j = run()
    assert (j["better"], j["lost"], "login" in j) == (1, 0, False) and listed() == {"neu": ("Techno", "Hard Techno")}


def test_login_that_expires_leaves_the_rest_open(api, others):
    for n in range(4):
        api.song(f"https://soundcloud.com/wer/{n}", f"s{n}", "Dubstep")
        saved(f"s{n}", f"https://soundcloud.com/wer/{n}")
    api.answers = [200, 200, 401]                               # der erste Song klappt noch
    j = run()
    assert (j["state"], j["done"], j["better"], j["lost"], j["login"]) == ("done", 4, 1, 2, True)
    assert others.asked.count("MusicBrainz") == 2               # für den Rest nicht erst die anderen Dienste bemühen
    api.account.tok["access_token"] = "t2"
    assert recheck.status()["open"] == 3


def test_offline_sorting_keeps_the_statement(api, others):
    """„Neu einordnen“ rechnet mit gespeicherten Tags. Die Angabe des Künstlers steht dort nicht, sein Genre bleibt trotzdem."""
    api.song(PEACE, "IfoundPeace", "Riddim")
    others.artist_tags = {"trap": 100}
    track, extra = look_up(PEACE, "IfoundPeace", "Flourish Core")
    track.tags = {"trap": 50.0}
    songcache.save(songcache.as_recognition(track, extra), track, extra)
    store.add_to_playlist(LIST, track)
    learn.reclassify()
    assert listed() == {"IfoundPeace": ("Dubstep", "Riddim")} and recheck.status()["open"] == 0
    assert result(songcache.lookup(Recognition("link", "IfoundPeace", ["Flourish Core"]))[0]) == ("Dubstep", "Riddim")


def test_own_genre_stays(api):
    api.song(PEACE, "IfoundPeace", "Dubstep")
    genredb.vote(["Flourish Core"], "IfoundPeace", None, "Trap / Future Bass", "Wave", "korrektur")
    track, extra = enrich.enrich(Recognition("link", "IfoundPeace", ["Flourish Core"], links={"soundcloud": PEACE}))
    assert result(track) == ("Trap / Future Bass", "Wave") and extra["genre_source"] == "eigene Einordnung"


def test_confirmed_suggestion_stays_on_this_pc(api, monkeypatch):
    """„Genres prüfen“: Bestätigt der Nutzer den Vorschlag, gilt er – aber die Angabe des Künstlers geht in keine andere Datenbank.
    Ändert er ihn, ist es sein eigenes Urteil."""
    songs = {"a": "Riddim", "b": "Riddim", "c": "Dubstep"}
    for title, genre in songs.items():
        api.song(f"https://soundcloud.com/wer/{title}", title, genre)
        store.add_to_playlist("Playlist", Track(title=title, artists=["wer"], ids={"soundcloud": f"https://soundcloud.com/wer/{title}"}))

    def check(playlist):
        jid = genredb.start("local", playlist)
        while genredb.job(jid)["state"] not in ("done", "error"):
            time.sleep(0.01)
        return jid, genredb.job(jid)["items"]
    jid, items = check("Playlist")
    assert [(it["genre"], it["subgenre"], it["source"]) for it in items] == [("Dubstep", "Riddim", "soundcloud")] * 2 + [("Dubstep", None, "soundcloud")]
    genredb.accept(jid, [{"i": 0, "genre": "Dubstep", "subgenre": "Riddim"}, {"i": 1, "genre": "Trap / Future Bass", "subgenre": "Wave"}])
    assert genredb.own(["wer"], "a")["genre"] == "Dubstep"
    assert [(e["song"]["title"], e["details"]["herkunft"]) for e in genredb.upload_entries()] == [("b", "korrektur")]
    store.add_to_playlist("Dubstep", Track(title="d", artists=["wer"], ids={"soundcloud": "https://soundcloud.com/wer/d"}))
    api.song("https://soundcloud.com/wer/d", "d", "Riddim")
    assert [(it["subgenre"], it["source"]) for it in check("Dubstep")[1]] == [("Riddim", "soundcloud")]      # Genre laut Name der Playlist


def test_published_playlist_carries_no_genre_from_there(api, others):
    """Öffentliches Verzeichnis: Das Genre fehlt bei Songs, bei denen es auf der Angabe des Künstlers beruht."""
    there = lambda title: Track(title=title, artists=["wer"], ids={"soundcloud": f"https://soundcloud.com/wer/{title}"})
    api.song("https://soundcloud.com/wer/a", "a", "Riddim")
    linkimport._analyse_one(there("a"))
    others.song_tags = {"techno": 100}
    linkimport._analyse_one(there("b"))
    others.song_tags = {}
    genredb.vote(["wer"], "c", None, "House", None, "korrektur")
    genredb.vote(["wer"], "d", None, "House", None, genredb.KEEP)
    out = {}
    for title in "abcde":
        t = there(title)
        t.genre = "House"
        out[title] = pubdir._pub_track(t).get("genre")
    assert out == {"a": None, "b": "House", "c": "House", "d": None, "e": None}      # e: Herkunft unbekannt
    assert pubdir._pub_track(Track(title="f", artists=["wer"], genre="House"))["genre"] == "House"


def test_unknown_song_is_asked_as_soon_as_it_is_possible(api, others):
    """Der Song liegt ohne Genre im Speicher. Kommt danach sein Link oder das verbundene Konto, gilt „unbekannt“ nicht weiter."""
    api.song(PEACE, "IfoundPeace", "Dubstep")
    rec = dict(engine="link", title="IfoundPeace", artists=["Flourish Core"])
    assert enrich.enrich(Recognition(**rec))[0].genre is None and api.calls == []
    api.account.tok = {}
    assert enrich.enrich(Recognition(**rec, links={"soundcloud": PEACE}))[1].get("cached")          # abgemeldet: nichts zu holen
    api.account.tok = {"access_token": "t", "expires": time.time() + 999}
    track, extra = enrich.enrich(Recognition(**rec, links={"soundcloud": PEACE}))
    assert result(track) == ("Dubstep", None) and not extra.get("cached")
    assert enrich.enrich(Recognition(**rec, links={"soundcloud": PEACE}))[1]["cached"]              # jetzt aus dem Speicher


@pytest.mark.parametrize("genre", ["Riddim", "Dubstep", "Dubstep, Riddim"])
def test_statement_survives_a_logout(api, genre):
    """Nach 30 Tagen schlägt die App neu nach. Ist die Anmeldung dann abgelaufen, darf das Genre nicht verschwinden."""
    api.song(PEACE, "IfoundPeace", genre)
    first = result(look_up(PEACE, "IfoundPeace", "Flourish Core")[0])
    enrich.enrich(Recognition("link", "IfoundPeace", ["Flourish Core"], links={"soundcloud": PEACE}))
    api.account.tok = {}
    for links_ in ({"soundcloud": PEACE}, {}):                  # auch ohne die Adresse: sie steht beim gespeicherten Song
        track, extra = enrich.enrich(Recognition("link", "IfoundPeace", ["Flourish Core"], links=links_), fresh=True)
        assert result(track) == first and extra["genre_source"] == "soundcloud" and extra["links"]["soundcloud"] == PEACE


def test_ai_analysis_does_not_name_the_genre(monkeypatch):
    from tunebridge import ai
    seen = []
    monkeypatch.setattr(ai, "ask_all", lambda prompt, *a: seen.append(prompt) or {})
    monkeypatch.setattr(ai, "ask", lambda prompt, *a, **k: seen.append(prompt) or "{}")
    for source in ("soundcloud", "soundcloud_artist", "tags"):
        t = {"artist": "a", "title": "b", "genre": "Dubstep", "subgenre": "Riddim", "source": source}
        ai.analyze_playlist("Liste", [t])
        with pytest.raises(ai.AIError):
            ai.analyze_track(t)
    assert ["Dubstep / Riddim" in p for p in seen] == [False, False, False, False, True, True]


def test_song_opens_at_soundcloud():
    known = {x["id"]: x for x in links.links(Track("a", ["b"], ids={"soundcloud": SDP + SHARED}), lookup=False)}
    assert known["soundcloud"]["url"] == SDP and known["soundcloud"]["direct"]


def test_song_shared_on_the_phone(api, others, monkeypatch):
    """In SoundCloud auf „Teilen“ getippt und die Handy-App gewählt: Der PC ergänzt das Genre des Künstlers, behält die Adresse
    (auch fürs Handy) und gibt den Song nicht an den Entwickler."""
    from tunebridge import outbox, phone
    monkeypatch.setattr(phone, "_enrich_later", phone._enrich_now)
    api.song(SDP, "SDP (MOORG BOOTLEG)", "Dubstep")
    song = {"title": "SDP (MOORG BOOTLEG)", "artists": ["miamoorg"], "ids": {"soundcloud": SDP}}
    phone.apply({"recs": [{"uid": f"android-{n}", "ts": time.time(), "source": "geteilt-soundcloud", "engine": "player", "track": song,
                           "extra": {"engines": ["player"], "links": {"soundcloud": SDP}, "shared": True}} for n in range(2)]}, "Pixel")
    for r in store.recognitions_by_uid(["android-0", "android-1"]):         # der zweite kommt aus dem Speicher
        assert r["track"]["genre"] == "Dubstep" and r["track"]["ids"]["soundcloud"] == SDP
        assert r["extra"]["engines"] == ["player"] and r["extra"]["genre_source"] == "soundcloud"
        assert phone._rec_out(r)["track"]["ids"]["soundcloud"] == SDP
    assert outbox.song_entries() == []
