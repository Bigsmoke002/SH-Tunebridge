package de.bs002.tunebridge

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.os.Bundle

/**
 * Eingang für Aufträge von außen: reicht den Auftrag weiter, öffnet die App und verschwindet sofort (kein eigenes Fenster).
 *
 * Android merkt sich, womit ein Fenster gestartet wurde. Hat es die App im Hintergrund beendet oder kam ein Update, bekommt
 * das Fenster beim nächsten Öffnen denselben Auftrag noch einmal. Hinge er am Hauptfenster, ginge das Mikrofon an, ohne dass
 * jemand getippt hat, und ein geteilter Song käme doppelt in den Verlauf.
 */
sealed class Entry : Activity() {
    protected abstract fun take(intent: Intent)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Von Android wiederhergestellt oder aus „Zuletzt benutzt“ geöffnet: Den Auftrag gab es schon
        if (savedInstanceState == null && intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY == 0) take(intent)
        startActivity(MainActivity.open(this))
        finish()
    }
}

/** „Teilen“ aus Shazam, SoundCloud oder einem Browser: Song in den Verlauf (siehe [takeShared]). */
class ShareActivity : Entry() {
    override fun take(intent: Intent) {
        if (intent.action == Intent.ACTION_SEND) App.shareRequest.value = intent.getStringExtra(Intent.EXTRA_TEXT).orEmpty()
    }
}

/** Schnellkachel, Widget und Kurzbefehle: gleich erkennen (Hinweise und Berechtigungen wie beim Tippen). Andere Apps kommen hier nicht rein. */
class ListenActivity : Entry() {
    override fun take(intent: Intent) { App.listenRequest.value = intent.getBooleanExtra(EXTRA_SYSTEM, false) }

    companion object {
        private const val EXTRA_SYSTEM = "system"

        /** [system]: false = Mikrofon, true = Handy-Ton. */
        fun intent(ctx: Context, system: Boolean): Intent =
            Intent(ctx, ListenActivity::class.java).setAction("de.bs002.tunebridge.LISTEN").putExtra(EXTRA_SYSTEM, system)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    }
}
