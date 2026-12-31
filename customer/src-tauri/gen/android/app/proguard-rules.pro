-keepattributes *Annotation*
-keepattributes JavascriptInterface

-keep class xyz.campus.cafeteria.MainActivity {
  *;
}

-keep class xyz.campus.cafeteria.MainActivity$GoogleAuthBridge {
  *;
}

-keepclassmembers class xyz.campus.cafeteria.MainActivity$GoogleAuthBridge {
  @android.webkit.JavascriptInterface <methods>;
}

-keep class xyz.campus.cafeteria.MainActivity$RazorpayBridge {
  *;
}

-keepclassmembers class xyz.campus.cafeteria.MainActivity$RazorpayBridge {
  @android.webkit.JavascriptInterface <methods>;
}

-keep class xyz.campus.cafeteria.MainActivity$OtaUpdaterBridge {
  *;
}

-keepclassmembers class xyz.campus.cafeteria.MainActivity$OtaUpdaterBridge {
  @android.webkit.JavascriptInterface <methods>;
}

-keep class xyz.campus.cafeteria.MainActivity$AppUpdaterBridge {
  *;
}

-keepclassmembers class xyz.campus.cafeteria.MainActivity$AppUpdaterBridge {
  @android.webkit.JavascriptInterface <methods>;
}

-keep class xyz.campus.cafeteria.MainActivity$NotificationBridge {
  *;
}

-keepclassmembers class xyz.campus.cafeteria.MainActivity$NotificationBridge {
  @android.webkit.JavascriptInterface <methods>;
}

-keep class xyz.campus.cafeteria.MainActivity$SystemBarsBridge {
  *;
}

-keepclassmembers class xyz.campus.cafeteria.MainActivity$SystemBarsBridge {
  @android.webkit.JavascriptInterface <methods>;
}

-keep class xyz.campus.cafeteria.MainActivity$PermissionsBridge {
  *;
}

-keepclassmembers class xyz.campus.cafeteria.MainActivity$PermissionsBridge {
  @android.webkit.JavascriptInterface <methods>;
}

-keepclassmembers class * {
  @android.webkit.JavascriptInterface <methods>;
}

-dontwarn com.razorpay.**
-keep class com.razorpay.** {
  *;
}

-keepclasseswithmembers class * {
  public void onPayment*(...);
}

-keep class androidx.credentials.** { *; }
-keep class com.google.android.libraries.identity.googleid.** { *; }
