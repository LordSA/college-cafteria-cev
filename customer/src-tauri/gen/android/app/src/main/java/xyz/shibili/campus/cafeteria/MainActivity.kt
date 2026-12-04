package xyz.shibili.campus.cafeteria

import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.os.Message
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
import kotlinx.coroutines.launch
import org.json.JSONObject

class MainActivity : TauriActivity(), PaymentResultWithDataListener {
  private var popupWebView: WebView? = null
  private var mainWebView: WebView? = null
  private var activeRazorpayOrderId: String? = null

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
}