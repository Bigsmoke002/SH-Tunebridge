"""Links zu Songs, Alben und Playlists einfügen -> Songliste (nur Metadaten, nie Audio).

Nur offizielle Schnittstellen bzw. öffentliche Web-/Embed-Metadaten (ohne fremde App-Tokens):
* Deezer        – öffentliche API (Song, Album, Playlist), ohne Login
* Spotify       – Web API mit deiner Spotify-App; ohne Login (oder bei redaktionellen/fremden Playlists)
                  öffentliche Embed-Metadaten (open.spotify.com/embed, bis 100 Songs)
* TIDAL         – über deine TIDAL-Verbindung
* Apple Music   – iTunes-Lookup-API (Songs, Alben) und öffentliche Playlist-Seite (bis 100 Songs), ohne Login
* YouTube/Music – oEmbed (einzelnes Video); Playlists mit eigenem YouTube-API-Key (bis 2000 Songs) oder
                  ohne Key über die öffentliche Playlist-Seite (bis 100 Songs)
* SoundCloud    – offizielle API mit deinem verbundenen Konto (Songs und Playlists); ohne Login oEmbed (nur einzelne Songs)
* Deezer-Profil – Lieblingssongs eines öffentlichen Profils (öffentliche API)
* Last.fm-Profil – „Loved Tracks“ (offizielle API, eigener Last.fm-Key) – Last.fm sammelt das Hören von
                  Spotify, YouTube & Co., liefert also viele zusätzliche Infos
* Dateien       – Exporte der Dienste selbst (Apple Music, Google Takeout, Exportify …), siehe playlistfile.py
Rechtlich: Titel, Künstler, ISRC sind Fakten/Metadaten – kein urheberrechtlich geschütztes Werk.
Es wird nichts heruntergeladen oder gespeichert außer diesen Angaben.
"""

from __future__ import annotations

import html
import json
import re
import threading
import time
import uuid
from urllib.parse import parse_qs, urlsplit

import httpx

from . import config
from .matching import name_key
from .models import Track

UA = {"User-Agent": "SH-Tunebridge"}
WEB_UA = {
    "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    "Accept-Language": "de,en;q=0.9",
}
_YT_CONSENT = "SOCS=CAESHAgBEhJnd3NfMjAyMzA4MTAtMF9SQzIaAmRlIAEaBgiAo_CmBg"


class LinkError(RuntimeError):
    pass


def _get(url: str, **kw) -> dict:
    try:
        r = httpx.get(url, timeout=20, headers=UA, follow_redirects=True, **kw)
    except httpx.HTTPError as e:
        raise LinkError(f"Nicht erreichbar: {e}") from e
    if r.status_code >= 400:
        raise LinkError(f"HTTP {r.status_code}")
    return r.json()


def _get_html(url: str, extra_headers: dict[str, str] | None = None) -> str:
    hdrs = {**WEB_UA, **(extra_headers or {})}
    try:
        r = httpx.get(url, timeout=20, headers=hdrs, follow_redirects=True)
    except httpx.HTTPError as e:
        raise LinkError(f"Nicht erreichbar: {e}") from e
    if r.status_code == 404:
        raise LinkError("Nicht gefunden oder nicht öffentlich")
    if r.status_code >= 400:
        raise LinkError(f"HTTP {r.status_code}")
    return r.text


def _expand(url: str) -> str:
    """Kurzlinks (deezer.page.link, link.deezer.com, spotify.link, on.soundcloud.com) auflösen."""
    host = (urlsplit(url).hostname or "").lower()
    if host in ("deezer.page.link", "link.deezer.com", "spotify.link", "on.soundcloud.com", "youtu.be"):
        if host == "youtu.be":
            return "https://www.youtube.com/watch?v=" + urlsplit(url).path.strip("/")
        only_target = host == "on.soundcloud.com"       # das Ziel trägt eine Kennung dessen, der geteilt hat -> nicht damit aufrufen
        try:
            r = httpx.head(url, timeout=10, follow_redirects=not only_target, headers=UA)
        except httpx.HTTPError as e:
            raise LinkError(f"Kurzlink nicht auflösbar: {e}") from e
        if not only_target:
            return str(r.url)
        if not (target := r.headers.get("location")):
            raise LinkError("SoundCloud kennt diesen Kurzlink nicht (mehr)")
        return target
    return url


def parse(url: str) -> dict:
    """-> {service, kind (track|album|playlist), id}"""
    url = _expand(url.strip())
    u = urlsplit(url)
    host, path = (u.hostname or "").lower(), u.path
    q = parse_qs(u.query)
    if host.endswith("deezer.com"):
        m = re.search(r"/(track|album|playlist|profile)/(\d+)", path)
        if m:
            return {"service": "deezer", "kind": m[1], "id": m[2]}
    if host.endswith("last.fm") or host.endswith("lastfm.de"):
        m = re.search(r"/user/([^/?#]+)", path)
        if m:
            return {"service": "lastfm", "kind": "loved", "id": m[1]}
    if host == "open.spotify.com":
        m = re.search(r"/(track|album|playlist)/([A-Za-z0-9]+)", path)
        if m:
            return {"service": "spotify", "kind": m[1], "id": m[2]}
    if host.endswith("tidal.com"):
        m = re.search(r"/(track|album|playlist)/([0-9a-fA-F-]+)", path)
        if m:
            return {"service": "tidal", "kind": m[1], "id": m[2]}
    if host.endswith("music.apple.com"):
        if "i" in q:
            return {"service": "apple", "kind": "track", "id": q["i"][0]}
        m = re.search(r"/(song|album|playlist)/(?:[^/]+/)?((?:pl\.)?[\w.-]+)$", path)
        if m:
            return {"service": "apple", "kind": {"song": "track"}.get(m[1], m[1]), "id": m[2]}
    if host.endswith("youtube.com"):
        if "list" in q and "v" not in q:
            return {"service": "youtube", "kind": "playlist", "id": q["list"][0]}
        if "v" in q:
            return {"service": "youtube", "kind": "track", "id": q["v"][0]}
    if host.endswith("soundcloud.com") and path.strip("/").count("/") >= 1:
        from .genres.sources.soundcloud import song_url
        return {"service": "soundcloud", "kind": "playlist" if "/sets/" in path else "track", "id": song_url(url)}
    raise LinkError("Diesen Link kenne ich nicht. Unterstützt: Deezer (auch Profile), Spotify, TIDAL, Apple Music, "
                    "YouTube, SoundCloud, Last.fm-Profile")


# ------------------------------------------------------------------ Dienste
def _dz_track(t: dict) -> Track:
    alb = t.get("album") or {}
    return Track(title=t.get("title") or "", artists=[(t.get("artist") or {}).get("name", "")],
                 album=alb.get("title"), duration_ms=(t.get("duration") or 0) * 1000 or None,
                 isrc=t.get("isrc"), ids={"deezer": str(t["id"])}, cover=alb.get("cover_medium"),
                 preview_url=t.get("preview") or None)


def _deezer_profile(i: str) -> tuple[str, list[Track]]:
    u = _get(f"https://api.deezer.com/user/{i}")
    if "error" in u:
        raise LinkError("Deezer: Profil nicht gefunden")
    items, url = [], f"https://api.deezer.com/user/{i}/tracks?limit=100"
    while url and len(items) < 2000:
        d = _get(url)
        if "error" in d:
            raise LinkError("Deezer: Die Lieblingssongs dieses Profils sind nicht öffentlich "
                            "(Deezer › Einstellungen › Datenschutz › Profil öffentlich) – oder einzelne Playlist-Links nutzen")
        items += d.get("data", [])
        url = d.get("next")
    return f"Lieblingssongs von {u.get('name', i)}", [_dz_track(t) for t in items]


def _lastfm(kind: str, user: str) -> tuple[str, list[Track]]:
    key = config.opt("LASTFM_API_KEY")
    if not key:
        raise LinkError("Für Last.fm-Profile bitte den Last.fm-API-Key eintragen (Dienste › Konten › Eigene Schlüssel)")
    out, page, pages = [], 1, 1
    while page <= pages and len(out) < 2000:
        d = _get("https://ws.audioscrobbler.com/2.0/", params={
            "method": "user.getLovedTracks", "user": user, "api_key": key, "format": "json", "limit": 200, "page": page})
        if "error" in d:
            raise LinkError(f"Last.fm: {d.get('message', 'Profil nicht gefunden')}")
        lt = d.get("lovedtracks") or {}
        pages = int((lt.get("@attr") or {}).get("totalPages") or 1)
        for t in lt.get("track", []):
            out.append(Track(title=t.get("name", ""), artists=[(t.get("artist") or {}).get("name", "")]))
        page += 1
    return f"Last.fm: Lieblingssongs von {user}", out


def _deezer(kind: str, i: str) -> tuple[str, list[Track]]:
    if kind == "profile":
        return _deezer_profile(i)
    d = _get(f"https://api.deezer.com/{kind}/{i}")
    if "error" in d:
        raise LinkError(f"Deezer: {d['error'].get('message', 'nicht gefunden')}")
    if kind == "track":
        return d.get("title", ""), [_dz_track(d)]
    items, nxt = list((d.get("tracks") or {}).get("data", [])), (d.get("tracks") or {}).get("next")
    while nxt and len(items) < 2000:
        page = _get(nxt)
        items += page.get("data", [])
        nxt = page.get("next")
    if kind == "album":
        items = [{**t, "album": {"title": d.get("title"), "cover_medium": d.get("cover_medium")}} for t in items]
    return d.get("title", ""), [_dz_track(t) for t in items]


def _spotify_artists(raw: str) -> list[str]:
    """Zwischen zwei Künstlern steht ein Komma mit geschütztem Leerzeichen, in „Tyler, The Creator“ ein normales."""
    return [a.replace("\xa0", " ").strip() for a in (raw or "").split(",\xa0") if a.strip()]


def _spotify_cover(entity: dict) -> str | None:
    for srcs in (
        (entity.get("coverArt") or {}).get("sources") or [],
        (entity.get("visualIdentity") or {}).get("image") or [],
    ):
        if srcs and isinstance(srcs, list):
            u = (srcs[0] or {}).get("url")
            if u:
                return u
    return None


def _spotify_public(kind: str, i: str) -> tuple[str, list[Track]]:
    """Öffentliche Spotify-Metadaten über die offizielle Embed-Seite (ohne Login, bis 100 Songs)."""
    page = _get_html(f"https://open.spotify.com/embed/{kind}/{i}")
    m = re.search(r'<script[^>]+id="__NEXT_DATA__"[^>]*>(.*?)</script>', page, re.S)
    if not m:
        raise LinkError("Spotify: Playlist/Album konnte öffentlich nicht gelesen werden (privat oder gelöscht?)")
    try:
        data = json.loads(m.group(1))
    except ValueError as e:
        raise LinkError("Spotify: Öffentliche Seite konnte nicht ausgewertet werden") from e
    entity = (((data.get("props") or {}).get("pageProps") or {}).get("state") or {}).get("data", {}).get("entity") or {}
    name = (entity.get("name") or entity.get("title") or "").strip()
    cover = _spotify_cover(entity)
    if kind == "track":
        if not name:
            raise LinkError("Spotify: Song nicht gefunden")
        arts = [a.get("name", "").strip() for a in (entity.get("artists") or []) if isinstance(a, dict) and a.get("name")]
        if not arts:
            arts = _spotify_artists(entity.get("subtitle") or "")
        preview = (entity.get("audioPreview") or {}).get("url") or None
        return name, [Track(title=name, artists=arts, duration_ms=entity.get("duration") or None,
                            ids={"spotify": i}, cover=cover, preview_url=preview)]
    raw_tracks = entity.get("trackList") or []
    if not raw_tracks:
        raise LinkError("Spotify: Keine Songs gefunden – ist die Playlist privat?")
    tracks: list[Track] = []
    for it in raw_tracks:
        title = (it.get("title") or "").strip()
        if not title:
            continue
        uri = it.get("uri") or ""
        tid = uri.rsplit(":", 1)[-1] if uri.startswith("spotify:track:") else ""
        preview = (it.get("audioPreview") or {}).get("url") or None
        tracks.append(Track(
            title=title,
            artists=_spotify_artists(it.get("subtitle") or ""),
            album=name if kind == "album" else None,
            duration_ms=it.get("duration") or None,
            ids={"spotify": tid} if tid else {},
            cover=cover if kind == "album" else None,
            preview_url=preview,
        ))
    return name or "Spotify-Playlist", tracks


def _spotify(kind: str, i: str) -> tuple[str, list[Track]]:
    from .providers import get_provider
    sp = get_provider("spotify")
    if sp.tok.get("access_token"):
        try:
            if kind == "track":
                t = sp.track(i)
                return t.title, [t]
            if kind == "album":
                return sp.album_tracks(i)
            return sp.playlist_name(i), sp.playlist_tracks(i)
        except Exception:
            # Redaktionelle (37i9dQZF1D…) und fremde Playlists sperrt Spotify in der Web API (Development Mode)
            # -> automatisch auf die öffentliche Embed-Seite zurückfallen.
            pass
    return _spotify_public(kind, i)


def _tidal(kind: str, i: str) -> tuple[str, list[Track]]:
    from .providers import get_provider
    from .providers.tidal import _to_track
    td = get_provider("tidal")
    if not td.connected():
        raise LinkError("Für TIDAL-Links bitte zuerst TIDAL verbinden (Dienste › Konten)")
    if kind == "track":
        t = _to_track(td.s.track(i))
        return t.title, [t]
    if kind == "album":
        a = td.s.album(i)
        return a.name, [_to_track(t) for t in a.tracks()]
    p = td.s.playlist(i)
    return p.name, [_to_track(t) for t in p.tracks_paginated()]


def _iso_dur_ms(raw: str | None) -> int | None:
    if not raw or not isinstance(raw, str):
        return None
    m = re.match(r"^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$", raw)
    if not m:
        return None
    h, mi, s = (int(x or 0) for x in m.groups())
    sec = h * 3600 + mi * 60 + s
    return sec * 1000 if sec else None


def _apple_artists(song: dict) -> list[str]:
    """Apple schreibt „SZA & King Gizzard & The Lizard Wizard“ und nennt daneben (Verweise zu den Künstlern) die Namen
    einzeln. Sind das wirklich alle, gelten sie – sonst bleibt die Angabe, wie sie ist (es kann ein Duo sein)."""
    whole = str(song.get("artistName") or "").strip()
    names = [str(x.get("title") or "").strip() for x in song.get("subtitleLinks") or [] if isinstance(x, dict)]
    flat = (lambda s: re.sub(r"[\s,&]+", " ", s).strip())
    if names and all(names) and flat(" ".join(names)) == flat(whole):
        return names
    return [whole] if whole else []


def _apple_playlist(i: str, url: str = "") -> tuple[str, list[Track]]:
    """Öffentliche Apple-Music-Playlist aus den eingebetteten Web-Metadaten (ohne Login, bis 100 Songs)."""
    target = url if url and "music.apple.com" in url else f"https://music.apple.com/de/playlist/x/{i}"
    page = _get_html(target)
    name = ""
    ld_tracks: list[Track] = []
    for blk in re.findall(r'<script[^>]+type="application/ld\+json"[^>]*>(.*?)</script>', page, re.S):
        try:
            ld = json.loads(blk)
        except ValueError:
            continue
        if isinstance(ld, dict) and ld.get("@type") == "MusicPlaylist":
            name = name or (ld.get("name") or "").strip()
            for tr in ld.get("track") or []:
                if not isinstance(tr, dict):
                    continue
                t = (tr.get("name") or "").strip()
                if not t:
                    continue
                m_id = re.search(r"/(\d+)(?:[?#]|$)", tr.get("url") or "")
                cov = (tr.get("audio") or {}).get("thumbnailUrl")
                ld_tracks.append(Track(title=t, artists=[], duration_ms=_iso_dur_ms(tr.get("duration")),
                                       ids={"apple": m_id[1]} if m_id else {}, cover=cov))
    if not name:
        mt = re.search(r"<title>(.*?)</title>", page, re.S)
        if mt:
            name = re.sub(r"\s*[–-]\s*Apple Music.*$", "", html.unescape(mt.group(1))).strip()

    tracks: list[Track] = []
    seen: set[str] = set()
    m = re.search(r'<script[^>]+id="serialized-server-data"[^>]*>(.*?)</script>', page, re.S)
    if m:
        try:
            raw = json.loads(m.group(1))
        except ValueError:
            raw = None

        def _walk(o) -> None:
            if isinstance(o, dict):
                cd = o.get("contentDescriptor")
                if isinstance(cd, dict) and cd.get("kind") == "song" and o.get("title"):
                    title = str(o.get("title") or "").strip()
                    artist = str(o.get("artistName") or "").strip()
                    sid = str((cd.get("identifiers") or {}).get("storeAdamID") or "")
                    key = sid or f"{artist.lower()}|{title.lower()}"
                    if title and key not in seen:
                        seen.add(key)
                        dur = o.get("duration")
                        tracks.append(Track(
                            title=title,
                            artists=_apple_artists(o),
                            duration_ms=int(dur) if isinstance(dur, (int, float)) and dur > 0 else None,
                            ids={"apple": sid} if sid else {},
                        ))
                for v in o.values():
                    _walk(v)
            elif isinstance(o, list):
                for v in o:
                    _walk(v)

        if raw is not None:
            _walk(raw)

    out = tracks or ld_tracks
    if not out:
        raise LinkError("Apple Music: Playlist nicht gefunden oder nicht öffentlich")
    return name or "Apple-Music-Playlist", out


def _apple(kind: str, i: str, url: str = "") -> tuple[str, list[Track]]:
    if kind == "playlist":
        return _apple_playlist(i, url)
    d = _get("https://itunes.apple.com/lookup", params={"id": i, "entity": "song", "limit": 200})
    res = d.get("results", [])
    songs = [r for r in res if r.get("wrapperType") == "track"]
    if not songs:
        raise LinkError("Apple Music: nichts gefunden")
    tracks = [Track(title=r.get("trackName", ""), artists=[r.get("artistName", "")], album=r.get("collectionName"),
                    duration_ms=r.get("trackTimeMillis"), ids={"apple": str(r.get("trackId"))},
                    cover=(r.get("artworkUrl100") or "").replace("100x100", "300x300") or None,
                    preview_url=r.get("previewUrl")) for r in songs]
    name = next((r.get("collectionName") for r in res if r.get("wrapperType") == "collection"), tracks[0].title)
    return name, tracks


def split_title(raw: str, author: str = "") -> tuple[list[str], str]:
    """„Künstler - Titel (Official Video)“ -> (["Künstler"], "Titel")."""
    t = re.sub(r"\s*[\(\[](official|offizielles|lyric|lyrics|audio|video|visualizer|hd|4k|music video)[^\)\]]*[\)\]]",
               "", raw, flags=re.I).strip()
    m = re.match(r"^(.+?)\s+[-–—]\s+(.+)$", t)
    if m:
        return [m[1].strip()], m[2].strip()
    author = re.sub(r"\s*-\s*Topic$|VEVO$|Official$", "", author or "").strip()
    return ([author] if author else []), t


MAX_SONG_S = 900        # länger ist kein einzelner Song: Bei einem Mix oder Livestream meldet der Player nur dessen Titel


def from_player(p: dict | None) -> Track | None:
    """Der Song, den dein Browser oder eine Musik-App gerade meldet (recognize/players.minimal) – ohne Netzabfrage.
    None = Titel oder Künstler fehlt, oder es läuft etwas Längeres als ein Song."""
    p = p or {}
    length = p.get("length_s") or 0
    artists, title = split_title(p.get("title") or "", p.get("artist") or "")
    if not (artists and title) or length > MAX_SONG_S:
        return None
    return Track(title=title, artists=artists, album=p.get("album") or None, duration_ms=round(length * 1000) or None)


def player_song(p: dict | None) -> Track | None:
    """Derselbe Song mit allem, was der Dienst dazu sagt, von dem er gerade läuft. Fragt ihn also – nur nach einem Klick."""
    from . import debuglog as dbg
    from .genres.sources import soundcloud
    from .providers import get_provider
    from .providers.soundcloud import to_track
    from .songcache import keys
    if not (t := from_player(p)):
        return None
    url = p.get("url") or ""
    try:
        for c in resolve(url)["tracks"] if parse(url)["kind"] == "track" else []:
            if name_key(c.title) == name_key(t.title):
                return c
    except Exception as e:  # noqa: BLE001 – Startseite, Likes, Suche: Die Adresse gehört oft nicht zum Song
        dbg.event("erkennen", "Adresse des Players ist nicht die des Songs", grund=str(e))
    try:
        if urlsplit(url).hostname in ("soundcloud.com", "www.soundcloud.com", "m.soundcloud.com") and soundcloud.ready():
            hits = get_provider("soundcloud").ask("/tracks", q=f"{t.artist} {t.title}", limit=20, linked_partitioning="true") or {}
            for d in hits.get("collection") or []:
                if d.get("title") and keys(c := to_track(d))[-1] == keys(t)[-1]:
                    return c
    except Exception as e:  # noqa: BLE001 – was der Player meldet, reicht auch
        dbg.problem("erkennen", "Song nicht bei SoundCloud gesucht", grund=str(e))
    return t


def _youtube_public_playlist(i: str) -> tuple[str, list[Track]]:
    """Öffentliche YouTube-Playlist aus ytInitialData (ohne Login und ohne API-Key, bis 100 Videos)."""
    page = _get_html(f"https://www.youtube.com/playlist?list={i}", extra_headers={"Cookie": _YT_CONSENT})
    m = re.search(r"var ytInitialData\s*=\s*(\{.*?\});</script>", page) or re.search(r"ytInitialData\s*=\s*(\{.*?\});", page)
    if not m:
        raise LinkError("YouTube: Playlist konnte öffentlich nicht gelesen werden (privat oder nicht gefunden?)")
    try:
        data = json.loads(m.group(1))
    except ValueError as e:
        raise LinkError("YouTube: Playlist-Seite konnte nicht ausgewertet werden") from e
    name = ((data.get("metadata") or {}).get("playlistMetadataRenderer") or {}).get("title") or ""
    out: list[Track] = []
    seen: set[str] = set()

    def _add(vid: str, raw_title: str, author: str) -> None:
        if not vid or vid in seen or not raw_title or raw_title in ("Private video", "Deleted video", "[Private video]", "[Deleted video]"):
            return
        seen.add(vid)
        artists, title = split_title(raw_title, author)
        if title:
            out.append(Track(title=title, artists=artists, ids={"youtube": vid}))

    def _walk(o) -> None:
        if isinstance(o, dict):
            if "playlistVideoRenderer" in o and isinstance(o["playlistVideoRenderer"], dict):
                v = o["playlistVideoRenderer"]
                raw_t = "".join(x.get("text", "") for x in ((v.get("title") or {}).get("runs") or [])) or (v.get("title") or {}).get("simpleText", "")
                ch = "".join(x.get("text", "") for x in ((v.get("shortBylineText") or {}).get("runs") or []))
                _add(str(v.get("videoId") or ""), raw_t, ch)
            if "lockupViewModel" in o and isinstance(o["lockupViewModel"], dict):
                lm = o["lockupViewModel"]
                vid = str(lm.get("contentId") or "")
                md = (lm.get("metadata") or {}).get("lockupMetadataViewModel") or {}
                raw_t = str((md.get("title") or {}).get("content") or "")
                rows = ((md.get("metadata") or {}).get("contentMetadataViewModel") or {}).get("metadataRows") or []
                ch = ""
                if rows and isinstance(rows[0], dict):
                    parts = rows[0].get("metadataParts") or []
                    if parts and isinstance(parts[0], dict):
                        ch = str((parts[0].get("text") or {}).get("content") or "")
                _add(vid, raw_t, ch)
            for v in o.values():
                _walk(v)
        elif isinstance(o, list):
            for v in o:
                _walk(v)

    _walk(data)
    if not out:
        raise LinkError("YouTube: Keine Videos gefunden – ist die Playlist privat?")
    return name or "YouTube-Playlist", out


def _youtube(kind: str, i: str) -> tuple[str, list[Track]]:
    if kind == "track":
        d = _get("https://www.youtube.com/oembed", params={"url": f"https://www.youtube.com/watch?v={i}",
                                                            "format": "json"})
        artists, title = split_title(d.get("title", ""), d.get("author_name", ""))
        return title, [Track(title=title, artists=artists, ids={"youtube": i})]
    key = config.opt("YOUTUBE_API_KEY")
    if key:
        try:
            meta = _get("https://www.googleapis.com/youtube/v3/playlists", params={"part": "snippet", "id": i, "key": key})
            name = ((meta.get("items") or [{}])[0].get("snippet") or {}).get("title", "")
            out, token = [], None
            while len(out) < 2000:
                d = _get("https://www.googleapis.com/youtube/v3/playlistItems", params={
                    "part": "snippet", "playlistId": i, "maxResults": 50, "key": key, **({"pageToken": token} if token else {})})
                for it in d.get("items", []):
                    sn = it.get("snippet") or {}
                    if sn.get("title") in ("Private video", "Deleted video"):
                        continue
                    artists, title = split_title(sn.get("title", ""), sn.get("videoOwnerChannelTitle", ""))
                    out.append(Track(title=title, artists=artists,
                                     ids={"youtube": (sn.get("resourceId") or {}).get("videoId", "")}))
                token = d.get("nextPageToken")
                if not token:
                    break
            from .providers.youtube import mark_non_music
            mark_non_music(out, lambda path, **p: _get(f"https://www.googleapis.com/youtube/v3/{path}", params={**p, "key": key}))
            return name, out
        except LinkError:
            pass
    return _youtube_public_playlist(i)


def _soundcloud(kind: str, url: str) -> tuple[str, list[Track]]:
    from .genres.sources import soundcloud
    if soundcloud.ready():
        if found := _soundcloud_api(kind, url):
            return found
    elif kind == "playlist":
        raise LinkError("SoundCloud-Playlists gibt es nur mit verbundenem SoundCloud-Konto (Dienste › Konten). Einzelne Songs gehen auch ohne")
    try:
        d = _get("https://soundcloud.com/oembed", params={"url": url, "format": "json"})
    except LinkError as e:
        raise LinkError("SoundCloud: Song nicht gefunden oder nicht öffentlich") if str(e) in ("HTTP 403", "HTTP 404") else e from e
    raw = re.sub(r"\s+by\s+" + re.escape(d.get("author_name", "")) + r"$", "", d.get("title", ""))
    artists, title = split_title(raw, d.get("author_name", ""))
    cover = d.get("thumbnail_url") or ""
    return title, [Track(title=title, artists=artists, ids={"soundcloud": url},
                         cover=cover.replace("-t500x500.", "-t300x300.") if "sndcdn.com/" in cover else None)]     # sonst nur ihr Logo


def _soundcloud_api(kind: str, url: str) -> tuple[str, list[Track]] | None:
    """Über die offizielle API. None = klappt gerade nicht, einen einzelnen Song kennt aber auch oEmbed."""
    from . import debuglog as dbg
    from .providers import get_provider
    from .providers.oauth import OAuthError
    from .providers.soundcloud import to_track
    from .ratelimit import LimitReached
    sc = get_provider("soundcloud")
    try:
        d = sc.ask("/resolve", url=url) or {}
        if d.get("kind") == "playlist":
            songs = [to_track(t) for t in d.get("tracks") or [] if t.get("title")]
            if len(songs) < (d.get("track_count") or 0):        # lange Playlist: seitenweise nachladen
                songs = sc.playlist_tracks(str(d.get("id") or d.get("urn")))
            return d.get("title") or "SoundCloud-Playlist", songs
        if d.get("title"):
            return (t := to_track(d)).title, [t]
        why = "nicht gefunden oder nicht öffentlich"
    except (OAuthError, LimitReached, httpx.HTTPError) as e:
        dbg.error("links", "SoundCloud API", e)
        why = str(e)
    if kind == "playlist":
        raise LinkError(f"SoundCloud: {why}")
    return None


def resolve(url: str) -> dict:
    clean = _expand(url.strip())
    p = parse(clean)
    if p["service"] == "apple":
        name, tracks = _apple(p["kind"], p["id"], clean)
    else:
        fn = {"deezer": _deezer, "spotify": _spotify, "tidal": _tidal,
              "youtube": _youtube, "soundcloud": _soundcloud, "lastfm": _lastfm}[p["service"]]
        name, tracks = fn(p["kind"], p["id"])
    tracks = [t for t in tracks if t.title]
    if not tracks:
        raise LinkError("Keine Songs gefunden")
    return {**p, "name": name, "tracks": tracks}


# ------------------------------------------------------------------ Direkt-Auflösung (für Übertragen ohne Genre-Analyse)
_resolved: dict[str, dict] = {}


def _limited(res: dict) -> bool:
    """Genau 100 Songs aus einer Playlist: Mehr zeigen diese Dienste öffentlich nicht, der Rest fehlt vermutlich."""
    return res["service"] in ("spotify", "apple", "youtube") and res["kind"] == "playlist" and len(res["tracks"]) == 100


def resolve_quick(url: str) -> dict:
    """Liest einen öffentlichen Link direkt für „Übertragen“ (ohne langsame Genre-Analyse)."""
    res = resolve(url)
    rid = uuid.uuid4().hex[:10]
    limited = _limited(res)
    _resolved[rid] = {**res, "id": rid, "url": url.strip(), "limited": limited, "ts": time.time()}
    for k in [k for k, v in _resolved.items() if time.time() - v["ts"] > 6 * 3600]:
        _resolved.pop(k, None)
    return {"id": rid, "service": res["service"], "kind": res["kind"], "name": res["name"],
            "count": len(res["tracks"]), "limited": limited}


def resolved_tracks(rid_or_url: str) -> list[Track]:
    """Songliste zu einer resolve_quick()-ID – oder direkt aus einer URL."""
    if rid_or_url in _resolved:
        return list(_resolved[rid_or_url]["tracks"])
    if re.match(r"^https?://", (rid_or_url or "").strip(), re.I):
        return list(resolve(rid_or_url)["tracks"])
    raise LinkError("Link-Quelle abgelaufen – bitte den Link erneut laden")


# ------------------------------------------------------------------ Analyse-Aufträge
# Die Songliste steht da, sobald sie gelesen ist (Zustand „analysing“). Die Genres kommen danach Song für Song dazu,
# denn MusicBrainz erlaubt nur eine Abfrage pro Sekunde. „order“ nennt die fertigen Songs in ihrer Reihenfolge.
_jobs: dict[str, dict] = {}
MAX_TRACKS = 500
_HIDDEN = ("cancel", "preset", "rest", "tracks", "first", "order")


def _analyse_one(t: Track) -> dict:
    from .enrich import enrich
    from .recognize.engines import Recognition
    from .songcache import links_of
    rec = Recognition(engine="link", title=t.title, artists=t.artists or [""], album=t.album, isrc=t.isrc,
                      cover=t.cover, preview_url=t.preview_url, duration_ms=t.duration_ms, links=links_of(t))
    track, extra = enrich(rec)
    track.ids = {**t.ids, **track.ids}
    return {"title": track.title, "artist": track.artist, "artists": track.artists, "album": track.album,
            "isrc": track.isrc or t.isrc, "ids": track.ids, "cover": track.cover or t.cover,
            "preview_url": track.preview_url or t.preview_url, "genre": track.genre, "subgenre": track.subgenre,
            "niche": track.niche, "confidence": extra.get("confidence"), "bpm": extra.get("bpm"),
            "deezer": (extra.get("links") or {}).get("deezer", "").rsplit("/", 1)[-1] or None,
            "tags": list((track.tags or {}).keys())[:20], "ai": extra.get("ai"), "source": extra.get("genre_source"),
            "why": why_no_genre(track, extra)}


def why_no_genre(track: Track, extra: dict) -> str | None:
    """Kurzer Grund, warum ein Song kein Genre bekam (für „Unsortiert“). None = hat ein Genre."""
    if track.genre:
        return None
    if extra.get("incomplete"):
        return "Ein Dienst bat um eine Pause – beim nächsten Sortieren wird neu nachgeschlagen"
    tags = [t for t in (track.tags or {}) if not t.startswith("_")]
    if tags:
        return "Tags passen zu keinem bekannten Genre: " + ", ".join(tags[:4])
    if extra.get("soundcloud"):
        return "Kein Dienst kennt den Song, und der Künstler hat bei SoundCloud kein Genre angegeben"
    if (extra.get("links") or {}).get("soundcloud"):
        return "Kein Dienst kennt den Song. Mit verbundenem SoundCloud-Konto liest die App dort das Genre mit"
    if not (extra.get("links") or {}).get("deezer") and not extra.get("cover") and not track.isrc:
        return "Bei Deezer und Last.fm nicht gefunden (Schreibweise? Nur auf YouTube/SoundCloud?)"
    return "Gefunden, aber nirgends mit Genre-Angaben"


def _plain(t: Track) -> dict:
    return {"title": t.title, "artist": ", ".join(t.artists), "artists": t.artists, "album": t.album, "isrc": t.isrc, "ids": t.ids,
            "cover": t.cover, "genre": None, "preview_url": t.preview_url, "duration_ms": t.duration_ms}


def _run(job: dict) -> None:
    from . import ratelimit
    with ratelimit.patient():
        _genres(job) if job["items"] else _run_inner(job)


def _genres(job: dict) -> None:
    """Genres der noch offenen Songs bestimmen, gewünschte zuerst (wait_genres). Lässt sich anhalten und fortsetzen."""
    from . import debuglog as dbg
    done = set(job["order"])
    left = [i for i in range(len(job["tracks"])) if i not in done]
    while left:
        if job["cancel"]:
            job.update(state="done", stopped=True)
            return
        i = next((x for x in job["first"] if x in left), left[0])
        left.remove(i)
        t = job["tracks"][i]
        try:
            job["items"][i] = {**_plain(t), **_analyse_one(t)}
        except Exception as e:      # ein Song darf nicht alles abbrechen
            dbg.error("links", "Song-Analyse fehlgeschlagen", e)
            job["items"][i]["why"] = "Abfrage fehlgeschlagen"
        job["order"].append(i)
        job["done"] = len(job["order"])
    job.update(state="done", stopped=False)


def _run_inner(job: dict) -> None:
    from . import debuglog as dbg
    try:
        job["state"] = "loading"
        res = job.pop("preset", None) or resolve(job["url"])
        job.update(service=res["service"], kind=res["kind"], name=res["name"])
        tracks = res["tracks"][:MAX_TRACKS]
        job["total"], job["cut"], job["limited"] = len(tracks), max(0, len(res["tracks"]) - MAX_TRACKS), _limited(res)
        job["rest"] = res["tracks"][MAX_TRACKS:]        # nur zum Sortieren, siehe job_tracks()
        if job["cancel"]:
            job["state"] = "cancelled"
            return
        job["tracks"], job["items"] = tracks, [_plain(t) for t in tracks]
        job["state"] = "analysing"
        _genres(job)
    except LinkError as e:
        job.update(state="error", error=str(e))
    except Exception as e:
        dbg.error("links", "Link-Analyse abgebrochen", e)
        job.update(state="error", error=str(e))


def start(url: str | None = None, preset: dict | None = None) -> str:
    """Link analysieren – oder eine schon eingelesene Liste (preset: {service, kind, name, tracks}, z. B. Datei)."""
    if preset is None:
        parse(url or "")            # sofort melden, wenn der Link unbekannt ist
    jid = uuid.uuid4().hex[:10]
    _jobs[jid] = {"id": jid, "url": url or "", "state": "queued", "done": 0, "total": 0, "items": [], "order": [], "first": [],
                  "stopped": False, "cancel": False, "started": time.time(), **({"preset": preset} if preset else {})}
    threading.Thread(target=_run, args=(_jobs[jid],), daemon=True).start()
    for k in [k for k, j in _jobs.items() if time.time() - j["started"] > 6 * 3600]:
        _jobs.pop(k, None)          # alte Aufträge nicht ewig im Speicher halten
    return jid


def job(jid: str, since: int | None = None) -> dict | None:
    """Stand des Auftrags. since = so viele fertige Songs kennt der Aufrufer schon: dann nur die neuen („neu“: [[Platz, Song], …])."""
    j = _jobs.get(jid)
    if not j:
        return None
    out = {k: v for k, v in j.items() if k not in _HIDDEN}
    if since is not None and out["state"] != "loading":
        order = list(j["order"])
        del out["items"]
        out.update(done=len(order), neu=[[i, j["items"][i]] for i in order[max(0, since):]])
    return out


def cancel(jid: str) -> None:
    """Beim Lesen: abbrechen. Beim Bestimmen der Genres: anhalten, die Liste bleibt."""
    if jid in _jobs:
        _jobs[jid]["cancel"] = True


def resume(jid: str) -> bool:
    j = _jobs.get(jid)
    if not j or j["state"] != "done" or not j["stopped"]:
        return False
    j.update(cancel=False, state="analysing", stopped=False)
    threading.Thread(target=_run, args=(j,), daemon=True).start()
    return True


def wait_genres(jid: str, indices: list[int] | None, tick) -> None:
    """Wartet, bis die Genres der gewählten Songs feststehen, und zieht sie dafür vor. Angehalten = weiter mit dem, was da ist.
    tick(fertig, gesamt) wird laufend gerufen und darf abbrechen (Ausnahme)."""
    j = _jobs.get(jid)
    if not j:
        return
    while j["state"] in ("queued", "loading"):
        tick(0, 0)
        time.sleep(0.2)
    want = list(range(len(j["items"]))) if indices is None else [i for i in indices if 0 <= i < len(j["items"])]
    if indices is not None:
        j["first"] = want
    while j["state"] == "analysing":
        done = set(j["order"])
        n = sum(i in done for i in want)
        tick(n, len(want))
        if n == len(want):
            break
        time.sleep(0.3)


def job_tracks(pid: str) -> tuple[str, list[Track]]:
    """Songliste eines Auftrags zum Sortieren: die Auswahl ("<auftrag>:1,4,7") oder alles, auch jenseits von MAX_TRACKS."""
    jid, _, sel = pid.partition(":")
    j = _jobs.get(jid)
    if not j or "name" not in j:
        raise LinkError("Diese Songliste liegt nicht mehr im Speicher. Bitte den Link oder die Datei noch einmal laden")
    if sel:
        return j["name"], tracks(jid, [int(x) for x in sel.split(",") if x.isdigit()])
    return j["name"], tracks(jid) + j.get("rest", [])


def tracks(jid: str, indices: list[int] | None = None) -> list[Track]:
    j = _jobs.get(jid)
    if not j:
        return []
    want = None if indices is None else set(indices)
    items = [x for i, x in enumerate(j["items"]) if want is None or i in want]
    return [Track(title=x["title"], artists=x.get("artists") or [x.get("artist", "")], album=x.get("album"),
                  isrc=x.get("isrc"), ids=x.get("ids") or {}, cover=x.get("cover"), genre=x.get("genre"),
                  subgenre=x.get("subgenre"), niche=x.get("niche"), preview_url=x.get("preview_url"), duration_ms=x.get("duration_ms"))
            for x in items]
