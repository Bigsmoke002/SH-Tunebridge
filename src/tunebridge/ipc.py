"""Verbindung zur laufenden App ohne Netzwerk – für den Begleiter (Tray, Schwebe-Icon) und einen zweiten Start.

Linux/macOS: Unix-Socket, Windows: benannte Pipe. Beides gibt es nur auf diesem Rechner; Browser und andere Geräte
kommen nicht heran. Zusätzlich weisen sich beide Seiten mit einem zufälligen Schlüssel aus, der nur im Datenordner
des Nutzers liegt. Übertragen wird schlichtes JSON (nie Python-Objekte).

Außerdem: claim() sorgt dafür, dass die App je Datenordner nur einmal läuft."""

from __future__ import annotations

import hashlib
import json
import os
import secrets
import tempfile
import threading
import time
from multiprocessing.connection import Client, Listener

from . import config, osutil

FAMILY = "AF_PIPE" if osutil.WINDOWS else "AF_UNIX"
MAX = 64 * 1024 * 1024
MAX_PATH = 103          # so lang darf der Pfad eines Unix-Sockets unter macOS höchstens sein (Linux: 107)


class NotRunning(RuntimeError):
    """Es läuft keine App, die antworten könnte."""


# ------------------------------------------------------------------ Adresse und Schlüssel
def address() -> str:
    """Je Datenordner eine eigene Adresse – Testläufe mit eigenem Ordner stören die echte App nicht."""
    if os.environ.get("TUNEBRIDGE_IPC"):          # vom App-Prozess an den Begleiter mitgegeben
        return os.environ["TUNEBRIDGE_IPC"]
    tag = hashlib.sha256(str(config.DATA.resolve()).encode()).hexdigest()[:16]
    if osutil.WINDOWS:
        return rf"\\.\pipe\sh-tunebridge-{tag}"
    name = f"sh-tunebridge-{tag}.sock"

    def fits(folder: str) -> bool:
        return len(os.fsencode(os.path.join(folder, name))) <= MAX_PATH

    base = os.environ.get("XDG_RUNTIME_DIR") or ""
    if not (base and os.path.isdir(base) and os.access(base, os.W_OK) and fits(base)):
        # Der eigene Temp-Ordner ist unter macOS schon 48 Zeichen lang: Mit einer langen Benutzernummer (Firmen-Macs)
        # passt der Pfad nicht mehr, und die App bekäme keine Verbindung. Dann der kurze Weg über /tmp.
        own = f"sh-tunebridge-{os.getuid()}"
        base = os.path.join(tempfile.gettempdir(), own)
        if not fits(base):
            base = os.path.join("/tmp", own)
        os.makedirs(base, mode=0o700, exist_ok=True)
        if os.lstat(base).st_uid != os.getuid():  # fremder Ordner oder Verweis unter unserem Namen: nicht benutzen
            raise OSError(f"{base} gehört einem anderen Benutzer")
        os.chmod(base, 0o700)
    return os.path.join(base, name)


def _key(create: bool = False) -> bytes:
    f = config.DATA / "ipc.key"
    try:
        k = f.read_bytes()
        if len(k) >= 32:
            return k
    except OSError:
        pass
    if not create:
        raise NotRunning("Kein Verbindungsschlüssel")
    f.parent.mkdir(parents=True, exist_ok=True)
    k = secrets.token_bytes(32)
    fd = os.open(f, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "wb") as h:
        h.write(k)
    return k


# ------------------------------------------------------------------ Nur eine App je Datenordner
_lock_file = None


def claim() -> bool:
    """True: wir sind die einzige laufende App (Sperre gilt bis zum Programmende, auch nach einem Absturz frei).
    False: für diesen Datenordner läuft schon eine."""
    global _lock_file
    if _lock_file is not None:
        return True
    d = config.DATA
    d.mkdir(parents=True, exist_ok=True)
    f = open(d / "app.lock", "a+b")
    try:
        if osutil.WINDOWS:
            import msvcrt
            f.seek(0)
            msvcrt.locking(f.fileno(), msvcrt.LK_NBLCK, 1)
        else:
            import fcntl
            fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        f.close()
        return False
    _lock_file = f
    return True


def release() -> None:
    global _lock_file
    if _lock_file is not None:
        _lock_file.close()
        _lock_file = None


# ------------------------------------------------------------------ App-Seite
_listener: Listener | None = None


def serve(core) -> str:
    """Verbindungen annehmen (Hintergrund). Gibt die Adresse zurück."""
    global _listener
    if _listener is not None:
        return str(_listener.address)
    addr = address()
    if FAMILY == "AF_UNIX" and os.path.exists(addr):
        os.unlink(addr)           # Rest eines abgestürzten Programms – claim() hat gesichert, dass keins mehr läuft
    key = _key(create=True)
    old = os.umask(0o077) if FAMILY == "AF_UNIX" else None
    try:
        lst = _listener = Listener(addr, FAMILY, backlog=8, authkey=key)
    finally:
        if old is not None:
            os.umask(old)

    def loop():
        while _listener is lst:
            try:
                conn = lst.accept()
            except Exception:  # noqa: BLE001 – falscher Schlüssel, abgebrochene Verbindung, Listener geschlossen
                if _listener is not lst:
                    return
                time.sleep(0.05)
                continue
            threading.Thread(target=_handle, args=(conn, core), daemon=True).start()
    threading.Thread(target=loop, name="tunebridge-ipc", daemon=True).start()
    return addr


def serving() -> bool:
    return _listener is not None


def close() -> None:
    global _listener
    lst, _listener = _listener, None
    if lst is not None:
        try:
            lst.close()           # entfernt unter Linux/macOS auch die Socket-Datei
        except OSError:
            pass


def _handle(conn, core) -> None:
    with conn:
        while True:
            try:
                q = json.loads(conn.recv_bytes(MAX))
                r = core.call(str(q["m"]), str(q["p"]), q.get("b"), timeout=float(q.get("t") or 60))
                try:
                    out = {"s": r.status, "b": r.json()}
                except ValueError:                     # kein JSON (z. B. die Oberfläche selbst)
                    out = {"s": r.status, "x": r.body.decode("utf-8", "replace")}
                conn.send_bytes(json.dumps(out).encode())
            except (EOFError, OSError):
                return
            except Exception as e:  # noqa: BLE001 – kaputte Anfrage beantworten statt die Verbindung abzureißen
                try:
                    conn.send_bytes(json.dumps({"s": 500, "b": {"detail": f"{type(e).__name__}: {e}"}}).encode())
                except OSError:
                    return


# ------------------------------------------------------------------ Gegenseite (Begleiter, zweiter Start, Rauchtest)
class Link:
    """Offene Verbindung zur App; mehrere Anfragen nacheinander möglich."""

    def __init__(self, timeout: float = 0):
        end = time.monotonic() + timeout
        while True:
            try:
                self._conn = Client(address(), FAMILY, authkey=_key())
                return
            except (OSError, EOFError, NotRunning) as e:
                if time.monotonic() >= end:
                    raise NotRunning(f"SH-Tunebridge läuft nicht ({type(e).__name__})") from e
                time.sleep(0.2)

    def request(self, method: str, path: str, data=None, timeout: float = 60):
        """-> (Status, Antwort als Objekt oder Text)"""
        self._conn.send_bytes(json.dumps({"m": method, "p": path, "b": data, "t": timeout}).encode())
        if not self._conn.poll(timeout + 5):
            raise TimeoutError(path)
        d = json.loads(self._conn.recv_bytes(MAX))
        return d["s"], d.get("b", d.get("x"))

    def close(self) -> None:
        self._conn.close()

    def __enter__(self):
        return self

    def __exit__(self, *a):
        self.close()


def request(path: str, data=None, method: str | None = None, timeout: float = 60, wait: float = 0):
    """Eine Anfrage an die laufende App. Fehler (>= 400) werden als RuntimeError gemeldet."""
    with Link(wait) as c:
        s, b = c.request(method or ("GET" if data is None else "POST"), path, data, timeout)
    if s >= 400:
        raise RuntimeError((b or {}).get("detail") if isinstance(b, dict) else f"Fehler {s}")
    return b
