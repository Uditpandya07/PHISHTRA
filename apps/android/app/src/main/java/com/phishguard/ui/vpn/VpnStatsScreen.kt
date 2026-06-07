package com.phishguard.ui.vpn

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.phishguard.PhishGuardApp
import com.phishguard.data.entity.SettingsEntity
import com.phishguard.vpn.BlockingEngineStats
import com.phishguard.ui.theme.NeonBlue
import com.phishguard.ui.theme.RiskCritical
import com.phishguard.ui.theme.RiskSafe
import com.phishguard.ui.theme.glassmorphicBorder
import com.phishguard.ui.theme.neonGlow
import com.phishguard.ui.components.LiveWaveformGraph
import kotlinx.coroutines.launch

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
                title = { Text("VPN Shield Statistics", fontWeight = FontWeight.Bold) },
                navigationIcon = {
                    TextButton(onClick = onBack) {
                        Text("Back", color = NeonBlue)
                    }
                },
                actions = {
                    TextButton(onClick = onRefresh) {
                        Text("Refresh", color = NeonBlue)
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = MaterialTheme.colorScheme.background
                )
            )
        }
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .padding(16.dp)
                .verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            // Live Waveform graph for VPN data flow
            Card(
                modifier = Modifier
                    .fillMaxWidth()
                    .neonGlow(NeonBlue.copy(alpha = 0.1f))
                    .glassmorphicBorder(),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
            ) {
                Column(modifier = Modifier.padding(16.dp)) {
                    Text(
                        text = "DATA FLOW REAL-TIME SPECTRUM",
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold,
                        color = Color.Gray
                    )
                    Spacer(modifier = Modifier.height(8.dp))
                    LiveWaveformGraph(
                        dataPoints = listOf(15f, 22f, 18f, 40f, 32f, 45f, 50f, 38f, 25f, 60f, 75f, 55f),
                        lineColor = NeonBlue,
                        fillColor = NeonBlue
                    )
                }
            }

            // Summary cards
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                StatCard(
                    title = "Blocked Today",
                    value = stats.domainsBlockedToday.toString(),
                    icon = Icons.Default.Block,
                    color = RiskCritical,
                    modifier = Modifier.weight(1f)
                )
                StatCard(
                    title = "Allowed Today",
                    value = stats.domainsAllowedToday.toString(),
                    icon = Icons.Default.CheckCircle,
                    color = RiskSafe,
                    modifier = Modifier.weight(1f)
                )
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                StatCard(
                    title = "Data Processed",
                    value = formatBytes(stats.totalDataProcessed),
                    icon = Icons.Default.Cloud,
                    color = NeonBlue,
                    modifier = Modifier.weight(1f)
                )
                StatCard(
                    title = "Shield Uptime",
                    value = formatUptime(stats.uptimeMs),
                    icon = Icons.Default.Timer,
                    color = Color.LightGray,
                    modifier = Modifier.weight(1f)
                )
            }

            // Detailed stats
            Card(
                modifier = Modifier
                    .fillMaxWidth()
                    .glassmorphicBorder(),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
            ) {
                Column(
                    modifier = Modifier.padding(16.dp)
                ) {
                    Text(
                        text = "Vulnerability Rules Engine Status",
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold,
                        color = Color.White
                    )

                    Spacer(modifier = Modifier.height(12.dp))

                    DetailRow("Blocklist Size", stats.blocklistSize.toString())
                    DetailRow("Allowlist Size", stats.allowlistSize.toString())
                    DetailRow("Unknown Domain Policy", stats.unknownDomainPolicy.name.replace("_", " "))
                    DetailRow("Block Rate", calculateBlockRate(stats))
                }
            }

            // QUIC Blocking Toggle Card
            Card(
                modifier = Modifier
                    .fillMaxWidth()
                    .glassmorphicBorder(),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
            ) {
                val scope = rememberCoroutineScope()
                val settingsDao = PhishGuardApp.instance.database.settingsDao()
                var quicBlockingEnabled by remember {
                    mutableStateOf(true)
                }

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
                            tint = NeonBlue,
                            modifier = Modifier.size(24.dp)
                        )
                        Spacer(modifier = Modifier.width(12.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = "QUIC Protocol Shield",
                                style = MaterialTheme.typography.titleSmall,
                                fontWeight = FontWeight.SemiBold,
                                color = Color.White
                            )
                            Text(
                                text = "Forces HTTPS fallback for SNI inspection",
                                style = MaterialTheme.typography.bodySmall,
                                color = Color.Gray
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
                            "QUIC (HTTP/3) UDP traffic on port 443 is blocked. This forces browsers to fallback to TCP/TLS, letting the local VPN inspect the Server Name Indication (SNI) to prevent phishing."
                        else
                            "QUIC traffic is allowed. HTTP/3 connections will bypass local SNI inspections, reducing protection coverage.",
                        style = MaterialTheme.typography.bodySmall,
                        color = Color.LightGray
                    )
                }
            }

            // Info Card
            Card(
                modifier = Modifier
                    .fillMaxWidth()
                    .glassmorphicBorder(),
                colors = CardDefaults.cardColors(
                    containerColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f)
                )
            ) {
                Column(
                    modifier = Modifier.padding(16.dp)
                ) {
                    Text(
                        text = "Privacy Guarantee",
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold,
                        color = Color.White
                    )
                    Spacer(modifier = Modifier.height(8.dp))
                    Text(
                        text = "All statistics are stored locally and resets when the VPN service restarts. No network analysis or telemetry data leaves your device.",
                        style = MaterialTheme.typography.bodySmall,
                        color = Color.Gray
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
    Card(
        modifier = modifier.glassmorphicBorder(),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
    ) {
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
                fontWeight = FontWeight.ExtraBold,
                color = color
            )
            Text(
                text = title,
                style = MaterialTheme.typography.bodySmall,
                color = Color.Gray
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
            color = Color.Gray
        )
        Text(
            text = value,
            style = MaterialTheme.typography.bodyMedium,
            fontWeight = FontWeight.Bold,
            color = Color.White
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
