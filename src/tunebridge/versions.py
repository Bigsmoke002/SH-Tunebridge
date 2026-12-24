"""Slowed-/Sped-up-/Nightcore-Versionen erkennen.

Solche Uploads („Song (Slowed + Reverb)“, Künstler „xyz, slowed“) haben selbst kaum Tags oder
ähnliche Songs. Für Genre, Hörprobe und Empfehlungen nehmen wir deshalb das Original
und zeigen die Version nur als Hinweis an.
"""

from __future__ import annotations

import re

_PARTS = (
    r"super\s*slowed|ultra\s*slowed|slowed(?:\s*(?:\+|&|and|n|x|/)?\s*reverb(?:ed)?)?(?:\s*(?:\+|&|and)\s*bass\s*boosted)?"
    r"|reverb(?:ed)?(?:\s*(?:\+|&|and)\s*slowed)?|sped\s*up|speed\s*up|nightcore|daycore|8d(?:\s*audio)?"
    r"|bass\s*boosted|tiktok\s*version|pitched(?:\s*(?:up|down))?"
)
# „(Slowed + Reverb)“, „[sped up]“, „- slowed“, „| nightcore“
_IN_TITLE = re.compile(rf"\s*(?:[\(\[]\s*(?:{_PARTS})(?:\s*(?:version|ver\.?|edit|remix|mix))?\s*[\)\]]"
                       rf"|\s[-–|~]\s*(?:{_PARTS})(?:\s*(?:version|ver\.?))?\s*$)", re.I)
_BARE = re.compile(rf"^(?:{_PARTS})$", re.I)
_LABEL = [
    (re.compile(r"super\s*slowed|ultra\s*slowed", re.I), "Super Slowed"),
    (re.compile(r"slowed|reverb|daycore", re.I), "Slowed + Reverb"),
    (re.compile(r"sped\s*up|speed\s*up|pitched\s*up", re.I), "Sped Up"),
    (re.compile(r"nightcore", re.I), "Nightcore"),
    (re.compile(r"8d", re.I), "8D Audio"),
    (re.compile(r"bass\s*boosted", re.I), "Bass Boosted"),
]


def _label(text: str) -> str | None:
    return next((name for rx, name in _LABEL if rx.search(text)), None)


def split_version(title: str, artists: list[str]) -> tuple[str, list[str], str | None]:
    """-> (Originaltitel, Original-Künstler, Versionsname oder None)."""
    found = None
    clean = title or ""
    for m in list(_IN_TITLE.finditer(clean)):
        found = found or _label(m.group(0))
    clean = _IN_TITLE.sub("", clean).strip() or title
    arts = []
    for a in artists or []:
        # „Künstler, slowed“ / „slowed“ als eigener Künstler / „Künstler (slowed)“
        parts = [p.strip() for p in re.split(r",|\s+x\s+|\s+&\s+", a)]
        keep = [p for p in parts if p and not _BARE.match(p)]
        if len(keep) < len(parts):
            found = found or _label(a)
        a2 = _IN_TITLE.sub("", ", ".join(keep)).strip() if keep else ""
        if a2 != ", ".join(keep):
            found = found or _label(", ".join(keep))
        if a2:
            arts.append(a2)
    return clean, arts or list(artists or []), found


def speed_label(factor: float) -> str:
    """Abspielfaktor der Aufnahme relativ zum Original (0.85 = 85 % Tempo)."""
    return f"{'Slowed' if factor < 1 else 'Sped Up'} (~{round(factor * 100)} % Tempo)"


_SPLIT = re.compile(r"\s*(?:/|,|&|\s+x\s+|\s+feat\.?\s+|\s+ft\.?\s+|\s+vs\.?\s+)\s*", re.I)


def main_artist(artist: str) -> str:
    """„trapeia/entris“ -> „trapeia“, „A & B“ -> „A“ (für Nachschlagen bei Last.fm & Co.)."""
    first = _SPLIT.split(artist or "")[0].strip()
    return first or artist


def all_artists(artists: list[str], limit: int = 4) -> list[str]:
    """Einzelne Namen einer Angabe („Hardwell & Sound Rush“ -> [„Hardwell“, „Sound Rush“]) – zerlegt auch Duos!
    Nur zum Suchen und Vergleichen; Angaben ZUM Künstler holt look_up_acts."""
    out: dict[str, str] = {}
    for part in (p.strip() for a in artists or [] for p in _SPLIT.split(a or "")):
        if part:
            out.setdefault(part.lower(), part)
    return list(out.values())[:limit] or [a for a in (artists or []) if a]


def credited(artists: list[str], dz: dict | None = None) -> list[str]:
    """Künstler so, wie sie genannt sind: die von Deezer geprüften Namen, sonst die Angabe selbst (ohne „slowed“ & Co.)."""
    names = [str(c["name"]).strip() for c in (dz or {}).get("contributors") or [] if isinstance(c, dict) and c.get("name")]
    for a in [] if names else artists or []:
        _, kept, version = split_version("", [a])
        names += [a] if a and not version else [k for k in kept if k != a]
    return list(dict.fromkeys(n for n in names if n))


_LIST = re.compile(r"\s*(?:/|,|\s+feat\.?\s+|\s+ft\.?\s+|\s+vs\.?\s+)\s*", re.I)     # zählt Künstler auf
_PAIR = re.compile(r"\s*&\s*|\s+x\s+", re.I)                                        # kann zu EINEM Namen gehören


def look_up_acts(names: list[str], look, limit: int = 3) -> list:
    """Angaben zu Künstlern nachschlagen. „Camo & Krooked“ ist EIN Künstler, „Hardwell & Sound Rush“ sind zwei: deshalb
    erst den ganzen Namen fragen und ihn nur zerlegen, wenn es ihn nicht gibt – sonst zählen fremde Namensvettern.
    look(name) -> Ergebnis oder None (unbekannt)."""
    out, todo, asked = [], list(names), 0
    while todo and len(out) < limit and asked < 2 * limit:
        name, asked = todo.pop(0), asked + 1
        if (hit := look(name)) is not None:
            out.append(hit)
            continue
        for cut in (_LIST, _PAIR):
            if len(parts := [p for p in cut.split(name) if p]) > 1:
                todo[:0] = parts
                break
    return out
