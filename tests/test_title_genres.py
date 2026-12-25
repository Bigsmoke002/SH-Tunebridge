"""Nennt der Titel eines Remix das Genre selbst („(DnB Mix)“), gewinnt es gegen die Tags des Originals – echte Titel, ohne Netz."""
import json

import pytest

from test_artist_verify import _enrich_env
from test_genre_learn import ARTISTS, _genres, _playlist, _row, _song
from test_genre_recheck import song

from tunebridge import community, genredb, store
from tunebridge.enrich import title_tags
from tunebridge.genres import classify, learn, recheck
from tunebridge.genres.classify import set_learned
from tunebridge.genres.titles import title_genres
from tunebridge.models import Track

DNB, HIPHOP, ROCK, TECHNO = "Drum & Bass", "Hip-Hop", "Rock / Metal", "Techno"
FRANKY = "I Won't Die (DnB Mix)", {"dubstep": 90.0, "dnb": 80.0, "dance": 60.0, "electronic": 52.5, "netherlands": 8.0}, "Dance"
KROWW = "Venom (KROWW Dubstep Remix)", {"cloud rap": 50.0, "hip-hop": 47.5, "horrorcore": 24.0, "rap": 22.5, "trap metal": 9.5}, None


@pytest.fixture(autouse=True)
def _nichts_gelernt():
    set_learned({})
    yield
    set_learned({})


# ------------------------------------------------------------------ Was nennt der Titel?
@pytest.mark.parametrize("title,names", [
    ("I Won't Die (DnB Mix)", ["dnb"]),
    ("Go Like (D&B Remix)", ["dnb"]),                                   # am „&“ wird sonst getrennt
    ("In My Heart - D&B Mix", ["dnb"]),
    ("Lied (Drum'n'Bass Bootleg)", ["dnb"]),
    ("#016 Liquid Love (Vocal Liquid Drum & Bass Mix)", ["liquid dnb"]),
    ("Lied (R&B Remix)", ["rnb"]),
    ("BAUCHNABELPIERCING (NEØ SCHRANZ EDIT) FREE DOWNLOAD", ["schranz"]),       # hinter dem Namen des Remixers
    ("Is It Love (CHIKARA Future Riddim Remix)", ["future riddim"]),
    ("Dropkick (Sully's House Mix)", ["house"]),
    ("Misterioso (Cajjmere Wray Afro House Edit)", ["afro house"]),
    ("Better Off Alone (Olly James Techno Rework)", ["techno"]),
    ("Insomnia [ Techno Remix by brxndy ]", ["techno"]),
    ("In der DDR (VEB Tekk Remix 2000)", ["tekk"]),
    ("Lux in Tenebris (Hard Techno Rave Edit)", ["hard techno"]),
    ("Lied (Jemand Hard Techno Rave Edit)", ["hard techno"]),
    ("Pour un Flirt (Hardtekk 2024 Remix)", ["hardtekk"]),
    ("Ware (Versión Salsa)", ["salsa"]),
    ("Lied (Hard Dance Mix)", ["hard dance"]),                          # „Dance“ allein wäre nur Beiwerk
    ("BRING ME BACK TO LIFE (Hoodtrap / Mylancore Remix [Slowed])", ["hoodtrap"]),
    ("Lied (Electro House Remix)", ["electro house"]),
    ("Lied【Hardstyle Remix】", ["hardstyle"]),
    ("King Is Back - Metal Remix", ["metal"]),
    ("Innerbloom x Vielleicht Vielleicht Hardtechno Bootleg by DJDEN!AL", ["hardtechno"]),      # ohne Klammer
    ("Der Kuck und der Esel Schranz Edit", ["schranz"]),
    # nur das Genre in der Klammer oder hinter dem Strich
    ("CHR1ST3KK RMX [HARDTEKK]", ["hardtekk"]),
    ("RELAX MY EYES (D&B)", ["dnb"]),
    ("Another Love (Hardstyle - Sped Up)", ["hardstyle"]),
    ("Broken [Future Bass Release]", ["future bass"]),
    ("WORTH NOTHING - PHONK", ["phonk"]),
    ("best of øneheart, antent | ambient music mix", ["ambient"]),
    ("MY EYES (Altare Remix) [Wave]", ["wave"]),
    ("NightDrive スケラー PART III (Phonk/Wave)", ["phonk", "wave"]),
])
def test_title_says_the_genre(title, names):
    assert list(title_genres(title)) == names
    assert all(title_tags(Track(title, ["Jemand"]))[n] == 80.0 for n in names)       # steht auch bei den Tags des Songs


@pytest.mark.parametrize("title", [
    # Namen: Remixer, Clubs, Songs
    "Lied (Daft Punk Remix)", "Lied (Paradise Garage Edit)", "About Damn Time (Purple Disco Machine Remix)", "Lied (Punks Jump Up Remix)",
    "Red Roses (LIOHN's Tokyo Drift Remix)", "Only Want U (Kill the Noise Remix)", "Attraction in Doubt (Gabber Eleganza Remix)",
    "Lied (Beach House Remix)", "Lied (Welcome to the Jungle Remix)", "Lied (A Touch of Jazz Remix)", "Follow Your Heart (Memphis Remix)",
    "Lied (Air Remix)", "Lied (Hot Rod Remix)", "The Underground (House of God) (Steve Angello Edit)", "Free (YUNIFY Remix) [KPop Demon Hunters]",
    "Welcome to the (Jungle)", "Jungle (Fred Remix)", "Jungle Remix", "Lied (Techno & Tequila)", "Zero [Deeproot Tribe]", "Chaotic System [DUBSTEP FBI PREMIERE]",
    # die Fassung
    "Hollow Shell (Acoustic)", "Numb (Piano Version)", "What Could Have Been - Orchestral Version", "i feel lost [Epic Version]",
    "Star Love (Disco Version)", "London Way (Halftime Remix)", "Lied (Cut-Up Mix)", "Lied (Club Mix)", "Lied - Radio Edit", "Lied (Ultra Slowed)",
    # das Tempo, und Wörter mit zwei Bedeutungen
    "Lied (140 BPM Remix)", "They Rock My Soul (Riddim Version)", "Maria (Uptempo Mix)", "Lied (Garage Mix)", "Lied (Trap Beat)", "Lied (Radio Edit) [Wave]",
    "Lied", "", None,
])
def test_names_and_versions_say_nothing(title):
    assert title_genres(title) == ()


def test_name_the_user_assigned_counts():
    assert title_genres("Lied (Mylancore Remix)") == ()
    learn.set_term("mylancore", "accept", HIPHOP)
    assert title_genres("Lied (Mylancore Remix)") == ("mylancore",)
    assert classify({"techno": 100}, None, "Lied (Mylancore Remix)").genre == HIPHOP


# ------------------------------------------------------------------ Der Titel gewinnt
@pytest.mark.parametrize("title,tags,hint,expected", [
    (*FRANKY, (DNB, None)),
    (*KROWW, ("Dubstep", None)),
    ("BAUCHNABELPIERCING (NEØ SCHRANZ EDIT) FREE DOWNLOAD",
     {"schranz": 80.0, "rap": 50.0, "german": 50.0, "hip-hop": 33.0, "deutschrap": 16.5, "german hip-hop": 16.5}, None, (TECHNO, "Schranz")),
    ("MY EYES (Altare Remix) [Wave]", {"wave": 80.0, "hip-hop/rap": 60.0, "hip-hop": 50.0, "trap": 46.5, "rap": 24.5}, "Hip-Hop/Rap",
     ("Trap / Future Bass", "Wave")),
    ("BRING ME BACK TO LIFE (Hoodtrap / Mylancore Remix [Slowed])", {"hoodtrap": 80.0, "alternative": 60.0, "denmark": 50.0}, "Alternative",
     (HIPHOP, "Jerk")),
    ("CHR1ST3KK RMX [HARDTEKK]", {"hardtekk": 80.0, "indie": 50.0, "alternative rock": 90.0, "metal": 100.0}, "Rock", (TECHNO, "Hardtekk")),
    ("Bittersweet Goodbye (Tiësto’s Hardcore Remix)", {"pop": 70.0, "dance": 60.0, "electronic": 50.0}, "Dance", ("Hardstyle / Hardcore", None)),
    ("Lied (Trap Remix)", {"hip-hop": 100.0, "rap": 90.0}, "Hip-Hop/Rap", ("Trap / Future Bass", None)),
    ("FLUME (T1R DNB FLIP)", {}, None, (DNB, None)),                     # kein Dienst kennt den Song
])
def test_remix_title_beats_the_tags_of_the_original(title, tags, hint, expected):
    c = classify(tags, hint, title)
    assert (c.genre, c.subgenre) == expected and c.titled and c.confidence == 1.0


@pytest.mark.parametrize("title,tags,hint,expected", [
    ("Hollow Shell (Acoustic)", {"acoustic": 80.0, "post-hardcore": 70.0, "alternative": 60.0, "metalcore": 52.0, "metal": 46.5}, "Alternative", ROCK),
    ("Numb (Piano Version)", {"piano": 80.0, "pop": 60.0, "dark": 8.0, "german": 2.0}, "Pop", "Pop"),
    ("21 (Freestyle)", {"freestyle": 80.0, "rap": 50.0, "hip-hop": 50.0, "trap": 33.0}, None, HIPHOP),
    ("i feel lost [Epic Version]", {"epic": 80.0, "trance": 60.0, "ambient": 50.0, "tropical house": 16.5}, "Trance", "Trance"),
    ("Lied (Daft Punk Remix)", {"house": 100.0}, "Dance", "House"),
])
def test_other_titles_change_nothing(title, tags, hint, expected):
    c = classify(tags, hint, title)
    assert c.genre == expected and c == classify(tags, hint) and not c.titled


def test_tags_fill_in_what_the_title_leaves_open():
    tags = {"dubstep": 100.0, "riddim": 90.0, "liquid funk": 20.0, "drum and bass": 30.0}
    assert classify(tags, "Dance", "Lied (DnB Mix)").subgenre == "Liquid"
    both = "NightDrive (Phonk/Wave)"
    assert classify({"wave": 100.0, "hardwave": 60.0, "phonk": 20.0, "rap": 100.0}, None, both).genre == "Trap / Future Bass"
    assert classify({"phonk": 100.0, "rap": 100.0}, None, both).genre == "Phonk"


def test_named_subgenre_wins_too():
    tags = {"techno": 100.0, "melodic techno": 100.0, "hardtekk": 50.0}
    assert classify(tags, "Dance", "Lied (Hard Techno Remix)").subgenre == "Hard Techno"
    assert classify(tags, "Dance", "Lied (Techno Remix)").subgenre == "Melodic Techno"


@pytest.mark.parametrize("tags,hint", [({"dancehall": 100.0}, None), ({"pop": 40.0}, "Reggae")])
def test_riddim_in_reggae_is_an_instrumental(tags, hint):
    c = classify(tags, hint, "Lied (Humbug Riddim Remix)")
    assert not c.titled and c.genre != "Dubstep"
    assert classify({"pop": 40.0}, "Dance", "Lied (Humbug Riddim Remix)").genre == "Dubstep"


def test_unknown_tags_are_still_reported():
    title, tags, hint = FRANKY
    assert classify(tags | {"glorpwave": 30.0}, hint, title).unmatched == classify(tags | {"glorpwave": 30.0}, hint).unmatched != []


# ------------------------------------------------------------------ Beim Nachschlagen
def test_lookup_follows_the_title(monkeypatch):
    from tunebridge.recognize.engines import Recognition
    seen = []
    enrich = _enrich_env(monkeypatch, artist_tags={"dubstep": 100.0, "riddim": 60.0, "glorpwave": 40.0}, apple="Dance")
    monkeypatch.setattr(enrich, "llm_genre", lambda t: seen.append("KI"))
    monkeypatch.setattr(learn, "observe", lambda key, tags, genre, unmatched: seen.append((genre, unmatched)))
    track, extra = enrich._enrich_online(Recognition(engine="link", title="Lied (KROWW D&B Remix)", artists=["Jemand"]))
    assert (track.genre, track.subgenre, extra["confidence"], extra["genre_source"]) == (DNB, None, 1.0, "tags")
    assert track.tags["dnb"] == 80.0 and "dubstep" in track.tags                      # die Tags des Originals bleiben stehen


def test_tags_of_the_remixer_name_the_subgenre(monkeypatch):
    """Apple führt den Song wie das Original unter „Alternative“. Die Tags des Remixers passen nicht dazu, aber zum Titel."""
    from tunebridge.recognize.engines import Recognition
    enrich = _enrich_env(monkeypatch, artist_tags={"drum and bass": 100.0, "liquid funk": 80.0, "trance": 100.0}, apple="Alternative")
    track, _ = enrich._enrich_online(Recognition(engine="link", title="Lied (Jemand DnB Remix)", artists=["Band"]))
    assert (track.genre, track.subgenre) == (DNB, "Liquid") and "trance" not in track.tags
    assert enrich._enrich_online(Recognition(engine="link", title="Lied", artists=["Band"]))[0].genre == "Indie / Alternative"


def test_unknown_tags_belong_to_the_original(monkeypatch):
    """„glorpwave“ steht beim Rapper, nicht beim DnB-Remix – sonst lernte die App es als Drum & Bass."""
    from tunebridge.recognize.engines import Recognition
    seen = []
    enrich = _enrich_env(monkeypatch, artist_tags={"hip-hop": 200.0, "glorpwave": 80.0}, apple="Hip-Hop/Rap")
    monkeypatch.setattr(learn, "observe", lambda key, tags, genre, unmatched: seen.append((genre, unmatched)))
    track, _ = enrich._enrich_online(Recognition(engine="link", title="Lied (DnB Mix)", artists=["Jemand"]))
    assert track.genre == DNB and seen == [(HIPHOP, ["glorpwave"])]
    for a in ARTISTS:
        _song(a, "Lied (DnB Mix)", {"hip-hop": 100, "glorpwave": 60, "dnb": 80}, DNB)
    learn.recount()
    assert _row("glorpwave")["main"] == HIPHOP


# ------------------------------------------------------------------ Gespeicherte Songs
def test_button_applies_the_title_to_stored_songs():
    """„Neu einordnen“ – auch Songs, zu denen es kein einziges Tag gibt, und ihre Playlist-Einträge."""
    old = [("Franky Nuts", *FRANKY, "Dubstep"), ("GHOSTEMANE", *KROWW, HIPHOP), ("HOLDIN ON", "FLUME (T1R DNB FLIP)", {}, None, None),
           ("Jemand", "Eigenes (DnB Mix)", {"house": 100.0}, "Dance", "House"), ("Dayseeker", "Hollow Shell (Acoustic)", {"metal": 90.0}, None, ROCK)]
    for artist, title, tags, hint, genre in old:
        store.song_put([learn.song_key(artist, title)], Track(title, [artist], tags=tags, genre=genre).__dict__, {"genre_source": "tags", "genre_hint": hint})
    genredb.vote(["Jemand"], "Eigenes (DnB Mix)", None, "House", None, "korrektur")
    _playlist(*(Track(title, [artist], genre=genre) for artist, title, _, _, genre in old),
              Track("Nur in der Playlist (Techno Edit)", ["Niemand"]),                       # nie nachgeschlagen, ohne Genre
              Track("Von Hand (Techno Edit)", ["Niemand"], genre="Pop"))
    learn.upgrade()
    assert [g for g, *_ in _genres()] == ["Dubstep", HIPHOP, None, "House", ROCK, None, "Pop"]                   # ohne Klick bleibt alles
    learn.reclassify()
    assert [g for g, *_ in _genres()] == [DNB, "Dubstep", DNB, "House", ROCK, TECHNO, "Pop"]
    with store._conn() as c:
        stored = {json.loads(r["track"])["title"]: json.loads(r["track"])["genre"] for r in c.execute("SELECT track FROM songs")}
    assert stored["FLUME (T1R DNB FLIP)"] == DNB and stored["Eigenes (DnB Mix)"] == "House"
    assert learn.reclassify()["changed"] == 0


def test_guess_gives_way_to_the_title():
    _song("Jemand", "Lied (Techno Remix)", {"electronic": 60.0}, "Dubstep", source="bpm")
    learn.reclassify()
    with store._conn() as c:
        track, extra = (json.loads(x) for x in c.execute("SELECT track, extra FROM songs").fetchone())
    assert track["genre"] == TECHNO and extra["genre_source"] == "tags" and extra["confidence"] == 1.0


def test_songs_with_a_clear_title_are_not_looked_up_again():
    """„Neu nachschlagen“ fragt nur nach unsicheren Songs."""
    song("Lied")
    song("Lied (Techno Remix)")
    song("Lied (Metal Remix)", {"dance": 60.0}, "Dance")                  # Dienst und Titel sagen Verschiedenes: Der Titel weiß es besser
    assert [t.title for t in recheck._open()[0]] == ["Lied"]


def test_community_gets_the_genre_of_the_remix():
    store.cache_set("musicbrainz", "jemand|lied dnb mix", {"recording": {"dubstep": 5}, "release_group": {}, "artist": {}})
    free = community.free_genre({"title": "Lied (DnB Mix)", "artists": ["Jemand"]})
    assert free["genre"] == DNB


def test_similar_songs_show_the_genre_of_the_remix(monkeypatch):
    from tunebridge import config, similar
    from tunebridge.web import app as webapp
    monkeypatch.setattr(config, "opt", lambda k, d=None: d)              # ohne Last.fm-Key
    monkeypatch.setattr(similar, "find", lambda t, limit: [(Track("Lied (Hardstyle Remix)", ["Jemand"]), 0.9), (Track("Lied", ["Jemand"]), 0.5)])
    assert [r["genre"] for r in webapp._similar(Track("Lied", ["Jemand"]), 5)] == ["Hardstyle / Hardcore", None]
