"""Lokale KI und eigener KI-Server: Der Server bleibt an, solange die App läuft – egal, welcher Thread ihn startet."""
import sys
import threading
import time
from pathlib import Path

import pytest

from tunebridge import ai, llm, osutil


@pytest.fixture
def sleeper(tmp_path, monkeypatch):
    """Statt llama-server ein harmloses Programm, das nur wartet."""
    exe = tmp_path / "llama-server"
    exe.write_text(f"#!{sys.executable}\nimport time\ntime.sleep(60)\n")
    exe.chmod(0o755)
    model = tmp_path / "modell.gguf"
    model.write_bytes(b"x")
    monkeypatch.setattr(llm, "server_bin", lambda variant: exe)
    monkeypatch.setattr(llm, "model_path", lambda mid: model)
    monkeypatch.setattr(llm, "base_dir", lambda: tmp_path)
    monkeypatch.setattr(llm, "_runner", llm._Runner())
    yield {"device": "cpu", "model": next(iter(llm.MODELS)), "gpu": None}
    llm.stop()


@pytest.mark.skipif(not osutil.LINUX, reason="Signal beim Ende der Eltern gibt es nur unter Linux")
def test_server_survives_short_lived_thread(sleeper):
    t = threading.Thread(target=llm._start, args=(sleeper,))     # wie llm.warm()
    t.start()
    t.join()
    time.sleep(0.5)
    assert llm._runner.proc.poll() is None, "Server wurde mit dem startenden Thread beendet"
    llm.stop()
    assert llm._runner.proc is None


@pytest.mark.skipif(not osutil.LINUX, reason="Signal beim Ende der Eltern gibt es nur unter Linux")
def test_server_still_dies_with_app(tmp_path):
    """Wird die App hart beendet, darf der Server nicht übrig bleiben."""
    import os
    import subprocess
    code = ("import os, sys\n"
            "from tunebridge import osutil\n"
            "p = osutil.popen_with_app([sys.executable, '-c', 'import time; time.sleep(60)'],"
            " preexec_fn=osutil.die_with_parent)\n"
            "print(p.pid, flush=True)\n"
            "os._exit(1)\n")
    r = subprocess.run([sys.executable, "-c", code], stdout=subprocess.PIPE, text=True, timeout=30)
    pid = int(r.stdout)
    for _ in range(50):
        try:
            if Path(f"/proc/{pid}/stat").read_text().rsplit(")", 1)[1].split()[0] == "Z":
                return
        except (FileNotFoundError, ProcessLookupError):
            return
        time.sleep(0.1)
    os.kill(pid, 15)
    pytest.fail("Server lief nach dem Ende der App weiter")


def test_own_server_is_asked(monkeypatch):
    seen = {}

    def fake(url, key, model, prompt, max_tokens, local=False):
        seen.update(url=url, model=model, local=local)
        return "Antwort"
    monkeypatch.setattr(ai, "ready", lambda p=None: (True, ""))
    monkeypatch.setattr(ai, "settings", lambda: {**ai.DEFAULTS, "use": ["eigen"], "provider": "eigen",
                                                  "eigen_url": "http://127.0.0.1:9/v1", "models": {"eigen": "mein-modell"}})
    monkeypatch.setattr(ai, "_openai_compatible", fake)
    assert ai.ask("Frage", provider="eigen") == "Antwort"
    assert seen == {"url": "http://127.0.0.1:9/v1", "model": "mein-modell", "local": True}
