/**
 * Scanner screen composable for PhishGuard Android.
 *
 * AGENT_ANDROID — Sprint 11: ScannerService
 * AGENT_ANDROID — Sprint 13: Scanner screen (S13-T1)
 * UI Enhancement: Animated empty state, risk border accent, scan-duration pill,
 *                 animateItemPlacement on history, relative timestamps, brand TopAppBar.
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

import android.text.format.DateUtils
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.slideInVertically
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AccessTime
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
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.Color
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
    
    val currentLicenseInfo = com.phishguard.license.LocalLicenseGateInfo.current
    LaunchedEffect(currentLicenseInfo) {
        android.util.Log.d("PhishGuardBadge", "ScannerScreen licenseInfo state: ${currentLicenseInfo.state}, daysRemaining: ${currentLicenseInfo.daysRemaining}")
    }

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
            // UI Enhancement #9: Brand TopAppBar with shield icon + bold text
            TopAppBar(
                title = {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(
                            imageVector = Icons.Default.Shield,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.size(22.dp)
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        Text(
                            "PhishGuard",
                            fontWeight = FontWeight.ExtraBold,
                            color = MaterialTheme.colorScheme.primary
                        )
                    }
                },
                actions = {
                    // License badge from ScannerGate via CompositionLocal
                    val licenseInfo = com.phishguard.license.LocalLicenseGateInfo.current
                    if (licenseInfo.daysRemaining > 0 || licenseInfo.state == com.phishguard.license.LicenseState.Licensed) {
                        com.phishguard.license.LicenseBadge(
                            state = licenseInfo.state,
                            daysRemaining = licenseInfo.daysRemaining,
                            onClick = licenseInfo.onBadgeClick
                        )
                        Spacer(modifier = Modifier.width(4.dp))
                    }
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
                // UI Enhancement #6: animateItemPlacement for smooth insertions
                LazyColumn(
                    verticalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    items(uiState.recentHistory, key = { it.id }) { entry ->
                        HistoryItem(
                            entry = entry,
                            modifier = Modifier.animateItem(),
                            onClick = { onNavigateToResult(entry.id) }
                        )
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
 * UI Enhancement #3: Animated pulsing shield + gradient-tinted icon.
 */
@Composable
private fun EmptyScannerState() {
    // UI Enhancement #3: Pulsing scale animation on the shield icon
    val infiniteTransition = rememberInfiniteTransition(label = "shield_pulse")
    val scale by infiniteTransition.animateFloat(
        initialValue = 0.92f,
        targetValue = 1.08f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 1400, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Reverse
        ),
        label = "shield_scale"
    )
    val iconAlpha by infiniteTransition.animateFloat(
        initialValue = 0.30f,
        targetValue = 0.55f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 1400, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Reverse
        ),
        label = "shield_alpha"
    )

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
                modifier = Modifier
                    .size(80.dp)
                    .scale(scale),
                tint = MaterialTheme.colorScheme.primary.copy(alpha = iconAlpha)
            )
            Spacer(modifier = Modifier.height(20.dp))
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
 * UI Enhancement #4: left-side colored border accent.
 * UI Enhancement #5: scan duration pill badge.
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
        "Medium"                 -> RiskMedium
        "High"                   -> RiskHigh
        "Critical", "Blocked"    -> RiskCritical
        else                     -> MaterialTheme.colorScheme.outline
    }

    // UI Enhancement #4: prominent left-border accent for instant risk level recognition
    Card(
        modifier = Modifier
            .fillMaxWidth()
            .border(
                width = 4.dp,
                color = riskColor,
                shape = MaterialTheme.shapes.medium
            ),
        colors = CardDefaults.cardColors(
            containerColor = riskColor.copy(alpha = 0.08f)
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

            // UI Enhancement #5: scan duration pill badge
            Spacer(modifier = Modifier.height(8.dp))
            ScanDurationPill(durationMs = result.scanDurationMs)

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
                Button(
                    onClick = onBlockDomain,
                    modifier = Modifier.weight(1f),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = RiskCritical
                    )
                ) {
                    Text("Block", style = MaterialTheme.typography.labelMedium)
                }
            }
        }
    }
}

/**
 * UI Enhancement #5: pill-shaped scan duration badge with a clock icon.
 */
@Composable
private fun ScanDurationPill(durationMs: Long) {
    Surface(
        shape = RoundedCornerShape(50),
        color = MaterialTheme.colorScheme.surfaceVariant,
        contentColor = MaterialTheme.colorScheme.onSurfaceVariant
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(4.dp)
        ) {
            Icon(
                imageVector = Icons.Default.AccessTime,
                contentDescription = null,
                modifier = Modifier.size(12.dp)
            )
            Text(
                text = "${durationMs}ms",
                style = MaterialTheme.typography.labelSmall
            )
        }
    }
}

/**
 * A single history item in the recent scans list.
 * UI Enhancement #10: slightly tinted surfaceVariant background.
 * UI Enhancement #12: relative timestamp ("2 min ago").
 */
@Composable
private fun HistoryItem(
    entry: ScanHistoryEntity,
    modifier: Modifier = Modifier,
    onClick: () -> Unit
) {
    val riskColor = when (entry.riskLevel) {
        "Safe", "Low", "Allowed" -> RiskSafe
        "Medium"                 -> RiskMedium
        "High"                   -> RiskHigh
        "Critical", "Blocked"    -> RiskCritical
        else                     -> MaterialTheme.colorScheme.outline
    }

    // UI Enhancement #12: relative timestamp
    val relativeTime = DateUtils.getRelativeTimeSpanString(
        entry.scannedAt,
        System.currentTimeMillis(),
        DateUtils.MINUTE_IN_MILLIS,
        DateUtils.FORMAT_ABBREV_RELATIVE
    ).toString()

    Card(
        onClick = onClick,
        modifier = modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(
            // UI Enhancement #10: primary-tinted surface for depth hierarchy
            containerColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.6f)
        )
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(12.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            // Risk colour indicator bar on the left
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
                // UI Enhancement #12: show relative time instead of scan context label
                Text(
                    text = relativeTime,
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
