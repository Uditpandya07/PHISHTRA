/**
 * Privacy dashboard screen for screen content monitoring.
 *
 * AGENT_ANDROID — Sprint 15: Privacy safeguards for screen content (S15-T7)
 *
 * Displays privacy-related information about screen monitoring:
 * - Which apps are monitored and excluded
 * - How many URLs were scanned today
 * - How many threats were found
 * - Privacy guarantees (in-memory only, URL-only extraction, etc.)
 * - "What PhishGuard sees on your screen" explanation
 *
 * # Privacy
 *
 * - No URLs, screen content, or user data is displayed.
 * - Only metadata (counts, status, uptime) is shown.
 * - The dashboard is informational only — no sensitive data is exposed.
 */
package com.phishguard.ui.privacy

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Description
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Shield
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.VisibilityOff
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel

/**
 * Privacy dashboard screen composable.
 *
 * Shows privacy-related information about screen content monitoring.
 *
 * @param onNavigateBack Callback to navigate back.
 * @param viewModel The ViewModel for this screen.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PrivacyDashboardScreen(
    onNavigateBack: () -> Unit,
    viewModel: PrivacyDashboardViewModel = viewModel()
) {
    val uiState by viewModel.uiState.collectAsState()

    LaunchedEffect(Unit) {
        viewModel.refreshDashboard()
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Privacy Dashboard") },
                navigationIcon = {
                    IconButton(onClick = onNavigateBack) {
                        Icon(Icons.Default.ArrowBack, contentDescription = "Go back")
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = MaterialTheme.colorScheme.surface
                )
            )
        }
    ) { paddingValues ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(paddingValues)
                .verticalScroll(rememberScrollState())
                .padding(16.dp)
        ) {
            // ── Service Status Card ────────────────────────────────────────────
            PrivacyStatusCard(
                title = "Screen Monitoring Status",
                isActive = uiState.isServiceActive,
                activeText = "Active — Monitoring ${uiState.monitoredAppCount} app${if (uiState.monitoredAppCount != 1) "s" else ""}",
                inactiveText = "Inactive — Enable in Settings"
            )

            Spacer(modifier = Modifier.height(16.dp))

            // ── Statistics Card ────────────────────────────────────────────────
            Card(
                modifier = Modifier.fillMaxWidth(),
                colors = CardDefaults.cardColors(
                    containerColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f)
                )
            ) {
                Column(modifier = Modifier.padding(16.dp)) {
                    Text(
                        text = "Today's Activity",
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.SemiBold
                    )
                    Spacer(modifier = Modifier.height(12.dp))

                    StatRow(
                        icon = Icons.Default.Visibility,
                        label = "URLs Scanned",
                        value = "${uiState.todayScanCount}",
                        color = MaterialTheme.colorScheme.primary
                    )
                    Spacer(modifier = Modifier.height(8.dp))

                    StatRow(
                        icon = Icons.Default.Shield,
                        label = "Threats Found",
                        value = "${uiState.todayThreatCount}",
                        color = if (uiState.todayThreatCount > 0)
                            MaterialTheme.colorScheme.error
                        else
                            MaterialTheme.colorScheme.primary
                    )
                    Spacer(modifier = Modifier.height(8.dp))

                    StatRow(
                        icon = Icons.Default.Info,
                        label = "Monitored Apps",
                        value = "${uiState.monitoredAppCount}",
                        color = MaterialTheme.colorScheme.primary
                    )
                    Spacer(modifier = Modifier.height(8.dp))

                    StatRow(
                        icon = Icons.Default.Description,
                        label = "Excluded Apps",
                        value = "${uiState.excludedAppCount}",
                        color = MaterialTheme.colorScheme.tertiary
                    )
                }
            }

            Spacer(modifier = Modifier.height(16.dp))

            // ── Privacy Guarantees Card ────────────────────────────────────────
            Card(
                modifier = Modifier.fillMaxWidth(),
                colors = CardDefaults.cardColors(
                    containerColor = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.3f)
                )
            ) {
                Column(modifier = Modifier.padding(16.dp)) {
                    Text(
                        text = "Privacy Guarantees",
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.SemiBold
                    )
                    Spacer(modifier = Modifier.height(12.dp))

                    PrivacyGuaranteeItem(
                        icon = Icons.Default.Lock,
                        text = "Screen content is processed in-memory only — never written to disk",
                        verified = uiState.isInMemoryOnly
                    )
                    Spacer(modifier = Modifier.height(8.dp))

                    PrivacyGuaranteeItem(
                        icon = Icons.Default.Visibility,
                        text = "Only URLs are extracted — all non-URL text is immediately discarded",
                        verified = uiState.isUrlOnlyExtraction
                    )
                    Spacer(modifier = Modifier.height(8.dp))

                    PrivacyGuaranteeItem(
                        icon = Icons.Default.Shield,
                        text = "Sensitive apps (banking, password managers) are auto-excluded",
                        verified = uiState.excludedAppCount > 0
                    )
                    Spacer(modifier = Modifier.height(8.dp))

                    PrivacyGuaranteeItem(
                        icon = Icons.Default.VisibilityOff,
                        text = "Incognito/private browsing tabs are detected and skipped",
                        verified = uiState.isIncognitoDetectionEnabled
                    )
                    Spacer(modifier = Modifier.height(8.dp))

                    PrivacyGuaranteeItem(
                        icon = Icons.Default.CheckCircle,
                        text = "Screenshot protection active — no processing during screenshots",
                        verified = uiState.isScreenshotProtected
                    )
                }
            }

            Spacer(modifier = Modifier.height(16.dp))

            // ── What PhishGuard Sees Card ──────────────────────────────────────
            Card(
                modifier = Modifier.fillMaxWidth(),
                colors = CardDefaults.cardColors(
                    containerColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f)
                )
            ) {
                Column(modifier = Modifier.padding(16.dp)) {
                    Text(
                        text = "What PhishGuard Sees on Your Screen",
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.SemiBold
                    )
                    Spacer(modifier = Modifier.height(12.dp))

                    Text(
                        text = "PhishGuard's screen monitoring is designed with your privacy as the top priority. Here's exactly what happens:",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )

                    Spacer(modifier = Modifier.height(12.dp))

                    PrivacyStep(
                        number = "1",
                        title = "Text is scanned for URL patterns",
                        description = "When you open a monitored app, PhishGuard reads the visible text on your screen and looks for web addresses (URLs). Only text that matches a URL pattern is kept — everything else is immediately discarded."
                    )

                    Spacer(modifier = Modifier.height(8.dp))

                    PrivacyStep(
                        number = "2",
                        title = "URLs are checked locally",
                        description = "Extracted URLs are scanned using our on-device detection engine. No data is sent to any server — all scanning happens 100% locally on your device."
                    )

                    Spacer(modifier = Modifier.height(8.dp))

                    PrivacyStep(
                        number = "3",
                        title = "Non-URL text is discarded",
                        description = "Any text that is not a URL is immediately discarded from memory. PhishGuard never stores, logs, or transmits your messages, passwords, or personal information."
                    )

                    Spacer(modifier = Modifier.height(8.dp))

                    PrivacyStep(
                        number = "4",
                        title = "Only the risk decision is saved",
                        description = "If a URL is found to be unsafe, only the risk level and domain are saved to your local history — never the surrounding text or the full URL context."
                    )

                    Spacer(modifier = Modifier.height(12.dp))

                    Text(
                        text = "You are in full control. You can disable monitoring for any app at any time, and sensitive apps like banking and password managers are automatically excluded.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        fontWeight = FontWeight.Medium
                    )
                }
            }

            Spacer(modifier = Modifier.height(16.dp))

            // ── Service Uptime ─────────────────────────────────────────────────
            if (uiState.isServiceActive && uiState.serviceUptimeMs > 0L) {
                val uptimeMinutes = uiState.serviceUptimeMs / 60_000
                val uptimeHours = uptimeMinutes / 60
                val uptimeDisplay = if (uptimeHours > 0) {
                    "${uptimeHours}h ${uptimeMinutes % 60}m"
                } else {
                    "${uptimeMinutes}m"
                }

                Card(
                    modifier = Modifier.fillMaxWidth(),
                    colors = CardDefaults.cardColors(
                        containerColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.3f)
                    )
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(16.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(
                            Icons.Default.Info,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.size(20.dp)
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        Text(
                            text = "Service active for $uptimeDisplay",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }
            }

            Spacer(modifier = Modifier.height(24.dp))
        }
    }
}

/**
 * Status card showing whether a feature is active or inactive.
 */
@Composable
private fun PrivacyStatusCard(
    title: String,
    isActive: Boolean,
    activeText: String,
    inactiveText: String
) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(
            containerColor = if (isActive)
                MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.5f)
            else
                MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f)
        )
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Icon(
                imageVector = if (isActive) Icons.Default.Shield else Icons.Default.VisibilityOff,
                contentDescription = null,
                tint = if (isActive) MaterialTheme.colorScheme.primary
                else MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.size(32.dp)
            )
            Spacer(modifier = Modifier.width(12.dp))
            Column {
                Text(
                    text = title,
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.SemiBold
                )
                Text(
                    text = if (isActive) activeText else inactiveText,
                    style = MaterialTheme.typography.bodySmall,
                    color = if (isActive) MaterialTheme.colorScheme.primary
                    else MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        }
    }
}

/**
 * A row showing a statistic with icon, label, and value.
 */
@Composable
private fun StatRow(
    icon: ImageVector,
    label: String,
    value: String,
    color: Color
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = color,
            modifier = Modifier.size(20.dp)
        )
        Spacer(modifier = Modifier.width(8.dp))
        Text(
            text = label,
            style = MaterialTheme.typography.bodyMedium,
            modifier = Modifier.weight(1f)
        )
        Text(
            text = value,
            style = MaterialTheme.typography.bodyMedium,
            fontWeight = FontWeight.Bold,
            color = color
        )
    }
}

/**
 * A privacy guarantee item with verification status.
 */
@Composable
private fun PrivacyGuaranteeItem(
    icon: ImageVector,
    text: String,
    verified: Boolean
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.Top
    ) {
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = if (verified) MaterialTheme.colorScheme.primary
            else MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.size(20.dp)
        )
        Spacer(modifier = Modifier.width(8.dp))
        Text(
            text = text,
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.weight(1f)
        )
    }
}

/**
 * A step in the "What PhishGuard Sees" explanation.
 */
@Composable
private fun PrivacyStep(
    number: String,
    title: String,
    description: String
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.Top
    ) {
        Card(
            colors = CardDefaults.cardColors(
                containerColor = MaterialTheme.colorScheme.primaryContainer
            )
        ) {
            Text(
                text = number,
                style = MaterialTheme.typography.labelMedium,
                fontWeight = FontWeight.Bold,
                color = MaterialTheme.colorScheme.onPrimaryContainer,
                modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
            )
        }
        Spacer(modifier = Modifier.width(8.dp))
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = title,
                style = MaterialTheme.typography.bodyMedium,
                fontWeight = FontWeight.SemiBold
            )
            Text(
                text = description,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
    }
}
