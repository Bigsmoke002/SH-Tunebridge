"""`tunebridge transfer` im Terminal: tat bis v0.14.0 nichts und sagte es nicht."""
import pytest
from typer.testing import CliRunner

from tunebridge import cli, ipc, transfer
from tunebridge.models import Library, Playlist, Track


class FakeService:
    name, title = "spotify", "Spotify"

    def __init__(self):
        self.lists, self.liked_songs, self.write = {}, [], True

    def can_write(self):
        return self.write

    def find(self, t):
        return None if t.title == "Unbekannt" else Track(t.title, t.artists, ids={"spotify": f"id-{t.title}"})

    def create_playlist(self, name, description=""):
        self.lists[name] = []
        return name

    def add_to_playlist(self, pid, tracks):
        self.lists[pid] += [t.title for t in tracks]

    def like(self, tracks):
        self.liked_songs += [t.title for t in tracks]


@pytest.fixture
def service(monkeypatch):
    s = FakeService()
    monkeypatch.setattr(transfer, "get_provider", lambda name: s)
    yield s
    ipc.release()


@pytest.fixture
def export(tmp_path):
    lib = Library("tidal", [Playlist("Laufen", [Track("Rio", ["Netsky"]), Track("Unbekannt", ["Chase & Status"])]),
                            Playlist("Leer")], [Track("Baddadan", ["Chase & Status"])])
    lib.save(tmp_path / "tidal.json")
    return str(tmp_path / "tidal.json")


def _run(*args):
    return CliRunner().invoke(cli.app, ["transfer", *args], env={"COLUMNS": "200"})


def test_dry_run_shows_what_is_missing_and_creates_nothing(service, export):
    r = _run(export, "spotify")
    assert r.exit_code == 0, r.output
    assert "Probelauf" in r.output and "Laufen" in r.output and "Chase & Status – Unbekannt" in r.output
    assert "--no-dry-run" in r.output                                  # wie es richtig losgeht
    assert service.lists == {} and service.liked_songs == []


def test_real_run_creates_playlists_and_likes(service, export):
    r = _run(export, "spotify", "--no-dry-run")
    assert r.exit_code == 0, r.output
    assert service.lists == {"Laufen": ["Rio"]} and service.liked_songs == ["Baddadan"]
    assert "Chase & Status – Unbekannt" in r.output and "Probelauf" not in r.output


def test_problems_are_said_out_loud(service, export, monkeypatch):
    service.write = False
    r = _run(export, "spotify", "--no-dry-run")
    assert r.exit_code == 1 and "nur zum Lesen verbunden" in r.output and service.lists == {}

    def offline(t):
        raise RuntimeError("Spotify: bitte anmelden")
    service.write = True
    monkeypatch.setattr(service, "find", offline)
    r = _run(export, "spotify")
    assert r.exit_code == 1 and "bitte anmelden" in r.output
    r = _run(export, "apple")
    assert r.exit_code != 0 and "tidal" in r.output                    # sagt, was geht


@pytest.mark.parametrize("text", [None, "kein JSON", "[1, 2]", '{"etwas": "anderes"}', '{"platform": "tidal", "playlists": [{"x": 1}]}'])
def test_wrong_file_is_a_short_message_not_a_crash(service, tmp_path, text):
    if text is not None:
        (tmp_path / "x.json").write_text(text, encoding="utf-8")
    r = _run(str(tmp_path / "x.json"), "spotify")
    assert r.exit_code == 2 and isinstance(r.exception, SystemExit), r.exception
    assert ("does not exist" if text is None else "kein Export") in r.output


def test_an_error_still_shows_what_was_done(service, tmp_path, monkeypatch):
    create = service.create_playlist
    monkeypatch.setattr(service, "create_playlist", lambda n: 1 / 0 if n == "Zwei" else create(n))
    Library("tidal", [Playlist(n, [Track("Rio", ["Netsky"])]) for n in ("Eins", "Zwei", "Drei")]).save(tmp_path / "x.json")
    r = _run(str(tmp_path / "x.json"), "spotify", "--no-dry-run")
    assert r.exit_code == 1 and service.lists == {"Eins": ["Rio"]}
    assert "Eins" in r.output and "Zwei: division by zero" in r.output and "Drei" not in r.output


def test_day_limit_and_names_with_brackets(service, tmp_path, monkeypatch):
    found = FakeService.find

    def limited(self, t):
        if t.title == "C":
            raise RuntimeError("Tageslimit erreicht")
        return found(self, t)
    monkeypatch.setattr(FakeService, "find", limited)
    songs = [Track(x, ["Wer"]) for x in ("A", "Unbekannt", "C", "D")]
    Library("tidal", [Playlist("[DnB] Liquid", songs)]).save(tmp_path / "x.json")
    r = _run(str(tmp_path / "x.json"), "spotify")
    assert r.exit_code == 0 and "[DnB] Liquid" in r.output.split("Fehlen")[1].split("Unbekannt")[0], r.output
    assert "Wer – Unbekannt  (nicht gefunden)" in r.output and "Wer – D  (nicht mehr gesucht)" in r.output
    assert "Tageslimit erreicht" in r.output


@pytest.mark.parametrize("args", [("transfer", "x.json", "spotify"), ("export", "spotify")])
def test_not_while_the_app_is_running(args, monkeypatch, export):
    """Zugänge wie der von SoundCloud gelten nur einmal: App und Terminal dürfen nicht beide erneuern."""
    monkeypatch.setattr(ipc, "claim", lambda: False)
    monkeypatch.setattr(cli, "get_provider", lambda name: pytest.fail("Dienst trotzdem benutzt"))
    r = CliRunner().invoke(cli.app, [export if a == "x.json" else a for a in args])
    assert r.exit_code == 1 and "läuft gerade als App" in r.output
