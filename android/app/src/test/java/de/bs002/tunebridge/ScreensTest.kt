package de.bs002.tunebridge

import android.appwidget.AppWidgetManager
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
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf

/** Widget und Navigation mit der echten App (Robolectric). */
@RunWith(RobolectricTestRunner::class)
class ScreensTest {
    private val app = RuntimeEnvironment.getApplication() as App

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
