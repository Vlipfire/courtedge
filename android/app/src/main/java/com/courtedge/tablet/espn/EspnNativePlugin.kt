package com.courtedge.tablet.espn

import android.Manifest
import android.app.Activity
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Intent
import android.os.Build
import android.view.HapticFeedbackConstants
import androidx.activity.result.ActivityResult
import com.courtedge.tablet.background.BackgroundPrefs
import com.courtedge.tablet.background.LineupAlerts
import com.courtedge.tablet.background.MatchupWidget
import com.courtedge.tablet.background.TeamConfig
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import java.io.IOException
import okhttp3.Call
import okhttp3.Callback
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response

@CapacitorPlugin(
    name = "EspnNative",
    permissions = [Permission(alias = "notifications", strings = [Manifest.permission.POST_NOTIFICATIONS])],
)
class EspnNativePlugin : Plugin() {
    private lateinit var store: EspnSessionStore

    private val http = EspnReader.http

    // OkHttp may silently resend a request after a connection failure. A lineup change must go out at most once.
    private val writeHttp = http.newBuilder().retryOnConnectionFailure(false).build()

    override fun load() {
        store = EspnSessionStore(context)
        announceTarget(activity.intent)
    }

    override fun handleOnNewIntent(intent: Intent) {
        super.handleOnNewIntent(intent)
        announceTarget(intent)
    }

    override fun handleOnPause() {
        super.handleOnPause()
        MatchupWidget.refresh(context)
    }

    /** Passes on what a tapped notification or widget wanted to open, once. */
    private fun announceTarget(intent: Intent?) {
        val target = intent?.getStringExtra(LineupAlerts.OPEN) ?: return
        intent.removeExtra(LineupAlerts.OPEN)
        // Reopening from the recent-apps screen replays the original intent.
        if (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return
        notifyListeners("openTarget", JSObject().put("target", target), true)
    }

    @PluginMethod
    fun getAuthStatus(call: PluginCall) = call.resolve(status())

    @PluginMethod
    fun login(call: PluginCall) {
        startActivityForResult(call, Intent(context, EspnLoginActivity::class.java), "onLoginClosed")
    }

    @ActivityCallback
    private fun onLoginClosed(call: PluginCall?, result: ActivityResult) {
        call?.resolve(status())
    }

    @PluginMethod
    fun logout(call: PluginCall) {
        store.clear()
        BackgroundPrefs(context).team = null
        LineupAlerts.sync(context)
        MatchupWidget.draw(context)
        activity.runOnUiThread {
            EspnLoginActivity.clearWebSession()
            call.resolve(status())
        }
    }

    /** Tells the web layer which of the league's own member IDs is the user, without handing over a cookie. */
    @PluginMethod
    fun matchMember(call: PluginCall) {
        val swid = store.load()?.swid
        val match = call.getArray("candidates")?.toList<Any>()?.map { it.toString() }
            ?.firstOrNull { it.equals(swid, ignoreCase = true) }
        call.resolve(JSObject().apply { if (match != null) put("memberId", match) })
    }

    @PluginMethod
    fun request(pluginCall: PluginCall) {
        val url = pluginCall.getString("url").orEmpty()
        val method = pluginCall.getString("method", "GET").orEmpty()
        val body = pluginCall.getString("body")
        val session = store.load()
        val approved = EspnRequestPolicy.check(url, method, body, session?.swid)
            ?: return pluginCall.reject("Request not allowed", "NOT_ALLOWED")
        val request = try {
            Request.Builder().url(url).apply {
                val headers = pluginCall.getObject("headers") ?: JSObject()
                for (name in headers.keys()) {
                    if (EspnRequestPolicy.headerAllowed(name)) header(name, headers.getString(name).orEmpty())
                }
                if (approved.attachSession && session != null) header("Cookie", session.cookieHeader)
                if (approved.isWrite) post(body!!.toRequestBody("application/json".toMediaType()))
            }.build()
        } catch (e: IllegalArgumentException) {
            return pluginCall.reject("Invalid request", "INVALID")
        }

        val client = if (approved.isWrite) writeHttp else http
        client.newCall(request).enqueue(object : Callback {
            override fun onFailure(call: Call, e: IOException) = pluginCall.reject("Network error", "NETWORK")

            override fun onResponse(call: Call, response: Response) {
                try {
                    val text = response.use { it.body.string() }
                    pluginCall.resolve(JSObject().put("status", response.code).put("body", text))
                } catch (e: IOException) {
                    pluginCall.reject("Network error", "NETWORK")
                }
            }
        })
    }

    /** Saves which team alerts and the widget follow. */
    @PluginMethod
    fun setTeam(call: PluginCall) {
        val prefs = BackgroundPrefs(context)
        val team = TeamConfig(
            leagueId = call.getInt("leagueId")?.toLong() ?: return call.reject("Missing leagueId"),
            seasonId = call.getInt("seasonId") ?: return call.reject("Missing seasonId"),
            teamId = call.getInt("teamId") ?: return call.reject("Missing teamId"),
            isPoints = call.getBoolean("isPoints", true) ?: true,
        )
        if (prefs.team != team) {
            prefs.team = team
            prefs.widget = null
            MatchupWidget.draw(context)
            MatchupWidget.refresh(context)
            LineupAlerts.sync(context)
        }
        call.resolve()
    }

    @PluginMethod
    fun getAlertStatus(call: PluginCall) = call.resolve(alertStatus())

    @PluginMethod
    fun setAlerts(call: PluginCall) {
        val enable = call.getBoolean("enabled", false) ?: false
        if (enable && Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") != PermissionState.GRANTED) {
            return requestPermissionForAlias("notifications", call, "onNotificationChoice")
        }
        saveAlerts(call, enable)
    }

    @PermissionCallback
    private fun onNotificationChoice(call: PluginCall) =
        saveAlerts(call, getPermissionState("notifications") == PermissionState.GRANTED)

    private fun saveAlerts(call: PluginCall, enabled: Boolean) {
        BackgroundPrefs(context).alertsEnabled = enabled
        LineupAlerts.sync(context)
        call.resolve(alertStatus())
    }

    private fun alertStatus() = BackgroundPrefs(context).let {
        JSObject().put("enabled", it.alertsEnabled && LineupAlerts.canNotify(context)).put("nextCheckAt", it.nextCheckAt)
    }

    /** Runs the pre-tipoff check now, notifying exactly as the scheduled one would. */
    @PluginMethod
    fun checkLineupNow(call: PluginCall) = execute {
        try {
            val report = LineupAlerts.check(context)
            if (report.problems.isNotEmpty()) LineupAlerts.notifyProblems(context, report)
            call.resolve(
                JSObject().put("problems", JSArray(report.problems)).put("gamesLeft", report.firstTip != null),
            )
        } catch (e: Exception) {
            call.reject("Could not check the lineup", "CHECK_FAILED")
        }
    }

    @PluginMethod
    fun addWidget(call: PluginCall) {
        val manager = AppWidgetManager.getInstance(context)
        val supported = manager.isRequestPinAppWidgetSupported
        if (supported) manager.requestPinAppWidget(ComponentName(context, MatchupWidget::class.java), null, null)
        call.resolve(JSObject().put("supported", supported))
    }

    @PluginMethod
    fun haptic(call: PluginCall) {
        val modern = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
        val effect = when (call.getString("kind")) {
            "confirm" -> if (modern) HapticFeedbackConstants.CONFIRM else HapticFeedbackConstants.VIRTUAL_KEY
            "reject" -> if (modern) HapticFeedbackConstants.REJECT else HapticFeedbackConstants.LONG_PRESS
            else -> HapticFeedbackConstants.CLOCK_TICK
        }
        activity.runOnUiThread { bridge.webView.performHapticFeedback(effect) }
        call.resolve()
    }

    @PluginMethod
    fun saveTextFile(call: PluginCall) {
        val intent = Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType("application/json")
            .putExtra(Intent.EXTRA_TITLE, call.getString("fileName", "courtedge.json"))
        startActivityForResult(call, intent, "onSaveLocationPicked")
    }

    @ActivityCallback
    private fun onSaveLocationPicked(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        val uri = result.data?.data
        if (result.resultCode != Activity.RESULT_OK || uri == null) {
            return call.resolve(JSObject().put("saved", false))
        }
        execute {
            try {
                context.contentResolver.openOutputStream(uri, "wt")!!.use {
                    it.write(call.getString("text").orEmpty().toByteArray())
                }
                call.resolve(JSObject().put("saved", true))
            } catch (e: Exception) {
                call.reject("Could not save the file", "SAVE_FAILED")
            }
        }
    }

    private fun status(): JSObject {
        val signedIn = store.load() != null
        return JSObject().put("signedIn", signedIn).apply { if (signedIn) put("savedAt", store.savedAt) }
    }
}
