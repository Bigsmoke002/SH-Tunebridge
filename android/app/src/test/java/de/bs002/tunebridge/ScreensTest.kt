package de.bs002.tunebridge

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.pm.PackageManager
import android.net.Uri
import android.widget.TextView
import androidx.navigation.NavHostController
import androidx.navigation.compose.ComposeNavigator
import androidx.navigation.compose.composable
import androidx.navigation.createGraph
import de.bs002.tunebridge.data.Recognition
import de.bs002.tunebridge.data.Repository
import de.bs002.tunebridge.data.Track
import de.bs002.tunebridge.quick.ListenWidget
import de.bs002.tunebridge.ui.arg
import de.bs002.tunebridge.ui.screens.deleteWithUndo
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.JsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf

/** Start, Widget und Navigation mit der echten App (Robolectric). */
@RunWith(RobolectricTestRunner::class)
class ScreensTest {
    private val app = RuntimeEnvironment.getApplication() as App

    /** Eine Bibliothek lädt sonst schon beim ersten Start, also vor der Zustimmung, die Emoji-Schrift von Google. */
    @Test
    fun noLibraryLoadsTheEmojiFontFromGoogle() {
        val startup = app.packageManager.getProviderInfo(ComponentName(app, "androidx.startup.InitializationProvider"), PackageManager.GET_META_DATA)
        val started = startup.metaData.keySet().toList()
        assertTrue("$started", started.any { "ProcessLifecycle" in it } && started.none { "emoji" in it.lowercase() })
    }

    @Test
    fun widgetKnowsTheLastSongRightAfterARestart() {
        val mgr = shadowOf(AppWidgetManager.getInstance(app))
        fun text(id: Int) = mgr.getViewFor(id).findViewById<TextView>(R.id.w_last).text.toString()
        assertEquals("Noch nichts erkannt", text(mgr.createWidget(ListenWidget::class.java, R.layout.widget_listen)))
        App.repo.restoreBackup(Repository.Backup(recognitions = List(3000) {
            Recognition(uid = "android-$it", ts = 1000.0 + it, host = "Handy", source = "test", engine = "shazam", track = Track("Song $it", listOf("Wer")))
        }))
        app.onCreate()                           // Handy neu gestartet: Der Verlauf wird erst noch geladen
        assertTrue("Verlauf schon geladen – so prüft der Test nichts", App.repo.history.value.isEmpty())
        assertEquals("Song 2999 · Wer", text(mgr.createWidget(ListenWidget::class.java, R.layout.widget_listen)))
    }

    /** Aus dem Verlauf gelöscht heißt auch: sofort weg vom Startbildschirm. „Rückgängig“ holt den Song dort zurück. */
    @Test
    fun widgetForgetsADeletedSongAtOnce() = runBlocking {
        val mgr = shadowOf(AppWidgetManager.getInstance(app))
        val widget = mgr.createWidget(ListenWidget::class.java, R.layout.widget_listen)
        fun text() = mgr.getViewFor(widget).findViewById<TextView>(R.id.w_last).text.toString()
        for (paired in listOf(false, true)) {        // mit PC bleibt der Eintrag bis zum Abgleich als gelöscht markiert in der Datenbank
            if (paired) App.repo.addPc(Repository.PcLink("pc", "PC", listOf("10.0.0.1:8766"), "handy", "AAAA"))
            val (old, new) = listOf("Alt", "Peinlich").mapIndexed { i, t ->
                App.repo.add(Track(t, listOf("Wer")), "test", JsonObject(emptyMap()), ts = 1000.0 + i)
            }
            ListenWidget.refresh(app)                // wie nach einer Erkennung
            assertEquals("Peinlich · Wer", text())
            val snack = async(start = CoroutineStart.UNDISPATCHED) { App.snacks.first() }
            deleteWithUndo(new.uid)
            assertEquals("mit PC: $paired", "Alt · Wer", text())
            snack.await().run!!()                    // „Rückgängig“
            assertEquals("Peinlich · Wer", text())
            deleteWithUndo(new.uid, old.uid)
            assertEquals("Noch nichts erkannt", text())
        }
    }

    @Test
    fun namesSurviveTheWayToTheNextScreen() {
        val nav = NavHostController(app)
        nav.navigatorProvider.addNavigator(ComposeNavigator())
        nav.graph = nav.createGraph("start") { composable("start") {}; composable("playlist/{pc}/{name}") {} }
        for (name in listOf("100% Party", "50 %", "50%25", "%", "Rock & Pop", "AC/DC + Freunde", "Was? #1", "Größe „XL“ 🔥")) {
            nav.navigate("playlist/${Uri.encode("handy")}/${Uri.encode(name)}")
            assertEquals(name, nav.currentBackStackEntry!!.arg("name"))
            assertEquals("handy", nav.currentBackStackEntry!!.arg("pc"))
        }
    }
}
