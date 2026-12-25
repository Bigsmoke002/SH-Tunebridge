package de.bs002.tunebridge

import android.app.Activity
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Intent
import android.content.pm.ShortcutManager
import android.os.Bundle
import android.os.Looper
import android.view.View
import de.bs002.tunebridge.quick.ListenWidget
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric.buildActivity
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.android.controller.ActivityController

/** Aufträge von außen: Schnellkachel, Widget, Kurzbefehle und „Teilen“ (Robolectric). */
@RunWith(RobolectricTestRunner::class)
class EntryTest {
    private val app = RuntimeEnvironment.getApplication() as App
    private val main = ComponentName(app, MainActivity::class.java)
    private val listen = ComponentName(app, ListenActivity::class.java)
    private val link = "Hör dir das an: https://on.soundcloud.com/U53I"
    private val share = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, link)

    private val windows = mutableListOf<ActivityController<MainActivity>>()

    @After
    fun end() {
        windows.forEach { it.destroy() }             // sonst nimmt es im nächsten Test den geteilten Link an
        App.listenRequest.value = null
        App.shareRequest.value = null
    }

    private fun window(intent: Intent? = null, saved: Bundle? = null) {
        windows += buildActivity(MainActivity::class.java, intent).create(saved)
        shadowOf(Looper.getMainLooper()).idle()
    }

    /** Eingang öffnen: Er muss sofort wieder weg sein und die App wie über ihr Symbol öffnen, ohne den Auftrag. */
    private fun <A : Activity> open(entry: Class<A>, intent: Intent, saved: Bundle? = null) {
        val a = buildActivity(entry, intent).create(saved).get()
        assertTrue(a.isFinishing)
        val next = shadowOf(a).nextStartedActivity
        assertEquals(main, next.component)
        assertEquals(Intent.ACTION_MAIN, next.action)
        assertNull(next.extras)
    }

    /** Android startet das Fenster nach einem Update oder bei wenig Speicher mit demselben Auftrag neu. Das Mikrofon muss dabei aus bleiben. */
    @Test
    fun theWindowNeverListensByItself() {
        val old = Intent(app, MainActivity::class.java).setAction("de.bs002.tunebridge.LISTEN").putExtra("system", false)
        for (saved in listOf(null, Bundle())) {
            window(Intent(old), saved)
            assertNull("wiederhergestellt: ${saved != null}", App.listenRequest.value)
        }
    }

    @Test
    fun widgetAndShortcutsListenOnTap() {
        val started = app.getSystemService(ShortcutManager::class.java).dynamicShortcuts.sortedBy { it.id }.map { it.intent!! }.toMutableList()
        val mgr = shadowOf(AppWidgetManager.getInstance(app))
        val widget = mgr.getViewFor(mgr.createWidget(ListenWidget::class.java, R.layout.widget_listen))
        for (button in listOf(R.id.w_mic, R.id.w_sys)) {
            widget.findViewById<View>(button).performClick()
            started += shadowOf(app).nextStartedActivity
        }
        assertEquals(List(4) { listen }, started.map { it.component })
        assertEquals(listOf(false, true, false, true), started.map { open(ListenActivity::class.java, it); App.listenRequest.value })
    }

    @Test
    fun sharedLinkArrivesOnce() {
        assertEquals(listOf(ShareActivity::class.java.name), app.packageManager.queryIntentActivities(Intent(share), 0).map { it.activityInfo.name })
        open(ShareActivity::class.java, share)
        assertEquals(link, App.shareRequest.value)
        window()
        assertNull(App.shareRequest.value)           // das Fenster hat ihn übernommen, das nächste bekommt ihn nicht mehr
    }

    @Test
    fun anOldRequestIsNotRepeated() {
        for ((flags, saved) in listOf(0 to Bundle(), Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY to null)) {
            open(ListenActivity::class.java, ListenActivity.intent(app, false).addFlags(flags), saved)
            open(ShareActivity::class.java, Intent(share).addFlags(flags), saved)
            assertNull(App.listenRequest.value)
            assertNull(App.shareRequest.value)
        }
    }

    /** Andere Apps dürfen Songs teilen, aber nicht das Mikrofon starten. */
    @Test
    fun otherAppsCannotStartTheMicrophone() {
        assertFalse(app.packageManager.getActivityInfo(listen, 0).exported)
        open(ShareActivity::class.java, ListenActivity.intent(app, false).setClass(app, ShareActivity::class.java))
        assertNull(App.listenRequest.value)
    }
}
