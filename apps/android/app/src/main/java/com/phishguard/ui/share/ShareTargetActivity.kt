/**
 * Share target activity for receiving URLs from other apps.
 *
 * AGENT_ANDROID — Sprint 12: Share-target scanner (S12-T1)
 *
 * Receives shared text from other apps (WhatsApp, SMS, browser, email),
 * extracts URLs, and triggers scanning via ScannerService.
 * Displays the scan result in a bottom sheet with risk level badge,
 * explanation summary, and action buttons.
 *
 * # Privacy
 *
 * - Shared text is processed in-memory only.
 * - Only the extracted URL is stored in scan history.
 * - The original shared text is discarded after URL extraction.
 * - No network calls are made during scanning (airplane mode safe).
 */
package com.phishguard.ui.share

import android.content.Intent
import android.os.Bundle
import android.util.Log
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.slideInVertically
import androidx.compose.foundation.layout.Arrangement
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
import androidx.compose.material.icons.filled.Shield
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
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.phishguard.PhishGuardApp
import com.phishguard.scanner.ScanContext
import com.phishguard.scanner.ScannerService
import com.phishguard.ui.theme.RiskCritical
import com.phishguard.ui.theme.RiskHigh
import com.phishguard.ui.theme.RiskMedium
import com.phishguard.ui.theme.RiskSafe
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import java.util.regex.Pattern

/**
 * Activity that receives shared text and triggers URL scanning.
 *
 * Uses a transparent theme so it appears as a bottom sheet overlay.
 * Handles edge cases: no URL found, malformed input, empty text,
 * multiple URLs in shared text.
 */
class ShareTargetActivity : ComponentActivity() {

    private val TAG = "ShareTargetActivity"
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    /** URL regex pattern for extracting URLs from shared text. */
    private val urlPattern: Pattern = Pattern.compile(
        "https?://[\\w\\-._~:/?#\\[\\]@!$&'()*+,;=%]+[\\w\\-~]",
        Pattern.CASE_INSENSITIVE
    )

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // Validate intent action and type
        if (intent?.action != Intent.ACTION_SEND || intent.type != "text/plain") {
            Log.w(TAG, "Invalid intent: action=${intent?.action}, type=${intent?.type}")
            finish()
            return
        }

        val sharedText = intent.getStringExtra(Intent.EXTRA_TEXT)
        if (sharedText.isNullOrBlank()) {
            Log.w(TAG, "Shared text is null or blank")
            showError("No text was shared. Please share a URL to scan.")
            return
        }

        // Extract URLs from shared text
        val urls = extractUrls(sharedText)
        if (urls.isEmpty()) {
            Log.w(TAG, "No URLs found in shared text")
            showError("No URLs found in the shared text. Please share a message containing a URL.")
            return
        }

        // Use the first valid URL found
        val url = urls.first()
        Log.i(TAG, "Scanning shared URL: $url")

        // Show loading state and trigger scan
        showLoading(url)
        scope.launch {
            val app = PhishGuardApp.instance
            val result = app.scannerService.scanUrl(
                url,
                        ScanContext.SHARE
            )

            // Display result in a bottom sheet
            showResult(url, result)
        }
    }

    /**
     * Show an error state in the bottom sheet.
     */
    private fun showError(message: String) {
        setContent {
            ShareResultSheet(
                url = "",
                isLoading = false,
                result = null,
                errorMessage = message,
                onDismiss = { finish() },
                onAllowDomain = null,
                onBlockDomain = null,
                onViewDetails = null
            )
        }
    }

    /**
     * Show a loading state while scanning.
     */
    private fun showLoading(url: String) {
        setContent {
            ShareResultSheet(
                url = url,
                isLoading = true,
                result = null,
                errorMessage = null,
                onDismiss = { finish() },
                onAllowDomain = null,
                onBlockDomain = null,
                onViewDetails = null
            )
        }
    }

    /**
     * Show the scan result in a bottom sheet.
     */
    private fun showResult(url: String, result: ScannerService.ScanResult?) {
        setContent {
            ShareResultSheet(
                url = url,
                isLoading = false,
                result = result,
                errorMessage = if (result == null) "Scan failed. Please try again." else null,
                onDismiss = { finish() },
                onAllowDomain = result?.let { res ->
                    {
                        scope.launch {
                            val app = PhishGuardApp.instance
                            app.database.allowBlockDao().insert(
                                com.phishguard.data.entity.AllowBlockEntity(
                                    domain = res.domain,
                                    isBlocked = false
                                )
                            )
                            Log.i(TAG, "Domain ${res.domain} added to allowlist")
                        }
                        finish()
                    }
                },
                onBlockDomain = result?.let { res ->
                    {
                        scope.launch {
                            val app = PhishGuardApp.instance
                            app.database.allowBlockDao().insert(
                                com.phishguard.data.entity.AllowBlockEntity(
                                    domain = res.domain,
                                    isBlocked = true
                                )
                            )
                            Log.i(TAG, "Domain ${res.domain} added to blocklist")
                        }
                        finish()
                    }
                },
                onViewDetails = result?.let { res ->
                    {
                        // Navigate to MainActivity which will open the result screen
                        val intent = Intent(this, com.phishguard.MainActivity::class.java).apply {
                            putExtra("navigate_to_result", true)
                            putExtra("scan_result_json", res.rawJson)
                            putExtra("domain", res.domain)
                            putExtra("risk_level", res.riskLevel)
                            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
                        }
                        startActivity(intent)
                        finish()
                    }
                }
            )
        }
    }

    /**
     * Extract URLs from shared text.
     *
     * Handles multiple URLs, non-URL text gracefully.
     * Returns only valid http/https URLs.
     */
    private fun extractUrls(text: String): List<String> {
        val urls = mutableListOf<String>()
        val matcher = urlPattern.matcher(text)
        while (matcher.find()) {
            val url = matcher.group()
            // Validate the extracted URL
            if (isValidUrl(url)) {
                urls.add(url)
            }
        }
        return urls.distinct()
    }

    /**
     * Basic URL validation for extracted URLs.
     */
    private fun isValidUrl(url: String): Boolean {
        return url.startsWith("http://") || url.startsWith("https://")
    }
}

/**
 * Bottom sheet composable for displaying share-target scan results.
 *
 * Shows loading state, error state, or scan result with risk level badge,
 * explanation summary, and action buttons (Allow Domain, Block Domain, View Details).
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ShareResultSheet(
    url: String,
    isLoading: Boolean,
    result: ScannerService.ScanResult?,
    errorMessage: String?,
    onDismiss: () -> Unit,
    onAllowDomain: (() -> Unit)?,
    onBlockDomain: (() -> Unit)?,
    onViewDetails: (() -> Unit)?
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val scope = rememberCoroutineScope()

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        shape = RoundedCornerShape(topStart = 16.dp, topEnd = 16.dp)
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 24.dp)
                .padding(bottom = 32.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            // ── Loading State ────────────────────────────────────────────────
            if (isLoading) {
                Spacer(modifier = Modifier.height(24.dp))
                CircularProgressIndicator(
                    modifier = Modifier.size(48.dp),
                    strokeWidth = 4.dp
                )
                Spacer(modifier = Modifier.height(16.dp))
                Text(
                    text = "Scanning URL...",
                    style = MaterialTheme.typography.titleMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                if (url.isNotBlank()) {
                    Spacer(modifier = Modifier.height(8.dp))
                    Text(
                        text = url,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                        textAlign = TextAlign.Center,
                        modifier = Modifier.fillMaxWidth()
                    )
                }
                Spacer(modifier = Modifier.height(24.dp))
            }

            // ── Error State ──────────────────────────────────────────────────
            if (errorMessage != null && !isLoading) {
                Spacer(modifier = Modifier.height(24.dp))
                Icon(
                    Icons.Default.Close,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.error,
                    modifier = Modifier.size(48.dp)
                )
                Spacer(modifier = Modifier.height(16.dp))
                Text(
                    text = errorMessage,
                    style = MaterialTheme.typography.bodyLarge,
                    color = MaterialTheme.colorScheme.error,
                    textAlign = TextAlign.Center
                )
                Spacer(modifier = Modifier.height(24.dp))
                Button(
                    onClick = onDismiss,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("Close")
                }
                Spacer(modifier = Modifier.height(16.dp))
            }

            // ── Result State ─────────────────────────────────────────────────
            if (result != null && !isLoading) {
                val riskColor = when (result.riskLevel) {
                    "Safe", "Low", "Allowed" -> RiskSafe
                    "Medium" -> RiskMedium
                    "High" -> RiskHigh
                    "Critical", "Blocked" -> RiskCritical
                    else -> MaterialTheme.colorScheme.outline
                }

                val riskIcon = when (result.riskLevel) {
                    "Safe", "Low", "Allowed" -> Icons.Default.CheckCircle
                    "Medium", "High", "Critical", "Blocked" -> Icons.Default.Shield
                    else -> Icons.Default.Shield
                }

                Spacer(modifier = Modifier.height(16.dp))

                // Risk level badge
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    colors = CardDefaults.cardColors(
                        containerColor = riskColor.copy(alpha = 0.1f)
                    )
                ) {
                    Column(
                        modifier = Modifier.padding(16.dp),
                        horizontalAlignment = Alignment.CenterHorizontally
                    ) {
                        Icon(
                            riskIcon,
                            contentDescription = "Risk level: ${result.riskLevel}",
                            tint = riskColor,
                            modifier = Modifier.size(40.dp)
                        )
                        Spacer(modifier = Modifier.height(8.dp))
                        Text(
                            text = result.riskLevel,
                            style = MaterialTheme.typography.titleLarge,
                            fontWeight = FontWeight.Bold,
                            color = riskColor
                        )
                        Spacer(modifier = Modifier.height(4.dp))
                        Text(
                            text = result.domain,
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }

                Spacer(modifier = Modifier.height(12.dp))

                // Explanation summary
                Text(
                    text = result.explanationSummary,
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurface,
                    maxLines = 3,
                    overflow = TextOverflow.Ellipsis
                )

                if (result.ruleMatchCount > 0) {
                    Spacer(modifier = Modifier.height(4.dp))
                    Text(
                        text = "${result.ruleMatchCount} signal(s) matched",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }

                Spacer(modifier = Modifier.height(4.dp))
                Text(
                    text = "${result.scanDurationMs}ms",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )

                Spacer(modifier = Modifier.height(16.dp))

                // Action buttons
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    // Allow Domain button
                    if (onAllowDomain != null) {
                        OutlinedButton(
                            onClick = onAllowDomain,
                            modifier = Modifier.weight(1f),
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
                            Text("Allow", maxLines = 1)
                        }
                    }

                    // Block Domain button
                    if (onBlockDomain != null) {
                        OutlinedButton(
                            onClick = onBlockDomain,
                            modifier = Modifier.weight(1f),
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
                            Text("Block", maxLines = 1)
                        }
                    }
                }

                Spacer(modifier = Modifier.height(8.dp))

                // View Details button
                if (onViewDetails != null) {
                    Button(
                        onClick = onViewDetails,
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text("View Details")
                    }
                }

                Spacer(modifier = Modifier.height(8.dp))

                // Close button
                OutlinedButton(
                    onClick = onDismiss,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("Close")
                }
            }
        }
    }
}
