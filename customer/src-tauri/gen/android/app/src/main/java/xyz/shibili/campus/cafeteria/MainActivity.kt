package xyz.shibili.campus.cafeteria

import android.Manifest
import android.annotation.SuppressLint
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Message
import android.provider.Settings
import android.util.Log
import android.view.View
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import androidx.core.app.ActivityCompat
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.credentials.CredentialManager
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import androidx.credentials.exceptions.NoCredentialException
import androidx.lifecycle.lifecycleScope
import com.google.android.libraries.identity.googleid.GetGoogleIdOption
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.razorpay.Checkout
import com.razorpay.PaymentData
import com.razorpay.PaymentResultWithDataListener
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL

class MainActivity : TauriActivity(), PaymentResultWithDataListener {
  private var popupWebView: WebView? = null
  private var mainWebView: WebView? = null
  private var activeRazorpayOrderId: String? = null
  private var lastSafeTopDp: Int = 0
  private var lastSafeBottomDp: Int = 0

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)

    try {
      Checkout.preload(applicationContext)
    } catch (e: Exception) {
      Log.w("RazorpayBridge", "Checkout preload skipped: ${e.message}")
    }

    onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
      override fun handleOnBackPressed() {
        if (popupWebView != null) {
          closePopupWebView()
        } else {
          isEnabled = false
          onBackPressedDispatcher.onBackPressed()
        }
      }
    })
  }

  @SuppressLint("SetJavaScriptEnabled")
  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    WebView.setWebContentsDebuggingEnabled(true)

    webView.setLayerType(View.LAYER_TYPE_HARDWARE, null)

    webView.settings.apply {
      javaScriptEnabled = true
      domStorageEnabled = true
      javaScriptCanOpenWindowsAutomatically = true
      setSupportMultipleWindows(true)
    }

    CookieManager.getInstance().apply {
      setAcceptCookie(true)
      setAcceptThirdPartyCookies(webView, true)
    }

    mainWebView = webView
    webView.addJavascriptInterface(GoogleAuthBridge(webView), "AndroidGoogleAuth")
    webView.addJavascriptInterface(RazorpayBridge(), "AndroidRazorpay")
    webView.addJavascriptInterface(AppUpdaterBridge(webView), "AndroidAppUpdater")
    webView.addJavascriptInterface(NotificationBridge(), "AndroidNotifications")
    webView.addJavascriptInterface(SystemBarsBridge(), "AndroidSystemBars")

    ViewCompat.setOnApplyWindowInsetsListener(webView) { v, insets ->
      val topInsets = insets.getInsets(WindowInsetsCompat.Type.statusBars() or WindowInsetsCompat.Type.displayCutout())
      val bottomInsets = insets.getInsets(WindowInsetsCompat.Type.navigationBars())
      val density = v.resources.displayMetrics.density.coerceAtLeast(1f)
      val topDp = (topInsets.top / density + 0.5f).toInt()
      val bottomDp = (bottomInsets.bottom / density + 0.5f).toInt()
      lastSafeTopDp = topDp
      lastSafeBottomDp = bottomDp
      injectSafeAreaInsets(webView, topDp, bottomDp)
      insets
    }
    ViewCompat.requestApplyInsets(webView)

    // Wrap Tauri's WebViewClient to support UPI links without breaking tauri.localhost
    val baseWebViewClient = webView.webViewClient
    webView.webViewClient = object : WebViewClient() {
      override fun shouldOverrideUrlLoading(
        view: WebView?,
        request: WebResourceRequest?
      ): Boolean {
        val uri = request?.url ?: return false
        val scheme = uri.scheme?.lowercase() ?: return false

        if (scheme != "http" && scheme != "https" && scheme != "about" && scheme != "data") {
          return launchExternalIntent(uri)
        }
        return baseWebViewClient?.shouldOverrideUrlLoading(view, request) ?: false
      }

      override fun onPageFinished(view: WebView?, url: String?) {
        baseWebViewClient?.onPageFinished(view, url)
        injectSafeAreaInsets(view, lastSafeTopDp, lastSafeBottomDp)
      }
    }

    // Mount Razorpay's window.open() popup directly over the Activity content view
    val baseChromeClient = webView.webChromeClient
    webView.webChromeClient = object : WebChromeClient() {
      override fun onCreateWindow(
        view: WebView?,
        isDialog: Boolean,
        isUserGesture: Boolean,
        resultMsg: Message?
      ): Boolean {
        Log.d("RazorpayPopup", "onCreateWindow triggered")
        val transport = resultMsg?.obj as? WebView.WebViewTransport ?: return false

        closePopupWebView()

        val rootContainer = findViewById<ViewGroup>(android.R.id.content)
        val newPopup = WebView(this@MainActivity).apply {
          layoutParams = FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
          )
          fitsSystemWindows = true
          settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            javaScriptCanOpenWindowsAutomatically = true
            setSupportMultipleWindows(true)
            userAgentString = view?.settings?.userAgentString
          }

          webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(
              v: WebView?,
              request: WebResourceRequest?
            ): Boolean {
              val uri = request?.url ?: return false
              val scheme = uri.scheme?.lowercase() ?: return false
              if (scheme != "http" && scheme != "https" && scheme != "about") {
                return launchExternalIntent(uri)
              }
              return false
            }

            override fun onPageFinished(v: WebView?, url: String?) {
              Log.d("RazorpayPopup", "Popup loaded: $url")
              if (url != null && url.contains("tauri.localhost")) {
                closePopupWebView()
              }
            }
          }

          webChromeClient = object : WebChromeClient() {
            override fun onCloseWindow(window: WebView?) {
              Log.d("RazorpayPopup", "onCloseWindow triggered")
              closePopupWebView()
            }
          }
        }

        CookieManager.getInstance().setAcceptThirdPartyCookies(newPopup, true)

        popupWebView = newPopup
        rootContainer.addView(newPopup)
        newPopup.bringToFront()

        transport.webView = newPopup
        resultMsg.sendToTarget()
        return true
      }

      override fun onProgressChanged(view: WebView?, newProgress: Int) {
        baseChromeClient?.onProgressChanged(view, newProgress)
      }
    }
  }

  private fun closePopupWebView() {
    popupWebView?.let { popup ->
      (popup.parent as? ViewGroup)?.removeView(popup)
      popup.stopLoading()
      popup.destroy()
    }
    popupWebView = null
  }

  private fun launchExternalIntent(uri: Uri): Boolean {
    return try {
      val intent = Intent(Intent.ACTION_VIEW, uri).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      startActivity(intent)
      true
    } catch (e: ActivityNotFoundException) {
      Toast.makeText(this, "No app found to handle this payment method", Toast.LENGTH_SHORT).show()
      true
    }
  }

  private fun deliverRazorpayResult(payload: JSONObject) {
    val targetWebView = mainWebView ?: return
    val encoded = JSONObject.quote(payload.toString())
    targetWebView.post {
      targetWebView.evaluateJavascript(
        "window.__onNativeRazorpayResult && window.__onNativeRazorpayResult(JSON.parse($encoded));",
        null
      )
    }
  }

  override fun onPaymentSuccess(razorpayPaymentId: String?, paymentData: PaymentData?) {
    val resolvedPaymentId = paymentData?.paymentId?.takeIf { it.isNotBlank() } ?: (razorpayPaymentId ?: "")
    val resolvedOrderId = paymentData?.orderId?.takeIf { it.isNotBlank() } ?: (activeRazorpayOrderId ?: "")
    val resolvedSignature = paymentData?.signature?.takeIf { it.isNotBlank() } ?: ""
    activeRazorpayOrderId = null

    deliverRazorpayResult(
      JSONObject()
        .put("status", "success")
        .put("razorpay_payment_id", resolvedPaymentId)
        .put("razorpay_order_id", resolvedOrderId)
        .put("razorpay_signature", resolvedSignature)
    )
  }

  override fun onPaymentError(code: Int, response: String?, paymentData: PaymentData?) {
    activeRazorpayOrderId = null
    val isCancelled = (code == Checkout.PAYMENT_CANCELED || code == 0)
    var friendlyMessage = response?.takeIf { it.isNotBlank() }
      ?: if (isCancelled) "Payment was cancelled. You can retry anytime." else "Payment could not be completed. Please try again."

    if (friendlyMessage.trim().startsWith("{")) {
      try {
        val errJson = JSONObject(friendlyMessage)
        val nested = errJson.optJSONObject("error")?.optString("description")
        if (!nested.isNullOrBlank()) {
          friendlyMessage = nested
        }
      } catch (_: Exception) {}
    }

    deliverRazorpayResult(
      JSONObject()
        .put("status", if (isCancelled) "cancelled" else "failed")
        .put("code", code)
        .put("message", friendlyMessage)
    )
  }

  inner class RazorpayBridge {
    @JavascriptInterface
    fun open(optionsJsonString: String) {
      val parsed = try {
        JSONObject(optionsJsonString)
      } catch (e: Exception) {
        deliverRazorpayResult(
          JSONObject()
            .put("status", "unavailable")
            .put("message", e.message ?: "Invalid payment payload")
        )
        return
      }

      val key = parsed.optString("key", "").trim()
      val orderId = parsed.optString("order_id", "").trim()
      if (key.isEmpty() || orderId.isEmpty()) {
        deliverRazorpayResult(
          JSONObject()
            .put("status", "unavailable")
            .put("message", "Missing Razorpay key or order_id")
        )
        return
      }

      runOnUiThread {
        try {
          activeRazorpayOrderId = orderId
          val checkout = Checkout()
          checkout.setKeyID(key)

          val rzpOptions = JSONObject().apply {
            put("name", parsed.optString("name", "Cafeteria CEV"))
            val desc = parsed.optString("description", "")
            if (desc.isNotEmpty()) put("description", desc)
            put("currency", parsed.optString("currency", "INR"))
            val amountVal = parsed.optLong("amount", 0L)
            if (amountVal > 0L) put("amount", amountVal.toString())
            put("order_id", orderId)
            val prefillObj = parsed.optJSONObject("prefill")
            if (prefillObj != null) put("prefill", prefillObj)
            val themeObj = parsed.optJSONObject("theme")
            if (themeObj != null) put("theme", themeObj)
          }

          checkout.open(this@MainActivity, rzpOptions)
        } catch (e: Exception) {
          Log.e("RazorpayBridge", "Native Checkout.open failed: ${e.message}", e)
          activeRazorpayOrderId = null
          deliverRazorpayResult(
            JSONObject()
              .put("status", "unavailable")
              .put("message", e.message ?: "Unable to launch native payment sheet")
          )
        }
      }
    }
  }

  inner class GoogleAuthBridge(private val webView: WebView) {
    private fun deliverResult(token: String?, err: String?) {
      val safeToken = if (token != null) JSONObject.quote(token) else "null"
      val safeErr = if (err != null) JSONObject.quote(err) else "null"
      webView.post {
        webView.evaluateJavascript(
          "window.__onNativeGoogleToken && window.__onNativeGoogleToken($safeToken, $safeErr);",
          null
        )
      }
    }

    @JavascriptInterface
    fun signIn(webClientId: String, hashedNonce: String) {
      if (webClientId.isBlank()) {
        deliverResult(null, "NATIVE_UNAVAILABLE: Missing Google Web Client ID")
        return
      }

      val credentialManager = CredentialManager.create(this@MainActivity)

      lifecycleScope.launch {
        try {
          val googleIdOption = GetGoogleIdOption.Builder()
            .setFilterByAuthorizedAccounts(false)
            .setServerClientId(webClientId)
            .setAutoSelectEnabled(false)
            .setNonce(hashedNonce)
            .build()

          val request = GetCredentialRequest.Builder()
            .addCredentialOption(googleIdOption)
            .build()

          val result = credentialManager.getCredential(
            request = request,
            context = this@MainActivity
          )
          val credential = GoogleIdTokenCredential.createFrom(result.credential.data)
          deliverResult(credential.idToken, null)
        } catch (cancelEx: GetCredentialCancellationException) {
          Log.d("GoogleAuthBridge", "User cancelled One-Tap sheet: ${cancelEx.message}")
          deliverResult(null, "CANCELLED")
        } catch (primaryEx: Exception) {
          Log.w("GoogleAuthBridge", "GetGoogleIdOption failed (${primaryEx::class.java.simpleName}): ${primaryEx.message}. Falling back to SignInWithGoogle.")
          try {
            val signInWithGoogleOption = GetSignInWithGoogleOption.Builder(webClientId)
              .setNonce(hashedNonce)
              .build()

            val fallbackRequest = GetCredentialRequest.Builder()
              .addCredentialOption(signInWithGoogleOption)
              .build()

            val fallbackResult = credentialManager.getCredential(
              request = fallbackRequest,
              context = this@MainActivity
            )
            val credential = GoogleIdTokenCredential.createFrom(fallbackResult.credential.data)
            deliverResult(credential.idToken, null)
          } catch (cancelEx: GetCredentialCancellationException) {
            Log.d("GoogleAuthBridge", "User cancelled SignInWithGoogle: ${cancelEx.message}")
            deliverResult(null, "CANCELLED")
          } catch (fallbackEx: NoCredentialException) {
            Log.e("GoogleAuthBridge", "NoCredentialException: ${fallbackEx.message}")
            deliverResult(null, "NATIVE_UNAVAILABLE: ${fallbackEx.message ?: "No Google account available"}")
          } catch (fallbackEx: GetCredentialException) {
            Log.e("GoogleAuthBridge", "GetCredentialException (${fallbackEx.type}): ${fallbackEx.message}")
            deliverResult(null, "NATIVE_UNAVAILABLE: ${fallbackEx.type}: ${fallbackEx.message ?: "Credential error"}")
          } catch (fallbackEx: Exception) {
            Log.e("GoogleAuthBridge", "Fallback native auth failed: ${fallbackEx.message}")
            deliverResult(null, "NATIVE_UNAVAILABLE: ${fallbackEx.message ?: "Native Google auth failed"}")
          }
        }
      }
    }
  }

  override fun onResume() {
    super.onResume()
    mainWebView?.post {
      mainWebView?.evaluateJavascript(
        "window.__onAndroidAppResume && window.__onAndroidAppResume();",
        null
      )
    }
  }

  inner class AppUpdaterBridge(private val webView: WebView) {
    private val updateDir: File
      get() = File(cacheDir, "updates")

    private val cachedApkFile: File
      get() = File(updateDir, "cafeteria-update.apk")

    private fun emitState(payload: JSONObject) {
      val serialized = payload.toString()
      webView.post {
        webView.evaluateJavascript(
          "window.__onApkUpdateState && window.__onApkUpdateState($serialized);",
          null
        )
      }
    }

    private fun hasInstallPermission(): Boolean {
      return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        packageManager.canRequestPackageInstalls()
      } else {
        true
      }
    }

    private fun openConnectionWithRedirects(rawUrl: String): HttpURLConnection {
      var currentUrl = rawUrl
      for (hop in 0 until 6) {
        val conn = (URL(currentUrl).openConnection() as HttpURLConnection).apply {
          instanceFollowRedirects = false
          connectTimeout = 20000
          readTimeout = 60000
          requestMethod = "GET"
          setRequestProperty("User-Agent", "CafeteriaCEV-AndroidUpdater")
        }
        val code = conn.responseCode
        if (code == HttpURLConnection.HTTP_MOVED_PERM ||
          code == HttpURLConnection.HTTP_MOVED_TEMP ||
          code == HttpURLConnection.HTTP_SEE_OTHER ||
          code == 307 ||
          code == 308
        ) {
          val nextLocation = conn.getHeaderField("Location")
          conn.disconnect()
          if (nextLocation.isNullOrBlank()) {
            throw IllegalStateException("Redirect location missing ($code)")
          }
          currentUrl = URL(URL(currentUrl), nextLocation).toString()
          continue
        }
        return conn
      }
      throw IllegalStateException("Too many redirects while downloading update")
    }

    private fun launchInstaller(apkFile: File) {
      val apkUri = FileProvider.getUriForFile(
        this@MainActivity,
        "${packageName}.fileprovider",
        apkFile
      )
      val installIntent = Intent(Intent.ACTION_VIEW).apply {
        setDataAndType(apkUri, "application/vnd.android.package-archive")
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      startActivity(installIntent)
    }

    @JavascriptInterface
    fun getAppVersionInfo(): String {
      return try {
        val info = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
          packageManager.getPackageInfo(packageName, PackageManager.PackageInfoFlags.of(0))
        } else {
          @Suppress("DEPRECATION")
          packageManager.getPackageInfo(packageName, 0)
        }
        val code = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
          info.longVersionCode
        } else {
          @Suppress("DEPRECATION")
          info.versionCode.toLong()
        }
        JSONObject()
          .put("versionName", info.versionName ?: "1.0.0")
          .put("versionCode", code)
          .put("canInstallPackages", hasInstallPermission())
          .toString()
      } catch (e: Exception) {
        JSONObject()
          .put("versionName", "1.0.0")
          .put("versionCode", 1L)
          .put("canInstallPackages", hasInstallPermission())
          .toString()
      }
    }

    @JavascriptInterface
    fun openInstallPermissionSettings() {
      runOnUiThread {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          try {
            val intent = Intent(
              Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
              Uri.parse("package:$packageName")
            ).apply {
              addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            startActivity(intent)
          } catch (e: Exception) {
            emitState(
              JSONObject()
                .put("status", "error")
                .put("message", e.message ?: "Unable to open install permission settings")
            )
          }
        }
      }
    }

    @JavascriptInterface
    fun installCachedApk(): Boolean {
      val file = cachedApkFile
      if (!file.exists() || file.length() <= 0L) {
        return false
      }
      if (!hasInstallPermission()) {
        emitState(JSONObject().put("status", "permission_required"))
        return false
      }
      runOnUiThread {
        try {
          launchInstaller(file)
          emitState(JSONObject().put("status", "installer_launched"))
        } catch (e: Exception) {
          emitState(
            JSONObject()
              .put("status", "error")
              .put("message", e.message ?: "Failed to open Android package installer")
          )
        }
      }
      return true
    }

    @JavascriptInterface
    fun downloadAndInstallApk(apkUrl: String, versionTag: String) {
      val trimmedUrl = apkUrl.trim()
      if (!trimmedUrl.startsWith("https://") && !trimmedUrl.startsWith("http://")) {
        emitState(
          JSONObject()
            .put("status", "error")
            .put("message", "Invalid APK download URL")
        )
        return
      }

      emitState(JSONObject().put("status", "downloading").put("progress", 0))

      lifecycleScope.launch(Dispatchers.IO) {
        var conn: HttpURLConnection? = null
        try {
          val dir = updateDir
          if (!dir.exists()) dir.mkdirs()

          val tempFile = File(dir, "cafeteria-update.tmp")
          val targetFile = cachedApkFile
          if (tempFile.exists()) tempFile.delete()

          conn = openConnectionWithRedirects(trimmedUrl)
          val statusCode = conn.responseCode
          if (statusCode !in 200..299) {
            throw IllegalStateException("Download server returned HTTP $statusCode")
          }

          val contentLength = conn.contentLengthLong
          var downloadedBytes = 0L
          var lastReportedPct = -1

          conn.inputStream.use { input ->
            FileOutputStream(tempFile).use { output ->
              val buffer = ByteArray(16 * 1024)
              while (true) {
                val read = input.read(buffer)
                if (read == -1) break
                output.write(buffer, 0, read)
                downloadedBytes += read

                if (contentLength > 0L) {
                  val pct = ((downloadedBytes * 100L) / contentLength).toInt().coerceIn(0, 100)
                  if (pct >= lastReportedPct + 4 || pct == 100) {
                    lastReportedPct = pct
                    emitState(
                      JSONObject()
                        .put("status", "downloading")
                        .put("progress", pct)
                        .put("downloadedBytes", downloadedBytes)
                        .put("totalBytes", contentLength)
                    )
                  }
                } else if (lastReportedPct < 0) {
                  lastReportedPct = 0
                  emitState(
                    JSONObject()
                      .put("status", "downloading")
                      .put("progress", -1)
                      .put("downloadedBytes", downloadedBytes)
                  )
                }
              }
              output.flush()
            }
          }

          if (downloadedBytes <= 0L) {
            throw IllegalStateException("Downloaded APK file was empty")
          }

          if (targetFile.exists()) targetFile.delete()
          if (!tempFile.renameTo(targetFile)) {
            tempFile.copyTo(targetFile, overwrite = true)
            tempFile.delete()
          }

          emitState(
            JSONObject()
              .put("status", "downloaded")
              .put("version", versionTag)
          )

          if (!hasInstallPermission()) {
            emitState(JSONObject().put("status", "permission_required"))
            openInstallPermissionSettings()
            return@launch
          }

          runOnUiThread {
            try {
              launchInstaller(targetFile)
              emitState(JSONObject().put("status", "installer_launched"))
            } catch (e: Exception) {
              emitState(
                JSONObject()
                  .put("status", "error")
                  .put("message", e.message ?: "Unable to launch Android package installer")
              )
            }
          }
        } catch (e: Exception) {
          Log.e("AppUpdaterBridge", "APK update download/install failed: ${e.message}", e)
          emitState(
            JSONObject()
              .put("status", "error")
              .put("message", e.message ?: "Failed to download APK update")
          )
        } finally {
          conn?.disconnect()
        }
      }
    }
  }

  inner class NotificationBridge {
    private val channelId = "cafteria_updates"

    private fun ensureChannel() {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        val mgr = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
        if (mgr.getNotificationChannel(channelId) == null) {
          val channel = NotificationChannel(
            channelId,
            "Cafeteria CEV Updates",
            NotificationManager.IMPORTANCE_HIGH
          ).apply {
            description = "Order updates, canteen status alerts, and announcements"
          }
          mgr.createNotificationChannel(channel)
        }
      }
    }

    @JavascriptInterface
    fun hasPermission(): Boolean {
      return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        ContextCompat.checkSelfPermission(
          this@MainActivity,
          Manifest.permission.POST_NOTIFICATIONS
        ) == PackageManager.PERMISSION_GRANTED
      } else {
        true
      }
    }

    @JavascriptInterface
    fun requestPermission() {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && !hasPermission()) {
        runOnUiThread {
          ActivityCompat.requestPermissions(
            this@MainActivity,
            arrayOf(Manifest.permission.POST_NOTIFICATIONS),
            4412
          )
        }
      }
    }

    @JavascriptInterface
    fun showNotification(notifId: String, title: String, body: String, routePath: String) {
      if (!hasPermission()) return
      ensureChannel()

      val launchIntent = packageManager.getLaunchIntentForPackage(packageName)?.apply {
        flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        putExtra("notification_route", routePath)
      } ?: Intent(this@MainActivity, MainActivity::class.java).apply {
        flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
      }

      val pendingFlags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      val pendingIntent = PendingIntent.getActivity(
        this@MainActivity,
        notifId.hashCode(),
        launchIntent,
        pendingFlags
      )

      val builder = NotificationCompat.Builder(this@MainActivity, channelId)
        .setSmallIcon(R.mipmap.ic_launcher)
        .setContentTitle(title)
        .setContentText(body)
        .setStyle(NotificationCompat.BigTextStyle().bigText(body))
        .setPriority(NotificationCompat.PRIORITY_HIGH)
        .setAutoCancel(true)
        .setContentIntent(pendingIntent)

      try {
        NotificationManagerCompat.from(this@MainActivity).notify(notifId.hashCode(), builder.build())
      } catch (e: SecurityException) {
        Log.w("NotificationBridge", "Notification permission missing: ${e.message}")
      }
    }
  }

  private fun injectSafeAreaInsets(view: WebView?, topDp: Int, bottomDp: Int) {
    val target = view ?: mainWebView ?: return
    target.post {
      target.evaluateJavascript(
        "if(document&&document.documentElement){document.documentElement.style.setProperty('--tauri-safe-top','${topDp}px');document.documentElement.style.setProperty('--tauri-safe-bottom','${bottomDp}px');}",
        null
      )
    }
  }

  inner class SystemBarsBridge {
    @JavascriptInterface
    fun setLightStatusBar(isLight: Boolean) {
      runOnUiThread {
        val target = mainWebView ?: window.decorView
        WindowInsetsControllerCompat(window, target).isAppearanceLightStatusBars = isLight
      }
    }
  }
}