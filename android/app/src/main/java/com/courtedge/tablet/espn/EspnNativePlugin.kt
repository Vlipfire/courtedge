package com.courtedge.tablet.espn

import android.app.Activity
import android.content.Intent
import android.os.Build
import android.view.HapticFeedbackConstants
import androidx.activity.result.ActivityResult
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import java.io.IOException
import java.util.concurrent.TimeUnit
import okhttp3.Call
import okhttp3.Callback
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response

@CapacitorPlugin(name = "EspnNative")
class EspnNativePlugin : Plugin() {
    private lateinit var store: EspnSessionStore

    // Redirects stay off so the session cookie can't be forwarded to another host.
    private val http = OkHttpClient.Builder()
        .followRedirects(false)
        .callTimeout(30, TimeUnit.SECONDS)
        .build()

    // OkHttp may silently resend a request after a connection failure. A lineup change must go out at most once.
    private val writeHttp = http.newBuilder().retryOnConnectionFailure(false).build()

    override fun load() {
        store = EspnSessionStore(context)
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
