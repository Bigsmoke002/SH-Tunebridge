"""Tempo/Tonart: Ein Netzfehler oder das Deezer-Limit ist nicht „keine Hörprobe“ – sonst bliebe der Song
ein halbes Jahr ohne Werte."""
import httpx
import pytest
from fastapi.testclient import TestClient

from tunebridge import audiofeat, enrich, mixmatch, preview, ratelimit, store
from tunebridge.models import Track

SONG = Track("Lied", ["Wer"], isrc="DEX1")
API = "https://api.deezer.com/"


@pytest.fixture
def deezer(monkeypatch):
    """Deezer-Ersatz: answer(url) -> httpx.Response oder Ausnahme. Beide Wege (Adresse + Suche) laufen darüber."""
    state = {"answer": None, "calls": 0}

    def get(url, **kw):
        state["calls"] += 1
        r = state["answer"](url)
        if isinstance(r, Exception):
            raise r
        r.request = httpx.Request("GET", url)
        return r

    class Client:
        pass
    Client.get = staticmethod(get)
    monkeypatch.setattr(preview, "_http", Client)
    monkeypatch.setattr(enrich, "_http", Client)
    monkeypatch.setattr(ratelimit, "blocked", lambda *a, **k: 5.0)
    monkeypatch.setattr(audiofeat, "analyse", lambda data, genre=None: {"bpm": 120.0, "bpm_conf": 1, "camelot": "8A", "key": "A Moll"})
    return state


def _stored():
    return store.cache_get("audiofeat", store.track_key(SONG))


def _ok(url):
    if url.startswith(API):
        return httpx.Response(200, json={"id": 1, "preview": "https://cdn.dzcdn.net/x.mp3"})
    return httpx.Response(200, content=b"x" * 20_000)


@pytest.mark.parametrize("answer", [
    lambda url: httpx.ConnectError("kein Netz"),
    lambda url: httpx.Response(503, text="kaputt"),
    lambda url: httpx.Response(200, text="<html>Wartung</html>"),
    lambda url: _ok(url) if url.startswith(API) else httpx.ReadTimeout("Hörprobe lädt nicht"),
])
def test_network_error_is_not_remembered(deezer, answer):
    deezer["answer"] = answer
    assert audiofeat.features(SONG) is None
    assert _stored() is None
    deezer["answer"] = _ok                              # Netz wieder da -> Werte kommen
    assert audiofeat.features(SONG)["bpm"] == 120.0


@pytest.mark.parametrize("answer", [
    lambda url: ratelimit.LimitReached("deezer", 5, "Limit"),
    lambda url: httpx.Response(200, json={"error": {"code": 4, "message": "Quota limit exceeded"}}),
])
def test_limit_is_reported_and_not_remembered(deezer, answer):
    deezer["answer"] = answer
    with pytest.raises(ratelimit.LimitReached):
        audiofeat.features(SONG)
    assert _stored() is None
    from tunebridge.web.app import app
    r = TestClient(app).get("/api/audiofeat", params={"artist": "Wer", "title": "Lied"})
    assert r.status_code == 429 and "nochmal" in r.json()["detail"]
    assert "nochmal" in mixmatch.find(SONG)["error"]


def test_no_preview_is_remembered(deezer):
    deezer["answer"] = lambda url: httpx.Response(200, json={"data": []} if "/search" in url else
                                                  {"error": {"code": 800, "message": "no data"}})
    assert audiofeat.features(SONG) is None
    assert _stored() == {}
    n = deezer["calls"]
    assert audiofeat.features(SONG) is None and deezer["calls"] == n      # nicht noch einmal gefragt


def test_expired_link_falls_back_to_fresh_one(deezer):
    deezer["answer"] = lambda url: httpx.Response(403) if "alt" in url else _ok(url)
    t = Track("Lied", ["Wer"], isrc="DEX1", preview_url="https://cdn.dzcdn.net/alt.mp3")
    assert audiofeat.features(t)["bpm"] == 120.0


def test_player_still_gets_no_error(deezer):
    """Reinhören (preview.resolve) bleibt wie bisher: ohne Netz „keine Hörprobe“, kein Absturz."""
    deezer["answer"] = lambda url: httpx.ConnectError("kein Netz")
    with pytest.raises(FileNotFoundError):
        preview.resolve(isrc="DEX1", artist="Wer", title="Lied")
