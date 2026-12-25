"""Welches Genre nennt ein Songtitel selbst? „(DnB Mix)“, „(NEØ SCHRANZ EDIT)“, „[Hardtekk]“, „… Techno Remix“

So eine Angabe schlägt alle Tags, denn bei einem Remix gehören die oft zum Original. Dafür muss das Wort aber wirklich ein Genre
meinen: In „(Daft Punk Remix)“ und „(Paradise Garage Edit)“ steckt es in einem Namen, „(Acoustic)“ und „(Piano Version)“ nennen nur
die Fassung. Solche Angaben bleiben ein starkes Tag (enrich.title_tags), überstimmen aber nicht alles andere.
Welche Namen wann zählen, steht in taxonomy.TITLE_…; geprüft an 18 000 fremden Remix-Titeln."""

from __future__ import annotations

import re

from ..matching import normalize_ascii as normalize
from .classify import _IGNORED, _INDEX, _NO_SUFFIX, _learned
from .taxonomy import TAXONOMY, TITLE_AFTER_NAME, TITLE_EVERYDAY, TITLE_REMIX_ONLY, TITLE_VAGUE

_TREE = {normalize(a) for subs in TAXONOMY.values() for aliases in subs.values() for a in aliases}
_VAGUE = {normalize(n) for n in TITLE_VAGUE}
_EVERYDAY = _NO_SUFFIX | TITLE_EVERYDAY
# Namen aus dem großen Katalog sind oft auch Künstler oder etwas ganz anderes („Air“, „Hot Rod“, „Cut-Up“). Sie zählen nur, wenn
# sie wie ein Genre enden: „hoodtrap“, „glitch hop“, „electro house“
_KIND = re.compile(r"(house|techno|trance|trap|phonk|tekk|wave|step|core|hop|tech|bounce)$|^(amapiano|big room|hands up)$")

_EXTRA = re.compile(r"[(\[（【]([^)\]）】]+)[)\]）】]|\s[-–—|]\s([^(\[（【]+)")      # Zusatz: in Klammern oder hinter einem Strich
_SPLIT = re.compile(r"\s*(?:[&/,+|;]| x | and | und | [-–—] )\s*", re.I)
# „Drum & Bass“ und „R&B“ sind ein Name, auch wenn sonst am „&“ getrennt wird
_JOINED = ((re.compile(r"\b(?:drum\s*(?:&|\+|and|und|['’]?n['’]?)\s*bass|d\s*(?:&|\+|['’]?n['’]?)\s*b)\b", re.I), "dnb"),
           (re.compile(r"\br\s*(?:&|\+|['’]?n['’]?)\s*b\b", re.I), "rnb"))

_REMIX = {"remix", "remixed", "rmx", "edit", "bootleg", "flip", "rework", "vip", "mashup", "refix", "remake"}
_MADE = _REMIX | {"mix", "version", "ver", "cover", "beat", "beats"}
_IS_REMIX = re.compile(rf"\b(?<!radio )({'|'.join(sorted(_REMIX))})\b")       # ein „Radio Edit“ ist nur eine Kürzung
# Steht um den Genre-Namen herum, ohne etwas über ihn zu sagen: „(Extended House Mix)“, „(Hardtekk Slowed)“, „(Techno Rave Edit)“
_AROUND = _MADE | {"extended", "radio", "original", "official", "club", "vocal", "instrumental", "full", "short", "long", "free", "dl",
                   "download", "release", "music", "re", "dj", "rave", "party", "festival", "special", "dance", "edm", "type",
                   "slowed", "sped", "speed", "up", "super", "ultra", "reverb", "nightcore"}
_YEAR = re.compile(r"(19|20)\d\d")
# Davor ist ein Alltagswort Teil eines Namens: „(Welcome to the Jungle Remix)“, „(My House Edit)“, „(Beach House Remix)“
_NAME_BEFORE = {"a", "beach", "concrete", "full", "in", "my", "of", "our", "swisha", "the", "this", "thirst", "to", "trap", "white",
                "your"}


def _genre(name: str) -> bool:
    """Meint dieser Name in einem Titel ein Genre?"""
    own = _learned().get(name)
    if own and own[3] >= 1.0:                     # vom Nutzer selbst zugeordnet
        return own[0] in TAXONOMY
    hit = _INDEX.get(name)
    if not hit or hit[0] not in TAXONOMY or hit[0] == "Classical / Cinematic" or name in _VAGUE or name in _IGNORED:
        return False
    last = name.split()[-1]
    return last not in _REMIX and (name in _TREE or last in _TREE or bool(_KIND.search(name)))


def _loose(word: str) -> bool:
    return word in _AROUND or bool(_YEAR.fullmatch(word))


def _whole(words: list[str]) -> str | None:
    """Der Genre-Name, wenn drum herum nur Beiwerk steht: „extended house mix“ -> „house“."""
    for a in range(len(words)):
        for b in range(len(words), a, -1):
            if _genre(name := " ".join(words[a:b])):
                return name
            if not _loose(words[b - 1]):
                break
        if not _loose(words[a]):
            break
    return None


def _before_remix(words: list[str], made: set[str]) -> str | None:
    """Der Genre-Name direkt vor „Remix“, „Edit“ …, auch hinter einem Namen: „kroww dubstep remix“ -> „dubstep“."""
    for i, word in enumerate(words):
        end = i if word in made else 0
        while end:
            for n in range(min(4, end), 0, -1):
                name = " ".join(words[end - n:end])
                if _genre(name) and (n == end or name not in _EVERYDAY
                                     or (name in TITLE_AFTER_NAME and words[end - n - 1] not in _NAME_BEFORE)):
                    return name
            end = end - 1 if _loose(words[end - 1]) else 0
    return None


def title_genres(title: str | None) -> tuple[str, ...]:
    """Die Genre-Namen, die der Titel ausdrücklich nennt, so wie sie im Verzeichnis stehen („dnb“, „schranz“)."""
    text = title or ""
    for rx, name in _JOINED:
        text = rx.sub(name, text)
    remix = bool(_IS_REMIX.search(normalize(text)))
    found: list[str] = []
    for m in _EXTRA.finditer(text):
        chunks = [w for c in _SPLIT.split(m.group(1) or m.group(2)) if (w := normalize(c).split())]
        whole = [_whole(words) for words in chunks]
        if any(w in _MADE for words in chunks for w in words):
            names = [n or _before_remix(words, _MADE) for n, words in zip(whole, chunks)]
            found += [n for n in names if n and (remix or n not in TITLE_REMIX_ONLY)]
        else:                                     # „[Hardtekk]“, „(Phonk/Wave)“ – sonst darf hier nichts stehen
            names = [n for n in whole if n]
            if all(n or all(map(_loose, words)) for n, words in zip(whole, chunks)) \
                    and (remix or any(n not in _EVERYDAY for n in names)):
                found += names
    for chunk in _SPLIT.split(_EXTRA.sub(" | ", text)):           # der Titel selbst: nur eindeutige Namen („… Hardtekk Remix“)
        name = _before_remix(normalize(chunk).split(), _REMIX | {"mix"})
        if name and name not in _EVERYDAY:
            found.append(name)
    return tuple(dict.fromkeys(found))
