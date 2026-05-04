/**
 * Share result bottom sheet composable for PhishGuard Android.
 *
 * AGENT_ANDROID — Sprint 13: Share result screen (S13-T3)
 *
 * Compact result bottom sheet shown after share-target scanning.
 * Displays risk level badge, domain, explanation summary, and action buttons.
 *
 * S13-T3 Subtasks:
 * - Risk result format same as scanner screen but compact
 * - Risk level badge (color-coded)
 * - Domain display (truncated)
 * - Explanation summary (1 line)
 * - Action buttons: View Details, Allow Domain, Block Domain
 * - Close button to dismiss
 * - Dismissable by swiping down
 * - Smooth slide-up animation on result arrival
 * - Handle edge case: user dismisses sheet before scan completes
 */
package com.phishguard.ui.share

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Block
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Dangerous
import androidx.compose.material.icons.filled.Shield
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.phishguard.scanner.ScannerService
import com.phishguard.ui.theme.RiskCritical
import com.phishguard.ui.theme.RiskHigh
import com.phishguard.ui.theme.RiskMedium
import com.phishguard.ui.theme.RiskSafe

/**
 * Share result bottom sheet composable.
 *
 * @param scanResult The scan result to display (null = loading state).
 * @param isLoading Whether the scan is still in progress.
 * @param onDismiss Callback when the sheet is dismissed.
 * @param onViewDetails Callback when user taps "View Details".
 * @param onAllowDomain Callback when user taps "Allow Domain".
 * @param onBlockDomain Callback when user taps "Block Domain".
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ShareResultSheet(
    scanResult: ScannerService.ScanResult?,
    isLoading: Boolean = false,
    onDismiss: () -> Unit = {},
    onViewDetails: () -> Unit = {},
    onAllowDomain: () -> Unit = {},
    onBlockDomain: () -> Unit = {}
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        shape = RoundedCornerShape(topStart = 16.dp, topEnd = 16.dp)
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(24.dp)
        ) {
            // ── Header ────────────────────────────────────────────────────────
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = "Scan Result",
                    style = MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.weight(1f)
                )
                IconButton(onClick = onDismiss) {
                    Icon(
                        Icons.Default.Close,
                        contentDescription = "Close"
                    )
                }
            }

            Spacer(modifier = Modifier.height(16.dp))

            // ── Loading State ─────────────────────────────────────────────────
            if (isLoading) {
                Column(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    CircularProgressIndicator(
                        modifier = Modifier.size(48.dp),
                        strokeWidth = 4.dp
                    )
                    Spacer(modifier = Modifier.height(12.dp))
                    Text(
                        text = "Scanning URL...",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }

            // ── Result Display ────────────────────────────────────────────────
            scanResult?.let { result ->
                val riskColor = when (result.riskLevel) {
                    "Safe", "Low", "Allowed" -> RiskSafe
                    "Medium" -> RiskMedium
                    "High" -> RiskHigh
                    "Critical", "Blocked" -> RiskCritical
                    else -> MaterialTheme.colorScheme.outline
                }

                val riskIcon = when (result.riskLevel) {
                    "Safe", "Low", "Allowed" -> Icons.Default.CheckCircle
                    "Medium" -> Icons.Default.Warning
                    "High", "Critical", "Blocked" -> Icons.Default.Dangerous
                    else -> Icons.Default.Shield
                }

                val riskLabel = when (result.riskLevel) {
                    "Safe", "Low", "Allowed" -> "SAFE"
                    "Medium" -> "WARNING"
                    "High", "Critical", "Blocked" -> "DANGEROUS"
                    else -> result.riskLevel.uppercase()
                }

                // ── Risk Level Badge ──────────────────────────────────────────
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    colors = CardDefaults.cardColors(
                        containerColor = riskColor.copy(alpha = 0.1f)
                    )
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(16.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(
                            riskIcon,
                            contentDescription = "Risk level: ${result.riskLevel}",
                            tint = riskColor,
                            modifier = Modifier.size(40.dp)
                        )

                        Spacer(modifier = Modifier.width(12.dp))

                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = riskLabel,
                                style = MaterialTheme.typography.titleMedium,
                                fontWeight = FontWeight.Bold,
                                color = riskColor
                            )

                            // Domain display (truncated)
                            val displayDomain = if (result.domain.length > 50) {
                                result.domain.take(47) + "..."
                            } else {
                                result.domain
                            }
                            Text(
                                text = displayDomain,
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                    }
                }

                Spacer(modifier = Modifier.height(12.dp))

                // ── Explanation Summary (1 line) ──────────────────────────────
                Text(
                    text = result.explanationSummary,
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurface,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis
                )

                Spacer(modifier = Modifier.height(16.dp))

                // ── Action Buttons ────────────────────────────────────────────
                Button(
                    onClick = onViewDetails,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("view_details_button")
                ) {
                    Text("View Details")
                }

                Spacer(modifier = Modifier.height(8.dp))

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    OutlinedButton(
                        onClick = onAllowDomain,
                        modifier = Modifier
                            .weight(1f)
                            .testTag("allow_domain_button"),
                        colors = ButtonDefaults.outlinedButtonColors(
                            contentColor = RiskSafe
                        )
                    ) {
                        Icon(
                            Icons.Default.CheckCircle,
                            contentDescription = null,
                            modifier = Modifier.size(16.dp)
                        )
                        Spacer(modifier = Modifier.width(4.dp))
                        Text("Allow Domain")
                    }

                    Spacer(modifier = Modifier.width(8.dp))

                    OutlinedButton(
                        onClick = onBlockDomain,
                        modifier = Modifier
                            .weight(1f)
                            .testTag("block_domain_button"),
                        colors = ButtonDefaults.outlinedButtonColors(
                            contentColor = RiskCritical
                        )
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
            }
        }
    }
}
