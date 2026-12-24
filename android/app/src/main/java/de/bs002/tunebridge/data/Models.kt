package de.bs002.tunebridge.data

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonObject

/** Gleiches Format wie `Track` der Desktop-App (models.py) – so geht nichts verloren, wenn PC und Handy abgleichen. */
@Serializable
data class Track(
    val title: String,
    val artists: List<String> = emptyList(),
    val album: String? = null,
    @SerialName("duration_ms") val durationMs: Long? = null,
    val isrc: String? = null,
    val ids: Map<String, String> = emptyMap(),
    val tags: Map<String, Double> = emptyMap(),
    val genre: String? = null,
    val subgenre: String? = null,
    val niche: String? = null,
    val cover: String? = null,
    @SerialName("preview_url") val previewUrl: String? = null,
) {
    val artist: String get() = artists.joinToString(", ")

    /** Wie `store.track_key` am Desktop: ISRC, sonst „künstler|titel“ normalisiert. */
    val key: String get() = isrc ?: "${norm(artist)}|${norm(title)}"

    companion object {
        // Wie matching.py am Desktop: nur Rauschen und „feat. …“ weg. Angaben wie „(X Remix)“ gehören zum Song – sonst
        // gälten alle Remixe eines Titels als derselbe Song (Hinzufügen verweigert, Entfernen löscht alle).
        private val NOISE = Regex("""[(\[](official\s*(music\s*)?(video|audio|visuali[sz]er)|lyrics?\s*video|out\s*now|free\s*(download|dl)|hd|hq|4k|premiere|clip officiel)[)\]]""", RegexOption.IGNORE_CASE)
        private val FEAT = Regex("""[(\[]?\s*\b(feat\.?|ft\.?|featuring)\s+[^)\]\-]+[)\]]?""", RegexOption.IGNORE_CASE)
        private val OTHER = Regex("""[^\p{L}\p{M}\p{N}]+""")

        /** Nie leer, solange etwas dasteht („???“, „🔥“). */
        fun norm(s: String): String = s.replace(NOISE, " ").replace(FEAT, " ").lowercase().replace(OTHER, " ").trim()
            .ifEmpty { s.lowercase().trim() }
    }
}

/** Eindeutige Kennungen für Listen: LazyColumn stürzt ab, wenn zwei Zeilen dieselbe haben (Song doppelt in der Playlist). */
fun List<Track>.rowKeys(): List<String> {
    val seen = HashMap<String, Int>()
    return map { t -> t.key.let { k -> val n = seen.merge(k, 1, Int::plus)!!; if (n == 1) k else "$k#$n" } }
}

/** Ein Eintrag im Verlauf. ts in Sekunden (wie am Desktop). */
@Serializable
data class Recognition(
    val id: Long = 0,
    val uid: String,
    val ts: Double,
    val host: String,
    val source: String,
    val engine: String,
    val track: Track,
    val extra: JsonObject = JsonObject(emptyMap()),
)

/** Playlist eines gekoppelten PCs ([pc] = dessen Kennung; der PC selbst schickt sie ohne). */
@Serializable
data class Playlist(val name: String, val tracks: List<Track>, val updated: Double = 0.0, val pc: String = "")
