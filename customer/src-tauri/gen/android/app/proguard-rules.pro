-keepattributes *Annotation*

-keep class xyz.shibili.campus.cafeteria.MainActivity$GoogleAuthBridge {
  *;
}

-keepclassmembers class xyz.shibili.campus.cafeteria.MainActivity$GoogleAuthBridge {
  @android.webkit.JavascriptInterface <methods>;
}

-keep class androidx.credentials.** { *; }
-keep class com.google.android.libraries.identity.googleid.** { *; }
