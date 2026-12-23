package com.courtedge.tablet.background

import android.Manifest
import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.text.format.DateFormat
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.OutOfQuotaPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import com.courtedge.tablet.MainActivity
import com.courtedge.tablet.R
import com.courtedge.tablet.espn.EspnAuthException
import com.courtedge.tablet.espn.EspnReader
import java.io.IOException
import java.util.Date
import java.util.concurrent.TimeUnit

/**
 * Checks the lineup shortly before the day's first game. WorkManager alone can run very late while the
 * tablet sleeps, so an alarm wakes it at the right time; WorkManager plans the alarms and does the work.
 */
object LineupAlerts {
    const val OPEN = "open"
    private const val CHANNEL = "lineup_alerts"
    private const val NOTIFICATION_ID = 1
    private const val PLAN = "plan_lineup_checks"

    // Android may deliver these alarms several minutes late, so aim early and look again closer to tip-off.
    private val LEAD_MINUTES = listOf(40L, 15L)

    val online: Constraints = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()

    fun sync(context: Context) {
        val work = WorkManager.getInstance(context)
        val prefs = BackgroundPrefs(context)
        if (!prefs.alertsEnabled || prefs.team == null) {
            work.cancelUniqueWork(PLAN)
            LEAD_MINUTES.indices.forEach { alarmManager(context).cancel(alarm(context, it)) }
            NotificationManagerCompat.from(context).cancel(NOTIFICATION_ID)
            prefs.nextCheckAt = 0
            return
        }
        work.enqueueUniquePeriodicWork(
            PLAN,
            ExistingPeriodicWorkPolicy.UPDATE,
            PeriodicWorkRequestBuilder<PlanWorker>(6, TimeUnit.HOURS).setConstraints(online).build(),
        )
        planNow(context)
    }

    fun planNow(context: Context) {
        WorkManager.getInstance(context).enqueueUniqueWork(
            "$PLAN-now",
            ExistingWorkPolicy.REPLACE,
            OneTimeWorkRequestBuilder<PlanWorker>().setConstraints(online).build(),
        )
    }

    fun setAlarms(context: Context, firstTip: Long, now: Long) {
        val times = LEAD_MINUTES.map { firstTip - TimeUnit.MINUTES.toMillis(it) }
        times.forEachIndexed { i, at ->
            if (at > now) alarmManager(context).setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, alarm(context, i))
        }
        BackgroundPrefs(context).nextCheckAt = times.firstOrNull { it > now } ?: 0
    }

    data class Report(val problems: List<String>, val firstTip: Long?)

    /** Reads the current lineup from ESPN and checks it. Blocking. */
    fun check(context: Context, now: Long = System.currentTimeMillis()): Report {
        val team = BackgroundPrefs(context).team ?: return Report(emptyList(), null)
        val reader = EspnReader(context)
        val league = reader.getJson("${team.leagueUrl}?view=mRoster&view=mStatus&view=mSettings")
        val today = league.getJSONObject("status").getInt("latestScoringPeriod")
        val tipOffs = LineupRules.parseSchedule(reader.getJson(team.scheduleUrl))[today].orEmpty()
        if (tipOffs.values.none { it > now }) return Report(emptyList(), null)
        val problems = LineupRules.findProblems(
            LineupRules.parseRoster(league, team.teamId),
            LineupRules.parseActiveSlots(league),
            tipOffs,
            now,
        )
        return Report(problems, tipOffs.values.filter { it > now }.minOrNull())
    }

    fun canNotify(context: Context) = NotificationManagerCompat.from(context).areNotificationsEnabled() &&
        (Build.VERSION.SDK_INT < 33 || ContextCompat.checkSelfPermission(
            context, Manifest.permission.POST_NOTIFICATIONS,
        ) == PackageManager.PERMISSION_GRANTED)

    fun notifyProblems(context: Context, report: Report) {
        val time = report.firstTip?.let { DateFormat.getTimeFormat(context).format(Date(it)) }
        val title = if (time != null) "Fix your lineup before $time" else "Fix your lineup"
        notify(context, title, report.problems, "lineup-fix")
    }

    fun notifySignIn(context: Context) =
        notify(context, "Can't check your lineup", listOf("Open CourtEdge and sign in to ESPN again"), "account")

    @Suppress("MissingPermission") // canNotify checks it
    private fun notify(context: Context, title: String, lines: List<String>, target: String) {
        if (!canNotify(context)) return
        context.getSystemService(NotificationManager::class.java).createNotificationChannel(
            NotificationChannel(CHANNEL, "Lineup alerts", NotificationManager.IMPORTANCE_HIGH).apply {
                description = "Warns you before the first game if your lineup has a problem"
            },
        )
        val notification = NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(title)
            .setContentText(lines.first())
            .setStyle(NotificationCompat.BigTextStyle().bigText(lines.joinToString("\n")))
            .setContentIntent(openApp(context, target))
            .setAutoCancel(true)
            .build()
        NotificationManagerCompat.from(context).notify(NOTIFICATION_ID, notification)
    }

    fun clear(context: Context) = NotificationManagerCompat.from(context).cancel(NOTIFICATION_ID)

    fun openApp(context: Context, target: String): PendingIntent = PendingIntent.getActivity(
        context,
        target.hashCode(),
        Intent(context, MainActivity::class.java).putExtra(OPEN, target)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )

    private fun alarmManager(context: Context) = context.getSystemService(AlarmManager::class.java)

    private fun alarm(context: Context, index: Int): PendingIntent = PendingIntent.getBroadcast(
        context,
        index,
        Intent(context, LineupAlarmReceiver::class.java),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
}

/** Finds the next first tip-off and sets the alarms for it. */
class PlanWorker(context: Context, params: WorkerParameters) : Worker(context, params) {
    override fun doWork(): Result {
        val prefs = BackgroundPrefs(applicationContext)
        val team = prefs.team ?: return Result.success()
        if (!prefs.alertsEnabled) return Result.success()
        return try {
            val schedule = LineupRules.parseSchedule(EspnReader(applicationContext).getJson(team.scheduleUrl))
            val now = System.currentTimeMillis()
            LineupRules.nextFirstTip(schedule, now)?.let { LineupAlerts.setAlarms(applicationContext, it, now) }
            Result.success()
        } catch (e: IOException) {
            Result.retry()
        }
    }
}

class CheckWorker(context: Context, params: WorkerParameters) : Worker(context, params) {
    override fun doWork(): Result {
        val prefs = BackgroundPrefs(applicationContext)
        if (!prefs.alertsEnabled) return Result.success()
        try {
            val report = LineupAlerts.check(applicationContext)
            val key = "${report.firstTip}:${report.problems}"
            if (report.problems.isEmpty()) {
                LineupAlerts.clear(applicationContext)
            } else if (key != prefs.lastAlert) {
                LineupAlerts.notifyProblems(applicationContext, report)
                prefs.lastAlert = key
            }
        } catch (e: EspnAuthException) {
            LineupAlerts.notifySignIn(applicationContext)
        } catch (e: IOException) {
            if (runAttemptCount < 3) return Result.retry()
        }
        LineupAlerts.planNow(applicationContext)
        return Result.success()
    }
}

class LineupAlarmReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val request = OneTimeWorkRequestBuilder<CheckWorker>().setConstraints(LineupAlerts.online).apply {
            if (Build.VERSION.SDK_INT >= 31) setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST)
        }.build()
        WorkManager.getInstance(context).enqueueUniqueWork("check_lineup", ExistingWorkPolicy.REPLACE, request)
    }
}

/** Alarms don't survive a restart or an app update. */
class RestartReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == Intent.ACTION_BOOT_COMPLETED || intent.action == Intent.ACTION_MY_PACKAGE_REPLACED) {
            LineupAlerts.sync(context)
        }
    }
}
