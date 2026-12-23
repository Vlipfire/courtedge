package com.courtedge.tablet.background

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.text.format.DateFormat
import android.view.View
import android.widget.RemoteViews
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.OutOfQuotaPolicy
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import com.courtedge.tablet.R
import com.courtedge.tablet.espn.EspnReader
import java.io.IOException
import java.util.Date
import java.util.concurrent.TimeUnit
import org.json.JSONException

class MatchupWidget : AppWidgetProvider() {

    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        draw(context)
        refresh(context)
    }

    override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) =
        draw(context)

    override fun onReceive(context: Context, intent: Intent) {
        super.onReceive(context, intent)
        if (intent.action == ACTION_REFRESH) refresh(context)
    }

    companion object {
        private const val ACTION_REFRESH = "com.courtedge.tablet.REFRESH_WIDGET"
        private const val PLAYERS_MIN_HEIGHT_DP = 110

        private fun ids(context: Context) = AppWidgetManager.getInstance(context)
            .getAppWidgetIds(ComponentName(context, MatchupWidget::class.java))

        fun refresh(context: Context) {
            if (ids(context).isEmpty()) return
            val request = OneTimeWorkRequestBuilder<WidgetWorker>().setConstraints(LineupAlerts.online).apply {
                if (Build.VERSION.SDK_INT >= 31) setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST)
            }.build()
            WorkManager.getInstance(context).enqueueUniqueWork("widget", ExistingWorkPolicy.REPLACE, request)
        }

        /** While one of the user's players is on, update faster than the system's 30-minute minimum. */
        fun refreshSoon(context: Context) {
            val request = OneTimeWorkRequestBuilder<WidgetWorker>().setConstraints(LineupAlerts.online)
                .setInitialDelay(10, TimeUnit.MINUTES).build()
            WorkManager.getInstance(context).enqueueUniqueWork("widget_live", ExistingWorkPolicy.APPEND_OR_REPLACE, request)
        }

        fun draw(context: Context) {
            val manager = AppWidgetManager.getInstance(context)
            val prefs = BackgroundPrefs(context)
            val data = prefs.widget?.let {
                try {
                    MatchupSnapshot.fromJson(it)
                } catch (e: JSONException) {
                    null
                }
            }
            for (id in ids(context)) {
                val height = manager.getAppWidgetOptions(id).getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT)
                manager.updateAppWidget(id, render(context, data, prefs.team != null, height >= PLAYERS_MIN_HEIGHT_DP))
            }
        }

        private fun render(context: Context, data: MatchupSnapshot?, signedIn: Boolean, showPlayers: Boolean) =
            RemoteViews(context.packageName, R.layout.widget_matchup).apply {
                setOnClickPendingIntent(R.id.widget_root, LineupAlerts.openApp(context, "live"))
                setOnClickPendingIntent(
                    R.id.widget_refresh,
                    PendingIntent.getBroadcast(
                        context, 0,
                        Intent(context, MatchupWidget::class.java).setAction(ACTION_REFRESH),
                        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
                    ),
                )
                if (data == null) {
                    setViewVisibility(R.id.widget_scores, View.GONE)
                    setViewVisibility(R.id.widget_players, View.GONE)
                    setTextViewText(
                        R.id.widget_status,
                        if (signedIn) "Loading your matchup" else "Open CourtEdge and sign in to ESPN",
                    )
                    return@apply
                }
                setViewVisibility(R.id.widget_scores, View.VISIBLE)
                setTextViewText(R.id.widget_my_name, data.myName)
                setTextViewText(R.id.widget_my_score, MatchupSnapshot.formatScore(data.myScore))
                setTextViewText(R.id.widget_opp_name, data.oppName)
                setTextViewText(R.id.widget_opp_score, MatchupSnapshot.formatScore(data.oppScore))
                setViewVisibility(
                    R.id.widget_players,
                    if (showPlayers && data.playing.isNotEmpty()) View.VISIBLE else View.GONE,
                )
                setTextViewText(R.id.widget_players, data.playing.joinToString("   "))
                val time = DateFormat.getTimeFormat(context).format(Date(data.updatedAt))
                setTextViewText(
                    R.id.widget_status,
                    "${data.playing.size} playing, ${data.toPlay} to play · $time",
                )
            }
    }
}

class WidgetWorker(context: Context, params: WorkerParameters) : Worker(context, params) {
    override fun doWork(): Result {
        val prefs = BackgroundPrefs(applicationContext)
        val team = prefs.team
        if (team == null) {
            MatchupWidget.draw(applicationContext)
            return Result.success()
        }
        return try {
            val reader = EspnReader(applicationContext)
            val league = reader.getJson("${team.leagueUrl}?view=mMatchupScore&view=mLiveScoring&view=mStatus&view=mTeam")
            val scoreboard = reader.getJson("https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard")
            val snapshot = MatchupSnapshot.parse(league, scoreboard, team, System.currentTimeMillis())
            // The user may have signed out while this was running.
            if (prefs.team == team) prefs.widget = snapshot?.toJson()
            MatchupWidget.draw(applicationContext)
            if (snapshot?.playing?.isNotEmpty() == true) MatchupWidget.refreshSoon(applicationContext)
            Result.success()
        } catch (e: IOException) {
            if (runAttemptCount < 3) Result.retry() else Result.success()
        }
    }
}
