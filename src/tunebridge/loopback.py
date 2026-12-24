"""Kurzer Empfang der Anmelde-Rückleitung – der einzige Moment, in dem die App eine Adresse auf dem Rechner öffnet.

Spotify, YouTube, SoundCloud und Last.fm schicken den Browser nach der Anmeldung an eine feste Adresse auf dem
eigenen Rechner (http://127.0.0.1:8765/api/…/callback). Das verlangen die Dienste so, und bei Spotify und SoundCloud
steht genau diese Adresse in deiner eigenen App dort. Deshalb:

* geöffnet wird erst, wenn du auf „Verbinden“ klickst,
* angenommen wird ausschließlich die erwartete Rückleitung (GET, richtiger Pfad, Adresse dieses Rechners),
* danach schließt sich der Empfang sofort wieder, spätestens nach 10 Minuten."""

from __future__ import annotations

import os
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HOST = "127.0.0.1"
TTL = 600


def port() -> int:
    return int(os.environ.get("TUNEBRIDGE_PORT") or 8765)     # andere Nummer nur im Entwickler-Modus „ui --port“ / Tests


class PortBusy(RuntimeError):
    pass


_lock = threading.Lock()
_expected: dict[str, float] = {}       # Pfad-Anfang -> gültig bis (monotonic)
_server: ThreadingHTTPServer | None = None


class _Handler(BaseHTTPRequestHandler):
    server_version = "SH-Tunebridge"
    sys_version = ""

    def do_GET(self):
        from .inproc import CORE
        path = self.path.partition("?")[0]
        hostname = (self.headers.get("Host") or "").rsplit(":", 1)[0].lower()
        prefix = _match(path)
        if hostname not in (HOST, "localhost") or prefix is None:
            self.send_error(404, "Nicht hier")
            return
        r = CORE.call("GET", self.path, timeout=60)
        self.send_response(r.status)
        self.send_header("Content-Type", r.header("content-type", "text/html; charset=utf-8"))
        self.send_header("Content-Length", str(len(r.body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Connection", "close")
        self.end_headers()
        self.wfile.write(r.body)
        self.wfile.flush()
        threading.Thread(target=done, args=(prefix,), daemon=True).start()

    def log_message(self, *a):      # keine Ausgabe – die Adresse enthält den Anmelde-Code
        pass


def _match(path: str) -> str | None:
    now = time.monotonic()
    with _lock:
        return next((p for p, until in _expected.items() if until > now and (path == p or path.startswith(p + "/"))), None)


def expect(path: str) -> None:
    """Rückleitung auf diesen Pfad erwarten. Läuft die App als Server (`tunebridge ui`), nimmt der sie selbst an."""
    from .inproc import CORE
    if not CORE.running:
        return
    global _server
    with _lock:
        if _server is None:
            try:
                ThreadingHTTPServer.allow_reuse_address = os.name != "nt"
                srv = ThreadingHTTPServer((HOST, port()), _Handler)
            except OSError as e:
                raise PortBusy(f"Für die Anmeldung braucht SH-Tunebridge kurz die Adresse {HOST}:{port()} – sie wird "
                               "gerade von einem anderen Programm benutzt. Bitte das andere Programm (oder eine ältere, "
                               "noch laufende SH-Tunebridge) schließen und nochmal versuchen.") from e
            srv.daemon_threads = True
            _server = srv
            threading.Thread(target=srv.serve_forever, kwargs={"poll_interval": 0.2}, name="anmelde-rueckleitung",
                             daemon=True).start()
            threading.Thread(target=_expire, args=(srv,), daemon=True).start()
        _expected[path] = time.monotonic() + TTL


def done(path: str) -> None:
    """Rückleitung ist da (oder die Anmeldung wurde abgebrochen): schließen, sobald keine andere mehr erwartet wird."""
    with _lock:
        _expected.pop(path, None)
    _close_if_idle()


def _close_if_idle() -> None:
    global _server
    now = time.monotonic()
    with _lock:
        for p in [p for p, until in _expected.items() if until <= now]:
            del _expected[p]
        if _expected or _server is None:
            return
        srv, _server = _server, None
    srv.shutdown()
    srv.server_close()


def _expire(srv) -> None:
    while _server is srv:
        time.sleep(5)
        _close_if_idle()


def is_open() -> bool:
    return _server is not None
