"""Playlists/Likes übertragen – zwischen SH-Tunebridge (lokal) und angebundenen Diensten.

Sparsam mit API-Aufrufen:
  * Treffer werden pro Dienst gespeichert (Cache „match:<dienst>“) – ein zweiter Lauf
    oder dieselben Songs in einer anderen Playlist kosten keinen Aufruf mehr.
  * ISRC zuerst (exakt, 1 Aufruf), Textsuche nur als Notlösung.
  * Hinzufügen in Paketen (100 Songs pro Aufruf).
"""

from __future__ import annotations

import threading
import time
import uuid
from dataclasses import asdict

from . import store
from .models import Track
from .providers import get_provider
from .providers.base import Rest

_jobs: dict[str, dict] = {}
MISS_DAYS = 7           # so lange gilt „nicht gefunden“: Dienste bekommen neue Songs, und die Suche hier wird besser


def sources() -> list[dict]:
    """Alles, was als Quelle wählbar ist."""
    out = [{"service": "local", "id": p.name, "name": p.name, "count": len(p.tracks)} for p in store.local_playlists()]
    return out


def load(service: str, pid: str) -> list[Track]:
    if service == "local":
        return next((p.tracks for p in [*store.local_playlists(), *store.exported_playlists()] if p.name == pid), [])
    if service == "link":               # pid = "<auftrag>" oder "<auftrag>:1,4,7" (Auswahl)
        from . import linkimport
        jid, _, sel = pid.partition(":")
        return linkimport.tracks(jid, [int(x) for x in sel.split(",") if x.isdigit()] if sel else None)
    if service == "url":                # pid = resolve_quick()-ID oder direkte öffentliche URL
        from . import linkimport
        return linkimport.resolved_tracks(pid)
    from . import services
    if services.reads_itself(service):  # Deezer, Last.fm, geladene Datei, YouTube-Kanal, Playlist von Freunden
        return services.load(service, pid)[1]
    prov = get_provider(service)
    return prov.liked() if pid == "__liked__" else prov.playlist_tracks(pid)


def _genres_first(job: dict) -> None:
    """Auf diesen PC kommen die Songs mit Genre. Bestimmt der Link-Import sie gerade noch, wartet die Übertragung darauf."""
    from . import linkimport
    jid, _, sel = job["src_id"].partition(":")

    def tick(done: int, total: int) -> None:
        if job["cancel"]:
            raise InterruptedError
        job.update(state="genres", done=done, total=total)
    linkimport.wait_genres(jid, [int(x) for x in sel.split(",") if x.isdigit()] if sel else None, tick)
    job["done"] = 0


def _match(prov, t: Track) -> Track | None:
    ns, key = f"match:{prov.name}", store.track_key(t)
    hit = store.cache_get(ns, key) or store.cache_get(ns, key, max_age=MISS_DAYS * 86400)     # {} = nicht gefunden
    if hit is not None:
        return Track(**hit) if hit else None
    m = prov.find(t)
    store.cache_set(ns, key, asdict(m) if m else {})
    return m


def _name(t: Track) -> dict:
    return {"title": t.title, "artist": ", ".join(t.artists)}


def _run(job: dict) -> None:
    try:
        if job["src"] == "link" and job["dst"] == "local":
            _genres_first(job)
        job["state"] = "loading"
        tracks = job.get("tracks")
        if tracks is None:
            tracks = load(job["src"], job["src_id"])
        job["total"] = len(tracks)
        found, missing = [], []
        if job["dst"] == "local":
            job["state"] = "adding"
            job["added"] = 0
            for i, t in enumerate(tracks):
                job["added"] += bool(store.add_to_playlist(job["name"], t))
                job["done"] = i + 1
            found = tracks
        else:
            prov = get_provider(job["dst"])
            if not job.get("dry") and not getattr(prov, "can_write", lambda: True)():
                raise PermissionError(f"{getattr(prov, 'title', job['dst'])} ist nur zum Lesen verbunden – bitte zuerst das Schreibrecht erteilen")
            job["state"] = "matching"
            src = {}                        # Treffer -> Song der Quelle: Meldungen nennen deine Titel, nicht die des Dienstes
            for i, t in enumerate(tracks):
                if job["cancel"]:
                    raise InterruptedError
                if t.ids.get(prov.name):
                    m = t
                else:
                    try:
                        m = _match(prov, t)
                    except Exception as e:
                        # z. B. YouTube-Tageskontingent: Gefundenes ist gemerkt, ein späterer Lauf setzt fort
                        if not found:
                            raise
                        job["stopped"] = str(e)
                        missing += tracks[i:]
                        break
                (found.append(m) if m else missing.append(t))
                src[id(m)] = t
                job["done"] = i + 1
            job["state"] = "adding"
            if job.get("dry"):
                rest = None
            elif job["like"]:
                rest = prov.like(found)
            else:
                pid = job.get("dst_pid") or prov.create_playlist(job["name"])
                job["url"] = getattr(prov, "playlist_url", lambda x: None)(pid)
                try:
                    rest = prov.add_to_playlist(pid, found)
                except Exception as e:
                    if not job.get("dst_pid"):
                        job["dst_pid_created"] = pid
                    raise RuntimeError(f"{e} (Die Playlist ist schon angelegt. Wähle später „Vorhandene“ und "
                                       f"diese Playlist, dann geht es dort weiter)") from e
                job["url"] = getattr(prov, "playlist_url", lambda x: None)(pid) or job.get("url")
            rest = rest or Rest()
            out = {id(m) for m in (*rest.gone, *rest.full)}
            found = [m for m in found if id(m) not in out]
            missing += [src[id(m)] for m in rest.gone]
            if rest.full:
                job.update(left=[_name(src[id(m)]) for m in rest.full],
                           left_why=f"{prov.title} nimmt höchstens {rest.limit} Songs je Playlist an")
        job.update(state="done", found=len(found), missing=[_name(t) for t in missing])
        from . import debuglog as dbg
        left = len(job.get("left") or [])
        (dbg.problem if missing or left else dbg.event)("übertragen", f"Fertig: {len(found)} gefunden, {len(missing)} fehlen"
                                                + (f", {left} passten nicht mehr hinein" if left else ""),
                                                fehlend=[f"{', '.join(t.artists)} – {t.title}" for t in missing][:50])
    except InterruptedError:
        job["state"] = "cancelled"
    except Exception as e:
        from . import debuglog as dbg
        dbg.error("übertragen", "Übertragung abgebrochen", e)
        job.update(state="error", error=str(e))
    job["finished"] = time.time()


def start(src: str, src_id: str, dst: str, name: str, like: bool = False, dst_pid: str = "",
          tracks: list[Track] | None = None, dry: bool = False) -> str:
    """tracks: Songs direkt mitgeben statt aus src/src_id lesen. dry: nur suchen, beim Dienst nichts anlegen."""
    jid = uuid.uuid4().hex[:10]
    _jobs[jid] = {"id": jid, "src": src, "src_id": src_id, "dst": dst, "name": name, "like": like, "dst_pid": dst_pid,
                  "tracks": tracks, "dry": dry, "state": "queued", "done": 0, "total": 0, "cancel": False, "started": time.time()}
    threading.Thread(target=_run, args=(_jobs[jid],), daemon=True).start()
    return jid


def job(jid: str) -> dict | None:
    j = _jobs.get(jid)
    return {k: v for k, v in dict(j).items() if k not in ("cancel", "tracks")} if j else None


def cancel(jid: str) -> None:
    if jid in _jobs:
        _jobs[jid]["cancel"] = True
