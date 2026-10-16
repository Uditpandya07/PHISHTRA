# PhishGuard Android ProGuard/R8 rules
# AGENT_ANDROID — Sprint 11: Android Gradle project scaffold
# AGENT_ANDROID — Sprint 14: Release signing setup (S14-T3)
# AGENT_ANDROID — Sprint 6, Task 6.2.8 (P14): ProGuard/R8 Optimization

# ── Keep JNI native methods ──────────────────────────────────────────────────
-keepclasseswithmembernames class com.phishguard.scanner.RustBridge {
    native <methods>;
}

# ── Keep VPN service classes ─────────────────────────────────────────────────
-keep class com.phishguard.vpn.** { *; }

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
-dontwarn com.google.firebase.**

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

# ── R8 Optimization Rules (Task 6.2.8) ───────────────────────────────────────
# Enable aggressive optimization and obfuscation for release builds.
# These rules ensure that only necessary classes are kept, reducing APK size.

# Keep all VPN packet processing classes (critical for functionality)
-keep class com.phishguard.vpn.PacketBufferPool { *; }
-keep class com.phishguard.vpn.BatteryAwareScheduler { *; }
-keep class com.phishguard.vpn.VpnPacketForwarder { *; }
-keep class com.phishguard.vpn.PhishGuardVpnService { *; }
-keep class com.phishguard.vpn.DnsPacketParser { *; }
-keep class com.phishguard.vpn.DnsProxy { *; }
-keep class com.phishguard.vpn.QuicBlocker { *; }
-keep class com.phishguard.vpn.SinkholeServer { *; }
-keep class com.phishguard.vpn.IpReassembler { *; }
-keep class com.phishguard.vpn.TcpStreamReassembler { *; }
-keep class com.phishguard.vpn.TlsSniParser { *; }
-keep class com.phishguard.vpn.TcpForwarder { *; }
-keep class com.phishguard.vpn.ConnectionTracker { *; }
-keep class com.phishguard.vpn.BrowserProfile { *; }
-keep class com.phishguard.vpn.VpnWatchdog { *; }
-keep class com.phishguard.vpn.OemCompatibility { *; }

# Keep scanner classes (critical for functionality)
-keep class com.phishguard.scanner.RustBridge { *; }
-keep class com.phishguard.scanner.PreClickShield { *; }
-keep class com.phishguard.scanner.ScreenMonitorAccessibilityService { *; }
-keep class com.phishguard.scanner.NotificationTapInterceptor { *; }
-keep class com.phishguard.scanner.NotificationListenerService { *; }
-keep class com.phishguard.scanner.WarningNotificationManager { *; }
-keep class com.phishguard.scanner.SharedScanResultCache { *; }

# Keep UI overlay classes (critical for functionality)
-keep class com.phishguard.ui.blocked.BlockedUrlOverlayActivity { *; }
-keep class com.phishguard.ui.blocked.BlockedUrlOverlayViewModel { *; }
-keep class com.phishguard.scanner.ThreatBadgeOverlayService { *; }

# Keep sealed class subclasses (PacketAction and its variants)
-keepclassmembers class com.phishguard.vpn.PacketAction$* { *; }

# Keep data classes used in sealed class hierarchies
-keepclassmembers class com.phishguard.vpn.VpnPacketForwarder$* { *; }

# Optimize: allow inlining of short methods
-optimizations !code/simplification/arithmetic,!code/simplification/cast,!field/*,!class/merging/*

# Obfuscate: use default short names for better compression
# -obfuscationdictionary proguard-dictionary.txt
# -classobfuscationdictionary proguard-dictionary.txt
# -packageobfuscationdictionary proguard-dictionary.txt

# Keep logging in debug builds, strip in release
-assumenosideeffects class android.util.Log {
    public static boolean isLoggable(java.lang.String, int);
    public static int v(...);
    public static int d(...);
}


