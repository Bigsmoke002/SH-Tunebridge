"""Begleiter (Tray/Schwebe-Icon): bekommt seine Einstellungen gleich beim Start mit und startet nur einmal."""
import json

import pytest


def test_companion_gets_cfg_and_starts_once(monkeypatch):
    pytest.importorskip("PySide6.QtWidgets")
    from tunebridge import store
    from tunebridge.web import app as web
    started = []

    class P:
        def __init__(self, cmd, env=None, **k):
            started.append(env)

        def poll(self):
            return None
    monkeypatch.setattr("subprocess.Popen", P)
    monkeypatch.setattr(web, "_companion", {"proc": None})
    monkeypatch.setattr(web, "companion_reachable", lambda: True)
    web.companion_ensure()
    assert started == []                                   # beides aus -> kein Prozess
    store.meta_set("companion", json.dumps({"tray": False, "bubble": True}))
    web.companion_ensure()
    web.companion_ensure()
    assert len(started) == 1
    assert json.loads(started[0]["TUNEBRIDGE_COMPANION_CFG"])["bubble"] is True


def test_companion_only_with_the_app(monkeypatch):
    """Der Begleiter spricht nur mit der App selbst – im Entwickler-Modus „ui“ gibt es keine Verbindung für ihn."""
    pytest.importorskip("PySide6.QtWidgets")
    from tunebridge import store
    from tunebridge.web import app as web
    started = []
    monkeypatch.setattr(web, "_companion_start", lambda cfg: started.append(cfg))
    store.meta_set("companion", json.dumps({"tray": True, "bubble": False}))
    web.companion_ensure()
    assert started == []
