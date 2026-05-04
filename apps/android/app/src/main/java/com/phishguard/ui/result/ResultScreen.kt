/**
 * Result/warning screen composable for PhishGuard Android.
 *
 * AGENT_ANDROID — Sprint 13: Result/warning screen (S13-T2)
 *
 * Full-screen warning/result page for medium, high, and critical risk levels
 * with override mechanics. Displays animated shield icon, risk level text,
 * domain display, explanation list, matched signals breakdown, and action
 * buttons with appropriate override flows.
 *
 * S13-T2 Subtasks:
 * - Animated shield icon (green for safe, yellow for warning, red for dangerous)
 * - Risk level text: SAFE / WARNING / DANGEROUS
 * - Domain display (redacted/truncated for privacy, max 120 chars)
 * - Explanation list with bullet points
 * - Matched signals breakdown
 * - Medium-risk flow: warning with "Continue Anyway" button (single-step)
 * - High/critical flow: checkbox + 5-second cooldown before override available
 * - "Continue Anyway" button (enabled only after checkbox + cooldown)
 * - Action buttons: Go Back, Allow Domain, Block Domain
 * - Override token with 30-second expiry
 * - Countdown timer display during cooldown
 * - Keyboard navigation: ESC to go back, Tab to cycle buttons
 */
package com.phishguard.ui.result

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.Block
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Dangerous
import androidx.compose.material.icons.filled.Shield
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.scale
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.phishguard.scanner.ScannerService
import com.phishguard.ui.theme.RiskCritical
import com.phishguard.ui.theme.RiskHigh
import com.phishguard.ui.theme.RiskMedium
import com.phishguard.ui.theme.RiskSafe

/**
 * Result/warning screen composable.
 *
 * Displays the full scan result with risk-level-appropriate UI and override flow.
 *
 * @param scanId The scan history ID to display.
 * @param onNavigateBack Callback to navigate back.
 * @param viewModel The ResultViewModel instance.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ResultScreen(
    scanId: Long,
    onNavigateBack: () -> Unit = {},
    viewModel: ResultViewModel = viewModel(
        key = "result_$scanId",
        factory = ResultViewModel.Factory(scanId)
    )
) {
    val uiState by viewModel.uiState.collectAsState()

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Scan Result") },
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
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(paddingValues)
                .onKeyEvent { event ->
                    if (event.key == Key.Escape) {
                        onNavigateBack()
                        true
                    } else {
                        false
                    }
                }
        ) {
            when {
                // ── Loading State ─────────────────────────────────────────────
                uiState.isLoading -> {
                    Box(
                        modifier = Modifier.fillMaxSize(),
                        contentAlignment = Alignment.Center
                    ) {
                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(48.dp),
                                strokeWidth = 4.dp
                            )
                            Spacer(modifier = Modifier.height(16.dp))
                            Text(
                                text = "Loading scan result...",
                                style = MaterialTheme.typography.bodyLarge,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    }
                }

                // ── Error State ───────────────────────────────────────────────
                uiState.errorMessage != null -> {
                    Box(
                        modifier = Modifier.fillMaxSize(),
                        contentAlignment = Alignment.Center
                    ) {
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            modifier = Modifier.padding(32.dp)
                        ) {
                            Icon(
                                Icons.Default.Dangerous,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.error,
                                modifier = Modifier.size(64.dp)
                            )
                            Spacer(modifier = Modifier.height(16.dp))
                            Text(
                                text = uiState.errorMessage ?: "Unknown error",
                                style = MaterialTheme.typography.bodyLarge,
                                color = MaterialTheme.colorScheme.error,
                                textAlign = TextAlign.Center
                            )
                            Spacer(modifier = Modifier.height(24.dp))
                            Button(onClick = onNavigateBack) {
                                Text("Go Back")
                            }
                        }
                    }
                }

                // ── Result Display ────────────────────────────────────────────
                uiState.scanResult != null -> {
                    ResultContent(
                        result = uiState.scanResult!!,
                        riskAcknowledged = uiState.riskAcknowledged,
                        cooldownRemaining = uiState.cooldownRemaining,
                        overrideAvailable = uiState.overrideAvailable,
                        tokenExpired = uiState.tokenExpired,
                        hasContinued = uiState.hasContinued,
                        allowActionDone = uiState.allowActionDone,
                        blockActionDone = uiState.blockActionDone,
                        actionError = uiState.actionError,
                        onRiskAcknowledgedChanged = { viewModel.onRiskAcknowledgedChanged(it) },
                        onContinueAnyway = { viewModel.onContinueAnyway() },
                        onGoBack = onNavigateBack,
                        onAllowDomain = { viewModel.onAllowDomain() },
                        onBlockDomain = { viewModel.onBlockDomain() },
                        onDismissActionError = { viewModel.onDismissActionError() }
                    )
                }
            }
        }
    }
}

/**
 * Main content of the result screen showing the scan result and override flow.
 */
@Composable
private fun ResultContent(
    result: ScannerService.ScanResult,
    riskAcknowledged: Boolean,
    cooldownRemaining: Int,
    overrideAvailable: Boolean,
    tokenExpired: Boolean,
    hasContinued: Boolean,
    allowActionDone: Boolean,
    blockActionDone: Boolean,
    actionError: String?,
    onRiskAcknowledgedChanged: (Boolean) -> Unit,
    onContinueAnyway: () -> Unit,
    onGoBack: () -> Unit,
    onAllowDomain: () -> Unit,
    onBlockDomain: () -> Unit,
    onDismissActionError: () -> Unit
) {
    val riskColor = when (result.riskLevel) {
        "Safe", "Low", "Allowed" -> RiskSafe
        "Medium" -> RiskMedium
        "High" -> RiskHigh
        "Critical", "Blocked" -> RiskCritical
        else -> MaterialTheme.colorScheme.outline
    }

    val riskLabel = when (result.riskLevel) {
        "Safe", "Low", "Allowed" -> "SAFE"
        "Medium" -> "WARNING"
        "High", "Critical", "Blocked" -> "DANGEROUS"
        else -> result.riskLevel.uppercase()
    }

    val isDangerous = result.riskLevel in listOf("High", "Critical", "Blocked")
    val isMedium = result.riskLevel == "Medium"

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        // ── Animated Shield Icon ──────────────────────────────────────────────
        val animatedScale by animateFloatAsState(
            targetValue = 1f,
            animationSpec = tween(durationMillis = 500),
            label = "shieldScale"
        )

        val animatedColor by animateColorAsState(
            targetValue = riskColor,
            animationSpec = tween(durationMillis = 500),
            label = "shieldColor"
        )

        val shieldIcon = when {
            isDangerous -> Icons.Default.Dangerous
            isMedium -> Icons.Default.Warning
            else -> Icons.Default.CheckCircle
        }

        Spacer(modifier = Modifier.height(16.dp))

        Icon(
            imageVector = shieldIcon,
            contentDescription = "Risk level: ${result.riskLevel}",
            tint = animatedColor,
            modifier = Modifier
                .size(80.dp)
                .scale(animatedScale)
        )

        Spacer(modifier = Modifier.height(12.dp))

        // ── Risk Level Text ───────────────────────────────────────────────────
        Text(
            text = riskLabel,
            style = MaterialTheme.typography.headlineMedium,
            fontWeight = FontWeight.Bold,
            color = animatedColor,
            textAlign = TextAlign.Center
        )

        Spacer(modifier = Modifier.height(4.dp))

        // ── Domain Display (redacted/truncated for privacy, max 120 chars) ────
        val displayDomain = if (result.domain.length > 120) {
            result.domain.take(117) + "..."
        } else {
            result.domain
        }

        Text(
            text = displayDomain,
            style = MaterialTheme.typography.titleMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
            textAlign = TextAlign.Center,
            modifier = Modifier.fillMaxWidth()
        )

        Spacer(modifier = Modifier.height(24.dp))

        // ── Explanation List with Bullet Points ───────────────────────────────
        Card(
            modifier = Modifier.fillMaxWidth(),
            colors = CardDefaults.cardColors(
                containerColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f)
            )
        ) {
            Column(modifier = Modifier.padding(16.dp)) {
                Text(
                    text = "Explanation",
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.SemiBold
                )
                Spacer(modifier = Modifier.height(8.dp))

                // Split explanation by semicolons for bullet points
                val bulletPoints = result.explanationSummary.split(";")
                    .map { it.trim() }
                    .filter { it.isNotBlank() }

                bulletPoints.forEach { point ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(vertical = 2.dp),
                        verticalAlignment = Alignment.Top
                    ) {
                        Text(
                            text = "\u2022  ",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurface
                        )
                        Text(
                            text = point,
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurface
                        )
                    }
                }

                if (bulletPoints.isEmpty()) {
                    Text(
                        text = result.explanationSummary,
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurface
                    )
                }
            }
        }

        Spacer(modifier = Modifier.height(12.dp))

        // ── Matched Signals Breakdown ─────────────────────────────────────────
        if (result.matchedSignals.isNotEmpty()) {
            Card(
                modifier = Modifier.fillMaxWidth(),
                colors = CardDefaults.cardColors(
                    containerColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.3f)
                )
            ) {
                Column(modifier = Modifier.padding(16.dp)) {
                    Text(
                        text = "Matched Signals (${result.ruleMatchCount})",
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.SemiBold
                    )
                    Spacer(modifier = Modifier.height(8.dp))

                    result.matchedSignals.forEach { signal ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(vertical = 2.dp),
                            verticalAlignment = Alignment.Top
                        ) {
                            Text(
                                text = "\u2022  ",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                            Text(
                                text = signal,
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    }
                }
            }

            Spacer(modifier = Modifier.height(12.dp))
        }

        // ── Scan Duration ─────────────────────────────────────────────────────
        Text(
            text = "Scan completed in ${result.scanDurationMs}ms",
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )

        Spacer(modifier = Modifier.height(24.dp))

        // ── Override Flow ─────────────────────────────────────────────────────
        if (isDangerous && !hasContinued) {
            DangerousOverrideFlow(
                riskAcknowledged = riskAcknowledged,
                cooldownRemaining = cooldownRemaining,
                overrideAvailable = overrideAvailable,
                tokenExpired = tokenExpired,
                onRiskAcknowledgedChanged = onRiskAcknowledgedChanged,
                onContinueAnyway = onContinueAnyway
            )
        } else if (isMedium && !hasContinued) {
            MediumOverrideFlow(
                onContinueAnyway = onContinueAnyway
            )
        }

        // ── Action Feedback ───────────────────────────────────────────────────
        if (allowActionDone) {
            Card(
                modifier = Modifier.fillMaxWidth(),
                colors = CardDefaults.cardColors(
                    containerColor = RiskSafe.copy(alpha = 0.1f)
                )
            ) {
                Row(
                    modifier = Modifier.padding(16.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(
                        Icons.Default.CheckCircle,
                        contentDescription = null,
                        tint = RiskSafe,
                        modifier = Modifier.size(24.dp)
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Text(
                        text = "Domain added to allowlist",
                        style = MaterialTheme.typography.bodyMedium,
                        color = RiskSafe
                    )
                }
            }
            Spacer(modifier = Modifier.height(12.dp))
        }

        if (blockActionDone) {
            Card(
                modifier = Modifier.fillMaxWidth(),
                colors = CardDefaults.cardColors(
                    containerColor = RiskCritical.copy(alpha = 0.1f)
                )
            ) {
                Row(
                    modifier = Modifier.padding(16.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(
                        Icons.Default.Block,
                        contentDescription = null,
                        tint = RiskCritical,
                        modifier = Modifier.size(24.dp)
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Text(
                        text = "Domain added to blocklist",
                        style = MaterialTheme.typography.bodyMedium,
                        color = RiskCritical
                    )
                }
            }
            Spacer(modifier = Modifier.height(12.dp))
        }

        // ── Action Error ──────────────────────────────────────────────────────
        if (actionError != null) {
            Card(
                modifier = Modifier.fillMaxWidth(),
                colors = CardDefaults.cardColors(
                    containerColor = MaterialTheme.colorScheme.errorContainer
                )
            ) {
                Row(
                    modifier = Modifier.padding(16.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(
                        Icons.Default.Warning,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.onErrorContainer,
                        modifier = Modifier.size(24.dp)
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Text(
                        text = actionError,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onErrorContainer
                    )
                }
            }
            Spacer(modifier = Modifier.height(12.dp))
        }

        // ── Action Buttons ────────────────────────────────────────────────────
        if (!hasContinued) {
            // Allow and Block buttons
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                OutlinedButton(
                    onClick = onAllowDomain,
                    modifier = Modifier.weight(1f),
                    colors = ButtonDefaults.outlinedButtonColors(
                        contentColor = RiskSafe
                    ),
                    enabled = !allowActionDone
                ) {
                    Icon(
                        Icons.Default.CheckCircle,
                        contentDescription = null,
                        modifier = Modifier.size(16.dp)
                    )
                    Spacer(modifier = Modifier.width(4.dp))
                    Text("Allow Domain")
                }

                OutlinedButton(
                    onClick = onBlockDomain,
                    modifier = Modifier.weight(1f),
                    colors = ButtonDefaults.outlinedButtonColors(
                        contentColor = RiskCritical
                    ),
                    enabled = !blockActionDone
                ) {
                    Icon(
                        Icons.Default.Block,
                        contentDescription = null,
                        modifier = Modifier.size(16.dp)
                    )
                    Spacer(modifier = Modifier.width(4.dp))
                    Text("Block Domain")
                }
            }

            Spacer(modifier = Modifier.height(8.dp))
        }

        // Go Back button
        Button(
            onClick = onGoBack,
            modifier = Modifier.fillMaxWidth()
        ) {
            Icon(
                Icons.Default.ArrowBack,
                contentDescription = null,
                modifier = Modifier.size(16.dp)
            )
            Spacer(modifier = Modifier.width(4.dp))
            Text("Go Back")
        }

        Spacer(modifier = Modifier.height(16.dp))
    }
}

/**
 * Override flow for medium risk — single click to continue.
 */
@Composable
private fun MediumOverrideFlow(
    onContinueAnyway: () -> Unit
) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(
            containerColor = RiskMedium.copy(alpha = 0.1f)
        )
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Icon(
                Icons.Default.Warning,
                contentDescription = null,
                tint = RiskMedium,
                modifier = Modifier.size(32.dp)
            )
            Spacer(modifier = Modifier.height(8.dp))
            Text(
                text = "This URL shows some suspicious signals. " +
                        "Proceed with caution.",
                style = MaterialTheme.typography.bodyMedium,
                textAlign = TextAlign.Center
            )
            Spacer(modifier = Modifier.height(12.dp))
            Button(
                onClick = onContinueAnyway,
                modifier = Modifier.fillMaxWidth(),
                colors = ButtonDefaults.buttonColors(
                    containerColor = RiskMedium
                )
            ) {
                Text("Continue Anyway")
            }
        }
    }

    Spacer(modifier = Modifier.height(12.dp))
}

/**
 * Override flow for high/critical risk — requires checkbox + cooldown.
 */
@Composable
private fun DangerousOverrideFlow(
    riskAcknowledged: Boolean,
    cooldownRemaining: Int,
    overrideAvailable: Boolean,
    tokenExpired: Boolean,
    onRiskAcknowledgedChanged: (Boolean) -> Unit,
    onContinueAnyway: () -> Unit
) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(
            containerColor = RiskCritical.copy(alpha = 0.1f)
        )
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Icon(
                Icons.Default.Dangerous,
                contentDescription = null,
                tint = RiskCritical,
                modifier = Modifier.size(32.dp)
            )
            Spacer(modifier = Modifier.height(8.dp))

            Text(
                text = "Dangerous URL Blocked",
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold,
                color = RiskCritical,
                textAlign = TextAlign.Center
            )

            Spacer(modifier = Modifier.height(8.dp))

            Text(
                text = "This URL has been identified as a phishing threat. " +
                        "Proceeding may compromise your security.",
                style = MaterialTheme.typography.bodyMedium,
                textAlign = TextAlign.Center
            )

            Spacer(modifier = Modifier.height(16.dp))

            // ── "I understand the risks" checkbox ────────────────────────────
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.fillMaxWidth()
            ) {
                Checkbox(
                    checked = riskAcknowledged,
                    onCheckedChange = onRiskAcknowledgedChanged,
                    modifier = Modifier.testTag("risk_acknowledge_checkbox")
                )
                Spacer(modifier = Modifier.width(8.dp))
                Text(
                    text = "I understand the risks",
                    style = MaterialTheme.typography.bodyMedium,
                    modifier = Modifier.weight(1f)
                )
            }

            Spacer(modifier = Modifier.height(12.dp))

            // ── Cooldown Countdown ────────────────────────────────────────────
            if (cooldownRemaining > 0) {
                Text(
                    text = "Please wait ${cooldownRemaining}s before proceeding",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    textAlign = TextAlign.Center
                )

                Spacer(modifier = Modifier.height(8.dp))

                // Visual countdown indicator
                CircularProgressIndicator(
                    progress = { 1f - (cooldownRemaining / 5f) },
                    modifier = Modifier
                        .size(48.dp)
                        .testTag("cooldown_indicator"),
                    strokeWidth = 4.dp,
                    color = RiskCritical,
                    trackColor = RiskCritical.copy(alpha = 0.2f)
                )

                Spacer(modifier = Modifier.height(8.dp))
            }

            // ── Token Expired Warning ─────────────────────────────────────────
            if (tokenExpired) {
                Text(
                    text = "Override session expired. Please go back and try again.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.error,
                    textAlign = TextAlign.Center
                )

                Spacer(modifier = Modifier.height(8.dp))
            }

            // ── Continue Anyway Button ────────────────────────────────────────
            Button(
                onClick = onContinueAnyway,
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("continue_anyway_button"),
                enabled = overrideAvailable && !tokenExpired,
                colors = ButtonDefaults.buttonColors(
                    containerColor = RiskCritical,
                    disabledContainerColor = RiskCritical.copy(alpha = 0.3f)
                )
            ) {
                Text(
                    "Continue Anyway",
                    fontWeight = FontWeight.Bold
                )
            }
        }
    }

    Spacer(modifier = Modifier.height(12.dp))
}
