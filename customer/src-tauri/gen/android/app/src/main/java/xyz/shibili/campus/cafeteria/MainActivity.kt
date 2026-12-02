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
import androidx.lifecycle.lifecycleScope
import com.google.android.libraries.identity.googleid.GetGoogleIdOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import kotlinx.coroutines.launch
import org.json.JSONObject

class MainActivity : TauriActivity() {
  private var popupWebView: WebView? = null

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)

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

    webView.addJavascriptInterface(GoogleAuthBridge(webView), "AndroidGoogleAuth")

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

  inner class GoogleAuthBridge(private val webView: WebView) {
    @JavascriptInterface
    fun signIn(webClientId: String, hashedNonce: String) {
      val credentialManager = CredentialManager.create(this@MainActivity)
      val googleIdOption = GetGoogleIdOption.Builder()
        .setFilterByAuthorizedAccounts(false)
        .setServerClientId(webClientId)
        .setNonce(hashedNonce)
        .build()

      val request = GetCredentialRequest.Builder()
        .addCredentialOption(googleIdOption)
        .build()

      lifecycleScope.launch {
        try {
          val result = credentialManager.getCredential(
            request = request,
            context = this@MainActivity
          )
          val credential = GoogleIdTokenCredential.createFrom(result.credential.data)
          val safeToken = JSONObject.quote(credential.idToken)
          webView.post {
            webView.evaluateJavascript(
              "window.__onNativeGoogleToken && window.__onNativeGoogleToken($safeToken, null);",
              null
            )
          }
        } catch (e: Exception) {
          val safeErr = JSONObject.quote(e.message ?: "Native Google auth failed")
          webView.post {
            webView.evaluateJavascript(
              "window.__onNativeGoogleToken && window.__onNativeGoogleToken(null, $safeErr);",
              null
            )
          }
        }
      }
    }
  }
}