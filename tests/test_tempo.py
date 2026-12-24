"""Tempo-Messung: Breakbeats (Drum & Bass 174) dürfen nicht mit zwei Dritteln (116) herauskommen, andere Rhythmen bleiben
richtig, und früher falsch Gemessenes wird genau einmal nachgemessen. Alle Klänge sind hier künstlich erzeugt."""
import io
import wave

import numpy as np
import pytest

from tunebridge import audiofeat, genredb, mixgen, ratelimit, store
from tunebridge.audiofeat import fold_bpm, pick_bpm
from tunebridge.models import Track

DNB = "Drum & Bass"
EIGHTHS, OFFBEATS = range(0, 16, 2), range(2, 16, 4)


def _wav(y: np.ndarray) -> bytes:
    out = io.BytesIO()
    with wave.open(out, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(audiofeat.SR)
        w.writeframes((np.clip(y, -1, 1) * 32000).astype("<i2").tobytes())
    return out.getvalue()


def _loop(bpm: float, kick, snare, hat, secs: int = 30) -> bytes:
    """Ein Takt aus 16 Schritten in Schleife: Bassdrum als tiefer Ton, Snare und Hi-Hat als Rauschen."""
    sr, rng = audiofeat.SR, np.random.default_rng(1)
    t, step = np.arange(int(0.12 * sr)) / sr, 60 / bpm / 4
    sounds = ((kick, 0.9 * np.sin(2 * np.pi * 55 * t) * np.exp(-25 * t)), (snare, 0.5 * rng.standard_normal(len(t)) * np.exp(-35 * t)),
              (hat, 0.12 * rng.standard_normal(len(t)) * np.exp(-90 * t)))
    y = 0.003 * rng.standard_normal((secs + 1) * sr)
    for i in range(int(secs / step)):
        a = int(i * step * sr)
        for steps, s in sounds:
            if i % 16 in steps:
                y[a:a + len(s)] += s
    return _wav(y[:secs * sr])


# ------------------------------------------------------------------ Messen
@pytest.mark.parametrize("genre, bpm, kick, snare, hat", [
    (DNB, 170, (0, 10), (4, 12), EIGHTHS),                                # Two-Step – früher 113 (zwei Drittel)
    (DNB, 174, (0, 10), (4, 12), EIGHTHS),
    (DNB, 170, (0, 2, 10), (4, 7, 9, 12, 15), EIGHTHS),                   # dichter Breakbeat – früher 136
    (DNB, 176, (0, 6, 10), (4, 12), EIGHTHS),
    ("House", 124, (0, 4, 8, 12), (4, 12), OFFBEATS),                     # früher 83 (zwei Drittel)
    ("House", 128, (0, 4, 8, 12), (4, 12), OFFBEATS),
    ("Hardstyle / Hardcore", 150, (0, 4, 8, 12), (), OFFBEATS),
    ("Dubstep", 140, (0,), (8,), EIGHTHS),                                # früher 93 (zwei Drittel)
    ("Trap / Future Bass", 140, (0, 6), (8,), range(16)),                 # früher 112
    ("Hip-Hop", 90, (0, 6, 8), (4, 12), EIGHTHS),
])
def test_rhythm_is_measured_right(genre, bpm, kick, snare, hat):
    data = _loop(bpm, kick, snare, hat)
    assert audiofeat.analyse(data, genre)["bpm"] == pytest.approx(bpm, abs=0.6)
    raw = audiofeat.analyse(data)                                         # Genre unbekannt: höchstens halbes/doppeltes Tempo
    assert min(abs(raw["bpm"] * f - bpm) for f in (0.5, 1, 2)) < 0.6 and 0.4 < raw["bpm_conf"] < 1


def test_no_rhythm_is_no_error():
    assert audiofeat._tempo(np.zeros(1200)) == ([], 0.0)
    f = audiofeat.analyse(_wav(np.zeros(10 * audiofeat.SR)), DNB)
    assert (f["bpm"], f["bpm_conf"], f["tempi"]) == (None, 0.0, [])
    noise = audiofeat.analyse(_wav(0.3 * np.random.default_rng(2).standard_normal(10 * audiofeat.SR)))
    assert noise["bpm_conf"] < 0.1


def test_genre_only_decides_between_equal_tempos():
    assert pick_bpm([116.9, 175.3], DNB) == 175.3
    assert pick_bpm([116.9, 87.6], DNB) == 175.2                          # halb gemessen
    assert pick_bpm([116.9, 175.3], "House") == 116.9 and pick_bpm([116.9, 175.3], None) == 116.9
    assert pick_bpm([150.0], DNB) == 150.0                                # klarer Rhythmus: Drumstep bleibt bei 150
    assert pick_bpm([], DNB) is None and pick_bpm([], None) is None


def test_right_tempos_are_not_bent():
    """Früher rückte ×1,5 bzw. ×2/3 auch richtige Werte in den Genre-Bereich."""
    assert fold_bpm(130, "Hardstyle / Hardcore") == 130 and fold_bpm(95, "Trap / Future Bass") == 95
    assert fold_bpm(87, DNB) == 174 and fold_bpm(128, "House") == 128 and fold_bpm(100, "Pop") == 100


# ------------------------------------------------------------------ Gespeicherte Werte
SONG = Track("Lied", ["Wer"], isrc="DEX1", genre=DNB)
NEW = {"bpm": 174.2, "bpm_conf": 0.5, "tempi": [174.2], "camelot": "8A", "key": "A Moll", "key_conf": 0.6, "energy": 0.7}


@pytest.fixture
def measured(monkeypatch):
    """Ersatz für „Hörprobe holen und auswerten“: state["answer"] kommt zurück (oder wird geworfen)."""
    state = {"answer": NEW, "calls": []}

    def measure(t, genre):
        state["calls"].append(genre)
        if isinstance(state["answer"], Exception):
            raise state["answer"]
        return dict(state["answer"]) if state["answer"] is not None else None
    monkeypatch.setattr(audiofeat, "_measure", measure)
    return state


def _old(bpm, conf=0.4, song=SONG, **kw):
    """Wert, wie ihn die App bisher gespeichert hat (ohne „tempi“)."""
    f = {"bpm": bpm, "bpm_conf": conf, "key": "A Moll", "camelot": "8A", "key_conf": 0.6, "energy": 0.6, **kw}
    store.cache_set("audiofeat", store.track_key(song), f)
    return f


def _cached(song=SONG):
    return store.cache_get("audiofeat", store.track_key(song))


@pytest.mark.parametrize("bpm", [117.2, 104.0, None])
def test_wrong_old_tempo_is_measured_once_more(measured, bpm):
    _old(bpm)
    assert audiofeat.features(SONG)["bpm"] == 174.2 and _cached() == NEW
    audiofeat.features(SONG)
    assert measured["calls"] == [DNB]


def test_real_exception_is_asked_only_once(measured):
    """Drumstep mit 150 BPM passt nie in den Bereich – trotzdem nur einmal nachmessen."""
    _old(150.9)
    measured["answer"] = {**NEW, "bpm": 149.9, "tempi": [149.9]}
    assert [audiofeat.features(SONG)["bpm"] for _ in range(3)] == [149.9] * 3 and len(measured["calls"]) == 1


@pytest.mark.parametrize("genre, bpm, conf, want", [
    (DNB, 173.9, 0.4, 173.9),                                             # passt
    (DNB, 86.9, 0.4, 173.8),                                              # halbes Tempo: umrechnen genügt
    (DNB, 120.0, 1.0, 120.0),                                             # Angabe von Deezer
    ("Pop", 97.0, 0.4, 97.0),                                             # kein typischer Bereich – Fehler nicht erkennbar
])
def test_good_old_values_need_no_request(measured, genre, bpm, conf, want):
    song = Track("Lied", ["Wer"], isrc="DEX1", genre=genre)
    _old(bpm, conf)
    assert audiofeat.features(song)["bpm"] == want == _cached()["bpm"] and not measured["calls"]


def test_old_value_survives_a_failed_measurement(measured):
    old = _old(117.2)
    for problem in (None, ratelimit.LimitReached("deezer", 5, "Limit")):
        measured["answer"] = problem
        assert audiofeat.features(SONG) == old == _cached()               # beim nächsten Mal neuer Versuch
    measured["answer"] = {}                                               # Deezer hat keine Hörprobe mehr: Wert bleibt, Frage erledigt
    n = len(measured["calls"])
    for _ in range(2):
        f = audiofeat.features(SONG)
        assert (f["bpm"], f["camelot"], f["energy"]) == (117.2, "8A", 0.6)
    assert len(measured["calls"]) == n + 1


def test_limit_without_old_value_is_still_reported(measured):
    measured["answer"] = ratelimit.LimitReached("deezer", 5, "Limit")
    with pytest.raises(ratelimit.LimitReached):
        audiofeat.features(SONG)
    assert _cached() is None


def test_genre_known_later_settles_the_tempo(measured):
    """„Mix erstellen“ misst oft, bevor das Genre feststeht. Danach entscheidet es – ohne neue Abfrage und auf Dauer."""
    store.cache_set("audiofeat", "DEX1", {**NEW, "bpm": 116.9, "tempi": [116.9, 175.3], "energy": 0.5})
    unknown = Track("Lied", ["Wer"], isrc="DEX1")
    assert audiofeat.features(unknown)["bpm"] == 116.9
    f = audiofeat.features(SONG)
    assert f["bpm"] == 175.3 and f["energy"] == pytest.approx(0.58, abs=0.011)                # Tempo zählt zur Energie
    assert audiofeat.features(unknown) == f == _cached() and not measured["calls"]


def test_genre_comes_from_the_song_store(measured):
    unknown = Track("Lied", ["Wer", "Gast"])
    _old(117.2, song=unknown)
    store.song_put(genredb.keys_of(["Wer", "Gast"], "Lied"), {"title": "Lied", "artists": ["Wer", "Gast"], "genre": DNB}, {})
    assert audiofeat.features(unknown)["bpm"] == 174.2 and measured["calls"] == [DNB]


def test_deezer_tempo_wins_and_is_not_bent(measured):
    trap = Track("Anderes", ["Wer"], isrc="DEX2", genre="Trap / Future Bass")
    f = audiofeat.features(trap, deezer_bpm=95.04)
    assert (f["bpm"], f["bpm_conf"]) == (95.0, 1.0)                       # früher 142,6
    _old(142.6, 1.0, song=trap)
    assert audiofeat.features(trap, deezer_bpm=95.04)["bpm"] == 95.0      # auch bei schon verbogenen Werten
    assert audiofeat.features(SONG, deezer_bpm=87.0)["bpm"] == 174.0 and len(measured["calls"]) == 2
    assert audiofeat.features(Track("Lied", ["Wer"], isrc="DEX1"), deezer_bpm=87.0)["bpm"] == 174.0     # Genre schon berücksichtigt
    assert audiofeat.features(SONG, deezer_bpm=0)["bpm"] == 174.0         # Deezer meldet „unbekannt“ als 0


# ------------------------------------------------------------------ Mix erstellen
def test_genre_mix_measures_confirmed_songs_with_their_genre(monkeypatch):
    seen = {}
    monkeypatch.setattr(audiofeat, "features", lambda t: seen.update({t.title: t.genre}) or dict(NEW))
    items = [{"title": n, "artists": ["Wer"], "fit": 1.0, "seed": n == "bestätigt"} for n in ("bestätigt", "aus dem Radio")]
    for genre, want in (({"genre": DNB, "sub": None}, DNB), (None, None)):
        job = {"opts": mixgen.clean_opts({"level": "mixbar"}), "cancel": False, "genre": genre}
        mixgen._measure(job, [dict(i) for i in items], [])
        assert seen == {"bestätigt": want, "aus dem Radio": None}
