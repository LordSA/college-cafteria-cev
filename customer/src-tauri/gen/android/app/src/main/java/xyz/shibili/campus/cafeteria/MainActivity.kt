package xyz.shibili.campus.cafeteria

import android.graphics.Bitmap
import android.graphics.Color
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
import android.os.Handler
import android.os.Looper
import android.os.Message
import android.provider.Settings
import android.util.Log
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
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
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.atomic.AtomicBoolean
import java.util.zip.ZipInputStream

class MainActivity : TauriActivity(), PaymentResultWithDataListener {
  private var popupWebView: WebView? = null
  private var mainWebView: WebView? = null
  private var activeRazorpayOrderId: String? = null
  private var lastSafeTopDp: Int = 0
  private var lastSafeBottomDp: Int = 0
  private var statusBarBackdropView: View? = null
  private var navBarBackdropView: View? = null
  private var pendingCameraPermissionRequest: PermissionRequest? = null
  private val cameraPermissionRequestCode = 4413
  private val otaSyncInFlight = AtomicBoolean(false)
  private val otaStateLock = Any()
  @Volatile private var activeOtaRootDir: File? = null
  @Volatile private var activeOtaVersionTag: String? = null
  @Volatile private var lastOtaSyncAttemptMs: Long = 0L
  @Volatile private var lastOtaSyncAtMs: Long = 0L
  @Volatile private var lastOtaError: String = ""
  private val mainHandler = Handler(Looper.getMainLooper())
  private var otaBootWatchdog: Runnable? = null
  private var lastBackPressAtMs: Long = 0L

  override fun onCreate(savedInstanceState: Bundle?) {
    prepareActiveOtaBundleForBoot()
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
    setupNativeSystemBarFraming()

    try {
      Checkout.preload(applicationContext)
    } catch (e: Exception) {
      Log.w("RazorpayBridge", "Checkout preload skipped: ${e.message}")
    }

    onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
      override fun handleOnBackPressed() {
        if (popupWebView != null) {
          closePopupWebView()
        } else if (!isBottomNavRootRoute(mainWebView?.url) && mainWebView?.canGoBack() == true) {
          mainWebView?.goBack()
        } else {
          val now = System.currentTimeMillis()
          if (now - lastBackPressAtMs <= 2000L) {
            finish()
          } else {
            lastBackPressAtMs = now
            Toast.makeText(this@MainActivity, "Press back once more to close", Toast.LENGTH_SHORT).show()
          }
        }
      }
    })
  }

  private fun isBottomNavRootRoute(rawUrl: String?): Boolean {
    if (rawUrl.isNullOrBlank()) return true
    val path = try {
      (Uri.parse(rawUrl).path ?: "/").trimEnd('/').ifEmpty { "/" }
    } catch (_: Exception) {
      "/"
    }
    return path == "/" || path == "/menu" || path == "/cart" || path == "/profile"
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
    webView.addJavascriptInterface(OtaUpdaterBridge(webView), "AndroidOtaUpdater")
    webView.addJavascriptInterface(NotificationBridge(), "AndroidNotifications")
    webView.addJavascriptInterface(SystemBarsBridge(), "AndroidSystemBars")
    webView.addJavascriptInterface(PermissionsBridge(webView), "AndroidPermissions")

    lastSafeTopDp = 0
    lastSafeBottomDp = 0
    injectSafeAreaInsets(webView, 0, 0)

    // Wrap Tauri's WebViewClient to support UPI links without breaking tauri.localhost
    val baseWebViewClient = webView.webViewClient
    webView.webViewClient = object : WebViewClient() {
      override fun shouldInterceptRequest(
        view: WebView?,
        request: WebResourceRequest?
      ): WebResourceResponse? {
        val root = activeOtaRootDir
        if (root != null && request != null && request.method.equals("GET", ignoreCase = true)) {
          val url = request.url
          val host = url?.host?.lowercase()
          val scheme = url?.scheme?.lowercase()
          if (host == "tauri.localhost" || scheme == "tauri") {
            resolveOtaWebResource(root, url?.path)?.let { return it }
          }
        }
        return baseWebViewClient?.shouldInterceptRequest(view, request)
      }

      override fun shouldOverrideUrlLoading(
        view: WebView?,
        request: WebResourceRequest?
      ): Boolean {
        val uri = request?.url ?: return false
        val scheme = uri.scheme?.lowercase() ?: return false
        val host = uri.host?.lowercase() ?: ""

        if (host == "tauri.localhost" || scheme == "tauri") {
          return false
        }

        if (scheme != "http" && scheme != "https" && scheme != "about" && scheme != "data") {
          return launchExternalIntent(uri)
        }
        return baseWebViewClient?.shouldOverrideUrlLoading(view, request) ?: false
      }

      override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
        baseWebViewClient?.onPageStarted(view, url, favicon)
      }

      override fun onPageCommitVisible(view: WebView?, url: String?) {
        baseWebViewClient?.onPageCommitVisible(view, url)
      }

      override fun doUpdateVisitedHistory(view: WebView?, url: String?, isReload: Boolean) {
        baseWebViewClient?.doUpdateVisitedHistory(view, url, isReload)
      }

      override fun onReceivedError(
        view: WebView?,
        request: WebResourceRequest?,
        error: WebResourceError?
      ) {
        baseWebViewClient?.onReceivedError(view, request, error)
      }

      override fun onReceivedHttpError(
        view: WebView?,
        request: WebResourceRequest?,
        errorResponse: WebResourceResponse?
      ) {
        baseWebViewClient?.onReceivedHttpError(view, request, errorResponse)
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

      override fun onPermissionRequest(request: PermissionRequest?) {
        if (request == null) return
        val resources = request.resources ?: run {
          request.deny()
          return
        }
        val wantsVideo = resources.contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE)
        if (!wantsVideo) {
          baseChromeClient?.onPermissionRequest(request) ?: request.deny()
          return
        }
        if (hasCameraPermissionGranted()) {
          runOnUiThread {
            try {
              request.grant(arrayOf(PermissionRequest.RESOURCE_VIDEO_CAPTURE))
            } catch (_: Exception) {
              request.deny()
            }
          }
          return
        }
        runOnUiThread {
          try {
            pendingCameraPermissionRequest?.deny()
          } catch (_: Exception) {}
          pendingCameraPermissionRequest = request
          ActivityCompat.requestPermissions(
            this@MainActivity,
            arrayOf(Manifest.permission.CAMERA),
            cameraPermissionRequestCode
          )
        }
      }
    }
  }

  private fun hasCameraPermissionGranted(): Boolean {
    return ContextCompat.checkSelfPermission(
      this,
      Manifest.permission.CAMERA
    ) == PackageManager.PERMISSION_GRANTED
  }

  override fun onRequestPermissionsResult(
    requestCode: Int,
    permissions: Array<out String>,
    grantResults: IntArray
  ) {
    super.onRequestPermissionsResult(requestCode, permissions, grantResults)
    if (requestCode == cameraPermissionRequestCode) {
      val granted = grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED
      val pending = pendingCameraPermissionRequest
      pendingCameraPermissionRequest = null
      if (pending != null) {
        if (granted) {
          try {
            pending.grant(arrayOf(PermissionRequest.RESOURCE_VIDEO_CAPTURE))
          } catch (_: Exception) {
            pending.deny()
          }
        } else {
          pending.deny()
        }
      }
      mainWebView?.post {
        mainWebView?.evaluateJavascript(
          "window.__onAndroidCameraPermission && window.__onAndroidCameraPermission(${if (granted) "true" else "false"});",
          null
        )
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
    fun openPlayStore(playUrl: String): Boolean {
      val trimmed = playUrl.trim()
      if (trimmed.isEmpty()) return false
      return try {
        val parsed = Uri.parse(trimmed)
        val pkgId = parsed.getQueryParameter("id")?.trim()
        if (!pkgId.isNullOrEmpty()) {
          try {
            val marketIntent = Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=$pkgId")).apply {
              addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            startActivity(marketIntent)
            return true
          } catch (_: ActivityNotFoundException) {
          }
        }
        val webIntent = Intent(Intent.ACTION_VIEW, parsed).apply {
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        startActivity(webIntent)
        true
      } catch (e: Exception) {
        Log.w("AppUpdaterBridge", "Unable to open Play Store: ${e.message}")
        false
      }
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

  inner class PermissionsBridge(private val webView: WebView) {
    @JavascriptInterface
    fun hasCameraPermission(): Boolean = hasCameraPermissionGranted()

    @JavascriptInterface
    fun requestCameraPermission() {
      if (hasCameraPermissionGranted()) {
        webView.post {
          webView.evaluateJavascript(
            "window.__onAndroidCameraPermission && window.__onAndroidCameraPermission(true);",
            null
          )
        }
        return
      }
      runOnUiThread {
        ActivityCompat.requestPermissions(
          this@MainActivity,
          arrayOf(Manifest.permission.CAMERA),
          cameraPermissionRequestCode
        )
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

  private fun setupNativeSystemBarFraming() {
    val contentRoot = findViewById<FrameLayout>(android.R.id.content) ?: return
    val defaultTopColor = Color.parseColor("#FF5200")
    val defaultBottomColor = Color.parseColor("#FAFAF9")

    @Suppress("DEPRECATION")
    window.statusBarColor = defaultTopColor
    @Suppress("DEPRECATION")
    window.navigationBarColor = defaultBottomColor
    window.decorView.setBackgroundColor(defaultTopColor)

    val topStrip = View(this).apply {
      setBackgroundColor(defaultTopColor)
      layoutParams = FrameLayout.LayoutParams(
        FrameLayout.LayoutParams.MATCH_PARENT,
        0,
        Gravity.TOP
      )
    }
    val bottomStrip = View(this).apply {
      setBackgroundColor(defaultBottomColor)
      layoutParams = FrameLayout.LayoutParams(
        FrameLayout.LayoutParams.MATCH_PARENT,
        0,
        Gravity.BOTTOM
      )
    }
    statusBarBackdropView = topStrip
    navBarBackdropView = bottomStrip
    contentRoot.addView(topStrip)
    contentRoot.addView(bottomStrip)

    ViewCompat.setOnApplyWindowInsetsListener(window.decorView) { _, insets ->
      val sysBars = insets.getInsets(
        WindowInsetsCompat.Type.statusBars() or
          WindowInsetsCompat.Type.displayCutout() or
          WindowInsetsCompat.Type.navigationBars()
      )
      val imeInsets = insets.getInsets(WindowInsetsCompat.Type.ime())
      val bottomInset = maxOf(sysBars.bottom, imeInsets.bottom)

      topStrip.layoutParams = (topStrip.layoutParams as FrameLayout.LayoutParams).apply {
        height = sysBars.top
      }
      bottomStrip.layoutParams = (bottomStrip.layoutParams as FrameLayout.LayoutParams).apply {
        height = sysBars.bottom
      }
      topStrip.bringToFront()
      bottomStrip.bringToFront()

      for (i in 0 until contentRoot.childCount) {
        val child = contentRoot.getChildAt(i)
        if (child === topStrip || child === bottomStrip) continue
        val lp = child.layoutParams
        if (lp is ViewGroup.MarginLayoutParams) {
          if (
            lp.leftMargin != sysBars.left ||
            lp.topMargin != sysBars.top ||
            lp.rightMargin != sysBars.right ||
            lp.bottomMargin != bottomInset
          ) {
            lp.setMargins(sysBars.left, sysBars.top, sysBars.right, bottomInset)
            child.layoutParams = lp
          }
        }
      }
      insets
    }
    ViewCompat.requestApplyInsets(window.decorView)

    val controller = WindowInsetsControllerCompat(window, window.decorView)
    controller.isAppearanceLightStatusBars = false
    controller.isAppearanceLightNavigationBars = true
  }

  inner class SystemBarsBridge {
    @JavascriptInterface
    fun setLightStatusBar(isLight: Boolean) {
      runOnUiThread {
        val target = mainWebView ?: window.decorView
        WindowInsetsControllerCompat(window, target).isAppearanceLightStatusBars = isLight
      }
    }

    @JavascriptInterface
    fun setSystemBarAppearance(isDarkTheme: Boolean, hasOrangeHeader: Boolean) {
      runOnUiThread {
        val topColor = when {
          hasOrangeHeader -> Color.parseColor("#FF5200")
          isDarkTheme -> Color.parseColor("#0D0E12")
          else -> Color.parseColor("#FAFAF9")
        }
        val bottomColor = if (isDarkTheme) {
          Color.parseColor("#0D0E12")
        } else {
          Color.parseColor("#FAFAF9")
        }
        @Suppress("DEPRECATION")
        window.statusBarColor = topColor
        @Suppress("DEPRECATION")
        window.navigationBarColor = bottomColor
        window.decorView.setBackgroundColor(topColor)
        statusBarBackdropView?.setBackgroundColor(topColor)
        navBarBackdropView?.setBackgroundColor(bottomColor)
        statusBarBackdropView?.bringToFront()
        navBarBackdropView?.bringToFront()

        val target = mainWebView ?: window.decorView
        val controller = WindowInsetsControllerCompat(window, target)
        controller.isAppearanceLightStatusBars = !hasOrangeHeader && !isDarkTheme
        controller.isAppearanceLightNavigationBars = !isDarkTheme
      }
    }
  }

  private fun otaRootDir(): File = File(filesDir, "ota")
  private fun otaBundlesDir(): File = File(otaRootDir(), "bundles")
  private fun otaStagingDir(): File = File(otaRootDir(), "staging")
  private fun otaStateFile(): File = File(otaRootDir(), "state.json")

  private fun sanitizeOtaVersionFolder(raw: String): String {
    return raw.trim().replace(Regex("[^a-zA-Z0-9._-]"), "_").ifEmpty { "1.0.0" }
  }

  private fun currentNativeVersionName(): String {
    return try {
      val info = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        packageManager.getPackageInfo(packageName, PackageManager.PackageInfoFlags.of(0))
      } else {
        @Suppress("DEPRECATION")
        packageManager.getPackageInfo(packageName, 0)
      }
      info.versionName ?: "1.0.0"
    } catch (_: Exception) {
      "1.0.0"
    }
  }

  private fun readOtaStateLocked(): JSONObject {
    val file = otaStateFile()
    if (!file.exists()) return JSONObject()
    return try {
      JSONObject(file.readText(Charsets.UTF_8))
    } catch (_: Exception) {
      JSONObject()
    }
  }

  private fun writeOtaStateLocked(state: JSONObject) {
    try {
      val root = otaRootDir()
      if (!root.exists()) root.mkdirs()
      val tmp = File(root, "state.json.tmp")
      tmp.writeText(state.toString(), Charsets.UTF_8)
      val target = otaStateFile()
      if (target.exists()) target.delete()
      if (!tmp.renameTo(target)) {
        tmp.copyTo(target, overwrite = true)
        tmp.delete()
      }
    } catch (e: Exception) {
      Log.w("OtaManager", "Failed to save OTA state: ${e.message}")
    }
  }

  private fun jsonArrayContains(arr: JSONArray?, value: String): Boolean {
    if (arr == null || value.isEmpty()) return false
    for (i in 0 until arr.length()) {
      if (arr.optString(i) == value) return true
    }
    return false
  }

  private fun appendFailedOtaVersion(state: JSONObject, version: String) {
    if (version.isEmpty()) return
    val arr = state.optJSONArray("failedVersions") ?: JSONArray()
    if (!jsonArrayContains(arr, version)) {
      arr.put(version)
    }
    state.put("failedVersions", arr)
  }

  private fun pruneUnusedOtaBundlesLocked(keepVersions: Set<String>) {
    try {
      val bundles = otaBundlesDir()
      if (!bundles.exists()) return
      val keepFolders = keepVersions.filter { it.isNotBlank() }.map { sanitizeOtaVersionFolder(it) }.toSet()
      bundles.listFiles()?.forEach { child ->
        if (child.isDirectory && child.name !in keepFolders) {
          child.deleteRecursively()
        }
      }
    } catch (_: Exception) {
    }
  }

  private fun prepareActiveOtaBundleForBoot() {
    try {
      synchronized(otaStateLock) {
        val nativeVer = currentNativeVersionName()
        val state = readOtaStateLocked()
        val storedNativeVer = state.optString("nativeVersion", "")

        if (storedNativeVer.isNotEmpty() && storedNativeVer != nativeVer) {
          otaBundlesDir().deleteRecursively()
          otaStagingDir().deleteRecursively()
          val cleanState = JSONObject().put("nativeVersion", nativeVer)
          writeOtaStateLocked(cleanState)
          activeOtaRootDir = null
          activeOtaVersionTag = null
          return
        }

        state.put("nativeVersion", nativeVer)

        var activeVer = state.optString("activeVersion", "")
        val stagedVer = state.optString("stagedVersion", "")
        var pendingBootVer = state.optString("pendingBootVersion", "")
        var bootFailures = state.optInt("bootFailures", 0)
        val failedArr = state.optJSONArray("failedVersions")

        if (stagedVer.isNotEmpty() && !jsonArrayContains(failedArr, stagedVer)) {
          val stagedDir = File(otaBundlesDir(), sanitizeOtaVersionFolder(stagedVer))
          if (File(stagedDir, "index.html").exists()) {
            activeVer = stagedVer
            pendingBootVer = stagedVer
            bootFailures = 1
            state.put("activeVersion", activeVer)
            state.put("stagedVersion", "")
            state.put("pendingBootVersion", pendingBootVer)
            state.put("bootFailures", bootFailures)
          } else {
            state.put("stagedVersion", "")
          }
        } else if (activeVer.isNotEmpty() && activeVer == pendingBootVer) {
          bootFailures += 1
          if (bootFailures >= 2) {
            appendFailedOtaVersion(state, activeVer)
            File(otaBundlesDir(), sanitizeOtaVersionFolder(activeVer)).deleteRecursively()
            activeVer = ""
            pendingBootVer = ""
            bootFailures = 0
            state.put("activeVersion", "")
            state.put("pendingBootVersion", "")
            state.put("bootFailures", 0)
          } else {
            state.put("bootFailures", bootFailures)
          }
        }

        writeOtaStateLocked(state)

        if (activeVer.isNotEmpty() && !jsonArrayContains(state.optJSONArray("failedVersions"), activeVer)) {
          val candidateRoot = File(otaBundlesDir(), sanitizeOtaVersionFolder(activeVer))
          if (File(candidateRoot, "index.html").exists()) {
            activeOtaRootDir = candidateRoot
            activeOtaVersionTag = activeVer
            pruneUnusedOtaBundlesLocked(setOf(activeVer))
            if (pendingBootVer == activeVer) {
              armOtaBootWatchdog(activeVer)
            }
            return
          } else {
            state.put("activeVersion", "")
            state.put("pendingBootVersion", "")
            state.put("bootFailures", 0)
            writeOtaStateLocked(state)
          }
        }

        activeOtaRootDir = null
        activeOtaVersionTag = null
      }
    } catch (t: Throwable) {
      Log.e("OtaManager", "Boot OTA recovery fallback triggered: ${t.message}", t)
      activeOtaRootDir = null
      activeOtaVersionTag = null
    }
  }

  private fun armOtaBootWatchdog(bootingVersion: String) {
    otaBootWatchdog?.let { mainHandler.removeCallbacks(it) }
    val watchdog = Runnable {
      var shouldReloadFallback = false
      synchronized(otaStateLock) {
        val state = readOtaStateLocked()
        if (state.optString("pendingBootVersion", "") == bootingVersion &&
          state.optString("activeVersion", "") == bootingVersion
        ) {
          Log.w("OtaManager", "Boot watchdog timed out for OTA $bootingVersion; reverting to APK assets")
          appendFailedOtaVersion(state, bootingVersion)
          state.put("activeVersion", "")
          state.put("pendingBootVersion", "")
          state.put("bootFailures", 0)
          writeOtaStateLocked(state)
          File(otaBundlesDir(), sanitizeOtaVersionFolder(bootingVersion)).deleteRecursively()
          activeOtaRootDir = null
          activeOtaVersionTag = null
          shouldReloadFallback = true
        }
      }
      if (shouldReloadFallback) {
        mainWebView?.let { wv ->
          reloadWebViewAtOrigin(wv)
        }
      }
    }
    otaBootWatchdog = watchdog
    mainHandler.postDelayed(watchdog, 15000L)
  }

  private fun reloadWebViewAtOrigin(wv: WebView) {
    val originUrl = try {
      val current = wv.url?.trim()
      if (!current.isNullOrEmpty() && !current.startsWith("about:")) {
        val parsed = Uri.parse(current)
        val scheme = parsed.scheme
        val host = parsed.host
        if (!scheme.isNullOrEmpty() && !host.isNullOrEmpty()) {
          "$scheme://$host/"
        } else {
          "https://tauri.localhost/"
        }
      } else {
        "https://tauri.localhost/"
      }
    } catch (_: Exception) {
      "https://tauri.localhost/"
    }
    wv.clearCache(true)
    wv.loadUrl(originUrl)
  }

  private fun resolveOtaWebResource(bundleRoot: File, rawPath: String?): WebResourceResponse? {
    return try {
      val cleanPath = (rawPath ?: "/").trimStart('/').replace('\\', '/')
      if (cleanPath.contains("..")) return null

      val candidates = mutableListOf<File>()
      if (cleanPath.isEmpty()) {
        candidates.add(File(bundleRoot, "index.html"))
      } else {
        val trimmed = cleanPath.trimEnd('/')
        candidates.add(File(bundleRoot, trimmed))
        candidates.add(File(bundleRoot, "$trimmed/index.html"))
        if (!trimmed.contains('.')) {
          candidates.add(File(bundleRoot, "$trimmed.html"))
        }
      }

      val rootCanonical = bundleRoot.canonicalPath
      val target = candidates.firstOrNull { file ->
        file.exists() && file.isFile && file.canonicalPath.startsWith("$rootCanonical${File.separator}")
      } ?: return null

      val mime = guessMimeType(target.name)
      val encoding = if (
        mime.startsWith("text/") ||
        mime == "application/javascript" ||
        mime == "application/json" ||
        mime == "image/svg+xml"
      ) "UTF-8" else null

      val headers = hashMapOf(
        "Cache-Control" to "no-store",
        "Access-Control-Allow-Origin" to "*"
      )
      WebResourceResponse(mime, encoding, 200, "OK", headers, BufferedInputStream(FileInputStream(target)))
    } catch (_: Throwable) {
      null
    }
  }

  private fun guessMimeType(fileName: String): String {
    val ext = fileName.substringAfterLast('.', "").lowercase()
    return when (ext) {
      "html", "htm" -> "text/html"
      "js", "mjs" -> "application/javascript"
      "css" -> "text/css"
      "json" -> "application/json"
      "webmanifest" -> "application/manifest+json"
      "svg" -> "image/svg+xml"
      "png" -> "image/png"
      "jpg", "jpeg" -> "image/jpeg"
      "webp" -> "image/webp"
      "gif" -> "image/gif"
      "ico" -> "image/x-icon"
      "woff2" -> "font/woff2"
      "woff" -> "font/woff"
      "ttf" -> "font/ttf"
      "txt" -> "text/plain"
      "xml" -> "application/xml"
      else -> "application/octet-stream"
    }
  }

  private fun sha256Hex(file: File): String {
    val digest = MessageDigest.getInstance("SHA-256")
    FileInputStream(file).use { fis ->
      val buf = ByteArray(16 * 1024)
      while (true) {
        val n = fis.read(buf)
        if (n <= 0) break
        digest.update(buf, 0, n)
      }
    }
    return digest.digest().joinToString("") { "%02x".format(it) }
  }

  private fun openOtaHttpGet(targetUrl: String, readTimeoutMs: Int): HttpURLConnection {
    var currentUrl = targetUrl
    for (hop in 0..5) {
      val conn = (URL(currentUrl).openConnection() as HttpURLConnection).apply {
        instanceFollowRedirects = false
        connectTimeout = 15000
        readTimeout = readTimeoutMs
        requestMethod = "GET"
        setRequestProperty("User-Agent", "CafeteriaCEV-AndroidUpdater")
        setRequestProperty("Accept", "*/*")
      }
      val code = conn.responseCode
      if (code == HttpURLConnection.HTTP_MOVED_PERM ||
        code == HttpURLConnection.HTTP_MOVED_TEMP ||
        code == HttpURLConnection.HTTP_SEE_OTHER ||
        code == 307 ||
        code == 308
      ) {
        val nextLoc = conn.getHeaderField("Location")
        conn.disconnect()
        if (nextLoc.isNullOrBlank()) {
          throw IllegalStateException("OTA download redirect missing location ($code)")
        }
        currentUrl = URL(URL(currentUrl), nextLoc).toString()
        continue
      }
      return conn
    }
    throw IllegalStateException("Too many redirects while downloading OTA bundle")
  }

  private fun unzipSafely(zipFile: File, destDir: File) {
    if (destDir.exists()) destDir.deleteRecursively()
    destDir.mkdirs()
    val destCanonical = destDir.canonicalPath
    ZipInputStream(BufferedInputStream(FileInputStream(zipFile))).use { zis ->
      val buffer = ByteArray(16 * 1024)
      while (true) {
        val entry = zis.nextEntry ?: break
        val entryName = entry.name.replace('\\', '/').trimStart('/')
        if (entryName.isEmpty() || entryName.contains("..")) {
          zis.closeEntry()
          continue
        }
        val outFile = File(destDir, entryName)
        val outCanonical = outFile.canonicalPath
        if (!outCanonical.startsWith("$destCanonical${File.separator}") && outCanonical != destCanonical) {
          throw SecurityException("Blocked invalid zip path: ${entry.name}")
        }
        if (entry.isDirectory) {
          outFile.mkdirs()
        } else {
          outFile.parentFile?.mkdirs()
          FileOutputStream(outFile).use { fos ->
            while (true) {
              val n = zis.read(buffer)
              if (n <= 0) break
              fos.write(buffer, 0, n)
            }
          }
        }
        zis.closeEntry()
      }
    }
  }

  private fun emitOtaStateToWeb(webView: WebView?, payload: JSONObject) {
    val target = webView ?: mainWebView ?: return
    target.post {
      target.evaluateJavascript(
        "window.__onOtaUpdateState && window.__onOtaUpdateState(${payload});",
        null
      )
    }
  }

  inner class OtaUpdaterBridge(private val webView: WebView) {
    @JavascriptInterface
    fun confirmBoot() {
      otaBootWatchdog?.let { mainHandler.removeCallbacks(it) }
      lifecycleScope.launch(Dispatchers.IO) {
        synchronized(otaStateLock) {
          val state = readOtaStateLocked()
          if (state.optString("pendingBootVersion", "").isNotEmpty() || state.optInt("bootFailures", 0) != 0) {
            state.put("pendingBootVersion", "")
            state.put("bootFailures", 0)
            writeOtaStateLocked(state)
          }
        }
      }
    }

    @JavascriptInterface
    fun getOtaStatus(): String {
      return synchronized(otaStateLock) {
        val state = readOtaStateLocked()
        JSONObject()
          .put("nativeVersion", currentNativeVersionName())
          .put("activeOtaVersion", activeOtaVersionTag ?: "")
          .put("stagedOtaVersion", state.optString("stagedVersion", ""))
          .put("lastError", lastOtaError)
          .put("lastSyncAt", lastOtaSyncAtMs)
          .put("isSyncing", otaSyncInFlight.get())
          .toString()
      }
    }

    @JavascriptInterface
    fun applyStagedUpdateNow(): Boolean {
      var promotedDir: File? = null
      var promotedVer: String? = null
      synchronized(otaStateLock) {
        val state = readOtaStateLocked()
        val stagedVer = state.optString("stagedVersion", "")
        if (stagedVer.isEmpty()) return false
        val dir = File(otaBundlesDir(), sanitizeOtaVersionFolder(stagedVer))
        if (!File(dir, "index.html").exists()) return false
        state.put("activeVersion", stagedVer)
        state.put("stagedVersion", "")
        state.put("pendingBootVersion", stagedVer)
        state.put("bootFailures", 1)
        writeOtaStateLocked(state)
        promotedDir = dir
        promotedVer = stagedVer
      }
      activeOtaRootDir = promotedDir
      activeOtaVersionTag = promotedVer
      armOtaBootWatchdog(promotedVer!!)
      runOnUiThread {
        reloadWebViewAtOrigin(webView)
      }
      return true
    }

    @JavascriptInterface
    fun forceSyncOta(apiBaseUrl: String) {
      runOtaSync(apiBaseUrl, force = true)
    }

    @JavascriptInterface
    fun syncOta(apiBaseUrl: String) {
      runOtaSync(apiBaseUrl, force = false)
    }

    private fun runOtaSync(apiBaseUrl: String, force: Boolean) {
      val cleanBase = apiBaseUrl.trim().trimEnd('/')
      if (!cleanBase.startsWith("https://") && !cleanBase.startsWith("http://")) return

      val now = System.currentTimeMillis()
      if (!force && now - lastOtaSyncAttemptMs < 30_000L) return
      if (!otaSyncInFlight.compareAndSet(false, true)) return
      lastOtaSyncAttemptMs = now
      lastOtaError = ""

      try {
        getSharedPreferences("cafteria_ota_prefs", Context.MODE_PRIVATE)
          .edit()
          .putString("api_base_url", cleanBase)
          .apply()
      } catch (_: Exception) {
      }

      lifecycleScope.launch(Dispatchers.IO) {
        try {
          val nativeVer = currentNativeVersionName()
          val manifestUrl = "$cleanBase/api/v1/store-status/ota-manifest?native_version=${Uri.encode(nativeVer)}&t=$now"
          val conn = openOtaHttpGet(manifestUrl, 15000)
          val status = conn.responseCode
          val body = try {
            if (status in 200..299) {
              conn.inputStream.bufferedReader().readText()
            } else {
              throw IllegalStateException("Manifest server returned HTTP $status")
            }
          } finally {
            conn.disconnect()
          }
          lastOtaSyncAtMs = System.currentTimeMillis()
          if (body.isEmpty()) {
            throw IllegalStateException("Empty OTA manifest response")
          }

          val rootJson = JSONObject(body)
          if (!rootJson.optBoolean("success", false)) {
            throw IllegalStateException("OTA manifest returned success=false")
          }
          val manifest = rootJson.optJSONObject("data") ?: throw IllegalStateException("Missing manifest data")
          if (!manifest.optBoolean("compatible", true)) {
            val minNative = manifest.optString("min_native_version", "")
            lastOtaError = "Requires native APK v$minNative (installed v$nativeVer)"
            emitOtaStateToWeb(
              webView,
              JSONObject()
                .put("status", "incompatible")
                .put("otaVersion", manifest.optString("ota_version", ""))
                .put("error", lastOtaError)
            )
            return@launch
          }
          if (!manifest.optBoolean("update_available", false)) {
            emitOtaStateToWeb(webView, JSONObject().put("status", "up_to_date"))
            return@launch
          }

          val otaVer = manifest.optString("ota_version", "").trim()
          val bundleUrl = manifest.optString("bundle_url", "").trim()
          val expectedSha = manifest.optString("sha256", "").trim().lowercase()
          val applyMode = manifest.optString("apply_mode", "next_launch").trim()
          if (otaVer.isEmpty() || bundleUrl.isEmpty() || expectedSha.length != 64) {
            throw IllegalStateException("Incomplete OTA manifest fields")
          }

          synchronized(otaStateLock) {
            val state = readOtaStateLocked()
            val curActive = state.optString("activeVersion", "")
            val curStaged = state.optString("stagedVersion", "")
            val failed = state.optJSONArray("failedVersions")
            if (jsonArrayContains(failed, otaVer) && jsonArrayContains(failed, "$otaVer:$expectedSha")) {
              lastOtaError = "Bundle v$otaVer blocked after prior boot failure"
              emitOtaStateToWeb(
                webView,
                JSONObject()
                  .put("status", "error")
                  .put("error", lastOtaError)
              )
              return@launch
            }
            if (otaVer == curActive) {
              emitOtaStateToWeb(
                webView,
                JSONObject()
                  .put("status", "up_to_date")
                  .put("otaVersion", otaVer)
              )
              return@launch
            }
            if (otaVer == curStaged) {
              emitOtaStateToWeb(
                webView,
                JSONObject()
                  .put("status", "staged")
                  .put("otaVersion", otaVer)
                  .put("applyMode", applyMode)
              )
              return@launch
            }
          }

          val stagingRoot = otaStagingDir()
          if (!stagingRoot.exists()) stagingRoot.mkdirs()
          val zipTmp = File(stagingRoot, "bundle-${sanitizeOtaVersionFolder(otaVer)}.zip.tmp")
          val extractTmp = File(stagingRoot, "extract-${sanitizeOtaVersionFolder(otaVer)}")
          if (zipTmp.exists()) zipTmp.delete()
          if (extractTmp.exists()) extractTmp.deleteRecursively()

          val dlConn = openOtaHttpGet(bundleUrl, 60000)
          try {
            val dlCode = dlConn.responseCode
            if (dlCode !in 200..299) {
              throw IllegalStateException("OTA bundle download failed with HTTP $dlCode")
            }
            var totalRead = 0L
            dlConn.inputStream.use { input ->
              FileOutputStream(zipTmp).use { fos ->
                val buf = ByteArray(16 * 1024)
                while (true) {
                  val n = input.read(buf)
                  if (n <= 0) break
                  totalRead += n
                  if (totalRead > 60L * 1024L * 1024L) {
                    throw IllegalStateException("OTA bundle exceeded size limit")
                  }
                  fos.write(buf, 0, n)
                }
              }
            }
          } finally {
            dlConn.disconnect()
          }

          val actualSha = sha256Hex(zipTmp)
          if (!actualSha.equals(expectedSha, ignoreCase = true)) {
            zipTmp.delete()
            throw SecurityException("OTA SHA-256 verification failed")
          }

          unzipSafely(zipTmp, extractTmp)
          zipTmp.delete()

          var resolvedSourceDir = extractTmp
          if (!File(resolvedSourceDir, "index.html").exists()) {
            val subDirs = resolvedSourceDir.listFiles()?.filter { it.isDirectory }.orEmpty()
            if (subDirs.size == 1 && File(subDirs[0], "index.html").exists()) {
              resolvedSourceDir = subDirs[0]
            } else {
              extractTmp.deleteRecursively()
              throw IllegalStateException("OTA bundle missing index.html at root")
            }
          }

          val finalBundleDir = File(otaBundlesDir(), sanitizeOtaVersionFolder(otaVer))
          if (finalBundleDir.exists()) finalBundleDir.deleteRecursively()
          finalBundleDir.parentFile?.mkdirs()
          if (!resolvedSourceDir.renameTo(finalBundleDir)) {
            resolvedSourceDir.copyRecursively(finalBundleDir, overwrite = true)
          }
          if (extractTmp.exists()) {
            extractTmp.deleteRecursively()
          }

          synchronized(otaStateLock) {
            val state = readOtaStateLocked()
            state.put("stagedVersion", otaVer)
            writeOtaStateLocked(state)
            pruneUnusedOtaBundlesLocked(setOf(state.optString("activeVersion", ""), otaVer))
          }

          lastOtaSyncAtMs = System.currentTimeMillis()
          lastOtaError = ""

          emitOtaStateToWeb(
            webView,
            JSONObject()
              .put("status", "staged")
              .put("otaVersion", otaVer)
              .put("applyMode", applyMode)
          )
        } catch (e: Exception) {
          lastOtaError = e.message ?: "Background OTA sync failed"
          Log.w("OtaManager", "Background OTA sync skipped/failed: $lastOtaError")
          emitOtaStateToWeb(
            webView,
            JSONObject()
              .put("status", "error")
              .put("error", lastOtaError)
          )
        } finally {
          otaSyncInFlight.set(false)
        }
      }
    }
  }
}