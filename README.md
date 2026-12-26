<p align="center"><img src="assets/logo/logo.svg" width="120" alt="SH-Tunebridge-Logo"></p>

# SH-Tunebridge

Songs erkennen, bis ins Subgenre einordnen
(z. B. *Drum & Bass → Liquid / Neurofunk / Jump Up / Jungle*, *Dubstep → Riddim / Melodic / Tearout*),
ähnliche Songs finden, große Playlists in Genre-Playlists aufteilen, **Links zu Songs/Playlists einfügen und
analysieren**, reinhören, **Künstler direkt unterstützen** (Kauf-Links ohne Provision), **Hinweise auf KI-Musik**
sehen – und Playlists/Likes übertragen (**TIDAL** und **Spotify**). KI-Analyse lokal oder mit eigenem Key bei
Claude, OpenAI oder Gemini.

> **Community-Projekt – Nutzung auf eigene Gefahr.** SH-Tunebridge ist ein privates, kostenloses
> Projekt und steht in keiner Verbindung zu den angebundenen Diensten. Teile davon nutzen
> **inoffizielle Schnittstellen** – bitte vorher [„Community-Projekt, Haftung & Konten“](#community-projekt-haftung--konten) lesen.

## Installation als AppImage (empfohlen)

1. Unter [Releases](https://github.com/Bigsmoke002/SH-Tunebridge/releases) die Datei
   `SH-Tunebridge-<version>-x86_64.AppImage` herunterladen – am besten in einen festen Ordner wie `~/Programme`.
2. Ausführbar machen: Rechtsklick → Eigenschaften → „Als Programm ausführen“ – oder `chmod +x SH-Tunebridge-*.AppImage`.
3. Starten. SH-Tunebridge trägt sich selbst ins Startmenü ein und aktualisiert sich künftig selbst
   (nur signierte Versionen, vorher wird gesichert).

Beim Update lädt die App die neue Datei (`SH-Tunebridge-<neue version>-x86_64.AppImage`) in denselben Ordner.
Die alte Datei wird zu einem Verweis auf die neue – eigene Starter, Panel-Pins und Autostart-Einträge mit dem
alten Namen funktionieren also weiter.

Läuft auf aktuellen Linux-Desktops (x86_64, ab etwa Ubuntu 22.04 / Debian 12 / Fedora 38).
Falls das AppImage nicht startet, fehlt meist FUSE: Paket `fuse3` (bzw. `libfuse2`) installieren
oder mit `--appimage-extract-and-run` starten.

## Windows und macOS

**Windows 10/11 (64 Bit):** `SH-Tunebridge-<version>-windows-setup.exe` herunterladen und starten. Das Setup
installiert die App für deinen Benutzer (keine Adminrechte), legt Startmenü- und auf Wunsch Desktop-Verknüpfung an
und trägt sie unter *Einstellungen → Apps* ein (dort auch deinstallieren – deine Daten bleiben erhalten).
SH-Tunebridge ist unter Windows eine **richtige Desktop-App** (eigenes Fenster über Microsoft Edge WebView2, kein
Browser). Fehlt WebView2, installiert das Setup es von Microsoft mit; die App selbst bietet es sonst beim Start an.
Windows SmartScreen warnt beim ersten Start („Unbekannter Herausgeber“), weil das Programm nicht mit einem
kostenpflichtigen Zertifikat signiert ist → „Weitere Informationen“ → „Trotzdem ausführen“.
Desktop-Ton wird direkt über Windows (WASAPI-Loopback) aufgenommen – ohne Zusatzprogramme.
Wer lieber ohne Installation arbeitet: `SH-Tunebridge-<version>-windows-x64.zip` entpacken und `SH-Tunebridge.exe`
starten (dieses Paket nutzt auch der Updater).

**macOS (Apple Silicon):** `SH-Tunebridge-<version>-macos-arm64.dmg` öffnen und die App in „Programme“ ziehen.
Da die App nicht bei Apple notarisiert ist (kostet 99 $/Jahr), beim ersten Start: Rechtsklick → „Öffnen“
(bzw. *Systemeinstellungen → Datenschutz & Sicherheit → Trotzdem öffnen*).
Desktop-Ton erlaubt macOS nur über ein virtuelles Audiogerät, z. B. das kostenlose „BlackHole“; ohne
geht die Erkennung über das Mikrofon. Beim ersten Mal fragt macOS nach der Mikrofon-Erlaubnis.

Unterschiede zu Linux: einzelne Anwendungen lassen sich nur unter Linux getrennt aufnehmen, und „Was spielt
gerade?“ (Player-Erkennung) gibt es vorerst nur unter Linux. Updates: Die App prüft auf neue **signierte**
Versionen und installiert sie auf Klick (Windows/macOS: Austausch beim Neustart, vorher automatische Sicherung).
**Windows mit Version 0.9.1 oder älter:** Das Selbst-Update tauscht dort die Programmdateien nicht aus (Fehler im
Austausch-Skript) – bitte 0.9.2 oder neuer **einmal von Hand** mit dem Setup installieren; danach aktualisiert sich
die App wieder selbst.
Gebaut und getestet werden diese Versionen auf GitHubs eigenen Windows- und Mac-Rechnern.

## Android

Unter [Releases](https://github.com/Bigsmoke002/SH-Tunebridge/releases) liegt auch die Handy-App als
`SH-Tunebridge-<version>.apk` (ab Android 10). Hat sich an ihr nichts geändert, hat ein Release keine APK und verweist auf
die letzte Version mit APK. Im Google Play Store gibt es die App nicht, und sie nutzt keine Google-Play-Dienste.

1. APK auf dem Handy herunterladen und öffnen.
2. Android fragt einmal, ob Apps aus dieser Quelle erlaubt sind. Google Play Protect kann zusätzlich einen App-Scan
   empfehlen, weil die App nicht aus dem Play Store kommt.
3. Neue Versionen findet die App selbst: *Mehr → Über → Nach Updates suchen*, auf Wunsch automatisch einmal am Tag.
   Angeboten werden nur signierte Versionen.

Die App erkennt Songs auch ohne PC, über das Mikrofon oder direkt aus dem Handy-Ton. SoundCloud sperrt das Mithören. Tippe
dort auf *Teilen → Mehr → SH-Tunebridge*, dann landet der Song im Verlauf.

**Mit dem PC koppeln:** am PC unter *Einstellungen → Handy und Discord* auf *Handy koppeln* klicken, am Handy
*Mehr → Mit PC koppeln* öffnen und den QR-Code scannen. Gekoppelt wird erst, wenn du auf beiden Geräten bestätigst.
Danach gleichen sich Verlauf und Playlists im eigenen Netz direkt ab, Ende-zu-Ende verschlüsselt. Unterwegs läuft der
Abgleich über den Server des Entwicklers, aber nur, wenn du das an PC und Handy einschaltest.

## Datenschutz

Kein Tracking, keine Werbung, kein Konto. Standardmäßig bleibt alles auf deinem Rechner. Beim ersten Start
fragt die App einmal, was gespeichert werden darf und ob (freiwillig, standardmäßig aus) anonymisierte
Daten zur Verbesserung an `shtunebridge.bs002.de` gesendet werden dürfen. Erhoben wird nur das Nötigste.
Details, was wann an wen geht: [DATENSCHUTZ.md](DATENSCHUTZ.md).

## Community-Projekt, Haftung & Konten

SH-Tunebridge ist ein privates, nicht-kommerzielles **Community-Projekt** von Bigsmoke002. Es ist kein
offizielles Produkt von Shazam/Apple, TIDAL, Spotify, Google/YouTube, SoundCloud, Deezer, Last.fm, AudD,
ACRCloud oder anderen genannten Diensten, wird von ihnen weder unterstützt noch geprüft. Genannte Namen und
Marken gehören ihren jeweiligen Inhabern und dienen nur der Beschreibung, womit die App zusammenarbeitet.

**Offizielle und inoffizielle Anbindungen** (Stand dieser Version):

| Dienst | Zugang | Wofür |
|---|---|---|
| Shazam | **inoffiziell** (`shazamio`, nachgebaute App-Schnittstelle) | Song-Erkennung (Fingerabdruck, kein Ton) |
| TIDAL | **inoffiziell** (`tidalapi`, Gerätelogin wie in der TIDAL-App – nicht die offizielle Developer-API) | Playlists lesen/anlegen, Lieblingssongs |
| Spotify | offiziell (Web API mit deiner eigenen Spotify-App, Client-ID; Besitzer braucht Premium) | eigene Playlists lesen/anlegen, Lieblingssongs |
| Claude, OpenAI, Gemini | offiziell (dein eigener API-Key, nur nach Zustimmung) | optionale KI-Analyse von Songs/Playlists |
| YouTube | offiziell (YouTube Data API: Google-Login mit deiner eigenen OAuth-App; Schreibrecht erst beim Übertragen; oEmbed für Links) | Playlists und „Mag ich“ lesen, Links einlesen, Playlists übertragen (ca. 60–70 Songs/Tag) |
| SoundCloud | offiziell (SoundCloud API mit deiner eigenen App – Konto braucht Artist Pro; ohne Konto oEmbed für einzelne Songs) | Playlists und Likes lesen, Links einlesen, Genre-Angabe des Künstlers |
| AudD, ACRCloud | offiziell (dein eigener API-Key) | optionale Erkennung mit Audio-Ausschnitt |
| Last.fm | offiziell (dein eigenes API-Konto; Login über die Last.fm-Web-Anmeldung) | Genre-Tags, Loved Tracks |
| Deezer | offiziell (öffentliche API ohne Login) | Cover, Hörprobe, BPM, Genre |
| iTunes-Suche (Apple) | offiziell (öffentliche Such-API) | Links, Cover |
| GitHub | offiziell | Update-Prüfung und -Download |
| Hugging Face | offiziell | optionaler Download des lokalen KI-Modells (Gemma-Bedingungen) |
| `shtunebridge.bs002.de` | Server des Entwicklers | nur mit deiner Einwilligung (siehe Datenschutz) |
| „Öffnen in …“ (Spotify, YouTube, SoundCloud …) | normale Such-Links im Browser | kein API-Zugriff |
| „Kaufen“ (Qobuz, Bandcamp, Beatport, 7digital, iTunes, Amazon) | normale Shop-Links, **ohne Provision**, sortiert von Hi-Res über verlustfrei bis MP3/AAC | Künstler unterstützen |

**Hörproben und GEMA:** Abgespielt werden nur die offiziellen 30-Sekunden-Hörproben von Deezer/Apple, privat auf
deinem Rechner und direkt vom Anbieter gestreamt (mit Quellenhinweis). Es wird keine Musik heruntergeladen,
gespeichert oder öffentlich wiedergegeben – damit entsteht keine GEMA-Pflicht. Cover werden nur angezeigt
(direkt vom Anbieter geladen, mit Quelle) und nie als Datei gespeichert oder exportiert. Wer die App öffentlich nutzt (z. B. Hörproben in einem Laden
oder auf einer Veranstaltung abspielt), braucht dafür selbst die nötigen Lizenzen.

**KI-Musik-Hinweise** stammen aus Community-Tags und Angaben der Dienste und sind **kein Beweis**. Sie werden
nur als „möglicherweise KI-generiert“ mit Quelle angezeigt und lassen sich von dir korrigieren.

Inoffizielle Schnittstellen können jederzeit ohne Vorwarnung aufhören zu funktionieren, und ihre Nutzung
ist von den Nutzungsbedingungen des jeweiligen Dienstes möglicherweise nicht gedeckt.

**Konten und Logins:** Du meldest dich direkt beim jeweiligen Dienst an (Gerätelogin im Browser bzw. dein
eigener API-Key). SH-Tunebridge speichert keine Passwörter; Tokens und Keys liegen nur auf deinem Rechner.
Ob die Nutzung mit deinem Konto zulässig ist, richtet sich nach den Bedingungen des jeweiligen Dienstes –
das zu prüfen liegt bei dir. Es ist nicht auszuschließen, dass ein Dienst die Nutzung inoffizieller Zugänge
erkennt und dein Konto einschränkt, sperrt oder löscht. Wer das nicht riskieren möchte, verbindet keine Konten
und nutzt nur die offiziellen Anbindungen.

**Haftung:** SH-Tunebridge wird kostenlos und ohne Gewähr überlassen; die Nutzung erfolgt auf eigene
Verantwortung. Soweit gesetzlich zulässig, haftet der Entwickler nicht für Schäden aus der Nutzung –
insbesondere nicht für Datenverlust, fehlerhafte, doppelte oder gelöschte Playlists und Likes, falsche
Erkennungen oder Genres sowie für Einschränkungen, Sperren oder Löschungen von Konten bei Drittanbietern.
Unberührt bleibt die Haftung für Vorsatz und grobe Fahrlässigkeit, bei arglistig verschwiegenen Mängeln,
bei Verletzung von Leben, Körper oder Gesundheit sowie nach dem Produkthaftungsgesetz
(verbindlich: [LICENSE](LICENSE), Abschnitt 6). Lege vor dem Übertragen eine Sicherung an.

## Installation mit uv (Alternative, z. B. für Entwickler)
Voraussetzungen: `uv`, `parecord`/`pactl` (libpulse bzw. pulseaudio-utils), ein Browser für die Anmeldung bei Diensten.
```fish
./scripts/install.sh              # aus dem Projektordner
./scripts/install.sh <git-url>    # oder direkt aus dem Repo
```
Keys: `~/.config/tunebridge/config.env` (Vorlage: `config.env.example`).
Daten: `TUNEBRIDGE_DATA` in der config, sonst `~/.local/share/tunebridge`.

## Starten
```fish
tunebridge app       # die App im eigenen Fenster (Startmenü: „SH-Tunebridge“)
tunebridge listen    # schnell im Terminal
```
SH-Tunebridge ist ein eigenständiges Programm: Die Oberfläche läuft im eigenen Fenster, **ohne lokalen Webserver und
ohne offenen Port**. Ausnahmen, jeweils nur solange nötig:

- **Anmeldung** bei Spotify, YouTube, SoundCloud oder Last.fm: Diese Dienste schicken dich nach dem Login an
  `127.0.0.1:8765` zurück. Die App nimmt genau diese eine Antwort an und schließt den Empfang danach wieder.
- **Handy koppeln** (nur wenn du es einschaltest): Der PC nimmt Anfragen gekoppelter Handys auf Port 8766 an.
- **KI auf diesem PC** (nur wenn eingeschaltet): Das Modell läuft als eigenes Programm auf `127.0.0.1:8766`.

Alles liegt links in der Seitenleiste, Unterseiten klappen darunter auf:

| Bereich | Seiten |
|---|---|
| **Erkennen** | Jetzt erkennen, Verlauf (samt „Nicht erkannt“), Mix-Tracklists |
| **Meine Musik** | Playlists (samt Sortieren, Aufteilen, Set-Planer), Neu für dich, Doppelte Songs, Genres prüfen, Statistik |
| **Entdecken** | Stöbern, Ähnliche Songs, Mix erstellen |
| **Dienste** | Konten, Link oder Datei, Übertragen |
| **Teilen** | Freunde, Verzeichnis |
| **Einstellungen** | Allgemein, Erkennung und Genres, Handy und Discord, Sicherung und Speicher, Datenschutz, Für Profis |

Darunter stehen deine eigenen Playlists (sortierbar über ⇅). Wo etwas aus älteren Versionen jetzt liegt, zeigt
*Einstellungen → Allgemein → Dieser PC → Wo ist was?*; die Suche findet auch die alten Namen.

Tastatur:

| Taste | Wirkung |
|---|---|
| `Strg+K` | alles durchsuchen (Seiten, Einstellungen, Playlists, Songs, Verlauf) |
| `Alt+←` / `Alt+→` | zurück / vor (auch die Pfeile rechts im Suchfeld) |
| `Leertaste` | Hörprobe abspielen/anhalten – startet **nie** eine Erkennung (das geht nur per Klick) |
| `Strg+1…5` | Erkennen, Meine Musik, Entdecken, Dienste, Teilen |
| `Strg+,` | Einstellungen |
| `Esc` | Fenster bzw. Seitenpanel schließen |

Eigene Schlüssel trägst du unter *Dienste → Konten* ein (alle auf einmal: *Einstellungen → Für Profis*).

## Funktionen im Überblick

**Erkennen & Entdecken**
- *Erkennen*: Mikrofon, Desktop-Ton oder (Linux) eine einzelne Anwendung; Shazam plus optional AudD/ACRCloud,
  Slowed/Sped-up/Nightcore-Varianten, lokale Wiedererkennung bekannter Songs, „Durchgehend“ für DJ-Sets,
  „Was spielt gerade?“ (Linux, MPRIS): Kennt kein Dienst den Song, etwa einen Upload bei SoundCloud, übernimmt ein Klick,
  was der Player meldet. Die Ansicht unter dem Song ist anpassbar (Reihenfolge, Bereiche ausblenden).
- *Song-Details*: Genre/Subgenre mit Quelle, Hörprobe, „Öffnen in …“, Kaufen ohne Provision, offizieller Player
  (erst nach Klick), Mehr vom Künstler, KI-Musik-Hinweis, Einsortieren, Ähnliche Songs, „Passt dazu“.
- *Ähnliche Songs* zeigen BPM, Camelot-Tonart und Energie (lokal aus der Hörprobe gemessen) und „mixbar“.
- *Entdecken*: in Deezer, Apple Music, MusicBrainz (und mit eigenem Key/Token Last.fm, Discogs) gleichzeitig stöbern –
  Suche, Künstler- und Albumseiten, Charts und Genre-Tags; dazu „Ähnlich zu einem Song“. *Verlauf* und *Statistik*
  (mit Jahresrückblick) nur lokal.
- *Mix erstellen*: aus bis zu 5 Künstlern **oder einem Genre/Subgenre** (z. B. *Drum & Bass › Liquid*) eine neue
  Playlist bauen – Genre-Künstler aus deiner Bibliothek, der Gemeinschafts-DB, MusicBrainz und (mit Key) Last.fm. „Wie passend?“ von *Locker*
  (nur Ähnlichkeit) über *Passend* (±15 % Tempo) und *Mixbar* (±6 %, harmonische Übergänge, DJ-Reihenfolge) bis
  *DJ-genau* (±3 %, Energie-Verlauf); dazu BPM-Bereich, Tonart, Energie, Bekanntheit und Songs pro Künstler.
  Sofort anhören, Songs tauschen oder entfernen, als Playlist speichern und im Set-Planer weiterbearbeiten.
- *Player*: Hörproben mit ⏮ ▶ ⏭ – alle Songs der aktuellen Ansicht bilden die Warteschlange.

**Playlists**
- *Playlists*: eigene lokale Playlists, sortierbar (Name, Größe, zuletzt geändert, neueste); *Sortieren* in
  6 Stufen (von „passende Mixes“ bis „Mikro-Genre“) mit Vorschau – jede Playlist einzeln oder alle zusammen übernehmen.
- *Dienste*: Playlists von Spotify, TIDAL, YouTube, SoundCloud, Last.fm, Deezer ansehen und sortieren lassen;
  „Alles einlesen“ holt alle Lieblingssongs und Playlists auf einmal.
- *Neu für dich*: neue Likes und Playlist-Songs der verbundenen Dienste mit Einsortier-Vorschlägen; filterbar nach
  Text, Dienst, Quelle, Genre, Status, BPM und sortierbar.
- *Link oder Datei*: Song-, Album- und Playlist-Links aller großen Dienste, Playlist-Dateien und Datenexporte einlesen,
  reinhören und übernehmen.
- *Aufteilen* (in der Playlist): große Playlist → Genre-Playlists. *Übertragen*: zwischen lokal, Spotify, TIDAL,
  YouTube und SoundCloud.
- *Set-Planer* (in der Playlist): DJ-taugliche Reihenfolge nach Tempo und Tonart. *Doppelte Songs*: Duplikate finden
  (Remix/Edit/Bootleg/VIP zählen **nicht** als doppelt).
- *Teilen › Freunde*: Playlists Ende-zu-Ende verschlüsselt per Schlüssel mit Freunden teilen.
- *Teilen › Verzeichnis*: öffentliches Playlist-Verzeichnis – stöbern, übernehmen, eigene Playlists unter Pseudonym
  veröffentlichen, melden (standardmäßig aus).

**Genres**
- *Genres prüfen*: Playlists einordnen lassen und Vorschläge bestätigen/korrigieren.
- *Gelernte Genres* (Einstellungen): alle gespeicherten Songs *neu einordnen* (offline) oder nur die mit unsicherem Genre
  online *neu nachschlagen* – im Hintergrund, jederzeit abbrechbar. Songs bleiben in ihren Playlists.
- *Gemeinschaft* (Einstellungen → Datenschutz): signierte Gemeinschafts-Genre-Datenbank laden (vorausgewählt, abwählbar),
  eigene Einordnungen bzw. Bibliotheks-Genres beitragen (standardmäßig aus).

**Sonstiges**
- *Einstellungen* (durchsuchbar): Darstellung, Updates, Erkennungsdienste, Genre-Quellen, KI, Handy, Discord-Status,
  Sicherung, Zwischenspeicher, Datenverbrauch, Einwilligungen, Gemeinschaft, alle Schlüssel, Debug-Protokoll.
- Desktop-Begleiter: Schwebe-Icon und Tray-Symbol; Discord Rich Presence (nur wenn eingeschaltet).

## Daten, Sicherung & neuer Rechner
Alles liegt in **einer SQLite-Datenbank** (`$TUNEBRIDGE_DATA/tunebridge.db`, WAL, versioniertes Schema
mit automatischen Migrationen): Verlauf, Playlists, Genre-Cache.

- **Automatisch**: einmal täglich beim Start → `$TUNEBRIDGE_BACKUP_DIR` (z. B. `~/Backups/tunebridge`), die letzten 14 bleiben.
- **Manuell**: in der App unter *Einstellungen → Sicherung und Speicher* oder `tunebridge backup [--keys]`.
- Ein Backup ist eine Datei `*.tbbackup` (ZIP: DB-Schnappschuss, Exporte, optional `config.env`; Rechte 600).

**Rechner neu aufgesetzt:**
```fish
./scripts/install.sh                                  # App installieren
tunebridge restore ~/Backups/tunebridge/<datei>.tbbackup --keys
```
oder in der App: *Einstellungen → Sicherung und Speicher → Datei wählen → Wiederherstellen*.
`--merge` bzw. „Zusammenführen“ fügt ein Backup zu vorhandenen Daten hinzu (z.B. zweiter Rechner) –
ohne Duplikate. Vor jeder Wiederherstellung wird der aktuelle Stand automatisch gesichert.

## Updates & Releases
- Releases werden **signiert** (SSH-Signatur des Herausgebers); der öffentliche Schlüssel steht in
  `src/tunebridge/release_signers` und wird mit ausgeliefert.
- Neue Version veröffentlichen – immer in dieser Reihenfolge:
  1. `uv run pytest -q`, committen, pushen, dann `gh workflow run build --ref main` – Tests und Bau auf
     Linux, Windows und macOS inkl. Rauchtest (App-Fenster wie per Doppelklick, kein offener Port) müssen grün sein.
  2. `./scripts/release.sh X.Y.Z "Kurzbeschreibung" "Punkt 1" …` – testet, erhöht die Version, signierter Tag,
     Push, baut das AppImage (Docker, ubuntu:22.04) und lädt es mit signiertem Manifest hoch.
  3. Der Tag startet die CI „build“ (Windows-zip, macOS-dmg). Danach `./scripts/publish-platforms.sh X.Y.Z`
     (prüft, signiert die Manifeste und lädt hoch). macOS-Runner manchmal überlastet → `gh run rerun`.
  4. Handy-App, nur wenn sich dort etwas geändert hat: mit `./scripts/publish-android.sh --test` bauen, auf einem echten
     Handy testen, dann `./scripts/publish-android.sh X.Y.Z`.
  5. Änderungen in `CHANGELOG.md` eintragen.
- Die App prüft beim Start, danach **stündlich** (und unter *Einstellungen → Allgemein → Jetzt prüfen*) auf neue
  **signierte** Versionen; nach einem Fehler (offline) nach 15 Minuten erneut. Sie zeigt die Änderungen, sichert
  die DB und installiert erst nach Klick. Unsignierte oder fremd signierte Versionen werden ignoriert; ein
  Release, dessen Dateien noch hochgeladen werden, wird einfach später erkannt. Der Signier-Schlüssel darf nie
  ins Repo und nie verloren gehen (Kopie mit ins Backup).
- Gemeinschafts-Genre-Datenbank: wird auf dem Rechner des Herausgebers gebaut und mit demselben Schlüssel
  signiert (Namespace `sh-tunebridge-genredb`); die App lädt sie höchstens einmal am Tag – vorausgewählt im
  Einrichtungsdialog, jederzeit abwählbar, nie vor dem Speichern des Dialogs.

## Song erkennen („Shazam“)
- Erkennung parallel über **Shazam** (kein Key), **AudD**, **ACRCloud** (Keys optional);
  stimmen mehrere überein, wird das angezeigt. SoundHound hat keine öffentliche API.
- Hörprobe: Apple-/Deezer-Vorschau (30 s), direkt vom Anbieter gestreamt.
- **Offizieller Player** (zusätzlich): YouTube, Spotify, Apple Music, TIDAL, SoundCloud, Deezer – lädt erst nach
  Klick und Datenschutz-Hinweis, „immer laden“ je Anbieter widerrufbar.
- **Mehr vom Künstler**: weitere Songs, getrennt in Solo und Zusammenarbeiten (Deezer, über den geprüften Song).
- Genre/Subgenre: Last.fm-Tags → Genre-Baum; optional lokales LLM fürs Subgenre;
  Notlösung über BPM (Deezer). **Künstler und Titel werden gegengeprüft**: Tags eines anderen Songs
  (Last.fm-Autokorrektur) zählen nicht, und Künstler-Tags von Namensvettern (z. B. „Kanine“: DnB-Produzent vs.
  Deathcore-Band) werden verworfen, wenn sie nicht zum Song-Genre bzw. zum geprüften Deezer-Künstler passen.
  Nennt der Dienst „Dance“ oder „Hip-Hop“, während beim Künstler vor allem Metal, Punk oder J-Rock steht, gilt die ganze
  Liste als die einer gleichnamigen Band (z. B. „Rebelion“). Mischformen wie „electronic rock“ reichen dafür nicht.
  Das Tag „hardcore“ allein macht keinen Song zu Hardstyle / Hardcore, denn meist ist Hardcore-Punk gemeint.
- Vorschlag der passenden Playlist: Genre-/Subgenre-Verteilung, Künstler, Tags und
  Playlist-Name (z.B. „Liquid Vibes“). Passt nichts → neue Genre-Playlist.
- **Durchgehend**: hört alle paar Sekunden zu und protokolliert jeden neuen Song (z.B. bei DJ-Sets).

## Dienste & Übertragen
- **Einrichten ohne Fachwissen:** Für Spotify, YouTube, SoundCloud und Last.fm führt ein Assistent Schritt für
  Schritt durch die Entwickler-App (Kopieren-Knöpfe, Skizzen, Häkchen-Kontrollen, Hilfe bei typischen Fehlermeldungen)
  und meldet dich danach an. Deezer: Login nicht möglich (Deezer nimmt keine neuen Entwickler-Apps an) – der
  Assistent hilft, das öffentliche Profil zu verknüpfen.
- **Ohne Login:** Spotify-Kontodaten (ZIP), Google Takeout (YouTube-Playlists + Musikbibliothek) oder die
  Apple-Music-Mediathek (XML) importieren – alle Playlists auf einmal, kein Premium, keine Entwickler-App.
- **Playlists teilen:** eigene Playlists per Schlüssel mit Freunden teilen – privater Schlüssel (lesen +
  ändern, z. B. für den zweiten Rechner), öffentlicher Schlüssel (nur lesen, nur freigegebene Playlists).
  Ende-zu-Ende verschlüsselt, nur Songlisten (keine Musik, keine Cover), standardmäßig aus. Details in
  [DATENSCHUTZ.md](DATENSCHUTZ.md#playlists-teilen-ende-zu-ende-verschlüsselt-standard-aus).

| Dienst | Status | Login |
|---|---|---|
| TIDAL | ✅ Playlists/Lieblingssongs lesen, Playlists anlegen, Songs liken | Gerätelogin im Browser, kein Entwickler-Key |
| Spotify | ✅ Playlists/Lieblingssongs lesen, Playlists anlegen | eigene kostenlose App im Spotify-Developer-Dashboard (Client-ID) |
| YouTube / YouTube Music | ✅ Playlists und „Mag ich“ lesen, übertragen (Schreibrecht auf Klick, Tageskontingent ca. 60–70 Songs) | Google-Login mit eigener OAuth-App (Desktop-App, Client-ID + Secret) |
| SoundCloud | ✅ Playlists und Likes lesen, übertragen (private Playlist, max. 500 Songs) | Login mit eigener SoundCloud-App (Client-ID + Secret, Artist Pro nötig) |
| Apple Music | nur offiziell möglich | Apple Developer Program (99 $/Jahr) – kein inoffizieller Weg (Rechtslage) |

**Neu für dich:** Alle paar Stunden (einstellbar) schaut SH-Tunebridge in deine verbundenen Dienste. Neue Likes
und Playlist-Songs werden analysiert (Genre, Tempo) und mit Vorschlägen gezeigt, in welche deiner Playlists sie
passen – ein Klick sortiert sie ein. Alles lokal; gespeichert werden nur Prüfsummen schon gesehener Songs.

Abgleich: ISRC zuerst, sonst Textsuche + Fuzzy-Abgleich (Remix/VIP werden unterschieden).
Gefundene Treffer werden gespeichert – erneute Übertragungen kosten keine API-Aufrufe.

**„Öffnen in …“** im Song-Detail: direkte Links (Deezer, Apple Music über die freie iTunes-Suche, von den
Erkennungsdiensten gelieferte Links, TIDAL nach einem Abgleich), sonst Such-Links ohne API-Aufruf.

## Updates aus einem privaten Repo

Ist das GitHub-Repo privat, braucht jeder Rechner Lesezugriff: auf dem Rechner einen SSH-Schlüssel erzeugen,
im Repo unter *Settings → Deploy keys* **ohne** Schreibrecht hinzufügen und in `config.env`
`UPDATE_REPO=git@<ssh-alias>:Bigsmoke002/SH-Tunebridge.git` setzen. Bei einem öffentlichen Repo entfällt das.

## KI auf diesem PC

*Einstellungen → Erkennung und Genres → KI auf diesem PC*: Modell wählen (Gemma 3 von Google: Leicht 4B · Mittel 12B ·
Qualität 27B; Bedingungen vor dem Download bestätigen), Download läuft im Hintergrund (pausierbar, fortsetzbar, SHA256-geprüft). Ausführen auf **CPU + RAM** oder
**Grafikkarte** (Vulkan, NVIDIA/AMD/Intel). SH-Tunebridge startet dafür llama.cpp als eigenes Programm auf
`127.0.0.1:8766` – nur bei Bedarf, stoppt nach 10 min ohne Nutzung und immer zusammen mit der App.
Speicherort: `<Daten>/llm` (änderbar über `TUNEBRIDGE_MODELS_DIR`).

## CLI
```fish
uv run tunebridge --help
uv run tunebridge genre "Netsky - Come Alive"
uv run tunebridge similar "Netsky - Come Alive" --same-sub
uv run tunebridge export tidal                                  # Playlists und Likes als JSON (App vorher beenden)
uv run tunebridge transfer data/exports/tidal.json spotify      # Probelauf; mit --no-dry-run wirklich übertragen
uv run pytest
```

## Ablauf einer Übertragung
```
Quelle --export--> data/exports/<quelle>.json --classify--> (Genres)
                          |                          \--split--> Genre-Playlists
                          \--transfer <ziel> --> Suche + Abgleich --> Ziel-Playlists
                                                  nicht Gefundenes -> Liste zum Prüfen
```
Abgleich (`matching.py`): **ISRC** zuerst (exakt), sonst Fuzzy-Vergleich von
Titel/Künstler/Dauer. Remix/VIP/Edit wird **nicht** mit dem Original verwechselt.

## Plattformen – was geht, was nervt (Recherche-Stand)
| Dienst | Zugang | ISRC | Hinweis |
|---|---|---|---|
| Spotify | Web API, eigene App (Dev-Mode reicht für dich selbst) | ja | Seit Ende 2024 für neue Apps **keine** Recommendations/Audio-Features/Genres mehr → Genres kommen von Last.fm & Co. |
| TIDAL | `tidalapi` (inoffiziell, Gerätelogin) – **umgesetzt** | ja | offizielle Developer-API wäre die sauberere Alternative |
| YouTube / YouTube Music | Data API v3 mit eigenem Google-OAuth-Client – **umgesetzt (Lesen + Übertragen)** | nein | YouTube-Music-Bibliothek (Alben, Uploads) bietet die API nicht; Likes landen meist in „Mag ich“ |
| SoundCloud | offizielle API mit eigener App (Artist Pro) – **umgesetzt (Lesen + Übertragen)** | teils | Tags der Uploader sind super für Subgenres |
| Apple Music | MusicKit | ja | **Apple Developer Program (99 $/Jahr)** nötig |

## Genre-Erkennung
- `genres/taxonomy.py`: Genre-Baum mit Tag-Synonymen – hier Subgenres ergänzen.
- `genres/classify.py`: gewichtete Tags → Genre/Subgenre + Sicherheit.
- `genres/titles.py`: Genre-Angaben im Titel. Nennt ein Remix sein Genre selbst („(Hardtekk Remix)“, „(DnB Mix)“),
  gilt es vor allen Tags; die gehören oft zum Original. „(Acoustic)“ nennt nur die Fassung und bleibt ein Hinweis
  unter mehreren.
- Quellen: **Last.fm**, **MusicBrainz** (Song + geprüfter Künstler), Apple-/Deezer-Genres (fertig).
- `genres/sources/soundcloud.py`: Kennt keine dieser Quellen einen Song von **SoundCloud** genau, zählt das Genre, das der
  Künstler dort angegeben hat (offizielle API, nur mit verbundenem Konto), sonst als Schätzung das seiner übrigen Songs.
  Nach den Regeln von SoundCloud bleiben seine Angaben nur im Arbeitsspeicher und gehen an keine KI.
- **Eigene Einordnungen** (`genredb.py`, Seite *Genres prüfen*): Playlists einordnen lassen (App-Ergebnis,
  Genre-Name der Playlist – nur lokal ausgewertet –, optional eine KI, die nur Künstler/Titel/Album/Tempo sieht),
  Vorschläge bestätigen oder korrigieren; im Song-Detail „Genre festlegen“. Eigene Einordnungen gelten sofort.
  Mit Einwilligung fließen sie pseudonym in die **Gemeinschafts-Genre-Datenbank** (erst ab mehreren unabhängigen
  Installationen, signiert mit dem Release-Schlüssel, Namespace `sh-tunebridge-genredb`).
  Geplant: Discogs-Styles, optional **Audio-Analyse** (Essentia, Discogs-400-Modell, lokal) über 30-s-Previews
  (z. B. Deezer) – für Songs ohne brauchbare Tags.

## Roadmap
- [x] Datenmodell, Abgleich, Genre-Baum, Last.fm, Aufteilen (Vorschau), Tests
- [x] Song-Erkennung (Shazam/AudD/ACRCloud), Oberfläche, Playlist-Vorschläge, Dauer-Modus
- [x] Provider TIDAL, lokales KI-Modell, Sicherungen, signierte Updates
- [x] Song-Speicher, lokale Wiedererkennung, Liste „Nicht erkannt“, Einwilligungen beim ersten Start
- [x] Spotify (offiziell), Links einfügen & analysieren, KI-Anbieter (lokal/eigen/Claude/OpenAI/Gemini)
- [x] Kauf-Links ohne Provision, Hinweise auf KI-Musik
- [x] Windows und macOS (erste Version)
- [x] Gemeinschafts-Genre-Datenbank, Playlists teilen (E2E), öffentliches Verzeichnis
- [x] Set-Planer, Doppelte Songs, „Neu für dich“ mit Filtern, globale Suche, BPM/Tonart bei ähnlichen Songs
- [x] Android-App: Erkennen, Verlauf, Playlists, Abgleich mit dem PC
- [x] Eigenständiges Programm ohne lokalen Server
- [ ] Windows/macOS: „Was spielt gerade?“ über die System-Mediensteuerung
- [ ] Lokale Audio-Prüfung auf KI-Musik (offenes Modell, optional)
- [ ] `transfer` mit Report unsicherer Treffer (CSV/HTML zum Abhaken)
- [ ] Weitere Genre-Quellen + Audio-Analyse

## Lizenz

© 2026 Bigsmoke002 – alle Rechte vorbehalten. Private, nicht-kommerzielle Nutzung ist erlaubt;
kopieren, verändern und weitergeben nicht. Details: [LICENSE](LICENSE). Fremde Bestandteile: [THIRD_PARTY.md](THIRD_PARTY.md).

**Logo und Name:** Das SH-Tunebridge-Logo (`assets/logo/`) und der Name „SH-Tunebridge“ gehören Bigsmoke002 –
alle Rechte vorbehalten. Sie sind nicht von der Nutzungserlaubnis umfasst. Ohne vorherige schriftliche
Erlaubnis dürfen sie weder verwendet, verändert, nachgeahmt noch als eigene ausgegeben, angemeldet oder
beansprucht werden – auch nicht für Forks, andere Projekte, Shops oder Profile. Erlaubt bleibt nur, sie
unverändert zu zeigen, um auf dieses Projekt hinzuweisen.
