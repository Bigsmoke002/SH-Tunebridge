package de.bs002.tunebridge

import android.app.Application
import de.bs002.tunebridge.data.Db
import de.bs002.tunebridge.data.Repository
import de.bs002.tunebridge.data.Track
import de.bs002.tunebridge.sync.PcSync
import de.bs002.tunebridge.sync.Relay
import de.bs002.tunebridge.sync.RelayStore
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import java.util.Base64

/** Unterwegs-Abgleich mit mehreren PCs. Die Ablage liegt im Speicher – Tests fragen nie den echten Server. */
@RunWith(RobolectricTestRunner::class)
@Config(application = Application::class)
class RelayTurnsTest {
    private class Box : RelayStore {
        val docs = HashMap<String, Pair<String, Long>>()
        var calls = 0
        override fun get(k: Relay.Keys, parse: (String) -> JsonObject): Pair<JsonObject?, Long> {
            calls++
            return docs[k.space]?.let { parse(it.first) to it.second } ?: (null to 0L)
        }
        override fun put(k: Relay.Keys, rev: Long, doc: String, parse: (String) -> JsonObject): Long {
            calls++
            docs[k.space] = doc to rev + 1
            return rev + 1
        }
    }

    private val ctx = RuntimeEnvironment.getApplication()
    private var now = 1_800_000_000_000L

    /** Handy mit so vielen PCs, alle nur übers Internet erreichbar. */
    private inner class Phone(pcs: Int, dbName: String) {
        val box = Box()
        val repo = Repository(Db(object : android.content.ContextWrapper(ctx) {
            override fun getDatabasePath(name: String) = super.getDatabasePath("$dbName-$name")
        }), ctx)
        val sync = PcSync(repo, box) { now }
        val ids = List(pcs) { "pc$it" }
        val answered = ids.associateWith { 0 }.toMutableMap()

        init {
            ids.forEachIndexed { i, id ->
                val secret = Base64.getEncoder().encodeToString(ByteArray(32) { (i + 1).toByte() })
                repo.addPc(Repository.PcLink(id, "PC $i", listOf("10.0.0.$i:8766"), "handy", secret, relay = true))
            }
        }

        /** Die PCs schauen nach und legen ihre Antwort ab (wie phone._relay_one). */
        fun pcsAnswer() = ids.forEach { id ->
            val secret = repo.link(id)!!.secret
            val req = box.docs[Relay.keys(secret, "to-pc").space]?.let { Relay.parser(repo.json)(it.first)["req"]?.jsonObject } ?: return@forEach
            val rid = req["rid"]!!.jsonPrimitive.content
            val out = Relay.keys(secret, "to-phone").space
            if (box.docs[out]?.first?.contains(rid) == true) return@forEach
            box.docs[out] = """{"rid":"$rid","ans":{"cursor":5.0}}""" to 1L
            answered[id] = answered.getValue(id) + 1
        }
    }

    @Test
    fun everyPcGetsItsTurn() = runBlocking {
        val p = Phone(3, "a")
        p.repo.add(Track("Rio", listOf("Netsky")), "test", JsonObject(emptyMap()))
        p.sync.syncAll()
        assertEquals("ohne Anfrage", emptyList<String>(), p.repo.settings.value.pcs.filter { it.relayRid == null }.map { it.pcName })
        p.pcsAnswer()
        now += 7 * 60_000
        p.sync.relayPickup()
        assertEquals(listOf(5.0, 5.0, 5.0), p.repo.settings.value.pcs.map { it.cursor })
        assertTrue(p.repo.settings.value.pcs.all { it.sentSeq > 0 && it.relayRid == null })
    }

    /** Der Server erlaubt nur wenige Anfragen: Mehr PCs dürfen nicht mehr Verkehr machen. */
    @Test
    fun morePcsDoNotAskTheServerMoreOften() = runBlocking {
        val calls = listOf(1, 3).associateWith { n ->
            val p = Phone(n, "b$n")
            repeat(6 * 60) {                                     // sechs Stunden, jede Minute ein Anlass
                now += 60_000
                p.sync.syncAll()
                if (it % 6 == 0) p.pcsAnswer()
            }
            assertTrue("PCs ungleich bedient: ${p.answered}", p.answered.values.min() >= 3 && p.answered.values.max() - p.answered.values.min() <= 1)
            p.box.calls
        }
        assertTrue("Anfragen: $calls", calls.getValue(3) <= calls.getValue(1) * 1.2)
    }
}
