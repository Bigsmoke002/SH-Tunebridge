"""Unsichere Treffer: keine automatische Tempo-Suche, Rückfrage „Stimmt/Falsch“, Fingerabdruck erst nach „Stimmt“.
„Falsch erkannt“ vergisst auch einen schon gespeicherten Fingerabdruck."""

import shutil
import wave

import numpy as np
from fastapi.testclient import TestClient

from tunebridge import store
from tunebridge.models import Track
from tunebridge.recognize import engines, localfp, variants
from tunebridge.web import app as web


async def _coro(v):
    return v


def _setup(monkeypatch, tmp_path, skew):
    p = tmp_path / "a.wav"
    with wave.open(str(p), "wb") as w:
        w.setnchannels(1), w.setsampwidth(2), w.setframerate(11025)
        w.writeframes((np.random.default_rng(3).normal(0, 6000, 11025 * 6)).astype("<i2").tobytes())
    monkeypatch.setattr(web.capture, "record", lambda src, sec: shutil.copy(p, tmp_path / "rec.wav"))
    hit = engines.Recognition(engine="shazam", title="Song", artists=["Band"], skew=skew)
    monkeypatch.setattr(web, "recognize", lambda wav, eng: _coro(engines.Result(hit, 1, [hit], {})))
    monkeypatch.setattr(web, "enrich", lambda rec, *a: (Track(title=rec.title, artists=rec.artists), {}))
    found, learned = [], []
    monkeypatch.setattr(variants, "find", lambda *a, **k: found.append(k) or _coro(None))
    monkeypatch.setattr(localfp, "remember", lambda *a: learned.append(a))
    return TestClient(web.app), found, learned


def test_unsicherer_treffer_ohne_automatische_tempo_suche(monkeypatch, tmp_path):
    cl, found, learned = _setup(monkeypatch, tmp_path, skew=0.08)
    r = cl.post("/api/listen", json={"seconds": 5}).json()
    assert r["found"] and r["extra"]["unsure"] is True and r["tempo_offer"] is True
    assert found == [] and learned == []           # keine Zusatz-Anfragen, nichts gemerkt
    v = cl.post(f"/api/recognition/{r['id']}/verdict", json={"ok": True}).json()
    assert v["learned"] is True and len(learned) == 1
    assert "unsure" not in v["extra"] and v["extra"]["confirmed"] is True


def test_falsch_loescht_eintrag(monkeypatch, tmp_path):
    cl, _, learned = _setup(monkeypatch, tmp_path, skew=0.08)
    r = cl.post("/api/listen", json={"seconds": 5}).json()
    v = cl.post(f"/api/recognition/{r['id']}/verdict", json={"ok": False}).json()
    assert v["deleted"] is True and store.get_recognition(r["id"]) is None and learned == []
    assert cl.post(f"/api/recognition/{r['id']}/verdict", json={"ok": True}).status_code == 404


def test_sicherer_treffer_wird_sofort_gemerkt(monkeypatch, tmp_path):
    cl, found, learned = _setup(monkeypatch, tmp_path, skew=0.0)
    r = cl.post("/api/listen", json={"seconds": 5}).json()
    assert r["found"] and not r["extra"].get("unsure") and not r["tempo_offer"]
    assert found == [] and len(learned) == 1


# ------------------------------------------------------------------ „Falsch erkannt“ vergisst den gespeicherten Fingerabdruck
def _real(monkeypatch, tmp_path, skew=0.0, isrc=None):
    """Wie _setup, aber mit echtem Fingerabdruck-Speicher."""
    keep = localfp.remember
    cl, _, _ = _setup(monkeypatch, tmp_path, skew)
    monkeypatch.setattr(localfp, "remember", keep)
    hit = engines.Recognition(engine="shazam", title="Song", artists=["Band"], skew=skew, isrc=isrc)
    asked = []
    monkeypatch.setattr(web, "recognize", lambda wav, eng: asked.append(1) or _coro(engines.Result(hit, 1, [hit], {})))
    # wie enrich(): Ergebnis landet im Song-Speicher, sonst greift der lokale Wiedererkenner nicht
    def fake_enrich(rec, *a):
        from tunebridge import songcache
        t, x = Track(title=rec.title, artists=rec.artists, isrc="AUSDEEZER123"), {"speed": rec.speed}
        songcache.save(rec, t, x)
        return t, x
    monkeypatch.setattr(web, "enrich", fake_enrich)
    return cl, asked


def _refs():
    with store._conn() as c:
        return {r[0] for r in c.execute("SELECT DISTINCT ref FROM fingerprints")}


def _wrong(cl, rid):
    assert cl.post(f"/api/recognition/{rid}/verdict", json={"ok": False}).json()["deleted"] is True


def test_falsch_vergisst_gespeicherten_fingerabdruck(monkeypatch, tmp_path):
    cl, asked = _real(monkeypatch, tmp_path, isrc="VONSHAZAM001")
    store.fp_add("andere|musik@1.0", [(1, 1), (2, 2)])
    r = cl.post("/api/listen", json={"seconds": 5}).json()
    assert _refs() == {"VONSHAZAM001@1.0", "andere|musik@1.0"}      # Kennung von Shazam, nicht die aus dem Song-Eintrag
    _wrong(cl, r["id"])
    assert _refs() == {"andere|musik@1.0"}
    assert not cl.post("/api/listen", json={"seconds": 5}).json().get("local") and len(asked) == 2    # fragt wieder nach


def test_falsch_nach_lokaler_erkennung(monkeypatch, tmp_path):
    cl, asked = _real(monkeypatch, tmp_path)
    cl.post("/api/listen", json={"seconds": 5})
    r = cl.post("/api/listen", json={"seconds": 5}).json()
    assert r["local"] is True and len(asked) == 1                   # zweites Mal ohne Shazam
    _wrong(cl, r["id"])
    assert _refs() == set()                                         # sonst käme derselbe falsche Song sofort wieder
    assert not cl.post("/api/listen", json={"seconds": 5}).json().get("local")


def test_falsch_auch_nach_neu_laden_und_bei_alten_eintraegen(monkeypatch, tmp_path):
    cl, _ = _real(monkeypatch, tmp_path, isrc="VONSHAZAM001")
    r = cl.post("/api/listen", json={"seconds": 5}).json()
    assert cl.post(f"/api/recognition/{r['id']}/refresh").status_code == 200
    _wrong(cl, r["id"])
    assert _refs() == set()
    # Eintrag von vor dieser Version: Kennung aus Künstler und Titel
    store.fp_add("band|song@1.0", [(1, 1)])
    store.fp_add("band|song@0.85", [(1, 1)])
    _wrong(cl, store.add_recognition("desktop", "shazam", 1, Track(title="Song", artists=["Band"]), {"speed": 0.85}))
    assert _refs() == {"band|song@1.0"}


def test_unsicher_falsch_laesst_gute_fingerabdruecke(monkeypatch, tmp_path):
    cl, _ = _real(monkeypatch, tmp_path, skew=0.08)
    store.fp_add("band|song@1.0", [(1, 1)])                         # früher sicher erkannt
    r = cl.post("/api/listen", json={"seconds": 5}).json()
    assert r["extra"]["unsure"] is True
    assert cl.post(f"/api/recognition/{r['id']}/refresh").json()["extra"]["unsure"] is True      # Rückfrage bleibt
    _wrong(cl, r["id"])
    assert _refs() == {"band|song@1.0"} and not web._UNSURE.get(r["id"])


def test_falsch_beim_handy_eintrag_laesst_fingerabdruecke_vom_pc(monkeypatch, tmp_path):
    cl, _ = _real(monkeypatch, tmp_path)
    store.fp_add("band|song@1.0", [(1, 1)])
    _wrong(cl, store.add_recognition("handy", "shazam", 1, Track(title="Song", artists=["Band"]), {"handy": True}))
    assert _refs() == {"band|song@1.0"}
