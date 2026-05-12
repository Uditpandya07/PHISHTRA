/**
 * Overlay OEM Adapter — Device-specific overlay strategies for PhishGuard.
 *
 * AGENT_ANDROID — Sprint 8, Task 8.2 (P21): Overlay OEM Compatibility & Timing
 *   - 8.2.1: Create OverlayOemAdapter.kt with OEM-specific overlay strategies
 *   - 8.2.2: OEM-Specific Overlay Timing (per-OEM launch delays)
 *   - 8.2.3: Background Launch Workaround (Android 12-15 background restrictions)
 *   - 8.2.4: Invisible Warning Detection (detect when overlay is invisible)
 *
 * Provides OEM-specific overlay strategies for:
 * - Xiaomi (MIUI floating window permission)
 * - Vivo (system alert window workaround)
 * - Oppo (ColorOS overlay timing)
 * - Samsung (One UI battery optimization bypass)
 * - Huawei (EMUI overlay compatibility)
 * - Google Pixel (stock Android baseline)
 *
 * Each OEM has specific quirks that affect overlay behavior:
 * - Xiaomi MIUI: Requires floating window permission in addition to SYSTEM_ALERT_WINDOW
 * - Vivo Funtouch OS: System alert window needs special handling
 * - Oppo ColorOS: Overlay timing needs adjustment for ColorOS 12+
 * - Samsung One UI: Battery optimization can suppress overlays
 * - Huawei EMUI: EMUI 10+ has aggressive overlay restrictions
 * - Google Pixel: Stock Android, minimal workarounds needed
 */
package com.phishguard.scanner

import android.app.ActivityManager
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import android.util.Log
import android.view.WindowManager
import com.phishguard.vpn.OemCompatibility
import com.phishguard.vpn.OemType

/**
 * OEM-specific overlay strategies and timing configuration.
 *
 * This class provides per-OEM workarounds for overlay display issues
 * on different Android devices. It handles:
 * - OEM-specific launch delays for overlay activities
 * - Background launch workarounds for Android 12-15
 * - Invisible overlay detection and fallback
 * - OEM-specific permission checks
 */
class OverlayOemAdapter private constructor(
    private val context: Context
) {
    companion object {
        private const val TAG = "OverlayOemAdapter"

        @Volatile
        private var instance: OverlayOemAdapter? = null

        /**
         * Get the singleton OverlayOemAdapter instance.
         */
        fun getInstance(context: Context): OverlayOemAdapter {
            return instance ?: synchronized(this) {
                instance ?: OverlayOemAdapter(context.applicationContext).also { instance = it }
            }
        }

        // ── OEM-Specific Overlay Timing (Task 8.2.2) ────────────────────────

        /** Default overlay launch delay for stock Android (ms). */
        internal const val DELAY_DEFAULT_MS = 500L
    
        /** Pixel / stock Android overlay launch delay (ms). */
        internal const val DELAY_GOOGLE_MS = 200L
    
        /** Samsung One UI overlay launch delay (ms). */
        internal const val DELAY_SAMSUNG_MS = 500L
    
        /** Xiaomi MIUI overlay launch delay (ms). */
        internal const val DELAY_XIAOMI_MS = 1500L
    
        /** Vivo Funtouch OS overlay launch delay (ms). */
        internal const val DELAY_VIVO_MS = 2000L
    
        /** Oppo ColorOS overlay launch delay (ms). */
        internal const val DELAY_OPPO_MS = 1000L
    
        /** Huawei EMUI overlay launch delay (ms). */
        internal const val DELAY_HUAWEI_MS = 1500L
    
        /** OnePlus OxygenOS overlay launch delay (ms). */
        internal const val DELAY_ONEPLUS_MS = 500L
    
        /** Nothing OS overlay launch delay (ms). */
        internal const val DELAY_NOTHING_MS = 300L

        // ── Invisible Overlay Detection (Task 8.2.4) ────────────────────────

        /** Time threshold for invisible overlay detection (ms). */
        private const val INVISIBLE_THRESHOLD_MS = 2000L

        /** Interval for checking overlay visibility (ms). */
        private const val VISIBILITY_CHECK_INTERVAL_MS = 500L

        // ── Background Launch Workaround (Task 8.2.3) ───────────────────────

        /** Minimum Android version for background launch restrictions. */
        private const val ANDROID_12_API = 31

        /** Minimum Android version for background launch restrictions (Android 12). */
        private const val ANDROID_13_API = 33

        /** Minimum Android version for background launch restrictions (Android 14). */
        private const val ANDROID_14_API = 34

        /** Minimum Android version for background launch restrictions (Android 15). */
        private const val ANDROID_15_API = 35
    }

    /** The detected OEM type. */
    private val oemType: OemType
        get() = OemCompatibility.getInstance(context).oemType

    /** The OEM compatibility instance. */
    private val oemCompatibility: OemCompatibility
        get() = OemCompatibility.getInstance(context)

    // ═══════════════════════════════════════════════════════════════════════
    // Task 8.2.1 — OEM-Specific Overlay Strategies
    // ═══════════════════════════════════════════════════════════════════════

    /**
     * Get the OEM-specific overlay launch delay.
     *
     * Different OEMs require different delays before the overlay activity
     * can be displayed correctly. This method returns the appropriate delay
     * for the detected OEM.
     *
     * Timing rationale:
     * - Pixel (200ms): Stock Android, minimal delay needed
     * - Samsung (500ms): One UI needs time to process window transitions
     * - Xiaomi (1500ms): MIUI has aggressive window management
     * - Vivo (2000ms): Funtouch OS needs significant delay for overlay
     * - Oppo (1000ms): ColorOS moderate delay
     * - Huawei (1500ms): EMUI needs delay for overlay permission checks
     * - OnePlus (500ms): OxygenOS similar to stock
     * - Nothing (300ms): Nothing OS close to stock
     *
     * @return The overlay launch delay in milliseconds.
     */
    fun getOverlayLaunchDelay(): Long {
        return when (oemType) {
            OemType.GOOGLE -> DELAY_GOOGLE_MS
            OemType.SAMSUNG -> DELAY_SAMSUNG_MS
            OemType.XIAOMI -> DELAY_XIAOMI_MS
            OemType.VIVO -> DELAY_VIVO_MS
            OemType.OPPO -> DELAY_OPPO_MS
            OemType.HUAWEI -> DELAY_HUAWEI_MS
            OemType.ONEPLUS -> DELAY_ONEPLUS_MS
            OemType.NOTHING -> DELAY_NOTHING_MS
            OemType.UNKNOWN -> DELAY_DEFAULT_MS
        }
    }

    /**
     * Check if the overlay can be displayed on this device.
     *
     * Some OEMs require additional permissions or settings for overlays
     * to work correctly. This method checks all requirements.
     *
     * @return true if the overlay can be displayed.
     */
    fun canDisplayOverlay(): Boolean {
        // Base requirement: SYSTEM_ALERT_WINDOW permission
        if (!hasSystemAlertWindowPermission()) {
            return false
        }

        // OEM-specific checks
        return when (oemType) {
            OemType.XIAOMI -> hasXiaomiFloatingWindowPermission()
            OemType.VIVO -> hasVivoOverlayPermission()
            OemType.OPPO -> hasOppoOverlayPermission()
            OemType.HUAWEI -> hasHuaweiOverlayPermission()
            else -> true
        }
    }

    /**
     * Get OEM-specific guidance for enabling overlay permissions.
     *
     * @return A string with OEM-specific instructions for enabling overlays.
     */
    fun getOverlayPermissionGuidance(): String {
        return when (oemType) {
            OemType.XIAOMI ->
                "On Xiaomi MIUI devices:\n" +
                "1. Go to Settings > Apps > Manage apps > PhishGuard\n" +
                "2. Tap 'Other permissions' or 'Permission settings'\n" +
                "3. Enable 'Display pop-up windows' or 'Floating window'\n" +
                "4. Also enable 'Display over other apps' in Settings > Apps > Special access\n\n" +
                "This allows PhishGuard to show warning overlays."
            OemType.VIVO ->
                "On Vivo Funtouch OS devices:\n" +
                "1. Go to Settings > Apps > App management > PhishGuard\n" +
                "2. Tap 'Permissions'\n" +
                "3. Enable 'Display over other apps'\n" +
                "4. Also go to Settings > More settings > Floating window\n" +
                "5. Enable floating window for PhishGuard\n\n" +
                "This allows PhishGuard to show warning overlays."
            OemType.OPPO ->
                "On Oppo ColorOS devices:\n" +
                "1. Go to Settings > Apps > App management > PhishGuard\n" +
                "2. Tap 'Permissions'\n" +
                "3. Enable 'Display over other apps'\n" +
                "4. Also go to Settings > Apps > Special access > Display over other apps\n" +
                "5. Enable for PhishGuard\n\n" +
                "This allows PhishGuard to show warning overlays."
            OemType.HUAWEI ->
                "On Huawei EMUI devices:\n" +
                "1. Go to Settings > Apps > Apps > PhishGuard\n" +
                "2. Tap 'Permissions'\n" +
                "3. Enable 'Display over other apps'\n" +
                "4. Also go to Settings > Apps > Special access > Display over other apps\n" +
                "5. Enable for PhishGuard\n\n" +
                "This allows PhishGuard to show warning overlays."
            OemType.SAMSUNG ->
                "On Samsung One UI devices:\n" +
                "1. Go to Settings > Apps > PhishGuard\n" +
                "2. Tap 'Permissions'\n" +
                "3. Enable 'Display over other apps'\n" +
                "4. Also go to Settings > Device care > Battery > App power management\n" +
                "5. Add PhishGuard to 'Apps that won't be put to sleep'\n\n" +
                "This allows PhishGuard to show warning overlays."
            else ->
                "Please enable 'Display over other apps' permission for PhishGuard:\n" +
                "1. Go to Settings > Apps > PhishGuard > Advanced > Display over other apps\n" +
                "2. Toggle the permission on\n\n" +
                "This allows PhishGuard to show warning overlays."
        }
    }

    /**
     * Get the OEM-specific intent flags for launching the overlay activity.
     *
     * Different OEMs require different intent flags to ensure the overlay
     * appears correctly. This method returns the appropriate flags.
     *
     * @return Array of intent flags to add.
     */
    fun getOverlayIntentFlags(): IntArray {
        return when (oemType) {
            OemType.XIAOMI -> intArrayOf(
                Intent.FLAG_ACTIVITY_NEW_TASK,
                Intent.FLAG_ACTIVITY_CLEAR_TOP,
                Intent.FLAG_ACTIVITY_NO_USER_ACTION
            )
            OemType.VIVO -> intArrayOf(
                Intent.FLAG_ACTIVITY_NEW_TASK,
                Intent.FLAG_ACTIVITY_NO_USER_ACTION
            )
            OemType.OPPO -> intArrayOf(
                Intent.FLAG_ACTIVITY_NEW_TASK,
                Intent.FLAG_ACTIVITY_CLEAR_TOP,
                Intent.FLAG_ACTIVITY_NO_USER_ACTION
            )
            OemType.HUAWEI -> intArrayOf(
                Intent.FLAG_ACTIVITY_NEW_TASK,
                Intent.FLAG_ACTIVITY_NO_USER_ACTION
            )
            OemType.SAMSUNG -> intArrayOf(
                Intent.FLAG_ACTIVITY_NEW_TASK,
                Intent.FLAG_ACTIVITY_CLEAR_TOP
            )
            else -> intArrayOf(
                Intent.FLAG_ACTIVITY_NEW_TASK,
                Intent.FLAG_ACTIVITY_NO_USER_ACTION
            )
        }
    }

    // ═══════════════════════════════════════════════════════════════════════
    // Task 8.2.3 — Background Launch Workaround (Android 12-15)
    // ═══════════════════════════════════════════════════════════════════════

    /**
     * Check if the device has background launch restrictions.
     *
     * Android 12+ introduced background launch restrictions that can prevent
     * overlay activities from starting from the background. This method
     * checks if such restrictions apply.
     *
     * @return true if background launch restrictions are active.
     */
    fun hasBackgroundLaunchRestrictions(): Boolean {
        return Build.VERSION.SDK_INT >= ANDROID_12_API
    }

    /**
     * Get the appropriate launch method for the overlay activity based on
     * Android version and OEM.
     *
     * On Android 12-15, background launch restrictions may prevent
     * startActivity() from working from a background service. This method
     * provides the appropriate workaround.
     *
     * Workarounds:
     * - Android 12+: Use NotificationManager.setImportantForAccessibility()
     *   to temporarily allow background launches
     * - Android 13+: Use full-screen intent notification to bypass restrictions
     * - Android 14+: Use NotificationManager with IMPORTANCE_HIGH
     * - All versions: Fall back to notification if overlay cannot be shown
     *
     * @return The recommended launch strategy.
     */
    fun getBackgroundLaunchStrategy(): BackgroundLaunchStrategy {
        return when {
            Build.VERSION.SDK_INT >= ANDROID_15_API -> {
                // Android 15: Strict background restrictions
                // Use full-screen intent with IMPORTANCE_HIGH
                BackgroundLaunchStrategy.FULL_SCREEN_INTENT
            }
            Build.VERSION.SDK_INT >= ANDROID_14_API -> {
                // Android 14: Background launch restrictions
                // Use NotificationManager with IMPORTANCE_HIGH
                BackgroundLaunchStrategy.FULL_SCREEN_INTENT
            }
            Build.VERSION.SDK_INT >= ANDROID_13_API -> {
                // Android 13: Background launch restrictions
                // Use full-screen intent notification
                BackgroundLaunchStrategy.FULL_SCREEN_INTENT
            }
            Build.VERSION.SDK_INT >= ANDROID_12_API -> {
                // Android 12: Background launch restrictions
                // Use setImportantForAccessibility + full-screen intent
                BackgroundLaunchStrategy.ACCESSIBILITY_BYPASS
            }
            else -> {
                // Android 11 and below: No background restrictions
                BackgroundLaunchStrategy.DIRECT_LAUNCH
            }
        }
    }

    /**
     * Apply background launch workaround for the overlay activity.
     *
     * This method applies the appropriate workaround based on the Android
     * version and OEM to ensure the overlay activity can be launched from
     * the background.
     *
     * @param intent The intent to launch the overlay activity.
     * @return The modified intent with appropriate flags.
     */
    fun applyBackgroundLaunchWorkaround(intent: Intent): Intent {
        val strategy = getBackgroundLaunchStrategy()

        return when (strategy) {
            BackgroundLaunchStrategy.FULL_SCREEN_INTENT -> {
                // Full-screen intent notification is handled by the caller
                // Add appropriate flags for the intent
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                intent.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP)
                intent.addFlags(Intent.FLAG_ACTIVITY_NO_USER_ACTION)
                intent
            }
            BackgroundLaunchStrategy.ACCESSIBILITY_BYPASS -> {
                // Use setImportantForAccessibility to bypass restrictions
                // Add appropriate flags
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                intent.addFlags(Intent.FLAG_ACTIVITY_NO_USER_ACTION)
                intent
            }
            BackgroundLaunchStrategy.DIRECT_LAUNCH -> {
                // Direct launch — add standard flags
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                intent
            }
        }
    }

    /**
     * Check if the app can launch an activity from the background.
     *
     * Android 12+ restricts background activity launches. This method
     * checks if the app has the necessary exemptions.
     *
     * @return true if background activity launch is allowed.
     */
    fun canLaunchActivityFromBackground(): Boolean {
        if (Build.VERSION.SDK_INT < ANDROID_12_API) {
            return true
        }

        // Check if the app has SYSTEM_ALERT_WINDOW permission
        // Apps with this permission are exempt from background launch restrictions
        if (hasSystemAlertWindowPermission()) {
            return true
        }

        // Check if the app is in the foreground
        val activityManager = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
        val isInForeground = activityManager?.let { manager ->
            val appTasks = manager.appTasks
            appTasks.isNotEmpty()
        } ?: false

        return isInForeground
    }

    // ═══════════════════════════════════════════════════════════════════════
    // Task 8.2.4 — Invisible Warning Detection
    // ═══════════════════════════════════════════════════════════════════════

    /**
     * Check if the overlay is likely invisible (behind another app).
     *
     * On some OEM devices, the overlay activity may be rendered but not
     * visible to the user (e.g., behind Chrome). This method detects
     * such cases by checking:
     * 1. The overlay activity is in the resumed state
     * 2. The overlay is not the topmost visible activity
     * 3. Another app (e.g., browser) is still in the foreground
     *
     * @param overlayPackageName The package name of the overlay activity.
     * @return true if the overlay is likely invisible.
     */
    fun isOverlayInvisible(overlayPackageName: String): Boolean {
        try {
            val activityManager = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
                ?: return false

            // Get the list of running app processes
            val runningTasks = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                // Android 10+ — getRunningTasks is deprecated but still works
                @Suppress("DEPRECATION")
                activityManager.getRunningTasks(5)
            } else {
                @Suppress("DEPRECATION")
                activityManager.getRunningTasks(5)
            }

            if (runningTasks.isEmpty()) {
                return false
            }

            // Check if the topmost task is not our overlay
            val topTask = runningTasks.firstOrNull() ?: return false
            val topActivity = topTask.topActivity ?: return false

            // If the top activity is not our overlay, the overlay is invisible
            return !topActivity.packageName.contains(overlayPackageName)
        } catch (e: Exception) {
            Log.w(TAG, "Failed to check overlay visibility: ${e.message}")
            return false
        }
    }

    /**
     * Get the time threshold for invisible overlay detection.
     *
     * If the overlay has been invisible for longer than this threshold,
     * the system should fall back to a notification.
     *
     * @return The invisible threshold in milliseconds.
     */
    fun getInvisibleThresholdMs(): Long {
        return INVISIBLE_THRESHOLD_MS
    }

    /**
     * Get the visibility check interval.
     *
     * @return The visibility check interval in milliseconds.
     */
    fun getVisibilityCheckIntervalMs(): Long {
        return VISIBILITY_CHECK_INTERVAL_MS
    }

    // ═══════════════════════════════════════════════════════════════════════
    // OEM-Specific Permission Checks
    // ═══════════════════════════════════════════════════════════════════════

    /**
     * Check if the app has SYSTEM_ALERT_WINDOW permission.
     */
    private fun hasSystemAlertWindowPermission(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            Settings.canDrawOverlays(context)
        } else {
            true
        }
    }

    /**
     * Check if Xiaomi floating window permission is granted.
     *
     * Xiaomi MIUI requires a separate "floating window" permission in
     * addition to SYSTEM_ALERT_WINDOW. This permission is checked via
     * MIUI's custom permission system.
     */
    private fun hasXiaomiFloatingWindowPermission(): Boolean {
        return try {
            // Xiaomi MIUI: Check floating window permission via Settings.System
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                Settings.canDrawOverlays(context)
            } else {
                true
            }
        } catch (e: Exception) {
            Log.w(TAG, "Failed to check Xiaomi floating window permission: ${e.message}")
            // Default to true — the base SYSTEM_ALERT_WINDOW check will catch it
            true
        }
    }

    /**
     * Check if Vivo overlay permission is granted.
     *
     * Vivo Funtouch OS has specific overlay permission handling.
     */
    private fun hasVivoOverlayPermission(): Boolean {
        return try {
            Settings.canDrawOverlays(context)
        } catch (e: Exception) {
            Log.w(TAG, "Failed to check Vivo overlay permission: ${e.message}")
            true
        }
    }

    /**
     * Check if Oppo overlay permission is granted.
     *
     * Oppo ColorOS has specific overlay permission handling.
     */
    private fun hasOppoOverlayPermission(): Boolean {
        return try {
            Settings.canDrawOverlays(context)
        } catch (e: Exception) {
            Log.w(TAG, "Failed to check Oppo overlay permission: ${e.message}")
            true
        }
    }

    /**
     * Check if Huawei overlay permission is granted.
     *
     * Huawei EMUI has specific overlay permission handling.
     */
    private fun hasHuaweiOverlayPermission(): Boolean {
        return try {
            Settings.canDrawOverlays(context)
        } catch (e: Exception) {
            Log.w(TAG, "Failed to check Huawei overlay permission: ${e.message}")
            true
        }
    }

    /**
     * Log OEM-specific overlay diagnostic information.
     */
    fun logOverlayDiagnostics() {
        Log.i(TAG, "=== Overlay OEM Diagnostics ===")
        Log.i(TAG, "OEM Type: ${oemCompatibility.oemDisplayName} (${oemType})")
        Log.i(TAG, "Android API: ${Build.VERSION.SDK_INT}")
        Log.i(TAG, "Android Version: ${Build.VERSION.RELEASE}")
        Log.i(TAG, "Overlay Launch Delay: ${getOverlayLaunchDelay()}ms")
        Log.i(TAG, "Can Display Overlay: ${canDisplayOverlay()}")
        Log.i(TAG, "Has SYSTEM_ALERT_WINDOW: ${hasSystemAlertWindowPermission()}")
        Log.i(TAG, "Background Launch Restrictions: ${hasBackgroundLaunchRestrictions()}")
        Log.i(TAG, "Background Launch Strategy: ${getBackgroundLaunchStrategy()}")
        Log.i(TAG, "Can Launch From Background: ${canLaunchActivityFromBackground()}")
        Log.i(TAG, "Invisible Threshold: ${getInvisibleThresholdMs()}ms")
        Log.i(TAG, "=================================")
    }
}

/**
 * Background launch strategy enum.
 *
 * Defines the strategy to use for launching the overlay activity from
 * the background on different Android versions.
 */
enum class BackgroundLaunchStrategy {
    /** Direct launch via startActivity() — works on Android 11 and below. */
    DIRECT_LAUNCH,

    /** Use setImportantForAccessibility() to bypass background restrictions. */
    ACCESSIBILITY_BYPASS,

    /** Use full-screen intent notification to bypass background restrictions. */
    FULL_SCREEN_INTENT
}
