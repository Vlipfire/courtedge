package com.courtedge.tablet.espn

/** The two cookies ESPN uses to identify a signed-in fantasy user. Never log or return these to JavaScript. */
class EspnSession private constructor(val espnS2: String, val swid: String) {

    val cookieHeader: String get() = "espn_s2=$espnS2; SWID=$swid"

    // Keeps the cookies out of logs and crash reports.
    override fun toString() = "EspnSession(redacted)"

    companion object {
        private val SWID = Regex("""\{[0-9A-Fa-f]{8}(-[0-9A-Fa-f]{4}){3}-[0-9A-Fa-f]{12}\}""")
        private val S2 = Regex("""[A-Za-z0-9%._~-]{20,4096}""")

        /** Accepts values as browsers show them: SWID with or without braces, espn_s2 raw or URL-encoded. */
        fun of(rawS2: String, rawSwid: String): EspnSession? {
            val s2 = rawS2.trim().trim('"').replace("+", "%2B").replace("/", "%2F").replace("=", "%3D")
            val bare = rawSwid.trim().trim('"').replace("%7B", "{", true).replace("%7D", "}", true)
            val swid = if (bare.startsWith("{")) bare else "{$bare}"
            return if (S2.matches(s2) && SWID.matches(swid)) EspnSession(s2, swid) else null
        }

        fun fromCookieString(cookies: String?): EspnSession? {
            val jar = cookies.orEmpty().split(';').mapNotNull {
                val i = it.indexOf('=')
                if (i < 0) null else it.substring(0, i).trim() to it.substring(i + 1).trim()
            }.toMap()
            return of(jar["espn_s2"] ?: return null, jar["SWID"] ?: return null)
        }
    }
}
