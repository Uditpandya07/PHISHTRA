/**
 * VPN statistics activity for PhishGuard.
 *
 * AGENT_ANDROID — Sprint 17: Local VPN/DNS URL Blocker (S17-T7)
 *
 * Activity wrapper for the VpnStatsScreen composable.
 */
package com.phishguard.ui.vpn

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.ui.Modifier
import com.phishguard.vpn.BlockingEngineStats
import com.phishguard.vpn.UnknownDomainPolicy

class VpnStatsActivity : ComponentActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        setContent {
            MaterialTheme {
                Surface(
                    modifier = Modifier.fillMaxSize(),
                    color = MaterialTheme.colorScheme.background
                ) {
                    VpnStatsScreen(
                        stats = BlockingEngineStats(
                            blocklistSize = 0,
                            allowlistSize = 0,
                            unknownDomainPolicy = UnknownDomainPolicy.PASS_THROUGH,
                            domainsBlockedToday = 0,
                            domainsAllowedToday = 0,
                            totalDataProcessed = 0L,
                            uptimeMs = 0L
                        ),
                        onBack = { finish() },
                        onRefresh = { /* Refresh from VPN service */ }
                    )
                }
            }
        }
    }
}
