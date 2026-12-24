"""Doppelte Songs in deinen lokalen Playlists finden.

Drei Arten:
  doppelt   – derselbe Song steht in EINER Playlist mehrfach (z. B. einmal mit ISRC, einmal ohne). Immer überflüssig.
  mehrfach  – derselbe Song steht in mehreren Playlists. Kann gewollt sein – du entscheidest.
  versionen – Original und Remix/Edit/Slowed … desselben Songs. Nur zur Info („ist ein anderer Song“).

„Derselbe Song“ = gleiche ISRC oder gleicher Hauptkünstler + Titel (normalisiert, ohne „feat.“, „Official Video“ …).
Ausnahme: gleicher Name, aber andere ISRC UND andere Länge = verschiedene Aufnahmen (z. B. Remix ohne Zusatz im Titel).
Die zählen als „versionen“ – sonst würde „Alle Kopien entfernen“ eigene Songs löschen.
Alles läuft lokal auf der eigenen Datenbank.
"""

from __future__ import annotations

import json

import re
from collections import defaultdict

from . import store
from .matching import hard_version, name_key
from .versions import main_artist, split_version

# Klammern/Anhänge mit Versionsangabe: „(Hardtekk Remix)“, „- VIP“, „[Extended Mix]“
_VERSION_PART = re.compile(
    r"\s*(?:[\(\[][^\)\]]*\b(?:remix|vip|edit|bootleg|flip|rework|dub|refix|mix|version|ver|live|acoustic|"
    r"remaster(?:ed)?|slowed|reverb|sped up|nightcore|cover)\b[^\)\]]*[\)\]]"
    r"|\s[-–]\s.*\b(?:remix|vip|edit|bootleg|flip|rework|mix|version|live|acoustic|remaster(?:ed)?)\b.*$)", re.I)


def _artists(t: dict) -> set[str]:
    """Erster Künstler normalisiert – einmal komplett („DJ X feat. Y“ -> „dj x“), einmal nur Hauptkünstler („A & B“ -> „a“)."""
    arts = t.get("artists") or []
    return {name_key(arts[0]), name_key(main_artist(arts[0]))} - {""} if arts else {""}


def song_keys(t: dict) -> list[str]:
    title = name_key(t.get("title") or "")
    out = [f"{a}|{title}" for a in sorted(_artists(t))]
    if t.get("isrc"):
        # ISRC nur zusammen mit der Fassung: ältere Einträge können die ISRC des Originals tragen (falscher Treffer
        # beim Nachschlagen) – ein Remix/Flip/Cover darf darüber nie zum „doppelten“ Original werden
        kind, rest = hard_version(t.get("title") or "")
        out.append("isrc:" + t["isrc"].upper() + "|" + ",".join(sorted(kind)) + "|" + rest)
    return out


def base_key(t: dict) -> str:
    """Schlüssel ohne Versionsangabe: Original und Remix bekommen denselben."""
    title, arts, _ = split_version(t.get("title") or "", t.get("artists") or [])
    title = _VERSION_PART.sub("", title).strip() or title
    return f"{name_key(arts[0]) if arts else ''}|{name_key(title)}"


class _UF:
    def __init__(self):
        self.p: dict[int, int] = {}

    def find(self, x: int) -> int:
        self.p.setdefault(x, x)
        while self.p[x] != x:
            self.p[x] = self.p[self.p[x]]
            x = self.p[x]
        return x

    def union(self, a: int, b: int) -> None:
        self.p[self.find(a)] = self.find(b)


def _rows() -> list[dict]:
    # eine Abfrage statt Playlist für Playlist (und jeden Song nur einmal entpacken); Reihenfolge wie bisher:
    # Playlists nach Name, darin neueste zuerst
    with store._conn() as c:
        rows = c.execute("SELECT e.playlist, e.key, e.ts, e.track FROM entries e JOIN playlists p ON p.name = e.playlist"
                         " ORDER BY e.playlist, e.ts DESC").fetchall()
    return [{"playlist": r[0], "key": r[1], "ts": r[2], "track": json.loads(r[3])} for r in rows]


def _occ(r: dict) -> dict:
    t = r["track"]
    return {"playlist": r["playlist"], "key": r["key"], "ts": r["ts"], "title": t.get("title"),
            "artists": t.get("artists") or [], "cover": t.get("cover"), "isrc": t.get("isrc"),
            "genre": t.get("genre"), "subgenre": t.get("subgenre"), "preview_url": t.get("preview_url"),
            "ids": t.get("ids") or {}}


SAME_LEN = 3.0        # Sekunden Spielraum für dieselbe Aufnahme (lieber eine Kopie übersehen als einen eigenen Song löschen)


def _same_name(ii: list[int], rows: list[dict]) -> list[list[int]]:
    """Einträge mit gleichem Künstler + Titel -> Gruppen, die wirklich dieselbe Aufnahme sind."""
    sec = {i: (rows[i]["track"].get("duration_ms") or 0) / 1000 for i in ii}
    per: dict[str, float] = {}
    for i in ii:
        isrc = (rows[i]["track"].get("isrc") or "").upper()
        if isrc and sec[i]:
            per.setdefault(isrc, sec[i])
    if len(per) < 2 or max(per.values()) - min(per.values()) <= SAME_LEN:
        return [ii]                                  # nichts spricht gegen denselben Song
    out: list[list[int]] = [[i] for i in ii if not sec[i]]       # Länge unbekannt: nicht raten, zu welcher Aufnahme
    start = None
    for i in sorted((i for i in ii if sec[i]), key=lambda i: sec[i]):
        if start is not None and sec[i] - start <= SAME_LEN:
            out[-1].append(i)
        else:
            out.append([i])
            start = sec[i]
    return out


def find(rows: list[dict] | None = None) -> dict:
    rows = _rows() if rows is None else rows
    uf, by_key = _UF(), defaultdict(list)
    for i, r in enumerate(rows):
        uf.find(i)
        for k in song_keys(r["track"]):
            by_key[k].append(i)
    for k, ii in by_key.items():
        for g in [ii] if k.startswith("isrc:") else _same_name(ii, rows):
            for i in g[1:]:
                uf.union(i, g[0])
    songs: dict[int, list[int]] = defaultdict(list)
    for i in range(len(rows)):
        songs[uf.find(i)].append(i)

    doppelt, mehrfach = [], []
    for idx in songs.values():
        if len(idx) < 2:
            continue
        by_pl: dict[str, list[int]] = defaultdict(list)
        for i in idx:
            by_pl[rows[i]["playlist"]].append(i)
        for pl, ii in by_pl.items():
            if len(ii) > 1:          # ältester Eintrag bleibt, die anderen sind überflüssig
                ii = sorted(ii, key=lambda i: rows[i]["ts"])
                doppelt.append({"playlist": pl, "keep": _occ(rows[ii[0]]), "remove": [_occ(rows[i]) for i in ii[1:]]})
        if len(by_pl) > 1:
            mehrfach.append({"song": _occ(rows[idx[0]]),
                             "in": [_occ(rows[sorted(ii, key=lambda i: rows[i]["ts"])[0]]) for ii in by_pl.values()]})

    # Versionen: verschiedene Songs mit gleichem Grundtitel
    by_base: dict[str, dict[int, int]] = defaultdict(dict)
    for root, idx in songs.items():
        by_base[base_key(rows[idx[0]]["track"])][root] = idx[0]
    versionen = []
    for b, roots in by_base.items():
        if len(roots) > 1 and b.split("|", 1)[1]:
            occ = [_occ(rows[i]) for i in roots.values()]
            occ.sort(key=lambda o: (len(o["title"] or ""), o["title"] or ""))     # Original (kürzester Titel) zuerst
            versionen.append({"songs": occ})
    mehrfach.sort(key=lambda g: -len(g["in"]))
    return {"doppelt": doppelt, "mehrfach": mehrfach, "versionen": versionen,
            "zahlen": {"doppelt": sum(len(g["remove"]) for g in doppelt), "mehrfach": len(mehrfach),
                       "versionen": len(versionen), "songs": len(rows)}}


@store.memo_db()
def find_json() -> str:
    """find() über alle lokalen Playlists als fertiger JSON-Text – gemerkt, bis sich die Datenbank ändert
    (Text statt Objekt: muss beim Ausliefern weder kopiert noch neu umgewandelt werden)."""
    return json.dumps(find(), ensure_ascii=False, separators=(",", ":"))


def remove(items: list[dict]) -> int:
    """items: [{playlist, key}] -> Anzahl entfernter Einträge."""
    n = 0
    names = {p.name for p in store.local_playlists()}
    for it in items:
        if it.get("playlist") in names and it.get("key"):
            store.remove_from_playlist(it["playlist"], it["key"])
            n += 1
    return n
