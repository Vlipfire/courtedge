package com.courtedge.tablet.espn

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class EspnSecurityTest {
    private val s2 = "AEBabcdefghijklmnop%2Bqrs"
    private val swid = "{12345678-ABCD-1234-ABCD-1234567890AB}"

    @Test fun sessionGoesOnlyToTheFantasyApi() {
        assertTrue(EspnRequestPolicy.check("https://lm-api-reads.fantasy.espn.com/apis/v3/x?a=1", "GET")!!.attachSession)
        assertFalse(EspnRequestPolicy.check("https://site.api.espn.com/apis/site/v2/x", "GET")!!.attachSession)
    }

    @Test fun rejectsOtherHostsSchemesAndMethods() {
        listOf(
            "http://lm-api-reads.fantasy.espn.com/x",
            "https://lm-api-reads.fantasy.espn.com.evil.com/x",
            "https://lm-api-reads.fantasy.espn.com@evil.com/x",
            "https://lm-api-reads.fantasy.espn.com:8443/x",
            "https://evil.com/lm-api-reads.fantasy.espn.com",
            "https://lm-api-writes.fantasy.espn.com/x",
            "file:///data/x",
        ).forEach { assertNull(it, EspnRequestPolicy.check(it, "GET")) }
        assertNull(EspnRequestPolicy.check("https://lm-api-reads.fantasy.espn.com/x", "POST"))
    }

    @Test fun webLayerCannotSetCookies() {
        assertFalse(EspnRequestPolicy.headerAllowed("Cookie"))
        assertFalse(EspnRequestPolicy.headerAllowed("Host"))
        assertTrue(EspnRequestPolicy.headerAllowed("X-Fantasy-Filter"))
    }

    @Test fun readsBothCookies() {
        val session = EspnSession.fromCookieString("a=b; SWID=$swid; espn_s2=$s2")!!
        assertEquals("espn_s2=$s2; SWID=$swid", session.cookieHeader)
        assertFalse(session.toString().contains(s2))
    }

    @Test fun waitsUntilBothCookiesExist() {
        assertNull(EspnSession.fromCookieString("SWID=$swid"))
        assertNull(EspnSession.fromCookieString(null))
    }

    @Test fun manualEntryIsNormalizedAndValidated() {
        val session = EspnSession.of(" AEBabcdefghijklmnop+q/r= ", swid.trim('{', '}'))
        assertEquals("espn_s2=AEBabcdefghijklmnop%2Bq%2Fr%3D; SWID=$swid", session!!.cookieHeader)
        assertNull(EspnSession.of("$s2; evil=1", swid))
        assertNull(EspnSession.of("$s2\r\nX: y", swid))
        assertNotNull(EspnSession.of(s2, swid))
    }
}
