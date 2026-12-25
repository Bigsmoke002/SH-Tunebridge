package de.bs002.tunebridge

import android.app.Application
import android.media.AudioRecord
import de.bs002.tunebridge.audio.Recorder
import de.bs002.tunebridge.audio.ShazamSignature
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowAudioRecord

/** Aufnahme mit nachgestelltem Mikrofon (Robolectric). */
@RunWith(RobolectricTestRunner::class)
@Config(application = Application::class)
class RecorderTest {
    /** Eine Sekunde aufnehmen; [answer] sagt je Lesevorgang, was das Mikrofon liefert (null = Ton). */
    private fun record(answer: (Int) -> Int?): ShortArray {
        val mic = object : ShadowAudioRecord.AudioRecordSource {
            private var n = 0
            override fun readInShortArray(audioData: ShortArray, offsetInShorts: Int, sizeInShorts: Int, isBlocking: Boolean): Int =
                answer(n++) ?: sizeInShorts.also { audioData.fill(1000, offsetInShorts, offsetInShorts + it) }
        }
        ShadowAudioRecord.setSourceProvider { mic }
        return runBlocking { withTimeout(15_000) { Recorder(RuntimeEnvironment.getApplication()).record(1f) {} } }
    }

    @Test
    fun microphoneLostDuringTheRecordingEndsIt() {
        for (lost in listOf(0, AudioRecord.ERROR, AudioRecord.ERROR_INVALID_OPERATION, AudioRecord.ERROR_DEAD_OBJECT)) {
            val e = assertThrows(IllegalStateException::class.java) { record { n -> if (n < 5) null else lost } }
            assertTrue("$lost: ${e.message}", "Mikrofon" in e.message.orEmpty())
        }
    }

    @Test
    fun shortGapsAreBridged() {
        val pcm = record { n -> if (n % 4 == 1) 0 else null }
        assertEquals(ShazamSignature.RATE, pcm.size)
        assertTrue(pcm.all { it == 1000.toShort() })
    }
}
