/**
 * Boot receiver to restart the notification listener after device reboot.
 *
 * AGENT_ANDROID — Sprint 12: Notification listener (S12-T3)
 *
 * On BOOT_COMPLETED, this receiver checks if the notification scanner
 * was enabled before reboot and re-enables it if needed.
 */
package com.phishguard.scanner

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log
import com.phishguard.PhishGuardApp
import com.phishguard.data.entity.SettingsEntity
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

/**
 * Broadcast receiver for BOOT_COMPLETED.
 *
 * Restarts the notification listener service if it was enabled before reboot.
 * Also re-initialises the Rust scanner.
 */
class BootReceiver : BroadcastReceiver() {

    private val TAG = "BootReceiver"
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_BOOT_COMPLETED) return

        Log.i(TAG, "Device boot completed — re-initialising scanner")

        // Re-initialise the Rust scanner
        RustBridge.initScanner()

        // Check if notification scanner was enabled before reboot
        scope.launch {
            try {
                val app = PhishGuardApp.instance
                val settingsDao = app.database.settingsDao()
                val enabled = settingsDao.getBoolean(
                    SettingsEntity.KEY_NOTIFICATION_SCANNER_ENABLED,
                    false
                )

                if (enabled) {
                    Log.i(TAG, "Notification scanner was enabled before reboot")
                    // The NotificationListenerService will be automatically
                    // re-bound by the system on boot if the user has granted
                    // BIND_NOTIFICATION_LISTENER_SERVICE permission.
                }
            } catch (e: Exception) {
                Log.w(TAG, "Failed to check notification scanner state: ${e.message}")
            }
        }
    }
}
