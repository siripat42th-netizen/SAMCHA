package com.gangsamcha.thaadao

import android.annotation.SuppressLint
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.ActivityInfo
import android.graphics.Color
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.provider.MediaStore
import android.util.Base64
import android.view.View
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.webkit.WebViewAssetLoader
import java.io.File
import java.io.FileOutputStream
import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.Inet4Address
import java.net.InetAddress
import java.net.NetworkInterface
import java.net.ServerSocket
import java.net.Socket
import java.net.URI
import java.net.URL
import java.net.URLDecoder
import java.nio.charset.StandardCharsets
import java.util.Locale
import kotlin.math.abs
import kotlin.math.asin
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt

class MainActivity : AppCompatActivity(), SensorEventListener {

    private lateinit var webView: WebView
    private lateinit var sensorManager: SensorManager
    @Volatile private var partyHttpServer: ServerSocket? = null
    @Volatile private var partyHttpThread: Thread? = null
    @Volatile private var partyHttpPort: Int = 0
    private var accelSensor: Sensor? = null

    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val uris = WebChromeClient.FileChooserParams.parseResult(result.resultCode, result.data)
        filePathCallback?.onReceiveValue(uris)
        filePathCallback = null
    }

    // Native Forehead Tilt Sensor State (matches TiltController.js)
    @Volatile private var tiltActive = false
    @Volatile private var triggerDeg = 28.0
    @Volatile private var invertAxis = false
    private var baseline: Double? = null
    private val samples = ArrayDeque<Double>()
    private var filtered = 0.0
    private var locked = false
    private var lastTrigMs = 0L
    private var lastNoticeMs = 0L

    private val allowedProxyHosts = setOf(
        "itunes.apple.com",
        "api.deezer.com",
        "th.wikipedia.org",
        "en.wikipedia.org",
        "commons.wikimedia.org",
        "www.wikidata.org"
    )

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        sensorManager = getSystemService(Context.SENSOR_SERVICE) as SensorManager
        startPartyHttpServer()
        accelSensor = sensorManager.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)

        val assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        webView = WebView(this).apply {
            setBackgroundColor(Color.parseColor("#070314"))
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                databaseEnabled = true
                mediaPlaybackRequiresUserGesture = false
                allowFileAccess = true
                allowContentAccess = true
                useWideViewPort = true
                loadWithOverviewMode = true
                cacheMode = WebSettings.LOAD_DEFAULT
                mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            }
            addJavascriptInterface(AndroidBridge(), "AndroidBridge")
            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(
                    view: WebView,
                    request: WebResourceRequest
                ): WebResourceResponse? {
                    return assetLoader.shouldInterceptRequest(request.url)
                }
            }
            webChromeClient = object : WebChromeClient() {
                override fun onShowFileChooser(
                    webView: WebView?,
                    filePathCallback: ValueCallback<Array<Uri>>?,
                    fileChooserParams: FileChooserParams?
                ): Boolean {
                    this@MainActivity.filePathCallback?.onReceiveValue(null)
                    this@MainActivity.filePathCallback = filePathCallback
                    return try {
                        val intent = fileChooserParams?.createIntent() ?: Intent(Intent.ACTION_GET_CONTENT).apply {
                            type = "*/*"
                        }
                        fileChooserLauncher.launch(intent)
                        true
                    } catch (e: Exception) {
                        this@MainActivity.filePathCallback = null
                        false
                    }
                }
            }
        }

        setContentView(webView)
        webView.loadUrl("https://appassets.androidplatform.net/assets/www/index.html")

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                webView.evaluateJavascript("(typeof window.onNativeBack === 'function') ? !!window.onNativeBack() : false") { res ->
                    if (res != "true") {
                        isEnabled = false
                        onBackPressedDispatcher.onBackPressed()
                        isEnabled = true
                    }
                }
            }
        })
    }

    override fun onPause() {
        super.onPause()
        if (tiltActive) {
            sensorManager.unregisterListener(this)
        }
        webView.evaluateJavascript("if(typeof window.onNativePause==='function') window.onNativePause();", null)
        webView.onPause()
    }

    override fun onResume() {
        super.onResume()
        webView.onResume()
        if (tiltActive && accelSensor != null) {
            sensorManager.registerListener(this, accelSensor, SensorManager.SENSOR_DELAY_GAME)
        }
        webView.evaluateJavascript("if(typeof window.onNativeResume==='function') window.onNativeResume();", null)
    }

    override fun onDestroy() {
        sensorManager.unregisterListener(this)
        stopPartyHttpServer()
        webView.destroy()
        super.onDestroy()
    }


    /**
     * Serves the companion player page directly from this APK over the host phone's LAN.
     * This avoids QR codes that point to the WebView-only appassets.androidplatform.net
     * origin (which other phones cannot access) or require a GitHub Pages deployment.
     */
    private fun startPartyHttpServer() {
        if (partyHttpServer != null) return
        val server = try {
            ServerSocket(8787, 32, InetAddress.getByName("0.0.0.0"))
        } catch (_: Exception) {
            try { ServerSocket(0, 32, InetAddress.getByName("0.0.0.0")) } catch (_: Exception) { null }
        } ?: return

        partyHttpServer = server
        partyHttpPort = server.localPort
        partyHttpThread = Thread({
            while (!server.isClosed) {
                try {
                    val client = server.accept()
                    Thread({ servePartyHttpRequest(client) }, "GSC-Party-HTTP-Request").start()
                } catch (_: Exception) {
                    if (!server.isClosed) android.util.Log.w("GangSamCha", "Party HTTP accept failed")
                }
            }
        }, "GSC-Party-HTTP").apply { isDaemon = true; start() }
    }

    private fun stopPartyHttpServer() {
        try { partyHttpServer?.close() } catch (_: Exception) {}
        partyHttpServer = null
        partyHttpPort = 0
        partyHttpThread = null
    }

    private fun servePartyHttpRequest(socket: Socket) {
        socket.use { client ->
            try {
                client.soTimeout = 8000
                val reader = BufferedReader(InputStreamReader(client.getInputStream(), StandardCharsets.ISO_8859_1))
                val requestLine = reader.readLine() ?: return
                val parts = requestLine.split(' ')
                val method = parts.getOrNull(0)?.uppercase(Locale.US) ?: ""
                val target = parts.getOrNull(1) ?: "/"
                while (true) {
                    val header = reader.readLine() ?: break
                    if (header.isEmpty()) break
                }

                if (method != "GET" && method != "HEAD") {
                    writePartyHttpResponse(client, 405, "Method Not Allowed", "text/plain; charset=utf-8", "Method Not Allowed".toByteArray(), method == "HEAD")
                    return
                }

                val rawPath = try { URI(target).rawPath ?: "/" } catch (_: Exception) { "/" }
                val decodedPath = try { URLDecoder.decode(rawPath, "UTF-8") } catch (_: Exception) { rawPath }
                val relativePath = decodedPath.trimStart('/').ifBlank { "index.html" }
                if (relativePath.contains("..") || relativePath.contains('\\') || relativePath.startsWith('.') || relativePath.indexOf('\u0000') >= 0) {
                    writePartyHttpResponse(client, 400, "Bad Request", "text/plain; charset=utf-8", "Bad Request".toByteArray(), method == "HEAD")
                    return
                }

                val bytes = try {
                    assets.open("www/$relativePath").use { it.readBytes() }
                } catch (_: Exception) {
                    writePartyHttpResponse(client, 404, "Not Found", "text/plain; charset=utf-8", "ไม่พบไฟล์ที่ร้องขอ".toByteArray(Charsets.UTF_8), method == "HEAD")
                    return
                }
                val mime = when (relativePath.substringAfterLast('.', "").lowercase(Locale.US)) {
                    "html", "htm" -> "text/html; charset=utf-8"
                    "css" -> "text/css; charset=utf-8"
                    "js" -> "application/javascript; charset=utf-8"
                    "json", "webmanifest" -> "application/json; charset=utf-8"
                    "svg" -> "image/svg+xml"
                    "webp" -> "image/webp"
                    "png" -> "image/png"
                    "jpg", "jpeg" -> "image/jpeg"
                    "gif" -> "image/gif"
                    "woff", "woff2" -> "font/woff2"
                    "ttf" -> "font/ttf"
                    "wav" -> "audio/wav"
                    "mp3" -> "audio/mpeg"
                    else -> "application/octet-stream"
                }
                writePartyHttpResponse(client, 200, "OK", mime, bytes, method == "HEAD")
            } catch (e: Exception) {
                android.util.Log.w("GangSamCha", "Party HTTP request failed", e)
            }
        }
    }

    private fun writePartyHttpResponse(
        socket: Socket,
        code: Int,
        reason: String,
        contentType: String,
        body: ByteArray,
        headOnly: Boolean
    ) {
        val output = socket.getOutputStream()
        val headers = "HTTP/1.1 $code $reason\r\n" +
            "Content-Type: $contentType\r\n" +
            "Content-Length: ${body.size}\r\n" +
            "Cache-Control: no-store\r\n" +
            "Access-Control-Allow-Origin: *\r\n" +
            "Connection: close\r\n\r\n"
        output.write(headers.toByteArray(StandardCharsets.ISO_8859_1))
        if (!headOnly) output.write(body)
        output.flush()
    }

    private fun getLanIpv4Address(): String? {
        return try {
            val interfaces = NetworkInterface.getNetworkInterfaces()?.toList() ?: return null
            val candidates = interfaces
                .filter { iface -> try { iface.isUp && !iface.isLoopback && !iface.isVirtual } catch (_: Exception) { false } }
                .flatMap { iface ->
                    val priority = if (iface.name.contains(Regex("wlan|wifi|ap|eth", RegexOption.IGNORE_CASE))) 0 else 1
                    iface.inetAddresses.toList().mapNotNull { address ->
                        if (address is Inet4Address && !address.isLoopbackAddress && address.isSiteLocalAddress) {
                            Triple(priority, address.hostAddress ?: "", iface.name)
                        } else null
                    }
                }
                .sortedBy { it.first }
            candidates.firstOrNull()?.second
        } catch (_: Exception) {
            null
        }
    }

    private fun partyJoinUrl(roomCode: String, relativePath: String = "player.html"): String {
        val ip = getLanIpv4Address() ?: return ""
        val port = partyHttpPort
        if (port <= 0 || partyHttpServer?.isClosed != false) return ""
        val room = roomCode.uppercase(Locale.US).filter { it.isLetterOrDigit() }.take(6)
        val path = relativePath.trimStart('/')
        if (path.isBlank() || path.contains("..") || path.contains('\\') || !path.matches(Regex("[a-zA-Z0-9_./-]+"))) return ""
        return "http://$ip:$port/$path" + if (room.isNotBlank() && path == "player.html") "?room=$room" else ""
    }

    private fun resetCalibration() {
        baseline = null
        samples.clear()
        filtered = 0.0
        locked = false
        lastTrigMs = 0L
        lastNoticeMs = 0L
    }

    private fun dispatchTilt(relDeg: Double, norm: Double, calibrated: Boolean, action: String) {
        val js = String.format(
            Locale.US,
            "if(typeof window.onNativeTilt==='function') window.onNativeTilt(%.2f, %.3f, %s, '%s');",
            relDeg, norm, if (calibrated) "true" else "false", action
        )
        runOnUiThread { webView.evaluateJavascript(js, null) }
    }

    override fun onSensorChanged(event: SensorEvent) {
        if (!tiltActive || event.sensor.type != Sensor.TYPE_ACCELEROMETER) return
        val gx = event.values[0].toDouble()
        val gy = event.values[1].toDouble()
        val gz = event.values[2].toDouble()
        val mag = sqrt(gx * gx + gy * gy + gz * gz)
        if (!mag.isFinite() || mag < 1.5) return

        val inv = if (invertAxis) -1.0 else 1.0
        val raw = (asin(max(-1.0, min(1.0, gz / mag))) * 180.0 / Math.PI) * inv
        val now = System.currentTimeMillis()
        val trig = max(12.0, triggerDeg)
        val reset = trig * 0.4

        val base = baseline
        if (base == null) {
            if (abs(raw) > 36.0) {
                samples.clear()
                if (now - lastNoticeMs >= 130L) {
                    dispatchTilt(raw, max(-1.0, min(1.0, raw / trig)), false, "HOLD_UPRIGHT")
                    lastNoticeMs = now
                }
                return
            }
            samples.addLast(raw)
            if (samples.size > 24) samples.removeFirst()
            if (samples.size >= 24) {
                val mean = samples.average()
                val variance = samples.map { (it - mean) * (it - mean) }.average()
                val sd = sqrt(variance)
                if (sd <= 5.0) {
                    val clamped = max(-18.0, min(18.0, mean))
                    baseline = clamped
                    filtered = clamped
                    dispatchTilt(0.0, 0.0, true, "CALIBRATED")
                } else if (now - lastNoticeMs >= 130L) {
                    dispatchTilt(raw, max(-1.0, min(1.0, raw / trig)), false, "CALIBRATING")
                    lastNoticeMs = now
                }
            }
            return
        }

        filtered = 0.24 * raw + 0.76 * filtered
        val rel = filtered - base
        var action = "NONE"
        if (locked) {
            if (abs(rel) <= reset) locked = false
        } else if (now - lastTrigMs >= 520L) {
            if (rel <= -trig) {
                locked = true
                lastTrigMs = now
                action = "CORRECT"
            } else if (rel >= trig) {
                locked = true
                lastTrigMs = now
                action = "PASS"
            }
        }
        if (action != "NONE" || now - lastNoticeMs >= 65L) {
            dispatchTilt(rel, max(-1.0, min(1.0, rel / trig)), true, action)
            lastNoticeMs = now
        }
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {}

    private fun performVibrate(type: String) {
        val vibrator: Vibrator? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            val vm = getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
            vm?.defaultVibrator
        } else {
            @Suppress("DEPRECATION")
            getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
        }
        if (vibrator == null || !vibrator.hasVibrator()) return
        val pattern: LongArray = when (type) {
            "correct" -> longArrayOf(0, 40, 30, 70)
            "pass" -> longArrayOf(0, 60)
            "fever" -> longArrayOf(0, 40, 25, 40, 25, 80)
            "bomb" -> longArrayOf(0, 120, 40, 120)
            "tick" -> longArrayOf(0, 20)
            "tap" -> longArrayOf(0, 15)
            else -> longArrayOf(0, 25)
        }
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                vibrator.vibrate(VibrationEffect.createWaveform(pattern, -1))
            } else {
                @Suppress("DEPRECATION")
                vibrator.vibrate(pattern, -1)
            }
        } catch (_: Exception) {}
    }

    @Suppress("DEPRECATION")
    private fun applyImmersive(enabled: Boolean) {
        runOnUiThread {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                val ctrl = window.insetsController ?: return@runOnUiThread
                if (enabled) {
                    ctrl.hide(WindowInsets.Type.statusBars() or WindowInsets.Type.navigationBars())
                    ctrl.systemBarsBehavior = WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                } else {
                    ctrl.show(WindowInsets.Type.statusBars() or WindowInsets.Type.navigationBars())
                }
            } else {
                window.decorView.systemUiVisibility = if (enabled) {
                    (View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                        or View.SYSTEM_UI_FLAG_FULLSCREEN
                        or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        or View.SYSTEM_UI_FLAG_LAYOUT_STABLE)
                } else {
                    View.SYSTEM_UI_FLAG_VISIBLE
                }
            }
        }
    }

    inner class AndroidBridge {
        @JavascriptInterface
        fun getPartyJoinUrl(roomCode: String): String = partyJoinUrl(roomCode, "player.html")

        @JavascriptInterface
        fun getPartyAssetUrl(assetPath: String): String {
            val path = assetPath.trimStart('/')
            if (!path.startsWith("images/") || path.contains("..") || path.contains('\\')) return ""
            return partyJoinUrl("", path)
        }

        @JavascriptInterface
        fun hasTiltSensor(): Boolean = accelSensor != null

        @JavascriptInterface
        fun configureTilt(deg: Double, inverted: Boolean) {
            triggerDeg = if (deg in 12.0..60.0) deg else 28.0
            invertAxis = inverted
        }

        @JavascriptInterface
        fun setOrientation(mode: String) {
            runOnUiThread {
                requestedOrientation = if (mode.equals("landscape", ignoreCase = true)) {
                    ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                } else {
                    ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
                }
            }
        }

        @JavascriptInterface
        fun setImmersive(enabled: Boolean) {
            applyImmersive(enabled)
        }

        @JavascriptInterface
        fun startTiltSensor(): Boolean {
            val s = accelSensor ?: return false
            resetCalibration()
            tiltActive = true
            runOnUiThread {
                sensorManager.unregisterListener(this@MainActivity)
                sensorManager.registerListener(this@MainActivity, s, SensorManager.SENSOR_DELAY_GAME)
            }
            return true
        }

        @JavascriptInterface
        fun stopTiltSensor() {
            tiltActive = false
            runOnUiThread { sensorManager.unregisterListener(this@MainActivity) }
        }

        @JavascriptInterface
        fun recalibrateTilt() {
            resetCalibration()
        }

        @JavascriptInterface
        fun vibrate(type: String) {
            performVibrate(type)
        }

        @JavascriptInterface
        fun fetchJson(urlStr: String): String {
            return try {
                val u = URL(urlStr)
                if (!u.protocol.equals("https", ignoreCase = true)) return ""
                if (!allowedProxyHosts.contains(u.host.lowercase(Locale.US))) return ""
                val conn = (u.openConnection() as HttpURLConnection).apply {
                    requestMethod = "GET"
                    connectTimeout = 7000
                    readTimeout = 8000
                    setRequestProperty("User-Agent", "GangSamChaPartyBox/5.4.9 (Android)")
                    setRequestProperty("Accept", "application/json")
                }
                if (conn.responseCode in 200..299) {
                    conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
                } else ""
            } catch (_: Exception) {
                ""
            }
        }

        @JavascriptInterface
        fun saveImageBase64(dataUrl: String, filename: String) {
            try {
                val base64Part = dataUrl.substringAfter(",", dataUrl)
                val bytes = Base64.decode(base64Part, Base64.DEFAULT)
                val safeName = filename.replace(Regex("[^a-zA-Z0-9._-]"), "_").ifBlank { "gangsamcha_card.png" }
                val mime = if (safeName.endsWith(".jpg", true) || safeName.endsWith(".jpeg", true)) "image/jpeg" else "image/png"

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    val values = ContentValues().apply {
                        put(MediaStore.Images.Media.DISPLAY_NAME, safeName)
                        put(MediaStore.Images.Media.MIME_TYPE, mime)
                        put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/GangSamCha")
                    }
                    val uri = contentResolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values)
                    if (uri != null) {
                        contentResolver.openOutputStream(uri)?.use { it.write(bytes) }
                    }
                } else {
                    val dir = File(getExternalFilesDir(Environment.DIRECTORY_PICTURES), "GangSamCha")
                    dir.mkdirs()
                    FileOutputStream(File(dir, safeName)).use { it.write(bytes) }
                }
                runOnUiThread {
                    Toast.makeText(this@MainActivity, "บันทึกรูปลงแกลเลอรีเรียบร้อย!", Toast.LENGTH_SHORT).show()
                }
            } catch (_: Exception) {
                runOnUiThread {
                    Toast.makeText(this@MainActivity, "ไม่สามารถบันทึกรูปได้", Toast.LENGTH_SHORT).show()
                }
            }
        }
    }
}
