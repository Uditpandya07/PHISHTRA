/**
 * Boot Receiver — Enhanced boot-time VPN restart with lifecycle integration.
 *
 * AGENT_ANDROID — Sprint 5, Task 5.2 (P9): Battery Optimization & Service Persistence
 * AGENT_ANDROID — Sprint 7, Task 7.4 (P19): VPN Lifecycle Recovery Hardening
 *
 * Handles BOOT_COMPLETED and REBOOT broadcasts to automatically restart
 * the VPN service after a device reboot. Integrates with VpnLifecycleManager
 * for comprehensive lifecycle recovery.
 *
 * Features:
 * - Auto-restart VPN on BOOT_COMPLETED (BUG-10/BUG-11 fix)
 * - Delayed start to allow system services to initialize
 * - Checks if VPN was enabled before reboot
 * - Integrates with VpnLifecycleManager for lifecycle monitoring
 * - Handles MY_PACKAGE_REPLACED for app update recovery
 * - Handles ACTION_LOCKED_BOOT_COMPLETED for direct boot mode
 */
package com.phishguard.vpn

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.net.VpnService
import android.os.Build
import android.os.SystemClock
import android.util.Log

/**
 * Broadcast receiver for boot-time VPN restart.
 *
 * Listens for BOOT_COMPLETED, MY_PACKAGE_REPLACED, and LOCKED_BOOT_COMPLETED
 * broadcasts to automatically restart the VPN service after a device reboot
 * or app update.
 *
 * The receiver uses a delayed start mechanism to ensure system services
 * are fully initialized before the VPN service is started.
 */
class BootReceiver : BroadcastReceiver() {

    companion object {
        private const val TAG = "BootReceiver"

        /** Delay before starting VPN after boot (15 seconds). */
        private const val BOOT_DELAY_MS = 15_000L

        /** Request code for the boot delay alarm. */
        private const val BOOT_ALARM_REQUEST_CODE = 8001

        /** Shared preferences key for VPN enabled state. */
        private const val PREF_VPN_ENABLED = "vpn_enabled_before_reboot"

        /** Shared preferences key for boot count. */
        private const val PREF_BOOT_COUNT = "boot_count"

        /** Action for delayed VPN start after boot. */
        const val ACTION_DELAYED_VPN_START = "com.phishguard.vpn.action.DELAYED_VPN_START"
    }

    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action ?: return

        when (action) {
            Intent.ACTION_BOOT_COMPLETED -> {
                Log.i(TAG, "BOOT_COMPLETED received")
                handleBootCompleted(context)
            }
            Intent.ACTION_LOCKED_BOOT_COMPLETED -> {
                Log.i(TAG, "LOCKED_BOOT_COMPLETED received")
                // In direct boot mode, we can't start the VPN yet.
                // Wait for BOOT_COMPLETED instead.
            }
            Intent.ACTION_MY_PACKAGE_REPLACED -> {
                Log.i(TAG, "MY_PACKAGE_REPLACED received")
                handlePackageReplaced(context)
            }
            ACTION_DELAYED_VPN_START -> {
                Log.i(TAG, "Delayed VPN start triggered")
                startVpnAfterBoot(context)
            }
        }
    }

    /**
     * Handle BOOT_COMPLETED event.
     *
     * Schedules a delayed VPN start to allow system services to initialize.
     * Uses AlarmManager.setExactAndAllowWhileIdle() for reliable scheduling
     * even on devices with strict background execution limits.
     */
    private fun handleBootCompleted(context: Context) {
        try {
            // Check if VPN was enabled before reboot
            val prefs = getPreferences(context)
            val wasVpnEnabled = prefs.getBoolean(PREF_VPN_ENABLED, false)
            val bootCount = prefs.getInt(PREF_BOOT_COUNT, 0) + 1

            // Update boot count
            prefs.edit().putInt(PREF_BOOT_COUNT, bootCount).apply()

            Log.i(TAG, "Boot #$bootCount, VPN was ${if (wasVpnEnabled) "enabled" else "disabled"} before reboot")

            if (!wasVpnEnabled) {
                Log.i(TAG, "VPN was not enabled before reboot, skipping auto-start")
                return
            }

            // Schedule delayed VPN start
            scheduleDelayedVpnStart(context)

            // Integrate with VpnLifecycleManager for lifecycle monitoring
            try {
                val lifecycleManager = VpnLifecycleManager.getInstance(context)
                lifecycleManager.onVpnStopped() // Reset state after reboot
                Log.i(TAG, "VpnLifecycleManager notified of boot event")
            } catch (e: Exception) {
                Log.w(TAG, "Failed to notify VpnLifecycleManager: ${e.message}")
            }

        } catch (e: Exception) {
            Log.e(TAG, "Failed to handle BOOT_COMPLETED: ${e.message}")
        }
    }

    /**
     * Handle MY_PACKAGE_REPLACED event.
     *
     * Restarts the VPN service after an app update to ensure continuous
     * protection. Uses a shorter delay than boot to minimize protection gap.
     */
    private fun handlePackageReplaced(context: Context) {
        try {
            Log.i(TAG, "App was updated, restarting VPN")

            // Use a shorter delay for app updates (5 seconds)
            val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager
                ?: return

            val intent = Intent(context, BootReceiver::class.java).apply {
                action = ACTION_DELAYED_VPN_START
            }

            val pendingIntent = PendingIntent.getBroadcast(
                context,
                BOOT_ALARM_REQUEST_CODE + 1, // Different request code for update
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )

            val triggerTime = SystemClock.elapsedRealtime() + 5_000L // 5-second delay

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                alarmManager.setExactAndAllowWhileIdle(
                    AlarmManager.ELAPSED_REALTIME_WAKEUP,
                    triggerTime,
                    pendingIntent
                )
            } else {
                alarmManager.setExact(
                    AlarmManager.ELAPSED_REALTIME_WAKEUP,
                    triggerTime,
                    pendingIntent
                )
            }

            Log.i(TAG, "Delayed VPN start scheduled after app update (5s delay)")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to handle MY_PACKAGE_REPLACED: ${e.message}")
        }
    }

    /**
     * Schedule a delayed VPN start after boot.
     *
     * Uses AlarmManager.setExactAndAllowWhileIdle() for reliable scheduling
     * even on devices with strict background execution limits (Android 12+).
     */
    private fun scheduleDelayedVpnStart(context: Context) {
        try {
            val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager
                ?: return

            val intent = Intent(context, BootReceiver::class.java).apply {
                action = ACTION_DELAYED_VPN_START
            }

            val pendingIntent = PendingIntent.getBroadcast(
                context,
                BOOT_ALARM_REQUEST_CODE,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )

            val triggerTime = SystemClock.elapsedRealtime() + BOOT_DELAY_MS

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                alarmManager.setExactAndAllowWhileIdle(
                    AlarmManager.ELAPSED_REALTIME_WAKEUP,
                    triggerTime,
                    pendingIntent
                )
            } else {
                alarmManager.setExact(
                    AlarmManager.ELAPSED_REALTIME_WAKEUP,
                    triggerTime,
                    pendingIntent
                )
            }

            Log.i(TAG, "Delayed VPN start scheduled in ${BOOT_DELAY_MS}ms")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to schedule delayed VPN start: ${e.message}")
        }
    }

    /**
     * Start the VPN service after boot delay.
     *
     * Checks if VPN permission is still granted and starts the service.
     * If permission is revoked, logs a warning and does not attempt to start.
     */
    private fun startVpnAfterBoot(context: Context) {
        try {
            Log.i(TAG, "Starting VPN after boot delay")

            // Check if VPN permission is still granted
            if (VpnService.prepare(context) != null) {
                Log.w(TAG, "VPN permission not granted after boot, cannot auto-start")
                return
            }

            // Start the VPN service
            val intent = Intent(context, PhishGuardVpnService::class.java).apply {
                action = PhishGuardVpnService.ACTION_START
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(intent)
            } else {
                context.startService(intent)
            }

            Log.i(TAG, "VPN service started after boot")

            // Notify VpnLifecycleManager
            try {
                val lifecycleManager = VpnLifecycleManager.getInstance(context)
                lifecycleManager.onVpnStarted()
                Log.i(TAG, "VpnLifecycleManager notified of VPN start after boot")
            } catch (e: Exception) {
                Log.w(TAG, "Failed to notify VpnLifecycleManager: ${e.message}")
            }

        } catch (e: Exception) {
            Log.e(TAG, "Failed to start VPN after boot: ${e.message}")
        }
    }

    /**
     * Save the VPN enabled state for recovery after reboot.
     *
     * This should be called when the VPN is started/stopped to persist
     * the state so the BootReceiver can restore it after a reboot.
     *
     * @param context The application context.
     * @param enabled Whether the VPN is currently enabled.
     */
    fun setVpnEnabled(context: Context, enabled: Boolean) {
        try {
            getPreferences(context).edit()
                .putBoolean(PREF_VPN_ENABLED, enabled)
                .apply()
            Log.i(TAG, "VPN enabled state saved: $enabled")
        } catch (e: Exception) {
            Log.w(TAG, "Failed to save VPN enabled state: ${e.message}")
        }
    }

    /**
     * Get the shared preferences for boot recovery.
     */
    private fun getPreferences(context: Context): SharedPreferences {
        return context.getSharedPreferences("phishguard_boot_recovery", Context.MODE_PRIVATE)
    }
}
