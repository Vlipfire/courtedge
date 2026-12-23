package com.courtedge.tablet.background

import org.json.JSONArray
import org.json.JSONObject

/** Everything the widget shows, small enough to cache as JSON between updates. */
data class MatchupSnapshot(
    val myName: String,
    val myScore: Double,
    val oppName: String,
    val oppScore: Double,
    val playing: List<String>,
    val toPlay: Int,
    val updatedAt: Long,
) {
    fun toJson(): String = JSONObject()
        .put("myName", myName).put("myScore", myScore)
        .put("oppName", oppName).put("oppScore", oppScore)
        .put("playing", JSONArray(playing)).put("toPlay", toPlay).put("updatedAt", updatedAt)
        .toString()

    companion object {
        fun fromJson(text: String): MatchupSnapshot = JSONObject(text).run {
            val names = getJSONArray("playing")
            MatchupSnapshot(
                getString("myName"), getDouble("myScore"), getString("oppName"), getDouble("oppScore"),
                (0 until names.length()).map(names::getString), getInt("toPlay"), getLong("updatedAt"),
            )
        }

        fun parse(league: JSONObject, scoreboard: JSONObject, team: TeamConfig, now: Long): MatchupSnapshot? {
            val status = league.getJSONObject("status")
            val week = status.getInt("currentMatchupPeriod")
            val today = status.getInt("latestScoringPeriod")
            val matchup = league.getJSONArray("schedule").objects().firstOrNull { m ->
                m.getInt("matchupPeriodId") == week &&
                    listOf("home", "away").any { m.optJSONObject(it)?.optInt("teamId") == team.teamId }
            } ?: return null
            val home = matchup.optJSONObject("home")
            val away = matchup.optJSONObject("away")
            val (mine, theirs) = if (home?.optInt("teamId") == team.teamId) home to away else away to home

            val names = league.getJSONArray("teams").objects().associate { it.getInt("id") to it.optString("name") }
            fun score(side: JSONObject?) = when {
                side == null -> 0.0
                team.isPoints -> side.optDouble("totalPointsLive", side.optDouble("totalPoints", 0.0))
                else -> (side.optJSONObject("cumulativeScoreLive") ?: side.optJSONObject("cumulativeScore"))
                    ?.optDouble("wins", 0.0) ?: 0.0
            }

            // NBA team ID to game state. The scoreboard uses the same team IDs as fantasy.
            val states = scoreboard.optJSONArray("events").objects().flatMap { event ->
                val state = event.getJSONObject("status").getJSONObject("type").getString("state")
                event.getJSONArray("competitions").getJSONObject(0).getJSONArray("competitors").objects()
                    .map { it.getJSONObject("team").getInt("id") to state }
            }.toMap()

            val starters = mine!!.optJSONObject("rosterForCurrentScoringPeriod")?.optJSONArray("entries").objects()
                .filter { it.getInt("lineupSlotId") < LineupRules.BENCH }
                .map { it.getJSONObject("playerPoolEntry").getJSONObject("player") }
            fun inState(state: String) = starters.filter { states[it.optInt("proTeamId")] == state }
            val playing = inState("in").map { player ->
                val points = player.optJSONArray("stats").objects().firstOrNull {
                    it.optInt("scoringPeriodId") == today && it.optInt("statSourceId", -1) == 0 &&
                        it.optInt("statSplitTypeId") == 5
                }?.optDouble("appliedTotal", 0.0) ?: 0.0
                val name = player.getString("fullName").substringAfter(' ')
                if (team.isPoints) "$name ${formatScore(points)}" else name
            }
            return MatchupSnapshot(
                myName = names[team.teamId].orEmpty(),
                myScore = score(mine),
                oppName = theirs?.let { names[it.getInt("teamId")] } ?: "Bye week",
                oppScore = score(theirs),
                playing = playing,
                toPlay = inState("pre").size,
                updatedAt = now,
            )
        }

        fun formatScore(value: Double): String =
            if (value % 1.0 == 0.0) value.toLong().toString() else "%.1f".format(value)

        private fun JSONArray?.objects(): List<JSONObject> =
            if (this == null) emptyList() else (0 until length()).map(::getJSONObject)
    }
}
