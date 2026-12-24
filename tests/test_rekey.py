"""Song-Kennungen für alle Schriften: verschiedene Songs dürfen nie dieselbe Kennung bekommen, und die schon
gespeicherten Kennungen werden mit vorheriger Sicherung umgerechnet (Datenbank v5)."""
import json
import sqlite3
import time
from dataclasses import asdict

import pytest

from tunebridge import audiofeat, autosync, backup, dupes, genredb, rekey, remixes, songcache, store
from tunebridge.matching import best_match, name_key, normalize, normalize_ascii
from tunebridge.models import Track

KINO = Track("Группа крови", ["Кино"], genre="Rock / Metal")
DORA = Track("Дорадура", ["Дора"], genre="Pop")
YOASOBI = Track("夜に駆ける", ["YOASOBI"], genre="Pop")
IDOL = Track("アイドル", ["YOASOBI"], genre="Pop")
LATIN = Track("Déjà Vu (VIP) – Straße & Co", ["Beyoncé", "Mø"], genre="Pop")


# ------------------------------------------------------------------ Kennung
def test_other_scripts_get_their_own_key():
    songs = [KINO, DORA, YOASOBI, IDOL, Track("봄날", ["방탄소년단"]), Track("สวัสดี", ["ไทย"]), Track("???", ["XXX"]),
             Track("!!!", ["XXX"]), Track("🔥", ["XXX"]), Track("Ø", ["XXX"])]
    keys = [store.track_key(t) for t in songs]
    assert len(set(keys)) == len(songs)
    assert all(not k.startswith("|") and not k.endswith("|") for k in keys)
    assert store.track_key(YOASOBI) == "yoasobi|夜に駆ける"
    for t in songs:
        assert store.track_key(t) == songcache.keys(t)[0] == genredb.keys_of(t.artists, t.title)[0]


@pytest.mark.parametrize("a,b", [
    ("が", "か\u3099"), ("ｶﾞ", "ガ"), ("한글", "한글"), ("ЁЛКА", "ёлка"), ("ΣΑΣ", "σας"),
    ("「夜に駆ける」", "夜に駆ける"), ("米津玄師、菅田将暉", "米津玄師・菅田将暉"), ("❤️ Любовь", "любовь"),
])
def test_same_name_in_different_spelling(a, b):
    assert normalize(a) == normalize(b) != ""


def test_marks_of_other_scripts_are_kept():
    assert normalize("हिन्दी") != normalize("हनद") and normalize("か") != normalize("が")


@pytest.mark.parametrize("text", ["Déjà Vu (feat. X) [Official Video]", "Straße", "MØ", "Don’t Stop…", "A – B", "ＡＢＣ", "½ 🔥 Ⅳ",
                                  "Hawaiʻi", "Rock & Roll", "a_b", ""])
def test_latin_keys_never_change(text):
    """Diese Kennungen stehen in Datenbanken und in der Gemeinschafts-Datenbank."""
    assert normalize(text) == rekey._old(text) == normalize_ascii(text)


def test_genre_tags_stay_latin():
    from tunebridge.genres import learn
    assert learn.is_noise("русский") and learn.is_noise("ロック") and not learn.is_noise("sigilkore")


def test_matching_other_scripts():
    assert best_match(IDOL, [YOASOBI, Track("アイドル", ["YOASOBI"])]).candidate.title == "アイドル"
    assert best_match(IDOL, [YOASOBI]) is None
    assert best_match(Track("???", ["XXX"]), [Track("Changes", ["XXX"])]) is None
    assert best_match(Track("???", ["XXX"]), [Track("???", ["XXX"])])


def test_duplicates_and_versions_other_scripts():
    a, b = asdict(KINO), asdict(DORA)
    assert not set(dupes.song_keys(a)) & set(dupes.song_keys(b)) and dupes.base_key(a) != dupes.base_key(b)
    assert not remixes._same_artist("Кино", "Дора") and remixes._same_artist("Кино", "КИНО")
    assert remixes._norm("Beyoncé & Jay-Z") == "beyonceandjayz" and remixes._norm("???") == "???"


def test_playlist_keeps_both_songs():
    assert store.add_to_playlist("P", KINO) and store.add_to_playlist("P", DORA)
    assert not store.add_to_playlist("P", KINO)
    store.remove_from_playlist("P", store.track_key(KINO))
    assert [t.title for t in store.local_playlists()[0].tracks] == [DORA.title]


# ------------------------------------------------------------------ Umstellung
def _old(t: Track) -> str:
    return rekey.old_key(t.artist, t.title)


@pytest.fixture
def v4(monkeypatch):
    """Datenbank, wie v0.14.0 sie hinterlassen hat."""
    monkeypatch.delenv("TUNEBRIDGE_BACKUP_DIR", raising=False)
    c = sqlite3.connect(store.DB)
    for i, sql in enumerate(store.MIGRATIONS[:4]):
        c.executescript(sql + f"PRAGMA user_version={i + 1};")
    c.executescript(genredb._SCHEMA)
    j = lambda t: json.dumps(asdict(t), ensure_ascii=False)  # noqa: E731
    now = time.time()
    c.executemany("INSERT INTO playlists(name) VALUES(?)", [("A",), ("B",)])
    c.executemany("INSERT INTO entries(playlist,track,key,ts,host) VALUES(?,?,?,1,'pc')", [
        ("A", j(KINO), "|"), ("B", j(DORA), "|"), ("B", j(YOASOBI), "yoasobi|"), ("A", j(LATIN), _old(LATIN)),
        ("A", j(Track("Freezi ツ", ["X"])), "x|freezi"), ("A", j(Track("Später", ["Y"], isrc="DE1")), "y|spater")])
    c.executemany("INSERT INTO songs(key,track,extra,ts,used) VALUES(?,?,'{}',?,0)", [
        ("|", j(KINO), now), ("yoasobi|", j(YOASOBI), now), ("JP1", j(YOASOBI), now),
        ("x|freezi", j(Track("Freezi ツ", ["X"])), now), ("beyonce|deja vu vip strae and co", j(LATIN), now)])
    val = json.dumps({"bpm": 100})
    c.executemany("INSERT INTO cache(ns,key,value,ts) VALUES(?,?,?,?)", [(ns, k, v, now) for ns, k, v in [
        ("audiofeat", "|", val), ("audiofeat", "x|freezi", val), ("audiofeat", _old(LATIN), val), ("audiofeat", "DE9", "{}"),
        ("match:tidal", "yoasobi|", val), ("itunes_song", "|", val), ("ai_mark", "yoasobi|", '{"mark": "ja"}'),
        ("ai_mark", "|", '{"mark": "ja"}'), ("musicbrainz", "+x|titel", val), ("musicbrainz", "a+b|titel", val),
        ("musicbrainz", "artist:123", val), ("cover_lookup", "кино|", val)]])
    c.executemany("INSERT INTO fingerprints(hash,ref,t) VALUES(1,?,0)", [("|@1.0",), ("x|freezi@1.08",), ("DE1@1.0",)])
    c.execute("INSERT INTO genre_votes(key,alt,artist,title,genre,uid,ts) VALUES('|',NULL,'Кино, Гость','Группа крови','Pop','u1',1)")
    c.execute("INSERT INTO genre_votes(key,alt,artist,title,genre,uid,ts) VALUES('JP1','yoasobi|','YOASOBI','夜に駆ける','Pop','u2',1)")
    c.commit()
    c.close()
    store._migrated.discard(str(store.DB))
    genredb._ready.discard(str(store.DB))
    return store.DB


def _cache(ns: str) -> set[str]:
    with store._conn() as c:
        return {r[0] for r in c.execute("SELECT key FROM cache WHERE ns=?", (ns,))}


def test_migration_moves_own_data_and_drops_mixed_cache(v4):
    assert store.stats()["schema"] == store.SCHEMA_VERSION == 5
    entries = {(e["track"]["title"], e["key"]) for n in ("A", "B") for e in store.playlist_entries(n)}
    assert entries == {("Группа крови", "кино|группа крови"), ("Дорадура", "дора|дорадура"), ("夜に駆ける", "yoasobi|夜に駆ける"),
                       (LATIN.title, _old(LATIN)), ("Freezi ツ", "x|freezi ツ"), ("Später", "y|spater")}
    with store._conn() as c:
        assert {r[0] for r in c.execute("SELECT key FROM songs")} == {"JP1", "x|freezi ツ", "beyonce|deja vu vip strae and co"}
        assert {r[0] for r in c.execute("SELECT ref FROM fingerprints")} == {"x|freezi ツ@1.08", "DE1@1.0"}
    assert _cache("audiofeat") == {"x|freezi ツ", _old(LATIN)}          # „|“ gemischt, DE9 = alter Fehlversuch
    assert _cache("match:tidal") == _cache("itunes_song") == set()
    assert _cache("ai_mark") == {"yoasobi|夜に駆ける", "|"}             # eindeutig umgerechnet, unklar bleibt liegen
    assert _cache("musicbrainz") == {"a+b|titel", "artist:123"} and _cache("cover_lookup") == {"кино|"}
    assert genredb.own(["Кино"], "Группа крови")["genre"] == "Pop" and genredb.own(["YOASOBI"], "夜に駆ける")["uid"] == "u2"
    assert genredb.own(["Дора"], "Дорадура") is None


def test_migration_makes_restorable_backup_once(v4):
    store.stats()
    made = backup.list_backups()
    assert [(b["kind"], b["schema"], b["stats"]["entries"]) for b in made] == [("vor-umstellung", 4, 6)]
    store._migrated.clear()
    store.stats()
    assert len(backup.list_backups()) == 1                               # nur beim Umstellen
    backup.restore(backup.backup_dir() / made[0]["name"], "replace")      # alter Stand -> wird beim Einspielen umgestellt
    assert {e["key"] for e in store.playlist_entries("B")} == {"дора|дорадура", "yoasobi|夜に駆ける"}


def test_failed_backup_or_step_changes_nothing(v4, monkeypatch):
    real = backup.before_migration

    def full(c):
        raise OSError("Platte voll")
    monkeypatch.setattr(backup, "before_migration", full)
    assert store.stats()["schema"] == 4                                  # App läuft trotzdem
    assert {e["key"] for e in store.playlist_entries("B")} == {"|", "yoasobi|"}
    monkeypatch.setattr(backup, "before_migration", real)

    run = rekey.run

    def broken(c):
        run(c)
        raise ValueError("mittendrin")
    monkeypatch.setattr(rekey, "run", broken)
    store._migrated.clear()
    assert store.stats()["schema"] == 4
    assert {e["key"] for e in store.playlist_entries("B")} == {"|", "yoasobi|"}
    monkeypatch.setattr(rekey, "run", run)
    store._migrated.clear()                                              # nächster Start
    assert store.stats()["schema"] == 5 and store.playlist_entries("A")
    assert len(backup.list_backups()) == 2           # auch in derselben Sekunde: jede Sicherung bleibt für sich stehen


def test_backup_falls_back_when_folder_is_missing(v4, monkeypatch, tmp_path):
    (tmp_path / "datei").write_text("x")
    monkeypatch.setenv("TUNEBRIDGE_BACKUP_DIR", str(tmp_path / "datei" / "ordner"))
    assert store.stats()["schema"] == 5
    assert list((store.DB.parent / "backups").glob("*vor-umstellung.tbbackup"))


def test_many_threads_at_start(v4):
    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(8) as ex:
        assert {r["schema"] for r in ex.map(lambda _: store.stats(), range(16))} == {5}
    assert len(backup.list_backups()) == 1


def test_new_database_needs_no_backup():
    assert store.stats()["schema"] == 5 and not (store.DB.parent / "backups").exists()


def test_first_start_with_many_threads(tmp_path, monkeypatch):
    """Allererster Start: Fenster, Begleiter und Hintergrundarbeiten greifen gleichzeitig zu – keiner darf „locked“ bekommen."""
    from concurrent.futures import ThreadPoolExecutor
    for n in range(12):
        monkeypatch.setattr(store, "DB", tmp_path / f"neu{n}" / "tunebridge.db")
        store.DB.parent.mkdir()
        with ThreadPoolExecutor(8) as ex:
            assert {r["schema"] for r in ex.map(lambda _: store.stats(), range(16))} == {5}
        with store._conn() as c:
            assert c.execute("PRAGMA journal_mode").fetchone()[0] == "wal"


# ------------------------------------------------------------------ Autosync kennt nur Prüfsummen der alten Kennungen
def test_autosync_does_not_report_old_songs_as_new(monkeypatch):
    from tunebridge import linkimport
    monkeypatch.setattr(autosync, "sources", lambda: [{"id": "x", "name": "X"}])
    monkeypatch.setattr(linkimport, "_analyse_one", lambda t: {})
    songs = [KINO, LATIN]
    monkeypatch.setattr(autosync, "_collect", lambda sid, lists: [("Liste", t) for t in songs])
    store.meta_set(autosync._SEEN, json.dumps({"base": ["x"], "keys": [autosync._h(rekey.old_track_key(t)) for t in songs]}))
    assert autosync.run_once()["found"] == 0
    songs.append(DORA)                          # wirklich neu – alte Kennung wäre „|“ wie bei KINO
    assert autosync.run_once()["found"] == 1 and autosync.inbox()[0]["title"] == "Дорадура"


def test_tempo_is_kept_apart():
    store.cache_set("audiofeat", store.track_key(KINO), {"bpm": 90})
    assert audiofeat.features(KINO) == {"bpm": 90} and store.cache_get("audiofeat", store.track_key(DORA)) is None
    assert name_key("???") == "???"
