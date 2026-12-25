"""Tags einer Band, die nur so heißt wie der Künstler, bestimmen das Genre nicht – echte Bands behalten ihres (ohne Netz, ohne
echte Daten). Tag-Listen, an denen ein Name steht, stammen von echten Songs und Künstlern."""
import pytest
from test_genre_learn import _genres, _playlist
from test_service_names import online        # noqa: F401 – Fixture: Nachschlagen ohne Netz

from tunebridge import genredb, store
from tunebridge.genres import classify, learn
from tunebridge.genres.classify import _INDEX, normalize, set_learned
from tunebridge.genres.taxonomy import BAND_NEIGHBOURS, BAND_ONLY_INDIE, FAMILIES, ROCK_HYBRIDS
from tunebridge.models import Track

ROCK, INDIE, HARD = "Rock / Metal", "Indie / Alternative", "Hardstyle / Hardcore"
# Rebelion – Ghost Of Us: ein Hardstyle-Duo und eine Metal-Band
REBELION = {"dance": 60, "power metal": 50, "hardstyle": 40.5, "heavy metal": 33.5, "electronic": 20, "viking metal": 10, "german": 8,
            "epic metal": 3, "metal": 1.5, "heavy": 1, "germany": 0.5, "rac": 0.5}
PURGE = {"dance": 60, "powerviolence": 50, "deathcore": 43.5, "grindcore": 5.5, "metal": 2.5, "progressive metalcore": 1, "downtempo": 1,
         "beatdown deathcore": 0.5, "downtempo deathcore": 0.5}                               # Purge – Follow You
CELLDWELLER = {"electronic": 83.3, "industrial": 74, "trance": 70, "industrial rock": 46.5, "electronic rock": 41.5,
               "industrial metal": 36.5, "electro-industrial": 32, "rock": 28.3, "drum and bass": 24, "dubstep": 23.3,
               "experimental": 16, "alternative": 1.5, "metal": 0.5, "nu metal": 0.5}         # Celldweller – Birthright


@pytest.fixture(autouse=True)
def _nichts_gelernt():
    set_learned({})
    yield
    set_learned({})


def _genre(tags, hint=None):
    c = classify(tags, hint)
    return c.genre, c.subgenre


# ------------------------------------------------------------------ Gleichnamige Bands
@pytest.mark.parametrize("tags,hint,expected", [
    (REBELION, "Dance", (HARD, None)),
    # Kotori – Healing: Zur J-Rock-Band gehört auch „indie“
    ({"electronic": 60, "indie": 50, "j-rock": 33, "japan": 33, "trap": 16.5, "edm": 16.5, "weebstep": 5}, "Electronic",
     ("Trap / Future Bass", None)),
    # Coastal – Here We Go
    ({"dance": 60, "slowcore": 50, "drum and bass": 40, "post-rock": 34, "dream pop": 19.5, "shoegaze": 19.5, "ambient": 7.5}, "Dance",
     ("Drum & Bass", None)),
    # Hiraeth – Intercept: „post-rock“ und „idm“ gehören zur Band
    ({"dance": 60, "black metal": 50, "idm": 8, "metal": 8, "drum and bass": 4, "dnb": 4, "post-rock": 4, "liquid funk": 1.5}, "Dance",
     ("Drum & Bass", "Liquid")),
    # Alleviate, Dirty Workz – Drifting In The Dark
    ({"dance": 60, "metalcore": 50, "progressive metal": 9, "hardstyle": 2.5, "euphoric hardstyle": 1.5}, "Dance", (HARD, "Euphoric")),
    # Halberd – i need more sleep.
    ({"hip-hop/rap": 60, "thrash metal": 50, "death/doom metal": 32, "doom metal": 12, "beats": 6, "hip hop": 2.5}, "Hip-Hop/Rap",
     ("Hip-Hop", None)),
    # FATE – Escape My Mind: Hier nennt der Dienst selbst „Downtempo“
    ({"downtempo": 60, "hard rock": 50, "deathcore": 38, "heavy metal": 20.5, "punk": 17, "brutal death metal": 8, "aor": 5, "danish": 1.5},
     "Downtempo", ("Ambient / Chill", "Downtempo / Chillout")),
    # Mannequin – Bad Love: „hardcore“ neben „emo“ verrät die Visual-Kei-Band, obwohl „post-punk“ überwiegt
    ({"dance": 60, "post-punk": 50, "visual kei": 43, "electroclash": 40, "witch house": 40, "darkwave": 24, "japanese": 20, "hardcore": 8.5,
      "emo": 8.5, "punk": 1.5}, "Dance", ("Electronic", "Electroclash")),
    # We're Wolves – Darkest Hour V2 (NO-VA Remix): Die Band gibt es, der Remix ist trotzdem kein Metalcore
    ({"dubstep": 60, "post-hardcore": 50, "metalcore": 50, "alternative metal": 8.5, "emo": 8.5}, "Dubstep", ("Dubstep", None)),
])
def test_band_with_the_same_name_does_not_decide(tags, hint, expected):
    c = classify(tags, hint)
    assert (c.genre, c.subgenre) == expected and c.confidence > 0.8
    assert c.niche is None                                            # auch keine Nische der Band („Rock Against Communism“)


@pytest.mark.parametrize("tags,hint", [
    (PURGE, "Dance"),                                                 # „downtempo“ meint hier Deathcore
    # Lama, XIMFNY – Eternity
    ({"dance": 60, "punk": 50, "ukrainian": 45.5, "edm": 40, "hardcore punk": 22.5, "pop-rock": 6, "pop": 5, "synthpop": 1}, "Dance"),
    # NITEMARE – FLEX
    ({"dance": 60, "j-rock": 50, "visual kei": 36.5, "japanese": 21.5, "heavy metal": 17.5, "jrock": 4.5, "anime": 2}, "Dance"),
    # FRAXURE – Crowd Go: „bass“ allein ergäbe gar kein Genre
    ({"bass": 60, "hard rock": 50, "heavy metal": 50, "british": 33, "idm": 33, "glitch": 16.5}, "Bass"),
    # Tabarnak – Abyssal
    ({"electronic": 60, "punk": 50, "rock": 50, "israeli": 33, "punk rock": 33, "hardcore punk": 16.5}, "Electronic"),
])
def test_rest_of_such_a_list_does_not_decide_either(tags, hint):
    c = classify(tags, hint)
    assert (c.genre, c.subgenre, c.niche, c.confidence) == ("Electronic", None, None, 0.2)    # unsicher: Es wird weiter nachgeschlagen


def test_rapper_with_the_name_of_a_death_metal_band():
    """CORPSE: Die Liste führt fast nur die schwedische Band, „trap metal“ und „rap“ gehören zum Rapper."""
    corpse = {"death metal": 50, "grindcore": 14, "old school death metal": 9, "swedish death metal": 3.5, "trap metal": 1, "thrash metal": 1,
              "swedish": 0.5, "deathgrind": 0.5, "rap": 0.5, "trap": 0.5}
    assert _genre({"hip-hop/rap": 60, **corpse}, "Hip-Hop/Rap") == ("Hip-Hop", "Trap Metal")
    assert _genre({"metal": 60, **corpse}, "Metal")[0] == ROCK        # die Band selbst


def test_genre_that_wins_anyway_stays_and_is_more_certain():
    # Hiraeth – Our Love: DnB stand schon fest, die Black-Metal-Band drückte nur die Sicherheit
    c = classify({"drum and bass": 74, "electronic": 70, "dance": 60, "black metal": 50, "idm": 8, "metal": 8, "liquid funk": 1.5}, "Dance")
    assert (c.genre, c.subgenre) == ("Drum & Bass", "Liquid") and c.confidence > 0.85
    # Kina – Can We Kiss Forever?: „lo-fi“ passt nicht zur Familie des Dienstes und bleibt trotzdem
    assert _genre({"electronic": 160, "lo-fi": 70, "pop": 70, "hardcore": 50, "italian hardcore": 29, "punk": 14.5}, "Electronic") \
        == ("Ambient / Chill", "Lo-Fi")


# ------------------------------------------------------------------ Echte Bands und Künstler bleiben
@pytest.mark.parametrize("tags,hint,expected", [
    (CELLDWELLER, "Electronic", (ROCK, "Electronic Rock")),
    # Celldweller – Eon: „rock“ überwiegt, verrät aber nichts
    ({"electronic": 130, "industrial": 120, "rock": 75, "electronic rock": 71.5, "alternative rock": 70, "industrial rock": 46.5,
      "industrial metal": 36.5, "electro-industrial": 32, "drum and bass": 24, "experimental": 16, "metal": 0.5}, "Electronic",
     (ROCK, "Electronic Rock")),
    # shYbeast – no 1 else
    ({"dance": 60, "american": 50, "electronicore": 50}, "Dance", (ROCK, "Metal")),
    # Ichika Nito – i miss you: „metal“ steht hier neben „math rock“
    ({"r&b/soul": 60, "math rock": 52, "instrumental": 50, "progressive rock": 40.5, "metal": 40, "guitar": 32}, "R&B/Soul",
     (ROCK, "Math Rock")),
    # STEPHEN – Crossfire: ein Hauch „hard rock“ neben „indie“ macht keine Hardrock-Band
    ({"electronic": 60, "all": 50, "indie": 28, "rock": 8.5, "indie rock": 4, "usa": 4, "pop": 1, "hard rock": 0.5}, "Electronic",
     (INDIE, None)),
    # Vallis Alps – Thru
    ({"electronic": 60, "dream pop": 50, "indie": 33.5, "chillwave": 14, "indie pop": 4, "downtempo": 2, "pop": 2}, "Electronic",
     (INDIE, "Shoegaze / Dream Pop")),
    # Yungblud – 11 Minutes
    ({"rock": 104, "alternative rock": 78.5, "indie rock": 70, "indie pop": 70, "pop": 70, "electronic": 60, "rap rock": 40, "pop punk": 7.5},
     "Electronic", (INDIE, None)),
    # The Temper Trap – Sweet Disposition (Blazy & Sighter Remix)
    ({"indie rock": 84, "trance": 60, "indie": 50, "alternative": 41.5, "rock": 28.5, "alternative dance": 20, "new wave": 20}, "Trance",
     (INDIE, "Alternative Dance")),
])
def test_real_bands_stay(tags, hint, expected):
    assert _genre(tags, hint) == expected


@pytest.mark.parametrize("hint", ["Metal", "Rock", "Alternative", "Pop", None, "Weltweit"])
def test_only_a_service_that_names_another_direction_counts(hint):
    """Sagt der Dienst selbst Rock, Pop (auch Bands stehen dort) oder nichts Brauchbares, bleibt die Band die Band."""
    assert _genre({k: v for k, v in REBELION.items() if k not in ("dance", "hardstyle")}, hint) == (ROCK, "Metal")


def test_listeners_of_the_song_know_better():
    """So nennen die Hörer genau diesen Song, nicht nur den Künstler."""
    assert _genre({"dance": 60, "thrash metal": 100, "power metal": 50, "house": 2}, "Dance") == (ROCK, "Metal")
    assert _genre({"dance": 60, "rock": 100, "metalcore": 50}, "Dance") == (ROCK, "Metal")      # dann stimmen auch die Künstler-Tags


def test_names_exist():
    """Ein Tippfehler in den Listen fiele sonst nicht auf."""
    names = {(v[0], normalize(x)) for k, v in _INDEX.items() for x in (k, v[1], v[2]) if x}
    assert {(ROCK, normalize(n)) for n in ROCK_HYBRIDS} <= names and {(INDIE, normalize(n)) for n in BAND_ONLY_INDIE} <= names
    assert BAND_NEIGHBOURS <= FAMILIES["Electronic"]


# ------------------------------------------------------------------ Beim Nachschlagen und beim Knopf „Neu einordnen“
def test_lookup_drops_the_whole_list(online):        # noqa: F811
    rebelion = {"power metal": 100, "heavy metal": 67, "viking metal": 20, "german": 16, "epic metal": 6, "metal": 3, "rac": 1, "hardstyle": 1}
    for artist_genres in ([], ["Dance", "Rock"]):                     # Deezer führt beide auf einer Künstlerseite
        track, extra, _ = online("Dance", rebelion, artist_genres=artist_genres)
        assert track.genre == HARD and extra["confidence"] > 0.2
        assert not {"power metal", "metal", "rac"} & track.tags.keys() and "german" in track.tags
    assert online("Rock", rebelion)[0].genre == ROCK                  # die Band selbst


def test_lookup_asks_on_when_nothing_is_left(online):        # noqa: F811
    purge = {"powerviolence": 100, "deathcore": 87, "grindcore": 11, "metal": 5, "downtempo": 2, "heavy": 1}
    track, _, asked = online("Dance", purge, deezer=["Electro", "Dubstep"], artist_genres=["Electro", "Rock"])
    assert track.genre == "Dubstep" and "MusicBrainz" in asked        # bisher stand hier „Powerviolence“
    assert online("Dance", purge)[1]["confidence"] == 0.2


def test_lookup_checks_the_list_before_sorting_it_out(online):        # noqa: F811
    """Lumen – amnesia: „punk rock“ passte nicht zu Deezers „Pop“ und fiel weg, „alternative“ blieb übrig und entschied."""
    lumen = {"alternative": 100, "punk rock": 74, "russian rock": 48, "rock": 43, "russian": 20, "alternative rock": 6, "punk": 3}
    track, extra, _ = online("Electronic", lumen, artist_genres=["Pop", "Electro"])
    assert (track.genre, extra["confidence"]) == ("Electronic", 0.2) and "alternative" not in track.tags
    assert extra["namesake"] and not online("Electronic", {"dubstep": 100})[1]["namesake"]


def test_lookup_keeps_tags_of_the_artist(online):        # noqa: F811
    vallis_alps = {"dream pop": 100, "indie": 67, "electronic": 36, "chillwave": 28, "indie pop": 8, "pop": 4}
    track, *_ = online("Electronic", vallis_alps, artist_genres=["Electro", "Alternative"])
    assert track.genre == INDIE and vallis_alps.keys() <= track.tags.keys()


def test_button_corrects_stored_songs_only_on_click():
    songs = [("Rebelion", "Eins", REBELION, "Dance"), ("Rebelion", "Zwei", REBELION, "Dance"), ("Celldweller", "Drei", CELLDWELLER, "Electronic")]
    for artist, title, tags, hint in songs:
        store.song_put([learn.song_key(artist, title)], Track(title, [artist], tags=tags, genre=ROCK, subgenre="Metal").__dict__,
                       {"genre_source": "tags", "genre_hint": hint})
    genredb.vote(["Rebelion"], "Zwei", None, ROCK, "Metal", "korrektur")
    _playlist(*(Track(title, [artist], genre=ROCK, subgenre="Metal") for artist, title, *_ in songs))
    learn.upgrade()
    assert [g[:2] for g in _genres()] == [(ROCK, "Metal")] * 3        # ohne Klick bleibt alles
    learn.reclassify()
    assert [g[:2] for g in _genres()] == [(HARD, None), (ROCK, "Metal"), (ROCK, "Electronic Rock")]    # von Hand festgelegt bleibt
    assert learn.reclassify()["changed"] == 0
