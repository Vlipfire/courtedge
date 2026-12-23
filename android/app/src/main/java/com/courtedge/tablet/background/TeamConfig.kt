package com.courtedge.tablet.background

import android.content.Context

/** The signed-in user's league and team, saved so alerts and the widget work while the app is closed. */
data class TeamConfig(val leagueId: Long, val seasonId: Int, val teamId: Int, val isPoints: Boolean) {
    private val season get() = "https://lm-api-reads.fantasy.espn.com/apis/v3/games/fba/seasons/$seasonId"
    val leagueUrl get() = "$season/segments/0/leagues/$leagueId"
    val scheduleUrl get() = "$season?view=proTeamSchedules_wl"
}

class BackgroundPrefs(context: Context) {
    private val prefs = context.applicationContext.getSharedPreferences("background", Context.MODE_PRIVATE)

    var team: TeamConfig?
        get() = if (!prefs.contains("teamId")) null else TeamConfig(
            prefs.getLong("leagueId", 0),
            prefs.getInt("seasonId", 0),
            prefs.getInt("teamId", 0),
            prefs.getBoolean("isPoints", true),
        )
        set(value) {
            prefs.edit().apply {
                if (value == null) {
                    clear()
                } else {
                    putLong("leagueId", value.leagueId)
                    putInt("seasonId", value.seasonId)
                    putInt("teamId", value.teamId)
                    putBoolean("isPoints", value.isPoints)
                }
            }.apply()
        }

    var alertsEnabled: Boolean
        get() = prefs.getBoolean("alerts", false)
        set(value) = prefs.edit().putBoolean("alerts", value).apply()

    var nextCheckAt: Long
        get() = prefs.getLong("nextCheckAt", 0)
        set(value) = prefs.edit().putLong("nextCheckAt", value).apply()

    /** What was last notified, so an unchanged problem isn't repeated. */
    var lastAlert: String?
        get() = prefs.getString("lastAlert", null)
        set(value) = prefs.edit().putString("lastAlert", value).apply()

    var widget: String?
        get() = prefs.getString("widget", null)
        set(value) = prefs.edit().putString("widget", value).apply()
}
