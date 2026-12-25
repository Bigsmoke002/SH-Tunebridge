"""Genre von SoundCloud: was der Künstler beim Hochladen selbst angegeben hat.

Viele Songs gibt es nur dort (Flips, Bootlegs, Dubs). Kein anderer Dienst kennt sie, also weiß auch keiner ihr Genre.

* Nur über die offizielle API und nur mit der eigenen SoundCloud-Anmeldung. Die Webseite automatisch auszulesen, verbieten
  SoundClouds Nutzungsbedingungen.
* Die Angaben bleiben im Arbeitsspeicher, länger als eine Sitzung darf die App sie nicht aufheben (API-Bedingungen).
  Gespeichert wird nur, was die App daraus macht: Genre und Subgenre.
* Sie gehen nie an eine KI, auch das schließen die API-Bedingungen aus (siehe enrich).
* Fehlt die Angabe beim Song, zählen die übrigen Uploads des Künstlers. Auf SoundCloud bleibt fast jeder bei einem Genre: In
  einer großen Sammlung passte das Genre seiner anderen Songs bei 253 von 263.
"""

from __future__ import annotations

import re
import time
from collections import Counter
from urllib.parse import quote

from ...matching import normalize_ascii as normalize
from ...models import Track
from ...recognize.players import clean_url
from ..classify import _COMPANION, _HIPHOP, _IGNORED, _NO_SUFFIX, _lookup, as_hint, service_main
from ..taxonomy import TAXONOMY, TITLE_ELSEWHERE, TITLE_VAGUE

# Namen aus SoundClouds Auswahlliste beim Hochladen, die der Genre-Baum anders nennt …
CHOICES = {normalize(k): v for k, v in {"Hip-hop & Rap": "hip hop", "R&B & Soul": "rnb", "Jazz & Blues": "jazz",
                                        "Folk & Singer-Songwriter": "singer songwriter"}.items()}
# … und Schlagwörter ohne Leerzeichen („drumandbass“, „hardtechno“)
CHOICES |= {key.replace(" ", ""): key for subs in TAXONOMY.values() for aliases in subs.values() for a in aliases
            if " " in (key := normalize(a))}
# Schlagwörter, die auch nur eine Stimmung oder Spielart nennen: Sie bestimmen kein Hauptgenre, ergänzen aber die Unterart
VAGUE = {normalize(x) for x in TITLE_VAGUE} | {"atmospheric", "drone", "epic", "ost", "piano", "score", "soul"}
NO_GENRE = _IGNORED | {"freestyle"}      # dort fast immer gerappt, nicht der Stil der 80er
MIN_SHARE = 0.6              # so einig müssen sich Schlagwörter oder die Uploads eines Künstlers sein …
MIN_UPLOADS = 3              # … und so viele Uploads mit Genre muss er haben
OFF = 600.0                  # Anmeldung abgelaufen: so lange nicht noch einmal versuchen, sonst scheitert jeder Song einzeln daran

_seen: dict[str, dict] = {}             # Songadresse -> Angaben ({} = gibt es dort nicht mehr)
_usual: dict[str, str | None] = {}      # Konto des Künstlers -> Hauptgenre, das bei seinen Uploads fast immer steht
_refused = ("", 0.0)                    # abgelehntes Zugangszeichen und bis wann es nicht mehr benutzt wird


# ------------------------------------------------------------------ Adressen
def song_url(url: str) -> str:
    """Songadresse in fester Form. Geteilte Links tragen hinten eine Kennung dessen, der geteilt hat (si=…), die API hängt die
    Nummer der eigenen App an: Beides gehört nicht in die Songliste."""
    return re.sub(r"^https?://(?:www\.|m\.)?soundcloud\.com/", "https://soundcloud.com/", clean_url(url)).rstrip("/")


def address(t: Track) -> str | None:
    """Adresse des Songs bei SoundCloud, wenn die App sie kennt."""
    url = song_url(t.ids.get("soundcloud") or "")
    return url if url.startswith("https://soundcloud.com/") else None


def told(t: Track) -> bool:
    """Beruht das Genre dieses Songs auf einer Angabe von hier? Dann gehört es in keine andere Datenbank. Im Zweifel ja: Der Song
    ist von hier, und woher sein Genre kam, weiß die App nicht mehr."""
    from ... import genredb, store
    if own := genredb.own(t.artists, t.title, t.isrc):
        return own["source"] == genredb.KEEP
    if hit := store.song_get(genredb.keys_of(t.artists, t.title, t.isrc), used=False):
        return (hit[1].get("genre_source") or "").startswith("soundcloud")
    return bool(address(t))


# ------------------------------------------------------------------ Angaben eines Songs -> Genre-Namen der App
def _hit(name: str) -> tuple[str, str | None] | None:
    """(Hauptgenre, Unterart), die dieser Name in der App meint. None = kein Genre oder zu grob („Electronic“)."""
    hit, _ = _lookup(name) if name not in NO_GENRE else (None, 0.0)
    return hit[:2] if hit and hit[0] in TAXONOMY else None


def _found(text: str) -> list[str]:
    """Die Genre-Namen in einer Angabe: „Dubstep/Riddim“, „Techno & House“, „Dubstep Riddim Bass“. „Drum & Bass“ bleibt einer."""
    out: list[str] = []

    def take(part: str) -> bool:
        key = normalize(part)
        key = key if _hit(key) else CHOICES.get(key, "")
        if key and _hit(key):
            out.append(key)
        return bool(key)
    for part in re.split(r"[,/|;+•·]", text):
        if not take(part):
            for piece in re.split(r"\s+(?:&|x|and|und)\s+", part):
                if not take(piece):
                    for word in piece.split():
                        if normalize(word) not in _NO_SUFFIX:       # „New House Order“ ist kein House
                            take(word)
    return out


def names(d: dict) -> list[str]:
    """Genre-Namen für diesen Song, alle aus einem Hauptgenre: seine Unterart (höchstens zwei) oder nur das Hauptgenre selbst.
    [] = nichts Brauchbares. Es gilt das Feld „Genre“. Schlagwörter setzen viele breit, damit man den Song findet: Sie ergänzen
    die Unterart oder springen ein, wenn das Feld leer oder grob ist („Electronic“) und sie sich einig sind."""
    field = _found(d.get("genre") or "")
    tags = [n for quoted, word in re.findall(r'"([^"]*)"|(\S+)', d.get("tag_list") or "") for n in _found(quoted or word)]
    if not _HIPHOP.isdisjoint(tags):
        field = ["trap rap" if n == "trap" else n for n in field]
    hits = {n: _hit(n) for n in (*field, *tags)}
    around = {main for main, _ in hits.values()}
    hits = {n: hit for n, hit in hits.items() if TITLE_ELSEWHERE.get(n) not in around}      # „Riddim“ neben „Dancehall“
    field = [n for n in dict.fromkeys(field) if n in hits]

    votes = Counter(hits[n][0] for n in field)
    if len(votes) != 1:                  # nichts angegeben oder „House / Techno“
        votes = Counter(main for n, (main, _) in hits.items() if n in field or n not in VAGUE)
    top, n = votes.most_common(1)[0] if votes else (None, 0)
    if not top or n < MIN_SHARE * votes.total():
        return []
    styles = {n: sub for n, (main, sub) in hits.items() if main == top and sub and (n in field or n not in _COMPANION)}
    styles = {n: sub for n, sub in styles.items() if n in field} or styles
    return list(styles) if 0 < len(set(styles.values())) <= 2 else [as_hint(top)]


# ------------------------------------------------------------------ Fragen
def remember(d: dict) -> None:
    """Angaben aus einer Antwort der API für diese Sitzung merken (Playlists, Likes, Links) – dann muss niemand mehr danach fragen."""
    if url := song_url(d.get("permalink_url") or ""):
        user = d.get("user") or {}
        _seen[url] = {"genre": d.get("genre"), "tag_list": d.get("tag_list"),
                      "user": {"urn": user.get("urn") or user.get("id"), "username": user.get("username")}}


def ready() -> bool:
    """Ist ein SoundCloud-Konto verbunden, dessen Anmeldung noch gilt? Ohne Netzabfrage."""
    from ...providers import get_provider
    from ...services import oauth_ready
    token, until = _refused
    return oauth_ready("soundcloud") and (get_provider("soundcloud").tok.get("access_token") != token or time.time() >= until)


def genres(url: str) -> tuple[list[str], str | None] | None:
    """-> (Genre-Namen, die der Künstler dem Song gegeben hat; sonst als Schätzung ein Hauptgenre: das seiner übrigen Uploads
    oder „Electronic“, wenn er nur das angibt). None = SoundCloud ließ sich nicht fragen.
    Wirft LimitReached oder httpx.HTTPError, wenn SoundCloud gerade nicht antwortet."""
    global _refused
    from ...providers import get_provider
    from ...providers.oauth import OAuthError
    if not ready():
        return None
    sc = get_provider("soundcloud")
    try:
        if url not in _seen:
            d = sc.ask("/resolve", url=url) or {}
            _seen[url] = {}
            remember({**d, "permalink_url": url})
        d = _seen[url]
        if found := names(d):
            return found, None
        usual = _usual_genre(sc, str((d.get("user") or {}).get("urn") or ""))
        return [], usual or ("Electronic" if service_main(d.get("genre")) == "Electronic" else None)
    except OAuthError:
        _refused = (sc.tok.get("access_token") or "", time.time() + OFF)
        return None


def _usual_genre(sc, user: str) -> str | None:
    if user and user not in _usual:
        d = sc.ask(f"/users/{quote(user, safe=':')}/tracks", limit=50, linked_partitioning="true") or {}
        mains: Counter[str] = Counter()
        for song in d.get("collection") or []:
            remember(song)
            if found := names(song):
                mains[_hit(found[0])[0]] += 1
        top, n = mains.most_common(1)[0] if mains else (None, 0)
        _usual[user] = top if mains.total() >= MIN_UPLOADS and n >= MIN_SHARE * mains.total() else None
    return _usual.get(user)
