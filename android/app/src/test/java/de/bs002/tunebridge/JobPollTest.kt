package de.bs002.tunebridge

import de.bs002.tunebridge.sync.PcSync
import de.bs002.tunebridge.ui.screens.Job
import de.bs002.tunebridge.ui.screens.poll
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Mix und Set-Planer: Der PC rechnet, das Handy fragt den Stand ab (Zeit im Test nur gedacht). */
@OptIn(ExperimentalCoroutinesApi::class)
class JobPollTest {
    private fun offline(): Nothing = throw PcSync.Offline("PC nicht erreichbar")

    @Test
    fun shortOutageDoesNotLoseTheJob() = runTest {
        val answers = ArrayDeque(listOf(Job("7", done = 3, total = 10), null, null, Job("7", done = 8, total = 10), null, Job("7", "done")))
        val seen = mutableListOf<Job>()
        poll(Job("7"), { answers.removeFirst() ?: offline() }) { seen += it; true }
        assertEquals(listOf(false, true, true, false, true, false), seen.map { it.offline })
        assertEquals(listOf(3, 3, 3, 8, 8, 0), seen.map { it.done })          // der letzte Stand bleibt stehen
        assertEquals("done", seen.last().state)
    }

    @Test
    fun longOutageIsAskedLessOftenButNeverGivenUp() = runTest {
        var asked = 0
        val back = 2 * 3600_000L
        var last: Job? = null
        poll(Job("7"), { asked++; if (currentTime < back) offline() else Job("7", "done") }) { last = it; true }
        assertEquals("done", last?.state)
        assertTrue("$asked Anfragen", asked < 800)
        assertTrue("erst nach ${currentTime - back} ms gemerkt", currentTime - back <= 10_000)
    }

    @Test
    fun refusalByThePcEndsIt() = runTest {
        var asked = 0
        val e = runCatching { poll(Job("7"), { asked++; throw PcSync.PairError("Auftrag nicht gefunden") }) { true } }.exceptionOrNull()
        assertEquals("Auftrag nicht gefunden", e?.message)
        assertEquals(1, asked)
    }

    @Test
    fun stopsWhenTheUserHasLeftTheJob() = runTest {
        var asked = 0
        poll(Job("7"), { asked++; if (asked < 50) Job("7") else Job("7", "cancelled") }) { false }
        assertEquals(1, asked)
        assertFalse(Job("7").offline)
    }
}
