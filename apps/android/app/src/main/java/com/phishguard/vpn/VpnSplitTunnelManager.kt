/**
 * Split-tunneling manager for PhishGuard VPN service.
 *
 * AGENT_ANDROID — Sprint 17: Local VPN/DNS URL Blocker (S17-T5)
 *
 * Manages app-based split-tunneling to route only browser traffic
 * through the VPN inspection, while all other app traffic bypasses.
 *
 * Supports three modes:
 * - BROWSERS_ONLY: Only browser apps are routed through VPN (default)
 * - ALL_APPS: All apps are routed through VPN
 * - CUSTOM: User selects specific apps to route through VPN
 */
package com.phishguard.vpn

import android.content.Context
import android.content.pm.PackageManager
import android.net.VpnService

/**
 * Split-tunneling mode for VPN traffic routing.
 */
enum class SplitTunnelMode {
    /** Only browser apps are routed through VPN (default). */
    BROWSERS_ONLY,
    /** All apps are routed through VPN. */
    ALL_APPS,
    /** User selects specific apps to route through VPN. */
    CUSTOM
}

/**
 * Manages app-based split-tunneling for the VPN service.
 *
 * Determines which apps have their traffic routed through the VPN
 * for URL blocking, and which apps bypass the VPN entirely.
 */
class VpnSplitTunnelManager(
    private val context: Context
) {
    private val browserDetector = BrowserAppDetector(context)

    /** Current split-tunneling mode. */
    var mode: SplitTunnelMode = SplitTunnelMode.BROWSERS_ONLY

    /** Custom app selection (package names). */
    private val customSelectedApps = mutableSetOf<String>()

    /**
     * Configure the VPN builder with the appropriate app routing.
     *
     * @param builder The VpnService.Builder to configure.
     */
    fun configureBuilder(builder: VpnService.Builder) {
        when (mode) {
            SplitTunnelMode.BROWSERS_ONLY -> {
                configureBrowsersOnly(builder)
            }
            SplitTunnelMode.ALL_APPS -> {
                // No split-tunneling — all apps go through VPN
                // This is the default behavior when no apps are added
            }
            SplitTunnelMode.CUSTOM -> {
                configureCustom(builder)
            }
        }
    }

    /**
     * Configure VPN to only route browser traffic.
     */
    private fun configureBrowsersOnly(builder: VpnService.Builder) {
        val installedBrowsers = browserDetector.getInstalledBrowsers()

        // Add all installed browsers as allowed apps (routed through VPN)
        for (browser in installedBrowsers) {
            try {
                builder.addAllowedApplication(browser)
            } catch (e: PackageManager.NameNotFoundException) {
                // App was uninstalled since detection
            }
        }
    }

    /**
     * Configure VPN with custom app selection.
     */
    private fun configureCustom(builder: VpnService.Builder) {
        for (app in customSelectedApps) {
            try {
                builder.addAllowedApplication(app)
            } catch (e: PackageManager.NameNotFoundException) {
                // App was uninstalled
            }
        }
    }

    /**
     * Add an app to the custom selection.
     *
     * @param packageName The package name to add.
     */
    fun addCustomApp(packageName: String) {
        customSelectedApps.add(packageName)
    }

    /**
     * Remove an app from the custom selection.
     *
     * @param packageName The package name to remove.
     */
    fun removeCustomApp(packageName: String) {
        customSelectedApps.remove(packageName)
    }

    /**
     * Check if an app is in the custom selection.
     *
     * @param packageName The package name to check.
     * @return True if the app is selected.
     */
    fun isCustomAppSelected(packageName: String): Boolean {
        return customSelectedApps.contains(packageName)
    }

    /**
     * Get all custom selected apps.
     *
     * @return Set of package names.
     */
    fun getCustomSelectedApps(): Set<String> {
        return customSelectedApps.toSet()
    }

    /**
     * Alias for getCustomSelectedApps() — returns all custom selected apps.
     *
     * @return Set of package names.
     */
    fun getCustomApps(): Set<String> {
        return customSelectedApps.toSet()
    }

    /**
     * Clear all custom selected apps.
     */
    fun clearCustomApps() {
        customSelectedApps.clear()
    }

    /**
     * Get the count of apps that will be routed through VPN.
     *
     * @return The number of apps routed through VPN.
     */
    fun getRoutedAppCount(): Int {
        return when (mode) {
            SplitTunnelMode.BROWSERS_ONLY -> browserDetector.getInstalledBrowsers().size
            SplitTunnelMode.ALL_APPS -> 0 // All apps — no count limit
            SplitTunnelMode.CUSTOM -> customSelectedApps.size
        }
    }

    /**
     * Get the list of apps that will be routed through VPN.
     *
     * @return Set of package names.
     */
    fun getRoutedApps(): Set<String> {
        return when (mode) {
            SplitTunnelMode.BROWSERS_ONLY -> browserDetector.getInstalledBrowsers()
            SplitTunnelMode.ALL_APPS -> emptySet() // All apps
            SplitTunnelMode.CUSTOM -> customSelectedApps.toSet()
        }
    }

    /**
     * Get the display name of the current mode.
     */
    fun getModeDisplayName(): String {
        return when (mode) {
            SplitTunnelMode.BROWSERS_ONLY -> "Browsers Only"
            SplitTunnelMode.ALL_APPS -> "All Apps"
            SplitTunnelMode.CUSTOM -> "Custom (${customSelectedApps.size} apps)"
        }
    }
}
