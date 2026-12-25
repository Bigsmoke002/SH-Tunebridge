package de.bs002.tunebridge.net

import de.bs002.tunebridge.data.Track
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.IOException

/** Hinter dem geteilten Link steckt kein Song, den die App übernehmen kann. Die Meldung ist für den Nutzer. */
class NoSong(message: String) : IOException(message)

/**
 * Songs, die jemand aus der SoundCloud-App teilt. Viele gibt es nur dort, Shazam kennt sie nicht. Wie linkimport.py am PC: Gefragt
 * wird nur die offizielle oEmbed-Schnittstelle nach diesem einen Link, nie die Webseite.
 */
object SoundCloud {
    /** Paketname der SoundCloud-App. */
    const val APP = "com.soundcloud.android"
    private val LINK = Regex("""https?://(?:(?:www|m|on)\.)?soundcloud\.com/[^\s<>"]+""", RegexOption.IGNORE_CASE)
    private val EXTRA = Regex("""\s*[(\[](official|offizielles|lyric|lyrics|audio|video|visualizer|hd|4k|music video)[^)\]]*[)\]]""", RegexOption.IGNORE_CASE)
    private val BOTH = Regex("""^(.+?)\s+[-–—]\s+(.+)$""")

    /** Der erste SoundCloud-Link in einem geteilten Text. */
    fun link(text: String): String? = LINK.find(text)?.value?.trimEnd('.', ',', ';', ':', '!', '?', ')')

    suspend fun song(link: String, http: OkHttpClient = Http.client): Track = withContext(Dispatchers.IO) {
        var url = link.toHttpUrlOrNull()?.newBuilder()?.scheme("https")?.build() ?: throw NoSong("Dieser SoundCloud-Link ist unvollständig")
        if (url.host == "on.soundcloud.com") url = target(url, http)
        val address = address(url) ?: throw NoSong("Das ist kein einzelner Song – Playlists von SoundCloud liest die App am PC ein")
        val ask = "https://soundcloud.com/oembed".toHttpUrl().newBuilder().addQueryParameter("format", "json").addQueryParameter("url", address).build()
        http.newCall(request(ask).build()).execute().use { r ->
            if (r.code == 403 || r.code == 404) throw NoSong("SoundCloud: Song nicht gefunden oder nicht öffentlich")
            if (!r.isSuccessful) throw NoSong("SoundCloud antwortet gerade nicht (Fehler ${r.code}) – später nochmal teilen")
            val d = Json.parseToJsonElement(r.body!!.string()).jsonObject
            fun text(name: String) = (d[name] as? JsonPrimitive)?.contentOrNull.orEmpty()
            val author = text("author_name")
            val (artists, title) = split(text("title").replace(Regex("""\s+by\s+${Regex.escape(author)}$"""), ""), author)
            if (title.isEmpty()) throw NoSong("SoundCloud nennt für diesen Link keinen Titel")
            Track(title = title, artists = artists, ids = mapOf("soundcloud" to address),
                cover = text("thumbnail_url").takeIf { "sndcdn.com/" in it }?.replace("-t500x500.", "-t300x300."))     // sonst nur ihr Logo
        }
    }

    private fun request(url: HttpUrl) = Request.Builder().url(url).header("User-Agent", "SH-Tunebridge")

    /** Wohin ein Kurzlink führt. Das Ziel trägt eine Kennung dessen, der geteilt hat – die App ruft es nie damit auf. */
    private fun target(short: HttpUrl, http: OkHttpClient): HttpUrl =
        http.newBuilder().followRedirects(false).build().newCall(request(short).head().build()).execute().use { r ->
            r.header("Location")?.let { short.resolve(it) } ?: throw NoSong("SoundCloud kennt diesen Kurzlink nicht (mehr)")
        }

    /** Songadresse in fester Form, ohne Kennungen (si=…, utm_…). null = Profil, Playlist oder eine fremde Seite. */
    private fun address(url: HttpUrl): String? {
        val path = url.encodedPathSegments.filter { it.isNotEmpty() }
        val here = url.host == "soundcloud.com" || url.host == "www.soundcloud.com" || url.host == "m.soundcloud.com"
        return if (here && path.size >= 2 && "sets" !in path) "https://soundcloud.com/" + path.joinToString("/") else null
    }

    /** „Künstler - Titel (Official Video)“ -> Künstler und Titel, wie split_title in linkimport.py. */
    private fun split(raw: String, author: String): Pair<List<String>, String> {
        val t = raw.replace(EXTRA, "").trim()
        BOTH.find(t)?.let { return listOf(it.groupValues[1].trim()) to it.groupValues[2].trim() }
        val who = author.replace(Regex("""\s*-\s*Topic$|VEVO$|Official$"""), "").trim()
        return listOf(who).filter { it.isNotEmpty() } to t
    }
}
