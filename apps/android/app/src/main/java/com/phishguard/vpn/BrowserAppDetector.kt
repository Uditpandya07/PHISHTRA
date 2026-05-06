/**
 * Browser app detection for PhishGuard VPN split-tunneling.
 *
 * AGENT_ANDROID — Sprint 17: Local VPN/DNS URL Blocker (S17-T5)
 *
 * Maintains a list of known browser package names and provides
 * detection of installed browsers and the user's default browser.
 */
package com.phishguard.vpn

import android.content.Context
import android.content.pm.PackageManager
import android.content.Intent
import android.net.Uri

/**
 * Detects browser apps installed on the device.
 *
 * Used by the VPN split-tunneling system to determine which apps
 * should have their traffic routed through the VPN for URL blocking.
 */
class BrowserAppDetector(
    private val context: Context
) {
    /**
     * Known browser package names.
     */
    companion object {
        val KNOWN_BROWSERS = setOf(
            "com.android.chrome",
            "com.chrome.beta",
            "com.chrome.dev",
            "com.chrome.canary",
            "org.chromium.chrome",
            "org.mozilla.firefox",
            "org.mozilla.firefox_beta",
            "org.mozilla.fenix",
            "org.mozilla.focus",
            "org.mozilla.klar",
            "com.microsoft.emmx",
            "com.microsoft.edge.beta",
            "com.microsoft.edge.canary",
            "com.opera.browser",
            "com.opera.browser.beta",
            "com.opera.mini.native",
            "com.opera.touch",
            "com.sec.android.app.sbrowser", // Samsung Internet
            "com.sec.android.app.sbrowser.beta",
            "com.brave.browser",
            "com.brave.browser.beta",
            "com.brave.browser.nightly",
            "com.duckduckgo.mobile.android",
            "com.duckduckgo.mobile.android.beta",
            "com.vivaldi.browser",
            "com.vivaldi.browser.snapshot",
            "com.kiwibrowser.browser",
            "com.kiwibrowser.browser.dev",
            "acr.browser.barebones", // Lightning Browser
            "com.ghostery.android.ghostery",
            "com.ghostery.android.ghostery.beta",
            "com.ecosia.android",
            "com.android.browser", // AOSP Browser
            "com.google.android.apps.giant", // Google Go
            "com.google.android.apps.maps" // Maps (opens URLs)
        )
    }

    /**
     * Get the list of installed browser apps.
     *
     * @return Set of package names of installed browsers.
     */
    fun getInstalledBrowsers(): Set<String> {
        val installed = mutableSetOf<String>()
        val packageManager = context.packageManager

        for (browser in KNOWN_BROWSERS) {
            try {
                packageManager.getPackageInfo(browser, 0)
                installed.add(browser)
            } catch (e: PackageManager.NameNotFoundException) {
                // Not installed
            }
        }

        return installed
    }

    /**
     * Detect the user's default browser.
     *
     * @return The package name of the default browser, or null if not detected.
     */
    fun getDefaultBrowser(): String? {
        return try {
            val intent = Intent(Intent.ACTION_VIEW, Uri.parse("http://"))
            val resolveInfo = context.packageManager.resolveActivity(intent, PackageManager.MATCH_DEFAULT_ONLY)
            resolveInfo?.activityInfo?.packageName
        } catch (e: Exception) {
            null
        }
    }

    /**
     * Check if a specific package is a known browser.
     *
     * @param packageName The package name to check.
     * @return True if the package is a known browser.
     */
    fun isKnownBrowser(packageName: String): Boolean {
        return KNOWN_BROWSERS.contains(packageName)
    }

    /**
     * Check if a specific package is an installed browser.
     *
     * @param packageName The package name to check.
     * @return True if the package is an installed browser.
     */
    fun isInstalledBrowser(packageName: String): Boolean {
        return try {
            context.packageManager.getPackageInfo(packageName, 0)
            KNOWN_BROWSERS.contains(packageName)
        } catch (e: PackageManager.NameNotFoundException) {
            false
        }
    }

    /**
     * Get the display name of a browser app.
     *
     * @param packageName The package name.
     * @return The display name, or the package name if not found.
     */
    fun getBrowserDisplayName(packageName: String): String {
        return try {
            val appInfo = context.packageManager.getApplicationInfo(packageName, 0)
            context.packageManager.getApplicationLabel(appInfo).toString()
        } catch (e: Exception) {
            packageName
        }
    }

    /**
     * Get all installed browsers with their display names.
     *
     * @return Map of package name to display name.
     */
    fun getInstalledBrowsersWithNames(): Map<String, String> {
        val result = mutableMapOf<String, String>()
        for (browser in getInstalledBrowsers()) {
            result[browser] = getBrowserDisplayName(browser)
        }
        return result
    }
}
