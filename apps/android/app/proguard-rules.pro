# PhishGuard Android ProGuard/R8 rules
# AGENT_ANDROID — Sprint 11: Android Gradle project scaffold
# AGENT_ANDROID — Sprint 14: Release signing setup (S14-T3)

# ── Keep JNI native methods ──────────────────────────────────────────────────
-keepclasseswithmembernames class com.phishguard.scanner.RustBridge {
    native <methods>;
}

# ── Keep Room entities ───────────────────────────────────────────────────────
-keep class com.phishguard.data.entity.** { *; }

# ── Keep data classes used for JSON serialization ────────────────────────────
-keep class com.phishguard.data.model.** { *; }
-keep class com.phishguard.scanner.model.** { *; }

# ── Keep Kotlin coroutines ───────────────────────────────────────────────────
-keepnames class kotlinx.coroutines.internal.MainDispatcherFactory {}
-keepnames class kotlinx.coroutines.CoroutineExceptionHandler {}

# ── Keep Compose runtime ─────────────────────────────────────────────────────
-dontwarn androidx.compose.**

# ── No telemetry: strip any analytics SDKs if accidentally included ──────────
-assumenosideeffects class com.google.firebase.analytics.FirebaseAnalytics {
    *;
}

# ── General Android rules ────────────────────────────────────────────────────
-keepattributes *Annotation*
-keepattributes SourceFile,LineNumberTable
-keep public class * extends android.app.Application
-keep public class * extends android.app.Activity
-keep public class * extends android.app.Service
-keep public class * extends android.content.BroadcastReceiver
-keep public class * extends android.content.ContentProvider

# ── Kotlin serialization ─────────────────────────────────────────────────────
-keepclassmembers class kotlinx.serialization.json.** {
    *** Companion;
}
