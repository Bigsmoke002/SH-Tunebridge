package de.bs002.tunebridge.ui.screens

import android.Manifest
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import android.app.Activity
import android.media.projection.MediaProjectionConfig
import android.media.projection.MediaProjectionManager
import android.os.Build
import androidx.compose.material3.AlertDialog
import de.bs002.tunebridge.audio.CaptureService
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import de.bs002.tunebridge.App
import de.bs002.tunebridge.Listener
import de.bs002.tunebridge.R
import de.bs002.tunebridge.data.Recognition
import de.bs002.tunebridge.net.SoundCloud
import de.bs002.tunebridge.ui.Fmt
import de.bs002.tunebridge.ui.favorite
import de.bs002.tunebridge.ui.components.BtnKind
import de.bs002.tunebridge.ui.components.Cover
import de.bs002.tunebridge.ui.components.GenreChip
import de.bs002.tunebridge.ui.components.Notice
import de.bs002.tunebridge.ui.components.Orb
import de.bs002.tunebridge.ui.components.OrbMode
import de.bs002.tunebridge.ui.components.SectionLabel
import de.bs002.tunebridge.ui.components.TbButton
import de.bs002.tunebridge.ui.components.TbCard
import de.bs002.tunebridge.ui.components.TrackLine
import de.bs002.tunebridge.ui.shownGenre
import de.bs002.tunebridge.ui.theme.Ico
import de.bs002.tunebridge.ui.theme.Tb
import de.bs002.tunebridge.ui.theme.TbIcon
import de.bs002.tunebridge.ui.theme.TbType
import kotlinx.coroutines.delay

@Composable
fun ListenScreen(openSong: (String) -> Unit, openPc: () -> Unit) {
    val ctx = LocalContext.current
    val listener = App.listener
    val state by listener.state.collectAsState()
    val settings by App.repo.settings.collectAsState()
    val history by App.repo.history.collectAsState()
    var askMic by remember { mutableStateOf(false) }
    var askSystem by remember { mutableStateOf(false) }
    var askPhoneMusic by remember { mutableStateOf<Int?>(null) }
    val soundCloud = remember { ctx.packageManager.getLaunchIntentForPackage(SoundCloud.APP) }     // null = nicht installiert
    val projection by CaptureService.projection.collectAsState()

    // Handy-Ton: System-Dialog „Aufnahme starten“ – danach übernimmt der Vordergrund-Dienst und erkennt gleich
    val capture = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { r ->
        val data = r.data
        if (r.resultCode == Activity.RESULT_OK && data != null) CaptureService.begin(ctx, r.resultCode, data, listen = true)
    }
    val notify = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { }
    var again by remember { mutableStateOf(0) }
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { ok ->
        if (ok) again++
    }
    fun go(seconds: Int? = null, micAnyway: Boolean = false) {
        if (listener.busy) { listener.cancel(); return }
        val system = App.repo.settings.value.system
        // Musik läuft auf diesem Handy: Das Mikrofon hört den eigenen Lautsprecher schlecht (Android filtert ihn) –
        // Handy-Ton hört digital mit und klappt viel zuverlässiger.
        // (Nicht mit USB-Soundkarte: Dann spielt nicht der Handy-Lautsprecher, das Mikrofon hört die Boxen normal.)
        if (!system && !micAnyway && ctx.getSystemService(android.media.AudioManager::class.java)?.isMusicActive == true &&
            de.bs002.tunebridge.audio.AudioRoutes.usbOutput(ctx) == null) {
            askPhoneMusic = seconds ?: settings.seconds; return
        }
        if (system && !App.repo.settings.value.systemAck) { askSystem = true; return }
        if (!system && !App.repo.settings.value.micAck) { askMic = true; return }
        val granted = ContextCompat.checkSelfPermission(ctx, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
        if (!granted) { permission.launch(Manifest.permission.RECORD_AUDIO); return }
        if (!system) { listener.start(seconds ?: settings.seconds); return }
        if (CaptureService.projection.value != null) { listener.start(seconds ?: settings.seconds, system = true); return }
        if (Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            notify.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
        val mpm = ctx.getSystemService(MediaProjectionManager::class.java)
        // Ab Android 14 ließe sich auch eine einzelne App wählen – gehört würde trotzdem das ganze Handy. Dann soll der Dialog es auch so sagen.
        capture.launch(if (Build.VERSION.SDK_INT >= 34) mpm.createScreenCaptureIntent(MediaProjectionConfig.createConfigForDefaultDisplay())
            else mpm.createScreenCaptureIntent())
    }
    LaunchedEffect(again) { if (again > 0) go() }
    // Schnellkachel, Widget, Kurzbefehl
    val request by App.listenRequest.collectAsState()
    LaunchedEffect(request) {
        val sys = request ?: return@LaunchedEffect
        App.listenRequest.value = null
        if (App.repo.settings.value.system != sys) App.repo.updateSettings { it.copy(system = sys) }
        if (!listener.busy) go()
    }

    if (askMic) MicNotice(
        onOk = { App.repo.updateSettings { it.copy(micAck = true) }; askMic = false; go(micAnyway = true) },
        onCancel = { askMic = false },
    )
    askPhoneMusic?.let { secs ->
        AlertDialog(
            onDismissRequest = { askPhoneMusic = null }, containerColor = Tb.bg2,
            title = { Text("Musik läuft auf diesem Handy", style = TbType.title, color = Tb.text) },
            text = {
                Text("Über das Mikrofon klappt das oft nicht – Android filtert den eigenen Lautsprecher heraus. " +
                    "„Handy-Ton“ hört direkt mit, was das Handy abspielt, und erkennt viel zuverlässiger." +
                    if (soundCloud != null) " Bei SoundCloud geht das nicht: Teile den Song dort mit SH-Tunebridge." else "",
                    style = TbType.body, color = Tb.text2)
            },
            confirmButton = {
                TbButton("Handy-Ton nehmen", {
                    askPhoneMusic = null
                    App.repo.updateSettings { it.copy(system = true) }
                    go(secs)
                }, kind = BtnKind.Primary)
            },
            dismissButton = { TbButton("Trotzdem Mikrofon", { askPhoneMusic = null; go(secs, micAnyway = true) }, kind = BtnKind.Ghost) },
        )
    }
    if (askSystem) SystemNotice(
        onOk = { App.repo.updateSettings { it.copy(systemAck = true) }; askSystem = false; go() },
        onCancel = { askSystem = false },
    )

    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Row(Modifier.fillMaxWidth().padding(top = 14.dp), verticalAlignment = Alignment.CenterVertically) {
            Image(painterResource(R.drawable.logo), null, Modifier.size(26.dp))
            Spacer(Modifier.width(10.dp))
            Text("SH-Tunebridge", style = TbType.heading, color = Tb.text, modifier = Modifier.weight(1f))
            PcBadge(settings.pcs, openPc)
        }
        Spacer(Modifier.height(36.dp))

        val (mode, progress, bands) = when (val s = state) {
            is Listener.State.Recording -> Triple(OrbMode.Live, s.progress, s.bands)
            is Listener.State.Analysing -> Triple(OrbMode.Thinking, 1f, FloatArray(0))
            else -> Triple(OrbMode.Idle, 0f, FloatArray(0))
        }
        Box(Modifier.fillMaxWidth().padding(bottom = 22.dp)) {
            Segmented(listOf(false, true), settings.system, { if (it) "Handy-Ton" else "Mikrofon" }) { v ->
                if (!listener.busy) App.repo.updateSettings { it.copy(system = v) }
            }
        }
        Orb(mode, progress, bands, onClick = { go() })
        Spacer(Modifier.height(22.dp))
        StatusText(state, settings.system, soundCloud != null)
        if (settings.system && projection != null && !listener.busy) {
            Spacer(Modifier.height(8.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(7.dp).clip(CircleShape).background(Tb.accent))
                Spacer(Modifier.width(7.dp))
                Text("Handy-Ton freigegeben", style = TbType.small, color = Tb.text3)
                Spacer(Modifier.width(10.dp))
                TbButton("Beenden", { CaptureService.stop(ctx) }, kind = BtnKind.Ghost, small = true)
            }
        }
        Spacer(Modifier.height(14.dp))
        Actions(state, onRetry = { go() }, onLonger = { go(20) }, openSong = openSong, openSoundCloud = soundCloud?.let { { runCatching { ctx.startActivity(it) } } }, onMic = {
            App.repo.updateSettings { it.copy(system = false) }
            go(micAnyway = true)
        })

        AutoCard(settings.system, projection != null, onNeedSetup = { go() })

        val pending by App.repo.pending.collectAsState()
        if (pending.isNotEmpty()) {
            Spacer(Modifier.height(14.dp))
            Notice("${if (pending.size == 1) "1 Song wartet" else "${pending.size} Songs warten"} auf Internet – nur der Fingerabdruck ist " +
                "gemerkt, kein Ton. Die App fragt von selbst nach, sobald Netz da ist.") {
                Row(Modifier.padding(top = 10.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    TbButton("Jetzt nachfragen", { App.listener.retryPending(manual = true) }, kind = BtnKind.Primary, icon = Ico.Sync, small = true)
                    TbButton("Verwerfen", { App.repo.clearPending() }, kind = BtnKind.Ghost, small = true)
                }
            }
        }

        val recent = history.take(5).filter { (state as? Listener.State.Found)?.rec?.uid != it.uid }
        if (recent.isNotEmpty()) {
            SectionLabel("Zuletzt erkannt", Modifier.padding(top = 12.dp))
            TbCard(Modifier.fillMaxWidth(), padding = 4.dp) {
                recent.forEach { SongRow(it, onClick = { openSong(it.uid) }) }
            }
        }
        Spacer(Modifier.height(24.dp))
    }
}

@Composable
private fun StatusText(state: Listener.State, system: Boolean, soundCloud: Boolean) {
    val (title, sub) = when (state) {
        Listener.State.Idle -> "Zum Erkennen tippen" to
            if (system) "Erkennt, was gerade auf dem Handy spielt – Kopfhörer egal" else "Handy Richtung Musik halten – 10 Sekunden reichen"
        is Listener.State.Recording -> "Höre zu …" to "Tippen bricht ab"
        Listener.State.Analysing -> "Erkenne …" to "Fingerabdruck geht an Shazam – kein Ton"
        is Listener.State.Found -> (if (state.unsure) "Erkannt – aber unsicher" else "Erkannt") to Fmt.ago(state.rec.ts)
        is Listener.State.NotFound -> "Nichts erkannt" to "Ton kam an (${state.levelDb.toInt()} dB) – an einer anderen Stelle nochmal probieren. " +
            "Songs von SoundCloud kennt Shazam oft nicht: Teile sie dort mit SH-Tunebridge."
        is Listener.State.Silent -> if (App.listener.lastSystem) noPhoneSound(state, soundCloud)
            else "Kein Ton angekommen" to "Pegel ${state.levelDb.toInt()} dB – näher an die Musik oder lauter machen"
        is Listener.State.Limited -> "Shazam macht eine Pause" to state.message
        is Listener.State.Failed -> "Hat nicht geklappt" to state.message
        is Listener.State.Queued -> "Kein Internet – gemerkt" to
            "Nur der Fingerabdruck (kein Ton) wartet auf dem Handy. Sobald Netz da ist, fragt die App bei Shazam nach."
    }
    AnimatedContent(title to sub, transitionSpec = { fadeIn() togetherWith fadeOut() }, label = "status") { (t, s) ->
        Column(Modifier.fillMaxWidth().heightIn(min = 44.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Text(t, style = TbType.heading, color = Tb.text, textAlign = TextAlign.Center)
            Spacer(Modifier.height(3.dp))
            Text(s, style = TbType.small, color = Tb.text3, textAlign = TextAlign.Center)
        }
    }
}

/** Warum beim Handy-Ton nichts ankam und was dann hilft. [soundCloud] = Die SoundCloud-App ist installiert. */
internal fun noPhoneSound(s: Listener.State.Silent, soundCloud: Boolean): Pair<String, String> {
    val share = if (s.locked && soundCloud) " SoundCloud macht das bei jedem Song: Tippe dort auf „Teilen“, dann ganz rechts auf „Mehr“ und auf " +
        "SH-Tunebridge – schon steht er im Verlauf." else ""
    return when {
        s.bitPerfect -> "Kein Ton angekommen" to "Deine Musik-App gibt den Ton „bit-perfect“ direkt an die USB-Soundkarte – daran kommt Android nicht heran. " +
            "In der Musik-App Bit-perfect/USB-exklusiv ausschalten oder das Mikrofon nehmen."
        s.usbOut && share.isEmpty() -> "Kein Ton angekommen" to "Mit USB-Soundkarte geht der Ton oft direkt (Hi-Res) an die Karte, am Handy vorbei. In der Musik-App " +
            "Hi-Res/USB-exklusiv/Bit-perfect ausschalten – oder das Mikrofon nehmen, wenn die Boxen im Raum laufen."
        s.usbOut -> "Kein Ton angekommen" to "Entweder geht der Ton direkt (Hi-Res) an die USB-Soundkarte, dann hilft das Mikrofon – oder die Musik-App sperrt das Mithören.$share"
        s.locked -> "Die Musik-App sperrt den Ton" to "Es läuft Musik, aber die App gibt sie nicht zum Mithören frei." + share.ifEmpty { " Nimm dann das Mikrofon." }
        s.playing -> "Kein Ton angekommen" to "Die Musik war gerade fast still. Tippe an einer lauteren Stelle nochmal."
        else -> "Kein Ton angekommen" to "Auf dem Handy spielt gerade nichts. Starte die Musik und tippe dann nochmal."
    }
}

@Composable
private fun Actions(state: Listener.State, onRetry: () -> Unit, onLonger: () -> Unit, openSong: (String) -> Unit,
                    openSoundCloud: (() -> Unit)?, onMic: () -> Unit) {
    AnimatedContent(state::class, transitionSpec = { (fadeIn() + slideInVertically { it / 6 }) togetherWith fadeOut() }, label = "aktionen") { _ ->
        when (state) {
            is Listener.State.Found -> FoundCard(state.rec, state.unsure, openSong)
            is Listener.State.NotFound -> Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                TbButton("Nochmal", onRetry, icon = Ico.Repeat)
                TbButton("Länger zuhören (20 s)", onLonger, kind = BtnKind.Ghost)
            }
            is Listener.State.Limited -> Countdown(state.waitSeconds)
            is Listener.State.Silent -> if (state.locked) FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally),
                verticalArrangement = Arrangement.spacedBy(8.dp)) {
                openSoundCloud?.takeIf { !state.bitPerfect }?.let { TbButton("SoundCloud öffnen", it, kind = BtnKind.Primary) }
                TbButton("Mikrofon nehmen", onMic, icon = Ico.Mic)
            } else TbButton("Nochmal versuchen", onRetry, icon = Ico.Repeat)
            is Listener.State.Failed, is Listener.State.Queued -> TbButton("Nochmal versuchen", onRetry, icon = Ico.Repeat)
            else -> Spacer(Modifier.height(1.dp))
        }
    }
}

@Composable
private fun Countdown(seconds: Int) {
    var left by remember(seconds) { mutableIntStateOf(seconds) }
    LaunchedEffect(seconds) { while (left > 0) { delay(1000); left-- }; App.listener.reset() }
    Text(if (left > 0) "wieder frei in $left s" else "wieder frei", style = TbType.small, color = Tb.warn)
}

@Composable
private fun FoundCard(rec: Recognition, unsure: Boolean, openSong: (String) -> Unit) {
    Column(Modifier.fillMaxWidth()) {
        if (unsure) {
            Notice("Nur mit Tempo-Abweichung gefunden – das passiert bei Slowed-/Sped-up-Versionen oder ähnlichen Songs. Stimmt der Treffer?") {
                Row(Modifier.padding(top = 10.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    TbButton("Stimmt", {
                        App.repo.updateExtra(rec.uid, kotlinx.serialization.json.JsonObject(rec.extra - "unsure" + ("confirmed" to kotlinx.serialization.json.JsonPrimitive(true))))
                        App.listener.reset()
                    }, kind = BtnKind.Primary, icon = Ico.Check, small = true)
                    TbButton("Falsch", { deleteWithUndo(rec.uid); App.listener.reset() }, kind = BtnKind.Ghost, small = true)
                }
            }
            Spacer(Modifier.height(10.dp))
        }
        TbCard(Modifier.fillMaxWidth(), padding = 12.dp, onClick = { openSong(rec.uid) }) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Cover(rec.track.cover, 64.dp)
                Spacer(Modifier.width(14.dp))
                Column(Modifier.weight(1f)) {
                    TrackLine(rec.track.title, rec.track.artist)
                    Spacer(Modifier.height(8.dp))
                    GenreChip(rec.shownGenre)
                }
                TbIcon(Ico.Chevron, Tb.text3, 18.dp)
            }
        }
    }
}

@Composable
@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
fun SongRow(rec: Recognition, onClick: () -> Unit, showDay: Boolean = false, showSource: Boolean = false,
            onLongClick: (() -> Unit)? = null, selected: Boolean? = null) {
    val genre = rec.shownGenre
    val fromPc = showSource && !rec.host.startsWith("Handy")
    val shape = androidx.compose.foundation.shape.RoundedCornerShape(Tb.radiusSm)
    Row(
        Modifier.fillMaxWidth().clip(shape).background(if (selected == true) Tb.accent.copy(alpha = 0.12f) else androidx.compose.ui.graphics.Color.Transparent)
            .combinedClickable(onClick = onClick, onLongClick = onLongClick, onLongClickLabel = if (onLongClick != null) "Auswählen" else null)
            .padding(horizontal = 10.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (selected != null) {
            Box(Modifier.size(22.dp).clip(CircleShape).background(if (selected) Tb.accent else Tb.bg3), contentAlignment = Alignment.Center) {
                if (selected) TbIcon(Ico.Check, Tb.accentInk, 14.dp)
            }
            Spacer(Modifier.width(12.dp))
        }
        Cover(rec.track.cover, 48.dp)
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.weight(1f, fill = false)) { TrackLine(rec.track.title, rec.track.artist) }
                if (rec.favorite) { Spacer(Modifier.width(6.dp)); TbIcon(Ico.HeartFill, Tb.danger, 12.dp, Modifier.align(Alignment.Top).padding(top = 4.dp)) }
            }
            if (genre != null || fromPc) Row(Modifier.padding(top = 3.dp), verticalAlignment = Alignment.CenterVertically) {
                if (genre != null) {
                    Box(Modifier.size(6.dp).clip(CircleShape).background(de.bs002.tunebridge.ui.theme.GenreColors.of(genre)))
                    Spacer(Modifier.width(6.dp))
                    Text(genre, style = TbType.small, color = Tb.text3, maxLines = 1,
                        overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
                }
                if (fromPc) {
                    if (genre != null) Text("  ·  ", style = TbType.small, color = Tb.text3)
                    TbIcon(Ico.Monitor, Tb.text3, 12.dp)
                    Spacer(Modifier.width(4.dp))
                    Text("PC", style = TbType.small, color = Tb.text3)
                }
            }
        }
        Spacer(Modifier.width(10.dp))
        Text(if (showDay) Fmt.ago(rec.ts) else Fmt.clock(rec.ts), style = TbType.small, color = Tb.text3,
            modifier = Modifier.align(Alignment.Top).padding(top = 3.dp))
    }
}

@Composable
private fun PcBadge(pcs: List<de.bs002.tunebridge.data.Repository.PcLink>, onClick: () -> Unit) {
    val near = pcs.filter { App.sync.reachable(it).isNotEmpty() }
    val last = pcs.maxOfOrNull { it.lastSync } ?: 0.0
    val err = near.isNotEmpty() && near.all { it.lastSyncError != null }
    val relay = near.isEmpty() && pcs.any { it.relay }
    val color = when { pcs.isEmpty() -> Tb.text3; relay -> Tb.accent.copy(alpha = 0.6f); near.isEmpty() -> Tb.text3; err -> Tb.warn; else -> Tb.accent }
    Row(
        Modifier.clip(CircleShape).background(Tb.bg2).clickable(onClick = onClick).padding(horizontal = 11.dp, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.size(7.dp).clip(CircleShape).background(color))
        Spacer(Modifier.width(7.dp))
        Text(
            when {
                pcs.isEmpty() -> "PC koppeln"
                relay -> "Unterwegs${if (last > 0) " · ${Fmt.ago(last)}" else ""}"
                !de.bs002.tunebridge.sync.Nets.allowed() -> "Abgleich aus"
                near.isEmpty() -> if (pcs.size == 1) "${pcs[0].pcName} · nicht im Netz" else "${pcs.size} PCs · nicht im Netz"
                err -> "PC offline"
                pcs.size == 1 && last > 0 -> "PC · ${Fmt.ago(last)}"
                pcs.size > 1 -> "${near.size}/${pcs.size} PCs${if (last > 0) " · ${Fmt.ago(last)}" else ""}"
                else -> "PC"
            },
            style = TbType.small, color = Tb.text2, maxLines = 1,
        )
    }
}

@Composable
private fun SystemNotice(onOk: () -> Unit, onCancel: () -> Unit) {
    AlertDialog(
        onDismissRequest = onCancel,
        containerColor = Tb.bg2,
        icon = { TbIcon(Ico.Wave, Tb.accent, 26.dp) },
        title = { Text("Handy-Ton erkennen", style = TbType.title, color = Tb.text) },
        text = {
            Column(Modifier.heightIn(max = 480.dp).verticalScroll(rememberScrollState())) {
                Text("SH-Tunebridge hört dann direkt, was auf dem Handy abgespielt wird (z. B. Videos, Streams, Musik-Apps) – " +
                    "ohne Mikrofon, auch mit Kopfhörern.", style = TbType.body, color = Tb.text2)
                Spacer(Modifier.height(10.dp))
                Text("Android fragt dafür im System-Dialog, ob du den Bildschirm teilen willst. Genutzt wird nur der Ton, kein Bild – und zwar von allem, " +
                    "was das Handy gerade an Musik, Videos und Spielen abspielt. Solange die Freigabe besteht, siehst du eine Benachrichtigung; „Beenden“ dort oder hier nimmt sie zurück, " +
                    "nach 15 Minuten ohne Erkennen endet sie von selbst.", style = TbType.body, color = Tb.text2)
                Spacer(Modifier.height(10.dp))
                Text("Gehört wird nur nach dem Tippen (standardmäßig 10 Sekunden), nur im Arbeitsspeicher, nie gespeichert. " +
                    "An Shazam geht wie immer nur ein Fingerabdruck – kein Ton.", style = TbType.body, color = Tb.text2)
                Spacer(Modifier.height(10.dp))
                Text("Telefonate und Sprachanrufe gibt Android nie heraus. Apps können das Mithören sperren, SoundCloud macht das immer. " +
                    "Das wird nicht umgangen: Songs aus SoundCloud teilst du von dort mit SH-Tunebridge, sonst nimm das Mikrofon.", style = TbType.body, color = Tb.text2)
                Spacer(Modifier.height(10.dp))
                Text("Bitte nur zum Erkennen von Musik nutzen und keine Gespräche anderer mithören (§ 201 StGB).",
                    style = TbType.body, color = Tb.danger)
            }
        },
        confirmButton = { TbButton("Verstanden", onOk, kind = BtnKind.Primary) },
        dismissButton = { TbButton("Abbrechen", onCancel, kind = BtnKind.Ghost) },
    )
}

@Composable
private fun MicNotice(onOk: () -> Unit, onCancel: () -> Unit) {
    AlertDialog(
        onDismissRequest = onCancel,
        containerColor = Tb.bg2,
        icon = { TbIcon(Ico.Mic, Tb.accent, 26.dp) },
        title = { Text("Bevor das Mikrofon an geht", style = TbType.title, color = Tb.text) },
        text = {
            Column {
                Text("SH-Tunebridge hört nur, solange du auf den Kreis getippt hast – standardmäßig 10 Sekunden. " +
                    "Die Aufnahme bleibt im Arbeitsspeicher und wird sofort verworfen; an Shazam geht nur ein Fingerabdruck, aus dem sich kein Ton zurückgewinnen lässt.",
                    style = TbType.body, color = Tb.text2)
                Spacer(Modifier.height(12.dp))
                Text("Bitte nimm keine Gespräche anderer auf: Das nicht öffentlich gesprochene Wort ist gesetzlich geschützt (§ 201 StGB).",
                    style = TbType.body, color = Tb.text2)
            }
        },
        confirmButton = { TbButton("Verstanden", onOk, kind = BtnKind.Primary) },
        dismissButton = { TbButton("Abbrechen", onCancel, kind = BtnKind.Ghost) },
    )
}

/** Dauer-Erkennen: starten (mit Hinweis) bzw. laufenden Durchgang anzeigen. */
@Composable
private fun AutoCard(system: Boolean, projectionReady: Boolean, onNeedSetup: () -> Unit) {
    val ctx = LocalContext.current
    val run by de.bs002.tunebridge.audio.AutoService.run.collectAsState()
    var ask by remember { mutableStateOf(false) }
    var pending by remember { mutableStateOf<Triple<Boolean, Int, Int>?>(null) }
    var blocked by remember { mutableStateOf(false) }
    val notify = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { ok ->
        val p = pending; pending = null
        if (p != null && (ok || notesOn(ctx))) de.bs002.tunebridge.audio.AutoService.start(ctx, p.first, p.second, p.third)
        else if (p != null) blocked = true
    }
    Spacer(Modifier.height(14.dp))
    if (blocked) {
        AlertDialog(
            onDismissRequest = { blocked = false }, containerColor = Tb.bg2,
            title = { Text("Benachrichtigungen nötig", style = TbType.title, color = Tb.text) },
            text = { Text("Dauer-Erkennen hört im Hintergrund zu – das geht nur mit sichtbarer Benachrichtigung, damit du jederzeit " +
                "siehst, dass die App zuhört, und sie beenden kannst. Bitte Benachrichtigungen für SH-Tunebridge erlauben.",
                style = TbType.body, color = Tb.text2) },
            confirmButton = { TbButton("Einstellungen öffnen", {
                blocked = false
                ctx.startActivity(android.content.Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                    .putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, ctx.packageName))
            }, kind = BtnKind.Primary) },
            dismissButton = { TbButton("Abbrechen", { blocked = false }, kind = BtnKind.Ghost) },
        )
    }
    if (run.active) {
        val end = java.text.SimpleDateFormat("HH:mm", java.util.Locale.GERMANY).format(java.util.Date(run.until))
        Notice("Dauer-Erkennen läuft · ${if (run.found == 1) "1 Song" else "${run.found} Songs"} gesammelt\n" +
            "${if (run.system) "Handy-Ton" else "Mikrofon"}, alle ${run.intervalS / 60} min, bis $end\nZuletzt: ${run.status}", icon = Ico.Wave, color = Tb.accent) {
            Row(Modifier.padding(top = 10.dp)) {
                TbButton("Beenden", { de.bs002.tunebridge.audio.AutoService.stop(ctx) }, kind = BtnKind.Ghost, icon = Ico.X, small = true)
            }
        }
        return
    }
    TbButton("Dauer-Erkennen …", { ask = true }, kind = BtnKind.Ghost, icon = Ico.Repeat)
    if (!ask) return
    var interval by remember { mutableStateOf(120) }
    var minutes by remember { mutableStateOf(60) }
    AlertDialog(
        onDismissRequest = { ask = false }, containerColor = Tb.bg2,
        title = { Text("Dauer-Erkennen", style = TbType.title, color = Tb.text) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("Die App hört in Abständen kurz zu (${App.repo.settings.value.seconds} s, ${if (system) "Handy-Ton" else "Mikrofon"}) " +
                    "und sammelt die Songs – derselbe Song kommt nur einmal in den Verlauf. Eine Benachrichtigung zeigt, dass sie läuft; " +
                    "„Beenden“ stoppt sofort, sonst endet sie von selbst.", style = TbType.body, color = Tb.text2)
                if (!system) Text("Nur dort nutzen, wo du Musik hörst – keine Gespräche anderer aufnehmen (§ 201 StGB). " +
                    "Der Ton wird nie gespeichert.", style = TbType.small, color = Tb.warn)
                Text("Alle", style = TbType.label, color = Tb.text3)
                Segmented(listOf(60, 120, 300), interval, { "${it / 60} min" }) { interval = it }
                Text("Wie lange", style = TbType.label, color = Tb.text3)
                Segmented(listOf(30, 60, 120, 240), minutes, { if (it < 60) "$it min" else "${it / 60} h" }) { minutes = it }
                Text("Braucht etwas mehr Akku; jeder Durchgang ist eine Shazam-Anfrage.", style = TbType.small, color = Tb.text3)
            }
        },
        confirmButton = {
            TbButton("Starten", {
                ask = false
                val s = App.repo.settings.value
                val mic = ContextCompat.checkSelfPermission(ctx, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
                // Erst einmal normal erkennen, damit Hinweis, Berechtigung bzw. Handy-Ton-Freigabe da sind
                if (!mic || (!system && !s.micAck) || (system && (!s.systemAck || !projectionReady))) { onNeedSetup(); return@TbButton }
                // Ohne sichtbare Benachrichtigung kein Zuhören im Hintergrund
                if (!notesOn(ctx)) { pending = Triple(system, interval, minutes); notify.launch(Manifest.permission.POST_NOTIFICATIONS); return@TbButton }
                de.bs002.tunebridge.audio.AutoService.start(ctx, system, interval, minutes)
            }, kind = BtnKind.Primary, icon = Ico.Play)
        },
        dismissButton = { TbButton("Abbrechen", { ask = false }, kind = BtnKind.Ghost) },
    )
}

private fun notesOn(ctx: android.content.Context): Boolean {
    val nm = ctx.getSystemService(android.app.NotificationManager::class.java)
    if (nm?.areNotificationsEnabled() != true) return false
    return nm.getNotificationChannel("auto")?.importance != android.app.NotificationManager.IMPORTANCE_NONE
}
