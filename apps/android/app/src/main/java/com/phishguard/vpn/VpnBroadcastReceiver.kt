/**
 * VPN broadcast receiver for PhishGuard VPN quick controls.
 *
 * AGENT_ANDROID — Sprint 17: Local VPN/DNS URL Blocker (S17-T7)
 *
 * Handles notification action broadcasts for VPN pause/resume/stop.
 */
package com.phishguard.vpn

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * Broadcast receiver for VPN notification actions.
 *
 * Handles:
 * - ACTION_PAUSE_VPN: Pause the VPN service
 * - ACTION_RESUME_VPN: Resume the VPN service
 * - ACTION_STOP_VPN: Stop the VPN service
 */
class VpnBroadcastReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        when (intent.action) {
            VpnStatusManager.ACTION_PAUSE_VPN -> {
                handlePauseVpn(context)
            }
            VpnStatusManager.ACTION_RESUME_VPN -> {
                handleResumeVpn(context)
            }
            VpnStatusManager.ACTION_STOP_VPN -> {
                handleStopVpn(context)
            }
        }
    }

    private fun handlePauseVpn(context: Context) {
        val intent = Intent(context, PhishGuardVpnService::class.java).apply {
            action = PhishGuardVpnService.ACTION_PAUSE_VPN
        }
        context.startService(intent)
    }

    private fun handleResumeVpn(context: Context) {
        val intent = Intent(context, PhishGuardVpnService::class.java).apply {
            action = PhishGuardVpnService.ACTION_RESUME_VPN
        }
        context.startService(intent)
    }

    private fun handleStopVpn(context: Context) {
        val intent = Intent(context, PhishGuardVpnService::class.java).apply {
            action = PhishGuardVpnService.ACTION_STOP_VPN
        }
        context.startService(intent)
    }
}
