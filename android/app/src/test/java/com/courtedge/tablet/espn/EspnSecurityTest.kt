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

    private val writeUrl =
        "https://lm-api-writes.fantasy.espn.com/apis/v3/games/fba/seasons/2027/segments/0/leagues/174724/transactions/"

    private fun lineup(type: String = "ROSTER", member: String = swid, lm: Boolean = false, item: String = "LINEUP", extra: String = "") =
        """{"isLeagueManager":$lm,"teamId":5,"type":"$type","memberId":"$member","scoringPeriodId":65,""" +
            """"executionType":"EXECUTE","items":[{"playerId":1,"type":"$item","fromLineupSlotId":0,"toLineupSlotId":12$extra}]}"""

    private fun get(url: String) = EspnRequestPolicy.check(url, "GET", null, swid)
    private fun post(body: String?, url: String = writeUrl, member: String? = swid) =
        EspnRequestPolicy.check(url, "POST", body, member)

    @Test fun sessionGoesOnlyToTheFantasyApi() {
        assertTrue(get("https://lm-api-reads.fantasy.espn.com/apis/v3/x?a=1")!!.attachSession)
        assertFalse(get("https://site.api.espn.com/apis/site/v2/x")!!.attachSession)
    }

    @Test fun rejectsOtherHostsAndSchemes() {
        listOf(
            "http://lm-api-reads.fantasy.espn.com/x",
            "https://lm-api-reads.fantasy.espn.com.evil.com/x",
            "https://lm-api-reads.fantasy.espn.com@evil.com/x",
            "https://lm-api-reads.fantasy.espn.com:8443/x",
            "https://evil.com/lm-api-reads.fantasy.espn.com",
            "file:///data/x",
            writeUrl,
        ).forEach { assertNull(it, get(it)) }
    }

    @Test fun allowsOwnLineupChanges() {
        assertTrue(post(lineup())!!.isWrite)
        assertNotNull(post(lineup(type = "FUTURE_ROSTER")))
    }

    @Test fun rejectsEveryOtherWrite() {
        assertNull(post(lineup(type = "FREEAGENT")))
        assertNull(post(lineup(item = "DROP")))
        assertNull(post(lineup(item = "ADD")))
        assertNull(post(lineup(lm = true)))
        assertNull(post(lineup(member = "{00000000-0000-0000-0000-000000000000}")))
        assertNull(post(lineup(extra = ""","toTeamId":3""")))
        assertNull(post(lineup(), member = null))
        assertNull(post(null))
        assertNull(post("not json"))
        assertNull(post(lineup(), url = writeUrl.replace("transactions/", "settings/")))
        assertNull(post(lineup(), url = writeUrl.replace("writes", "reads")))
        assertNull(post(lineup(), url = "$writeUrl?x=1"))
    }

    private fun move(items: String, type: String = "FREEAGENT", member: String = swid) =
        """{"isLeagueManager":false,"teamId":5,"type":"$type","memberId":"$member","scoringPeriodId":65,"executionType":"EXECUTE","items":[$items]}"""

    @Test fun allowsOneAddWithAtMostOneDropOnTheSameTeam() {
        val add = """{"playerId":1,"type":"ADD","toTeamId":5}"""
        val drop = """{"playerId":2,"type":"DROP","fromTeamId":5}"""
        assertNotNull(post(move("$add,$drop")))
        assertNotNull(post(move("$add,$drop", type = "WAIVER")))
        assertNotNull(post(move(add)))
        assertNull(post(move(drop)))
        assertNull(post(move("$add,$drop,$drop")))
        assertNull(post(move("$add,$add")))
        assertNull(post(move(add.replace(":5", ":6"))))
        assertNull(post(move("$add,${drop.replace(":5", ":6")}")))
        assertNull(post(move("$add,$drop", type = "TRADE_PROPOSAL")))
        assertNull(post(move("$add,$drop", type = "ROSTER")))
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
