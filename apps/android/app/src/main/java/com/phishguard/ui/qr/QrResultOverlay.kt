/**
 * QR scan result overlay composable for PhishGuard Android.
 *
 * AGENT_ANDROID — Sprint 13: QR scan result flow (S13-T4)
 *
 * Result overlay on camera preview showing scan result with color-coded
 * border, domain display, explanation summary, and action buttons.
 *
 * S13-T4 Subtasks:
 * - Green border + safe icon for safe/low risk
 * - Red border + warning icon for medium/high/critical risk
 * - Domain display (truncated)
 * - Explanation summary
 * - Tap-on-result to open full ResultScreen
 * - "Scan Another" button to continue scanning
 * - Haptic feedback on successful QR decode
 * - Handle edge case: QR code contains non-URL content
 */
package com.phishguard.ui.qr

import androidx.compose.foundation.BorderStroke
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Block
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Dangerous
import androidx.compose.material.icons.filled.QrCodeScanner
import androidx.compose.material.icons.filled.Shield
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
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
 * QR scan result overlay composable.
 *
 * Displayed on top of the camera preview after a QR code is scanned.
 *
 * @param scanResult The scan result (null if QR contained non-URL content).
 * @param qrContent The raw content of the QR code.
 * @param isNonUrlContent Whether the QR code contained non-URL content.
 * @param onTapDetails Callback when user taps to view full details.
 * @param onScanAnother Callback when user wants to scan another QR code.
 */
@Composable
fun QrResultOverlay(
    scanResult: ScannerService.ScanResult?,
    qrContent: String,
    isNonUrlContent: Boolean = false,
    onTapDetails: () -> Unit = {},
    onScanAnother: () -> Unit = {}
) {
    if (isNonUrlContent) {
        // ── Non-URL Content ───────────────────────────────────────────────────
        NonUrlContentOverlay(
            qrContent = qrContent,
            onScanAnother = onScanAnother
        )
        return
    }

    scanResult?.let { result ->
        val isDangerous = result.riskLevel in listOf("High", "Critical", "Blocked")
        val isMedium = result.riskLevel == "Medium"
        val isSafe = result.riskLevel in listOf("Safe", "Low", "Allowed")

        val borderColor = when {
            isSafe -> RiskSafe
            isMedium -> RiskMedium
            isDangerous -> RiskCritical
            else -> MaterialTheme.colorScheme.outline
        }

        val icon = when {
            isSafe -> Icons.Default.CheckCircle
            isMedium -> Icons.Default.Warning
            isDangerous -> Icons.Default.Dangerous
            else -> Icons.Default.Shield
        }

        val riskLabel = when {
            isSafe -> "SAFE"
            isMedium -> "WARNING"
            isDangerous -> "DANGEROUS"
            else -> result.riskLevel.uppercase()
        }

        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(16.dp),
            contentAlignment = Alignment.BottomCenter
        ) {
            Card(
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("qr_result_overlay"),
                shape = RoundedCornerShape(16.dp),
                border = BorderStroke(3.dp, borderColor),
                colors = CardDefaults.cardColors(
                    containerColor = MaterialTheme.colorScheme.surface.copy(alpha = 0.95f)
                )
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(20.dp),
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    // ── Icon ──────────────────────────────────────────────────
                    Icon(
                        icon,
                        contentDescription = "Risk level: ${result.riskLevel}",
                        tint = borderColor,
                        modifier = Modifier.size(48.dp)
                    )

                    Spacer(modifier = Modifier.height(8.dp))

                    // ── Risk Level ────────────────────────────────────────────
                    Text(
                        text = riskLabel,
                        style = MaterialTheme.typography.titleLarge,
                        fontWeight = FontWeight.Bold,
                        color = borderColor
                    )

                    Spacer(modifier = Modifier.height(4.dp))

                    // ── Domain Display (truncated) ────────────────────────────
                    val displayDomain = if (result.domain.length > 50) {
                        result.domain.take(47) + "..."
                    } else {
                        result.domain
                    }
                    Text(
                        text = displayDomain,
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )

                    Spacer(modifier = Modifier.height(8.dp))

                    // ── Explanation Summary ────────────────────────────────────
                    Text(
                        text = result.explanationSummary,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurface,
                        textAlign = TextAlign.Center,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis
                    )

                    Spacer(modifier = Modifier.height(16.dp))

                    // ── Action Buttons ────────────────────────────────────────
                    Button(
                        onClick = onTapDetails,
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("qr_view_details_button")
                    ) {
                        Text("View Details")
                    }

                    Spacer(modifier = Modifier.height(8.dp))

                    OutlinedButton(
                        onClick = onScanAnother,
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("qr_scan_another_button")
                    ) {
                        Icon(
                            Icons.Default.QrCodeScanner,
                            contentDescription = null,
                            modifier = Modifier.size(16.dp)
                        )
                        Spacer(modifier = Modifier.width(4.dp))
                        Text("Scan Another")
                    }
                }
            }
        }
    }
}

/**
 * Overlay displayed when the QR code contains non-URL content.
 */
@Composable
private fun NonUrlContentOverlay(
    qrContent: String,
    onScanAnother: () -> Unit
) {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp),
        contentAlignment = Alignment.BottomCenter
    ) {
        Card(
            modifier = Modifier
                .fillMaxWidth()
                .testTag("qr_non_url_overlay"),
            shape = RoundedCornerShape(16.dp),
            border = BorderStroke(3.dp, MaterialTheme.colorScheme.outline),
            colors = CardDefaults.cardColors(
                containerColor = MaterialTheme.colorScheme.surface.copy(alpha = 0.95f)
            )
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(20.dp),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                Icon(
                    Icons.Default.Shield,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.size(48.dp)
                )

                Spacer(modifier = Modifier.height(8.dp))

                Text(
                    text = "Non-URL Content",
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold
                )

                Spacer(modifier = Modifier.height(4.dp))

                val displayContent = if (qrContent.length > 100) {
                    qrContent.take(97) + "..."
                } else {
                    qrContent
                }
                Text(
                    text = "The QR code contains:",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                Text(
                    text = displayContent,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurface,
                    textAlign = TextAlign.Center,
                    maxLines = 3,
                    overflow = TextOverflow.Ellipsis
                )

                Spacer(modifier = Modifier.height(16.dp))

                OutlinedButton(
                    onClick = onScanAnother,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("qr_scan_another_non_url")
                ) {
                    Icon(
                        Icons.Default.QrCodeScanner,
                        contentDescription = null,
                        modifier = Modifier.size(16.dp)
                    )
                    Spacer(modifier = Modifier.width(4.dp))
                    Text("Scan Another")
                }
            }
        }
    }
}
