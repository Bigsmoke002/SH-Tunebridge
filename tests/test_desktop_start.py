"""Start der Desktop-App: Qt muss geladen sein, bevor andere Threads es brauchen können."""
import importlib.abc
import importlib.machinery
import sys
import time

import pytest

from tunebridge import desktop, inproc, osutil

FAKED = ("PySide6", "webview")


class FakeModules(importlib.abc.MetaPathFinder, importlib.abc.Loader):
    """Leere Ersatz-Module für Qt und pywebview (fehlen in der Testumgebung). Merkt sich, wann was geladen wurde."""

    def __init__(self, log: list):
        self.log = log

    def find_spec(self, name, path=None, target=None):
        return importlib.machinery.ModuleSpec(name, self, is_package=True) if name.split(".")[0] in FAKED else None

    def create_module(self, spec):
        return None

    def exec_module(self, module):
        self.log.append(module.__name__)


@pytest.fixture
def log(monkeypatch):
    out: list = []
    for name in [m for m in sys.modules if m.split(".")[0] in FAKED]:
        monkeypatch.delitem(sys.modules, name)
    monkeypatch.setattr(sys, "meta_path", [FakeModules(out), *sys.meta_path])
    yield out
    for name in [m for m in sys.modules if m.split(".")[0] in FAKED]:
        del sys.modules[name]


def test_qt_is_loaded_before_other_threads_start(log, monkeypatch):
    """Laden zwei Threads PySide6 gleichzeitig, stürzt die App ab (selten, deshalb hier nur die Reihenfolge)."""
    monkeypatch.delenv("APPIMAGE", raising=False)
    for name, value in (("LINUX", True), ("WINDOWS", False), ("MACOS", False)):
        monkeypatch.setattr(osutil, name, value)
    monkeypatch.setattr(desktop, "_single", lambda: True)
    monkeypatch.setattr(desktop, "_qt_env", lambda: None)
    monkeypatch.setattr(desktop, "_quit", lambda: None)
    monkeypatch.setattr(desktop, "_window_failed", lambda e: log.append("ende"))     # das Ersatz-Fenster kann nichts
    monkeypatch.setattr(inproc.CORE, "start", lambda *a: log.append("kern"))
    monkeypatch.setattr(desktop, "_serve_ipc", lambda *a: log.append("ipc"))
    monkeypatch.setattr(desktop, "_companion_early", lambda: log.append("begleiter"))
    desktop.run()
    for _ in range(100):
        if "begleiter" in log:
            break
        time.sleep(0.05)
    assert {"kern", "ipc", "begleiter", "ende"} <= set(log)
    first = min(log.index(x) for x in ("kern", "ipc", "begleiter"))
    assert "PySide6.QtWebEngineWidgets" in log[:first], log
