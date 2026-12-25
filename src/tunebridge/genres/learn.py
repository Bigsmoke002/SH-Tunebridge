"""Neue Genres selbst dazulernen – aus den Last.fm-Tags der Songs, die du erkennst.

Ablauf
  1. Sammeln: Tags, die auf kein bekanntes Genre passen, werden mit den Songs gemerkt, bei denen
     sie vorkamen (nur lokal, Tabelle genre_terms) – je Künstler einer. Die Songs eines Künstlers
     tragen fast immer dieselben Tags; erst mehrere Künstler sagen etwas aus.
  2. Aussortieren: Länder, Jahre, Stimmungen, „seen live“ … sind keine Genres.
  3. Entscheiden, sobald der Tag bei mindestens MIN_ARTISTS verschiedenen Künstlern vorkam:
       * Mitlauf-Genre: welches Hauptgenre hatten sie? Eindeutig = ≥ 80 % dasselbe.
       * Lokales LLM (falls eingeschaltet): „Ist das ein Genre? Welche Familie?“
     Automatisch übernommen wird nur, wenn beides zusammenpasst. Ohne LLM braucht es
     MIN_ARTISTS_NO_LLM Künstler und einen Namen, der wie ein Genre klingt („chill house“) – denn
     „billboard hot 100“ oder „karaoke“ laufen genauso eindeutig mit einem Genre mit. Künstlernamen
     übernimmt die App nie von selbst. Sagt das LLM „kein Genre“, wird der Tag verworfen, über
     alles andere entscheidet der Nutzer.
  4. Gelernte Genres zählen sofort; alte Einträge mit diesem Tag werden neu bestimmt.

Nichts davon verlässt den Rechner – außer der Nutzer schlägt ein Genre freiwillig per GitHub-Issue vor.
Es wird keine fremde Genre-Datenbank ausgelesen (§ 87b UrhG), nur Tags der eigenen Songs.
"""

from __future__ import annotations

import json
import re
import threading
import time
from collections import Counter

from ..matching import name_key
from ..matching import normalize_ascii as normalize     # Genre-Begriffe sind lateinisch
from ..versions import main_artist

MIN_ARTISTS = 3          # ab so vielen verschiedenen Künstlern wird entschieden
MIN_ARTISTS_NO_LLM = 4   # ohne LLM etwas vorsichtiger
AGREEMENT = 0.8          # Anteil der Künstler mit demselben Hauptgenre
MIN_WEIGHT = 5.0         # schwächere Tags zählen nicht (Last.fm: 0..100)
MAX_SONGS = 30

_lock = threading.Lock()
LIBRARY = threading.RLock()   # „Neu einordnen“ und „Neu nachschlagen“ (recheck.py) schreiben nie gleichzeitig in die Bibliothek
_busy: set[str] = set()

# ------------------------------------------------------------------ Was ist kein Genre?
_NOT_GENRE_WORDS = {
    "seen live", "favorite", "favorites", "favourite", "favourites", "love", "loved", "awesome", "beautiful", "cool",
    "good", "great", "best", "amazing", "epic shit", "my music", "spotify", "soundcloud", "youtube", "tiktok",
    "albums i own", "under 2000 listeners", "male vocalists", "female vocalists", "female vocalist", "male vocalist",
    "vocal", "vocals", "instrumental", "remix", "cover", "covers", "live", "single", "ep", "album", "mix",
    "sad", "happy", "chill", "dark", "melancholic", "melancholy", "emotional", "energetic", "mellow", "dreamy",
    "relax", "relaxing", "party", "workout", "gym", "driving", "night", "summer", "winter", "rain", "sleep",
    "slowed", "reverb", "sped up", "nightcore", "daycore", "bass boosted", "8d", "lyrics", "catchy", "banger",
    "soundtrack of my life", "check out", "beautiful voice", "guitar", "piano", "synth", "drums", "bass",
    "underground", "unknown", "obscure", "niche", "new", "old", "classic", "oldies", "heard on pandora",
    "all", "music", "song", "songs", "artist", "band", "producer", "dj", "rapper", "singer",
}
_COUNTRIES = (
    "american|usa|us|british|uk|english|german|deutsch|germany|french|france|italian|italy|spanish|spain|"
    "russian|russia|ukrainian|ukraine|polish|poland|japanese|japan|korean|korea|chinese|china|brazilian|brazil|"
    "swedish|sweden|norwegian|norway|finnish|finland|dutch|netherlands|belgian|belgium|canadian|canada|"
    "australian|australia|mexican|mexico|argentinian|argentina|turkish|turkey|kazakhstan|kazakh|austrian|austria|"
    "swiss|irish|scottish|danish|czech|hungarian|greek|portuguese|indian|african|european|asian|latin american|"
    "united states|united kingdom|great britain|england|scotland|wales|welsh|(northern )?ireland|switzerland|denmark|"
    "portugal|greece|hungary|czech republic|czechia|slovakian?|slovak|slovenian?|croatian?|serbian?|albanian?|"
    "romanian?|moldovan?|bulgarian?|north macedonia|macedonian?|montenegro|kosovo|bosnian?|bosnia and herzegovina|"
    "belarus|belarusian|lithuanian?|latvian?|estonian?|iceland|icelandic|luxembourg|liechtenstein|malta|cyprus|"
    "georgian?|armenian?|azerbaijani?|uzbekistan|israeli?|palestine|palestinian|lebanon|lebanese|syrian?|iraqi?|iran|iranian|"
    "saudi arabian?|egypt|egyptian|morocco|moroccan|algerian?|tunisian?|nigerian?|ghana|kenyan?|ethiopian?|angolan?|"
    "congo|south african?|north korean?|south korean?|taiwan|taiwanese|hong kong|thai|thailand|vietnam|vietnamese|"
    "malaysian?|singapore|indonesian?|philippines|filipino|india|pakistani?|bangladesh|sri lanka|nepal|mongolian?|"
    "new zealand|colombian?|venezuelan?|peru|peruvian|chile|chilean|ecuador|bolivian?|paraguay|uruguay|cuban?|"
    "dominican( republic)?|puerto rico|puerto rican|jamaican?|haiti|haitian|guatemala|costa rica|panama|europe|africa|asia"
)
_NOT_GENRE_RX = re.compile(
    rf"^(\d{{2,4}}s?|\d{{4}}\s*-\s*\d{{4}}|(19|20)\d\d|({_COUNTRIES})|(\d+\s*)?(of\s+)?\d+\s*stars?|"
    r"[a-z]?\d+|.*\bfavou?rites?\b.*|.*\bseen\b.*|.*\blisten(ed|ing)?\b.*|.*\bmy\b.*|.*\bi\b.*|"
    r".*\bplaylist\b.*|.*\balbum\b.*|.*\bsongs?\b.*|.*\brecords?\b$|.*\blabel\b.*)$")


def is_noise(tag: str) -> bool:
    t = normalize(tag)
    return (not t or len(t) < 3 or len(t) > 40 or t in _NOT_GENRE_WORDS or bool(_NOT_GENRE_RX.match(t))
            or len(t.split()) > 4)


# So enden Genre-Namen – als letztes Wort („chill house“) oder angehängt („trapmetal“). An den Namen aus Wikidata und
# MusicBrainz gemessen; Endungen, auf die auch gewöhnliche Tags enden (beat, bass, style, music …), fehlen absichtlich.
_GENRE_RX = re.compile(r"(.* |.*[a-z0-9]{3})?(ambient|blues|core|disco|drill|dubstep|folk|funk|garage|gaze|grime|hop|house|"
                       r"jazz|metal|phonk|pop|punk|rap|reggae|rock|soul|step|techno|trance|trap|wave)")
_FILLER = {"of", "the", "for", "in", "on", "to", "with", "is", "are", "not", "this", "that", "like", "than"}   # „queen of pop“


def sounds_like_genre(tag: str) -> bool:
    t = normalize(tag)
    return bool(_GENRE_RX.fullmatch(t)) and not _FILLER & set(t.split())


def _is_artist(key: str) -> bool:
    """Heißt ein Künstler aus dem Song-Speicher so („daft punk“, „rl grime“)?"""
    from .. import store
    with store._conn() as c:
        return bool(c.execute("SELECT 1 FROM songs WHERE key > ? AND key < ? LIMIT 1", (key + "|", key + "}")).fetchone())


def _label(tag: str) -> str:
    return " ".join(w if any(c.isupper() for c in w) else w[:1].upper() + w[1:] for w in tag.strip().split())


# ------------------------------------------------------------------ Index für classify()
def _entry(r) -> tuple[str | None, str | None, str | None, float]:
    """Eintrag für classify(). Selbst Gelerntes zählt halb: Es liefert die Nische und hilft, wo sonst nichts passt, soll
    aber kein bekanntes Genre überstimmen („chill house“ macht aus Dubstep kein House). Was der Nutzer zuordnet, zählt voll."""
    return r["main"], r["sub"], r["niche"], 1.0 if r["state"] == "confirmed" else 0.5


def learned_index() -> dict[str, tuple[str | None, str | None, str | None, float]]:
    from .. import store
    try:
        with store._conn() as c:
            rows = c.execute("SELECT * FROM genre_terms WHERE state IN ('learned','confirmed')").fetchall()
    except Exception:
        return {}
    return {r["tag"]: _entry(r) for r in rows if _counts(r)}


def _refresh_index() -> None:
    from .classify import set_learned   # (genres.classify ist auch der Name der Funktion)
    set_learned(learned_index())


# ------------------------------------------------------------------ Sammeln
def song_key(artist: str, title: str) -> str:
    """Beleg für einen Begriff: „künstler|titel“. Vom Künstler nur der erste Name – „A & B“ ist kein weiterer neben „A“."""
    return f"{name_key(main_artist(artist))}|{name_key(title)}"


def _artist(song: str) -> str:
    return song.partition("|")[0]


def _unknown(song: str, tags: dict[str, float], unmatched: list[str]) -> dict[str, str]:
    """Tags, die ein neues Genre sein könnten: {Begriff: Schreibweise}. Der Name des Künstlers selbst ist keins."""
    out = {normalize(t): t for t in unmatched if tags.get(t, 0) >= MIN_WEIGHT and not is_noise(t)}
    out.pop(_artist(song), None)
    return out


def _evidence(r) -> tuple[list[str], dict[str, int]]:
    """Belege eines Begriffs: (Songs, einer je Künstler; Künstler je Hauptgenre). Bis v0.14.0 zählte jeder Song, gemerkt
    oft nur als ISRC – das sagt nichts über Künstler. Solche Einträge gelten als unbelegt, recount() zählt sie neu."""
    songs = json.loads(r["songs"] or "[]")
    if len({_artist(s) for s in songs if "|" in s}) < len(songs):
        return [], {}
    return songs, json.loads(r["cooc"] or "{}")


def _llm(r) -> dict | None:
    return json.loads(r["llm"]) if r["llm"] else None


_PUT = """INSERT INTO genre_terms(tag,label,state,main,sub,niche,how,songs,cooc,llm,updated) VALUES(?,?,?,?,?,?,?,?,?,?,?)
          ON CONFLICT(tag) DO UPDATE SET state=excluded.state, main=excluded.main, sub=excluded.sub, niche=excluded.niche,
          how=excluded.how, songs=excluded.songs, cooc=excluded.cooc, updated=excluded.updated
          WHERE state NOT IN ('confirmed','rejected')"""      # was der Nutzer entschieden hat, bleibt


def observe(song: str, tags: dict[str, float], genre: str | None, unmatched: list[str]) -> None:
    """Nach jeder Genre-Bestimmung: unbekannte Tags merken und ggf. entscheiden (im Hintergrund). song = song_key(…)"""
    from .. import store

    todo, put = [], []
    tags = _unknown(song, tags, unmatched)
    with _lock:
        with store._conn() as c:
            rows = {k: c.execute("SELECT * FROM genre_terms WHERE tag=?", (k,)).fetchone() for k in tags}
        for key, r in rows.items():
            if r and (r["state"] == "rejected" or _counts(r)):
                continue
            songs, cooc = _evidence(r) if r else ([], {})
            if _artist(song) in {_artist(s) for s in songs}:
                continue
            songs = (songs + [song])[-MAX_SONGS:]
            if genre:
                cooc[genre] = cooc.get(genre, 0) + 1
            put.append((key, r["label"] if r else _label(tags[key]), "candidate", None, None, None, None,
                        json.dumps(songs), json.dumps(cooc), r["llm"] if r else None, time.time()))
            if len(songs) >= MIN_ARTISTS and key not in _busy:
                todo.append(key)
                _busy.add(key)
        with store._conn() as c:
            c.executemany(_PUT, put)
    for key in todo:
        threading.Thread(target=_resolve_safe, args=(key,), daemon=True).start()


def _resolve_safe(key: str) -> None:
    try:
        resolve(key)
    except Exception as e:
        from .. import debuglog as dbg
        dbg.error("genre-lernen", f"Entscheidung für „{key}“ fehlgeschlagen", e)
    finally:
        _busy.discard(key)


# ------------------------------------------------------------------ Entscheiden
def _ask_llm(label: str, cooc: dict[str, int]) -> dict | None:
    from .. import ai
    from .taxonomy import TAXONOMY

    if not ai.ready()[0]:
        return None
    fams = list(TAXONOMY) + ["Electronic", "Blues", "Folk / Country / World", "Religious"]
    seen = ", ".join(f"{g} ({n}×)" for g, n in sorted(cooc.items(), key=lambda kv: -kv[1])) or "-"
    prompt = (
        "You are an expert music curator who knows obscure internet microgenres.\n"
        f'Listeners tagged songs with "{label}". Those songs were otherwise classified as: {seen}.\n'
        "1. Is this tag the name of a music genre or style (not a mood, place, era, label or artist)?\n"
        f"2. If yes, which ONE family does it belong to: {', '.join(fams)}?\n"
        "3. Optionally the closest known subgenre it belongs under (or null).\n"
        'Reply only with JSON: {"is_genre": true|false, "family": "<exact family or null>", "parent": "<subgenre or null>"}')
    try:
        text = ai.ask_auto(prompt)
        text = re.sub(r"<think>.*?</think>", "", text or "", flags=re.S)
        d = json.loads(text[text.find("{"): text.rfind("}") + 1])
        fam = next((f for f in fams if isinstance(d.get("family"), str) and f.lower() == d["family"].strip().lower()), None)
        return {"is_genre": bool(d.get("is_genre")), "family": fam, "parent": d.get("parent") or None}
    except Exception:
        return None


def _decide(key: str, cooc: dict[str, int], llm: dict | None) -> tuple[str, str | None, str | None]:
    """Was folgt aus den Belegen? -> (Zustand, Hauptgenre, wodurch)"""
    if llm and not llm["is_genre"]:
        return "rejected", None, "llm-nein"
    top, n = max(cooc.items(), key=lambda kv: kv[1], default=(None, 0))
    clear = n >= (MIN_ARTISTS if llm else MIN_ARTISTS_NO_LLM) and n / sum(cooc.values()) >= AGREEMENT
    if clear and (llm["family"] == top if llm else sounds_like_genre(key)) and not _is_artist(key):
        return "learned", top, "auto"
    return "candidate", None, None


def _counts(r) -> bool:
    """Zählt der Begriff als Genre? Vom Nutzer bestätigte immer, selbst gelernte nur, solange die Belege nach heutiger
    Regel reichen – sonst zählte weiter, was frühere Versionen vorschnell gelernt haben („deezer“, „texas“ …) – und die
    App den Namen nicht inzwischen von sich aus kennt."""
    from .classify import known_tag
    if r["state"] != "learned":
        return r["state"] == "confirmed"
    return not known_tag(r["tag"]) and _decide(r["tag"], _evidence(r)[1], _llm(r))[0] == "learned"


def resolve(key: str) -> str:
    """Entscheidet über einen Kandidaten -> neuer Zustand."""
    from .. import debuglog as dbg
    from .. import store
    from .taxonomy import TAXONOMY

    with store._conn() as c:
        r = c.execute("SELECT * FROM genre_terms WHERE tag=?", (key,)).fetchone()
    if not r or r["state"] != "candidate":
        return r["state"] if r else "?"
    songs, cooc = _evidence(r)
    ans = _ask_llm(r["label"], cooc) or _llm(r)
    state, main, how = _decide(key, cooc, ans)
    sub = None
    if state == "learned" and ans and ans.get("parent"):
        p = normalize(str(ans["parent"]))
        sub = next((s for s in TAXONOMY.get(main, {}) if s != "_" and
                    (normalize(s) == p or p in [normalize(a) for a in TAXONOMY[main][s]])), None)
    with store._conn() as c:
        c.execute("UPDATE genre_terms SET state=?, main=?, sub=?, niche=?, how=?, llm=?, updated=? WHERE tag=? AND state='candidate'",
                  (state, main, sub, r["label"] if state == "learned" else None, how,
                   json.dumps(ans) if ans else None, time.time(), key))
    dbg.event("genre-lernen", f"„{r['label']}“ -> {state}", künstler=len(songs), mitlauf=cooc, llm=ans,
              ergebnis=f"{main}/{sub}" if main else None)
    if state == "learned":
        _refresh_index()
        reclassify(only_tag=key)
    return state


def recount() -> None:
    """Belege aus allen gespeicherten Songs neu zählen und neu entscheiden. Was der Nutzer bestätigt oder verworfen hat,
    bleibt, ebenso Belege für Songs, die nicht mehr im Speicher stehen. An den Songs selbst ändert sich hier nichts."""
    from .. import debuglog as dbg
    from .. import store
    from .classify import classify, known_tag, set_learned

    with store._conn() as c:
        rows = {r["tag"]: r for r in c.execute("SELECT * FROM genre_terms")}
    mine = {t for t, r in rows.items() if r["state"] in ("confirmed", "rejected")}
    found: dict[str, dict[str, tuple[str, Counter]]] = {}      # Begriff -> {Künstler: (ein Song, seine Hauptgenres)}
    labels: dict[str, str] = {}
    set_learned({t: _entry(r) for t, r in rows.items() if r["state"] == "confirmed"})
    try:                                                       # selbst Gelerntes ist kein Beleg für sich selbst
        for _, track, extra in store.tagged_songs():
            # ohne Titel: Bei „(DnB Mix)“ gehören die Tags zum Original, über Drum & Bass sagen sie nichts
            c = classify(track["tags"], extra.get("genre_hint"))
            song = song_key((track.get("artists") or [""])[0], track.get("title") or "")
            for key, tag in _unknown(song, track["tags"], c.unmatched).items():
                if key not in mine:
                    labels.setdefault(key, _label(tag))
                    found.setdefault(key, {}).setdefault(_artist(song), (song, Counter()))[1][c.genre or track.get("genre")] += 1
        new, now = [], time.time()
        for key, by_artist in found.items():
            r = rows.get(key)
            if r and len(_evidence(r)[0]) > len(by_artist):
                continue
            cooc = Counter(g for _, n in by_artist.values() if (g := n.most_common(1)[0][0]))
            state, main, how = _decide(key, cooc, _llm(r) if r else None)
            label, learned = r["label"] if r else labels[key], state == "learned"
            new.append((key, label, state, main, r["sub"] if learned and r and r["main"] == main else None,
                        label if learned else None, how, json.dumps([s for s, _ in by_artist.values()][-MAX_SONGS:]),
                        json.dumps(cooc), r["llm"] if r else None, r["updated"] if r and r["state"] == state else now))
        gone = [(t,) for t, r in rows.items() if t not in found and t not in mine and (not _evidence(r)[0] or known_tag(t))]
        with _lock, store._conn() as c:
            c.executemany("DELETE FROM genre_terms WHERE tag=? AND state NOT IN ('confirmed','rejected')", gone)
            c.executemany(_PUT, new)
    finally:
        _refresh_index()
    dbg.event("genre-lernen", "Belege neu gezählt", begriffe=len(new), gelernt=sum(n[2] == "learned" for n in new))


def upgrade() -> None:
    """Beim Start: Belege aus früheren Versionen (auch aus einer alten Sicherung) einmal durch neu gezählte ersetzen."""
    from .. import store
    with store._conn() as c:
        rows = c.execute("SELECT songs, cooc FROM genre_terms WHERE state IN ('candidate','learned')").fetchall()
    if any(json.loads(r["songs"] or "[]") and not _evidence(r)[0] for r in rows):
        recount()


# ------------------------------------------------------------------ Nutzer-Aktionen
def set_term(key: str, action: str, main: str | None = None, sub: str | None = None) -> None:
    """action: accept | reject | reset"""
    from .. import store
    key = normalize(key)
    with store._conn() as c:
        r = c.execute("SELECT label FROM genre_terms WHERE tag=?", (key,)).fetchone()
        label = r["label"] if r else _label(key)
        if action == "accept":
            if not main:
                raise ValueError("Hauptgenre fehlt")
            c.execute("""INSERT INTO genre_terms(tag,label,state,main,sub,niche,how,songs,cooc,updated)
                         VALUES(?,?,'confirmed',?,?,?,'manuell','[]','{}',?)
                         ON CONFLICT(tag) DO UPDATE SET state='confirmed', main=excluded.main, sub=excluded.sub,
                         niche=excluded.niche, how='manuell', updated=excluded.updated""",
                      (key, label, main, sub or None, label, time.time()))
        elif action == "reject":
            c.execute("UPDATE genre_terms SET state='rejected', main=NULL, sub=NULL, niche=NULL, how='manuell', updated=? "
                      "WHERE tag=?", (time.time(), key))
        elif action == "reset":
            c.execute("UPDATE genre_terms SET state='candidate', main=NULL, sub=NULL, niche=NULL, how=NULL, updated=? "
                      "WHERE tag=?", (time.time(), key))
        else:
            raise ValueError(action)
    _refresh_index()
    reclassify(only_tag=key)


def overview() -> dict:
    from .. import ai, store
    from .classify import known_tag
    with store._conn() as c:
        rows = c.execute("SELECT * FROM genre_terms ORDER BY updated DESC").fetchall()
    out = {"learned": [], "candidates": [], "rejected": []}
    for r in rows:
        songs, cooc = _evidence(r)
        kind = "learned" if _counts(r) else "rejected" if r["state"] == "rejected" else "candidates"
        if kind == "candidates" and known_tag(r["tag"]):
            continue
        out[kind].append({"tag": r["tag"], "label": r["label"], "state": "candidate" if kind == "candidates" else r["state"],
                          "main": r["main"], "sub": r["sub"], "how": r["how"], "cooc": cooc,
                          "artists": max(len(songs), sum(cooc.values())),      # gemerkt werden höchstens MAX_SONGS
                          "llm": _llm(r), "updated": r["updated"]})
    # was wie ein Genre klingt zuerst – darüber lohnt sich eine Entscheidung am ehesten
    out["candidates"].sort(key=lambda d: (not sounds_like_genre(d["tag"]), -d["artists"]))
    out["ai"] = ai.ready()[0]
    out["min_artists"] = MIN_ARTISTS if out["ai"] else MIN_ARTISTS_NO_LLM
    return out


# ------------------------------------------------------------------ Alte Einträge neu bestimmen
def reclassify(only_tag: str | None = None) -> dict:
    """Genre aller gespeicherten Songs aus ihren gespeicherten Tags neu berechnen (ohne Netz).
    Reihenfolge wie beim Erkennen: eigene Einordnung bzw. Gemeinschafts-Datenbank geht vor. Schätzungen per
    BPM/LLM bleiben, wenn die Tags weiterhin nichts hergeben.
    Der Knopf „Neu einordnen“ (ohne only_tag) prüft zuerst, was die App selbst gelernt hat. Er erfasst auch
    Playlist-Einträge ohne eigene Tags – die stehen im Song-Speicher – und den Song-Speicher selbst, und er entfernt
    Nischen, die keine mehr sind („Texas“). Nach dem Dazulernen (only_tag) bleibt all das, wie es ist: Die Bibliothek
    wird nur auf Knopfdruck neu eingeordnet."""
    with LIBRARY:
        return _reclassify(only_tag)


def _reclassify(only_tag: str | None) -> dict:
    from .. import debuglog as dbg
    from .. import genredb, store
    from .classify import known_niche

    if not only_tag:
        recount()
    own = genredb.own_index()
    origin = store.song_origins()        # Playlist-Einträge merken sich nicht, woher ihr Genre kam – der Song-Speicher schon
    moves, niches, songs = ({}, {}, []) if only_tag else _song_moves(own)

    def upd(track: dict, extra: dict | None) -> bool:
        tags = track.get("tags") or {}
        if only_tag and only_tag not in {normalize(t) for t in tags}:
            return False
        t = store.track_of(track)
        keys = genredb.keys_of(t.artists, t.title, t.isrc)
        if extra is None:
            extra = next((dict(origin[k]) for k in keys if k in origin), None)
        old = (t.genre, t.subgenre, t.niche)
        if genredb.apply(t, extra if extra is not None else {}, own):
            track["genre"], track["subgenre"], track["niche"] = t.genre, t.subgenre, t.niche
        elif tags:
            reapply(track, extra)
        elif new := next((moves[k][old[:2]] for k in keys if old[:2] in moves.get(k, ())), None):
            track["genre"], track["subgenre"], track["niche"] = new
        elif not t.genre:
            reapply(track, extra)       # keine Tags – aber vielleicht nennt der Titel das Genre
        if not only_tag and not known_niche(track.get("niche")):
            track["niche"] = next((niches[k][1] for k in keys if k in niches and niches[k][0] == track["genre"]), None)
        return (track.get("genre"), track.get("subgenre"), track.get("niche")) != old

    done: dict[str, bool] = {}           # Song -> geändert? (jeder zählt einmal, auch wenn er in mehreren Playlists steht)

    def run(track: dict, extra: dict | None) -> bool:
        hit = upd(track, extra)
        key = store.track_key(store.track_of(track))
        done[key] = done.get(key, False) or hit
        return hit

    for r in store.all_recognitions():
        if run(r["track"], r["extra"]):
            store.update_recognition(r["id"], r["track"], r["extra"])
    for e in store.all_entries():
        if run(e["track"], None):
            store.update_entry(e["id"], e["track"])
    store.update_song_genres(songs)
    changed, total = sum(done.values()), len(done)
    dbg.event("genre-lernen", "Neu bestimmt", tag=only_tag, geändert=changed, gesamt=total)
    return {"changed": changed, "total": total}


# Herkunft, die nie automatisch überschrieben wird. „soundcloud“: vom Künstler selbst angegeben. Nachrechnen lässt sich das
# nicht, denn seine Angabe darf die App nicht aufheben – nur das Ergebnis.
_FIXED = ("eigene Einordnung", "Gemeinschafts-Datenbank", "soundcloud")
# Herkunft, die nur eine Schätzung ist: aus dem Tempo, von der KI oder nach den übrigen Uploads des Künstlers bei SoundCloud
GUESSED = ("bpm", "llm_genre", "soundcloud_artist")


def _song_moves(own: dict[str, dict]) -> tuple[dict[str, dict], dict[str, tuple], list[tuple]]:
    """Song-Speicher neu berechnen -> (Umzüge und Nischen für Einträge ohne eigene Tags, Zeilen für
    store.update_song_genres). Umzüge: Schlüssel -> {bisheriges (Genre, Subgenre): neues samt Nische}. Ein Eintrag zieht
    nur mit, wenn er noch das Genre trägt, das die App bestimmt hatte – jedes andere stammt von Hand oder aus der
    KI-Prüfung und bleibt. Ändert sich nur die Nische, bleibt alles, wie es ist – außer es gibt die bisherige nicht mehr.
    Nischen: Schlüssel -> (Hauptgenre, Nische), als Ersatz für solche."""
    from .. import store
    from .classify import known_niche

    moves: dict[str, dict] = {}
    niches: dict[str, tuple] = {}
    rows = []
    for key, track, extra in store.stored_songs():
        dead = not known_niche(track.get("niche"))
        if key in own or not (v := _verdict(track, extra)):
            if dead:                     # Genre steht fest (von Hand, Tempo …) – nur die Nische fällt weg
                rows.append((track.get("genre"), track.get("subgenre"), None, extra.get("confidence"), extra.get("genre_source"), key))
            continue
        new, c = v
        if new[2]:
            niches[key] = (new[0], new[2])
        was = {(track.get("genre"), track.get("subgenre"))}
        if new[:2] not in was or dead:
            _put(track, extra, new, c)
            rows.append((*new, extra.get("confidence"), extra.get("genre_source"), key))
        if c.companion:                  # Song inzwischen frisch nachgeschlagen, der Eintrag heißt noch „Jungle“?
            was.add((c.genre, c.companion))
        for genre in was - {new[:2]}:
            moves.setdefault(key, {})[genre] = new
    return moves, niches, rows


def reapply(track: dict, extra: dict | None) -> bool:
    """Genre eines gespeicherten Songs aus Titel und Tags neu berechnen (offline). True = geändert.
    extra=None: Herkunft des bisherigen Genres unbekannt."""
    if not (v := _verdict(track, extra)) or v[0] == (track.get("genre"), track.get("subgenre"), track.get("niche")):
        return False
    _put(track, extra, *v)
    return True


def _verdict(track: dict, extra: dict | None):
    """Was Titel und Tags heute ergeben: ((Genre, Subgenre, Nische), Classification). None = das bisherige Genre gilt weiter."""
    from .classify import classify

    source = (extra or {}).get("genre_source")
    if source in _FIXED:
        return None
    # mit demselben Song-Genre der Dienste wie bei der Online-Bestimmung – sonst kippt das Ergebnis offline
    c = classify(track.get("tags") or {}, (extra or {}).get("genre_hint"), track.get("title"))
    if not c.genre and not c.niche:
        return None
    genre, sub, niche = track.get("genre"), c.subgenre, c.niche
    if c.confidence <= 0.2 and genre and (extra is None or source in GUESSED):
        return None    # nur grobe Tags -> bessere Schätzung (Tempo/LLM) bzw. Genre unbekannter Herkunft nicht überschreiben
    if not sub and (not c.genre or (genre == c.genre and (extra is None or source == "llm"))):
        sub = track.get("subgenre")   # Tags sagen nichts zum Subgenre -> vom LLM (oder unbekannt woher) bestimmtes behalten
    if niche and normalize(niche) in {normalize(a) for a in track.get("artists") or []}:
        niche = None                  # Künstlername als Tag ist kein Genre
    return (c.genre or genre, sub, niche), c


def _put(track: dict, extra: dict | None, new: tuple, c) -> None:
    track["genre"], track["subgenre"], track["niche"] = new
    if extra is not None and c.genre:
        extra["confidence"] = c.confidence
        if extra.get("genre_source") in (*GUESSED, None):
            extra["genre_source"] = "tags"
