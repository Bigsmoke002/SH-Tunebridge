package de.bs002.tunebridge

import android.app.Application
import de.bs002.tunebridge.data.Db
import de.bs002.tunebridge.data.Export
import de.bs002.tunebridge.data.Repository
import de.bs002.tunebridge.net.NoSong
import de.bs002.tunebridge.ui.links
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import okhttp3.internal.connection.RealCall
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import java.util.concurrent.CopyOnWriteArrayList

/** „Teilen“ aus der SoundCloud-App. Ohne Netz: Kurzlinks und oEmbed antworten wie in tests/test_soundcloud.py am PC. */
@RunWith(RobolectricTestRunner::class)
@Config(application = Application::class)
class SharedSongTest {
    private val ctx = RuntimeEnvironment.getApplication()
    private val repo = Repository(Db(ctx), ctx).apply { updateSettings { it.copy(consent = App.CONSENT_VERSION) } }
    private val song = "https://soundcloud.com/miamoorg/sdp-moorg-bootleg"
    private val shared = "?si=0123abcd&utm_source=clipboard&utm_medium=text&utm_campaign=social_sharing"
    private val oembed = "GET https://soundcloud.com/oembed?format=json&url="
    private val asked = CopyOnWriteArrayList<String>()
    private val known = mutableMapOf(
        song to Triple("SDP (MOORG BOOTLEG) by miamoorg", "miamoorg", "https://i1.sndcdn.com/x-t500x500.jpg"),
        "https://soundcloud.com/flourish-core/peace" to Triple("IfoundPeace (Ft. ansiedad auditiva) by Flourish Core", "Flourish Core", "https://soundcloud.com/images/fb_placeholder.png"),
    )
    private var status = 200
    private val web = OkHttpClient.Builder().addInterceptor { chain ->
        val r = chain.request()
        asked += "${r.method} ${r.url}"
        assertEquals("SH-Tunebridge", r.header("User-Agent"))
        val answer = Response.Builder().request(r).protocol(Protocol.HTTP_1_1).message("")
        val hit = known[r.url.queryParameter("url")]
        if (r.url.host == "on.soundcloud.com") {
            assertFalse("Das Ziel trägt eine Kennung dessen, der geteilt hat", (chain.call() as RealCall).client.followRedirects)
            answer.code(302).body("".toResponseBody()).apply { if (r.url.encodedPath == "/U53I") header("Location", song + shared) }
        } else answer.code(if (hit == null) 404 else status).body(buildJsonObject {
            hit?.let { put("title", it.first); put("author_name", it.second); put("thumbnail_url", it.third) }
        }.toString().toResponseBody())
        answer.build()
    }.build()

    private fun take(text: String) = runBlocking { takeShared(text, repo, web) }
    private fun refused(text: String) = (runCatching { take(text) }.exceptionOrNull() as NoSong).message!!

    @Test
    fun songSharedFromTheAppLandsInTheHistory() {
        val rec = take("Hör dir SDP (MOORG BOOTLEG) von miamoorg auf #SoundCloud an\nhttps://on.soundcloud.com/U53I")
        assertEquals("SDP (MOORG BOOTLEG)" to listOf("miamoorg"), rec.track.title to rec.track.artists)
        assertEquals(mapOf("soundcloud" to song), rec.track.ids)
        assertEquals(mapOf("soundcloud" to song), rec.extra.links())
        assertEquals("https://i1.sndcdn.com/x-t300x300.jpg", rec.track.cover)
        assertEquals("geteilt-soundcloud" to "player", rec.source to rec.engine)        // nicht „erkannt“: Der PC gibt solche Songs nicht weiter
        assertEquals(rec.track, repo.latest())
        assertEquals(listOf("HEAD https://on.soundcloud.com/U53I", oembed + "https%3A%2F%2Fsoundcloud.com%2Fmiamoorg%2Fsdp-moorg-bootleg"), asked)
        assertEquals(song, Export.link(Export.Item(rec.track)))                          // beim Weitergeben der echte Link statt einer Suche
    }

    @Test
    fun whoSharedTheLinkIsNotPassedOn() {
        for (link in listOf(song + shared, song.replace("https://", "http://m."), "$song?in=miamoorg/sets/dubs", "($song).", "$song/#t=0:30")) {
            asked.clear()
            assertEquals(link, song, take("Schau mal: $link").track.ids["soundcloud"])
            assertEquals(link, listOf(oembed + "https%3A%2F%2Fsoundcloud.com%2Fmiamoorg%2Fsdp-moorg-bootleg"), asked)
        }
    }

    @Test
    fun titleArtistAndCoverLikeOnThePc() {
        take("https://soundcloud.com/flourish-core/peace").track.let {
            assertEquals("IfoundPeace (Ft. ansiedad auditiva)" to listOf("Flourish Core"), it.title to it.artists)
            assertNull("nur das Logo von SoundCloud", it.cover)
        }
        known["https://soundcloud.com/label/x"] = Triple("MAKENIX - FUTURE SINGER (Official Video) by Label (2)", "Label (2)", "")
        take("https://soundcloud.com/label/x").track.let { assertEquals("FUTURE SINGER" to listOf("MAKENIX"), it.title to it.artists) }
    }

    @Test
    fun whatIsNoSongSaysSo() {
        assertTrue("kein einzelner Song" in refused("https://soundcloud.com/wer/sets/liste$shared"))
        assertTrue("kein einzelner Song" in refused("https://soundcloud.com/miamoorg/"))
        assertTrue("Kein Song-Link" in refused("https://soundcloud.com.boese.example/wer/song"))
        assertTrue("Kein Song-Link" in refused("Hallo"))
        assertEquals("ohne Anfrage", emptyList<String>(), asked)
        assertTrue("Kurzlink nicht" in refused("https://on.soundcloud.com/weg"))
        assertTrue("nicht gefunden oder nicht öffentlich" in refused("https://soundcloud.com/wer/weg"))
        status = 503
        assertTrue("Fehler 503" in refused(song))
        assertNull(repo.latest())
    }

    /** Erster Start über „Teilen“: Vor der Zustimmung geht nichts raus. Danach kommt der Song an, ohne dass man nochmal teilen muss. */
    @Test
    fun nothingIsAskedBeforeTheConsent() = runBlocking {
        repo.updateSettings { it.copy(consent = 0) }
        val waiting = async(Dispatchers.Default) { takeShared(song, repo, web) }
        val shazam = async(Dispatchers.Default) { takeShared("https://www.shazam.com/track/1/x", repo, web) }
        delay(300)
        assertTrue(waiting.isActive && shazam.isActive && asked.isEmpty())
        shazam.cancel()
        repo.updateSettings { it.copy(consent = App.CONSENT_VERSION) }
        assertEquals("SDP (MOORG BOOTLEG)", withTimeout(10_000) { waiting.await() }.track.title)
    }
}
