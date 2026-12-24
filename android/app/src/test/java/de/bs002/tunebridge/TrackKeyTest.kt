package de.bs002.tunebridge

import de.bs002.tunebridge.data.Track
import de.bs002.tunebridge.data.rowKeys
import de.bs002.tunebridge.ui.openFirst
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class TrackKeyTest {
    private fun t(title: String, artist: String = "Wer", isrc: String? = null) = Track(title, listOf(artist), isrc = isrc)

    @Test
    fun remixesAreDifferentSongs() {
        val all = listOf("Lied", "Lied (A Remix)", "Lied (B Remix)", "Lied [VIP]").map { t(it).key }
        assertEquals(all.size, all.toSet().size)
        assertEquals("wer|lied a remix", t("Lied (A Remix)").key)            // wie store.track_key am Desktop
    }

    @Test
    fun noiseAndFeatAreIgnored() {
        for (s in listOf("Lied (Official Video)", "Lied (feat. Gast)", "LIED [HD]", "Lied ft. Gast")) assertEquals("wer|lied", t(s).key)
    }

    @Test
    fun otherScriptsAndSymbolsAreNotEmpty() {
        assertNotEquals(t("夜に駆ける").key, t("アイドル").key)
        assertNotEquals(t("हिन्दी").key, t("हनद").key)
        assertEquals("wer|???", t("???").key)
        assertNotEquals(t("🔥").key, t("???").key)
    }

    @Test
    fun rowKeysAreUniqueEvenForDuplicates() {
        val keys = listOf(t("A"), t("B"), t("A"), t("X", isrc = "DE1"), t("Y", isrc = "DE1"), t("A")).rowKeys()
        assertEquals(listOf("wer|a", "wer|b", "wer|a#2", "DE1", "DE1#2", "wer|a#3"), keys)
    }

    @Test
    fun linkWithoutAppFallsBackToWeb() {
        val opened = mutableListOf<String>()
        val noSpotify: (String) -> Unit = { if (it.startsWith("spotify:")) throw IllegalStateException("keine App") else opened += it }
        assertTrue(openFirst(listOf("spotify:search:x", "https://open.spotify.com/search/x"), noSpotify))
        assertEquals(listOf("https://open.spotify.com/search/x"), opened)
        assertFalse(openFirst(listOf("spotify:search:x"), noSpotify))
    }
}
