"""„Genres neu bestimmen“ (auch automatisch nach dem Dazulernen) darf nichts Besseres überschreiben:
eigene Einordnungen, Gemeinschafts-Datenbank und Schätzungen per Tempo/KI."""
from dataclasses import asdict

from tunebridge import genredb, store
from tunebridge.genres import learn
from tunebridge.genres.classify import classify
from tunebridge.models import Track

HOUSE = {"house": 100.0, "deep house": 60.0}
COARSE = {"electronic": 100.0}                       # nur ein grober Sammelbegriff


def _entry(playlist: str) -> dict:
    return store.playlist_entries(playlist)[0]["track"]


def _genre(t) -> tuple:
    return (t["genre"], t["subgenre"]) if isinstance(t, dict) else (t.genre, t.subgenre)


def test_own_genre_survives_reclassify():
    t = Track("Lied", ["Wer"], tags=HOUSE, genre="Techno", subgenre="Hardtekk")
    genredb.vote(t.artists, t.title, None, "Techno", "Hardtekk", "korrektur")
    rid = store.add_recognition("test", "x", 1, t, {"genre_source": "eigene Einordnung"})
    store.add_to_playlist("Liste", t)
    learn.reclassify()
    assert _genre(store.get_recognition(rid)[0]) == ("Techno", "Hardtekk")
    assert _genre(_entry("Liste")) == ("Techno", "Hardtekk")


def test_marked_own_genre_survives_without_vote():
    """Aus einer zusammengeführten Sicherung kommt der Verlauf mit, die Tabelle der Einordnungen nicht."""
    t = asdict(Track("Lied", ["Wer"], tags=HOUSE, genre="Techno", subgenre="Hardtekk"))
    for source in ("eigene Einordnung", "Gemeinschafts-Datenbank"):
        assert not learn.reapply(t, {"genre_source": source})
        assert _genre(t) == ("Techno", "Hardtekk")


def test_own_genre_is_applied_to_older_playlist_entry():
    store.add_to_playlist("Liste", Track("Lied", ["Wer"], isrc="DEX1", tags=HOUSE, genre="House"))
    genredb.vote(["Wer"], "Lied", "dex1", "Techno", "Hardtekk", "korrektur")
    learn.reclassify()
    assert _genre(_entry("Liste")) == ("Techno", "Hardtekk")


def test_estimate_in_playlist_survives_coarse_tags():
    assert classify(COARSE).confidence <= 0.2 and classify(COARSE).genre
    t = Track("Lied", ["Wer"], tags=COARSE, genre="Drum & Bass", subgenre="Liquid")
    store.song_put(["wer|lied"], asdict(t), {"genre_source": "bpm"})
    store.add_to_playlist("bekannt", t)                                                  # Herkunft steht im Song-Speicher
    store.add_to_playlist("unbekannt", Track("Anderes", ["Wer"], tags=COARSE, genre="Drum & Bass", subgenre="Liquid"))
    learn.reclassify()
    assert _genre(_entry("bekannt")) == _genre(_entry("unbekannt")) == ("Drum & Bass", "Liquid")


def test_clear_tags_still_update_old_entries():
    """Der eigentliche Zweck bleibt: eindeutige Tags ordnen alte Einträge neu ein."""
    t = Track("Lied", ["Wer"], tags=HOUSE, genre="Pop")
    rid = store.add_recognition("test", "x", 1, t, {"genre_source": "tags"})
    store.add_to_playlist("Liste", t)
    learn.reclassify()
    want = classify(HOUSE).genre
    assert want != "Pop" and store.get_recognition(rid)[0].genre == want and _entry("Liste")["genre"] == want


def test_missing_subgenre_in_tags_keeps_known_one():
    t = asdict(Track("Lied", ["Wer"], tags={"techno": 100.0}, genre="Techno", subgenre="Hardtekk"))
    assert classify(t["tags"]).subgenre is None
    learn.reapply(t, None)
    assert _genre(t) == ("Techno", "Hardtekk")
