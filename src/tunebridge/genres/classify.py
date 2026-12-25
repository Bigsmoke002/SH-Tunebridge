"""Tags (mit Gewicht) -> Hauptgenre + Subgenre.

Quellen für Tags (siehe genres/sources/): Last.fm (sehr gut für Subgenres
wie "liquid funk", "neurofunk"), dazu grobe Genres der Erkennungsdienste.

Ablauf
  0. nennt der Songtitel das Genre selbst („(DnB Mix)“), zählen nur Tags, die dazu passen (genres/titles.py) – ebenso, wenn
     der Künstler es beim Hochladen angegeben hat (genres/sources/soundcloud.py)
  1. exakte Tag-Treffer im Genre-Baum (volles Gewicht)
  2. Tags, die auf ein bekanntes Genre *enden* („emo breakcore“, „russian phonk“) – 60 % Gewicht
  3. Nischen-Genres bekommen einen Bonus (siehe taxonomy.PRIORITY)
  4. Beiwörter wie „jungle“ neben „drum and bass“ bestimmen das Untergenre nur bei deutlichem Gewicht
     (siehe taxonomy.COMPANION_TAGS)
  5. „hardcore“ zählt nur mit Rückhalt als Hardstyle / Hardcore – meist ist Hardcore-Punk gemeint (siehe _punk_hardcore)
  6. kommt trotz „Dance“ oder „Hip-Hop“ vom Dienst Rock heraus, zählen die Tags einer gleichnamigen Band nicht (without_namesake)
  7. passt gar nichts, aber Tags wie „electronic“/„dance“ sind da -> „Electronic“ (geringe Sicherheit)
"""

from __future__ import annotations

import json
from collections.abc import Iterable
from dataclasses import dataclass, field
from pathlib import Path

from ..matching import normalize_ascii as normalize     # Genre-Begriffe sind lateinisch
from .taxonomy import (BAND_NEIGHBOURS, BAND_ONLY_INDIE, COMPANION_TAGS, FALLBACK, FAMILIES, HARDCORE_NAMES, HIPHOP_SIGNALS,
                       IGNORED_TAGS, PRIORITY, ROCK_HYBRIDS, SERVICE_TAGS, SMALL_STYLES, TAXONOMY, TITLE_ELSEWHERE, WEAK_TAGS)

# Synonym -> (Hauptgenre|None, Subgenre|None, Nische|None)
# 1. großer Katalog (Wikidata/MusicBrainz, ~6 400 Genres, scripts/build-genres.py) und kleine Stile, die dort fehlen
# 2. darüber die handgepflegte Taxonomie – sie hat immer Vorrang
_INDEX: dict[str, tuple[str | None, str | None, str | None]] = {}
_CATALOG = Path(__file__).with_name("catalog.json")
CATALOG_STATS: dict = {}
if _CATALOG.exists():
    _cat = json.loads(_CATALOG.read_text(encoding="utf-8"))
    CATALOG_STATS = _cat.get("stats", {})
    for _name, (_m, _s, _n) in _cat["genres"].items():
        _INDEX[_name] = (_m, _s, _n)
    del _cat
for _name, (_m, _s) in SMALL_STYLES.items():
    _INDEX[normalize(_name)] = (_m, _s, _name)
for _main, _subs in TAXONOMY.items():
    for _sub, _aliases in _subs.items():
        for _alias in _aliases:
            _key = normalize(_alias)
            _niche = _INDEX.get(_key, (None, None, None))[2]
            _INDEX[_key] = (_main, None if _sub == "_" else _sub, _niche if _INDEX.get(_key, ("",))[0] == _main else None)
_NICHES = {n for _, _, n in _INDEX.values() if n}
# Zählen nur als Tag des Songs. Im Verzeichnis oben stehen sie nicht, denn als Hinweis auf die Familie (service_main) würden
# sie beim Nachschlagen andere Tags verdrängen.
_SERVICE_TAGS = {normalize(k): ((m, s, None), w) for k, (m, s, w) in SERVICE_TAGS.items()}
_IGNORED = {normalize(t) for t in (*IGNORED_TAGS, *FALLBACK)}
_WEAK = {normalize(k): v for k, v in WEAK_TAGS.items()}
_COMPANION = {normalize(t) for t in COMPANION_TAGS}
_HIPHOP = {normalize(t) for t in HIPHOP_SIGNALS}
_HARDCORE = {normalize(t) for t in HARDCORE_NAMES}
_HYBRIDS = {normalize(t) for t in ROCK_HYBRIDS}
_HARD, _BAND = "Hardstyle / Hardcore", FAMILIES["Rock / Metal"]
# Ab diesem Gewicht nennt der Titel („(Hardcore Remix)“) oder nennen die Hörer das Genre dieses einen Songs. Künstler-Tags
# zählen halb, also höchstens 50 – und können von jemandem stammen, der nur genauso heißt.
SONG_LEVEL = 80
# Hauptgenres aus dem großen Katalog, die nicht in unserer Liste stehen („Electronic“ als Sammelbegriff),
# zählen nur schwach – ein konkretes Tag wie „wave“ soll gegen „witch house -> Electronic“ gewinnen
GENERIC_FACTOR = 0.3
_FALLBACK = {normalize(k): v for k, v in FALLBACK.items()}
# zu kurz/mehrdeutig, um als Wortende zu zählen („new wave“ ist kein Wave, „dub“ kein Dubstep)
_NO_SUFFIX = {"wave", "dub", "140", "goa", "drift", "drill", "minimal", "garage", "breaks", "neuro", "rollers",
              "liquid", "score", "ost", "epic", "piano", "drone", "chill", "dreamy", "soul", "funk", "anime",
              "memphis", "disco", "folk", "rap", "pop", "rock", "metal", "punk", "jungle", "house", "trap"}


# selbst gelernte Genres (genres/learn.py) – werden beim ersten classify() aus der DB geladen
# Tag -> (Hauptgenre, Subgenre, Nische, Gewicht)
_LEARNED: dict[str, tuple[str | None, str | None, str | None, float]] | None = None


def set_learned(d: dict) -> None:
    global _LEARNED
    _LEARNED = dict(d)


def _learned() -> dict:
    global _LEARNED
    if _LEARNED is None:
        try:
            from .learn import learned_index
            _LEARNED = learned_index()
        except Exception:
            _LEARNED = {}
    return _LEARNED


def known_niche(name: str | None) -> bool:
    """Kann diese Nische heute noch herauskommen – aus dem Katalog oder etwas Gelerntem? (Keine Nische ist auch in Ordnung.)"""
    return not name or name in _NICHES or any(v[2] == name for v in _learned().values())


def known_tag(tag: str) -> bool:
    """Kennt die App diesen Namen auch ohne Dazulernen – als Genre oder als „sagt nichts aus“?"""
    key = normalize(tag)
    return key in _IGNORED or key in _SERVICE_TAGS or _listed(key)[0] is not None


def _lookup(key: str) -> tuple[tuple[str | None, str | None, str | None] | None, float]:
    lr = _learned()
    return (lr[key][:3], lr[key][3]) if key in lr else _listed(key)


def _listed(key: str) -> tuple[tuple[str | None, str | None, str | None] | None, float]:
    if key in _INDEX:
        return _INDEX[key], 1.0
    words = key.split()
    for i in range(1, len(words)):  # längstes passendes Wortende
        tail = " ".join(words[i:])
        if tail in _INDEX and tail not in _NO_SUFFIX:
            return _INDEX[tail], 0.6
    return None, 0.0


@dataclass
class Classification:
    genre: str | None
    subgenre: str | None
    confidence: float  # 0..1
    scores: dict[str, float] = field(default_factory=dict)
    niche: str | None = None                     # spezifischstes erkanntes Genre („Dariacore“)
    matched: dict[str, str] = field(default_factory=dict)   # Tag -> Treffer (für das Debug-Protokoll)
    unmatched: list[str] = field(default_factory=list)      # Tags ohne Treffer (Kandidaten zum Dazulernen)
    companion: str | None = None                 # Untergenre, das nur als Beiwort vorkam und deshalb nicht zählt („Jungle“)
    titled: bool = False                         # der Songtitel nennt das Genre selbst


# Genre-Namen der Erkennungsdienste (Shazam = Apple-Genres), die nicht direkt in unserer Liste stehen
_SERVICE = {normalize(k): v for k, v in {
    "Hip-Hop/Rap": "Hip-Hop", "Rap": "Hip-Hop", "R&B/Soul": "R&B / Soul", "Alternative": "Indie / Alternative",
    "Indie Pop": "Indie / Alternative", "Hard Rock": "Rock / Metal", "Metal": "Rock / Metal", "Punk": "Rock / Metal",
    "Singer/Songwriter": "Country / Folk", "Soundtrack": "Classical / Cinematic", "Urbano latino": "Latin",
    "Música Mexicana": "Latin", "Afrobeats": "Pop", "K-Pop": "Pop", "J-Pop": "Pop",
}.items()}
FAMILY_MARGIN = 0.5   # Kandidat aus der passenden Familie gewinnt, wenn er mind. halb so stark ist


def _punk_hardcore(tags: dict[str, float], hint: str | None) -> set[str]:
    """Die Tags mit dem Wort „hardcore“, sofern sonst nichts für Hardcore-Techno spricht: weder das Dienst-Genre noch der
    Song selbst noch ein eindeutiges Tag („gabber“, „hardstyle“). Dann ist fast immer Hardcore-Punk gemeint – oft der einer
    Band, die nur so heißt wie der Künstler. Namen wie „modern hardcore“, die die App nicht kennt, gelten wie „hardcore“."""
    vague = set()
    for tag, weight in tags.items():
        key = normalize(tag)
        hit, _ = _lookup(key)
        if not hit or hit[0] != _HARD:
            continue
        unclear = key in _HARDCORE or (key.endswith(" hardcore") and key not in _INDEX and hit == _INDEX["hardcore"])
        if not unclear or weight >= SONG_LEVEL or key in _learned():
            return set()
        vague.add(tag)
    return set() if service_main(hint) == _HARD else vague


def _band_kind(key: str) -> str | None:
    """Wie sicher meint dieses Tag eine Band? „hard“ (Thrash Metal), „mixed“ (Mischform), „plain“ (nur „rock“, „indie“) oder None."""
    main, sub, niche = _lookup(key)[0] or (None, None, None)
    if main == "Indie / Alternative":
        return "hard" if sub in BAND_ONLY_INDIE else "plain"
    if main != "Rock / Metal":
        return None
    if key in ("rock", "rock music"):
        return "plain"
    return "mixed" if _HYBRIDS & {key, normalize(sub or ""), normalize(niche or "")} else "hard"


def contradicted(genre: str | None, hint: str | None) -> bool:
    """Band-Genre, obwohl der Dienst den Song ganz woanders führt? OSWALD steht bei Apple unter „Dance“; „Indie“ kam von einer
    Folk-Band gleichen Namens. Es kann aber auch stimmen (Celldweller, Vallis Alps)."""
    family = _family(hint)
    return genre in _BAND and bool(family) and not family & _BAND


def _is_namesake(tags: dict[str, float], hint: str | None) -> bool:
    """Gehören die Rock- und Indie-Tags einer Band, die nur so heißt wie der Künstler?

    Last.fm führt alle Künstler eines Namens auf einer Seite – „Rebelion“ ist ein Hardstyle-Duo und eine Metal-Band. Der Dienst
    nennt dagegen das Genre genau dieser Veröffentlichung. Sagt er „Dance“ und stehen beim Künstler vor allem Thrash Metal, Punk
    oder J-Rock, stammt die Liste von der Band. „rock“ und „indie“ allein oder Mischformen wie „electronic rock“ reichen dafür
    nicht: Das kann derselbe Künstler sein (Celldweller, Vallis Alps)."""
    family = _family(hint)
    if not family or family & _BAND:
        return False
    if _punk_hardcore(tags, hint):
        return True
    top = {"hard": 0.0, "mixed": 0.0, "plain": 0.0}
    for tag, weight in tags.items():
        if kind := _band_kind(normalize(tag)):
            top[kind] = max(top[kind], weight)
    return max(top.values()) < SONG_LEVEL and top["hard"] > top["mixed"] and top["hard"] >= FAMILY_MARGIN * top["plain"]


def without_namesake(tags: dict[str, float], hint: str | None) -> dict[str, float]:
    """Die Tags ohne die einer gleichnamigen Band. Hätte die Band den Ausschlag gegeben, zählt vom Rest nur, was zum Dienst passt:
    Auch „downtempo“ stand dann bei ihr, nicht beim Künstler. Tags zum Song selbst bleiben immer."""
    if not _is_namesake(tags, hint):
        return tags
    fits = None
    if _classify(tags, hint).genre in _BAND:
        fits = (_family(hint) - BAND_NEIGHBOURS) | {service_main(hint)}

    def keep(tag: str) -> bool:
        hit, _ = _lookup(normalize(tag))
        return not hit or (hit[0] in fits if fits else hit[0] not in _BAND)
    return {t: w for t, w in tags.items() if w >= SONG_LEVEL or keep(t)}


def _as_named(tags: dict[str, float], hint: str | None, names) -> dict[str, float] | None:
    """Die Tags, die zu dem Genre passen, das der Titel oder der Künstler selbst nennt – None, wenn keins genannt ist. Sie
    ergänzen noch das Untergenre und entscheiden bei „(Phonk/Wave)“, welches von beiden. Alle anderen gehören meist zum Original
    des Remix oder zu jemandem gleichen Namens."""
    if not names:
        return None
    hits = {t: hit for t in tags if (hit := _lookup(normalize(t))[0])}
    around = {service_main(hint), *(hit[0] for hit in hits.values())}
    said = {n: _lookup(n)[0] for n in names if n not in TITLE_ELSEWHERE or TITLE_ELSEWHERE[n] not in around}
    if not said:
        return None

    def fits(hit: tuple) -> bool:
        return any(hit[0] == main and (not sub or hit[1] in (None, sub)) for main, sub, _ in said.values())
    return {t: tags[t] for t, hit in hits.items() if fits(hit)} | {n: max(tags.get(n, 0), SONG_LEVEL) for n in said}


def classify(tags: dict[str, float], hint: str | None = None, title: str | None = None, given: Iterable[str] = ()) -> Classification:
    """tags: {"liquid funk": 100, "drum and bass": 80, ...} (Last.fm-Gewichte 0..100).
    hint: grobes Genre des Erkennungsdienstes für genau diesen Song („Electronic“, „Hip-Hop/Rap“).
    title: Songtitel. Nennt er das Genre selbst („(DnB Mix)“, „[Hardtekk]“), gewinnt es immer.
    given: Genre-Namen, die der Künstler dem Song beim Hochladen gegeben hat. Sie gelten genauso, nach dem Titel."""
    from .titles import title_genres

    for titled, names in ((True, title_genres(title) if title else ()), (False, given)):
        if fitting := _as_named(tags, hint, names):
            c = _classify(fitting, hint)
            c.titled, c.unmatched = titled, _classify(tags, hint).unmatched
            return c
    own = without_namesake(tags, hint)
    c = _classify(own, hint)
    if not c.genre and own is not tags:
        return Classification(service_main(hint), None, 0.2, matched=c.matched, unmatched=c.unmatched)
    return c


def _classify(tags: dict[str, float], hint: str | None) -> Classification:
    main_scores: dict[str, float] = {}
    sub_scores: dict[tuple[str, str], float] = {}
    companion: dict[tuple[str, str], float] = {}     # Anteil von Beiwörtern („jungle“) am Untergenre
    plain: dict[str, float] = {}                     # stärkstes Tag, das nur das Hauptgenre nennt („drum and bass“)
    niche_scores: dict[tuple[str | None, str], float] = {}
    fallback: dict[str, float] = {}
    matched: dict[str, str] = {}
    unmatched: list[str] = []
    family = _family(hint)
    firm: set[str] = set()                           # Hauptgenres, für die mehr spricht als ein schwacher Dienst-Name

    # Phonk wird oft zusätzlich mit „hip hop“/„trap“ getaggt – dann bleibt „trap“ beim Phonk-Umfeld
    # „trap“ zählt nur als Rap, wenn die Rap-Tags nennenswert sind (TroyBoi: trap 50, hip-hop 1 = EDM-Trap)
    trap_w = sum(w for t, w in tags.items() if normalize(t) == "trap")
    rap_w = sum(w for t, w in tags.items() if normalize(t) in _HIPHOP)
    hiphop = rap_w >= 0.2 * trap_w and rap_w > 0 and not any("phonk" in normalize(t) for t in tags)
    punk = _punk_hardcore(tags, hint)
    for tag, weight in tags.items():
        key = normalize(tag)
        if key in _FALLBACK:
            fallback[_FALLBACK[key]] = fallback.get(_FALLBACK[key], 0) + weight * _WEAK.get(key, 1.0)
        own = key in _learned()      # geht den Listen vor – vor allem, was der Nutzer selbst zugeordnet hat
        if key in _IGNORED and not own:
            continue
        hit, factor = _lookup(key)
        faint = False
        if not hit and key in _SERVICE_TAGS:
            hit, factor = _SERVICE_TAGS[key]
            faint = factor < 1.0
            if faint and family and hit[0] not in family:
                continue             # Deezer: „Filme/Videospiele“, der Dienst zu genau diesem Song: „Hip-Hop/Rap“
        if not hit:
            unmatched.append(tag)
            continue
        main, sub, niche = hit
        if tag in punk:
            continue
        if key == "trap" and hiphop:
            main, sub, niche = "Hip-Hop", "Trap Rap", None
        matched[tag] = " › ".join(x for x in (main or "?", sub, niche) if x)
        w = weight * factor * PRIORITY.get(main, 1.0) * (1.0 if own else _WEAK.get(key, 1.0))
        if main and main not in TAXONOMY:
            w *= GENERIC_FACTOR
        if niche:
            niche_scores[(main, niche)] = niche_scores.get((main, niche), 0) + w
        if not main:
            continue
        if not faint:
            firm.add(main)
        main_scores[main] = main_scores.get(main, 0) + w
        if sub:
            sub_scores[(main, sub)] = sub_scores.get((main, sub), 0) + w
            if key in _COMPANION:
                companion[(main, sub)] = companion.get((main, sub), 0) + w
        else:
            plain[main] = max(plain.get(main, 0), w)

    def pick_niche(genre: str | None) -> str | None:
        cands = {n: v for (m, n), v in niche_scores.items() if m == genre or m is None}
        return max(cands, key=cands.get) if cands else None

    if not main_scores:
        if punk and not fallback:        # nichts anderes bekannt -> lieber eine unsichere Angabe als gar keine
            fallback[_HARD] = max(tags[t] for t in punk)
        if fallback:
            return Classification(max(fallback, key=fallback.get), None, 0.2, fallback,
                                  niche=pick_niche(None), matched=matched, unmatched=unmatched)
        return Classification(None, None, 0.0, niche=pick_niche(None), matched=matched, unmatched=unmatched)

    genre = max(main_scores, key=main_scores.get)
    if family and genre not in family:
        alts = {g: v for g, v in main_scores.items() if g in family}
        if alts and max(alts.values()) >= FAMILY_MARGIN * main_scores[genre]:
            genre = max(alts, key=alts.get)
    total = sum(main_scores.values())
    subs = {s: v for (m, s), v in sub_scores.items() if m == genre}
    subgenre = max(subs, key=subs.get) if subs else None
    ignored = None
    if (genre, subgenre) in companion and subs[subgenre] <= plain.get(genre, 0):
        # Nur Beiwort -> zählt nicht mit. Sind die übrigen gleich stark, lieber kein Untergenre als ein geratenes.
        ignored = subgenre
        subs[subgenre] -= companion[(genre, subgenre)]
        best = max(subs.values())
        leading = [s for s, v in subs.items() if v == best > 0]
        subgenre = leading[0] if len(leading) == 1 else None
    niche = pick_niche(genre)
    if niche and subgenre and (normalize(subgenre) in normalize(niche) or normalize(niche) in normalize(subgenre)):
        niche = None   # „Liquid“ / „Liquid Drum and Bass“ – nichts Neues
    # nur ein schwacher Dienst-Name: so unsicher wie der Notnagel, damit weiter nachgeschlagen wird
    confidence = round(main_scores[genre] / total, 2) if genre in firm else 0.2
    return Classification(genre, subgenre, confidence, main_scores,
                          niche=niche, matched=matched, unmatched=unmatched, companion=ignored)


def service_main(hint: str | None) -> str | None:
    """Grobes Dienst-Genre („Hip-Hop/Rap“, „Dubstep“, „Electro“) -> unser Hauptgenre oder None."""
    if not hint:
        return None
    key = normalize(hint)
    main = _SERVICE.get(key) or _FALLBACK.get(key)
    if not main:
        hit, _ = _lookup(key)
        main = hit[0] if hit else None
    return main


def as_hint(genre: str) -> str:
    """Hauptgenre so, wie ein Dienst es nennt („UK Garage / Bass“ -> „uk garage“) – das Gegenstück zu service_main()."""
    return normalize(TAXONOMY[genre]["_"][0]) if genre in TAXONOMY else genre


def _family(hint: str | None) -> set[str] | None:
    """Grobes Dienst-Genre -> Familie unserer Hauptgenres (oder None, wenn unbekannt/zu allgemein)."""
    main = service_main(hint)
    return FAMILIES.get(main) if main else None


def services_agree(a: str, b: str) -> bool | None:
    """Passt Dienst-Genre a in die Familie von Dienst-Genre b? None = nicht beurteilbar.
    Absichtlich Hauptgenre-in-Familie statt Familien-Überschneidung: „Pop“ und „Electro“ teilen sich
    Synthwave/Hyperpop, sind aber kein gegenseitiger Beleg."""
    ma, fb = service_main(a), _family(b)
    if not ma or fb is None:
        return None
    return ma in fb
