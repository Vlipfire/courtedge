package com.courtedge.tablet.espn

import android.annotation.SuppressLint
import android.app.AlertDialog
import android.graphics.Bitmap
import android.graphics.Color
import android.os.Bundle
import android.text.InputType
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.WebResourceRequest
import android.webkit.WebStorage
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.addCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

/** Shows ESPN's own sign-in page and saves the session cookies once ESPN sets them. */
class EspnLoginActivity : AppCompatActivity() {
    private lateinit var web: WebView
    private lateinit var address: TextView
    private var finished = false

    private val checkForSession = object : Runnable {
        override fun run() {
            if (finished) return
            val session = EspnSession.fromCookieString(CookieManager.getInstance().getCookie(START_URL))
            if (session != null) complete(session) else web.postDelayed(this, 1000)
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Keeps the password screen out of screenshots and the recent-apps preview.
        window.setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE)

        address = TextView(this).apply {
            setTextColor(Color.WHITE)
            textSize = 14f
        }
        web = WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) =
                    request.url.scheme != "https"

                override fun onPageStarted(view: WebView, url: String, favicon: Bitmap?) {
                    address.text = android.net.Uri.parse(url).host.orEmpty()
                }
            }
        }

        val pad = (12 * resources.displayMetrics.density).toInt()
        val bar = LinearLayout(this).apply {
            setPadding(pad, 0, pad, 0)
            gravity = android.view.Gravity.CENTER_VERTICAL
            addView(barButton("Cancel") { finish() })
            addView(address, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply {
                marginStart = pad
            })
            addView(barButton("Enter cookies") { showManualEntry() })
        }
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.parseColor("#0B0F17"))
            addView(bar)
            addView(web, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f))
        }
        ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
            val i = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or
                    WindowInsetsCompat.Type.ime(),
            )
            v.setPadding(i.left, i.top, i.right, i.bottom)
            WindowInsetsCompat.CONSUMED
        }
        setContentView(root)

        onBackPressedDispatcher.addCallback(this) { if (web.canGoBack()) web.goBack() else finish() }

        // Start clean so an old session can't be picked up in place of the new one.
        val cookies = CookieManager.getInstance()
        cookies.removeAllCookies {
            if (isDestroyed) return@removeAllCookies
            cookies.setAcceptCookie(true)
            cookies.setAcceptThirdPartyCookies(web, true) // ESPN's sign-in form is a Disney-hosted frame
            web.loadUrl(START_URL)
            web.postDelayed(checkForSession, 1000)
        }
    }

    override fun onDestroy() {
        finished = true
        web.removeCallbacks(checkForSession)
        web.destroy()
        super.onDestroy()
    }

    private fun complete(session: EspnSession) {
        finished = true
        EspnSessionStore(this).save(session)
        clearWebSession() // the encrypted copy is now the only one
        setResult(RESULT_OK)
        finish()
    }

    /** Fallback for accounts whose sign-in doesn't work in a WebView. Typed here so JavaScript never sees it. */
    private fun showManualEntry() {
        fun field(label: String) = EditText(this).apply {
            hint = label
            setSingleLine()
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
        }
        val s2 = field("espn_s2")
        val swid = field("SWID")
        val pad = (20 * resources.displayMetrics.density).toInt()
        val form = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(pad, pad / 2, pad, 0)
            addView(s2)
            addView(swid)
        }
        val dialog = AlertDialog.Builder(this)
            .setTitle("Enter ESPN cookies")
            .setMessage("Copy espn_s2 and SWID from a browser where you're signed in to ESPN.")
            .setView(form)
            .setNegativeButton("Cancel", null)
            .setPositiveButton("Save", null)
            .create()
        dialog.window?.setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE)
        dialog.show()
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
            val session = EspnSession.of(s2.text.toString(), swid.text.toString())
            if (session == null) {
                swid.error = "Those values don't look right. Check both."
            } else {
                dialog.dismiss()
                complete(session)
            }
        }
    }

    private fun barButton(label: String, onClick: () -> Unit) =
        Button(this, null, android.R.attr.borderlessButtonStyle).apply {
            text = label
            isAllCaps = false
            setTextColor(Color.parseColor("#FDBA74"))
            setOnClickListener { onClick() }
        }

    companion object {
        private const val START_URL = "https://fantasy.espn.com/basketball/"

        /** Only ESPN/Disney storage: the CourtEdge web app shares this WebView profile and keeps its data there. */
        private val LOGIN_ORIGINS = listOf(
            "https://fantasy.espn.com",
            "https://www.espn.com",
            "https://cdn.registerdisney.go.com",
            "https://registerdisney.go.com",
        )

        fun clearWebSession() {
            CookieManager.getInstance().apply {
                removeAllCookies(null)
                flush()
            }
            LOGIN_ORIGINS.forEach { WebStorage.getInstance().deleteOrigin(it) }
        }
    }
}
