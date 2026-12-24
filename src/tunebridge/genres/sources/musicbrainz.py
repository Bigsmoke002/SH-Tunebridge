"""MusicBrainz: offene Musikdatenbank – Tags/Genres von Aufnahme, Album und Künstler.

Warum: liefert oft das *Mikro-Genre* („neurofunk“, „drift phonk“), wo Last.fm nur grobe Tags hat.
Rechtliches: Die MusicBrainz-Kerndaten (inkl. Tags/Genres) sind CC0 – frei nutzbar. Die API ist kostenlos,
verlangt aber höchstens 1 Anfrage/Sekunde und einen aussagekräftigen User-Agent.
Gesendet werden nur Künstler + Titel. Ergebnisse werden 30 Tage gespeichert -> pro Song höchstens einmal.
"""

from __future__ import annotations

import time

import httpx

from ... import ratelimit, store
from ...matching import name_key, normalize
from ...models import Track
from ...versions import all_artists, credited, look_up_acts, main_artist, split_version

API = "https://musicbrainz.org/ws/2"
_TTL = 30 * 86400
_UA = "SH-Tunebridge/0.4 (https://github.com/Bigsmoke002/SH-Tunebridge)"
_http = httpx.Client(timeout=15, headers={"User-Agent": _UA, "Accept": "application/json"},
                     event_hooks=ratelimit.httpx_hooks("musicbrainz", max_wait=4))
# Gewicht je Ebene: die Aufnahme selbst zählt am meisten, der Künstler am wenigsten (Namensvettern, Stilwechsel)
WEIGHTS = {"recording": 100.0, "release_group": 70.0, "artist": 40.0}
_AMBIGUOUS_SINGLE = {
    "rock", "pop", "metal", "punk", "house", "dance", "soul", "funk", "trap", "wave", "dub",
    "drill", "drift", "goa", "latin", "blues", "disco", "indie", "world", "score", "piano",
    "chill", "drone", "dreamy", "folk", "country", "ambient", "classical", "acoustic", "electronic",
}
_MUSIC_CUES = {
    "dj", "djs", "producer", "producers", "duo", "trio", "band", "musician", "artist", "rapper",
    "singer", "vocalist", "act", "project", "group", "collective", "composer", "electronic", "mc",
}
_TAX_ALIASES: set[str] | None = None
_IGNORED_GENERIC: set[str] | None = None


def _tax_aliases() -> tuple[set[str], set[str]]:
    global _TAX_ALIASES, _IGNORED_GENERIC
    if _TAX_ALIASES is None:
        from ..taxonomy import FALLBACK, IGNORED_TAGS, TAXONOMY
        _IGNORED_GENERIC = {normalize(t) for t in (*IGNORED_TAGS, *FALLBACK)}
        _TAX_ALIASES = {
            normalize(alias)
            for subs in TAXONOMY.values()
            for aliases in subs.values()
            for alias in aliases
            if normalize(alias) and normalize(alias) not in _IGNORED_GENERIC
        }
    return _TAX_ALIASES, _IGNORED_GENERIC or set()


def _disamb_tags(disamb: str | None) -> dict[str, float]:
    """Extrahiert eindeutige Genre-Begriffe aus MusicBrainz-Beschreibungen („hardstyle DJ“, „Raw Hardstyle Duo“)."""
    if not disamb:
        return {}
    words = normalize(disamb).split()
    if not words:
        return {}
    aliases, _ = _tax_aliases()
    has_cue = bool(set(words) & _MUSIC_CUES)
    used: set[int] = set()
    out: dict[str, float] = {}
    for span in (3, 2, 1):
        for i in range(len(words) - span + 1):
            if any(j in used for j in range(i, i + span)):
                continue
            phrase = " ".join(words[i:i + span])
            if phrase not in aliases:
                continue
            if span >= 2 or (len(phrase) >= 5 and phrase not in _AMBIGUOUS_SINGLE) or has_cue:
                out[phrase] = 1.0
                used.update(range(i, i + span))
    return out


def _retry_after(r: httpx.Response) -> float:
    try:
        return min(5.0, max(1.0, float(r.headers.get("retry-after") or 1)))
    except ValueError:                                 # Datum statt Sekunden
        return 1.0


def _get(path: str, **params) -> dict:
    """503 heißt „Server ausgelastet“ und kommt auch bei eingehaltenem Abstand vor: so lange warten, wie er selbst nennt."""
    for attempt in range(4):
        r = _http.get(f"{API}/{path}", params={"fmt": "json", **params})
        if r.status_code == 503:
            if attempt < 3:
                time.sleep(_retry_after(r))
                continue
            ratelimit.blocked("musicbrainz", 5, "HTTP 503")
            raise ratelimit.LimitReached("musicbrainz", 5, "MusicBrainz ausgelastet")
        if r.status_code == 404:
            return {}
        r.raise_for_status()
        return r.json()
    return {}


def _tags(obj: dict) -> dict[str, float]:
    out: dict[str, float] = {}
    for t in (obj.get("tags") or []) + (obj.get("genres") or []):
        if t.get("count", 0) > 0 and t.get("name"):
            k = t["name"].lower()
            out[k] = max(out.get(k, 0), float(t["count"]))
    return out


def _norm(d: dict[str, float], top: float) -> dict[str, float]:
    m = max(d.values(), default=0)
    return {k: round(v / m * top, 1) for k, v in d.items()} if m else {}


def _norm_artist(d: dict[str, float], budget: float) -> dict[str, float]:
    """Begrenzt das Gesamtgewicht *pro Künstler* auf `budget` (40.0), damit ein Künstler mit 6 House-Tags
    weder ein Aufnahme-Tag (100.0) noch einen spezialisierten Co-Künstler („Hardstyle“) überstimmt."""
    if not d:
        return {}
    _, ignored = _tax_aliases()
    subst = {k: v for k, v in d.items() if normalize(k) not in ignored and v > 0}
    total = sum(subst.values())
    if total > 0:
        return {k: round(v / total * budget, 1) for k, v in subst.items()}
    return _norm(d, budget)


def _fam_from_hint(hint: str | None) -> set[str]:
    if not hint:
        return set()
    from ..classify import _family, service_main
    return set(_family(hint) or ()) or ({m} if (m := service_main(hint)) else set())


def _filter_fam(tags: dict[str, float], fam: set[str]) -> dict[str, float]:
    if not fam or not tags:
        return dict(tags)
    from ..classify import classify
    return {k: v for k, v in tags.items() if not ((g := classify({k: 1.0}).genre) and g not in fam)}


def _artist_ok(credit: list, artists: str | list[str]) -> bool:
    targets = [name_key(a) for a in ([artists] if isinstance(artists, str) else artists) if name_key(a)]
    for c in credit or []:
        n = name_key((c or {}).get("name", "")) if isinstance(c, dict) else ""
        if n and any(n in na or na in n for na in targets):
            return True
    return False


def _fetch_artist(aid: str, disamb: str = "", known: dict | None = None) -> dict[str, float]:
    """known = der Künstler, wie er in der Antwort zum Song steht: Sind seine Tags dabei, spart das eine Anfrage."""
    akey = f"artist:{aid}"
    a = store.cache_get("musicbrainz", akey, max_age=_TTL)
    if a is None:
        obj = known if known and "tags" in known and "genres" in known else _get(f"artist/{aid}", inc="tags+genres")
        a = _tags(obj)
        for k, v in _disamb_tags(obj.get("disambiguation") or disamb).items():
            a.setdefault(k, v)
        store.cache_set("musicbrainz", akey, a)
    elif not a and disamb:
        dt = _disamb_tags(disamb)
        if dt:
            store.cache_set("musicbrainz", akey, dt)
            return dt
    return dict(a)


def _fetch_album(gid: str) -> dict[str, float]:
    """Tags des Albums – in der Antwort zum Song stehen sie nicht. Gemerkt, damit Songs desselben Albums nur einmal fragen."""
    key = f"album:{gid}"
    a = store.cache_get("musicbrainz", key, max_age=_TTL)
    if a is None:
        a = _tags(_get(f"release-group/{gid}", inc="tags+genres"))
        store.cache_set("musicbrainz", key, a)
    return a


def _search_artist(name: str, fam: set[str]) -> dict[str, float] | None:
    """Künstler-Suche als Rückfallebene für brandneue Songs, die noch nicht als Recording existieren.
    Bleibt bei Namensvettern vorsichtig: nur exakte Namens-Treffer, bei mehreren Treffern Filter über `fam`.
    None = einen Künstler dieses Namens gibt es dort nicht."""
    norm = name_key(name)
    if not norm:
        return None
    skey = f"artist_search:{norm}"
    cands = store.cache_get("musicbrainz", skey, max_age=_TTL)
    if cands is None:
        res = _get("artist", query=f'artist:"{name}"', limit=5).get("artists") or []
        cands = [
            {"id": a["id"], "disamb": a.get("disambiguation") or "", "tags": _tags(a)}
            for a in res
            if a.get("id") and a.get("score", 0) >= 90 and name_key(a.get("name", "")) == norm
        ]
        store.cache_set("musicbrainz", skey, cands)
    if not cands:
        return None
    def _cand_tags(c: dict) -> dict[str, float]:
        # Suchergebnis liefert bereits tags + disambiguation -> spart 1 extra HTTP-Aufruf gegen MBs 1-Req/s-Limit
        quick = {**(c.get("tags") or {}), **_disamb_tags(c.get("disamb"))}
        if quick:
            return _filter_fam(quick, fam)
        return _filter_fam(_fetch_artist(c["id"], c["disamb"]), fam)

    if len(cands) == 1:
        return _cand_tags(cands[0])

    # Mehrere gleichnamige Künstler (z. B. „Refold“ -> leer + „Raw Hardstyle Duo“): eindeutig auflösen
    from ..classify import classify
    matched: list[tuple[dict, str]] = []
    for c in cands:
        probe = {**(c.get("tags") or {}), **_disamb_tags(c.get("disamb"))}
        probe = _filter_fam(probe, fam)
        g = classify(probe).genre if probe else None
        if g and (not fam or g in fam):
            matched.append((c, g))
    if len(matched) == 1:
        return _cand_tags(matched[0][0])
    if matched and len({g for _, g in matched}) == 1:
        merged: dict[str, float] = {}
        for c, _ in matched[:2]:
            for k, v in _cand_tags(c).items():
                merged[k] = max(merged.get(k, 0), v)
        return merged
    return {}


def lookup(track: Track) -> dict:
    """-> {"recording": {...}, "release_group": {...}, "artists": [{...}, ...]} (rohe Stimmenzahlen) oder {}."""
    title, artists, _ = split_version(track.title, track.artists)
    collab = all_artists(artists)[:3]
    artist = collab[0] if collab else ""
    if not title or not artist:
        return {}
    key = f"{'+'.join(name_key(a) for a in collab)}|{name_key(title)}"
    if (hit := store.cache_get("musicbrainz", key, max_age=_TTL)):
        return hit
    fam = _fam_from_hint(track.genre)
    out: dict = {}
    rec = None
    if track.isrc:
        recs = _get(f"isrc/{track.isrc}", inc="artist-credits").get("recordings") or []
        rec = next((r for r in recs if _artist_ok(r.get("artist-credit"), collab)), None)
    if not rec:
        q = f'recording:"{title}" AND artist:"{artist}"'
        recs = _get("recording", query=q, limit=5).get("recordings") or []
        rec = next((r for r in recs if r.get("score", 0) >= 85 and _artist_ok(r.get("artist-credit"), collab)), None)
    partial = False
    if rec:
        full = _get(f"recording/{rec['id']}", inc="tags+genres+releases+release-groups+artist-credits")
        out["recording"] = _tags(full)
        rgs = [rl["release-group"]["id"] for rl in full.get("releases") or [] if rl.get("release-group")]
        if rgs:
            try:
                out["release_group"] = _fetch_album(rgs[0])
            except (httpx.HTTPError, ratelimit.LimitReached):
                partial = True
        art_list: list[dict[str, float]] = []
        seen_ids: set[str] = set()
        for c in (full.get("artist-credit") or rec.get("artist-credit") or []):
            aobj = (c or {}).get("artist") if isinstance(c, dict) else None
            aid = (aobj or {}).get("id")
            if aid and aid not in seen_ids and len(art_list) < 3:
                seen_ids.add(aid)
                disamb = (aobj or {}).get("disambiguation") or ""
                try:
                    at = _fetch_artist(aid, disamb, aobj)
                except (httpx.HTTPError, ratelimit.LimitReached):
                    partial = True
                    at = _disamb_tags(disamb)
                if at:
                    art_list.append(at)
        if art_list:
            out["artists"] = art_list
    else:
        art_list = []

        def tags_of(name: str) -> dict[str, float] | None:
            if t := _search_artist(name, fam):
                art_list.append(t)
            return t
        try:
            look_up_acts(credited(track.artists), tags_of)
        except (httpx.HTTPError, ratelimit.LimitReached):
            partial = True
        if art_list:
            out["artists"] = art_list
    if not partial:
        store.cache_set("musicbrainz", key, out or {"_v": 2})
    return out


def _merge(parts: dict) -> dict[str, float]:
    out: dict[str, float] = {}
    for part in ("recording", "release_group"):
        d = parts.get(part)
        if isinstance(d, dict) and d:
            for k, v in _norm(d, WEIGHTS[part]).items():
                out[k] = max(out.get(k, 0), v)
    art_list = parts.get("artists")
    if isinstance(art_list, list) and art_list:
        acc: dict[str, float] = {}
        for ad in art_list:
            if isinstance(ad, dict) and ad:
                for k, v in _norm_artist(ad, WEIGHTS["artist"]).items():
                    acc[k] = round(acc.get(k, 0) + v, 1)
        for k, v in acc.items():
            out[k] = max(out.get(k, 0), v)
    elif isinstance(parts.get("artist"), dict) and parts["artist"]:
        for k, v in _norm_artist(parts["artist"], WEIGHTS["artist"]).items():
            out[k] = max(out.get(k, 0), v)
    return out


def tags(track: Track) -> dict[str, float]:
    """Zusammengeführte, auf 0–100 skalierte Tags (Aufnahme > Album > Künstler)."""
    return _merge(lookup(track))


def tags_cached(track: Track) -> dict[str, float] | None:
    """Wie tags(), aber nur aus dem Zwischenspeicher (keine Anfrage). None = noch nie nachgeschlagen."""
    title, artists, _ = split_version(track.title, track.artists)
    collab = all_artists(artists)[:3]
    artist = collab[0] if collab else main_artist(artists[0]) if artists else ""
    if not title or not artist:
        return None
    hit = store.cache_get("musicbrainz", f"{'+'.join(name_key(a) for a in collab)}|{name_key(title)}")
    if hit is None and len(collab) > 1:
        hit = store.cache_get("musicbrainz", f"{name_key(artist)}|{name_key(title)}")
    return None if hit is None else _merge(hit)
