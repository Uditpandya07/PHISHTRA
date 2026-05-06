/**
 * Scanner screen composable for PhishGuard Android.
 *
 * AGENT_ANDROID — Sprint 11: ScannerService
 * AGENT_ANDROID — Sprint 13: Scanner screen (S13-T1)
 *
 * Main screen where users can type or paste a URL for manual scanning.
 * Displays scan results with risk level badges and action buttons.
 *
 * S13-T1 Subtasks:
 * - Text input field for URL with paste detection
 * - Scan FAB button (disabled when input is empty/invalid)
 * - Scan history list below input (most recent scans)
 * - URL validation: reject non-http/https schemes, check URL length < 2048 chars
 * - Loading state with circular progress indicator during scan
 * - Result card that slides in from bottom showing:
 *   - Risk level (color-coded badge: green/yellow/red)
 *   - Matched signals count
 *   - Explanation summary (1-2 lines)
 *   - Action buttons: View Details, Allow Domain, Block Domain
 * - Keyboard actions: Enter to submit, Escape to clear
 * - Empty state: illustration and message when no scans performed yet
 * - Error state: scan failure message with retry option
 * - Copy explaining local-only scanning in the UI
 */
package com.phishguard.ui.scanner

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.slideInVertically
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Clear
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.QrCodeScanner
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Shield
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.phishguard.data.entity.ScanHistoryEntity
import com.phishguard.scanner.ScannerService
import com.phishguard.ui.theme.RiskCritical
import com.phishguard.ui.theme.RiskHigh
import com.phishguard.ui.theme.RiskMedium
import com.phishguard.ui.theme.RiskSafe

/**
 * Main scanner screen composable.
 *
 * S13-T1: Scanner screen with URL input, scan trigger, result display,
 * history list, empty state, error state, and local-only privacy copy.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ScannerScreen(
    onNavigateToResult: (Long) -> Unit = {},
    onNavigateToSettings: () -> Unit = {},
    onNavigateToHistory: () -> Unit = {},
    onNavigateToAllowBlockList: () -> Unit = {},
    viewModel: ScannerViewModel = viewModel(factory = ScannerViewModel.Factory())
) {
    val uiState by viewModel.uiState.collectAsState()

    // Navigate to result screen when View Details is clicked
    // Consume the navigation ID after triggering to prevent re-navigation
    // when the user returns from the result screen (back button loop fix)
    LaunchedEffect(uiState.lastScanHistoryId) {
        uiState.lastScanHistoryId?.let { scanId ->
            viewModel.onNavigatedToResult()
            onNavigateToResult(scanId)
        }
    }


    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("PhishGuard") },
                actions = {
                    IconButton(onClick = onNavigateToHistory) {
                        Icon(Icons.Default.History, contentDescription = "Scan History")
                    }
                    IconButton(onClick = onNavigateToSettings) {
                        Icon(Icons.Default.Settings, contentDescription = "Settings")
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
                .padding(16.dp)
        ) {
            // ── URL Input ───────────────────────────────────────────────────
            OutlinedTextField(
                value = uiState.urlInput,
                onValueChange = { viewModel.onUrlInputChanged(it) },
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("url_input_field")
                    .onKeyEvent { event ->
                        if (event.key == Key.Escape) {
                            viewModel.onClearClicked()
                            true
                        } else {
                            false
                        }
                    },
                label = { Text("Paste or type a URL") },
                placeholder = { Text("https://example.com") },
                singleLine = true,
                isError = uiState.validationError != null,
                supportingText = uiState.validationError?.let { error ->
                    { Text(error, color = MaterialTheme.colorScheme.error) }
                },
                keyboardOptions = KeyboardOptions(
                    keyboardType = KeyboardType.Uri,
                    imeAction = ImeAction.Go
                ),
                keyboardActions = KeyboardActions(
                    onGo = { viewModel.onScanClicked() }
                ),
                trailingIcon = {
                    if (uiState.urlInput.isNotEmpty()) {
                        IconButton(onClick = { viewModel.onClearClicked() }) {
                            Icon(Icons.Default.Clear, contentDescription = "Clear input")
                        }
                    }
                }
            )

            Spacer(modifier = Modifier.height(12.dp))

            // ── Scan Button ─────────────────────────────────────────────────
            Button(
                onClick = { viewModel.onScanClicked() },
                modifier = Modifier.fillMaxWidth(),
                enabled = uiState.urlInput.isNotBlank()
                        && uiState.validationError == null
                        && !uiState.isScanning
            ) {
                if (uiState.isScanning) {
                    CircularProgressIndicator(
                        modifier = Modifier.size(20.dp),
                        strokeWidth = 2.dp,
                        color = MaterialTheme.colorScheme.onPrimary
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Text("Scanning...")
                } else {
                    Icon(Icons.Default.QrCodeScanner, contentDescription = null)
                    Spacer(modifier = Modifier.width(8.dp))
                    Text("Scan URL")
                }
            }

            Spacer(modifier = Modifier.height(8.dp))

            // ── Local-only privacy copy ─────────────────────────────────────
            Text(
                text = "Scanning is 100% offline — your URL never leaves this device.",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center,
                modifier = Modifier.fillMaxWidth()
            )

            Spacer(modifier = Modifier.height(16.dp))

            // ── Scan Result ─────────────────────────────────────────────────
            AnimatedVisibility(
                visible = uiState.scanResult != null || uiState.scanError != null,
                enter = fadeIn() + slideInVertically()
            ) {
                Column {
                    uiState.scanResult?.let { result ->
                        ScanResultCard(
                            result = result,
                            onViewDetails = { viewModel.onViewDetailsClicked() },
                            onAllowDomain = { viewModel.onAllowDomainClicked() },
                            onBlockDomain = { viewModel.onBlockDomainClicked() }
                        )
                    } ?: uiState.scanError?.let { error ->
                        ErrorCard(
                            error = error,
                            onRetry = { viewModel.onScanClicked() }
                        )
                    }
                }
            }

            Spacer(modifier = Modifier.height(16.dp))

            // ── Recent History or Empty State ───────────────────────────────
            if (uiState.recentHistory.isNotEmpty()) {
                Text(
                    text = "Recent Scans",
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.SemiBold
                )
                Spacer(modifier = Modifier.height(8.dp))
                LazyColumn(
                    verticalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    items(uiState.recentHistory) { entry ->
                        HistoryItem(entry = entry, onClick = {
                            onNavigateToResult(entry.id)
                        })
                    }
                }
            } else if (uiState.scanResult == null && uiState.scanError == null) {
                // ── Empty State ─────────────────────────────────────────────
                EmptyScannerState()
            }
        }
    }
}

/**
 * Empty state shown when no scans have been performed yet.
 *
 * S13-T1: Empty state with illustration and message.
 */
@Composable
private fun EmptyScannerState() {
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .fillMaxSize(),
        contentAlignment = Alignment.Center
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            modifier = Modifier.padding(32.dp)
        ) {
            Icon(
                imageVector = Icons.Default.Shield,
                contentDescription = null,
                modifier = Modifier.size(72.dp),
                tint = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.4f)
            )
            Spacer(modifier = Modifier.height(16.dp))
            Text(
                text = "No scans yet",
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.SemiBold,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            Spacer(modifier = Modifier.height(8.dp))
            Text(
                text = "Paste or type a URL above to check if it's safe.\n" +
                        "You can also share URLs from other apps directly to PhishGuard.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.7f),
                textAlign = TextAlign.Center
            )
        }
    }
}

/**
 * Error card displayed when a scan fails.
 *
 * S13-T1: Error state with retry option.
 */
@Composable
private fun ErrorCard(
    error: String,
    onRetry: () -> Unit
) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.errorContainer
        )
    ) {
        Column(modifier = Modifier.padding(16.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(
                    imageVector = Icons.Default.Info,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.onErrorContainer,
                    modifier = Modifier.size(24.dp)
                )
                Spacer(modifier = Modifier.width(8.dp))
                Text(
                    text = "Scan Failed",
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold,
                    color = MaterialTheme.colorScheme.onErrorContainer
                )
            }
            Spacer(modifier = Modifier.height(8.dp))
            Text(
                text = error,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onErrorContainer.copy(alpha = 0.8f)
            )
            Spacer(modifier = Modifier.height(12.dp))
            OutlinedButton(
                onClick = onRetry,
                modifier = Modifier.fillMaxWidth()
            ) {
                Icon(
                    imageVector = Icons.Default.Refresh,
                    contentDescription = null,
                    modifier = Modifier.size(18.dp)
                )
                Spacer(modifier = Modifier.width(8.dp))
                Text("Retry Scan")
            }
        }
    }
}

/**
 * Card displaying a scan result with risk level badge and action buttons.
 *
 * S13-T1: Result card with risk level, matched signals count, explanation
 * summary, and action buttons (View Details, Allow Domain, Block Domain).
 */
@Composable
private fun ScanResultCard(
    result: ScannerService.ScanResult,
    onViewDetails: () -> Unit = {},
    onAllowDomain: () -> Unit = {},
    onBlockDomain: () -> Unit = {}
) {
    val riskColor = when (result.riskLevel) {
        "Safe", "Low", "Allowed" -> RiskSafe
        "Medium" -> RiskMedium
        "High" -> RiskHigh
        "Critical", "Blocked" -> RiskCritical
        else -> MaterialTheme.colorScheme.outline
    }

    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(
            containerColor = riskColor.copy(alpha = 0.1f)
        )
    ) {
        Column(modifier = Modifier.padding(16.dp)) {
            // ── Risk level header ───────────────────────────────────────────
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(
                    Icons.Default.Shield,
                    contentDescription = null,
                    tint = riskColor,
                    modifier = Modifier.size(32.dp)
                )
                Spacer(modifier = Modifier.width(12.dp))
                Column {
                    Text(
                        text = result.riskLevel,
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold,
                        color = riskColor
                    )
                    Text(
                        text = result.domain,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
            }

            Spacer(modifier = Modifier.height(8.dp))

            // ── Explanation summary ─────────────────────────────────────────
            Text(
                text = result.explanationSummary,
                style = MaterialTheme.typography.bodyMedium,
                maxLines = 3,
                overflow = TextOverflow.Ellipsis
            )

            // ── Matched signals count ───────────────────────────────────────
            if (result.ruleMatchCount > 0) {
                Spacer(modifier = Modifier.height(4.dp))
                Text(
                    text = "${result.ruleMatchCount} signal(s) matched",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }

            // ── Scan duration ───────────────────────────────────────────────
            Spacer(modifier = Modifier.height(4.dp))
            Text(
                text = "${result.scanDurationMs}ms",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )

            // ── Action buttons ──────────────────────────────────────────────
            Spacer(modifier = Modifier.height(12.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                // View Details button
                OutlinedButton(
                    onClick = onViewDetails,
                    modifier = Modifier.weight(1f)
                ) {
                    Icon(
                        imageVector = Icons.Default.Visibility,
                        contentDescription = null,
                        modifier = Modifier.size(16.dp)
                    )
                    Spacer(modifier = Modifier.width(4.dp))
                    Text("Details", style = MaterialTheme.typography.labelMedium)
                }

                // Allow Domain button
                OutlinedButton(
                    onClick = onAllowDomain,
                    modifier = Modifier.weight(1f),
                    colors = ButtonDefaults.outlinedButtonColors(
                        contentColor = RiskSafe
                    )
                ) {
                    Text("Allow", style = MaterialTheme.typography.labelMedium)
                }

                // Block Domain button
                OutlinedButton(
                    onClick = onBlockDomain,
                    modifier = Modifier.weight(1f),
                    colors = ButtonDefaults.outlinedButtonColors(
                        contentColor = RiskCritical
                    )
                ) {
                    Text("Block", style = MaterialTheme.typography.labelMedium)
                }
            }
        }
    }
}

/**
 * A single history item in the recent scans list.
 */
@Composable
private fun HistoryItem(entry: ScanHistoryEntity, onClick: () -> Unit) {
    val riskColor = when (entry.riskLevel) {
        "Safe", "Low", "Allowed" -> RiskSafe
        "Medium" -> RiskMedium
        "High" -> RiskHigh
        "Critical", "Blocked" -> RiskCritical
        else -> MaterialTheme.colorScheme.outline
    }

    Card(
        onClick = onClick,
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f)
        )
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(12.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Icon(
                Icons.Default.Shield,
                contentDescription = null,
                tint = riskColor,
                modifier = Modifier.size(20.dp)
            )
            Spacer(modifier = Modifier.width(8.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = entry.domain,
                    style = MaterialTheme.typography.bodyMedium,
                    fontWeight = FontWeight.Medium,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                Text(
                    text = entry.scanContextLabel,
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
            Text(
                text = entry.riskLevel,
                style = MaterialTheme.typography.labelMedium,
                color = riskColor,
                fontWeight = FontWeight.SemiBold
            )
        }
    }
}
