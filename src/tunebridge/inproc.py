"""Programmkern ohne Netzwerk: Fenster und App-Logik laufen im selben Programm – kein Server, kein Port.

Die App-Logik (web/app.py) ist eine ASGI-Anwendung. Bis v0.14 lief sie hinter einem lokalen Server auf
127.0.0.1 und war damit für jedes Programm auf dem Rechner und für Webseiten im Browser ansprechbar. Jetzt ruft
dieses Modul sie direkt auf. Genutzt vom App-Fenster (appwindow.py), vom Begleiter über ipc.py und von der
kurzzeitigen Anmelde-Rückleitung (loopback.py)."""

from __future__ import annotations

import asyncio
import concurrent.futures
import json
import threading
from urllib.parse import unquote

HOST = "tunebridge.localhost"          # nur ein Name im Host-Kopf – dahinter steht kein Server
SCOPE_FLAG = "tunebridge.inproc"       # Kennzeichen für web/guard.py: Aufruf aus dem eigenen Programm


class Reply:
    __slots__ = ("status", "headers", "body")

    def __init__(self, status: int, headers: list[tuple[str, str]], body: bytes):
        self.status, self.headers, self.body = status, headers, body

    def header(self, name: str, default: str = "") -> str:
        name = name.lower()
        return next((v for k, v in self.headers if k.lower() == name), default)

    def json(self):
        return json.loads(self.body or b"null")


def _failed(status: int, detail: str) -> Reply:
    return Reply(status, [("content-type", "application/json")], json.dumps({"detail": detail}).encode())


class Core:
    """Führt die App in einer eigenen Ereignisschleife (eigener Thread) aus und nimmt Anfragen direkt entgegen."""

    def __init__(self, app=None):
        self._app = app
        self._loop: asyncio.AbstractEventLoop | None = None
        self._lock = threading.Lock()
        self._inbox: asyncio.Queue | None = None
        self._down = threading.Event()
        self.error: str | None = None

    @property
    def running(self) -> bool:
        return self._loop is not None and self._loop.is_running()

    # ------------------------------------------------------------ Start und Ende
    def start(self, timeout: float = 60) -> None:
        with self._lock:
            if self._loop is not None:
                return
            if self._app is None:
                from .web.app import app
                self._app = app
            ready = threading.Event()
            loop = asyncio.new_event_loop()

            def run():
                asyncio.set_event_loop(loop)
                life = loop.create_task(self._lifespan(ready))      # Verweis halten: asyncio merkt sich Aufgaben nur schwach
                loop.run_forever()
                rest = [t for t in asyncio.all_tasks(loop) if t is not life]
                for t in rest:                                      # laufende Abfragen und Wächter ordentlich beenden
                    t.cancel()
                if rest:
                    loop.run_until_complete(asyncio.wait(rest, timeout=1))
            threading.Thread(target=run, name="tunebridge-kern", daemon=True).start()
            self._loop = loop
        ready.wait(timeout)

    async def _lifespan(self, ready: threading.Event) -> None:
        """Start- und Ende-Hooks der App (Abgleich, Discord, Datenverbrauch …) wie bei einem Server ausführen."""
        self._inbox = asyncio.Queue()
        await self._inbox.put({"type": "lifespan.startup"})

        async def send(m):
            if m["type"].startswith("lifespan.startup"):
                if m["type"].endswith("failed"):
                    self.error = m.get("message") or "Start fehlgeschlagen"
                ready.set()
            else:
                self._down.set()
        try:
            await self._app({"type": "lifespan", "asgi": {"version": "3.0", "spec_version": "2.0"}, "state": {}},
                            self._inbox.get, send)
        except Exception as e:  # noqa: BLE001 – App läuft auch ohne Start-Hooks, Grund merken
            self.error = f"{type(e).__name__}: {e}"
        finally:
            ready.set()
            self._down.set()

    def stop(self, timeout: float = 2) -> None:
        """Ende-Hooks ausführen (z. B. Datenverbrauch speichern). Danach nimmt der Kern keine Anfragen mehr an."""
        loop, self._loop = self._loop, None
        if loop is None or self._inbox is None:
            return
        loop.call_soon_threadsafe(self._inbox.put_nowait, {"type": "lifespan.shutdown"})
        self._down.wait(timeout)
        loop.call_soon_threadsafe(loop.stop)

    # ------------------------------------------------------------ Anfragen
    def submit(self, method: str, target: str, headers: dict[str, str] | None = None,
               body: bytes = b"") -> concurrent.futures.Future:
        """Anfrage stellen, ohne zu warten. target = Pfad mit ?Abfrage. Ergebnis der Future: Reply."""
        self.start()
        return asyncio.run_coroutine_threadsafe(self._run(method, target, headers or {}, body), self._loop)

    def call(self, method: str, target: str, data=None, timeout: float = 60) -> Reply:
        """Anfrage stellen und auf die Antwort warten (nicht aus dem Fenster-Thread aufrufen)."""
        body = b"" if data is None else json.dumps(data).encode()
        f = self.submit(method, target, {"content-type": "application/json"} if body else {}, body)
        try:
            return f.result(timeout)
        except concurrent.futures.TimeoutError:
            f.cancel()
            return _failed(504, "Zeitüberschreitung")

    async def _run(self, method: str, target: str, headers: dict[str, str], body: bytes) -> Reply:
        path, _, query = target.partition("?")
        head = {k.lower(): v for k, v in headers.items()}
        head["host"] = HOST
        head["content-length"] = str(len(body))
        scope = {"type": "http", "asgi": {"version": "3.0", "spec_version": "2.3"}, "http_version": "1.1",
                 "method": method.upper(), "scheme": "http", "path": unquote(path), "raw_path": path.encode("latin-1", "replace"),
                 "query_string": query.encode("latin-1", "replace"), "root_path": "", "client": None, "server": None,
                 "state": {}, SCOPE_FLAG: True,
                 "headers": [(k.encode("latin-1", "replace"), v.encode("latin-1", "replace")) for k, v in head.items()]}
        sent, done = False, asyncio.Event()
        status, out_head, chunks = 0, [], []

        async def receive():
            nonlocal sent
            if not sent:
                sent = True
                return {"type": "http.request", "body": body, "more_body": False}
            await done.wait()
            return {"type": "http.disconnect"}

        async def send(m):
            nonlocal status, out_head
            if m["type"] == "http.response.start":
                status = m["status"]
                out_head = [(k.decode("latin-1"), v.decode("latin-1")) for k, v in m.get("headers", [])]
            elif m["type"] == "http.response.body":
                if m.get("body"):
                    chunks.append(m["body"])
                if not m.get("more_body"):
                    done.set()
        try:
            await self._app(scope, receive, send)
        except Exception as e:  # noqa: BLE001 – der Fehler steht schon im Debug-Protokoll (web/app.py)
            if not status:
                return _failed(500, f"Interner Fehler: {type(e).__name__}")
        finally:
            done.set()
        return Reply(status, out_head, b"".join(chunks)) if status else _failed(500, "Keine Antwort")


CORE = Core()      # der eine Kern dieses Programms (App-Fenster, Begleiter, Anmelde-Rückleitung)
