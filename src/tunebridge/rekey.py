"""Umstellung der Song-Kennungen (Datenbank v5).

Bis v0.14.0 fielen beim Bilden der Kennung „künstler|titel“ alle nicht-lateinischen Buchstaben weg. Aus
„Кино – Группа крови“ und „Дора – Дорадура“ wurde so dieselbe leere Kennung „|“: Songs galten als doppelt und
bekamen Genre, Cover oder Tempo eines fremden Songs. matching.name_key behält jetzt alle Schriften; hier werden
die schon gespeicherten Kennungen umgerechnet. Rein lateinische Kennungen ändern sich dabei nie.

Regeln
  * Eigene Daten (Playlists, eigene Genres, KI-Markierung) werden umgerechnet, nie gelöscht. Lässt sich nicht
    sagen, zu welchem Song ein Eintrag gehört, bleibt er unverändert liegen.
  * Zwischengespeichertes aus dem Netz wird umgerechnet, wenn der Song eindeutig ist, sonst verworfen – die App
    holt es bei Bedarf neu.
Vorher legt store.migrate() eine Sicherung an. Alles läuft in einer Transaktion: ganz oder gar nicht.
"""

from __future__ import annotations

import json
import re
import sqlite3
import unicodedata
from collections import defaultdict

from .matching import name_key
from .models import Track

# ------------------------------------------------------------------ Kennung wie bis v0.14.0 – nicht mehr ändern!
_NOISE = re.compile(
    r"[\(\[](official\s*(music\s*)?(video|audio|visuali[sz]er)|lyric(s)?\s*video|"
    r"out\s*now|free\s*(download|dl)|hd|hq|4k|premiere|clip officiel)[\)\]]",
    re.I,
)
_FEAT = re.compile(r"[\(\[]?\s*\b(feat\.?|ft\.?|featuring)\s+[^\)\]\-]+[\)\]]?", re.I)


def _old(text: str) -> str:
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    text = _FEAT.sub(" ", _NOISE.sub(" ", text)).replace("&", " and ")
    return re.sub(r"\s+", " ", re.sub(r"[^\w\s]", " ", text.lower())).strip()


def old_key(artist: str, title: str) -> str:
    return f"{_old(artist)}|{_old(title)}"


def old_track_key(t: Track) -> str:
    return t.isrc or old_key(t.artist, t.title)


# ------------------------------------------------------------------ Umrechnen
_CACHES = ("audiofeat", "itunes_song", "links_itunes", "versions")     # + match:<Dienst>; Kennung = Song
_MARK = "ai_mark"                                                      # vom Nutzer gesetzt


def _new(artist: str, title: str) -> str:
    return f"{name_key(artist)}|{name_key(title)}"


def _half(key: str) -> bool:
    """Künstler oder Titel ist beim Kürzen ganz verschwunden – dahinter können viele Songs stecken."""
    return key.startswith("|") or key.endswith("|")


class _Map:
    """Alte Kennung -> neue Kennungen aller bekannten Songs, die früher diese Kennung hatten."""

    def __init__(self):
        self.d: dict[str, set[str]] = defaultdict(set)

    def add(self, t: dict) -> None:
        artists, title = [a for a in t.get("artists") or [] if isinstance(a, str)], t.get("title") or ""
        for a in {", ".join(artists), artists[0] if artists else ""}:
            self.d[old_key(a, title)].add(_new(a, title))

    def only(self, key: str) -> str | None:
        """Neue Kennung, wenn genau ein bekannter Song dahintersteckt."""
        n = self.d.get(key) or ()
        return next(iter(n)) if len(n) == 1 else None

    def cached(self, key: str) -> str | None:
        """Neue Kennung für Zwischengespeichertes. None = nicht eindeutig -> verwerfen."""
        n = self.only(key)
        if n == key or (key not in self.d and not _half(key)):
            return key
        return None if _half(key) else n


def _moved(known: _Map, old: str | None, names: list[str], title: str) -> str | None:
    """Neue Kennung einer eigenen Einordnung. Gespeichert sind alle Künstler, die Kennung nutzt nur den ersten."""
    if not old or "|" not in old:
        return old
    for n in range(1, len(names) + 1):
        artist = ", ".join(names[:n])
        if old_key(artist, title) == old:
            return _new(artist, title)
    return known.only(old) or old


def run(c: sqlite3.Connection) -> dict:
    """Alle gespeicherten Kennungen umrechnen (in der Transaktion des Aufrufers). -> Zahlen fürs Protokoll."""
    done = {"playlists": 0, "songs": 0, "speicher": 0, "verworfen": 0, "genres": 0}
    known = _Map()
    entries = [(r[0], r[1], json.loads(r[2])) for r in c.execute("SELECT id, key, track FROM entries")]
    songs = [(r[0], json.loads(r[1])) for r in c.execute("SELECT key, track FROM songs")]
    for t in (*(e[2] for e in entries), *(s[1] for s in songs),
              *(json.loads(r[0]) for r in c.execute("SELECT track FROM recognitions"))):
        known.add(t)

    def drop(sql: str, args: tuple) -> None:
        done["verworfen"] += c.execute(sql, args).rowcount

    # Playlists – der Song steht dabei, also immer eindeutig
    for eid, key, t in entries:
        artist, title = ", ".join(t.get("artists") or []), t.get("title") or ""
        if key == old_key(artist, title) and (new := _new(artist, title)) != key:
            done["playlists"] += c.execute("UPDATE OR IGNORE entries SET key=? WHERE id=?", (new, eid)).rowcount

    # Song-Speicher: halb leere Kennungen haben Angaben verschiedener Songs vermischt -> neu nachschlagen lassen
    for key, t in songs:
        if "|" not in key:                      # ISRC
            continue
        artist, title = (t.get("artists") or [""])[0], t.get("title") or ""
        new = _new(artist, title) if key == old_key(artist, title) else known.cached(key)
        if new == key:
            continue
        if new is None or _half(key):
            drop("DELETE FROM songs WHERE key=?", (key,))
        else:
            done["songs"] += c.execute("UPDATE OR IGNORE songs SET key=? WHERE key=?", (new, key)).rowcount

    # Zwischenspeicher (Tempo/Tonart, Apple-Treffer, Übertragungs-Treffer, Versionen) und KI-Markierung
    marks = ",".join("?" * len(_CACHES))
    for ns, key in c.execute(f"SELECT ns, key FROM cache WHERE ns IN ({marks}, ?) OR ns LIKE 'match:%'",
                             (*_CACHES, _MARK)).fetchall():
        if "|" not in key:
            continue
        new = (known.only(key) or key) if ns == _MARK else known.cached(key)
        if new is None:
            drop("DELETE FROM cache WHERE ns=? AND key=?", (ns, key))
        elif new != key:
            done["speicher"] += c.execute("UPDATE OR IGNORE cache SET key=? WHERE ns=? AND key=?", (new, ns, key)).rowcount
    for (key,) in c.execute("SELECT key FROM cache WHERE ns='musicbrainz' AND key LIKE '%|%'").fetchall():
        artists, _, title = key.rpartition("|")               # „künstler+künstler|titel“
        if not title or not all(artists.split("+")):
            drop("DELETE FROM cache WHERE ns='musicbrainz' AND key=?", (key,))
    # Bis v0.14.0 wurde auch ein Netzfehler als „keine Hörprobe“ gemerkt – diese Einträge einmal neu versuchen
    drop("DELETE FROM cache WHERE ns='audiofeat' AND value='{}'", ())

    # Fingerabdrücke: „Kennung@Tempo“
    for (ref,) in c.execute("SELECT DISTINCT ref FROM fingerprints").fetchall():
        key, _, speed = ref.rpartition("@")
        if "|" not in key:
            continue
        new = known.cached(key)
        if new is None:
            drop("DELETE FROM fingerprints WHERE ref=?", (ref,))
        elif new != key:
            c.execute("UPDATE fingerprints SET ref=? WHERE ref=?", (f"{new}@{speed}", ref))

    # Eigene Genres (Tabelle entsteht erst bei der ersten Einordnung). community_sent bleibt: unter der alten
    # Kennung nützt der Beitrag niemandem, mit neuer Kennung wird er – nur mit Einwilligung – noch einmal gesendet.
    if c.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='genre_votes'").fetchone():
        for r in c.execute("SELECT key, alt, artist, title FROM genre_votes").fetchall():
            key, alt, names, title = r[0], r[1], (r[2] or "").split(", "), r[3] or ""
            nk, na = _moved(known, key, names, title), _moved(known, alt, names, title)
            if (nk, na) != (key, alt):
                done["genres"] += c.execute("UPDATE OR IGNORE genre_votes SET key=?, alt=? WHERE key=?", (nk, na, key)).rowcount
    return done
