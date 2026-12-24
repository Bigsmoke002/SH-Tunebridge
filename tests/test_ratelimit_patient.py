"""Große Playlists sortieren: Limit-Pausen werden abgewartet, unvollständige Ergebnisse nicht gespeichert."""
import time
from collections import deque
from dataclasses import replace

import pytest

from tunebridge import ratelimit


@pytest.fixture
def lim(monkeypatch):
    l = ratelimit._Limit("Test", 2, 1.0, pause=0.6)
    monkeypatch.setitem(ratelimit.LIMITS, "test", l)
    return l


def test_normal_mode_skips_during_pause_and_marks_skipped(lim):
    ratelimit.reset_skipped()
    ratelimit.blocked("test", 0.6)
    with pytest.raises(ratelimit.LimitReached):
        ratelimit.wait_sync("test", max_wait=0.1)
    assert ratelimit.skipped()


def test_patient_mode_waits_out_pause(lim):
    ratelimit.reset_skipped()
    ratelimit.blocked("test", 0.6)
    t0 = time.time()
    with ratelimit.patient(max_wait=5):
        assert ratelimit.is_patient()
        ratelimit.wait_sync("test", max_wait=0.1)
    assert time.time() - t0 >= 0.5
    assert not ratelimit.skipped() and not ratelimit.is_patient()


def test_patient_mode_gives_up_on_very_long_pause(lim):
    ratelimit.reset_skipped()
    ratelimit.blocked("test", 600)
    with ratelimit.patient(max_wait=1), pytest.raises(ratelimit.LimitReached):
        ratelimit.wait_sync("test")
    assert ratelimit.skipped()


def test_incomplete_result_is_not_cached(monkeypatch):
    from tunebridge import consent, enrich, songcache
    from tunebridge.models import Track
    from tunebridge.recognize.engines import Recognition
    saved = []
    monkeypatch.setattr(consent, "local", lambda k: True)
    monkeypatch.setattr(songcache, "lookup", lambda rec: None)
    monkeypatch.setattr(songcache, "save", lambda *a: saved.append(a))
    monkeypatch.setattr(enrich, "_known", lambda *a: None)

    def online(rec, skip):
        if skip:
            ratelimit._tl.skipped = True
        return Track(title=rec.title, artists=rec.artists), {}
    rec = Recognition(engine="link", title="Song", artists=["Artist"])
    monkeypatch.setattr(enrich, "_enrich_online", lambda r: online(r, True))
    _, extra = enrich.enrich(rec)
    assert extra.get("incomplete") and not saved
    monkeypatch.setattr(enrich, "_enrich_online", lambda r: online(r, False))
    enrich.enrich(rec)
    assert len(saved) == 1


def test_cached_hit_without_genre_is_refreshed_when_sorting(monkeypatch):
    from tunebridge import consent, enrich, songcache
    from tunebridge.models import Track
    from tunebridge.recognize.engines import Recognition
    monkeypatch.setattr(consent, "local", lambda k: True)
    monkeypatch.setattr(songcache, "lookup", lambda rec: (Track(title="Song", artists=["A"]), {}))
    monkeypatch.setattr(songcache, "save", lambda *a: None)
    monkeypatch.setattr(enrich, "_known", lambda *a: None)
    calls = []
    monkeypatch.setattr(enrich, "_enrich_online", lambda r: calls.append(1) or (Track(title="Song", artists=["A"], genre="Techno"), {}))
    rec = Recognition(engine="link", title="Song", artists=["A"])
    enrich.enrich(rec)
    assert not calls                                    # normal: Speicher reicht
    with ratelimit.patient():
        t, _ = enrich.enrich(rec)
    assert calls and t.genre == "Techno"                # beim Sortieren: ohne Genre -> neu nachschlagen


class _Clock:
    """Angehaltene Uhr: Die Zeit vergeht nur, wenn der Test es sagt."""
    def __init__(self):
        self.t = 1000.0

    def time(self) -> float:
        return self.t


def _burst(name, step, monkeypatch) -> tuple:
    """Viele Anfragen auf einmal -> (Limit, wann jede rausgeht, was die Anzeige dabei höchstens zählt)"""
    lim, clock = replace(ratelimit.LIMITS[name], hits=deque(), paused_until=0.0), _Clock()
    monkeypatch.setitem(ratelimit.LIMITS, name, lim)
    monkeypatch.setattr(ratelimit, "time", clock)
    sent, used = [], 0
    for _ in range(lim.count * 4 + 1):
        sent.append(clock.t + ratelimit._reserve(name, max_wait=9999))
        used = max(used, next(x["used"] for x in ratelimit.state() if x["id"] == name))
        clock.t += step
    return lim, sent, used


@pytest.mark.parametrize("step", [0.0, 0.05])                # alle im selben Augenblick / dicht hintereinander
@pytest.mark.parametrize("name", list(ratelimit.LIMITS))
def test_many_requests_at_once_stay_within_the_budget(name, step, monkeypatch):
    """Auch wer erst wartet, zählt mit: In keinem Zeitfenster gehen mehr Anfragen raus als erlaubt."""
    lim, sent, _ = _burst(name, step, monkeypatch)
    assert sent == sorted(sent)
    assert max(sum(t <= x < t + lim.window - 1e-6 for x in sent) for t in sent) <= lim.count


def test_display_counts_only_requests_already_sent(monkeypatch):
    """„Shazam: 14/10 Anfragen in der letzten Minute“ gab es, weil Wartende mitzählten."""
    lim, _, used = _burst("shazam", 0.5, monkeypatch)
    assert used == lim.count
