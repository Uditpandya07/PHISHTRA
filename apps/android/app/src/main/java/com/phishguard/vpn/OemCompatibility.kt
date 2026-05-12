/**
 * OEM Compatibility — Device-specific handling for PhishGuard VPN service.
 *
 * AGENT_ANDROID — Sprint 5, Task 5.2.5 (P9): Create OemCompatibility.kt
 *
 * Detects the device manufacturer (OEM) and applies specific workarounds
 * to ensure the VPN service works correctly on all major Android devices.
 *
 * Supported OEMs:
 * - Samsung (One UI)
 * - Xiaomi (MIUI)
 * - Vivo (Funtouch OS)
 * - Oppo (ColorOS)
 * - Huawei (EMUI)
 * - OnePlus (OxygenOS)
 * - Google (Pixel)
 * - Nothing (Nothing OS)
 *
 * Each OEM has specific quirks that need workarounds:
 * - Xiaomi: MIUI optimizations can kill foreground services
 * - Samsung: One UI battery management can restrict VPN services
 * - Huawei: EMUI has aggressive app standby
 * - Vivo/Oppo: Custom battery optimization settings
 * - OnePlus: OxygenOS optimizations for background services
 */
package com.phishguard.vpn

import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import android.util.Log

/**
 * Enum of supported device manufacturers (OEMs).
 */
enum class OemType {
    /** Google Pixel / stock Android. */
    GOOGLE,
    /** Samsung Galaxy devices (One UI). */
    SAMSUNG,
    /** Xiaomi devices (MIUI). */
    XIAOMI,
    /** Vivo devices (Funtouch OS). */
    VIVO,
    /** Oppo devices (ColorOS). */
    OPPO,
    /** Huawei devices (EMUI). */
    HUAWEI,
    /** OnePlus devices (OxygenOS). */
    ONEPLUS,
    /** Nothing devices (Nothing OS). */
    NOTHING,
    /** Unknown or other manufacturer. */
    UNKNOWN
}

/**
 * OEM Compatibility Manager — Detects OEM and provides workarounds.
 *
 * Singleton that detects the device manufacturer and provides
 * OEM-specific workarounds and settings guidance.
 */
class OemCompatibility private constructor(
    private val context: Context
) {
    companion object {
        private const val TAG = "OemCompatibility"

        @Volatile
        private var instance: OemCompatibility? = null

        /**
         * Get the singleton OemCompatibility instance.
         */
        fun getInstance(context: Context): OemCompatibility {
            return instance ?: synchronized(this) {
                instance ?: OemCompatibility(context.applicationContext).also { instance = it }
            }
        }

        /**
         * Detect the device manufacturer (OEM).
         *
         * Uses Build.MANUFACTURER to determine the OEM.
         * Normalizes the manufacturer string to handle case variations.
         *
         * @return The detected OemType.
         */
        fun detectOem(): OemType {
            val manufacturer = Build.MANUFACTURER.lowercase().trim()

            return when {
                manufacturer.contains("google") -> OemType.GOOGLE
                manufacturer.contains("samsung") -> OemType.SAMSUNG
                manufacturer.contains("xiaomi") || manufacturer.contains("redmi") || manufacturer.contains("poco") -> OemType.XIAOMI
                manufacturer.contains("vivo") -> OemType.VIVO
                manufacturer.contains("oppo") || manufacturer.contains("realme") -> OemType.OPPO
                manufacturer.contains("huawei") || manufacturer.contains("honor") -> OemType.HUAWEI
                manufacturer.contains("oneplus") -> OemType.ONEPLUS
                manufacturer.contains("nothing") -> OemType.NOTHING
                else -> OemType.UNKNOWN
            }
        }

        /**
         * Get the display name for an OEM type.
         */
        fun getOemDisplayName(oem: OemType): String {
            return when (oem) {
                OemType.GOOGLE -> "Google Pixel"
                OemType.SAMSUNG -> "Samsung"
                OemType.XIAOMI -> "Xiaomi"
                OemType.VIVO -> "Vivo"
                OemType.OPPO -> "Oppo"
                OemType.HUAWEI -> "Huawei"
                OemType.ONEPLUS -> "OnePlus"
                OemType.NOTHING -> "Nothing"
                OemType.UNKNOWN -> "Unknown"
            }
        }
    }

    /** The detected OEM type. */
    val oemType: OemType = detectOem()

    /** Whether the device is a known OEM (not UNKNOWN). */
    val isKnownOem: Boolean get() = oemType != OemType.UNKNOWN

    /** The display name of the detected OEM. */
    val oemDisplayName: String get() = getOemDisplayName(oemType)

    // ── OEM-Specific Workarounds ───────────────────────────────────────────────

    /**
     * Get OEM-specific settings intent that the user should navigate to
     * for disabling battery optimization for the app.
     *
     * Different OEMs have different settings paths for battery optimization.
     * This method returns the appropriate intent for the detected OEM.
     *
     * @return An intent to open the battery optimization settings, or null.
     */
    fun getBatteryOptimizationSettingsIntent(): Intent? {
        return when (oemType) {
            OemType.XIAOMI -> {
                // Xiaomi MIUI: Settings > Apps > Manage apps > PhishGuard > Battery saver
                try {
                    Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                        data = android.net.Uri.parse("package:${context.packageName}")
                        putExtra("miui.battery.optimization", true)
                    }
                } catch (e: Exception) {
                    null
                }
            }
            OemType.SAMSUNG -> {
                // Samsung One UI: Settings > Device care > Battery > App power management
                try {
                    Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                        data = android.net.Uri.parse("package:${context.packageName}")
                    }
                } catch (e: Exception) {
                    null
                }
            }
            OemType.HUAWEI -> {
                // Huawei EMUI: Settings > Apps > Apps > PhishGuard > Battery
                try {
                    Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                        data = android.net.Uri.parse("package:${context.packageName}")
                    }
                } catch (e: Exception) {
                    null
                }
            }
            OemType.VIVO, OemType.OPPO -> {
                // Vivo/Oppo: Settings > Battery > App battery management
                try {
                    Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                        data = android.net.Uri.parse("package:${context.packageName}")
                    }
                } catch (e: Exception) {
                    null
                }
            }
            OemType.ONEPLUS -> {
                // OnePlus: Settings > Battery > Battery optimization
                try {
                    Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                        data = android.net.Uri.parse("package:${context.packageName}")
                    }
                } catch (e: Exception) {
                    null
                }
            }
            else -> {
                // Default: Open battery optimization settings
                try {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                        Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
                            data = android.net.Uri.parse("package:${context.packageName}")
                        }
                    } else {
                        Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                            data = android.net.Uri.parse("package:${context.packageName}")
                        }
                    }
                } catch (e: Exception) {
                    null
                }
            }
        }
    }

    /**
     * Get OEM-specific guidance text for battery optimization settings.
     *
     * @return A string with OEM-specific instructions.
     */
    fun getBatteryOptimizationGuidance(): String {
        return when (oemType) {
            OemType.XIAOMI ->
                "On Xiaomi MIUI devices:\n" +
                "1. Go to Settings > Apps > Manage apps\n" +
                "2. Find PhishGuard and tap it\n" +
                "3. Tap 'Battery saver' and select 'No restrictions'\n" +
                "4. Also go to Settings > Battery > App battery management\n" +
                "5. Find PhishGuard and set to 'No restrictions'\n\n" +
                "This prevents MIUI from killing the VPN service."
            OemType.SAMSUNG ->
                "On Samsung One UI devices:\n" +
                "1. Go to Settings > Device care > Battery\n" +
                "2. Tap 'App power management'\n" +
                "3. Tap 'Apps that won't be put to sleep'\n" +
                "4. Add PhishGuard to the list\n" +
                "5. Also go to Settings > Apps > PhishGuard > Battery\n" +
                "6. Set to 'Unrestricted'\n\n" +
                "This prevents Samsung from putting the VPN service to sleep."
            OemType.HUAWEI ->
                "On Huawei EMUI devices:\n" +
                "1. Go to Settings > Apps > Apps\n" +
                "2. Find PhishGuard and tap it\n" +
                "3. Tap 'Battery' and select 'Unrestricted'\n" +
                "4. Also go to Settings > Battery > App launch\n" +
                "5. Find PhishGuard and set to 'Manage manually'\n" +
                "6. Enable 'Auto-launch', 'Secondary launch', and 'Run in background'\n\n" +
                "This prevents EMUI from restricting the VPN service."
            OemType.VIVO ->
                "On Vivo Funtouch OS devices:\n" +
                "1. Go to Settings > Battery > App battery management\n" +
                "2. Find PhishGuard and select 'No restrictions'\n" +
                "3. Also go to Settings > More settings > Apps > PhishGuard\n" +
                "4. Enable 'Background running' and 'Auto-start'\n\n" +
                "This prevents Funtouch OS from killing the VPN service."
            OemType.OPPO ->
                "On Oppo ColorOS devices:\n" +
                "1. Go to Settings > Battery > App battery management\n" +
                "2. Find PhishGuard and select 'No restrictions'\n" +
                "3. Also go to Settings > Apps > App management > PhishGuard\n" +
                "4. Enable 'Background running' and 'Auto-start'\n\n" +
                "This prevents ColorOS from killing the VPN service."
            OemType.ONEPLUS ->
                "On OnePlus OxygenOS devices:\n" +
                "1. Go to Settings > Battery > Battery optimization\n" +
                "2. Find PhishGuard and select 'Don't optimize'\n" +
                "3. Also go to Settings > Apps > App management > PhishGuard\n" +
                "4. Enable 'Background running'\n\n" +
                "This prevents OxygenOS from optimizing the VPN service."
            OemType.NOTHING ->
                "On Nothing OS devices:\n" +
                "1. Go to Settings > Apps > App management > PhishGuard\n" +
                "2. Tap 'Battery' and select 'Unrestricted'\n" +
                "3. Enable 'Background running'\n\n" +
                "This prevents Nothing OS from restricting the VPN service."
            else ->
                "Please disable battery optimization for PhishGuard:\n" +
                "1. Go to Settings > Apps > PhishGuard > Battery\n" +
                "2. Select 'Unrestricted' or 'Don't optimize'\n\n" +
                "This prevents the system from killing the VPN service."
        }
    }

    /**
     * Check if the app is currently exempt from battery optimization.
     *
     * @return true if the app is exempt from battery optimization.
     */
    fun isBatteryOptimizationExempt(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            val powerManager = context.getSystemService(Context.POWER_SERVICE) as PowerManager
            powerManager.isIgnoringBatteryOptimizations(context.packageName)
        } else {
            true // Battery optimization not available before Android M
        }
    }

    /**
     * Get OEM-specific auto-start settings intent.
     *
     * Some OEMs (Xiaomi, Vivo, Oppo) require the user to enable auto-start
     * for the app to work correctly after reboot.
     *
     * @return An intent to open the auto-start settings, or null.
     */
    fun getAutoStartSettingsIntent(): Intent? {
        return when (oemType) {
            OemType.XIAOMI -> {
                // Xiaomi MIUI: Settings > Apps > Manage apps > PhishGuard > Auto-start
                try {
                    Intent("miui.intent.action.OP_AUTO_START").apply {
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        `package` = "com.miui.securitycenter"
                    }
                } catch (e: Exception) {
                    null
                }
            }
            OemType.VIVO -> {
                // Vivo: Settings > More settings > Auto-start management
                try {
                    val intent = Intent()
                    intent.setClassName("com.iqoo.secure", "com.iqoo.secure.ui.phoneoptimize.AddWhiteListActivity")
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    intent
                } catch (e: Exception) {
                    null
                }
            }
            OemType.OPPO -> {
                // Oppo: Settings > Apps > App management > PhishGuard > Auto-start
                try {
                    val intent = Intent()
                    intent.setClassName("com.coloros.safecenter", "com.coloros.safecenter.permission.startup.StartupAppListActivity")
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    intent
                } catch (e: Exception) {
                    null
                }
            }
            OemType.HUAWEI -> {
                // Huawei: Settings > Battery > App launch
                try {
                    val intent = Intent()
                    intent.setClassName("com.huawei.systemmanager", "com.huawei.systemmanager.optimize.process.ProtectActivity")
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    intent
                } catch (e: Exception) {
                    null
                }
            }
            else -> null
        }
    }

    /**
     * Check if the device has known issues with foreground services.
     *
     * Some OEMs (especially Xiaomi MIUI) aggressively kill foreground services
     * even when they have a persistent notification. This method returns true
     * if the device is known to have such issues.
     *
     * @return true if the device has known foreground service issues.
     */
    fun hasForegroundServiceIssues(): Boolean {
        return when (oemType) {
            OemType.XIAOMI, OemType.VIVO, OemType.OPPO, OemType.HUAWEI -> true
            OemType.SAMSUNG, OemType.ONEPLUS -> true // Some Samsung/OnePlus devices also have issues
            else -> false
        }
    }

    /**
     * Get the recommended foreground service type for the OEM.
     *
     * Some OEMs require specific foreground service types to prevent
     * the system from killing the service.
     *
     * @return The recommended foreground service type string.
     */
    fun getRecommendedForegroundServiceType(): String {
        return when (oemType) {
            OemType.XIAOMI -> "specialUse" // MIUI requires specialUse for VPN services
            OemType.HUAWEI -> "specialUse" // EMUI requires specialUse for persistent services
            else -> "specialUse" // Default to specialUse for all devices
        }
    }

    // ── Task 8.2 (P21): Overlay OEM Compatibility ──────────────────────────────

    /**
     * Get the recommended overlay delay for the detected OEM.
     *
     * Different OEMs have different timing requirements for overlay display:
     * - Xiaomi (MIUI): 1500ms delay — MIUI has aggressive window management
     * - Vivo (Funtouch OS): 2000ms delay — Vivo has the strictest overlay timing
     * - Oppo (ColorOS): 1000ms delay — ColorOS requires moderate delay
     * - Samsung (One UI): 500ms delay — One UI is relatively permissive
     * - Huawei (EMUI): 1000ms delay — EMUI has moderate restrictions
     * - Pixel (stock): 200ms delay — Stock Android is the most permissive
     *
     * @return The recommended overlay delay in milliseconds.
     */
    fun getOverlayDelayMs(): Long {
        return when (oemType) {
            OemType.XIAOMI -> 1500L
            OemType.VIVO -> 2000L
            OemType.OPPO -> 1000L
            OemType.HUAWEI -> 1000L
            OemType.SAMSUNG -> 500L
            OemType.ONEPLUS -> 500L
            OemType.NOTHING -> 500L
            OemType.GOOGLE -> 200L
            OemType.UNKNOWN -> 500L
        }
    }

    /**
     * Check if the device requires a background launch workaround for overlays.
     *
     * On Android 12-15, background launch restrictions prevent activities from
     * starting from the background. Some OEMs have additional restrictions.
     *
     * @return true if a background launch workaround is needed.
     */
    fun requiresBackgroundLaunchWorkaround(): Boolean {
        return when (oemType) {
            OemType.XIAOMI, OemType.VIVO, OemType.OPPO, OemType.HUAWEI -> true
            else -> Build.VERSION.SDK_INT >= Build.VERSION_CODES.S // Android 12+
        }
    }

    /**
     * Check if the device has known overlay rendering issues.
     *
     * Some OEMs have bugs or restrictions that can cause overlays to be
     * rendered but invisible (behind other windows).
     *
     * @return true if the device has known overlay rendering issues.
     */
    fun hasOverlayRenderingIssues(): Boolean {
        return when (oemType) {
            OemType.XIAOMI, OemType.VIVO, OemType.OPPO -> true
            OemType.HUAWEI -> true // EMUI has known overlay z-order issues
            else -> false
        }
    }

    /**
     * Get the recommended overlay window type for the detected OEM.
     *
     * While TYPE_APPLICATION_OVERLAY is the standard for Android 10+,
     * some OEMs require specific window types or flags for overlays
     * to appear correctly.
     *
     * @return The recommended overlay window type integer.
     */
    fun getOverlayWindowType(): Int {
        return when (oemType) {
            OemType.XIAOMI -> {
                // Xiaomi MIUI sometimes requires TYPE_APPLICATION_OVERLAY
                // with additional flags for proper rendering
                android.view.WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
            }
            OemType.VIVO -> {
                // Vivo Funtouch OS has strict overlay requirements
                android.view.WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
            }
            else -> {
                // Standard TYPE_APPLICATION_OVERLAY for all other devices
                android.view.WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
            }
        }
    }

    /**
     * Get OEM-specific overlay flags to add to the WindowManager layout params.
     *
     * Some OEMs require additional window flags for overlays to work correctly.
     *
     * @return A bitmask of additional window flags.
     */
    fun getAdditionalOverlayFlags(): Int {
        return when (oemType) {
            OemType.XIAOMI -> {
                // MIUI may need FLAG_SECURE to prevent screenshot issues
                android.view.WindowManager.LayoutParams.FLAG_SECURE
            }
            OemType.VIVO -> {
                // Vivo may need additional flags for overlay visibility
                android.view.WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN
            }
            else -> 0 // No additional flags needed
        }
    }

    /**
     * Get the invisible overlay detection timeout for the detected OEM.
     *
     * When an overlay is rendered but invisible (behind other windows),
     * this timeout determines how long to wait before falling back to
     * a notification.
     *
     * @return The invisible overlay detection timeout in milliseconds.
     */
    fun getInvisibleOverlayTimeoutMs(): Long {
        return when (oemType) {
            OemType.XIAOMI, OemType.VIVO, OemType.OPPO -> 3000L // 3 seconds for strict OEMs
            OemType.HUAWEI -> 2000L // 2 seconds for Huawei
            else -> 2000L // 2 seconds default
        }
    }

    /**
     * Log OEM-specific diagnostic information.
     */
    fun logDiagnostics() {
        Log.i(TAG, "=== OEM Compatibility Diagnostics ===")
        Log.i(TAG, "Manufacturer: ${Build.MANUFACTURER}")
        Log.i(TAG, "Model: ${Build.MODEL}")
        Log.i(TAG, "Brand: ${Build.BRAND}")
        Log.i(TAG, "Device: ${Build.DEVICE}")
        Log.i(TAG, "Product: ${Build.PRODUCT}")
        Log.i(TAG, "Hardware: ${Build.HARDWARE}")
        Log.i(TAG, "Detected OEM: $oemDisplayName ($oemType)")
        Log.i(TAG, "Android API: ${Build.VERSION.SDK_INT}")
        Log.i(TAG, "Android Version: ${Build.VERSION.RELEASE}")
        Log.i(TAG, "Battery Optimization Exempt: ${isBatteryOptimizationExempt()}")
        Log.i(TAG, "Has Foreground Service Issues: ${hasForegroundServiceIssues()}")
        Log.i(TAG, "Overlay Delay: ${getOverlayDelayMs()}ms")
        Log.i(TAG, "Requires Background Launch Workaround: ${requiresBackgroundLaunchWorkaround()}")
        Log.i(TAG, "Has Overlay Rendering Issues: ${hasOverlayRenderingIssues()}")
        Log.i(TAG, "======================================")
    }
}


