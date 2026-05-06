/**
 * VPN conflict detection and resolution for PhishGuard VPN service.
 *
 * AGENT_ANDROID — Sprint 17: Local VPN/DNS URL Blocker (S17-T6)
 *
 * Detects conflicts with other VPN apps, always-on VPN configurations,
 * and corporate VPNs. Provides graceful resolution options.
 */
package com.phishguard.vpn

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.VpnService
import androidx.annotation.VisibleForTesting
import java.net.NetworkInterface

/**
 * Types of VPN conflicts that can be detected.
 */
enum class VpnConflictType {
    /** Another VPN app is already active. */
    ANOTHER_VPN_ACTIVE,
    /** Device has always-on VPN configured. */
    ALWAYS_ON_VPN,
    /** A corporate VPN app is installed and may conflict. */
    CORPORATE_VPN_INSTALLED,
    /** VPN permission has been revoked. */
    PERMISSION_REVOKED,
    /** No conflict detected. */
    NO_CONFLICT
}

/**
 * Result of a VPN conflict check.
 */
data class VpnConflictResult(
    /** Whether a conflict exists. */
    val hasConflict: Boolean,
    /** The type of conflict detected. */
    val conflictType: VpnConflictType,
    /** Description of the conflict for user display. */
    val description: String,
    /** The conflicting app package name (if applicable). */
    val conflictingPackage: String? = null
)

/**
 * Detects VPN conflicts and provides resolution options.
 *
 * Checks for:
 * - Other active VPN connections
 * - Always-on VPN configuration
 * - Corporate VPN app installations
 * - VPN permission revocation
 */
class VpnConflictDetector(
    private val context: Context
) {
    // Test simulation flags
    @VisibleForTesting
    internal var simulateOtherVpn: Boolean = false

    @VisibleForTesting
    internal var simulateAlwaysOn: Boolean = false

    @VisibleForTesting
    internal var simulateCorporateVpn: Boolean = false

    @VisibleForTesting
    internal var simulatePermissionRevoked: Boolean = false

    /**
     * Simulate another VPN being active (for testing).
     */
    fun simulateOtherVpnActive(active: Boolean) {
        simulateOtherVpn = active
    }

    /**
     * Simulate always-on VPN being configured (for testing).
     */
    fun simulateAlwaysOnVpn(configured: Boolean) {
        simulateAlwaysOn = configured
    }

    /**
     * Simulate a corporate VPN being active (for testing).
     */
    fun simulateCorporateVpnActive(active: Boolean) {
        simulateCorporateVpn = active
    }

    /**
     * Simulate VPN permission being revoked (for testing).
     */
    fun simulatePermissionRevoked(revoked: Boolean) {
        simulatePermissionRevoked = revoked
    }

    // Known corporate VPN package names
    private val corporateVpnPackages = setOf(
        "com.cisco.anyconnect.vpn.android.avf",
        "com.cisco.anyconnect",
        "com.zscaler.android",
        "com.paloaltonetworks.prismacloud",
        "com.fortinet.forticlient_vpn",
        "com.checkpoint.zonealarm",
        "com.wsandroid.suite", // Zscaler
        "com.microsoft.windowsintune.companyportal",
        "com.vmware.horizon",
        "com.citrix.receiver.nomas",
        "com.jamfsoftware.jamf",
        "com.mobileiron",
        "com.airwatch.androidagent",
        "com.sophos.endpoint",
        "com.trendmicro",
        "com.mcafee.security"
    )

    /**
     * Check if another VPN is currently active on the device.
     *
     * @return True if another VPN is active.
     */
    fun isAnotherVpnActive(): Boolean {
        if (simulateOtherVpn) return true
        return try {
            val networkInterfaces = NetworkInterface.getNetworkInterfaces()
            while (networkInterfaces.hasMoreElements()) {
                val networkInterface = networkInterfaces.nextElement()
                if (networkInterface.isUp && (networkInterface.name.startsWith("tun") ||
                    networkInterface.name.startsWith("ppp") ||
                    networkInterface.name.startsWith("tap"))) {
                    return true
                }
            }
            false
        } catch (e: Exception) {
            false
        }
    }

    /**
     * Check if the device has always-on VPN configured.
     *
     * @return True if always-on VPN is configured.
     */
    fun isAlwaysOnVpnConfigured(): Boolean {
        if (simulateAlwaysOn) return true
        return try {
            val connectivityManager = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
            val activeNetwork = connectivityManager.activeNetwork ?: return false
            val capabilities = connectivityManager.getNetworkCapabilities(activeNetwork) ?: return false
            capabilities.hasTransport(NetworkCapabilities.TRANSPORT_VPN)
        } catch (e: Exception) {
            false
        }
    }

    /**
     * Check if a corporate VPN app is installed.
     *
     * @return The package name of the first detected corporate VPN, or null.
     */
    fun detectCorporateVpn(): String? {
        if (simulateCorporateVpn) return corporateVpnPackages.first()
        val packageManager = context.packageManager
        for (pkg in corporateVpnPackages) {
            try {
                packageManager.getPackageInfo(pkg, 0)
                return pkg
            } catch (e: PackageManager.NameNotFoundException) {
                // Package not installed
            }
        }
        return null
    }

    /**
     * Check if VPN permission has been revoked.
     *
     * @return True if VPN permission is not granted.
     */
    fun isVpnPermissionRevoked(): Boolean {
        if (simulatePermissionRevoked) return true
        return try {
            val intent = VpnService.prepare(context)
            intent != null // If prepare returns an intent, permission is needed
        } catch (e: Exception) {
            true
        }
    }

    /**
     * Perform a comprehensive conflict check.
     *
     * @return A VpnConflictResult describing the first conflict found.
     */
    fun checkForConflicts(): VpnConflictResult {
        // Check permission first
        if (isVpnPermissionRevoked()) {
            return VpnConflictResult(
                hasConflict = true,
                conflictType = VpnConflictType.PERMISSION_REVOKED,
                description = "VPN permission has been revoked. Please re-enable in Settings."
            )
        }

        // Check always-on VPN
        if (isAlwaysOnVpnConfigured()) {
            return VpnConflictResult(
                hasConflict = true,
                conflictType = VpnConflictType.ALWAYS_ON_VPN,
                description = "Your device has always-on VPN enabled. PhishGuard VPN cannot activate while another VPN is always-on. Please disable always-on VPN in system Settings."
            )
        }

        // Check another active VPN
        if (isAnotherVpnActive()) {
            return VpnConflictResult(
                hasConflict = true,
                conflictType = VpnConflictType.ANOTHER_VPN_ACTIVE,
                description = "Another VPN app is currently active. PhishGuard VPN cannot run alongside another VPN."
            )
        }

        // Check corporate VPN
        val corporateVpn = detectCorporateVpn()
        if (corporateVpn != null) {
            return VpnConflictResult(
                hasConflict = true,
                conflictType = VpnConflictType.CORPORATE_VPN_INSTALLED,
                description = "Corporate VPN detected ($corporateVpn). PhishGuard VPN may not work with your organization's VPN.",
                conflictingPackage = corporateVpn
            )
        }

        return VpnConflictResult(
            hasConflict = false,
            conflictType = VpnConflictType.NO_CONFLICT,
            description = "No conflicts detected."
        )
    }

    /**
     * Get the intent to prepare VPN service (request permission).
     *
     * @return The intent from VpnService.prepare(), or null if already prepared.
     */
    fun getVpnPrepareIntent(): Intent? {
        return try {
            VpnService.prepare(context)
        } catch (e: Exception) {
            null
        }
    }
}
