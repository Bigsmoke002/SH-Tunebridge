"""Übertragen zu YouTube und SoundCloud (vorher nur lesend angebunden) – ohne Netz, mit nachgebauten APIs."""
import time

import httpx
import pytest
from fastapi.testclient import TestClient

from tunebridge import store, transfer
from tunebridge.models import Track
from tunebridge.providers import oauth
from tunebridge.providers.soundcloud import SoundCloud
from tunebridge.providers.youtube import QuotaExceeded, YouTube


def _tok(p, scope=""):
    p.tok = {"access_token": "x", "refresh_token": "r", "expires": time.time() + 999, "scope": scope}
    return p


class FakeHttp:
    """Ersetzt httpx.request; route(method, url, params, json) -> (status, body)."""
    def __init__(self, route):
        self.route, self.calls = route, []

    def __call__(self, method, url, params=None, json=None, **kw):
        self.calls.append((method, url, params or {}, json))
        st, body = self.route(method, url, params or {}, json)
        return httpx.Response(st, json=body, request=httpx.Request(method, url))


def test_youtube_write_needs_extra_scope_only_on_request(monkeypatch):
    yt = _tok(YouTube(), "https://www.googleapis.com/auth/youtube.readonly")
    assert not yt.can_write()
    with pytest.raises(oauth.OAuthError, match="Schreibrecht"):
        yt.create_playlist("X")
    monkeypatch.setattr(YouTube, "configured", lambda self: True)
    monkeypatch.setattr(YouTube, "client_id", lambda self: "cid")
    assert "auth%2Fyoutube+" not in yt.login()["url"] and "auth%2Fyoutube&" not in yt.login()["url"]   # normal: nur Lesen
    assert "auth%2Fyoutube.readonly+https%3A%2F%2Fwww.googleapis.com%2Fauth%2Fyoutube" in yt.login(write=True)["url"]


def test_youtube_transfer_skips_existing_and_reports_quota(monkeypatch):
    yt = _tok(YouTube(), "https://www.googleapis.com/auth/youtube.readonly https://www.googleapis.com/auth/youtube")

    def route(m, url, p, j):
        if url.endswith("/search"):
            return 200, {"items": [{"id": {"videoId": "v-" + p["q"].split()[-1]},
                                    "snippet": {"title": "K - " + p["q"].split()[-1], "channelTitle": "K - Topic"}}]}
        if url.endswith("/playlists") and m == "POST":
            return 200, {"id": "PL1"}
        if url.endswith("/playlistItems") and m == "GET":
            return 200, {"items": [{"contentDetails": {"videoId": "v-A"}}]}
        if url.endswith("/playlistItems") and m == "POST":
            return 200, {}
        return 404, {}
    fake = FakeHttp(route)
    monkeypatch.setattr(httpx, "request", fake)
    monkeypatch.setattr(httpx, "get", lambda url, **kw: fake("GET", url, **kw))
    found = [yt.find(Track(t, ["K"])) for t in ("A", "B")]
    assert [f.ids["youtube"] for f in found] == ["v-A", "v-B"]
    assert yt.create_playlist("Mix") == "PL1"
    yt.add_to_playlist("PL-ALT", found)                              # bestehende Playlist: Vorhandenes wird gelesen
    inserted = [c[3]["snippet"]["resourceId"]["videoId"] for c in fake.calls if c[0] == "POST" and c[1].endswith("playlistItems")]
    assert inserted == ["v-B"]                                       # v-A war schon drin
    assert next(c for c in fake.calls if c[1].endswith("/playlists"))[3]["status"]["privacyStatus"] == "private"

    quota = FakeHttp(lambda *a: (403, {"error": {"message": "q", "errors": [{"reason": "quotaExceeded"}]}}))
    monkeypatch.setattr(httpx, "get", lambda url, **kw: quota("GET", url, **kw))
    with pytest.raises(QuotaExceeded, match="Tageskontingent"):
        yt.find(Track("C", ["K"]))


def test_soundcloud_add_keeps_existing_tracks(monkeypatch):
    sc = _tok(SoundCloud())

    def route(m, url, p, j):
        if url.endswith("/tracks") and m == "GET":
            return 200, {"collection": [{"id": 7, "title": "B", "user": {"username": "K"}, "permalink_url": "https://sc/k/b"}]}
        if url.endswith("/playlists") and m == "POST":
            return 201, {"id": 55, "permalink_url": "https://sc/k/sets/mix"}
        if url.endswith("/playlists/55") and m == "GET":
            return 200, {"id": 55, "tracks": [{"id": 3}], "permalink_url": "https://sc/k/sets/mix"}
        if url.endswith("/playlists/55") and m == "PUT":
            return 200, {}
        return 404, {}
    fake = FakeHttp(route)
    monkeypatch.setattr(httpx, "request", fake)
    monkeypatch.setattr(httpx, "get", lambda url, **kw: fake("GET", url, **kw))
    hit = sc.find(Track("B", ["K"]))
    assert hit and hit.ids["soundcloud"] == "https://sc/k/b"
    pid = sc.create_playlist("Mix")
    assert pid == "55" and next(c for c in fake.calls if c[0] == "POST")[3]["playlist"]["sharing"] == "private"
    sc.add_to_playlist(pid, [hit, Track("Alt", ["K"], ids={"soundcloud": "3"})])
    put = next(c for c in fake.calls if c[0] == "PUT")
    assert put[3] == {"playlist": {"tracks": [{"id": 3}, {"id": 7}]}}   # vorhandene bleiben, keine Doppelten
    assert sc.playlist_url(pid) == "https://sc/k/sets/mix"


class FakeProv:
    name, title = "youtube", "YouTube"

    def __init__(self, write=True, fail_after=None):
        self.write, self.fail_after, self.n, self.added, self.created = write, fail_after, 0, [], []

    def can_write(self):
        return self.write

    def find(self, t):
        self.n += 1
        if self.fail_after is not None and self.n > self.fail_after:
            raise QuotaExceeded("Tageskontingent aufgebraucht")
        return Track(t.title, t.artists, ids={"youtube": "v" + t.title})

    def create_playlist(self, name, description=""):
        self.created.append(name)
        return "NEW"

    def add_to_playlist(self, pid, tracks):
        self.added.append((pid, [t.title for t in tracks]))

    def playlist_url(self, pid):
        return f"u/{pid}"


def _run(monkeypatch, prov, **kw):
    for t in ("A", "B", "C"):
        store.add_to_playlist("Quelle", Track(t, ["K"]))
    monkeypatch.setattr(transfer, "get_provider", lambda n: prov)
    job = {"id": "j", "src": "local", "src_id": "Quelle", "dst": "youtube", "name": "Ziel", "like": False,
           "state": "queued", "done": 0, "total": 0, "cancel": False, **kw}
    transfer._run(job)
    return job


def test_transfer_into_existing_service_playlist(monkeypatch):
    p = FakeProv()
    job = _run(monkeypatch, p, dst_pid="PL9")
    assert job["state"] == "done" and p.created == []                 # nichts neu angelegt
    assert p.added[0][0] == "PL9" and sorted(p.added[0][1]) == ["A", "B", "C"] and job["url"] == "u/PL9"


def test_transfer_quota_stops_partway_keeps_found(monkeypatch):
    p = FakeProv(fail_after=2)
    job = _run(monkeypatch, p)
    assert job["state"] == "done" and job["found"] == 2 and "Tageskontingent" in job["stopped"]
    assert len(job["missing"]) == 1 and p.created == ["Ziel"]


def test_transfer_without_write_permission(monkeypatch):
    job = _run(monkeypatch, FakeProv(write=False))
    assert job["state"] == "error" and "Schreibrecht" in job["error"]
    from tunebridge.web import app as webapp
    monkeypatch.setattr(webapp, "_can_write", lambda pid: False)
    monkeypatch.setattr(webapp, "_prov", lambda pid: _tok(YouTube()))
    r = TestClient(webapp.app).post("/api/transfer", json={"src": "local", "src_id": "Quelle", "dst": "youtube", "name": "X"})
    assert r.status_code == 409 and "Schreibrecht" in r.json()["detail"]


def test_youtube_new_playlist_not_visible_yet(monkeypatch):
    """Nutzer-Meldung: „The playlist identified with the request's playlistId parameter cannot be found“ direkt
    nach dem Anlegen – YouTube braucht ein paar Sekunden. Kein Auslesen der neuen Playlist, Hinzufügen wird wiederholt."""
    yt = _tok(YouTube(), "https://www.googleapis.com/auth/youtube.readonly https://www.googleapis.com/auth/youtube")
    yt.RETRY_WAIT = 0
    tries = {"n": 0}
    nf = {"error": {"message": "cannot be found", "errors": [{"reason": "playlistNotFound"}]}}

    def route(m, url, p, j):
        if url.endswith("/playlists") and m == "POST":
            return 200, {"id": "PLNEW"}
        if url.endswith("/playlistItems") and m == "GET":
            return 404, nf                         # würde früher sofort scheitern
        if url.endswith("/playlistItems") and m == "POST":
            tries["n"] += 1
            return (404, nf) if tries["n"] <= 2 else (200, {})
        return 404, {}
    fake = FakeHttp(route)
    monkeypatch.setattr(httpx, "request", fake)
    monkeypatch.setattr(httpx, "get", lambda url, **kw: fake("GET", url, **kw))
    pid = yt.create_playlist("Neu")
    yt.add_to_playlist(pid, [Track("A", ["K"], ids={"youtube": "v1"})])
    assert tries["n"] == 3 and not any(c[0] == "GET" for c in fake.calls)


# ------------------------------------------------------------------ fortsetzen, Obergrenze, „nicht gefunden“
def _songs(sid, n):
    return [Track(f"S{i}", ["K"], ids={sid: str(1000 + i)}) for i in range(n)]


def _transfer(monkeypatch, prov, tracks, **kw):
    monkeypatch.setattr(transfer, "get_provider", lambda n: prov)
    monkeypatch.setattr(transfer, "load", lambda src, pid: tracks)
    job = {"id": "j", "src": "local", "src_id": "Quelle", "dst": prov.name, "name": "Ziel", "like": False,
           "state": "queued", "done": 0, "total": 0, "cancel": False, **kw}
    transfer._run(job)
    return job


class FakeSpotify:
    """Eine Playlist bei Spotify; der Dienst selbst lässt Doppelte zu. fail_at = welches Paket scheitert"""
    def __init__(self, fail_at=0, have=()):
        self.items, self.fail_at, self.posts = list(have), fail_at, 0

    def __call__(self, m, url, p, j):
        if url.endswith("/me/playlists") and m == "POST":
            return 201, {"id": "PL1"}
        if url.endswith("/items") and m == "GET":
            return 200, {"items": [{"item": {"id": i, "type": "track", "name": i}} for i in self.items], "next": None}
        if url.endswith("/items") and m == "POST":
            self.posts += 1
            if self.posts == self.fail_at:
                return 500, {"error": {"message": "Server error"}}
            self.items += [u.removeprefix("spotify:track:") for u in j["uris"]]
            return 201, {"snapshot_id": "x"}
        return 404, {"error": {"message": url}}


def test_spotify_resume_adds_no_duplicates(monkeypatch):
    """Bricht das zweite Paket ab, sagt die App „Vorhandene wählen, dann geht es dort weiter“ – ohne Doppelte."""
    from tunebridge.providers.spotify import Spotify
    sp, srv, tracks = _tok(Spotify()), FakeSpotify(fail_at=2), _songs("spotify", 150)
    monkeypatch.setattr(httpx, "request", FakeHttp(srv))
    job = _transfer(monkeypatch, sp, tracks)
    assert job["state"] == "error" and "geht es dort weiter" in job["error"] and len(srv.items) == 100
    job = _transfer(monkeypatch, sp, tracks, dst_pid=job["dst_pid_created"])
    assert job["state"] == "done" and srv.items == [t.ids["spotify"] for t in tracks]


def test_spotify_existing_playlist_skips_what_is_there(monkeypatch):
    """So steht es auch in der Oberfläche: „Was schon drin ist, wird übersprungen.“"""
    from tunebridge.providers.spotify import Spotify
    tracks = _songs("spotify", 4)
    srv = FakeSpotify(have=["alt", "1001"])
    monkeypatch.setattr(httpx, "request", FakeHttp(srv))
    job = _transfer(monkeypatch, _tok(Spotify()), [*tracks, tracks[0]], dst_pid="PL9")
    assert job["state"] == "done" and srv.items == ["alt", "1001", "1000", "1002", "1003"]


def test_youtube_resume_in_the_same_session_adds_no_duplicates(monkeypatch):
    """Kontingent mitten im Hinzufügen aufgebraucht, App bleibt an, am nächsten Tag geht es weiter."""
    yt = _tok(YouTube(), "https://www.googleapis.com/auth/youtube.readonly https://www.googleapis.com/auth/youtube")
    items, quota = [], {"left": 2}

    def route(m, url, p, j):
        if url.endswith("/playlists") and m == "POST":
            return 200, {"id": "PL1"}
        if url.endswith("/playlistItems") and m == "GET":
            return 200, {"items": [{"contentDetails": {"videoId": v}} for v in items]}
        if url.endswith("/playlistItems") and m == "POST":
            if not quota["left"]:
                return 403, {"error": {"message": "q", "errors": [{"reason": "quotaExceeded"}]}}
            quota["left"] -= 1
            items.append(j["snippet"]["resourceId"]["videoId"])
            return 200, {}
        return 404, {}
    fake = FakeHttp(route)
    monkeypatch.setattr(httpx, "request", fake)
    monkeypatch.setattr(httpx, "get", lambda url, **kw: fake("GET", url, **kw))
    tracks = _songs("youtube", 4)
    job = _transfer(monkeypatch, yt, tracks)
    assert job["state"] == "error" and "Tageskontingent" in job["error"] and len(items) == 2
    quota["left"] = 99
    job = _transfer(monkeypatch, yt, tracks, dst_pid=job["dst_pid_created"])
    assert job["state"] == "done" and items == [t.ids["youtube"] for t in tracks]


class FakeSoundCloud:
    def __init__(self, have=()):
        self.items, self.puts, self.known, self.busy = list(have), 0, {}, False

    def __call__(self, m, url, p, j):
        if url.endswith("/resolve") and m == "GET":
            if self.busy:
                return 429, {}
            return (200, {"id": self.known[p["url"]]}) if p.get("url") in self.known else (404, {})
        if url.endswith("/playlists") and m == "POST":
            return 201, {"id": 55}
        if url.endswith("/playlists/55") and m == "GET":
            return 200, {"id": 55, "tracks": [{"id": i} for i in self.items], "permalink_url": "https://sc/k/sets/mix"}
        if url.endswith("/playlists/55") and m == "PUT":
            self.puts += 1
            self.items = [t["id"] for t in j["playlist"]["tracks"]]
            return 200, {}
        return 404, {}


@pytest.fixture
def soundcloud(monkeypatch):
    def make(have=()):
        srv = FakeSoundCloud(have)
        fake = FakeHttp(srv)
        monkeypatch.setattr(httpx, "request", fake)
        monkeypatch.setattr(httpx, "get", lambda url, **kw: fake("GET", url, **kw))
        return _tok(SoundCloud()), srv
    monkeypatch.setattr("tunebridge.providers.soundcloud.MAX_PLAYLIST", 5)
    return make


def test_soundcloud_limit_is_reported(monkeypatch, soundcloud):
    """SoundCloud nimmt höchstens 500 Songs je Playlist. Was nicht passt, steht im Ergebnis – nicht „8 von 8“."""
    sc, srv = soundcloud()
    job = _transfer(monkeypatch, sc, _songs("soundcloud", 8))
    assert job["state"] == "done" and len(srv.items) == 5
    assert job["found"] == 5 and [x["title"] for x in job["left"]] == ["S5", "S6", "S7"] and not job["missing"]
    assert "höchstens 5 Songs" in job["left_why"]


def test_soundcloud_never_shortens_an_existing_playlist(monkeypatch, soundcloud):
    """Beim Speichern wird die ganze Liste ersetzt: Eine schon volle Playlist darf dabei nichts verlieren."""
    sc, srv = soundcloud(have=[1, 2, 3, 4, 5, 6, 7])
    job = _transfer(monkeypatch, sc, _songs("soundcloud", 2), dst_pid="55")
    assert srv.items == [1, 2, 3, 4, 5, 6, 7] and srv.puts == 0
    assert job["found"] == 0 and len(job["left"]) == 2


def test_soundcloud_gone_song_counts_as_missing(monkeypatch, soundcloud):
    """Aus einem Link übernommen, inzwischen bei SoundCloud gelöscht: nicht als übertragen zählen."""
    sc, srv = soundcloud()
    gone = Track("Weg", ["K"], ids={"soundcloud": "https://soundcloud.com/k/weg"})
    job = _transfer(monkeypatch, sc, [*_songs("soundcloud", 2), gone])
    assert srv.items == [1000, 1001] and job["found"] == 2 and [x["title"] for x in job["missing"]] == ["Weg"]


def test_soundcloud_uses_hits_from_an_earlier_app_start(monkeypatch, soundcloud):
    """Gemerkte Treffer kennen nur die Adresse. Nach einem Neustart fragt die App SoundCloud nach der Nummer dazu."""
    sc, srv = soundcloud()
    srv.known = {"https://soundcloud.com/k/a": 77}
    a, b = (Track(t.upper(), ["K"], ids={"soundcloud": f"https://soundcloud.com/k/{t}"}) for t in "ab")
    store.cache_set("match:soundcloud", store.track_key(Track("A", ["K"])), transfer.asdict(a))
    job = _transfer(monkeypatch, sc, [Track("A", ["K"]), b])
    assert job["state"] == "done" and srv.items == [77] and job["found"] == 1 and job["missing"] == [{"title": "B", "artist": "K"}]


def test_soundcloud_pause_is_not_reported_as_missing_song(monkeypatch, soundcloud):
    """„Zu viele Anfragen“ sagt nichts über den Song: melden und später dort weitermachen."""
    sc, srv = soundcloud()
    srv.known, srv.busy = {"https://soundcloud.com/k/a": 77}, True
    song = Track("A", ["K"], ids={"soundcloud": "https://soundcloud.com/k/a"})
    job = _transfer(monkeypatch, sc, [song])
    assert job["state"] == "error" and "bittet um eine Pause" in job["error"]
    srv.busy = False
    job = _transfer(monkeypatch, sc, [song], dst_pid=job["dst_pid_created"])
    assert job["state"] == "done" and srv.items == [77]


def test_tidal_adds_in_packages(monkeypatch):
    """tidalapi: „limit: Maximum number of items to add“ ist 100 – alles in einem Aufruf würde den Rest verlieren."""
    from tunebridge.providers.tidal import Tidal
    inside, calls = ["1002"], []

    class Playlist:
        def add(self, ids, allow_duplicates=False, position=-1, limit=100):
            calls.append(len(ids))
            inside.extend(i for i in ids[:limit] if allow_duplicates or i not in inside)
    td = Tidal()
    monkeypatch.setattr(td.s, "playlist", lambda pid: Playlist())
    job = _transfer(monkeypatch, td, _songs("tidal", 250), dst_pid="p")
    assert job["state"] == "done" and job["found"] == 250 and max(calls) <= 100
    assert len(inside) == 250 and len(set(inside)) == 250


def test_not_found_is_asked_again_after_a_while(monkeypatch):
    """Was es beim Dienst noch nicht gab, kann später erscheinen. Gefundenes bleibt dagegen gemerkt."""
    p, song = FakeProv(), Track("A", ["K"])
    ask, hit = [], []
    monkeypatch.setattr(p, "find", lambda t: ask.append(t) or (Track("A", ["K"], ids={"youtube": "v"}) if hit else None))
    assert transfer._match(p, song) is None and transfer._match(p, song) is None
    assert len(ask) == 1                                        # nicht bei jedem Lauf neu suchen (kostet Kontingent)

    def later(days):
        with store._conn() as c:
            c.execute("UPDATE cache SET ts = ts - ? WHERE ns = 'match:youtube'", (days * 86400,))
        store.ram_clear()
    later(8)
    hit.append(1)
    assert transfer._match(p, song).ids == {"youtube": "v"} and len(ask) == 2
    later(400)
    assert transfer._match(p, song).ids == {"youtube": "v"} and len(ask) == 2
