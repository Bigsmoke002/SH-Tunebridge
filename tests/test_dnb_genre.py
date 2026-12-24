"""Drum & Bass: „Jungle“ nur mit deutlichem Hinweis. Das Tag „jungle“ steht bei Last.fm und MusicBrainz fast überall als
Beiwort neben „drum and bass“ – und „Neu einordnen“ muss das auch in der vorhandenen Bibliothek berichtigen, ohne
Einordnungen von Hand anzufassen."""
from dataclasses import asdict

import pytest

from tunebridge import genredb, store
from tunebridge.genres import learn
from tunebridge.genres.classify import classify
from tunebridge.models import Track

# Netsky – Rio und Pendulum – Tarantula: Tags, mit denen beide früher als Jungle galten
RIO = {"electronic": 160, "drum and bass": 100, "dance": 50, "elektro": 50, "house": 50, "jungle": 50, "liquid funk": 7.1,
       "dancefloor drum and bass": 2.4, "liquid drum and bass": 2.4}
TARANTULA = {"drum and bass": 100, "electronic": 80, "dance": 60, "breaks": 46.7, "breakbeat": 40, "jump-up": 40, "jungle": 40,
             "dancefloor drum and bass": 40, "elektro": 20, "ragga jungle": 20, "neurofunk": 4.3, "techstep": 4.3,
             "jump up": 3.6, "liquid drum and bass": 3.6}


# ------------------------------------------------------------------ Einordnen
@pytest.mark.parametrize("tags, hint, sub", [
    (RIO, "Electronic", "Liquid"),
    (TARANTULA, "Dance", "Jump Up"),
    ({"drum and bass": 100, "jungle": 60, "liquid funk": 40}, None, "Liquid"),
    ({"drum and bass": 100, "jungle": 80, "neurofunk": 30, "liquid funk": 10}, None, "Neurofunk"),
    ({"drum and bass": 70, "jungle": 70, "electronic": 70}, None, None),                 # gleich stark ist nicht deutlich
    ({"drum and bass": 100, "jungle": 50}, None, None),
    ({"drum and bass": 100, "jungle": 50, "neurofunk": 20, "jump up": 20}, None, None),   # Gleichstand: nicht raten
])
def test_jungle_as_side_word_does_not_count(tags, hint, sub):
    c = classify(tags, hint)
    assert (c.genre, c.subgenre) == ("Drum & Bass", sub) and c.companion == "Jungle"


@pytest.mark.parametrize("tags", [
    {"jungle": 100},
    {"jungle": 70, "electronic": 70, "drum and bass": 35, "dubwise": 8},                  # Congo Natty – Junglist
    {"jungle": 100, "drum and bass": 60, "liquid funk": 20},
    {"ragga jungle": 60, "drum and bass": 100},                                           # eindeutige Unterart
    {"junglist": 30, "drum and bass": 100},
    {"drum and bass": 100, "jungle": 60, "ragga jungle": 50},                             # zusammen stärker als „drum and bass“
])
def test_clear_jungle_stays_jungle(tags):
    c = classify(tags)
    assert (c.genre, c.subgenre, c.companion) == ("Drum & Bass", "Jungle", None)


def test_other_genres_do_not_change():
    assert classify({"dubstep": 100, "riddim": 30}).subgenre == "Riddim"                  # schwächer als das Hauptgenre – zählt
    assert classify({"drum and bass": 100, "liquid funk": 10}).subgenre == "Liquid"
    assert classify({"breakcore": 100, "jungle": 80, "drum and bass": 20}).genre == "Breakcore"
    assert classify({"house": 100, "deep house": 60, "jungle": 10}).subgenre == "Deep House"


# ------------------------------------------------------------------ „Neu einordnen“
def _song(tags, genre="Drum & Bass", sub="Jungle", title="Rio", source="tags", **kw):
    """Bekannter Song: Tags stehen nur im Song-Speicher, der Playlist-Eintrag hat keine."""
    t = Track(title, ["Netsky"], tags=dict(tags), genre=genre, subgenre=sub, **kw)
    store.song_put(genredb.keys_of(t.artists, t.title, t.isrc), asdict(t), {"genre_source": source, "genre_hint": "Electronic"})
    return t


def _add(playlist, genre="Drum & Bass", sub="Jungle", title="Rio", **kw):
    store.add_to_playlist(playlist, Track(title, ["Netsky"], genre=genre, subgenre=sub, **kw))


def _genre(playlist):
    t = store.playlist_entries(playlist)[0]["track"]
    return t["genre"], t["subgenre"]


def _stored(title="Rio"):
    return next(track for key, track, _ in store.tagged_songs() if key == f"netsky|{title.lower()}")


def test_button_reaches_playlist_entries_without_tags():
    _song(RIO)
    _add("Drum & Bass – Jungle")
    _add("Zweite Liste")
    assert learn.reclassify() == {"changed": 1, "total": 1}                               # derselbe Song in zwei Listen zählt einmal
    assert _genre("Drum & Bass – Jungle") == _genre("Zweite Liste") == ("Drum & Bass", "Liquid")
    e = store.playlist_entries("Drum & Bass – Jungle")[0]["track"]
    assert not e.get("tags") and [p.name for p in store.local_playlists()] == ["Drum & Bass – Jungle", "Zweite Liste"]
    assert _stored()["subgenre"] == "Liquid"                                              # daraus wählt „Mix erstellen“
    assert learn.reclassify()["changed"] == 0


def test_library_is_only_sorted_again_on_demand():
    """Nach dem Dazulernen eines Tags läuft das Neu-Bestimmen von selbst – dabei bleibt die Bibliothek unberührt."""
    _song(RIO)
    _add("Liste")
    assert learn.reclassify(only_tag="liquid funk")["changed"] == 0
    assert _genre("Liste") == ("Drum & Bass", "Jungle") and _stored()["subgenre"] == "Jungle"


@pytest.mark.parametrize("genre, sub", [("Techno", "Hardtekk"), ("Drum & Bass", "Neurofunk"), ("Drum & Bass", None)])
def test_other_genre_in_playlist_is_kept(genre, sub):
    """Weicht der Eintrag von dem ab, was die App bestimmt hat, stammt er von Hand oder aus der KI-Prüfung."""
    _song(RIO)
    _add("Liste", genre, sub)
    assert learn.reclassify()["changed"] == 0 and _genre("Liste") == (genre, sub)


def test_jungle_set_by_hand_is_kept():
    _song(RIO)
    _add("Liste")
    genredb.vote(["Netsky"], "Rio", None, "Drum & Bass", "Jungle", "korrektur")
    learn.reclassify()
    assert _genre("Liste") == ("Drum & Bass", "Jungle") and _stored()["subgenre"] == "Jungle"


@pytest.mark.parametrize("source", ["eigene Einordnung", "Gemeinschafts-Datenbank"])
def test_fixed_sources_are_kept(source):
    _song(RIO, source=source)
    _add("Liste")
    assert learn.reclassify()["changed"] == 0
    assert _genre("Liste") == ("Drum & Bass", "Jungle") and _stored()["subgenre"] == "Jungle"


def test_song_looked_up_again_meanwhile():
    """Ist der Song-Speicher schon neu bestimmt (Songs werden nach 30 Tagen aufgefrischt), trägt der Eintrag noch das alte Jungle."""
    _song(RIO, sub="Liquid")
    _add("Liste")
    assert learn.reclassify()["changed"] == 1 and _genre("Liste") == ("Drum & Bass", "Liquid")


def test_song_store_keeps_everything_but_the_genre():
    _song(RIO, album="Second Nature", cover="https://e-cdns-images.dzcdn.net/x.jpg")
    with store._conn() as c:
        c.execute("UPDATE songs SET ts=5, used=6, hits=7, extra=json_set(extra,'$.year',2012)")
    before = _stored()
    learn.reclassify()
    after = _stored()
    assert {k for k in before if before[k] != after[k]} == {"subgenre"} and after["tags"] == RIO
    with store._conn() as c:
        r = c.execute("SELECT ts, used, hits, extra FROM songs").fetchone()
    assert (r["ts"], r["used"], r["hits"]) == (5, 6, 7) and '"year":2012' in r["extra"] and "Electronic" in r["extra"]


def test_artist_name_is_no_niche():
    """Heißt der Künstler wie ein Genre, ist das Tag sein Name – und keine Änderung, die gemeldet werden müsste."""
    tags = {"house": 100, "deep house": 60, "organic house": 40}
    c = classify(tags)
    assert c.niche == "Organic House"
    t = {"title": "Lied", "artists": ["Organic House"], "tags": tags, "genre": c.genre, "subgenre": c.subgenre, "niche": None}
    assert not learn.reapply(t, {"genre_source": "tags"}) and t["niche"] is None


def test_only_the_niche_is_no_reason_to_touch_an_entry():
    tags = {"house": 100, "deep house": 60, "organic house": 40}
    c = classify(tags)
    assert c.niche
    _song(tags, c.genre, c.subgenre)
    _add("Liste", c.genre, c.subgenre)
    assert learn.reclassify()["changed"] == 0
    assert store.playlist_entries("Liste")[0]["track"]["niche"] is None and _stored()["niche"] is None
