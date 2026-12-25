"""Rate-Limits aller Online-Dienste an einer Stelle – vorab einhalten statt erst geblockt werden.

* Jeder Dienst hat ein Budget (n Anfragen pro Zeitfenster) und einen Mindestabstand.
  Vor jeder Anfrage wird gewartet, bis wieder Budget frei ist (kurz) – oder abgebrochen (lang).
* Antwortet ein Dienst trotzdem mit „zu viele Anfragen“ (HTTP 429 o. ä.), pausiert die App
  diesen Dienst (Retry-After oder Standardpause) und zeigt das in der Oberfläche an.

Grenzen: Last.fm ≤ 5/s (API-Bedingungen), Deezer 50 pro 5 s (Doku), iTunes-Suche ~20/min (Apple), SoundCloud ~100/min (Doku).
Shazam ist inoffiziell und nennt keine Grenze – deshalb bewusst vorsichtig.
"""

from __future__ import annotations

import asyncio
import threading
import time
from collections import deque
from dataclasses import dataclass, field


class LimitReached(RuntimeError):
    def __init__(self, service: str, wait: float, why: str):
        self.service, self.wait = service, wait
        super().__init__(why)


@dataclass
class _Limit:
    label: str
    count: int            # Anfragen …
    window: float         # … pro so vielen Sekunden
    gap: float = 0.0      # Mindestabstand zwischen zwei Anfragen
    pause: float = 60.0   # Standardpause nach „zu viele Anfragen“
    hits: deque = field(default_factory=deque)
    paused_until: float = 0.0
    reason: str = ""
    blocked_total: int = 0


LIMITS: dict[str, _Limit] = {
    "shazam": _Limit("Shazam", 10, 60, gap=2.0, pause=90),   # Serien in wenigen Sekunden lösen Sperren aus
    "lastfm": _Limit("Last.fm", 4, 1, gap=0.2, pause=60),
    "deezer": _Limit("Deezer", 40, 5, pause=10),
    "itunes": _Limit("iTunes-Suche", 18, 60, gap=0.5, pause=120),
    "musicbrainz": _Limit("MusicBrainz", 1, 1.1, gap=1.1, pause=10),
    "discogs": _Limit("Discogs", 50, 60, gap=0.3, pause=60),            # mit Token 60/min laut Discogs
    "soundcloud": _Limit("SoundCloud", 80, 60, pause=60),               # nur Nachschlagen (providers/soundcloud.py: ask)
    "audd": _Limit("AudD", 10, 60, gap=1.0, pause=120),
    "acrcloud": _Limit("ACRCloud", 10, 60, gap=1.0, pause=120),
}
_lock = threading.Lock()
_tl = threading.local()          # pro Thread: geduldiger Modus (Sortier-Aufträge) und „etwas wurde übersprungen“


class patient:
    """Für lange Aufträge (Playlist sortieren): Pausen und volle Budgets abwarten statt den Song ohne Genre
    durchzuwinken. Nur im eigenen Thread wirksam – die Oberfläche bleibt schnell."""
    def __init__(self, max_wait: float = 180.0):
        self.max_wait = max_wait

    def __enter__(self):
        self.prev = getattr(_tl, "patient", 0.0)
        _tl.patient = self.max_wait
        return self

    def __exit__(self, *exc):
        _tl.patient = self.prev
        return False


def is_patient() -> bool:
    return bool(getattr(_tl, "patient", 0.0))


def reset_skipped() -> None:
    _tl.skipped, _tl.lost, _tl.open = False, set(), set()


def skipped() -> bool:
    """Wurde seit reset_skipped() in diesem Thread eine Anfrage wegen eines Limits übersprungen?"""
    return bool(getattr(_tl, "skipped", False))


def unanswered() -> list[str]:
    """Welche Dienste gaben seit reset_skipped() in diesem Thread einmal keine brauchbare Antwort – übersprungen, geblockt,
    gestört, kein Internet? „Nichts gefunden“ ist eine Antwort."""
    names = getattr(_tl, "lost", set()) | getattr(_tl, "open", set())
    return [lim.label for name, lim in LIMITS.items() if name in names]


def _lose(name: str) -> None:
    if hasattr(_tl, "lost"):
        _tl.lost.add(name)



def _delay(lim: _Limit, now: float) -> float:
    """Wartezeit bis zur nächsten erlaubten Anfrage (0 = sofort)."""
    if lim.paused_until > now:
        return lim.paused_until - now
    while lim.hits and now - lim.hits[0] >= lim.window:
        lim.hits.popleft()
    d = 0.0
    if len(lim.hits) >= lim.count:
        d = lim.hits[-lim.count] + lim.window - now     # nicht hits[0]: hinten stehen auch schon vergebene, künftige Plätze
    if lim.hits and lim.gap:
        d = max(d, lim.hits[-1] + lim.gap - now)
    return max(0.0, d)


def _reserve(name: str, max_wait: float) -> float:
    lim = LIMITS[name]
    pat = getattr(_tl, "patient", 0.0)
    while True:
        with _lock:
            now = time.time()
            d = _delay(lim, now)
            paused = lim.paused_until > now
            if not paused and d <= max(max_wait, pat):
                lim.hits.append(now + d)   # Platz reservieren
                return d
            if not (pat and d <= pat):
                _tl.skipped = True
                _lose(name)
                if paused:
                    raise LimitReached(name, d, f"{lim.label}: Limit erreicht – Pause noch {round(d)} s")
                raise LimitReached(name, d, f"{lim.label}: zu viele Anfragen – nächste in {round(d)} s möglich")
        time.sleep(min(d, 5.0))            # geduldig: Pause abwarten, in Schritten (neue Sperren zählen mit)


def wait_sync(name: str, max_wait: float = 10.0) -> None:
    d = _reserve(name, max_wait)
    if d:
        time.sleep(d)


async def wait_async(name: str, max_wait: float = 10.0) -> None:
    d = _reserve(name, max_wait)
    if d:
        await asyncio.sleep(d)


def blocked(name: str, retry_after: float | None = None, why: str = "zu viele Anfragen") -> float:
    """Dienst hat geblockt -> Pause setzen. Gibt die Pause in Sekunden zurück."""
    lim = LIMITS[name]
    _lose(name)
    pause = retry_after if retry_after and 0 < retry_after < 3600 else lim.pause
    with _lock:
        lim.paused_until = max(lim.paused_until, time.time() + pause)
        lim.reason = why
        lim.blocked_total += 1
    try:
        from . import debuglog as dbg
        dbg.problem("limit", f"{lim.label} blockt ({why}) – Pause {round(pause)} s")
    except Exception:
        pass
    return pause


def paused(name: str) -> float:
    lim = LIMITS[name]
    return max(0.0, lim.paused_until - time.time())


def free(name: str) -> int:
    """Wie viele Anfragen gerade ohne Warten möglich sind."""
    lim = LIMITS[name]
    with _lock:
        now = time.time()
        if lim.paused_until > now:
            return 0
        _delay(lim, now)
        return max(0, lim.count - len(lim.hits))


def state() -> list[dict]:
    now = time.time()
    out = []
    with _lock:
        for k, lim in LIMITS.items():
            _delay(lim, now)
            out.append({"id": k, "label": lim.label, "paused": round(max(0.0, lim.paused_until - now)),
                        "reason": lim.reason if lim.paused_until > now else "",
                        "used": sum(h <= now for h in lim.hits), "limit": lim.count, "window": lim.window})
    return out


def retry_after(headers) -> float | None:
    try:
        return float(headers.get("retry-after")) if headers.get("retry-after") else None
    except (TypeError, ValueError):
        return None


def httpx_hooks(name: str, max_wait: float = 10.0) -> dict:
    """event_hooks für einen httpx.Client: vor jeder Anfrage warten, 429 erkennen, Unbeantwortetes merken (unanswered)."""
    def before(request):
        wait_sync(name, max_wait)
        if (waiting := getattr(_tl, "open", None)) is not None:
            waiting.add(name)

    def after(response):
        if response.status_code == 429 or (response.status_code == 403 and name == "itunes"):     # Apple sagt es mit 403
            blocked(name, retry_after(response.headers), f"HTTP {response.status_code}")
        elif response.status_code < 500 and (waiting := getattr(_tl, "open", None)):
            waiting.discard(name)
    return {"request": [before], "response": [after]}

