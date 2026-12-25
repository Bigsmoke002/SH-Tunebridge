"""Songs mit unsicherem Genre online neu nachschlagen – der Knopf „Neu nachschlagen“ unter „Gelernte Genres“.

„Neu einordnen“ (learn.reclassify) rechnet nur mit dem, was gespeichert ist. Weiß die App von einem Song nur ein grobes
Genre („Electronic“) oder gar keins, hilft das nicht: Hier fragt sie die Dienste noch einmal, genau wie beim Erkennen.

* Läuft nur auf Klick, im Hintergrund und im erlaubten Takt der Dienste. Es gibt höchstens einen Auftrag zur selben Zeit.
* Ein Genre weicht nur einem besseren (siehe _better). Kein Song verliert seins.
* Gefragt wird auch, wenn ein Band-Genre dem Dienst widerspricht: Es kann von einer gleichnamigen Band stammen.
* Eigene Einordnungen und die Gemeinschafts-Datenbank gehen vor: Solche Songs werden gar nicht erst gefragt.
* Songs bleiben in ihren Playlists. Das Genre zieht dort nur mit, wenn es noch das von der App bestimmte ist.
* Jeder Song wird sofort gespeichert. Nach „Abbrechen“ oder einem Neustart macht der nächste Klick mit dem Rest weiter.
* Songs aus SoundCloud-Playlists kennt oft kein anderer Dienst. Dort fragt die App mit dem verbundenen Konto nach dem Genre, das
  der Künstler angegeben hat – auch wenn sie den Song schon einmal vergeblich nachgeschlagen hat.
"""

from __future__ import annotations

import threading
import time
from dataclasses import asdict
from typing import NamedTuple

from .. import config, genredb, ratelimit, store
from .. import debuglog as dbg
from ..models import Track
from .classify import classify, contradicted
from .learn import _FIXED, GUESSED, LIBRARY
from .sources import soundcloud

UNSURE = 0.2              # höchstens so sicher sind grobe Angaben wie „Electronic“ (classify)
SURE = 0.5                # ein vorhandenes Genre weicht nur, wenn mehr als die Hälfte der Angaben für das neue spricht
AGAIN = 30 * 86400        # so lange heben die Quellen ihre Antworten auf – vorher käme dasselbe heraus
SECONDS = 8.0             # je Song, gemessen: MusicBrainz erlaubt nur eine Anfrage pro Sekunde und braucht mehrere
PAUSE = 5.0               # antwortet ein Dienst nicht (MusicBrainz ist öfter überlastet): so lange warten, dann noch einmal …
MAX_PAUSE = 300.0         # … und jedes Mal doppelt so lange, höchstens fünf Minuten. So übersteht der Auftrag auch Funklöcher
TRIES = 3                 # so viele Versuche bekommt ein Song, dann bleibt er offen
SHOW = 300                # so viele Änderungen zeigt die Oberfläche einzeln
_NAMES = {"iTunes-Suche": "Apple"}      # so heißt der Dienst auf dieser Seite

_job: dict | None = None
_lock = threading.Lock()


def _keys(t: Track) -> list[str]:
    return genredb.keys_of(t.artists, t.title, t.isrc)


# ------------------------------------------------------------------ Welche Songs?
def _unsure(t: Track, hint: str | None) -> bool:
    """Nach den heutigen Regeln beurteilt – das gespeicherte Ergebnis kann von einer älteren Version stammen."""
    c = classify(t.tags, hint, t.title)
    return not c.genre or c.confidence <= UNSURE or (contradicted(c.genre, hint) and not c.titled)


class _Found(NamedTuple):
    songs: list[Track]        # neu fragen kann etwas bringen – zuerst die aus Playlists und Verlauf
    recent: int               # erst kürzlich gefragt
    unknown: int              # kennt kein Dienst
    there: int                # von diesen beiden stehen so viele bei SoundCloud, aber dort kann die App gerade nicht fragen


def _open() -> _Found:
    """Die Songs mit unsicherem Genre."""
    from .. import consent
    own, fresh = genredb.own_index(), time.time() - AGAIN
    heard = {k for r in store.all_recognitions() for k in _keys(store.track_of(r["track"]))}     # erkannt: sicher ein Song
    entries = [(_keys(t), t) for e in store.all_entries() for t in [store.track_of(e["track"])]]
    where = {k: url for keys, t in entries if (url := soundcloud.address(t)) for k in keys}      # der Song-Speicher kennt sie nicht
    ask = soundcloud.ready()
    songs: dict[str, Track] = {}
    known: set[str] = set()
    recent: set[str] = set()
    unknown: set[str] = set()
    there: set[str] = set()
    for key, t, hint, source, ts, asked in store.song_states() if consent.local("cache") else ():
        known.add(key)
        song = t.isrc or key                 # ein Song steht unter ISRC und Name im Speicher
        if song in songs or song in recent or song in unknown or source in _FIXED or not _unsure(t, hint) \
                or genredb.lookup(t, own):
            continue
        keys = _keys(t)
        url = soundcloud.address(t) or next((where[k] for k in keys if k in where), None)
        if url and ask:
            t.ids["soundcloud"] = url        # damit kennt ihn ein Dienst
        if url and ask and not asked:
            songs[song] = t                  # dort wurde noch nie gefragt
        elif not _findable(t, hint) and heard.isdisjoint(keys):
            unknown.add(song)
        elif ts > fresh:
            recent.add(song)
        else:
            songs[song] = t
        if url and not ask and song not in songs:
            there.add(song)
    for keys, t in entries:
        if not t.genre and known.isdisjoint(keys) and not genredb.lookup(t, own):      # noch nie nachgeschlagen
            songs.setdefault(keys[0], t)
    mine = heard.union(*(keys for keys, _ in entries))
    return _Found(sorted(songs.values(), key=lambda t: mine.isdisjoint(_keys(t))), len(recent), len(unknown), len(there))


def _findable(t: Track, hint: str | None) -> bool:
    """Kennt wenigstens ein Dienst den Song selbst? Sonst ist es fast immer ein Video ohne Musik aus den YouTube-Likes. Danach
    noch einmal zu fragen brachte bei 54 von 54 geprüften nichts, und es verriete nur unnötig etwas. Tags allein zählen nicht:
    „usa“ gehört zum Künstlernamen und passt auf jeden Namensvetter."""
    return bool(t.genre or t.isrc or t.ids or hint)


def status() -> dict:
    """Für die Oberfläche: laufender oder letzter Auftrag und – wenn keiner läuft – wie viele Songs offen sind."""
    from .. import ai
    use = ai.settings()
    asks = bool(use["auto_genre"] and ai.ready()[0])
    out: dict = {"job": job(), "sources": ["Deezer", "Apple", "MusicBrainz"] + ["Last.fm"] * bool(config.opt("LASTFM_API_KEY"))
                 + ["SoundCloud"] * soundcloud.ready() + ["deine KI"] * asks, "paid": asks and any(ai.PROVIDERS[p]["cloud"] for p in use["use"])}
    if not out["job"] or out["job"]["state"] != "running":
        found = _open()
        out |= {"open": len(found.songs), "recent": found.recent, "unknown": found.unknown, "soundcloud": found.there,
                "seconds": round(len(found.songs) * SECONDS)}
    return out


# ------------------------------------------------------------------ Auftrag
def start() -> dict:
    """Auftrag starten. Läuft schon einer, bleibt es bei dem."""
    global _job
    with _lock:
        if not _job or _job["state"] != "running":
            _job = {"state": "running", "done": 0, "total": 0, "better": 0, "lost": 0, "changes": [], "started": time.time(), "again": 0.0,
                    "silent": []}
            threading.Thread(target=_run, args=(_job,), daemon=True).start()
    return status()


def cancel() -> None:
    """Sofort beenden. Der Song, der gerade dran ist, wird noch fertig; alles Bisherige ist gespeichert."""
    if _job and _job["state"] == "running":
        _job.update(state="cancelled", finished=time.time())


def job() -> dict | None:
    if not (j := _job):
        return None
    out = {k: v for k, v in j.items() if k != "again"}
    if j["state"] == "running":
        out.pop("changes")                   # wird bei jeder Nachfrage übertragen -> erst am Ende
        pace = (time.time() - j["started"]) / j["done"] if j["done"] >= 10 else SECONDS
        out["seconds"] = round((j["total"] - j["done"]) * pace)
        out["again"] = max(0, round(j["again"] - time.time()))        # Sekunden bis zum nächsten Versuch
        out["silent"] = [_NAMES.get(x, x) for x in j["silent"]]
        out["pausen"] = [{"label": _NAMES.get(x["label"], x["label"]), "s": x["paused"]} for x in ratelimit.state() if x["paused"]]
    return out


def _run(j: dict) -> None:
    try:
        connected = soundcloud.ready()
        songs = _open().songs
        j["total"], failed = len(songs), 0
        entries = _Entries()
        with ratelimit.patient():            # Pausen der Dienste abwarten statt Songs auszulassen
            for t in songs:
                if connected and soundcloud.address(t) and not soundcloud.ready():      # Anmeldung abgelaufen: bleibt offen
                    j.update(done=j["done"] + 1, lost=j["lost"] + 1, login=True)
                    continue
                for _ in range(TRIES):
                    if j["state"] != "running":
                        return
                    if _one(j, t, entries):
                        failed = 0
                        break
                    failed += 1
                    _wait(j, failed)
                else:
                    j["lost"] += 1
                j["done"] += 1
        if j["state"] == "running":
            j.update(state="done", finished=time.time())
        dbg.event("genre", "Neu nachgeschlagen", songs=j["done"], genauer=j["better"], offen=j["lost"])
    except Exception as e:  # noqa: BLE001
        dbg.error("genre", "Neu nachschlagen beendet", e)
        j.update(state="error", error=str(e), finished=time.time())


def _wait(j: dict, failed: int) -> None:
    """Warten, bis es sich lohnt, noch einmal zu fragen."""
    seconds = min(MAX_PAUSE, PAUSE * 2 ** (failed - 1))
    j["again"] = time.time() + seconds
    time.sleep(seconds)
    j["again"] = 0.0


def _one(j: dict, t: Track, entries: _Entries) -> bool:
    """Einen Song nachschlagen und übernehmen, was besser ist. False = es fehlen Antworten (von j["silent"]) oder ein Fehler."""
    j["silent"] = []
    try:
        return _look_up(j, t, entries)
    except Exception as e:  # noqa: BLE001
        dbg.error("genre", "Neu nachschlagen: Song übersprungen", e)
        return False


def _look_up(j: dict, t: Track, entries: _Entries) -> bool:
    from .. import enrich, songcache
    keys = _keys(t)
    got = store.song_get(keys, used=False)
    if got and got[2] > j["started"]:
        return True                          # inzwischen schon frisch nachgeschlagen (erkannt, sortiert)
    rec = songcache.as_recognition(store.track_of(got[0]) if got else t, got[1] if got else {})
    rec.links |= songcache.links_of(t)       # aus der Playlist
    track, extra = enrich.look_up(rec, retry=True)
    if silent := ratelimit.unanswered():
        j["silent"] = silent
        return False
    with LIBRARY:
        _take(j, keys, entries, t, rec, track, extra)
    return True


def _take(j: dict, keys: list[str], entries: _Entries, t: Track, rec, track: Track, extra: dict) -> None:
    from .. import consent, songcache
    if genredb.lookup(t):
        return                               # inzwischen von Hand eingeordnet
    got = store.song_get(keys, used=False)   # noch einmal: „Neu einordnen“ kann ihn gerade geändert haben
    old, was = got[:2] if got else (asdict(t), {})
    before = (old.get("genre"), old.get("subgenre"))
    better = _better(old, was, track, extra, extra.pop("namesake", False))
    if (better or not got) and consent.local("cache"):
        track.ids = {**(old.get("ids") or {}), **track.ids}
        songcache.save(rec, track, {**was, **{k: v for k, v in extra.items() if v is not None or k == "genre_hint"}})
    elif got:
        store.song_checked(keys, bool(extra.get("soundcloud")))
    if better:
        entries.move(keys, before, track)
        _move_history(keys, before, track, extra)
        if (track.genre, track.subgenre) != before:
            j["better"] += 1
            if len(j["changes"]) < SHOW:
                j["changes"].append({"title": track.title, "artist": track.artist, "before": before,
                                     "genre": track.genre, "subgenre": track.subgenre})


def _better(old: dict, was: dict, track: Track, extra: dict, namesake: bool) -> bool:
    """Ist das neu nachgeschlagene Genre besser als das gespeicherte?"""
    if not track.genre or not old.get("genre") or extra["confidence"] > SURE:
        return bool(track.genre)
    hint = extra["genre_hint"]
    if namesake and contradicted(old["genre"], hint):
        return not contradicted(track.genre, hint)        # das bisherige kam von einer gleichnamigen Band
    # Geraten ist wie beim Erkennen besser als grob, aber nicht besser als schon einmal geraten
    return extra["genre_source"] in GUESSED and was.get("genre_source") not in GUESSED \
        and classify(old.get("tags") or {}, was.get("genre_hint")).confidence <= UNSURE


# ------------------------------------------------------------------ Playlists und Verlauf mitziehen
class _Entries:
    """Welche Playlist-Einträge gehören zu einem Song? Einmal aufgebaut; was während des Auftrags dazukommt, folgt nach."""

    def __init__(self):
        self.ids: dict[str, set[int]] = {}
        self.last = 0

    def move(self, keys: list[str], before: tuple, new: Track) -> None:
        """Neues Genre in die Einträge schreiben, die noch das bisherige der App (oder keins) tragen – jedes andere stammt
        von Hand oder aus der KI-Prüfung und bleibt. Gelesen wird frisch: Der Auftrag dauert Stunden."""
        for e in store.all_entries(after=self.last):
            self.last = max(self.last, e["id"])
            for k in _keys(store.track_of(e["track"])):
                self.ids.setdefault(k, set()).add(e["id"])
        for eid in set().union(*(self.ids.get(k, ()) for k in keys)):
            t = store.get_entry(eid)
            if t and not set(keys).isdisjoint(_keys(store.track_of(t))) and _put(t, before, new):
                store.update_entry(eid, t)


def _move_history(keys: list[str], before: tuple, new: Track, extra: dict) -> None:
    for r in store.all_recognitions():
        t, x = r["track"], r["extra"]
        if x.get("genre_source") in _FIXED or set(keys).isdisjoint(_keys(store.track_of(t))) or not _put(t, before, new):
            continue
        x.update({k: extra[k] for k in ("confidence", "genre_source", "genre_hint")})
        store.update_recognition(r["id"], t, x)


def _put(t: dict, before: tuple, new: Track) -> bool:
    if (t.get("genre"), t.get("subgenre")) not in (before, (None, None)):
        return False
    t["genre"], t["subgenre"], t["niche"] = new.genre, new.subgenre, new.niche
    if t.get("tags"):
        t["tags"] = new.tags
    return True
