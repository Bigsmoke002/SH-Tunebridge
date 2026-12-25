package de.bs002.tunebridge

import de.bs002.tunebridge.data.Recognition
import de.bs002.tunebridge.data.Repository
import de.bs002.tunebridge.net.Http
import de.bs002.tunebridge.net.NoSong
import de.bs002.tunebridge.net.Shazam
import de.bs002.tunebridge.net.SoundCloud
import kotlinx.coroutines.flow.first
import kotlinx.serialization.json.JsonObjectBuilder
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
import kotlinx.serialization.json.putJsonObject
import okhttp3.OkHttpClient

private val SHAZAM = Regex("""shazam\.com/(?:[a-z-]+/)?(?:song|track)/(\d+)""")

/**
 * „Teilen“ aus Shazam, SoundCloud oder einem Browser: den Song hinter dem Link in den Verlauf legen.
 * Sind die Datenschutz-Hinweise noch nicht bestätigt, wartet der Link so lange – vorher fragt die App niemanden.
 * Wirft [NoSong] mit einer Meldung für den Nutzer, sonst eine IOException, wenn der Dienst nicht erreichbar ist.
 */
suspend fun takeShared(text: String, repo: Repository, http: OkHttpClient = Http.client): Recognition {
    repo.settings.first { it.consent >= App.CONSENT_VERSION }
    SHAZAM.find(text)?.let { m ->
        val key = m.groupValues[1]
        val hit = Shazam.track(key) ?: throw NoSong("Shazam kennt diesen Song nicht (mehr)")
        return repo.add(hit.track, "geteilt", extra("shazam", hit.links) {
            hit.label?.let { put("label", it) }
            hit.year?.let { put("year", it) }
            put("shazam_key", key)
            if (hit.genres.isNotEmpty()) put("shazam_genre", hit.genres.first())
        })
    }
    val link = SoundCloud.link(text) ?: throw NoSong("Kein Song-Link gefunden – teilen geht aus Shazam und SoundCloud")
    val track = SoundCloud.song(link, http)
    // „player“ wie am PC: Den Titel nennt die Musik-App, erkannt hat ihn niemand. Solche Songs gibt der PC nicht weiter.
    return repo.add(track, "geteilt-soundcloud", extra("player", track.ids) {}, engine = "player")
}

private fun extra(engine: String, links: Map<String, String>, more: JsonObjectBuilder.() -> Unit) = buildJsonObject {
    putJsonArray("engines") { add(JsonPrimitive(engine)) }
    putJsonObject("links") { links.forEach { (k, v) -> put(k, v) } }
    more()
    put("device", "handy")
    put("shared", true)
}
