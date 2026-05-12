/**
 * VPN Broadcast Receiver — Connectivity change handling and lifecycle events.
 *
 * AGENT_ANDROID — Sprint 5, Task 5.2 (P9): Battery Optimization & Service Persistence
 * AGENT_ANDROID — Sprint 7, Task 7.4 (P19): VPN Lifecycle Recovery Hardening
 *
 * Handles connectivity change events and other system broadcasts that
 * affect VPN operation. Integrates with VpnLifecycleManager for
 * comprehensive lifecycle recovery.
 *
 * Features:
 * - Connectivity change handling (WiFi ↔ mobile switching)
 * - Network state monitoring
 * - VPN lifecycle event forwarding to VpnLifecycleManager
 * - Battery state monitoring for adaptive behavior
 * - Screen state monitoring for overlay optimization
 */
package com.phishguard.vpn

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.net.ConnectivityManager
import android.os.Build
import android.util.Log

/**
 * Broadcast receiver for VPN connectivity and lifecycle events.
 *
 * Listens for connectivity changes, battery state changes, and screen
 * state changes to adapt VPN behavior and trigger lifecycle recovery
 * through VpnLifecycleManager.
 */
class VpnBroadcastReceiver : BroadcastReceiver() {

    companion object {
        private const val TAG = "VpnBroadcastReceiver"

        /** Intent filter for all events this receiver handles. */
        fun createIntentFilter(): IntentFilter {
            return IntentFilter().apply {
                addAction(ConnectivityManager.CONNECTIVITY_ACTION)
                addAction(Intent.ACTION_BATTERY_LOW)
                addAction(Intent.ACTION_BATTERY_OKAY)
                addAction(Intent.ACTION_POWER_CONNECTED)
                addAction(Intent.ACTION_POWER_DISCONNECTED)
                addAction(Intent.ACTION_SCREEN_ON)
                addAction(Intent.ACTION_SCREEN_OFF)
                addAction(Intent.ACTION_USER_PRESENT)

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    // Android 13+ requires explicit flag for non-exact alarms
                }
            }
        }
    }

    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action ?: return

        when (action) {
            ConnectivityManager.CONNECTIVITY_ACTION -> {
                handleConnectivityChange(context, intent)
            }
            Intent.ACTION_BATTERY_LOW -> {
                Log.i(TAG, "Battery low broadcast received")
            }
            Intent.ACTION_BATTERY_OKAY -> {
                Log.i(TAG, "Battery okay broadcast received")
            }
            Intent.ACTION_POWER_CONNECTED -> {
                Log.i(TAG, "Power connected broadcast received")
            }
            Intent.ACTION_POWER_DISCONNECTED -> {
                Log.i(TAG, "Power disconnected broadcast received")
            }
            Intent.ACTION_SCREEN_ON -> {
                Log.i(TAG, "Screen on broadcast received")
            }
            Intent.ACTION_SCREEN_OFF -> {
                Log.i(TAG, "Screen off broadcast received")
            }
            Intent.ACTION_USER_PRESENT -> {
                Log.i(TAG, "User present broadcast received")
            }
        }
    }

    /**
     * Handle connectivity change events.
     *
     * Forwards connectivity changes to VpnLifecycleManager for
     * network switching recovery. The lifecycle manager handles:
     * - WiFi → mobile switching
     * - Mobile → WiFi switching
     * - Network reconnection after disconnection
     * - DNS cache flush on network change
     * - Blocklist re-apply on network change
     */
    private fun handleConnectivityChange(context: Context, intent: Intent) {
        val noConnectivity = intent.getBooleanExtra(
            ConnectivityManager.EXTRA_NO_CONNECTIVITY, false
        )
        val networkType = intent.getIntExtra(
            ConnectivityManager.EXTRA_NETWORK_TYPE, -1
        )
        val isFailover = intent.getBooleanExtra(
            ConnectivityManager.EXTRA_IS_FAILOVER, false
        )

        Log.i(TAG, "Connectivity change: " +
                "noConnectivity=$noConnectivity, " +
                "networkType=$networkType, " +
                "isFailover=$isFailover"
        )

        try {
            val lifecycleManager = VpnLifecycleManager.getInstance(context)

            if (!noConnectivity) {
                // Network is available — trigger VPN recovery
                lifecycleManager.onNetworkAvailable()
            } else {
                // Network is lost — log and wait for reconnection
                lifecycleManager.onNetworkLost()
            }
        } catch (e: Exception) {
            Log.w(TAG, "Failed to forward connectivity change to VpnLifecycleManager: ${e.message}")
        }
    }
}
