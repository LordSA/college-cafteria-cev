package xyz.shibili.campus.cafeteria

import android.annotation.SuppressLint
import android.os.Bundle
import android.os.Message
import android.view.View
import android.webkit.CookieManager
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.enableEdgeToEdge

class MainActivity : TauriActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
  }

  @SuppressLint("SetJavaScriptEnabled")
  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)

    // Enable hardware acceleration for smoother scrolling and animations
    webView.setLayerType(View.LAYER_TYPE_HARDWARE, null)

    webView.settings.apply {
      javaScriptEnabled = true
      domStorageEnabled = true
      javaScriptCanOpenWindowsAutomatically = true
      setSupportMultipleWindows(true)
    }

    // Required for Razorpay checkout session & test mode cookies
    CookieManager.getInstance().apply {
      setAcceptCookie(true)
      setAcceptThirdPartyCookies(webView, true)
    }

    // Handle Razorpay's window.open() popup windows (Test Mode Success/Failure & 3DS)
    val baseChromeClient = webView.webChromeClient
    webView.webChromeClient = object : WebChromeClient() {
      override fun onCreateWindow(
        view: WebView?,
        isDialog: Boolean,
        isUserGesture: Boolean,
        resultMsg: Message?
      ): Boolean {
        val transport = resultMsg?.obj as? WebView.WebViewTransport ?: return false
        val popupWebView = WebView(this@MainActivity).apply {
          settings.javaScriptEnabled = true
          settings.domStorageEnabled = true
          webViewClient = object : WebViewClient() {
            override fun onPageFinished(v: WebView?, url: String?) {
              // Automatically clean up the hidden popup once Razorpay posts the result back
              if (url?.contains("razorpay.com") == false) {
                destroy()
              }
            }
          }
          webChromeClient = object : WebChromeClient() {
            override fun onCloseWindow(window: WebView?) {
              window?.destroy()
            }
          }
        }
        CookieManager.getInstance().setAcceptThirdPartyCookies(popupWebView, true)
        transport.webView = popupWebView
        resultMsg.sendToTarget()
        return true
      }

      override fun onProgressChanged(view: WebView?, newProgress: Int) {
        baseChromeClient?.onProgressChanged(view, newProgress)
      }
    }
  }
}