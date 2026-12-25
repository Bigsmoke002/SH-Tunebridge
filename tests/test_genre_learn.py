"""Selbst Dazulernen: Nur Genres werden zu Genres – nicht „deezer“, „texas“ oder „drake“ (ohne Netz, ohne echte Daten)."""
import json
from types import SimpleNamespace

import pytest

from tunebridge import genredb, store
from tunebridge.genres import classify, learn
from tunebridge.genres.classify import set_learned
from tunebridge.models import Track


@pytest.fixture(autouse=True)
def _lernen(monkeypatch):
    monkeypatch.setattr(learn, "_ask_llm", lambda label, cooc: None)          # KI aus
    monkeypatch.setattr(learn, "threading", SimpleNamespace(                  # Entscheidung sofort statt im Hintergrund
        Thread=lambda target, args, daemon: SimpleNamespace(start=lambda: target(*args))))
    set_learned({})
    yield
    set_learned({})


def _see(tag, artists, genre="Hip-Hop", title="Lied"):
    for a in artists:
        learn.observe(learn.song_key(a, title), {tag: 60}, genre, [tag])


def _row(tag):
    with store._conn() as c:
        return c.execute("SELECT * FROM genre_terms WHERE tag=?", (tag,)).fetchone()


def _old_row(tag, label, main, state="learned", how="auto", songs=("DEABC2400001", "DEABC2400002", "DEABC2400003", "DEABC2400004")):
    """So stand es bis v0.14.0 in der Datenbank: vier Songs, nur als ISRC."""
    with store._conn() as c:
        c.execute("INSERT INTO genre_terms(tag,label,state,main,niche,how,songs,cooc,updated) VALUES(?,?,?,?,?,?,?,?,1)",
                  (tag, label, state, main, label, how, json.dumps(songs), json.dumps({main: len(songs)})))


def _song(artist, title, tags, genre=None, sub=None, niche=None, isrc=None, source="tags"):
    t = Track(title, [artist], isrc=isrc, tags=tags, genre=genre, subgenre=sub, niche=niche)
    store.song_put([k for k in (isrc, learn.song_key(artist, title)) if k], t.__dict__, {"genre_source": source})
    return t


ARTISTS = [f"Künstler {n}" for n in "abcdefghij"]


# ------------------------------------------------------------------ Was wird gelernt?
@pytest.mark.parametrize("tag", [
    "deezer", "fixme", "billboard hot 100", "karaoke", "film composer", "soundtrack composer", "skull on cover", "texas",
    "music for car", "misleading title", "rap musicians", "pop star", "queen of pop", "women in rock", "drama", "crap"])
def test_no_genre_is_never_learned_on_its_own(tag):
    _see(tag, ARTISTS)                                       # zehn Künstler, alle Hip-Hop – trotzdem kein Genre
    assert _row(tag)["state"] == "candidate"
    c = classify({tag: 100})
    assert (c.genre, c.niche) == (None, None)
    assert [d["tag"] for d in learn.overview()["candidates"]] == [tag]        # der Nutzer kann entscheiden


@pytest.mark.parametrize("tag", ["belarus", "united states", "south korea", "bosnia and herzegovina", "iranian", "england",
                                 "northern ireland", "chile", "palestine", "colombian", "dominican republic"])
def test_countries_are_not_even_observed(tag):
    _see(tag, ARTISTS)
    assert _row(tag) is None


@pytest.mark.parametrize("tag", ["chill house", "chill trap", "trapmetal", "glorpstep", "contemporary rap", "blubbcore"])
def test_genres_are_still_learned(tag):
    _see(tag, ARTISTS[:3])
    assert _row(tag)["state"] == "candidate"                 # drei Künstler reichen ohne KI nicht
    _see(tag, ARTISTS[3:4])
    assert _row(tag)["state"] == "learned" and classify({tag: 60}).genre == "Hip-Hop"


def test_songs_of_one_artist_count_once():
    for i in range(12):
        _see("glorpwave", ["Solo", "Solo & Gast", "SOLO feat. Wer"], title=f"Lied {i}")
    assert _row("glorpwave")["state"] == "candidate"
    assert learn.overview()["candidates"][0] | {"updated": 0} == {
        "tag": "glorpwave", "label": "Glorpwave", "state": "candidate", "main": None, "sub": None, "how": None,
        "artists": 1, "cooc": {"Hip-Hop": 1}, "llm": None, "updated": 0}


def test_artists_must_agree():
    _see("glorpwave", ARTISTS[:3], "House")
    _see("glorpwave", ARTISTS[3:5], "Techno")
    assert _row("glorpwave")["state"] == "candidate"
    _see("glorpwave", ARTISTS[5:], "House")                  # 8 von 10
    assert _row("glorpwave")["state"] == "learned" and _row("glorpwave")["main"] == "House"


def test_recognising_a_song_remembers_artist_and_title(monkeypatch):
    """Früher stand dort die ISRC – daran war nicht zu erkennen, dass zehn Songs vom selben Künstler stammen."""
    from tunebridge import enrich, links
    from tunebridge.recognize.engines import Recognition
    monkeypatch.setenv("LASTFM_API_KEY", "")
    monkeypatch.setattr(links, "itunes_song", lambda t: None)
    for name, answer in (("deezer", {}), ("deezer_genres", []), ("deezer_artist_genres", []), ("llm_genre", None),
                         ("mb_tags", {"house": 80, "glorpwave": 40, "solo": 30})):
        monkeypatch.setattr(enrich, name, lambda *a, _answer=answer, **k: _answer)
    monkeypatch.setattr(enrich, "llm_subgenre", lambda *a, **k: None)
    for i, artist in enumerate(["Solo", "Solo & Gast", "Andere"]):
        t, _ = enrich._enrich_online(Recognition(engine="shazam", title=f"Lied {i}", artists=[artist], isrc=f"DEABC240000{i}"))
        assert t.genre == "House"
    assert json.loads(_row("glorpwave")["songs"]) == ["solo|lied 0", "andere|lied 2"]
    assert json.loads(_row("solo")["songs"]) == ["andere|lied 2"]             # der eigene Name ist kein Hinweis


def test_more_artists_than_remembered():
    _see("deezer", [f"Künstler {a}{b}" for a in "abcde" for b in "fghijkl"])
    assert len(json.loads(_row("deezer")["songs"])) == learn.MAX_SONGS
    assert learn.overview()["candidates"][0]["artists"] == 35


def test_artist_names_are_no_genres():
    _see("travis scott", ["Travis Scott", "Travis Scott & Drake"])
    assert _row("travis scott") is None                      # der eigene Name am eigenen Song
    _song("Daft Punk", "Around the World", {"french house": 100}, "House")
    _see("daft punk", ARTISTS, "House")                      # klingt wie ein Genre, ist aber ein Künstler der Bibliothek
    assert _row("daft punk")["state"] == "candidate"
    learn.set_term("daft punk", "accept", "House")           # der Nutzer hat das letzte Wort
    assert classify({"daft punk": 60}).genre == "House"


def test_ai_replaces_the_sound_of_the_name(monkeypatch):
    from tunebridge import ai
    says = {"is_genre": True, "family": "Hip-Hop", "parent": None}
    for on, artists in ((False, 4), (True, 3)):              # die Oberfläche nennt die Regel, die gerade gilt
        monkeypatch.setattr(ai, "ready", lambda provider=None, _on=on: (_on, ""))
        assert (learn.overview()["ai"], learn.overview()["min_artists"]) == (on, artists)
    monkeypatch.setattr(learn, "_ask_llm", lambda label, cooc: says)
    _see("krushklub", ARTISTS[:2])
    assert _row("krushklub")["state"] == "candidate"
    _see("krushklub", ARTISTS[2:3])
    assert _row("krushklub")["state"] == "learned"
    _song("Trill Sammy", "Lied", {"rap": 50}, "Hip-Hop")
    _see("trill sammy", ARTISTS)                             # auch mit KI: ein Künstlername ist kein Genre
    assert _row("trill sammy")["state"] == "candidate"
    monkeypatch.setattr(learn, "_ask_llm", lambda label, cooc: {"is_genre": False, "family": None, "parent": None})
    _see("glorpwave", ARTISTS[:3])
    assert _row("glorpwave")["state"] == "rejected"


def test_self_learned_does_not_outvote_a_known_genre():
    _see("chill house", ARTISTS[:4], "House")
    tags = {"dubstep": 60, "house": 50, "chill house": 16}   # Jessica Audiffred – Monii
    assert classify(tags).genre == "Dubstep"
    assert classify({"dance": 60, "chill house": 16}).genre == "House"        # hilft, wo sonst nichts passt
    learn.set_term("chill house", "accept", "House")         # vom Nutzer zugeordnet: zählt voll
    assert classify(tags).genre == "House"


@pytest.mark.parametrize("tag,expected", [
    ("trench", ("Dubstep", "Riddim", "Trench")), ("vomitstep", ("Dubstep", None, "Vomitstep")),
    ("gorestep", ("Dubstep", None, "Gorestep")), ("trapstep", ("Dubstep", None, "Trapstep"))])
def test_small_styles_are_known(tag, expected):
    c = classify({tag: 60})
    assert (c.genre, c.subgenre, c.niche) == expected and not c.unmatched


# ------------------------------------------------------------------ Was frühere Versionen gelernt haben
def test_old_nonsense_stops_counting_at_once():
    _old_row("deezer", "Deezer", "Drum & Bass")
    _old_row("chill house", "Chill House", "House")          # echt, aber noch nicht neu belegt
    set_learned(learn.learned_index())
    assert classify({"deezer": 100}).genre is None
    assert learn.overview()["learned"] == [] and len(learn.overview()["candidates"]) == 2


def test_upgrade_recounts_from_saved_songs_and_touches_no_song():
    _old_row("deezer", "Deezer", "Drum & Bass")
    _old_row("chill house", "Chill House", "House")
    _old_row("solowave", "Solowave", "House")
    _old_row("verschwunden", "Verschwunden", "House", "candidate", None)
    for i, a in enumerate(ARTISTS[:5]):
        _song(a, "Lied", {"house": 80, "chill house": 40, "deezer": 30}, "House", niche="Deezer", isrc=f"DEABC240000{i}")
        _song("Solo", f"Lied {i}", {"house": 80, "solowave": 40}, "House")
    store.add_to_playlist("Liste", Track("Lied", [ARTISTS[0]], genre="House", niche="Deezer"))
    before = [dict(r) for r in _all("songs")], store.all_entries()
    learn.upgrade()
    o = learn.overview()
    assert [(d["tag"], d["main"], d["artists"]) for d in o["learned"]] == [("chill house", "House", 5)]
    assert {d["tag"]: d["artists"] for d in o["candidates"]} == {"solowave": 1, "deezer": 5}      # ohne Beleg fällt es weg
    assert ([dict(r) for r in _all("songs")], store.all_entries()) == before
    rows = [dict(r) for r in _all("genre_terms")]
    learn.upgrade()                                          # nur einmal nötig
    assert [dict(r) for r in _all("genre_terms")] == rows


def _all(table):
    with store._conn() as c:
        return c.execute(f"SELECT * FROM {table} ORDER BY 1").fetchall()


def test_decisions_of_the_user_survive():
    _old_row("deezer", "Deezer", "House", "confirmed", "manuell", songs=())
    _old_row("chill house", "Chill House", None, "rejected", "manuell")
    before = [dict(r) for r in _all("genre_terms")]
    for a in ARTISTS:
        _song(a, "Lied", {"house": 80, "chill house": 40, "deezer": 30}, "House")
    learn.recount()
    learn.reclassify()
    _see("deezer", ARTISTS, "Techno")
    _see("chill house", ARTISTS, "House")
    assert [dict(r) for r in _all("genre_terms")] == before
    assert classify({"deezer": 100}).genre == "House" and classify({"chill house": 100}).genre is None


def test_decision_during_recount_wins(monkeypatch):
    for a in ARTISTS:
        _song(a, "Lied", {"house": 80, "chill house": 40, "glorpwave": 40}, "House")
    learn.recount()
    songs = store.tagged_songs

    def slow():                                              # der Nutzer klickt, während gezählt wird
        yield from songs()
        with store._conn() as c:
            c.execute("UPDATE genre_terms SET state='rejected', main=NULL, niche=NULL, how='manuell' WHERE tag='chill house'")
    monkeypatch.setattr(store, "tagged_songs", slow)
    learn.recount()
    assert _row("chill house")["state"] == "rejected" and _row("glorpwave")["state"] == "learned"


def test_recount_keeps_proof_for_songs_no_longer_saved():
    _see("glorpwave", ARTISTS[:4])
    assert _row("glorpwave")["state"] == "learned"
    learn.recount()                                          # Song-Speicher ist leer
    assert _row("glorpwave")["state"] == "learned" and classify({"glorpwave": 60}).genre == "Hip-Hop"


# ------------------------------------------------------------------ „Neu einordnen“ räumt auf
def test_names_known_by_now_are_no_longer_candidates():
    """„R&B/Soul“, „Deutsch-Rap“: früher beobachtet oder gelernt, inzwischen kennt die App sie von sich aus."""
    proof = (json.dumps([learn.song_key(a, "Lied") for a in ARTISTS]), json.dumps({"House": 10}), None, 1)   # genug zum Lernen
    with store._conn() as c:
        c.execute(learn._PUT, ("soundtracks", "Soundtracks", "candidate", None, None, None, None, *proof))
        c.execute(learn._PUT, ("deutsch rap", "Deutsch-rap", "learned", "House", None, "Deutsch-rap", "auto", *proof))
        c.execute(learn._PUT, ("chill rap", "Chill Rap", "learned", "House", None, "Chill Rap", "auto", *proof))
    _old_row("r and b soul", "R&b/soul", "R&B / Soul", state="candidate")
    o = learn.overview()
    assert [d["label"] for d in o["learned"]] == ["Chill Rap"] and o["candidates"] == []
    set_learned(learn.learned_index())
    assert (classify({"deutsch-rap": 60}).genre, classify({"chill rap": 60}).genre) == ("Hip-Hop", "House")
    learn.recount()
    assert [bool(_row(t)) for t in ("chill rap", "r and b soul", "deutsch rap", "soundtracks")] == [True, False, False, False]


def test_own_assignment_of_a_known_name_counts():
    learn.set_term("hip hop rap", "accept", "Phonk")
    learn.set_term("soundtracks", "accept", "House")
    assert classify({"hip-hop/rap": 60}).genre == "Phonk" and classify({"soundtracks": 60}).genre == "House"
    learn.recount()
    assert _row("soundtracks")["state"] == "confirmed" and len(learn.overview()["learned"]) == 2


def _playlist(*tracks):
    for t in tracks:
        store.add_to_playlist("Liste", t)


def _genres():
    return [(e["track"]["genre"], e["track"]["subgenre"], e["track"]["niche"]) for e in store.all_entries()]


def test_button_removes_dead_niches_only():
    _old_row("texas", "Texas", "Dubstep")
    _song("Riot Ten", "Eins", {"dubstep": 100, "texas": 60, "trapstep": 10}, "Dubstep", niche="Texas")
    _song("Riot Ten", "Zwei", {"dubstep": 100, "texas": 60}, "Dubstep", niche="Texas")
    _song("Netsky", "Drei", {"drum and bass": 100, "liquid funk": 50}, "Drum & Bass", "Liquid")
    _playlist(Track("Eins", ["Riot Ten"], genre="Dubstep", niche="Texas"), Track("Zwei", ["Riot Ten"], genre="Dubstep", niche="Texas"),
              Track("Vier", ["Unbekannt"], genre="Pop", niche="Texas"),                 # steht nicht im Song-Speicher
              Track("Drei", ["Netsky"], genre="Drum & Bass", subgenre="Liquid", niche="Uplifting Trance"))
    learn.upgrade()
    learn.set_term("glorpwave", "accept", "House")                                      # Dazulernen räumt nicht auf …
    assert [n for *_, n in _genres()] == ["Texas", "Texas", "Texas", "Uplifting Trance"]
    assert learn.reclassify()["changed"] == 3                                           # … nur der Knopf
    assert _genres() == [("Dubstep", None, "Trapstep"), ("Dubstep", None, None), ("Pop", None, None),
                        ("Drum & Bass", "Liquid", "Uplifting Trance")]                  # Nische aus dem Katalog bleibt
    assert {json.loads(r["track"])["niche"] for r in _all("songs")} == {"Trapstep", None}
    assert learn.reclassify()["changed"] == 0


def test_own_genre_keeps_its_place():
    _old_row("texas", "Texas", "Dubstep")
    genredb.vote(["Riot Ten"], "Eins", None, "House", "Bass House", "korrektur")
    _song("Riot Ten", "Eins", {"dubstep": 100, "texas": 60, "trapstep": 10}, "House", "Bass House", "Texas", source="eigene Einordnung")
    _playlist(Track("Eins", ["Riot Ten"], genre="House", subgenre="Bass House", niche="Texas"))
    learn.reclassify()
    assert _genres() == [("House", "Bass House", None)]       # nur die Nische geht, „Trapstep“ passt nicht zu House
    t = json.loads(_all("songs")[0]["track"])
    assert (t["genre"], t["subgenre"], t["niche"]) == ("House", "Bass House", None)


def test_button_removes_the_radio_format():
    tags = {"hip-hop/rap": 60, "hip-hop": 50, "trap rap": 20}
    _song("Rapper", "Eins", tags, "Hip-Hop", "Trap Rap", "Urban Contemporary")
    _playlist(Track("Eins", ["Rapper"], genre="Hip-Hop", subgenre="Trap Rap", niche="Urban Contemporary"))
    learn.upgrade()
    assert _genres() == [("Hip-Hop", "Trap Rap", "Urban Contemporary")]                 # ohne Klick bleibt alles
    assert learn.reclassify()["changed"] == 1 and _genres() == [("Hip-Hop", "Trap Rap", None)]
    assert learn.reclassify()["changed"] == 0


def test_button_corrects_ultra_slowed_songs():
    title, tags = "Glory (Ultra Slowed)", {"ultra": 80.0, "electronic": 60.0, "polish": 50.0, "phonk": 12.5, "brazilian phonk": 8.5}
    _song("Ogryzek", title, tags, "Rock / Metal", "Punk Music", "Ultra")
    _playlist(Track(title, ["Ogryzek"], genre="Rock / Metal", subgenre="Punk Music", niche="Ultra"))
    learn.upgrade()
    assert _genres() == [("Rock / Metal", "Punk Music", "Ultra")]                       # ohne Klick bleibt alles
    assert learn.reclassify()["changed"] == 1 and _genres() == [("Phonk", "Brazilian Phonk", None)]
    assert learn.reclassify()["changed"] == 0


def test_niche_the_user_confirmed_stays():
    learn.set_term("texas", "accept", "Dubstep")
    _playlist(Track("Eins", ["Riot Ten"], genre="Dubstep", niche="Texas"))
    learn.reclassify()
    assert _genres() == [("Dubstep", None, "Texas")]
