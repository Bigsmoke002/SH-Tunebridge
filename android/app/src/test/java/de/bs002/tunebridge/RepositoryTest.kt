package de.bs002.tunebridge

import android.app.Application
import de.bs002.tunebridge.data.Db
import de.bs002.tunebridge.data.Recognition
import de.bs002.tunebridge.data.Repository
import de.bs002.tunebridge.data.Track
import de.bs002.tunebridge.ui.favorite
import kotlinx.serialization.json.JsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

/** Datenbank des Handys mit echtem Android-SQLite (Robolectric): mehrere Vorgänge schreiben gleichzeitig. */
@RunWith(RobolectricTestRunner::class)
@Config(application = Application::class)
class RepositoryTest {
    private val ctx = RuntimeEnvironment.getApplication()
    private val repo = Repository(Db(ctx), ctx)
    private val none = JsonObject(emptyMap())

    private fun backup(n: Int) = Repository.Backup(recognitions = List(n) {
        Recognition(uid = "android-alt-$it", ts = 1000.0 + it, host = "Handy", source = "test", engine = "shazam", track = Track("Song $it", listOf("Wer")))
    })

    /** Alles gleichzeitig ausführen (dauert wenige Sekunden). Wer nach zwei Minuten nicht fertig ist, steckt fest. */
    private fun together(vararg jobs: () -> Unit) {
        val pool = Executors.newFixedThreadPool(jobs.size) { Thread(it).apply { isDaemon = true } }
        jobs.map { pool.submit(it) }.forEach { it.get(120, TimeUnit.SECONDS) }
        pool.shutdown()
    }

    /** Der Nutzer tippt auf das Herz, während eine Sicherung zurückgeholt wird – und muss nicht warten, bis die fertig ist. */
    @Test
    fun favoriteDuringRestoreNeitherFreezesNorWaits() {
        val rec = repo.add(Track("Rio", listOf("Netsky")), "test", none)
        val done = AtomicBoolean()
        var meanwhile = 0
        together(
            { try { assertEquals(3000 to 0, repo.restoreBackup(backup(3000))) } finally { done.set(true) } },
            { var on = false; while (!done.get()) { on = !on; repo.setFavorite(rec, on); if (!done.get()) meanwhile++ }; repo.setFavorite(rec, true) },
        )
        assertTrue("nur $meanwhile Favoriten während des Zurückholens gespeichert", meanwhile >= 5)
        val all = repo.backup("").recognitions
        assertEquals(3001, all.size)
        assertTrue(all.single { it.uid == rec.uid }.favorite)
    }

    /** Der Nutzer löscht einen Song, während der Verlauf nach einem Abgleich neu lädt: Der Song darf nicht wieder auftauchen. */
    @Test
    fun deletedSongDoesNotComeBack() {
        repo.restoreBackup(backup(3000))
        val songs = List(12) { repo.add(Track("Weg $it", listOf("Wer")), "test", none) }
        val back = songs.filterIndexed { i, rec ->
            Thread.sleep(100)                                     // das vorige Laden ist fertig
            repo.refresh()
            Thread.sleep(i.toLong())                              // mal am Anfang, mal mitten im Laden
            repo.delete(rec.uid)
            Thread.sleep(100)
            val until = System.nanoTime() + 2_000_000_000
            while (repo.history.value.any { it.uid == rec.uid } && System.nanoTime() < until) Thread.sleep(20)
            repo.history.value.any { it.uid == rec.uid }
        }
        assertEquals("wieder da", emptyList<String>(), back.map { it.track.title })
    }

    /** Was gleichzeitig geschrieben wird, muss trotzdem vollständig beim PC ankommen – der merkt sich nur, bis wohin er alles hat. */
    @Test
    fun everyChangeReachesThePc() {
        repo.addPc(Repository.PcLink("pc", "PC", listOf("10.0.0.1:8766"), "handy", "AAAA"))
        val fav = List(20) { repo.add(Track("Liebling $it", listOf("Wer")), "test", none) }
        val got = HashMap<String, Recognition>()
        fun pull(): Boolean {
            val out = repo.outgoing(repo.link("pc")!!)
            out.recs.forEach { got[it.uid] = it }
            repo.updateLink("pc") { it.copy(sentSeq = maxOf(it.sentSeq, out.maxSeq)) }
            return out.recs.isNotEmpty()
        }
        val done = AtomicBoolean()
        together(
            { try {
                together(
                    { repo.restoreBackup(backup(1500)) },
                    { repeat(300) { repo.add(Track("Neu $it", listOf("Wer")), "test", none) } },
                    { repeat(301) { n -> fav.forEach { repo.setFavorite(it, n % 2 == 0) } } },
                )
            } finally { done.set(true) } },
            { while (!done.get()) pull() },
        )
        while (pull()) Unit
        val all = repo.backup("").recognitions
        assertEquals(1820, all.size)
        assertEquals("fehlen beim PC", emptyList<String>(), all.filter { it.uid !in got }.map { it.track.title })
        assertEquals("beim PC veraltet", emptyList<String>(), all.filter { got[it.uid]?.extra != it.extra }.map { it.track.title })
        assertTrue(fav.all { got.getValue(it.uid).favorite })
    }
}
