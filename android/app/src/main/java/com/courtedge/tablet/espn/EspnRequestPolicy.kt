package com.courtedge.tablet.espn

import java.net.URI
import org.json.JSONException
import org.json.JSONObject

/**
 * What the web layer may ask native code to send. Anything that sees the ESPN session goes through here.
 * The only writes allowed are lineup changes and adding one free agent (optionally dropping one player),
 * always as the signed-in member. No trades or manager actions.
 */
object EspnRequestPolicy {
    private const val FANTASY_READS = "lm-api-reads.fantasy.espn.com"
    private const val FANTASY_WRITES = "lm-api-writes.fantasy.espn.com"
    private const val PUBLIC_SCORES = "site.api.espn.com"

    private val transactionPath =
        Regex("""/apis/v3/games/fba/seasons/\d{4}/segments/0/leagues/\d{1,12}/transactions/""")
    private val allowedHeaders = setOf("accept", "x-fantasy-filter", "x-fantasy-source", "x-fantasy-platform")
    private val bodyKeys =
        setOf("isLeagueManager", "teamId", "type", "memberId", "scoringPeriodId", "executionType", "items")
    private val lineupItemKeys = setOf("playerId", "type", "fromLineupSlotId", "toLineupSlotId")

    class Approved(val attachSession: Boolean, val isWrite: Boolean = false)

    fun check(url: String, method: String, body: String?, swid: String?): Approved? {
        val uri = runCatching { URI(url) }.getOrNull() ?: return null
        if (uri.scheme != "https" || uri.userInfo != null || uri.port != -1) return null
        return when {
            method == "GET" && uri.host == FANTASY_READS -> Approved(attachSession = true)
            method == "GET" && uri.host == PUBLIC_SCORES -> Approved(attachSession = false)
            method == "POST" && uri.host == FANTASY_WRITES && uri.rawQuery == null &&
                transactionPath.matches(uri.rawPath.orEmpty()) && isAllowedTransaction(body, swid) ->
                Approved(attachSession = true, isWrite = true)
            else -> null
        }
    }

    fun headerAllowed(name: String) = name.lowercase() in allowedHeaders

    private fun isAllowedTransaction(body: String?, swid: String?): Boolean {
        if (body == null || swid == null || body.length > 10_000) return false
        return try {
            val json = JSONObject(body)
            val array = json.getJSONArray("items")
            val items = (0 until array.length()).map(array::getJSONObject)
            json.keys().asSequence().all { it in bodyKeys } &&
                json.getString("memberId").equals(swid, ignoreCase = true) &&
                !json.getBoolean("isLeagueManager") &&
                when (json.getString("type")) {
                    "ROSTER", "FUTURE_ROSTER" -> items.size in 1..30 && items.all {
                        it.getString("type") == "LINEUP" && it.hasOnly(lineupItemKeys)
                    }
                    "FREEAGENT", "WAIVER" -> isAddDrop(items, json.getInt("teamId"))
                    else -> false
                }
        } catch (e: JSONException) {
            false
        }
    }

    private fun isAddDrop(items: List<JSONObject>, teamId: Int): Boolean {
        val adds = items.filter { it.getString("type") == "ADD" }
        val drops = items.filter { it.getString("type") == "DROP" }
        return adds.size == 1 && drops.size <= 1 && items.size == adds.size + drops.size &&
            adds.all { it.hasOnly(setOf("playerId", "type", "toTeamId")) && it.getInt("toTeamId") == teamId } &&
            drops.all { it.hasOnly(setOf("playerId", "type", "fromTeamId")) && it.getInt("fromTeamId") == teamId }
    }

    private fun JSONObject.hasOnly(allowed: Set<String>) = keys().asSequence().all { it in allowed }
}
