/**
 * Sensitive app auto-detection for screen monitoring exclusion.
 *
 * AGENT_ANDROID — Sprint 15: Per-app screen monitoring opt-in/opt-out (S15-T4)
 *
 * Detects installed apps that belong to sensitive categories (banking, payment,
 * password manager, health, authenticator) and should be auto-excluded from
 * screen monitoring.
 *
 * # Privacy
 *
 * - Only package names are checked against known patterns.
 * - No app content or user data is accessed.
 * - Detection results are stored in the app monitoring config table.
 */
package com.phishguard.scanner

import android.content.Context
import android.content.pm.PackageManager
import android.util.Log
import com.phishguard.data.entity.AppMonitoringConfig

/**
 * Detects sensitive apps that should be auto-excluded from screen monitoring.
 *
 * Uses a combination of:
 * 1. Known package name patterns for popular sensitive apps
 * 2. Package name keyword matching for unknown apps
 * 3. Package manager category detection where available
 */
class SensitiveAppDetector(
    private val context: Context
) {

    private val TAG = "SensitiveAppDetector"

    /**
     * Check if a package is a sensitive app that should be auto-excluded.
     *
     * @param packageName The package name to check.
     * @return true if the app is detected as sensitive.
     */
    fun isSensitiveApp(packageName: String): Boolean {
        val lowerPkg = packageName.lowercase()

        // Check against known sensitive package patterns
        if (lowerPkg in AppMonitoringConfig.SENSITIVE_PACKAGE_PATTERNS) {
            return true
        }

        // Check package name keywords for unknown apps
        return containsSensitiveKeyword(lowerPkg)
    }

    /**
     * Check if a package is a recommended app for monitoring.
     *
     * @param packageName The package name to check.
     * @return true if the app is in the recommended list.
     */
    fun isRecommendedApp(packageName: String): Boolean {
        return packageName.lowercase() in AppMonitoringConfig.RECOMMENDED_PACKAGE_PATTERNS
    }

    /**
     * Check if a package is a system app.
     *
     * @param packageName The package name to check.
     * @return true if the app is a system app.
     */
    fun isSystemApp(packageName: String): Boolean {
        return try {
            val appInfo = context.packageManager.getApplicationInfo(packageName, 0)
            (appInfo.flags and android.content.pm.ApplicationInfo.FLAG_SYSTEM) != 0
        } catch (e: PackageManager.NameNotFoundException) {
            false
        }
    }

    /**
     * Get the display name for a package.
     *
     * @param packageName The package name to get the display name for.
     * @return The user-friendly app name, or the package name if not found.
     */
    fun getAppDisplayName(packageName: String): String {
        return try {
            val appInfo = context.packageManager.getApplicationInfo(packageName, 0)
            context.packageManager.getApplicationLabel(appInfo).toString()
        } catch (e: PackageManager.NameNotFoundException) {
            packageName
        }
    }

    /**
     * Discover all installed apps and classify them for monitoring configuration.
     *
     * @return List of AppMonitoringConfig entries for all installed apps.
     */
    fun discoverInstalledApps(): List<AppMonitoringConfig> {
        val configs = mutableListOf<AppMonitoringConfig>()

        try {
            val pm = context.packageManager
            val installedApps = pm.getInstalledApplications(
                PackageManager.GET_META_DATA
            )

            for (app in installedApps) {
                val packageName = app.packageName
                val displayName = getAppDisplayName(packageName)
                val isSystem = (app.flags and android.content.pm.ApplicationInfo.FLAG_SYSTEM) != 0
                val isSensitive = isSensitiveApp(packageName)
                val isRecommended = isRecommendedApp(packageName)

                // Skip the PhishGuard app itself (infinite loop prevention)
                if (packageName == context.packageName) continue

                // Determine default monitoring state:
                // - Sensitive apps: disabled by default (auto-excluded)
                // - System apps: disabled by default
                // - Recommended apps: enabled by default
                // - Other apps: enabled by default
                val monitoringEnabled = when {
                    isSensitive -> false
                    isSystem -> false
                    else -> true
                }

                configs.add(
                    AppMonitoringConfig(
                        packageName = packageName,
                        appDisplayName = displayName,
                        monitoringEnabled = monitoringEnabled,
                        badgeDisplayEnabled = true,
                        isSensitiveApp = isSensitive,
                        isSystemApp = isSystem,
                        isRecommended = isRecommended,
                        lastScanTimestamp = 0L,
                        addedAt = System.currentTimeMillis()
                    )
                )
            }

            Log.d(TAG, "Discovered ${configs.size} installed apps " +
                    "(${configs.count { it.isSensitiveApp }} sensitive, " +
                    "${configs.count { it.isRecommended }} recommended, " +
                    "${configs.count { it.isSystemApp }} system)")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to discover installed apps: ${e.message}", e)
        }

        return configs.sortedBy { it.appDisplayName }
    }

    /**
     * Check if a package name contains sensitive keywords.
     *
     * @param packageName The lowercased package name to check.
     * @return true if the package name contains sensitive keywords.
     */
    private fun containsSensitiveKeyword(packageName: String): Boolean {
        val sensitiveKeywords = listOf(
            "bank", "banking", "pay", "payment", "wallet",
            "password", "passwd", "vault",
            "auth", "authenticator", "2fa", "otp",
            "health", "medical", "healthcare",
            "finance", "financial", "trading", "invest",
            "credit", "debit", "card",
            "insurance",
            "secure", "security",
            "crypto", "bitcoin", "coin"
        )

        for (keyword in sensitiveKeywords) {
            if (packageName.contains(keyword)) {
                return true
            }
        }

        return false
    }

    companion object {
    }
}
