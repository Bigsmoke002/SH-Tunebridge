package de.bs002.tunebridge

import android.media.AudioManager
import android.media.projection.MediaProjection
import android.os.Looper
import de.bs002.tunebridge.audio.CaptureService
import de.bs002.tunebridge.ui.screens.noPhoneSound
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.shadow.api.Shadow
import org.robolectric.shadows.ShadowAudioRecord
import org.robolectric.util.ReflectionHelpers
import java.lang.reflect.Proxy

/** Handy-Ton, bei dem nichts ankommt: von der Aufnahme bis zum Hinweis auf dem Bildschirm (Robolectric). */
@RunWith(RobolectricTestRunner::class)
class PhoneSoundTest {
    private val app = RuntimeEnvironment.getApplication() as App

    private val projection = ReflectionHelpers.getStaticField<MutableStateFlow<MediaProjection?>>(CaptureService::class.java, "_projection")

    /** Ein Android-Dienst, der alles erlaubt. */
    private fun yes(type: String): Any = Class.forName(type).let { c ->
        Proxy.newProxyInstance(c.classLoader, arrayOf(c)) { _, m, _ ->
            when (m.returnType) { Boolean::class.javaPrimitiveType -> true; Int::class.javaPrimitiveType -> 0; String::class.java -> "1"; else -> null }
        }
    }

    private val service: Any? = ReflectionHelpers.getStaticField(AudioManager::class.java, "sService")

    @After
    fun end() {
        projection.value = null
        ReflectionHelpers.setStaticField(AudioManager::class.java, "sService", service)
    }

    /** Eine Sekunde Handy-Ton hören. [sample] = Wert jedes Tons, den Android herausgibt; [music] = Auf dem Handy läuft Musik. */
    private fun hear(sample: Int, music: Boolean): Listener.State.Silent {
        shadowOf(app.getSystemService(AudioManager::class.java)).setIsMusicActive(music)
        ShadowAudioRecord.setSourceProvider {
            object : ShadowAudioRecord.AudioRecordSource {
                override fun readInShortArray(audioData: ShortArray, offsetInShorts: Int, sizeInShorts: Int, isBlocking: Boolean) =
                    sizeInShorts.also { audioData.fill(sample.toShort(), offsetInShorts, offsetInShorts + it) }
            }
        }
        // Die Freigabe, die sonst der System-Dialog erteilt
        ReflectionHelpers.setStaticField(AudioManager::class.java, "sService", yes("android.media.IAudioService"))
        projection.value = Shadow.newInstanceOf(MediaProjection::class.java).also { ReflectionHelpers.setField(it, "mImpl", yes("android.media.projection.IMediaProjection")) }
        App.listener.start(1, system = true)
        runBlocking { withTimeout(15_000) { while (App.listener.busy) { shadowOf(Looper.getMainLooper()).idle(); delay(5) } } }
        return App.listener.state.value as? Listener.State.Silent ?: throw AssertionError("${App.listener.state.value}")
    }

    /** SoundCloud gibt keinen Ton heraus. Der Hinweis nennt den Weg, der geht – und nicht nur wieder das Mikrofon. */
    @Test
    fun lockedMusicAppIsNamedAsTheReason() {
        val s = hear(0, music = true)
        assertTrue(s.locked)
        val (title, hint) = noPhoneSound(s, soundCloud = true)
        assertEquals("Die Musik-App sperrt den Ton", title)
        assertTrue(hint, "„Teilen“" in hint && "„Mehr“" in hint && "Mikrofon" !in hint)
        assertTrue(noPhoneSound(s, soundCloud = false).second.let { "SoundCloud" !in it && "Mikrofon" in it })
    }

    @Test
    fun nothingPlayingIsNotBlamedOnTheMusicApp() {
        val s = hear(0, music = false)
        assertFalse(s.locked)
        assertTrue("spielt gerade nichts" in noPhoneSound(s, soundCloud = true).second)
    }

    /** Leise ist nicht gesperrt: Es kommt ja etwas an. */
    @Test
    fun aQuietPassageIsNotALock() {
        val s = hear(8, music = true)
        assertFalse("${s.levelDb}", s.locked)
        assertTrue("fast still" in noPhoneSound(s, soundCloud = true).second)
    }
}
