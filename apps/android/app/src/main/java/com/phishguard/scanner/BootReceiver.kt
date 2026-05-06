/**
 * Boot receiver to restart services after device reboot.
 *
 * AGENT_ANDROID — Sprint 12: Notification listener (S12-T3)
 * AGENT_ANDROID — Sprint 15: Accessibility Service (S15-T1)
 *
 * On BOOT_COMPLETED, this receiver checks which services were enabled
 * before reboot and re-enables them if needed.
 *
 * ## BUG-2/S12-T3 FIX: Force-Stop Resilience (Notification Listener)
 *
 * Android removes notification listener bindings when an app is force-stopped.
 * This receiver handles this by:
 * 1. Checking if the notification scanner was enabled before reboot/force-stop
 * 2. If enabled, starting the NotificationListenerService explicitly to
 *    trigger the binding retry mechanism
 * 3. The service's onStartCommand() will call requestRebind() to force the
 *    system to bind to the service again
 *
 * ## BUG-1/BUG-3 FIX: Post-Reboot Re-registration
 *
 * After device reboot, the system may not automatically bind to the
 * NotificationListenerService even if it was previously enabled. This
 * receiver ensures the service is started and the binding retry mechanism
 * is triggered.
 *
 * ## BUG-5/S15-T1 FIX: Accessibility Service Force-Stop Resilience
 *
 * Android removes accessibility service bindings when an app is force-stopped.
 * The `enabled_accessibility_services` system setting is cleared. This receiver
 * handles this by:
 * 1. Checking if screen monitoring was enabled before reboot/force-stop
 * 2. If enabled, logging a warning that the user needs to re-enable the
 *    accessibility service in system settings
 * 3. Starting the ScreenMonitorAccessibilityService explicitly to trigger
 *    the system to bind to it again
 */
package com.phishguard.scanner

import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.provider.Settings
import android.util.Log
import com.phishguard.PhishGuardApp
import com.phishguard.data.entity.SettingsEntity
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/**
 * Broadcast receiver for BOOT_COMPLETED.
 *
 * Restarts services after device reboot:
 * - Notification listener service (if enabled before reboot)
 * - Accessibility service (if enabled before reboot)
 * - Rust scanner re-initialisation
 *
 * ## BUG-2 Fix (Notification Listener)
 *
 * After force-stop, the `enabled_notification_listeners` system setting is
 * cleared by Android. This receiver cannot directly restore it (system
 * protection), but it can:
 * 1. Start the NotificationListenerService explicitly
 * 2. The service's binding retry mechanism will attempt to re-bind
 * 3. If the user re-enables the listener in system settings, the service
 *    will automatically connect
 *
 * ## BUG-5 Fix (Accessibility Service)
 *
 * After force-stop, the `enabled_accessibility_services` system setting is
 * cleared by Android. This receiver handles this by:
 * 1. Checking if screen monitoring was enabled before reboot/force-stop
 * 2. If enabled, starting the ScreenMonitorAccessibilityService explicitly
 *    to trigger the system to bind to it again
 * 3. Logging a warning so the user can be prompted to re-enable the service
 *    in system settings if the automatic re-binding fails
 */
class BootReceiver : BroadcastReceiver() {

    private val TAG = "BootReceiver"
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_BOOT_COMPLETED) return

        Log.i(TAG, "Device boot completed — re-initialising scanner and services")

        // Re-initialise the Rust scanner
        RustBridge.initScanner()

        // Check which services were enabled before reboot
        scope.launch {
            try {
                val app = PhishGuardApp.instance
                val settingsDao = app.database.settingsDao()

                // ── BUG-5: Re-register Accessibility Service ──────────────────
                val screenMonitoringEnabled = settingsDao.getBoolean(
                    SettingsEntity.KEY_SCREEN_MONITORING_ENABLED,
                    false
                )

                if (screenMonitoringEnabled) {
                    Log.i(TAG, "Screen monitoring was enabled before reboot")

                    // BUG-5 FIX: Start the ScreenMonitorAccessibilityService
                    // explicitly to trigger the system to bind to it again.
                    // After force-stop, the system clears the accessibility
                    // service binding, but starting the service explicitly
                    // can help re-establish the connection.
                    try {
                        val serviceIntent = Intent(
                            context,
                            ScreenMonitorAccessibilityService::class.java
                        )
                        context.startService(serviceIntent)
                        Log.i(TAG, "ScreenMonitorAccessibilityService started after reboot")

                        // Check if the accessibility service is actually enabled
                        // in system settings. If not, log a warning so the user
                        // can be prompted to re-enable it.
                        val enabledServices = Settings.Secure.getString(
                            context.contentResolver,
                            Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES
                        )
                        val ourServiceName = "${context.packageName}/" +
                                "com.phishguard.scanner.ScreenMonitorAccessibilityService"
                        if (enabledServices == null || !enabledServices.contains(ourServiceName)) {
                            Log.w(TAG, "BUG-5: Accessibility service not enabled in system settings " +
                                    "after reboot. User may need to re-enable it manually.")
                        } else {
                            Log.i(TAG, "BUG-5: Accessibility service is enabled in system settings")
                        }
                    } catch (e: Exception) {
                        Log.e(TAG, "Failed to start accessibility service after reboot: ${e.message}", e)
                    }
                } else {
                    Log.i(TAG, "Screen monitoring was not enabled before reboot, skipping")
                }

                // ── BUG-2/BUG-9: Re-register Notification Listener ────────────
                // BUG-9 FIX (Sprint 16): Use KEY_NOTIFICATION_PROTECTION_ENABLED as the
                // single source of truth. Fall back to the deprecated key for backward
                // compatibility with existing installations.
                var notificationEnabled = settingsDao.getBoolean(
                    SettingsEntity.KEY_NOTIFICATION_PROTECTION_ENABLED,
                    false
                )
                if (!notificationEnabled) {
                    // Backward compatibility: check the deprecated key
                    notificationEnabled = settingsDao.getBoolean(
                        SettingsEntity.KEY_NOTIFICATION_SCANNER_ENABLED,
                        false
                    )
                }

                if (notificationEnabled) {
                    Log.i(TAG, "Notification scanner was enabled before reboot")

                    // BUG-2 FIX: Start the NotificationListenerService explicitly
                    // to trigger the binding retry mechanism.
                    try {
                        val serviceIntent = Intent(
                            context,
                            NotificationListenerService::class.java
                        )
                        context.startService(serviceIntent)
                        Log.i(TAG, "NotificationListenerService started after reboot")

                        // BUG-1/BUG-3 FIX: Call requestRebind() to force the
                        // system to bind to the service.
                        val cn = ComponentName(
                            context,
                            NotificationListenerService::class.java
                        )
                        android.service.notification.NotificationListenerService.requestRebind(cn)
                        Log.i(TAG, "requestRebind() called after reboot for $cn")
                    } catch (e: Exception) {
                        Log.e(TAG, "Failed to start notification listener after reboot: ${e.message}", e)
                    }
                } else {
                    Log.i(TAG, "Notification scanner was not enabled before reboot, skipping")
                }

                // ── BUG-10/BUG-11 FIX (Sprint 17): Re-register VPN Service ─────
                val vpnBlockerEnabled = settingsDao.getBoolean(
                    SettingsEntity.KEY_VPN_BLOCKER_ENABLED,
                    false
                )

                if (vpnBlockerEnabled) {
                    Log.i(TAG, "VPN blocker was enabled before reboot")

                    // BUG-10 FIX: Start the PhishGuardVpnService explicitly
                    // to re-establish the VPN tunnel after reboot.
                    try {
                        val serviceIntent = Intent(
                            context,
                            com.phishguard.vpn.PhishGuardVpnService::class.java
                        ).apply {
                            action = com.phishguard.vpn.PhishGuardVpnService.ACTION_START
                        }
                        context.startForegroundService(serviceIntent)
                        Log.i(TAG, "BUG-10: PhishGuardVpnService started after reboot")

                        // Update VpnStatusManager to reflect the starting state
                        app.vpnStatusManager.updateState(
                            com.phishguard.vpn.VpnState.CONNECTING,
                            "VPN starting after reboot"
                        )
                    } catch (e: Exception) {
                        Log.e(TAG, "BUG-10: Failed to start VPN service after reboot: ${e.message}", e)
                    }
                } else {
                    Log.i(TAG, "VPN blocker was not enabled before reboot, skipping")
                }
            } catch (e: Exception) {
                Log.w(TAG, "Failed to check service states: ${e.message}")

                // BUG-2/BUG-5 FIX: Even if we can't check the database, try to
                // start both services anyway. Each service will check its own
                // settings and only activate if enabled.
                try {
                    val notifIntent = Intent(context, NotificationListenerService::class.java)
                    context.startService(notifIntent)
                    Log.i(TAG, "NotificationListenerService started after reboot (fallback)")
                } catch (e2: Exception) {
                    Log.e(TAG, "Failed to start notification listener (fallback): ${e2.message}")
                }

                try {
                    val a11yIntent = Intent(context, ScreenMonitorAccessibilityService::class.java)
                    context.startService(a11yIntent)
                    Log.i(TAG, "ScreenMonitorAccessibilityService started after reboot (fallback)")
                } catch (e2: Exception) {
                    Log.e(TAG, "Failed to start accessibility service (fallback): ${e2.message}")
                }

                // BUG-10/BUG-11 FIX (Sprint 17): Try to start VPN service as fallback
                try {
                    val vpnIntent = Intent(
                        context,
                        com.phishguard.vpn.PhishGuardVpnService::class.java
                    ).apply {
                        action = com.phishguard.vpn.PhishGuardVpnService.ACTION_START
                    }
                    context.startForegroundService(vpnIntent)
                    Log.i(TAG, "BUG-10: PhishGuardVpnService started after reboot (fallback)")
                } catch (e2: Exception) {
                    Log.e(TAG, "BUG-10: Failed to start VPN service (fallback): ${e2.message}")
                }
            }
        }
    }
}
