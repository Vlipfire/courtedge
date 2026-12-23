package com.courtedge.tablet.espn

import java.net.URI

/**
 * What the web layer may ask native code to fetch. Anything that sees the ESPN session goes through here.
 * Read-only for now: the write host and POST are added with the lineup engine.
 */
object EspnRequestPolicy {
    private const val FANTASY_READS = "lm-api-reads.fantasy.espn.com"
    private const val PUBLIC_SCORES = "site.api.espn.com"

    private val allowedHeaders = setOf("accept", "x-fantasy-filter", "x-fantasy-source", "x-fantasy-platform")

    class Approved(val attachSession: Boolean)

    fun check(url: String, method: String): Approved? {
        val uri = runCatching { URI(url) }.getOrNull() ?: return null
        if (uri.scheme != "https" || uri.userInfo != null || uri.port != -1 || method != "GET") return null
        return when (uri.host) {
            FANTASY_READS -> Approved(attachSession = true)
            PUBLIC_SCORES -> Approved(attachSession = false)
            else -> null
        }
    }

    fun headerAllowed(name: String) = name.lowercase() in allowedHeaders
}
