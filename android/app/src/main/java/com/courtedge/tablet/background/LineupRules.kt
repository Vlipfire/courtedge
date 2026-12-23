package com.courtedge.tablet.background

import org.json.JSONObject

data class RosterPlayer(
    val name: String,
    val slotId: Int,
    val eligibleSlots: Set<Int>,
    val proTeamId: Int,
    val injuryStatus: String,
    val espnLocked: Boolean,
)

/**
 * The simple lineup check used while the app is closed. The app's own optimizer still decides the
 * actual fix; this only decides whether there is something worth interrupting for.
 */
object LineupRules {
    const val BENCH = 12
    const val IR = 13
    private val OUT = setOf("OUT", "INJURY_RESERVE", "SUSPENSION")

    /** @param tipOffs NBA team ID to today's tip-off time in epoch milliseconds. */
    fun findProblems(
        roster: List<RosterPlayer>,
        activeSlots: List<Int>,
        tipOffs: Map<Int, Long>,
        now: Long,
    ): List<String> {
        fun plays(p: RosterPlayer) = p.proTeamId in tipOffs
        fun locked(p: RosterPlayer) = p.espnLocked || (tipOffs[p.proTeamId] ?: Long.MAX_VALUE) <= now
        fun starts(p: RosterPlayer) = p.slotId != BENCH && p.slotId != IR

        val problems = mutableListOf<String>()
        val starters = roster.filter(::starts)

        val empty = activeSlots.size - starters.size
        if (empty == 1) problems += "1 starting spot is empty"
        if (empty > 1) problems += "$empty starting spots are empty"

        starters.filter { it.injuryStatus in OUT && plays(it) && !locked(it) }
            .forEach { problems += "${it.name} is out but in your lineup" }

        // Could a benched player with a game be fitted in, moving other starters around if needed?
        val open = activeSlots.toMutableList()
        starters.filter(::locked).forEach { open.remove(it.slotId) }
        val useful = roster.filter { it.slotId != IR && plays(it) && !locked(it) && it.injuryStatus !in OUT }
        val holder = arrayOfNulls<RosterPlayer>(open.size)
        fun place(p: RosterPlayer, tried: BooleanArray): Boolean {
            for (i in open.indices) {
                if (tried[i] || open[i] !in p.eligibleSlots) continue
                tried[i] = true
                val current = holder[i]
                if (current == null || place(current, tried)) {
                    holder[i] = p
                    return true
                }
            }
            return false
        }
        useful.filter(::starts).forEach { place(it, BooleanArray(open.size)) }
        useful.filterNot(::starts).filter { place(it, BooleanArray(open.size)) }
            .forEach { problems += "${it.name} is playing but on your bench" }
        return problems
    }

    fun parseRoster(league: JSONObject, teamId: Int): List<RosterPlayer> {
        val teams = league.getJSONArray("teams")
        val team = (0 until teams.length()).map(teams::getJSONObject).first { it.getInt("id") == teamId }
        val entries = team.getJSONObject("roster").getJSONArray("entries")
        return (0 until entries.length()).map { i ->
            val entry = entries.getJSONObject(i)
            val pool = entry.getJSONObject("playerPoolEntry")
            val player = pool.getJSONObject("player")
            val slots = player.getJSONArray("eligibleSlots")
            RosterPlayer(
                name = player.getString("fullName"),
                slotId = entry.getInt("lineupSlotId"),
                eligibleSlots = (0 until slots.length()).map(slots::getInt).toSet(),
                proTeamId = player.optInt("proTeamId"),
                injuryStatus = player.optString("injuryStatus", "ACTIVE"),
                espnLocked = pool.optBoolean("lineupLocked"),
            )
        }
    }

    fun parseActiveSlots(league: JSONObject): List<Int> {
        val counts = league.getJSONObject("settings").getJSONObject("rosterSettings").getJSONObject("lineupSlotCounts")
        return (0 until BENCH).flatMap { slot -> List(counts.optInt(slot.toString())) { slot } }
    }

    /** Scoring period to (NBA team to tip-off). */
    fun parseSchedule(schedule: JSONObject): Map<Int, Map<Int, Long>> {
        val result = sortedMapOf<Int, MutableMap<Int, Long>>()
        val teams = schedule.getJSONObject("settings").getJSONArray("proTeams")
        for (i in 0 until teams.length()) {
            val team = teams.getJSONObject(i)
            val days = team.optJSONObject("proGamesByScoringPeriod") ?: continue
            for (day in days.keys()) {
                val games = days.getJSONArray(day)
                if (games.length() == 0) continue
                val date = games.getJSONObject(0).optLong("date")
                if (date > 0) result.getOrPut(day.toInt()) { mutableMapOf() }[team.getInt("id")] = date
            }
        }
        return result
    }

    /** The next day whose first game hasn't started. */
    fun nextFirstTip(schedule: Map<Int, Map<Int, Long>>, now: Long): Long? =
        schedule.values.mapNotNull { it.values.minOrNull() }.filter { it > now }.minOrNull()
}
