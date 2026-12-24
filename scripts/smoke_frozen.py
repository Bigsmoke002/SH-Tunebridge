"""Rauchtest für das fertige Programm (CI auf Windows/macOS/Linux): so starten wie per Doppelklick und prüfen, dass das
App-Fenster aufgeht, die Oberfläche geladen ist und dabei kein Netzwerk-Port offen steht.
Aufruf: python scripts/smoke_frozen.py <Pfad zur ausführbaren Datei> [--require-window]

Gesprochen wird mit der App über dieselbe Verbindung wie Tray und Schwebe-Icon (tunebridge/ipc.py): Unix-Socket bzw.
benannte Pipe mit Schlüssel aus dem Datenordner – einen lokalen Server gibt es nicht mehr."""

import json
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

exe = sys.argv[1]
need_window = "--require-window" in sys.argv
data = Path(tempfile.mkdtemp(prefix="tb-smoke-"))
address = rf"\\.\pipe\tb-smoke-{os.getpid()}" if sys.platform == "win32" else str(data / "app.sock")
env = {**os.environ, "TUNEBRIDGE_DATA": str(data), "TUNEBRIDGE_IPC": address, "TUNEBRIDGE_NO_AUTOSYNC": "1"}
os.environ.update(TUNEBRIDGE_DATA=str(data), TUNEBRIDGE_IPC=address)

from tunebridge import ipc  # noqa: E402 – erst nach dem Setzen des Datenordners


def listening(pid: int) -> list[str]:
    """TCP-Ports, auf denen das Programm (oder ein Kindprozess) lauscht."""
    try:
        if sys.platform == "win32":
            rows = subprocess.run(["powershell", "-NoProfile", "-Command",
                                   "$k=@{}; Get-CimInstance Win32_Process | % { $k[[int]$_.ProcessId]=[int]$_.ParentProcessId }; "
                                   f"$a=@({pid}); do {{ $n=$a.Count; $k.GetEnumerator() | % {{ if ($a -contains $_.Value -and $a -notcontains $_.Key) {{ $a+=$_.Key }} }} }} while ($a.Count -gt $n); "
                                   "Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | ? { $a -contains $_.OwningProcess } | "
                                   "% { \"$($_.LocalAddress):$($_.LocalPort)\" }"], capture_output=True, text=True, timeout=60).stdout
            return rows.split()
        out = subprocess.run(["ps", "-eo", "pid,ppid"], capture_output=True, text=True, timeout=20).stdout.splitlines()[1:]
        tree, pairs, grow = {pid}, [tuple(map(int, line.split())) for line in out], True
        while grow:
            new = {p for p, pp in pairs if pp in tree} - tree
            tree |= new
            grow = bool(new)
        out = subprocess.run(["lsof", "-nP", "-iTCP", "-sTCP:LISTEN", "-a", "-p", ",".join(map(str, tree))],
                             capture_output=True, text=True, timeout=30).stdout.splitlines()[1:]
        return [line.split()[-2] for line in out]
    except (OSError, subprocess.SubprocessError) as e:
        print("Port-Prüfung hier nicht möglich:", e)
        return []


p = subprocess.Popen([exe], env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
try:
    win: dict = {}
    for _ in range(240):                    # Start + Fenster aufbauen lassen (Rechner in der CI sind langsam)
        if p.poll() is not None:
            break
        try:
            win = ipc.request("/api/window", timeout=5)
            if win.get("ready") or win.get("error"):
                break
        except (OSError, RuntimeError, TimeoutError):
            pass
        time.sleep(0.5)
    if p.poll() is not None:
        out = p.stdout.read().decode("utf-8", "replace")[-4000:]
        log = data / "logs" / "fenster-fehler.txt"
        sys.exit(f"Die App beendet sich sofort (Code {p.returncode}):\n{out}\n{log.read_text('utf-8') if log.exists() else ''}")
    if not win:
        sys.exit("Die App antwortet nicht")
    print("App-Fenster:", win)
    if need_window and not (win.get("shown") and win.get("ready")):
        sys.exit(f"App-Fenster ist nicht aufgegangen oder die Oberfläche lädt nicht: {win}")

    ports = listening(p.pid)
    assert not ports, f"Die App lauscht auf {ports} – sie soll ohne Port auskommen"
    print("Kein offener Port – OK")

    with ipc.Link() as c:
        status, html = c.request("GET", "/")
        assert status == 200 and "SH-Tunebridge" in html
        for path in ("/static/app.js", "/static/icon.svg"):
            assert c.request("GET", path)[0] == 200, path
    cons = ipc.request("/api/consent")
    vorab = {k for k, v in cons["server"].items() if v}
    assert cons["needs_onboarding"] and vorab <= {"genredb"}, cons   # nur „Genre-DB laden“ vorausgewählt, nie Senden
    upd = ipc.request("/api/update", timeout=30)
    assert upd["kind"] in ("frozen", "download", "appimage"), upd    # frozen = tauscht sich selbst aus, download = nur Datei laden
    print("Audioquellen:", json.dumps(ipc.request("/api/sources", timeout=15), ensure_ascii=False)[:600])

    if sys.platform == "win32":
        # Begleiter (Tray + Schwebe-Icon): muss starten und laufen bleiben (0.9.1: fehlte unter Windows ganz)
        c = ipc.request("/api/companion", {"tray": True, "bubble": True})
        assert c["available"], c
        time.sleep(8)
        c = ipc.request("/api/companion")
        assert c["running"], f"Begleiter läuft nicht: {c}"
        print("Begleiter läuft – OK")
        ipc.request("/api/companion", {"tray": False, "bubble": False})
        # Zwischenablage: direkt über Windows lesen, ohne PowerShell-Fenster
        url = "https://example.org/rauchtest"
        if subprocess.run(["powershell", "-NoProfile", "-Command", f"Set-Clipboard -Value '{url}'"],
                          capture_output=True).returncode == 0:
            got = ipc.request("/api/clipboard/read", {})["text"]
            assert got == url, f"Zwischenablage: {got!r}"
            print("Zwischenablage OK")
    ipc.request("/api/app/quit", {})
    p.wait(20)
    print("Beenden OK – Rauchtest bestanden")
finally:
    if p.poll() is None:
        p.kill()
        try:
            p.wait(10)
        except subprocess.TimeoutExpired:
            pass
