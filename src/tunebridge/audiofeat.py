"""Tempo (BPM), Tonart (Camelot) und Energie aus der offiziellen 30-s-Hörprobe – lokal berechnet.

Warum selbst: Spotify hat „audio-features“ für neue Apps abgeschaltet (Nov. 2024), Deezer liefert BPM nur
manchmal und keine Tonart. Die Hörprobe wird nur im Arbeitsspeicher dekodiert (miniaudio, MIT) und sofort
verworfen; gespeichert werden nur Zahlen (Tempo, Tonart, Energie und wie sicher die Messung ist – pro Song einmal,
im Zwischenspeicher).
"""

from __future__ import annotations

import numpy as np

from . import debuglog as dbg
from . import store
from .models import Track

SR = 22050
N_FFT = 2048
HOP = 512
_TTL = 180 * 86400

NOTES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
# Albrecht-Shanahan-Profile (Dur / Moll) – im eigenen Test mit 30-s-Hörproben am besten (vor Krumhansl, Temperley, EDMA)
_MAJOR = np.array([0.238, 0.006, 0.111, 0.006, 0.137, 0.094, 0.016, 0.214, 0.009, 0.080, 0.008, 0.081])
_MINOR = np.array([0.220, 0.006, 0.104, 0.123, 0.019, 0.103, 0.012, 0.214, 0.062, 0.022, 0.061, 0.052])
# Camelot-Rad: Tonika -> Nummer (B = Dur, A = Moll)
_CAMELOT_MAJOR = {"B": 1, "F#": 2, "C#": 3, "G#": 4, "D#": 5, "A#": 6, "F": 7, "C": 8, "G": 9, "D": 10, "A": 11, "E": 12}
_CAMELOT_MINOR = {"G#": 1, "D#": 2, "A#": 3, "F": 4, "C": 5, "G": 6, "D": 7, "A": 8, "E": 9, "B": 10, "F#": 11, "C#": 12}

_BPMS = 60 * 2 ** (np.arange(209) / 120)   # geprüfte Tempi: 60 bis 200 BPM, 120 Stufen je Oktave (0,6 %)
_BEATS = 4                                 # so viele Schläge weit muss sich der Rhythmus wiederholen
_CLOSE = 0.7                               # ab diesem Anteil am stärksten Tempo gilt ein anderes als „fast gleich stark“

# typische Tempobereiche -> halbe/doppelte Tempo-Fehler korrigieren (häufigster Fehler jeder Beat-Erkennung)
GENRE_BPM = {
    "Drum & Bass": (160, 182), "Breakcore": (150, 200), "Dubstep": (135, 152), "Hardstyle / Hardcore": (145, 220),
    "House": (115, 132), "Techno": (120, 150), "Trance": (125, 145), "UK Garage / Bass": (125, 142),
    "Phonk": (95, 170), "Hip-Hop": (60, 170), "Trap / Future Bass": (130, 160), "Synthwave": (80, 130),
    "Ambient / Chill": (60, 130), "Reggae / Dancehall": (60, 110), "Latin": (85, 105),
}


def decode(data: bytes) -> np.ndarray:
    import miniaudio
    snd = miniaudio.decode(data, output_format=miniaudio.SampleFormat.FLOAT32, nchannels=1, sample_rate=SR)
    return np.asarray(snd.samples, dtype=np.float32)


def _stft_mag(y: np.ndarray) -> np.ndarray:
    if len(y) < N_FFT * 4:
        raise ValueError("Hörprobe zu kurz")
    win = np.hanning(N_FFT).astype(np.float32)
    n = 1 + (len(y) - N_FFT) // HOP
    idx = np.arange(N_FFT)[None, :] + HOP * np.arange(n)[:, None]
    return np.abs(np.fft.rfft(y[idx] * win, axis=1))          # (frames, bins)


def _onsets(mag: np.ndarray) -> np.ndarray:
    """Onset-Kurve: Wie viel kommt je Frame neu dazu (spektraler Fluss)?"""
    return np.maximum(0, np.diff(np.log1p(100 * mag), axis=0)).sum(axis=1)


def _tempo(flux: np.ndarray) -> tuple[list[float], float]:
    """Onset-Kurve -> ([stärkstes Tempo, dann fast gleich starke] in BPM, Sicherheit 0..1). Ohne Rhythmus ([], 0).

    Ein Schlag muss zweierlei erfüllen: Der Rhythmus wiederholt sich nach 1, 2, 3 UND 4 Schlägen (Autokorrelation über
    dem Grundpegel), und beim Tempo selbst oder beim doppelten steckt wirklich ein Puls (Fourier). Nur die erste
    Wiederholung zu prüfen reicht nicht: Breakbeats betonen auch 1½ Schläge, dann gewinnt zwei Drittel des Tempos
    (DnB 174 -> 116). Gemessen an 1 109 Songs mit BPM-Angabe von Deezer, ohne Kenntnis des Genres (halbes/doppeltes Tempo
    zählt als richtig): 96 statt 78 % richtig, bei Drum & Bass 99 statt 70 %."""
    k = 16
    flux = np.maximum(flux - np.convolve(flux, np.ones(k) / k, mode="same"), 0)
    if not flux.any():
        return [], 0.0
    fps = SR / HOP
    ac = np.correlate(flux, flux, mode="full")[len(flux) - 1:]
    ac /= ac[0] + 1e-9
    base = float(np.median(ac[int(0.25 * fps):int(4 * fps)]))
    lags = np.arange(1, _BEATS + 1)[:, None] * 60 * fps / _BPMS
    repeat = np.interp(lags, np.arange(len(ac)), ac, right=0).mean(axis=0) - base
    n = 1 << 15                                              # mit Nullen aufgefüllt: 0,08 BPM fein
    spec = np.abs(np.fft.rfft((flux - flux.mean()) * np.hanning(len(flux)), n))
    hz = np.fft.rfftfreq(n, 1 / fps)
    pulse = np.interp(_BPMS / 60, hz, spec) + np.interp(_BPMS / 30, hz, spec)
    # leichte Bevorzugung um 120 BPM (log-normal), damit nicht zufällig das halbe Tempo gewinnt
    prior = np.exp(-0.5 * (np.log2(_BPMS / 120) / 0.9) ** 2)
    score = np.maximum(repeat, 0) * pulse * prior
    edge = np.concatenate(([-1], score, [-1]))
    tops = np.flatnonzero((score > 0) & (score >= edge[:-2]) & (score > edge[2:]))     # örtliche Höchstwerte
    tops = tops[np.argsort(-score[tops])]
    if not len(tops):
        return [], 0.0

    def exact(i: int) -> float:                              # Feinjustierung per Parabel über der Wiederholung
        if not 0 < i < len(repeat) - 1:
            return float(_BPMS[i])
        a, b, c = repeat[i - 1:i + 2]
        d = (a - c) / (2 * (a - 2 * b + c)) if a - 2 * b + c < 0 else 0
        return float(60 * 2 ** ((i + np.clip(d, -0.5, 0.5)) / 120))
    close = [exact(i) for i in tops if score[i] >= _CLOSE * score[tops[0]]]
    return close, float(np.clip(repeat[tops[0]] / (1 - base + 1e-9), 0, 1))


def _typical(bpm: float | None, genre: str | None) -> bool:
    return bool(bpm) and genre in GENRE_BPM and GENRE_BPM[genre][0] <= bpm <= GENRE_BPM[genre][1]


def fold_bpm(bpm: float, genre: str | None) -> float:
    """Halbes/doppeltes Tempo in den typischen Bereich des Genres schieben (DnB 87 -> 174). Andere Verhältnisse nicht:
    ×1,5 und ×2/3 haben mehr richtige Werte verfälscht als falsche gerettet (Hardstyle 130 -> 195)."""
    return next((bpm * f for f in (1, 2, 0.5) if _typical(bpm * f, genre)), bpm) if bpm else bpm


def pick_bpm(close: list[float], genre: str | None) -> float | None:
    """Tempo aus den fast gleich starken Kandidaten von _tempo. Ist der Rhythmus unentschieden, gibt das Genre den
    Ausschlag (DnB: 175 statt 117). Ein klarer Rhythmus bleibt: Drumstep mit 150 BPM wird nicht zu 174."""
    folded = [fold_bpm(b, genre) for b in close]
    return next((b for b in folded if _typical(b, genre)), folded[0] if folded else None)


def _chroma(y: np.ndarray) -> np.ndarray:
    """Tonklassen-Profil (12 Werte). Große FFT (≈2,7 Hz Auflösung), damit auch tiefe Töne sauber zugeordnet
    werden; jede Tonklasse durch ihre Bin-Zahl geteilt (sonst bevorzugt das Raster einzelne Töne) und jeder
    Frame einzeln normiert (laute Drops dominieren sonst)."""
    n, hop = 8192, 2048
    if len(y) < n * 2:
        return np.zeros(12)
    win = np.hanning(n).astype(np.float32)
    frames = 1 + (len(y) - n) // hop
    idx = np.arange(n)[None, :] + hop * np.arange(frames)[:, None]
    mag = np.abs(np.fft.rfft(y[idx] * win, axis=1))
    freqs = np.fft.rfftfreq(n, 1 / SR)
    sel = (freqs >= 65) & (freqs <= 2100)
    mag = mag[:, sel]
    # Harmonisch/Perkussiv trennen (Median über Zeit vs. über Frequenz) – Schlagzeug verfälscht sonst die Tonart
    w = 9
    padt = np.pad(mag, ((w // 2, w // 2), (0, 0)), mode="edge")
    harm = np.median(np.lib.stride_tricks.sliding_window_view(padt, w, axis=0), axis=-1)
    padf = np.pad(mag, ((0, 0), (w // 2, w // 2)), mode="edge")
    perc = np.median(np.lib.stride_tricks.sliding_window_view(padf, w, axis=1), axis=-1)
    mag = mag * (harm ** 2 / (harm ** 2 + perc ** 2 + 1e-12))
    semis = 12 * np.log2(freqs[sel] / 440.0) + 9
    near = np.abs(semis - np.round(semis)) < 0.35          # nur Bins nahe an einem Halbton
    pc = (np.round(semis[near]).astype(int)) % 12
    m = np.log1p(mag[:, near] * 10)
    per_frame = np.stack([np.bincount(pc, weights=row, minlength=12) for row in m])
    per_frame /= np.maximum(np.bincount(pc, minlength=12), 1)
    per_frame /= per_frame.max(axis=1, keepdims=True) + 1e-9
    return per_frame.mean(axis=0)


def _key(y: np.ndarray) -> tuple[str, str, float]:
    """-> (z. B. 'A Moll', Camelot '8A', Sicherheit) über Chroma + Krumhansl-Profile."""
    chroma = _chroma(y)
    if not chroma.any():
        return "", "", 0.0
    chroma = chroma - chroma.min()
    best = (-2.0, 0, "maj")
    scores = []
    for r in range(12):
        for mode, prof in (("maj", _MAJOR), ("min", _MINOR)):
            s = float(np.corrcoef(chroma, np.roll(prof, r))[0, 1])
            scores.append(s)
            if s > best[0]:
                best = (s, r, mode)
    s, r, mode = best
    second = sorted(scores)[-2]
    note = NOTES[r]
    cam = (f"{_CAMELOT_MAJOR[note]}B" if mode == "maj" else f"{_CAMELOT_MINOR[note]}A")
    return f"{note} {'Dur' if mode == 'maj' else 'Moll'}", cam, round(max(0.0, s - second) * 5, 2)


def _energy(y: np.ndarray, mag: np.ndarray, bpm: float | None) -> float:
    """0..1 aus Lautheit, Anschlagdichte, Helligkeit und Tempo (grob wie Spotifys „energy“)."""
    frames = y[: len(y) // HOP * HOP].reshape(-1, HOP) if len(y) >= HOP else y.reshape(1, -1)
    rms = np.sqrt(np.mean(frames ** 2, axis=1) + 1e-12)
    loud = 20 * np.log10(np.mean(rms) + 1e-9)                       # dBFS, typ. -30 … -6
    loud_n = np.clip((loud + 30) / 24, 0, 1)
    logm = np.log1p(100 * mag)
    flux = np.maximum(0, np.diff(logm, axis=0)).mean()
    flux_n = np.clip((flux - 20) / 60, 0, 1)
    freqs = np.fft.rfftfreq(N_FFT, 1 / SR)
    cent = float((mag * freqs).sum() / (mag.sum() + 1e-9))
    bright_n = np.clip((cent - 800) / 2700, 0, 1)
    return round(float(0.4 * loud_n + 0.3 * flux_n + 0.15 * bright_n) + _tempo_share(bpm), 2)


def _tempo_share(bpm: float | None) -> float:
    """Anteil des Tempos an der Energie (0..0,15)."""
    return 0.15 * float(np.clip((bpm - 70) / 110, 0, 1) if bpm else 0.5)


def analyse(data: bytes, genre: str | None = None) -> dict:
    y = decode(data)
    y = y - y.mean()
    mag = _stft_mag(y)
    tempi, bconf = _tempo(_onsets(mag))
    bpm = pick_bpm(tempi, genre)
    key, cam, kconf = _key(y)
    return {"bpm": round(bpm, 1) if bpm else None, "bpm_conf": round(bconf, 2), "tempi": [round(b, 1) for b in tempi],
            "key": key or None, "camelot": cam or None, "key_conf": kconf, "energy": _energy(y, mag, bpm)}


def _settle(f: dict, genre: str | None, deezer_bpm: float | None = None) -> dict:
    """Tempo aus den gespeicherten Kandidaten festlegen: Deezers Angabe (vom Label) ist genauer als 30 s Analyse, danach
    entscheidet das Genre – das steht oft erst nach dem Messen fest. Ohne beides bleibt alles, wie es ist."""
    if deezer_bpm and deezer_bpm > 40 and f.get("tempi") != (stated := [round(float(deezer_bpm), 1)]):
        f = {**f, "tempi": stated, "bpm_conf": 1.0}
    elif not genre:
        return f
    bpm = pick_bpm(f.get("tempi") or [f.get("bpm")], genre)
    bpm = round(bpm, 1) if bpm else None
    if bpm == f.get("bpm"):
        return f
    if f.get("energy") is not None:                          # die Energie hängt zum Teil am Tempo
        f = {**f, "energy": round(f["energy"] - _tempo_share(f.get("bpm")) + _tempo_share(bpm), 2)}
    return {**f, "bpm": bpm}


def _outdated(f: dict, genre: str | None) -> bool:
    """Noch mit dem früheren Verfahren gemessen (ohne „tempi“) und wahrscheinlich falsch? Das nahm bei Breakbeats gern zwei
    Drittel des Tempos. Was zum Genre passt oder von Deezer stammt (Sicherheit 1), gilt weiter; bei Genres ohne typischen
    Bereich ist ein Fehler nicht zu erkennen – dort bleibt der Wert, bis er ohnehin abläuft (_TTL)."""
    return ("tempi" not in f and f.get("bpm_conf") not in (None, 1) and (not genre or genre in GENRE_BPM)
            and not _typical(f.get("bpm"), genre))


def _measure(t: Track, genre: str | None) -> dict | None:
    """Hörprobe holen und auswerten. {} = Deezer hat keine, None = gerade nicht möglich (Netz, kaputte Datei)."""
    import httpx

    from . import preview
    data = preview._download(t.preview_url) if t.preview_url and "dzcdn" in t.preview_url else None
    if not data:                            # kein Link gespeichert oder abgelaufen -> aktuellen holen
        try:
            urls = preview._fresh_deezer_urls(t.isrc, t.ids.get("deezer"), t.artist, t.title, strict=True)
        except (httpx.HTTPError, ValueError, KeyError) as e:
            dbg.error("audio", "Deezer nicht erreichbar – Tempo/Tonart später", e, song=f"{t.artist} – {t.title}")
            return None
        if not urls:
            return {}
        for url in urls:
            if (data := preview._download(url)):
                break
        if not data:                        # Hörprobe gibt es, war aber nicht ladbar
            return None
    try:
        return analyse(data, genre)
    except Exception as e:  # noqa: BLE001 – kaputte Datei darf nichts abbrechen
        dbg.error("audio", "Hörprobe nicht auswertbar", e, song=f"{t.artist} – {t.title}")
        return None


def features(t: Track, deezer_bpm: float | None = None, refresh: bool = False) -> dict | None:
    """Tempo/Tonart/Energie für einen Song – aus dem Speicher oder aus der Deezer-Hörprobe. None = keine Hörprobe.
    Gemerkt wird „keine Hörprobe“ nur, wenn Deezer das wirklich so gemeldet hat. Bei Netzfehlern bleibt der Song
    offen (nächstes Mal neuer Versuch), bei erreichtem Deezer-Limit kommt ratelimit.LimitReached.
    Wahrscheinlich falsche Tempi des früheren Verfahrens werden einmal nachgemessen; klappt das nicht, gilt der alte Wert."""
    from . import genredb, ratelimit
    key = store.track_key(t)
    genre = t.genre or store.song_genre(genredb.keys_of(t.artists, t.title, t.isrc))
    hit = None if refresh else store.cache_get("audiofeat", key, max_age=_TTL)
    if hit == {}:
        return None
    old = _settle(hit, genre, deezer_bpm) if hit else None
    if old and not _outdated(old, genre):
        if old != hit:
            store.cache_set("audiofeat", key, old)
        return old
    try:
        f = _measure(t, genre)
    except ratelimit.LimitReached:
        if not old:
            raise
        return old
    if f is None:                           # nicht merken
        return old
    if f:
        f = _settle(f, genre, deezer_bpm)
    elif old:                               # Hörprobe gibt es nicht mehr -> alten Wert behalten, nicht wieder fragen
        f = {**old, "tempi": [old["bpm"]] if old.get("bpm") else []}
    store.cache_set("audiofeat", key, f)
    return f or None


def camelot_distance(a: str | None, b: str | None) -> int:
    """0 = gleich, 1 = Nachbar (±1 oder Dur/Moll-Wechsel) … 6 = Gegenpol. Unbekannt -> 3."""
    if not a or not b:
        return 3
    na, ma, nb, mb = int(a[:-1]), a[-1], int(b[:-1]), b[-1]
    d = min((na - nb) % 12, (nb - na) % 12)
    return d + (0 if ma == mb else 1) if d else (0 if ma == mb else 1)
