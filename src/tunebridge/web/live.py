"""Laufende Anzeigen – Pegel und Songwechsel-Wache – zum Abholen.

Früher zwei WebSockets; die gibt es nur mit einem Server. Jetzt holt sich die Oberfläche (und der Begleiter) die
Werte nacheinander ab: Eine Abfrage wartet, bis etwas Neues da ist. Holt eine Weile niemand mehr ab, endet die
Quelle von selbst (Fenster zu, Seite neu geladen) – die Aufnahme bleibt also nie versehentlich offen."""

from __future__ import annotations

import asyncio
import secrets
import time

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from .. import debuglog as dbg
from ..recognize import meter

router = APIRouter()
IDLE_S = {"level": 6.0, "hold": 40.0}      # so lange ohne Abfrage, dann Schluss
MAX_WAIT = {"level": 2.0, "hold": 25.0}    # so lange wartet eine einzelne Abfrage höchstens
KEEP = 50                                  # Pegel: höchstens 2 s Rückstand aufheben


class Feed:
    def __init__(self, kind: str, gen):
        self.id = secrets.token_hex(8)
        self.kind, self.gen = kind, gen
        self.items: list[tuple[int, dict]] = []
        self.seq = 0
        self.done = False
        self.news = asyncio.Event()
        self.asked = time.monotonic()
        self.task = asyncio.create_task(self._pump())
        self.watch = asyncio.create_task(self._watch())

    def _put(self, item: dict) -> None:
        self.seq += 1
        self.items.append((self.seq, item))
        del self.items[:-KEEP]
        self.news.set()

    async def _pump(self) -> None:
        try:
            async for item in self.gen:
                self._put(item)
                if self.kind == "hold" and item.get("done"):
                    dbg.event("dauer", "Songwechsel-Wache beendet", grund=item["why"])
                    break
        except asyncio.CancelledError:
            raise
        except LookupError as e:
            self._put({"done": True, "why": "fehler", "error": str(e)} if self.kind == "hold" else {"error": str(e)})
        except asyncio.IncompleteReadError:
            pass                         # Aufnahmegerät weg/beendet
        except Exception as e:  # noqa: BLE001 – Anzeige meldet den Grund, der Rest der App läuft weiter
            self._put({"done": True, "why": "fehler", "error": str(e)} if self.kind == "hold" else {"error": str(e)})
        finally:
            await self.gen.aclose()
            self.done = True
            self.news.set()

    async def _watch(self) -> None:
        """Fragt niemand mehr ab, die Quelle schließen – auch wenn das Gerät gerade gar nichts liefert."""
        while not self.done:
            await asyncio.sleep(1)
            if time.monotonic() - self.asked > IDLE_S[self.kind]:
                self.task.cancel()
                return

    async def take(self, after: int, wait: float) -> dict:
        self.asked = time.monotonic()
        end = self.asked + min(wait, MAX_WAIT[self.kind])
        while self.seq <= after and not self.done:
            left = end - time.monotonic()
            if left <= 0:
                break
            self.news.clear()
            try:
                await asyncio.wait_for(self.news.wait(), left)
            except asyncio.TimeoutError:
                break
        self.asked = time.monotonic()
        return {"next": self.seq, "items": [x for n, x in self.items if n > after], "done": self.done}

    async def close(self) -> None:
        self.watch.cancel()
        self.task.cancel()
        try:
            await self.task
        except (asyncio.CancelledError, Exception):  # noqa: BLE001
            pass


_feeds: dict[str, Feed] = {}


class LiveReq(BaseModel):
    kind: str = "level"          # level = Pegel + Spektrum (~25/s) · hold = Dauer-Modus: warten, bis der Song wechselt
    source: str = "desktop"
    limit: float = 60


@router.post("/api/live")
async def live_open(req: LiveReq):
    if req.kind == "level":
        gen = meter.levels(req.source)
    elif req.kind == "hold":
        from ..recognize import hold
        gen = hold.watch(req.source, min(max(5.0, req.limit), 300.0))
    else:
        raise HTTPException(400, "Unbekannte Anzeige")
    for k in [k for k, f in _feeds.items() if f.done and time.monotonic() - f.asked > 60]:
        del _feeds[k]
    f = Feed(req.kind, gen)
    _feeds[f.id] = f
    return {"id": f.id}


@router.get("/api/live/{fid}")
async def live_take(fid: str, after: int = 0, wait: float = 25):
    f = _feeds.get(fid)
    if f is None:
        return {"next": after, "items": [], "done": True}
    r = await f.take(after, wait)
    if r["done"]:
        _feeds.pop(fid, None)
    return r


@router.delete("/api/live/{fid}")
async def live_close(fid: str):
    f = _feeds.pop(fid, None)
    if f:
        await f.close()
    return {"ok": True}
