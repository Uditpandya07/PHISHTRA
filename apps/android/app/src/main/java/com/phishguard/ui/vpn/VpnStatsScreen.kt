/**
 * VPN statistics screen for PhishGuard.
 *
 * AGENT_ANDROID — Sprint 17: Local VPN/DNS URL Blocker (S17-T7)
 *
 * Displays detailed VPN statistics including domains blocked/allowed,
 * total data processed, and VPN uptime.
 */
package com.phishguard.ui.vpn

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Block
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Cloud
import androidx.compose.material.icons.filled.Timer
import androidx.compose.material.icons.filled.Speed
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.phishguard.PhishGuardApp
import com.phishguard.data.entity.SettingsEntity
import com.phishguard.vpn.BlockingEngineStats
import kotlinx.coroutines.launch

/**
 * VPN statistics screen.
 *
 * Shows detailed statistics about VPN blocking activity.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun VpnStatsScreen(
    stats: BlockingEngineStats,
    onBack: () -> Unit,
    onRefresh: () -> Unit
) {
    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("VPN Statistics") },
                navigationIcon = {
                    TextButton(onClick = onBack) {
                        Text("Back")
                    }
                },
                actions = {
                    TextButton(onClick = onRefresh) {
                        Text("Refresh")
                    }
                }
            )
        }
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .padding(16.dp)
                .verticalScroll(rememberScrollState())
        ) {
            // Summary cards
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                StatCard(
                    title = "Blocked Today",
                    value = stats.domainsBlockedToday.toString(),
                    icon = Icons.Default.Block,
                    color = MaterialTheme.colorScheme.error,
                    modifier = Modifier.weight(1f)
                )
                StatCard(
                    title = "Allowed Today",
                    value = stats.domainsAllowedToday.toString(),
                    icon = Icons.Default.CheckCircle,
                    color = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.weight(1f)
                )
            }

            Spacer(modifier = Modifier.height(12.dp))

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                StatCard(
                    title = "Data Processed",
                    value = formatBytes(stats.totalDataProcessed),
                    icon = Icons.Default.Cloud,
                    color = MaterialTheme.colorScheme.tertiary,
                    modifier = Modifier.weight(1f)
                )
                StatCard(
                    title = "Uptime",
                    value = formatUptime(stats.uptimeMs),
                    icon = Icons.Default.Timer,
                    color = MaterialTheme.colorScheme.secondary,
                    modifier = Modifier.weight(1f)
                )
            }

            Spacer(modifier = Modifier.height(24.dp))

            // Detailed stats
            Card(
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    modifier = Modifier.padding(16.dp)
                ) {
                    Text(
                        text = "Blocklist Status",
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold
                    )

                    Spacer(modifier = Modifier.height(12.dp))

                    DetailRow("Blocklist Size", stats.blocklistSize.toString())
                    DetailRow("Allowlist Size", stats.allowlistSize.toString())
                    DetailRow("Unknown Domain Policy", stats.unknownDomainPolicy.name.replace("_", " "))
                    DetailRow("Block Rate", calculateBlockRate(stats))
                }
            }

            Spacer(modifier = Modifier.height(16.dp))

            // ── QUIC Blocking Toggle (Sprint 1, Task 1.1 — P1) ────────────────
            Card(
                modifier = Modifier.fillMaxWidth()
            ) {
                val scope = rememberCoroutineScope()
                val settingsDao = PhishGuardApp.instance.database.settingsDao()
                var quicBlockingEnabled by remember {
                    mutableStateOf(true)
                }

                // Load initial state
                LaunchedEffect(Unit) {
                    quicBlockingEnabled = settingsDao.getBoolean(
                        SettingsEntity.KEY_QUIC_BLOCKING_ENABLED,
                        true
                    )
                }

                Column(
                    modifier = Modifier.padding(16.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(
                            imageVector = Icons.Default.Speed,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.size(24.dp)
                        )
                        Spacer(modifier = Modifier.width(12.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = "QUIC Blocking",
                                style = MaterialTheme.typography.titleSmall,
                                fontWeight = FontWeight.SemiBold
                            )
                            Text(
                                text = "Block QUIC (HTTP/3) to force TCP/TLS fallback for SNI inspection",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                        Switch(
                            checked = quicBlockingEnabled,
                            onCheckedChange = { enabled ->
                                quicBlockingEnabled = enabled
                                scope.launch {
                                    settingsDao.setBoolean(
                                        SettingsEntity.KEY_QUIC_BLOCKING_ENABLED,
                                        enabled
                                    )
                                }
                            }
                        )
                    }

                    Spacer(modifier = Modifier.height(8.dp))

                    Text(
                        text = if (quicBlockingEnabled)
                            "QUIC packets on UDP port 443 are detected and dropped. " +
                                    "Browsers will fall back to TCP/TLS, allowing the VPN to " +
                                    "inspect TLS Server Name Indication (SNI) for domain blocking."
                        else
                            "QUIC traffic is allowed through. Browsers may use HTTP/3 " +
                                    "which bypasses TLS SNI inspection. Disable only if you " +
                                    "experience issues with QUIC-dependent applications.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }

            Spacer(modifier = Modifier.height(16.dp))

            // Info card
            Card(
                modifier = Modifier.fillMaxWidth(),
                colors = CardDefaults.cardColors(
                    containerColor = MaterialTheme.colorScheme.surfaceVariant
                )
            ) {
                Column(
                    modifier = Modifier.padding(16.dp)
                ) {
                    Text(
                        text = "About VPN Statistics",
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold
                    )
                    Spacer(modifier = Modifier.height(8.dp))
                    Text(
                        text = "Statistics are reset when the VPN is restarted. " +
                                "Blocked domains are prevented from loading in your browser. " +
                                "All blocking decisions are made locally on your device.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }
        }
    }
}

@Composable
private fun StatCard(
    title: String,
    value: String,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    color: androidx.compose.ui.graphics.Color,
    modifier: Modifier = Modifier
) {
    Card(modifier = modifier) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = color,
                modifier = Modifier.size(32.dp)
            )
            Spacer(modifier = Modifier.height(8.dp))
            Text(
                text = value,
                style = MaterialTheme.typography.headlineSmall,
                fontWeight = FontWeight.Bold,
                color = color
            )
            Text(
                text = title,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
    }
}

@Composable
private fun DetailRow(label: String, value: String) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 4.dp),
        horizontalArrangement = Arrangement.SpaceBetween
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )
        Text(
            text = value,
            style = MaterialTheme.typography.bodyMedium,
            fontWeight = FontWeight.Medium
        )
    }
}

private fun formatBytes(bytes: Long): String {
    return when {
        bytes < 1024 -> "$bytes B"
        bytes < 1024 * 1024 -> "${bytes / 1024} KB"
        bytes < 1024 * 1024 * 1024 -> "${"%.1f".format(bytes.toDouble() / (1024 * 1024))} MB"
        else -> "${"%.2f".format(bytes.toDouble() / (1024 * 1024 * 1024))} GB"
    }
}

private fun formatUptime(ms: Long): String {
    val seconds = ms / 1000
    val minutes = seconds / 60
    val hours = minutes / 60

    return when {
        hours > 0 -> "${hours}h ${minutes % 60}m"
        minutes > 0 -> "${minutes}m ${seconds % 60}s"
        else -> "${seconds}s"
    }
}

private fun calculateBlockRate(stats: BlockingEngineStats): String {
    val total = stats.domainsBlockedToday + stats.domainsAllowedToday
    if (total == 0) return "0%"
    val rate = (stats.domainsBlockedToday.toDouble() / total) * 100
    return "${"%.1f".format(rate)}%"
}
