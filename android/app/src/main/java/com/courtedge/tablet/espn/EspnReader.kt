package com.courtedge.tablet.espn

import android.content.Context
import java.io.IOException
import java.util.concurrent.TimeUnit
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONException
import org.json.JSONObject

class EspnAuthException : IOException("ESPN sign-in needed")

/** Read-only ESPN access for background work, under the same request policy as the web layer. */
class EspnReader(context: Context) {
    private val store = EspnSessionStore(context)

    fun getJson(url: String): JSONObject {
        val session = store.load()
        val approved = EspnRequestPolicy.check(url, "GET", null, session?.swid)
            ?: throw IllegalArgumentException("Request not allowed")
        val request = Request.Builder().url(url).apply {
            if (approved.attachSession && session != null) header("Cookie", session.cookieHeader)
        }.build()
        http.newCall(request).execute().use { response ->
            if (response.code == 401 || response.code == 403) throw EspnAuthException()
            if (!response.isSuccessful) throw IOException("HTTP ${response.code}")
            try {
                return JSONObject(response.body.string())
            } catch (e: JSONException) {
                throw IOException("Unexpected response", e)
            }
        }
    }

    companion object {
        // Redirects stay off so the session cookie can't be forwarded to another host.
        val http: OkHttpClient = OkHttpClient.Builder()
            .followRedirects(false)
            .callTimeout(30, TimeUnit.SECONDS)
            .build()
    }
}
