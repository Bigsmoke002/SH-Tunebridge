package de.bs002.tunebridge.ui

import android.content.Context
import android.content.Intent
import android.net.Uri
import de.bs002.tunebridge.App

/** Erste Adresse öffnen, für die es eine App gibt. false = keine ging. */
internal fun openFirst(urls: List<String>, start: (String) -> Unit): Boolean =
    urls.distinct().any { u -> runCatching { start(u) }.isSuccess }

/**
 * Link in der passenden App bzw. im Browser öffnen. Ohne passende App (Shazam liefert z. B. „spotify:search:…“, das
 * geht nur mit installiertem Spotify) die Web-Adresse [web], sonst ein Hinweis – nie ein Absturz.
 */
fun openLink(ctx: Context, url: String, web: String? = null) {
    val ok = openFirst(listOfNotNull(url, web)) { ctx.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(it))) }
    if (!ok) App.snack("Keine App gefunden, die diesen Link öffnen kann")
}
