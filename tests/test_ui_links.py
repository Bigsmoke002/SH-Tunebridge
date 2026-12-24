"""Aufbau der Oberfläche: Jede Verknüpfung in der App zeigt auf eine Seite bzw. Einstellung, die es gibt,
und jede Seite der Seitenleiste hat einen Text für den Discord-Status."""

import re
from pathlib import Path

import tunebridge
from tunebridge import discord_rpc

JS = (Path(tunebridge.__file__).parent / "web" / "static" / "app.js").read_text(encoding="utf-8")


def _between(start: str, end: str) -> str:
    i = JS.index(start)
    return JS[i:JS.index(end, i)]


VIEWS = set(re.findall(r"^Views\.([a-z]+) = ", JS, flags=re.M))
PAGES = set(re.findall(r'\["([a-z]+)", "', _between("const AREAS = [", "const PAGE_NAME")))
_SEC = _between("const SETTING_SECTIONS = {", "\n};")
SECTIONS = set(re.findall(r'\["([a-z]+)", "', _SEC)) | set(re.findall(r"^  ([a-z]+): \[\[", _SEC, flags=re.M))
ALIAS = set(re.findall(r"([a-z]+): \"", _between("const SETTING_ALIAS = {", "}")))


def test_sidebar_pages_exist_and_have_an_activity_text():
    assert len(PAGES) >= 16
    assert PAGES <= VIEWS
    assert PAGES <= set(discord_rpc.ACTIVITIES)


def test_links_lead_to_existing_pages():
    linked = set(re.findall(r"#/([a-z]+)(?=[\"'`?/&\s])", JS))
    assert linked - VIEWS <= {"split", "setplan"}, "Verknüpfung auf eine Seite, die es nicht gibt"


def test_links_lead_to_existing_settings():
    known = SECTIONS | ALIAS | {"nichterkannt"}
    linked = set(re.findall(r"#/settings\?tab=([a-z]+)", JS))
    index = set(re.findall(r'^  \["([a-z]+)", "', _between("const SETTINGS_INDEX = [", "\n];"), flags=re.M))
    assert len(SECTIONS) >= 18 and len(index) >= 10
    assert (linked | index) <= known, sorted((linked | index) - known)
