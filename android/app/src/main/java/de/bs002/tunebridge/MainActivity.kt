package de.bs002.tunebridge

import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import de.bs002.tunebridge.net.NoSong
import de.bs002.tunebridge.ui.AppRoot
import de.bs002.tunebridge.ui.theme.TbTheme
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    private val messages = Channel<String>(Channel.BUFFERED)

    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        enableEdgeToEdge(SystemBarStyle.dark(Color.TRANSPARENT), SystemBarStyle.dark(Color.TRANSPARENT))
        super.onCreate(savedInstanceState)
        setContent { TbTheme { AppRoot(kotlinx.coroutines.flow.merge(messages.receiveAsFlow(), App.listener.notices)) } }
        // Solange die App offen ist: Gemerktes jede Minute erneut versuchen (nur wenn etwas wartet)
        lifecycleScope.launch {
            repeatOnLifecycle(androidx.lifecycle.Lifecycle.State.STARTED) {
                while (true) { kotlinx.coroutines.delay(60_000); App.listener.retryPending() }
            }
        }
        handle(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handle(intent)
    }

    override fun onStart() {
        super.onStart()
        App.listener.autoSync()   // beim Öffnen still abgleichen, falls der PC erreichbar ist
        App.listener.retryPending()   // offline Gemerktes nachfragen, falls jetzt Netz da ist
        de.bs002.tunebridge.update.Updater.cleanup(this)                         // installierte Update-Datei wegräumen
        lifecycleScope.launch { de.bs002.tunebridge.update.Updater.checkDaily() }   // nur wenn eingeschaltet, 1× am Tag
    }

    /** „Teilen“ aus Shazam, SoundCloud oder einem Browser -> Song in den Verlauf (siehe [takeShared]).
     *  Schnellkachel / Widget / Kurzbefehl -> gleich erkennen (Hinweise und Berechtigungen wie beim Tippen). */
    private fun handle(intent: Intent?) {
        if (intent?.action == ACTION_LISTEN) {
            App.listenRequest.value = intent.getBooleanExtra(EXTRA_SYSTEM, false)
            intent.action = null                       // nicht nochmal beim Drehen o. Ä.
            return
        }
        if (intent?.action != Intent.ACTION_SEND) return
        val text = intent.getStringExtra(Intent.EXTRA_TEXT).orEmpty()
        intent.action = null
        lifecycleScope.launch {
            runCatching { takeShared(text, App.repo) }
                .onSuccess {
                    // „Kein Ton“ oder „Nichts erkannt“ davor ist damit erledigt
                    val before = App.listener.state.value
                    if (before is Listener.State.Silent || before is Listener.State.NotFound) App.listener.reset()
                    messages.send("„${it.track.title}“ ${if (it.engine == "shazam") "aus Shazam" else "von SoundCloud"} übernommen")
                    App.listener.autoSync()
                }
                .onFailure { messages.send((it as? NoSong)?.message ?: "Konnte den Song nicht laden – Internet prüfen") }
        }
    }

    companion object {
        const val ACTION_LISTEN = "de.bs002.tunebridge.LISTEN"
        const val EXTRA_SYSTEM = "system"

        fun listenIntent(ctx: android.content.Context, system: Boolean): Intent =
            Intent(ctx, MainActivity::class.java).setAction(ACTION_LISTEN).putExtra(EXTRA_SYSTEM, system)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    }
}
