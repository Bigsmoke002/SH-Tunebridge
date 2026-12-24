"""Genre-Namen von Apple (Shazam, iTunes) und Deezer: „Klassik“, „Filmmusik“, „R&B/Soul“ … (ohne Netz, ohne echte Daten).
Die Tag-Listen stammen von echten Songs."""
import pytest

from tunebridge.genres import TAXONOMY, classify
from tunebridge.genres.classify import known_tag, service_main, set_learned
from tunebridge.genres.taxonomy import SERVICE_TAGS

CLASSICAL, SOUNDTRACK = ("Classical / Cinematic", None), ("Classical / Cinematic", "Soundtrack")


@pytest.fixture(autouse=True)
def _nichts_gelernt():
    set_learned({})
    yield
    set_learned({})


def _genre(tags, hint=None):
    c = classify(tags, hint)
    return c.genre, c.subgenre


# ------------------------------------------------------------------ Was die Namen bedeuten
@pytest.mark.parametrize("name,expected", [
    ("klassik", CLASSICAL), ("klassische crossover-musik", CLASSICAL), ("orchestermusik", CLASSICAL),
    ("soundtracks", SOUNDTRACK), ("filmmusik", SOUNDTRACK), ("filme/videospiele", SOUNDTRACK), ("videospiel", SOUNDTRACK),
    ("deutsch-rap", ("Hip-Hop", "Deutschrap")), ("hip-hop/rap", ("Hip-Hop", None)), ("r&b/soul", ("R&B / Soul", None)),
    ("techno/house", ("Electronic", None))])
def test_name_alone_gives_a_genre(name, expected):
    c = classify({name: 60})
    assert (c.genre, c.subgenre) == expected
    assert c.niche is None and not c.unmatched and known_tag(name)


def test_names_point_to_existing_genres():
    for main, sub, weight in SERVICE_TAGS.values():
        assert main in TAXONOMY and (sub is None or sub in TAXONOMY[main]) and 0 < weight <= 1


def test_worldwide_says_nothing():
    """So heißen bei Apple vor allem Klavier- und Gitarren-Cover – keine Weltmusik."""
    assert _genre({"weltweit": 60}, "Weltweit") == (None, None) and not known_tag("weltweit")


def test_radio_format_is_no_niche():
    """„Hip-Hop/Rap“ stand im Katalog als Zweitname des Radioformats „Urban Contemporary“ – fast jeder Rap-Song hieß so."""
    for tags in ({"hip-hop/rap": 60, "hip-hop": 50}, {"urban": 60, "hip-hop": 50}, {"urban contemporary": 60}):
        assert classify(tags).niche is None


# ------------------------------------------------------------------ Andere Genres bleiben, wie sie sind
@pytest.mark.parametrize("tags,hint,expected", [
    # sagun – fusion
    ({"r&b/soul": 60, "lo-fi": 50, "chill": 28, "nepal": 18.5, "hip hop": 8, "lofi": 1, "rap": 1}, "R&B/Soul", ("Ambient / Chill", "Lo-Fi")),
    # Redrose – Don't You Worry
    ({"r&b/soul": 60, "ragga jungle": 50, "dub": 22, "jungle": 14.5, "drum and bass": 0.5}, "R&B/Soul", ("Drum & Bass", "Jungle")),
    # haroinfather – Us vs the World
    ({"r&b/soul": 60, "cloud rap": 50, "clout rap": 33}, "R&B/Soul", ("Hip-Hop", "Cloud Rap")),
    # santpoort – hide and seek
    ({"hip-hop/rap": 60, "dutch": 50, "electronic": 50, "lo-fi hip hop": 14.5, "lo-fi": 14.5, "hip hop": 2}, "Hip-Hop/Rap",
     ("Ambient / Chill", "Lo-Fi")),
    # COBRAH – BRAND NEW BITCH: steht auf einem Soundtrack und bleibt House
    ({"electronic": 70, "soundtracks": 60, "queer": 40, "hip house": 22.5, "pop": 20, "electroclash": 11}, "Soundtracks",
     ("House", "Hip House")),
    # Noisia, Camo & Krooked – Nova
    ({"neurofunk": 150, "drum and bass": 113.5, "klassische crossover-musik": 60, "electronic": 41, "halftime": 27.3},
     "Klassische Crossover-Musik", ("Drum & Bass", "Neurofunk")),
])
def test_service_name_does_not_outvote_better_tags(tags, hint, expected):
    assert _genre(tags, hint) == expected


@pytest.mark.parametrize("tags,hint,expected", [
    # Adrian von Ziegler – Lost: hieß wegen „darkwave“ „Rock / Metal › Punk“
    ({"klassische crossover-musik": 60, "celtic": 46.5, "composer": 40, "instrumental": 27.5, "darkwave": 20, "folk": 20,
      "neoclassical": 20, "gothic": 19, "ambient": 2}, "Klassische Crossover-Musik", ("Classical / Cinematic", "Neoclassical / Piano")),
    # Cat Trumpet – Unravel (from "Tokyo Ghoul")
    ({"soundtracks": 60, "cover": 33, "instrumental": 4, "anime": 4, "british": 4, "anime covers": 1.5}, "Soundtracks", SOUNDTRACK),
    # Lucas King – Isolation Music Box
    ({"soundtracks": 60, "instrumental": 60, "ambient": 40, "piano": 40}, "Soundtracks", ("Classical / Cinematic", "Neoclassical / Piano")),
    # Dirk Maassen – La Mer: nur Deezer nennt das Genre
    ({"instrumental": 60, "klassik": 25, "germany": 2}, "Instrumental", CLASSICAL),
    # JIGGO – Say My Name
    ({"hip-hop/rap": 60, "rap/hip hop": 25, "deutsch-rap": 25}, "Hip-Hop/Rap", ("Hip-Hop", "Deutschrap")),
])
def test_service_name_helps_where_tags_are_thin(tags, hint, expected):
    assert _genre(tags, hint) == expected


def test_deezer_decides_when_apple_is_not_confirmed():
    # Blaize, CRVNTIS – Villain: Deezer widerspricht, Apples Sammelname zählt deshalb nur 30
    assert _genre({"usa": 50, "r&b/soul": 30, "dance": 25}) == ("Electronic", None)
    assert _genre({"usa": 50, "r&b/soul": 60, "dance": 25}, "R&B/Soul") == ("R&B / Soul", None)


# ------------------------------------------------------------------ Online: Die Namen dürfen nichts abkürzen oder verdrängen
@pytest.fixture
def online(monkeypatch):
    """Nachschlagen ohne Netz. asked: wer gefragt wurde."""
    from tunebridge import config, enrich, links
    from tunebridge.genres.sources import lastfm
    from tunebridge.recognize.engines import Recognition

    def run(apple, artist_tags=None, deezer=(), llm=None, artist_genres=()):
        asked = []
        monkeypatch.setattr(config, "opt", lambda k, d=None: "x" if k == "LASTFM_API_KEY" else d)
        monkeypatch.setattr(enrich, "deezer", lambda rec: {"id": 1})
        monkeypatch.setattr(enrich, "deezer_genres", lambda d: list(deezer))
        monkeypatch.setattr(enrich, "deezer_artist_genres", lambda d: list(artist_genres))
        monkeypatch.setattr(enrich, "llm_genre", lambda t: asked.append("KI") or llm)
        monkeypatch.setattr(enrich, "llm_subgenre", lambda t, g, provider=None: None)
        monkeypatch.setattr(enrich, "mb_tags", lambda t: asked.append("MusicBrainz") or {})
        monkeypatch.setattr(lastfm.LastFM, "song_tags", lambda self, t: {})
        monkeypatch.setattr(lastfm.LastFM, "artist_tags", lambda self, a, exact=False: dict(artist_tags or {}))
        monkeypatch.setattr(links, "itunes_song", lambda t: {"url": "u", "genre": apple})
        track, extra = enrich._enrich_online(Recognition(engine="link", title="Lied", artists=["Jemand"]))
        return track, extra, asked
    return run


@pytest.mark.parametrize("apple", ["Soundtracks", "Hip-Hop/Rap", "R&B/Soul"])
def test_vague_name_keeps_looking(online, apple):
    track, extra, asked = online(apple)
    assert track.genre and extra["confidence"] == 0.2
    assert asked == ["MusicBrainz", "KI"]                           # wie bisher ohne Genre
    assert online(apple, llm="Synthwave")[0].genre == "Synthwave"   # die bessere Antwort gewinnt


@pytest.mark.parametrize("apple", ["Soundtracks", "Filmmusik", "Klassik"])
def test_name_does_not_drop_tags_of_the_artist(online, apple):
    """Ein House-Song auf einem Soundtrack: Die Tags des Künstlers dürfen nicht als „falsche Familie“ wegfallen."""
    assert service_main(apple) is None
    assert "deep house" in online(apple, {"deep house": 100, "house": 80})[0].tags
    assert online("Soundtracks", {"deep house": 100, "house": 80})[0].genre == "House"


def test_rap_song_from_a_film_stays_rap(online):
    """Apple kennt den Song als Rap, Deezer nur das Album als „Filme/Videospiele“."""
    track, *_ = online("Hip-Hop/Rap", deezer=["Filme/Videospiele"])
    assert "filme/videospiele" in track.tags and (track.genre, track.subgenre) == ("Hip-Hop", None)
