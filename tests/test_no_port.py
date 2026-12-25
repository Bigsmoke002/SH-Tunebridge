"""Die App läuft ohne Server und ohne Port: Fenster, Begleiter und Anmelde-Rückleitung sprechen direkt mit der App-Logik."""
import contextlib
import json
import socket
import threading
import time
import urllib.error
import urllib.request

import pytest

from tunebridge import appwindow, inproc, ipc, loopback


@pytest.fixture
def core():
    c = inproc.Core()
    c.start()
    yield c
    c.stop()


# ------------------------------------------------------------------ Aufrufe im selben Programm
def test_core_answers_without_server(core):
    r = core.call("GET", "/")
    assert r.status == 200 and "SH-Tunebridge" in r.body.decode() and r.header("content-type").startswith("text/html")
    assert core.call("GET", "/static/app.js").status == 200
    assert core.call("GET", "/api/status").json()["version"]
    assert core.call("GET", "/api/gibtsnicht").status == 404
    r = core.call("POST", "/api/ui-state", {"volume": 0.5, "größe": 1, "plSort": "ä b"})
    assert r.status == 200
    assert core.call("GET", "/api/ui-state").json()["state"] == {"volume": 0.5, "größe": 1, "plSort": "ä b"}


def test_core_keeps_query_and_errors(core):
    r = core.call("GET", "/api/fallback?title=")
    assert r.status in (403, 404) and r.json()["detail"]
    r = core.submit("POST", "/api/ui-state", {"content-type": "application/json"}, b"kaputt").result(10)
    assert r.status == 422


def test_core_rejects_foreign_frames(core, monkeypatch):
    """Ein fremder Rahmen im Fenster (YouTube-Player) darf die App nicht ansprechen."""
    monkeypatch.delenv("TUNEBRIDGE_OPEN_HOST", raising=False)
    assert core.call("GET", "/api/playlists").status == 200
    r = core.submit("GET", "/api/playlists", {"Origin": "https://www.youtube-nocookie.com"}).result(10)
    assert r.status == 403


def test_app_modules_open_no_socket(core):
    """Kern gestartet, Anfragen beantwortet – und kein Netzwerk-Port offen."""
    psutil_free = _listening()
    core.call("GET", "/api/status")
    assert _listening() == psutil_free


def _listening() -> set[str]:
    """TCP-Ports, auf denen dieses Programm lauscht (Linux; sonst leer)."""
    import os
    from pathlib import Path
    fds, out = set(), set()
    try:
        for f in os.listdir("/proc/self/fd"):
            try:
                t = os.readlink(f"/proc/self/fd/{f}")
            except OSError:
                continue
            if t.startswith("socket:["):
                fds.add(t[8:-1])
        for tab in ("tcp", "tcp6"):
            for line in Path(f"/proc/net/{tab}").read_text().splitlines()[1:]:
                p = line.split()
                if p[3] == "0A" and p[9] in fds:
                    out.add(p[1])
    except OSError:
        pass
    return out


# ------------------------------------------------------------------ Inhalt einer Anfrage unter Qt
class EndlessDevice:
    """Verhält sich wie Qt 6.12: liefert nach dem Ende von vorn, wenn der Inhalt nicht in die Lesegröße passt."""

    def __init__(self, data: bytes):
        self.data, self.reads = data, 0

    def isOpen(self):
        return True

    def read(self, n: int) -> bytes:
        self.reads += 1
        assert self.reads == 1, "mehr als ein Lesevorgang – das endet bei Qt nie"
        return self.data[:n]

    def readAll(self):
        raise AssertionError("readAll() läuft unter Qt endlos")


@pytest.mark.parametrize("n", [0, 1, 16383, 16385, 70001, 1_048_576, 12_000_000])
def test_qt_body_reads_exactly_once(n):
    data = bytes(n)
    head = {"X-TB-Length": str(n), "Accept": "*/*"}
    assert appwindow._qt_body(EndlessDevice(data), head) == data
    assert "X-TB-Length" not in head                       # interner Kopf geht nicht an die App weiter


def test_qt_body_without_length_or_incomplete():
    assert appwindow._qt_body(None, {}) == b""
    assert appwindow._qt_body(EndlessDevice(b"abc"), {}) == b"abc"
    with pytest.raises(ValueError):                        # groß, aber ohne Längenangabe
        appwindow._qt_body(EndlessDevice(bytes(5_000_000)), {})
    with pytest.raises(ValueError):                        # abgeschnitten
        appwindow._qt_body(EndlessDevice(b"abc"), {"x-tb-length": "10"})
    with pytest.raises(ValueError):                        # absurd groß: gar nicht erst lesen
        appwindow._qt_body(EndlessDevice(b""), {"x-tb-length": str(appwindow.MAX_BODY + 1)})


# ------------------------------------------------------------------ Verbindung zum Begleiter
@pytest.fixture
def link(core, monkeypatch, tmp_path):
    monkeypatch.delenv("TUNEBRIDGE_IPC", raising=False)
    if ipc.FAMILY == "AF_UNIX":
        d = tmp_path / "run"
        d.mkdir(mode=0o700)
        monkeypatch.setenv("XDG_RUNTIME_DIR", str(d))
    ipc.serve(core)
    yield
    ipc.close()


def test_ipc_request(link):
    assert ipc.request("/api/companion")["boot"]
    assert ipc.request("/api/ui-state", {"viz": "bars"}) == {"ok": True}
    with ipc.Link() as c:                                  # mehrere Anfragen über eine Verbindung
        for _ in range(3):
            assert c.request("GET", "/api/ui-state")[1]["state"]["viz"] == "bars"
        s, text = c.request("GET", "/")
        assert s == 200 and "SH-Tunebridge" in text
    with pytest.raises(RuntimeError):
        ipc.request("/api/gibtsnicht")


def test_ipc_needs_key(link, monkeypatch):
    from multiprocessing import AuthenticationError
    from multiprocessing.connection import Client
    with pytest.raises((AuthenticationError, EOFError, OSError)):
        Client(ipc.address(), ipc.FAMILY, authkey=b"falsch" * 6)
    assert ipc.request("/api/companion")["boot"]           # App nimmt danach weiter Verbindungen an


@pytest.mark.skipif(ipc.FAMILY != "AF_UNIX", reason="Windows nutzt benannte Pipes")
def test_ipc_long_folders(core, monkeypatch, tmp_path):
    """macOS erlaubt für einen Unix-Socket nur 103 Zeichen – lange Ordner dürfen die Verbindung nicht verhindern."""
    monkeypatch.delenv("TUNEBRIDGE_IPC", raising=False)
    deep = tmp_path / ("x" * 60) / ("y" * 60)
    deep.mkdir(parents=True)
    monkeypatch.setenv("XDG_RUNTIME_DIR", str(deep))
    monkeypatch.setattr(ipc.tempfile, "gettempdir", lambda: str(deep))
    addr = ipc.address()
    assert len(addr.encode()) <= ipc.MAX_PATH and addr == ipc.address()        # Begleiter und zweiter Start: dieselbe
    folder = ipc.os.path.dirname(addr)
    assert ipc.os.stat(folder).st_mode & 0o777 == 0o700                        # nur für den eigenen Benutzer
    try:
        assert ipc.serve(core) == addr
        assert ipc.request("/api/companion")["boot"]
    finally:
        ipc.close()
        with contextlib.suppress(OSError):                                     # nicht leer: gehört der echten App
            ipc.os.rmdir(folder)


def test_ipc_not_running(monkeypatch, tmp_path):
    monkeypatch.setenv("TUNEBRIDGE_IPC", str(tmp_path / "gibtsnicht.sock") if ipc.FAMILY == "AF_UNIX" else r"\\.\pipe\tb-gibtsnicht")
    with pytest.raises(ipc.NotRunning):
        ipc.request("/api/companion")


def test_only_one_app_per_data_dir():
    import subprocess
    import sys
    from tunebridge import config
    assert ipc.claim() and ipc.claim()                     # wir selbst: beliebig oft
    try:
        code = ("import os,sys; from pathlib import Path; from tunebridge import config, ipc; "
                "config.DATA = Path(sys.argv[1]); sys.exit(0 if ipc.claim() else 7)")
        assert subprocess.run([sys.executable, "-c", code, str(config.DATA)]).returncode == 7
    finally:
        ipc.release()
    assert subprocess.run([sys.executable, "-c", code, str(config.DATA)]).returncode == 0


# ------------------------------------------------------------------ Anmelde-Rückleitung
@pytest.fixture
def login(core, monkeypatch):
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    monkeypatch.setenv("TUNEBRIDGE_PORT", str(port))
    monkeypatch.setattr(inproc, "CORE", core)
    yield f"http://127.0.0.1:{port}"
    loopback._expected.clear()
    loopback._close_if_idle()


def _get(url: str, **head):
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=head), timeout=5) as r:
            return r.status, r.read().decode()
    except urllib.error.HTTPError as e:
        return e.code, ""


def test_loopback_open_only_during_login(login):
    assert not loopback.is_open()
    with pytest.raises(OSError):
        _get(login + "/api/spotify/callback")
    loopback.expect("/api/spotify/callback")
    assert loopback.is_open()
    for bad in ("/", "/api/playlists", "/api/spotify/callbackx", "/api/oauth/youtube/callback"):   # nur die Rückleitung
        assert _get(login + bad)[0] == 404
    assert _get(login + "/api/spotify/callback?error=x", Host="evil.example")[0] == 404            # DNS-Rebinding
    status, text = _get(login + "/api/spotify/callback?error=abgebrochen")
    assert status == 200 and "Anmeldung abgebrochen" in text
    for _ in range(40):
        if not loopback.is_open():
            break
        time.sleep(0.05)
    assert not loopback.is_open()                                                                  # danach sofort zu


def test_loopback_two_logins_and_cancel(login):
    loopback.expect("/api/oauth/youtube/callback")
    loopback.expect("/api/lastfm/callback")
    loopback.done("/api/oauth/youtube/callback")
    assert loopback.is_open()
    assert _get(login + "/api/lastfm/callback/abc?token=t")[0] == 200     # Pfad mit Kennung dahinter
    for _ in range(40):
        if not loopback.is_open():
            break
        time.sleep(0.05)
    assert not loopback.is_open()


def test_loopback_busy_port_is_explained(login):
    port = int(login.rsplit(":", 1)[1])
    with socket.socket() as s:
        s.bind(("127.0.0.1", port))
        s.listen()
        with pytest.raises(loopback.PortBusy, match="anderen Programm"):
            loopback.expect("/api/spotify/callback")
    assert not loopback.is_open()


def test_provider_login_opens_and_dev_server_does_not(login, monkeypatch):
    from tunebridge.providers.spotify import Spotify
    monkeypatch.setenv("SPOTIFY_CLIENT_ID", "x" * 32)
    Spotify().login()
    assert loopback.is_open()
    loopback.done("/api/spotify/callback")
    monkeypatch.setattr(inproc, "CORE", inproc.Core())     # `tunebridge ui`: dort nimmt der Server die Rückleitung an
    Spotify().login()
    assert not loopback.is_open()


# ------------------------------------------------------------------ Pegel abholen
def test_live_feed(core, monkeypatch):
    from tunebridge.recognize import meter
    closed = threading.Event()

    async def fake(source):
        import asyncio
        try:
            for i in range(1000):
                yield {"rms": -10.0 - i, "bands": [0.0] * 32}
                await asyncio.sleep(0.005)
        finally:
            closed.set()
    monkeypatch.setattr(meter, "levels", fake)
    fid = core.call("POST", "/api/live", {"kind": "level", "source": "desktop"}).json()["id"]
    seen, after = [], 0
    while len(seen) < 20:
        r = core.call("GET", f"/api/live/{fid}?after={after}").json()
        after = r["next"]
        seen += [x["rms"] for x in r["items"]]
    assert seen == [-10.0 - i for i in range(len(seen))]   # nichts doppelt, nichts verloren
    core.call("DELETE", f"/api/live/{fid}")
    assert closed.wait(3)                                  # Aufnahme wirklich beendet
    assert core.call("GET", f"/api/live/{fid}").json()["done"] is True


def test_live_feed_ends_when_nobody_asks(core, monkeypatch):
    from tunebridge.recognize import meter
    from tunebridge.web import live
    closed = threading.Event()

    async def stuck(source):
        import asyncio
        try:
            yield {"rms": -10.0}
            await asyncio.sleep(60)                        # Gerät liefert nichts mehr
        finally:
            closed.set()
    monkeypatch.setattr(meter, "levels", stuck)
    monkeypatch.setitem(live.IDLE_S, "level", 0.3)
    core.call("POST", "/api/live", {"kind": "level", "source": "desktop"})
    assert closed.wait(5)
    assert core.call("POST", "/api/live", {"kind": "quatsch"}).status == 400


# ------------------------------------------------------------------ Umzug der gemerkten Ansicht
def test_ui_state_move_once(core):
    assert core.call("GET", "/api/ui-state").json() == {"state": {}, "moved": False}
    core.call("POST", "/api/ui-state", {"volume": 0.3})
    old = {"tb:volume": "0.9", "tb:plSort": '"name"', "fremd": "1", "tb:kaputt": "{", "tb:look": '{"accent":"#8b8cf8"}'}
    assert core.call("POST", "/api/ui-state/move", {"old": old}).json()["moved"] == 3
    d = core.call("GET", "/api/ui-state").json()
    assert d["moved"] and d["state"] == {"volume": 0.3, "plSort": "name", "look": {"accent": "#8b8cf8"}}   # Neues hat Vorrang
    core.call("POST", "/api/ui-state", {"plSort": None})
    assert "plSort" not in core.call("GET", "/api/ui-state").json()["state"]


def test_page_carries_ui_state_safely(core):
    core.call("POST", "/api/ui-state", {"plSort": "</script><script>alert(1)</script>"})
    html = core.call("GET", "/").body.decode()
    assert "alert(1)" in html and "</script><script>alert(1)" not in html
    raw = html.split("window.TB_UI = ", 1)[1].split(";\n", 1)[0]
    assert json.loads(raw)["plSort"].startswith("</script>")
