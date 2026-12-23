package com.courtedge.tablet.background

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class BackgroundRulesTest {
    private val now = 1_000L
    private val tips = mapOf(1 to 2_000L, 2 to 2_000L, 3 to 500L)
    private val slots = listOf(0, 11) // PG, UT

    private fun player(
        name: String, slot: Int, team: Int = 1, eligible: Set<Int> = setOf(0, 11, 12),
        injury: String = "ACTIVE", locked: Boolean = false,
    ) = RosterPlayer(name, slot, eligible, team, injury, locked)

    private fun problems(vararg players: RosterPlayer) = LineupRules.findProblems(players.toList(), slots, tips, now)

    @Test fun staysQuietWhenNothingCanImprove() {
        assertEquals(emptyList<String>(), problems(player("A", 0), player("B", 11), player("C", 12)))
        assertEquals(emptyList<String>(), problems(player("A", 0), player("B", 11), player("Off", 12, team = 9)))
        assertEquals(emptyList<String>(), problems(player("A", 0), player("B", 11), player("Hurt", 12, injury = "OUT")))
    }

    @Test fun reportsEmptySpotsAndOutStarters() {
        assertEquals(listOf("1 starting spot is empty"), problems(player("A", 0)))
        assertEquals(listOf("B is out but in your lineup"), problems(player("A", 0), player("B", 11, injury = "OUT")))
    }

    @Test fun findsABenchedPlayerWhoCouldStart() {
        assertEquals(listOf("C is playing but on your bench"),
            problems(player("A", 0), player("Off", 11, team = 9), player("C", 12)))
    }

    @Test fun findsOneWhoFitsOnlyIfAnotherStarterMoves() {
        // C can only play PG; A has to slide from PG to UT.
        assertEquals(listOf("C is playing but on your bench"),
            problems(player("A", 0), player("Off", 11, team = 9), player("C", 12, eligible = setOf(0, 12))))
    }

    @Test fun ignoresLockedPlayersAndTheirSpots() {
        assertEquals(emptyList<String>(), problems(player("A", 0), player("Off", 11, team = 9, locked = true), player("C", 12)))
        assertEquals(emptyList<String>(), problems(player("A", 0), player("Off", 11, team = 9), player("Tipped", 12, team = 3)))
    }

    @Test fun picksTheNextDayWhoseFirstGameHasNotStarted() {
        val schedule = LineupRules.parseSchedule(JSONObject("""{"settings":{"proTeams":[
            {"id":1,"proGamesByScoringPeriod":{"64":[{"date":500}],"65":[{"date":5000}]}},
            {"id":2,"proGamesByScoringPeriod":{"64":[{"date":2000}],"65":[{"date":4000}]}},{"id":0}]}}"""))
        assertEquals(4000L, LineupRules.nextFirstTip(schedule, now))
        assertNull(LineupRules.nextFirstTip(schedule, 9000))
    }

    private val league = JSONObject("""{"status":{"currentMatchupPeriod":10,"latestScoringPeriod":64},
        "teams":[{"id":5,"name":"Mine"},{"id":6,"name":"Theirs"}],
        "schedule":[{"matchupPeriodId":9,"home":{"teamId":5}},{"matchupPeriodId":10,
          "home":{"teamId":6,"totalPointsLive":80.5},
          "away":{"teamId":5,"totalPointsLive":100,"rosterForCurrentScoringPeriod":{"entries":[
            {"lineupSlotId":0,"playerPoolEntry":{"player":{"fullName":"Jo Van Live","proTeamId":1,"stats":[
              {"scoringPeriodId":64,"statSourceId":0,"statSplitTypeId":5,"appliedTotal":12.5}]}}},
            {"lineupSlotId":11,"playerPoolEntry":{"player":{"fullName":"Al Later","proTeamId":2}}},
            {"lineupSlotId":12,"playerPoolEntry":{"player":{"fullName":"Bo Bench","proTeamId":1}}}]}}}]}""")
    private val scoreboard = JSONObject("""{"events":[
        {"status":{"type":{"state":"in"}},"competitions":[{"competitors":[{"team":{"id":"1"}},{"team":{"id":"8"}}]}]},
        {"status":{"type":{"state":"pre"}},"competitions":[{"competitors":[{"team":{"id":"2"}},{"team":{"id":"9"}}]}]}]}""")

    @Test fun widgetShowsScoresAndOnlyStarters() {
        val s = MatchupSnapshot.parse(league, scoreboard, TeamConfig(1, 2027, 5, true), now)!!
        assertEquals("Mine 100.0 Theirs 80.5", "${s.myName} ${s.myScore} ${s.oppName} ${s.oppScore}")
        assertEquals(listOf("Van Live 12.5"), s.playing)
        assertEquals(1, s.toPlay)
        assertEquals(s, MatchupSnapshot.fromJson(s.toJson()))
        assertTrue(MatchupSnapshot.parse(league, scoreboard, TeamConfig(1, 2027, 99, true), now) == null)
    }
}
