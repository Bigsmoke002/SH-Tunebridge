"""Songs plattformübergreifend wiederfinden.

1. ISRC gleich  -> sicherer Treffer (Spotify, Tidal, Apple, Deezer liefern ISRC)
2. sonst Fuzzy-Vergleich von Titel + Künstler + Dauer
   (YouTube/SoundCloud haben keine ISRC und "kreative" Titel wie
   "Artist - Song [Official Video] (OUT NOW)").
Wichtig: Remix/VIP/Edit-Angaben bleiben erhalten – ein "VIP" ist ein anderer Song!
"""

from __future__ import annotations

import functools
import re
import unicodedata
from dataclasses import dataclass

from rapidfuzz import fuzz

from .models import Track

# Rauschen, das bei YouTube/SoundCloud gern im Titel steht
_NOISE = re.compile(
    r"[\(\[](official\s*(music\s*)?(video|audio|visuali[sz]er)|lyric(s)?\s*video|"
    r"out\s*now|free\s*(download|dl)|hd|hq|4k|premiere|clip officiel)[\)\]]",
    re.I,
)
# \b: „ft“ nur als eigenes Wort – sonst würde aus „Drift Phonk“ „Dri“ und aus „Lift Me Up“ „Li“
_FEAT = re.compile(r"[\(\[]?\s*\b(feat\.?|ft\.?|featuring)\s+[^\)\]\-]+[\)\]]?", re.I)
_VERSION = re.compile(r"\b(remix|vip|edit|bootleg|flip|rework|dub|refix|remaster(ed)?|live|acoustic|extended|radio)\b", re.I)


_PUNCT = re.compile(r"[^\w\s\u0080-\U0010ffff]")     # nur ASCII-Satzzeichen – alles andere hat fold() schon geprüft
_SPACE = re.compile(r"\s+")


@functools.lru_cache(maxsize=8192)
def _foreign(c: str) -> bool:
    """Gehört das (Nicht-ASCII-)Zeichen zu einer anderen Schrift als der lateinischen? (Буква, 漢字, かな, 한글, ไทย …)
    Akzente, Emojis, Satzzeichen und lateinische Sonderbuchstaben (ß, ø, æ) zählen nicht."""
    cat, name = unicodedata.category(c), unicodedata.name(c, "")
    if cat[0] in "LN":
        return not name.startswith(("LATIN ", "MODIFIER LETTER "))
    # Vokal-/Tonzeichen (Hindi, Thai, Arabisch …) und die japanischen Dakuten (か -> が) gehören zum Wort
    return cat in ("Mn", "Mc") and (c in "\u3099\u309a" or not name.startswith(("COMBINING ", "VARIATION SELECTOR")))


def fold(text: str) -> str:
    """Schreibweise vereinheitlichen: Akzente weg (é -> e), Vollbreite/Zierschrift -> normale Buchstaben.
    Andere Schriften bleiben erhalten. Rein lateinische Texte ergeben immer reines ASCII – dieses Ergebnis steckt in
    gespeicherten Song-Kennungen und in der Gemeinschafts-Datenbank, also nur zusammen mit einer Umstellung ändern."""
    text = unicodedata.normalize("NFKD", text)
    if not any(c > "\x7f" and _foreign(c) for c in text):
        return text.encode("ascii", "ignore").decode()
    out = []
    for c in text:
        if c <= "\x7f" or _foreign(c):
            out.append(c)
        elif unicodedata.category(c)[0] in "PSZ":     # 「」・、 trennen Wörter
            out.append(" ")
    return unicodedata.normalize("NFC", "".join(out))


def _clean(text: str) -> str:
    text = _NOISE.sub(" ", text)
    text = _FEAT.sub(" ", text)
    text = text.replace("&", " and ")
    text = _PUNCT.sub(" ", text.casefold())
    return _SPACE.sub(" ", text).strip()


@functools.lru_cache(maxsize=65536)
def normalize(text: str) -> str:
    # Wird sehr oft mit denselben Titeln/Künstlern aufgerufen (Statistik, Doppelte, Gemeinschaft) → Ergebnis merken
    return _clean(fold(text))


@functools.lru_cache(maxsize=16384)
def normalize_ascii(text: str) -> str:
    """Wie normalize, aber nur lateinische Buchstaben – für Genre-Begriffe (Katalog und Tags sind englisch;
    „ロック“ oder „русский“ soll nicht als neues Genre gelernt werden)."""
    return _clean(unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode())


@functools.lru_cache(maxsize=65536)
def name_key(text: str) -> str:
    """Künstler/Titel als Teil einer Song-Kennung: wie normalize, aber nie leer, solange etwas dasteht
    („!!!“, „???“, „🔥“) – sonst bekämen lauter verschiedene Songs dieselbe Kennung."""
    return normalize(text) or _SPACE.sub(" ", unicodedata.normalize("NFKC", text).casefold()).strip()


def version_tags(title: str) -> set[str]:
    return {m.group(0).lower() for m in _VERSION.finditer(title)}


# „Harte“ Versionen = eigener Song (Remix, VIP, Bootleg, Flip, Cover, Live …). Nur in Klammern oder nach „ - “,
# damit Titel wie „Live Forever“ oder „Dub Me Crazy“ nicht zählen. Radio/Extended/Original Edit/Mix = derselbe Song.
_VPARTS = re.compile(r"[\(\[]([^\)\]]*)[\)\]]|\s[-–]\s(.+)$")
_HARD = re.compile(r"\b(remix|rmx|vip|bootleg|flip|rework|refix|dub|live|acoustic|cover|mashup|remake|edit|mix|version)\b", re.I)
_SAME = re.compile(r"\b(radio|single|clean|explicit|original|extended|album|club|short|main|instrumental)\s+(edit|mix|version)\b"
                   r"|\b(remaster(ed)?|mono|stereo)\b", re.I)


def hard_version(title: str) -> tuple[frozenset[str], str]:
    """-> (Art der Version, Rest des Versions-Teils = z. B. der Remixer). Original -> (leer, "")."""
    kinds, rest = set(), []
    for m in _VPARTS.finditer(title or ""):
        part = _SAME.sub(" ", m.group(1) or m.group(2) or "")
        found = {("remix" if k.lower() == "rmx" else k.lower()) for k in _HARD.findall(part)}
        found -= {"mix", "version"} if found - {"mix", "version"} else set()
        if found and not ({"mix", "version"} >= found and not re.search(r"\w+\s+(mix|version)", part, re.I)):
            kinds |= found
            rest.append(normalize(_HARD.sub(" ", _FEAT.sub(" ", part))))
    return frozenset(kinds), " ".join(x for x in rest if x)


@dataclass
class Match:
    candidate: Track
    score: float  # 0..100
    reason: str


def _both(t: Track) -> str:
    """„Künstler Titel“ zum Vergleichen. Titel nur aus Zeichen („???“) ausdrücklich dazu – sonst bliebe nur der
    Künstler übrig, und der passt zu jedem seiner Songs."""
    return normalize(f"{t.artist} {t.title}") if normalize(t.title) else f"{name_key(t.artist)} {name_key(t.title)}"


def score(src: Track, cand: Track) -> Match:
    if src.isrc and cand.isrc and src.isrc.upper() == cand.isrc.upper():
        return Match(cand, 100.0, "isrc")

    t = fuzz.token_set_ratio(name_key(src.title), name_key(cand.title))
    a = fuzz.token_set_ratio(name_key(src.artist), name_key(cand.artist))
    # YouTube: Künstler steht oft nur im Titel ("Artist - Song")
    combined = fuzz.token_set_ratio(_both(src), _both(cand))
    s = max(0.55 * t + 0.45 * a, combined * 0.95)

    # Remix vs. Original nicht verwechseln: harte Versionen (Remix, Flip, Bootleg, Cover, Live …) sind eigene Songs
    (hs, rs), (hc, rc) = hard_version(src.title), hard_version(cand.title)
    if hs != hc:
        s -= 40
    elif hs and rs != rc and fuzz.token_set_ratio(rs, rc) < 75:   # anderer Remixer: „(A Remix)“ ≠ „(B Remix)“
        s -= 35
    elif version_tags(src.title) != version_tags(cand.title):
        s -= 15

    if src.duration_ms and cand.duration_ms:
        diff = abs(src.duration_ms - cand.duration_ms) / 1000
        if diff <= 3:
            s += 5
        elif diff > 20:
            s -= min(25, diff / 4)

    return Match(cand, max(0.0, min(99.0, s)), "fuzzy")


def best_match(src: Track, candidates: list[Track], threshold: float = 80) -> Match | None:
    """Bester Kandidat oder None, wenn nichts sicher genug ist (-> manuell prüfen)."""
    if not candidates:
        return None
    best = max((score(src, c) for c in candidates), key=lambda m: m.score)
    return best if best.score >= threshold else None
