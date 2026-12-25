package app.nova.mobile

import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import android.Manifest
import android.app.Activity
import android.app.PictureInPictureParams
import android.util.Rational
import android.content.Intent
import android.content.pm.ActivityInfo
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.Rect
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.speech.RecognizerIntent
import android.util.Base64
import android.view.MotionEvent
import android.view.View
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.WindowManager
import android.webkit.WebChromeClient
import android.webkit.PermissionRequest
import android.webkit.ServiceWorkerClient
import android.webkit.ServiceWorkerController
import android.webkit.WebMessage
import android.webkit.WebMessagePort
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.FileNotFoundException
import java.util.concurrent.Executors
import org.json.JSONObject

class MainActivity : Activity() {
    private lateinit var root: FrameLayout
    private lateinit var browser: WebView
    private val catalog = CatalogGateway()
    private val lan = LanTransport()
    private val syncThread = Executors.newSingleThreadExecutor()
    private var syncPort: WebMessagePort? = null
    private var openUpdatesPending = false
    private var verifyingInstall = false
    private var themeMode = "system"
    private val avatarThread = Executors.newSingleThreadExecutor()
    private val updateListener: (UpdateStatus) -> Unit = { update ->
        runOnUiThread { sendUpdateMessage("update-status", update.json()) }
    }
    private var cameraRequest: PermissionRequest? = null
    private lateinit var playerAdBlock: Lazy<PlayerAdBlock>
    private var watching = false
    private var safeArea = Rect()
    private var orientationBeforePlayback: Int? = null
    private var fullscreenView: View? = null
    private var fullscreenCallback: WebChromeClient.CustomViewCallback? = null

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        configureEdgeToEdge()
        themeMode = getSharedPreferences("nova.appearance", MODE_PRIVATE).getString("theme", "system") ?: "system"
        val applicationAssets = application.assets
        val adFilter = lazy { PlayerAdBlock.bundled(applicationAssets) }
        playerAdBlock = adFilter
        syncThread.execute { adFilter.value }
        ServiceWorkerController.getInstance().setServiceWorkerClient(object : ServiceWorkerClient() {
            override fun shouldInterceptRequest(request: WebResourceRequest) = adFilter.value.intercept(request)
        })
        root = FrameLayout(this)
        browser = WebView(this).apply {
            setBackgroundColor(getColor(R.color.nova_background))
            settings.javaScriptEnabled = true
            if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
                val controls = applicationAssets.open("vibix-controls.js").bufferedReader().use { it.readText() }
                WebViewCompat.addDocumentStartJavaScript(this, controls, setOf("https://*.kinescopecdn.net"))
            }
            settings.domStorageEnabled = true
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            settings.mixedContentMode = android.webkit.WebSettings.MIXED_CONTENT_NEVER_ALLOW
            settings.mediaPlaybackRequiresUserGesture = true
            settings.setSupportMultipleWindows(true)
            webViewClient = MobileClient()
            webChromeClient = object : WebChromeClient() {
                override fun onPermissionRequest(request: PermissionRequest) {
                    if (request.origin.toString().trimEnd('/') != "https://$appHost" ||
                        !request.resources.contentEquals(arrayOf(PermissionRequest.RESOURCE_VIDEO_CAPTURE))) {
                        request.deny()
                    } else if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                        request.grant(request.resources)
                    } else if (cameraRequest == null) {
                        cameraRequest = request
                        requestPermissions(arrayOf(Manifest.permission.CAMERA), 21)
                    } else request.deny()
                }

                override fun onPermissionRequestCanceled(request: PermissionRequest) {
                    if (cameraRequest === request) cameraRequest = null
                }

                override fun onShowCustomView(view: View, callback: CustomViewCallback) {
                    if (fullscreenView != null) { callback.onCustomViewHidden(); return }
                    fullscreenView = view
                    fullscreenCallback = callback
                    if (Build.VERSION.SDK_INT >= 31 && watching && supportsPip()) {
                        view.post {
                            if (view === fullscreenView && !isFinishing && !isDestroyed) {
                                val bounds = android.graphics.Rect()
                                if (view.getGlobalVisibleRect(bounds)) {
                                    setPictureInPictureParams(PictureInPictureParams.Builder()
                                        .setAspectRatio(Rational(16, 9)).setSourceRectHint(bounds)
                                        .setAutoEnterEnabled(true).build())
                                }
                            }
                        }
                    }
                    root.addView(view, FrameLayout.LayoutParams(-1, -1))
                    browser.visibility = View.INVISIBLE
                    updatePlaybackOrientation()
                    showBars(false)
                }
                override fun onHideCustomView() = exitFullscreen()
            }
        }
        root.addView(browser, FrameLayout.LayoutParams(-1, -1))
        root.setOnApplyWindowInsetsListener { _, insets ->
            val area = readSafeArea(insets)
            if (area != safeArea) {
                safeArea = area
                publishSafeArea()
            }
            insets
        }
        setContentView(root)
        updateSystemBarsAppearance()
        openUpdatesPending = intent.action == AndroidUpdates.openAction
        AndroidUpdates.subscribe(updateListener)
        AndroidUpdates.schedule(this)
        browser.loadUrl("https://$appHost$appPage")
    }

    override fun onRequestPermissionsResult(code: Int, permissions: Array<out String>, results: IntArray) {
        super.onRequestPermissionsResult(code, permissions, results)
        if (code == 22) {
            sendUpdateNotificationPermission()
            return
        }
        if (code != 21) return
        val request = cameraRequest ?: return
        cameraRequest = null
        if (results.firstOrNull() == PackageManager.PERMISSION_GRANTED) request.grant(request.resources)
        else request.deny()
    }

    private var cue: android.media.MediaPlayer? = null
    private var cuePlayed = false

    private fun playStartupCue(offset: Int) {
        if (cuePlayed || offset !in 0..500 || isFinishing || isDestroyed) return
        cuePlayed = true
        val audio = getSystemService(android.media.AudioManager::class.java)
        if (audio.ringerMode != android.media.AudioManager.RINGER_MODE_NORMAL || audio.isMusicActive) return
        runCatching {
            cue = android.media.MediaPlayer.create(this, R.raw.nova_start)
            cue?.setOnCompletionListener { it.release(); cue = null }
            cue?.seekTo(offset)
            cue?.start()
        }.onFailure { cue?.release(); cue = null }
    }

    private fun openSyncPort(view: WebView) {
        syncPort?.close()
        val ports = view.createWebMessageChannel()
        val port = ports[0]
        syncPort = port
        port.setWebMessageCallback(object : WebMessagePort.WebMessageCallback() {
            override fun onMessage(sender: WebMessagePort, message: WebMessage) {
                val data = message.data ?: return
                if (data.length > LanTransport.maxBytes * 2 || sender !== syncPort) return
                if (data.startsWith("startup-cue:")) {
                    data.substringAfter(':').toIntOrNull()?.let { playStartupCue(it) }
                    return
                }
                when (data) {
                    "update-status" -> {
                        sendUpdateMessage("update-status", AndroidUpdates.current(this@MainActivity).json())
                        sendUpdateNotificationPermission()
                        return
                    }
                    "selection-feedback" -> {
                        browser.performHapticFeedback(android.view.HapticFeedbackConstants.CLOCK_TICK)
                        return
                    }
                    "update-check" -> { AndroidUpdates.check(this@MainActivity, manual = true); return }
                    "update-install" -> { installUpdate(); return }
                    "update-notifications" -> { enableUpdateNotifications(); return }
                    "voice-search-ru", "voice-search-en" -> {
                        startVoiceSearch(if (data.endsWith("-en")) "en-US" else "ru-RU")
                        return
                    }
                    "tv-import" -> {
                        runCatching {
                            startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                                addCategory(Intent.CATEGORY_OPENABLE)
                                type = "*/*"
                            }, 65)
                        }.onFailure { sendUpdateMessage("tv-error") }
                        return
                    }
                    "profile-pick-avatar" -> { pickAvatar(); return }
                    "theme-light", "theme-dark", "theme-system" -> {
                        themeMode = data.removePrefix("theme-")
                        getSharedPreferences("nova.appearance", MODE_PRIVATE).edit().putString("theme", themeMode).apply()
                        updateSystemBarsAppearance()
                        return
                    }
                }
                syncThread.execute {
                    val reply = runCatching { lan.execute(data) }.getOrNull() ?: return@execute
                    runOnUiThread { if (syncPort === sender) sender.postMessage(WebMessage(reply)) }
                }
            }
        })
        view.postWebMessage(WebMessage("nova-sync-port", arrayOf(ports[1])), Uri.parse("https://$appHost"))
        sendUpdateMessage("update-status", AndroidUpdates.current(this).json())
        sendUpdateNotificationPermission()
        showUpdatesIfRequested()
    }

    private fun sendUpdateMessage(event: String, data: JSONObject? = null) {
        val message = JSONObject().put("event", event).put("data", data)
        runCatching { syncPort?.postMessage(WebMessage(message.toString())) }
    }

    private fun showUpdatesIfRequested() {
        if (!openUpdatesPending || syncPort == null) return
        openUpdatesPending = false
        sendUpdateMessage("open-updates")
    }

    private fun deliverConfirmation() {
        val uri = intent.data ?: return
        if (intent.action != Intent.ACTION_VIEW || uri.scheme != "nova-kadr" ||
            uri.authority != "auth" || uri.path != "/confirmed") return
        if (browser.url?.substringBefore('#') != "https://$appHost$appPage") return
        val code = uri.getQueryParameter("code").orEmpty()
        if (code.isNotEmpty() && !code.matches(Regex("[a-zA-Z0-9_-]{20,160}"))) return
        intent.data = null
        browser.evaluateJavascript("window.dispatchEvent(new CustomEvent('nova:confirmation',{detail:'$code'}))", null)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        if (syncPort != null) deliverConfirmation()
        if (intent.action == AndroidUpdates.openAction) {
            openUpdatesPending = true
            showUpdatesIfRequested()
        }
    }

    private fun sendUpdateNotificationPermission() {
        val enabled = getSystemService(android.app.NotificationManager::class.java).areNotificationsEnabled()
        sendUpdateMessage("update-notification-permission", JSONObject().put("enabled", enabled))
    }

    private fun enableUpdateNotifications() {
        val settings = getSharedPreferences("nova.updates", MODE_PRIVATE)
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED &&
            (!settings.getBoolean("askedNotifications", false) || shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS))) {
            settings.edit().putBoolean("askedNotifications", true).apply()
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 22)
        } else {
            startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, packageName))
        }
    }

    private fun installUpdate() {
        if (verifyingInstall || AndroidUpdates.current(this).phase != "ready") return
        if (!packageManager.canRequestPackageInstalls()) {
            runCatching {
                startActivityForResult(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:$packageName")), 62)
            }.onFailure { sendUpdateMessage("update-install-error") }
            return
        }
        verifyingInstall = true
        AndroidUpdates.verifyReady(this) { code ->
            runOnUiThread {
                verifyingInstall = false
                if (code == null || isDestroyed || isFinishing) return@runOnUiThread
                val uri = Uri.parse("content://$packageName.updates/update-$code.apk")
                runCatching {
                    startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive")
                        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
                }.onFailure { sendUpdateMessage("update-install-error") }
            }
        }
    }

    @Deprecated("Compatibility with installed application settings")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == 65 && resultCode == RESULT_OK) {
            val uri = data?.data
            if (uri == null || uri.scheme != "content") { sendUpdateMessage("tv-error"); return }
            avatarThread.execute {
                val text = runCatching {
                    val bytes = ByteArray(1024 * 1024 + 1)
                    val length = requireNotNull(contentResolver.openInputStream(uri)).use { input ->
                        var n = 0
                        while (n < bytes.size) {
                            val count = input.read(bytes, n, bytes.size - n)
                            if (count <= 0) break
                            n += count
                        }
                        n
                    }
                    require(length < bytes.size)
                    String(bytes, 0, length, Charsets.UTF_8)
                }.getOrNull()
                runOnUiThread {
                    if (text == null) sendUpdateMessage("tv-error")
                    else sendUpdateMessage("tv-imported", JSONObject().put("text", text))
                }
            }
            return
        }
        if (requestCode == 62 && packageManager.canRequestPackageInstalls()) installUpdate()
        if (requestCode == 63 && resultCode == RESULT_OK) data?.data?.let(::readAvatar)
        if (requestCode == voiceSearchRequest) {
            val query = if (resultCode == RESULT_OK)
                data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()?.trim()?.take(500) else null
            sendUpdateMessage("voice-search-result", JSONObject().put("query", query ?: ""))
        }
    }

    @Suppress("DEPRECATION")
    private fun startVoiceSearch(language: String) {
        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE, language)
            .putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
            .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
        runCatching { startActivityForResult(intent, voiceSearchRequest) }
            .onFailure { sendUpdateMessage("voice-search-unavailable") }
    }

    @Suppress("DEPRECATION")
    private fun pickAvatar() {
        runCatching {
            startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).setType("image/*")
                .addCategory(Intent.CATEGORY_OPENABLE), 63)
        }.onFailure { sendUpdateMessage("profile-avatar-error") }
    }

    private fun readAvatar(uri: Uri) {
        if (uri.scheme != "content") { sendUpdateMessage("profile-avatar-error"); return }
        avatarThread.execute {
            val image = runCatching {
                val data = contentResolver.openInputStream(uri)?.use { input ->
                    val output = ByteArrayOutputStream()
                    val buffer = ByteArray(16384)
                    while (true) {
                        val count = input.read(buffer)
                        if (count < 0) break
                        require(output.size() + count <= 12 * 1024 * 1024)
                        output.write(buffer, 0, count)
                    }
                    output.toByteArray()
                } ?: error("No image data")
                val options = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                BitmapFactory.decodeByteArray(data, 0, data.size, options)
                val longest = maxOf(options.outWidth, options.outHeight)
                require(options.outWidth in 1..16000 && options.outHeight in 1..16000)
                options.inJustDecodeBounds = false
                options.inSampleSize = Integer.highestOneBit(maxOf(1, longest / 224))
                val decoded = BitmapFactory.decodeByteArray(data, 0, data.size, options) ?: error("Image decode failed")
                try {
                    val scale = minOf(1f, 224f / maxOf(decoded.width, decoded.height))
                    val resized = Bitmap.createScaledBitmap(decoded, maxOf(1, (decoded.width * scale).toInt()),
                        maxOf(1, (decoded.height * scale).toInt()), true)
                    try {
                        val image = ByteArrayOutputStream()
                        check(resized.compress(Bitmap.CompressFormat.PNG, 100, image))
                        "data:image/png;base64," + Base64.encodeToString(image.toByteArray(), Base64.NO_WRAP)
                    } finally { if (resized !== decoded) resized.recycle() }
                } finally { decoded.recycle() }
            }.getOrNull()
            runOnUiThread {
                if (image != null) sendUpdateMessage("profile-avatar", JSONObject().put("value", image))
                else sendUpdateMessage("profile-avatar-error")
            }
        }
    }

    @Suppress("DEPRECATION")
    private fun configureEdgeToEdge() {
        if (Build.VERSION.SDK_INT >= 30) {
            window.setDecorFitsSystemWindows(false)
        } else {
            val flags = View.SYSTEM_UI_FLAG_LAYOUT_STABLE or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN or
                View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
            window.decorView.systemUiVisibility = window.decorView.systemUiVisibility or flags
        }
        window.statusBarColor = Color.TRANSPARENT
        window.navigationBarColor = Color.TRANSPARENT
        if (Build.VERSION.SDK_INT >= 28) {
            window.attributes = window.attributes.apply {
                layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
            }
        }
    }

    @Suppress("DEPRECATION")
    private fun readSafeArea(insets: WindowInsets): Rect {
        if (Build.VERSION.SDK_INT >= 30) {
            val edges = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout())
            return Rect(edges.left, edges.top, edges.right, edges.bottom)
        }
        val cutout = if (Build.VERSION.SDK_INT >= 28) insets.displayCutout?.let {
            Rect(it.safeInsetLeft, it.safeInsetTop, it.safeInsetRight, it.safeInsetBottom)
        } else null
        // Stable insets exclude the soft keyboard on Android 8 and 9.
        return Rect(
            maxOf(insets.stableInsetLeft, cutout?.left ?: 0),
            maxOf(insets.stableInsetTop, cutout?.top ?: 0),
            maxOf(insets.stableInsetRight, cutout?.right ?: 0),
            maxOf(insets.stableInsetBottom, cutout?.bottom ?: 0)
        )
    }

    private fun publishSafeArea() {
        val page = browser.url?.let(Uri::parse) ?: return
        if (page.scheme != "https" || page.host != appHost || page.path != appPage) return
        val density = resources.displayMetrics.density
        val edges = mapOf("left" to safeArea.left, "top" to safeArea.top, "right" to safeArea.right, "bottom" to safeArea.bottom)
        val updates = edges.entries.joinToString("") { (name, value) ->
            "style.setProperty('--native-safe-$name','${value / density}px');"
        }
        browser.evaluateJavascript("(() => {const style=document.documentElement?.style;if(style){$updates}})()", null)
    }

    @Suppress("DEPRECATION")
    private fun updateSystemBarsAppearance() {
        val playback = watching || fullscreenView != null
        val systemDark = (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
        val light = !playback && (themeMode == "light" || themeMode == "system" && !systemDark)
        root.setBackgroundColor(if (playback) Color.BLACK else if (light) Color.rgb(247, 247, 250) else Color.rgb(16, 16, 20))
        if (Build.VERSION.SDK_INT >= 30) {
            val mask = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS or WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
            window.insetsController?.setSystemBarsAppearance(if (light) mask else 0, mask)
        } else {
            val mask = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
            with(window.decorView) {
                systemUiVisibility = (systemUiVisibility and mask.inv()) or (if (light) mask else 0)
            }
        }
    }

    private fun updatePlaybackOrientation() {
        updateSystemBarsAppearance()
        val compact = resources.configuration.smallestScreenWidthDp in 1..599
        if (fullscreenView != null || (watching && compact)) {
            if (orientationBeforePlayback == null) {
                orientationBeforePlayback = requestedOrientation
                requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
            }
        } else {
            val previous = orientationBeforePlayback ?: return
            orientationBeforePlayback = null
            requestedOrientation = previous
        }
    }

    private fun showBars(visible: Boolean) {
        if (android.os.Build.VERSION.SDK_INT >= 30) {
            val controller = window.insetsController ?: return
            if (visible) controller.show(WindowInsets.Type.systemBars())
            else {
                controller.systemBarsBehavior = WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                controller.hide(WindowInsets.Type.systemBars())
            }
        } else {
            @Suppress("DEPRECATION")
            val flags = View.SYSTEM_UI_FLAG_FULLSCREEN or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
            @Suppress("DEPRECATION")
            with(window.decorView) {
                systemUiVisibility = if (visible) systemUiVisibility and flags.inv() else systemUiVisibility or flags
            }
        }
    }

    private val gestures by lazy { PlayerGestures(this, root) }

    override fun dispatchTouchEvent(event: MotionEvent): Boolean {
        if (watching && fullscreenView != null && !isInPictureInPictureMode && gestures.handle(event) {
            val cancel = MotionEvent.obtain(event)
            cancel.action = MotionEvent.ACTION_CANCEL
            try { super.dispatchTouchEvent(cancel) } finally { cancel.recycle() }
        }) return true
        return super.dispatchTouchEvent(event)
    }

    private fun exitFullscreen(restoreOrientation: Boolean = true) {
        val view = fullscreenView ?: return
        gestures.clear()
        root.removeView(view)
        fullscreenView = null
        if (Build.VERSION.SDK_INT >= 31 && !isFinishing && !isDestroyed && supportsPip()) {
            setPictureInPictureParams(PictureInPictureParams.Builder().setAutoEnterEnabled(false).build())
        }
        browser.visibility = View.VISIBLE
        showBars(true)
        if (restoreOrientation) updatePlaybackOrientation()
        val callback = fullscreenCallback
        fullscreenCallback = null
        callback?.onCustomViewHidden()
    }

    @Deprecated("Android back dispatch for API 26 and later")
    override fun onBackPressed() {
        if (fullscreenView != null) exitFullscreen()
        else if (browser.canGoBack()) browser.goBack()
        else finish()
    }

    private fun supportsPip() = packageManager.hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)

    override fun onUserLeaveHint() {
        super.onUserLeaveHint()
        if (!watching || fullscreenView == null || isInPictureInPictureMode || isFinishing ||
            Build.VERSION.SDK_INT >= 31 || !supportsPip()) return
        val params = PictureInPictureParams.Builder().setAspectRatio(Rational(16, 9)).build()
        // The user can disable PiP for this app in system settings.
        try { enterPictureInPictureMode(params) } catch (_: IllegalStateException) { }
    }

    override fun onPause() {
        cue?.release()
        cue = null
        if (fullscreenView == null && !isInPictureInPictureMode) browser.onPause()
        super.onPause()
    }

    override fun onStop() {
        browser.onPause()
        super.onStop()
    }

    override fun onPictureInPictureModeChanged(active: Boolean, config: Configuration) {
        super.onPictureInPictureModeChanged(active, config)
        if (active) { gestures.clear(); browser.onResume() }
    }
    override fun onResume() {
        super.onResume()
        browser.onResume()
        AndroidUpdates.check(this)
        sendUpdateNotificationPermission()
    }
    override fun onDestroy() {
        exitFullscreen(restoreOrientation = false)
        AndroidUpdates.unsubscribe(updateListener)
        syncPort?.close()
        syncPort = null
        syncThread.shutdownNow()
        avatarThread.shutdownNow()
        root.removeView(browser)
        browser.destroy()
        super.onDestroy()
    }

    private inner class MobileClient : WebViewClient() {
        override fun onPageFinished(view: WebView, url: String) {
            publishSafeArea()
            if (url == "https://$appHost$appPage") {
                openSyncPort(view)
                deliverConfirmation()
            }
        }

        override fun doUpdateVisitedHistory(view: WebView, url: String, isReload: Boolean) {
            watching = Uri.parse(url).let {
                it.scheme == "https" && it.host == appHost && it.path == appPage && it.fragment == "watch"
            }
            updatePlaybackOrientation()
        }

        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            val url = request.url
            if (!request.isForMainFrame) return url.scheme != "https" || url.host == appHost || playerAdBlock.value.blocks(request)
            if (url.scheme == "https" && url.host == appHost && url.path == appPage) return false
            if (!watching && url.scheme == "https" && request.hasGesture()) {
                runCatching { startActivity(Intent(Intent.ACTION_VIEW, url)) }
            }
            return true
        }

        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
            val url = request.url
            if (url.host != appHost || url.scheme != "https") return playerAdBlock.value.intercept(request)
            if (request.method != "GET") return response(405)
            if (url.path?.startsWith("/mobile-api/") == true) return catalog.route(url)
            val asset = url.path?.removePrefix("/app/") ?: return response(404)
            if (url.path?.startsWith("/app/") != true || !asset.matches(Regex("[\\w./-]+")) ||
                asset.split('/').any { it == ".." || it.isEmpty() }) return response(404)
            val type = when (asset.substringAfterLast('.')) {
                "json" -> if (asset in setOf("vibix-catalog/films.json", "vibix-catalog/series.json")) "application/json" else return response(404)
                "html" -> "text/html"; "js" -> "text/javascript"; "css" -> "text/css"
                "woff2" -> "font/woff2"; "png" -> "image/png"; "svg" -> "image/svg+xml"
                else -> return response(404)
            }
            return try { WebResourceResponse(type, if (type.startsWith("text/")) "UTF-8" else null, assets.open(asset)) }
            catch (_: FileNotFoundException) { response(404) }
        }
    }
}

private const val voiceSearchRequest = 64
private const val appHost = "appassets.androidplatform.net"
private const val appPage = "/app/index.html"

internal fun response(code: Int, data: String = "") = WebResourceResponse(
    "application/json", "UTF-8", code,
    when (code) { 200 -> "OK"; 400 -> "Bad Request"; 404 -> "Not Found"; 405 -> "Method Not Allowed"; else -> "Bad Gateway" },
    mapOf("Cache-Control" to "no-store", "X-Content-Type-Options" to "nosniff"),
    ByteArrayInputStream(data.toByteArray(Charsets.UTF_8))
)
