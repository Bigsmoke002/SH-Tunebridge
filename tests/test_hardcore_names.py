"""„hardcore“ heißt bei Last.fm meistens Hardcore-Punk und zählt nur mit Rückhalt als Hardstyle / Hardcore (ohne Netz, ohne echte
Daten). Die Tag-Listen stammen von echten Songs und Künstlern."""
import pytest
from test_genre_learn import _genres, _playlist
from test_service_names import online        # noqa: F401 – Fixture: Nachschlagen ohne Netz

from tunebridge import genredb, store
from tunebridge.enrich import title_tags
from tunebridge.genres import classify, learn
from tunebridge.genres.classify import service_main, set_learned
from tunebridge.models import Track

HARD = "Hardstyle / Hardcore"
SOUL_DEALER = {"dance": 60, "hardcore": 12, "stoner": 1, "polish": 1, "riddim": 1}        # Muerte – SOUL DEALER


@pytest.fixture(autouse=True)
def _nichts_gelernt():
    set_learned({})
    yield
    set_learned({})


def _genre(tags, hint=None):
    c = classify(tags, hint)
    return c.genre, c.subgenre


# ------------------------------------------------------------------ Ohne Rückhalt entscheidet der Rest
@pytest.mark.parametrize("tags,hint,expected", [
    (SOUL_DEALER, "Dance", ("Dubstep", "Riddim")),
    # Primate – Formwave
    ({"electronic": 60, "hardcore": 35, "drum and bass": 0.5}, "Electronic", ("Drum & Bass", None)),
    # Terror, Obi Franky – Feels The Same
    ({"jungle/drum'n'bass": 60, "hardcore": 50, "american": 0.5}, "Jungle/Drum'n'Bass", ("Drum & Bass", None)),
    # Jaded, Scrufizzer – Big Round & Juicy
    ({"dance": 60, "hardcore": 28, "electronic": 8, "deep house": 4, "house": 0.5}, "Dance", ("House", "Deep House")),
    # MoshTekk – Hoffnung
    ({"electronic": 60, "hardcore": 50, "german": 50, "hardtekk": 45, "hardtek": 33}, "Electronic", ("Techno", "Hardtekk")),
    # psycho – bloom: Sonst ist nichts bekannt
    ({"electronic": 60, "hardcore": 13, "all": 0.5, "usa": 0.5}, "Electronic", ("Electronic", None)),
    # Champion – Breathe, Miles Away – Sad City: Diese Namen sagen nicht mehr als „hardcore“ allein
    ({"dance": 60, "hardcore": 50, "oldschool hardcore": 4}, "Dance", ("Electronic", None)),
    ({"dance": 60, "hardcore": 50, "australian": 9.5, "modern hardcore": 0.5}, "Dance", ("Electronic", None)),
])
def test_hardcore_alone_is_no_hardstyle(tags, hint, expected):
    assert _genre(tags, hint) == expected


@pytest.mark.parametrize("tags,hint,expected", [
    # Kina – Get You The Moon (feat. Snøw)
    ({"electronic": 60, "hardcore": 50, "italian hardcore": 29, "punk": 14.5, "italian": 14.5, "hardcore punk": 3.5,
      "italian hardcore punk": 1.5}, "Electronic", ("Electronic", None)),
    # DECIMATE – Head Chop
    ({"dance": 60, "metalcore": 50, "hardcore": 8, "thrash metal": 5.5, "death metal": 5.5, "dubstep": 0.5}, "Dance", ("Dubstep", None)),
    # Sharks – Maelstrom
    ({"dance": 60, "punk": 50, "hardcore": 39.5, "punk rock": 22, "rock": 22, "indie": 3.5, "colour bass": 0.5}, "Dance",
     ("Dubstep", "Brostep / Tearout")),
    # SOAR, Nytrix – illuminate: Auch „indie“ gehört zur Band
    ({"dance": 60, "screamo": 50, "hardcore": 3.5, "indie": 3.5, "indie rock": 2}, "Dance", ("Electronic", None)),
])
def test_other_tags_of_a_band_with_the_same_name_do_not_count(tags, hint, expected):
    assert _genre(tags, hint) == expected and classify(tags, hint).niche in (None, "Colour Bass")


def test_hardcore_is_the_last_resort():
    c = classify({"hardcore": 30})                                    # Avi8 – Heartless
    assert (c.genre, c.subgenre, c.confidence) == (HARD, None, 0.2)   # unsicher: Es wird weiter nachgeschlagen
    assert _genre({"hardcore": 50, "electronic": 12.5}) == ("Electronic", None)          # Bad Decisions – I Feel It


# ------------------------------------------------------------------ Echter Hardcore bleibt, Rock bleibt Rock
@pytest.mark.parametrize("tags,hint", [
    # Der Dienst sagt es selbst: HELLBOUND! – HARDCORE, TNT – Can You Dig It (die Hardrock-Band TNT zählt trotzdem nicht)
    ({"hardcore": 60, "techno": 50, "trance": 7.5, "peak time techno": 1}, "Hardcore"),
    ({"hardcore": 60, "hard rock": 50, "heavy metal": 40.5, "melodic metal": 16, "80s metal": 15}, "Hardcore"),
    # Ein eindeutiges Tag steht dabei: Angerfist – The Dark of the Night, Marc Acardipane – Up & Down, AFTERSHOCK – Kryptonite
    ({"hardcore": 50, "gabber": 46.5, "hardcore techno": 19.5, "darkcore": 13.5}, None),
    ({"techno": 60, "hardcore": 50, "gabber": 34.5, "german": 8, "hardstyle": 8}, "Techno"),
    ({"dance": 60, "hardcore": 27.5, "90s": 1.5, "garage house": 0.5, "hardstyle": 0.5}, "Dance"),
    # Die Hörer nennen den Song selbst so
    ({"dance": 60, "hardcore": 100}, "Dance"),
])
def test_real_hardcore_stays(tags, hint):
    c = classify(tags, hint)
    assert c.genre == HARD and c.confidence > 0.2


@pytest.mark.parametrize("hint", [None, "Dance", "Dubstep"])
def test_hardcore_in_the_title_counts(hint):
    tags = title_tags(Track("Lied (Hardcore Remix)", ["Jemand"]), hint)
    assert _genre({**tags, "dubstep": 50}, hint) == (HARD, None)


@pytest.mark.parametrize("tags,hint", [
    # Hawthorne Heights – Memories of Misery
    ({"rock": 160, "emo": 150, "punk": 106, "pop punk": 100.5, "hardcore": 100, "screamo": 38, "post-hardcore": 28}, "Rock"),
    ({"hardcore": 50, "rock": 30}, "Rock"),
    ({"electronic": 60, "metalcore": 100, "hardcore": 40}, "Electronic"),                # so nennen die Hörer den Song selbst
    ({"hardcore": 50, "hardcore punk": 3, "punk": 0.5}, None),                           # keine andere Richtung bekannt
])
def test_rock_stays_rock(tags, hint):
    assert classify(tags, hint).genre == "Rock / Metal"


def test_names_of_services_and_playlists_keep_their_meaning():
    assert service_main("Hardcore") == HARD                           # bei Apple ein Genre unter „Dance“
    assert genredb.playlist_genre("Hardcore 2024") == (HARD, None)


def test_own_meaning_comes_first():
    for main in (HARD, "Techno"):
        learn.set_term("hardcore", "accept", main)
        assert classify({"dance": 60, "hardcore": 12, "riddim": 1}, "Dance").genre == main


# ------------------------------------------------------------------ Beim Nachschlagen und beim Knopf „Neu einordnen“
def test_lookup_of_a_namesake(online):        # noqa: F811
    muerte = {"hard rock": 100, "deathrock": 100, "hardcore": 24, "hardcore punk": 24, "punk": 5, "stoner rock": 5, "rock": 5,
              "stoner": 2, "polish": 2, "riddim": 2}                  # eine Punk-Band und ein Riddim-Produzent
    track, *_ = online("Electronic", muerte)
    assert (track.genre, track.subgenre) == ("Dubstep", "Riddim")
    assert online("Rock", muerte)[0].genre == "Rock / Metal"          # die Band selbst


def test_lookup_of_a_hardcore_producer(online):        # noqa: F811
    tommyknocker = {"hardcore": 100, "gabber": 91, "italian hardcore": 12, "mainstream hardcore": 12, "hardcore techno": 5}
    assert online("Dance", tommyknocker)[0].genre == HARD
    track, extra, asked = online("Dance", {"hardcore": 100})          # ohne Rückhalt: unsicher, also weiter nachschlagen
    assert (track.genre, extra["confidence"], asked) == ("Electronic", 0.2, ["MusicBrainz", "KI"])
    assert online("Dance", {"hardcore": 100}, llm=HARD)[0].genre == HARD


def test_button_corrects_stored_songs_only_on_click():
    for title in ("Eins", "Zwei"):
        store.song_put([learn.song_key("Muerte", title)], Track(title, ["Muerte"], tags=SOUL_DEALER, genre=HARD).__dict__,
                       {"genre_source": "tags", "genre_hint": "Dance"})
    genredb.vote(["Muerte"], "Zwei", None, HARD, None, "korrektur")
    _playlist(Track("Eins", ["Muerte"], genre=HARD), Track("Zwei", ["Muerte"], genre=HARD))
    learn.upgrade()
    assert _genres() == [(HARD, None, None)] * 2                      # ohne Klick bleibt alles
    assert learn.reclassify()["changed"] == 1
    assert _genres() == [("Dubstep", "Riddim", None), (HARD, None, None)]                # von Hand festgelegt bleibt
    assert learn.reclassify()["changed"] == 0
