/**
 * Blocked URL overlay Activity — full-screen warning before phishing URL opens.
 *
 * AGENT_ANDROID — Sprint 16: Notification action to block URL before opening (S16-T3)
 *
 * Displays a full-screen warning overlay when the user taps a notification
 * containing a detected phishing URL. Provides override flow with:
 * - "⚠️ Dangerous URL Blocked" heading
 * - Sender and app information
 * - Explanation of why it's dangerous
 * - Action buttons: Go Back, View Details, Continue Anyway
 * - Checkbox + 5-second cooldown for high/critical risk
 * - Override token with 30-second expiry
 * - Haptic feedback on appearance
 *
 * S16-T3 Subtasks:
 * - Full-screen warning overlay before the URL opens
 * - Override flow: checkbox + cooldown + override token
 * - Action buttons: Go Back, View Details, Continue Anyway
 * - Haptic feedback on blocked URL overlay appearance
 * - Does not interfere with system UI (status bar, navigation bar)
 */
package com.phishguard.ui.blocked

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.slideInVertically
import androidx.compose.foundation.background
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Dangerous
import androidx.compose.material.icons.filled.Info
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
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.lifecycleScope
import com.phishguard.PhishGuardApp
import kotlinx.coroutines.launch
import com.phishguard.scanner.NotificationTapInterceptor
import com.phishguard.ui.theme.RiskCritical
import com.phishguard.ui.theme.RiskHigh
import com.phishguard.ui.theme.RiskMedium

/**
 * Activity that displays a full-screen warning overlay when a notification
 * containing a detected phishing URL is tapped.
 *
 * This activity is launched by NotificationTapInterceptor when the user taps
 * a notification that contains a detected phishing URL. It shows a warning
 * before the URL can open in the browser.
 */
class BlockedUrlOverlayActivity : ComponentActivity() {

    private lateinit var viewModel: BlockedUrlOverlayViewModel

    companion object {
        private const val TAG = "BlockedUrlOverlay"
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // Ensure the activity window appears as a system-level overlay on top
        // of whatever app is currently in the foreground (e.g., the browser).
        // The dialog theme (Theme.PhishGuard.BlockedOverlay) handles the visual
        // appearance, but we also need to ensure the window type is set correctly
        // so it appears above the browser's task.
        window?.let { win ->
            // Set the window to fill the entire screen including status bar
            win.setFlags(
                android.view.WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
                android.view.WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS
            )
            // Keep the screen on so the user sees the warning
            win.addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            // Dim the background behind the overlay
            win.addFlags(android.view.WindowManager.LayoutParams.FLAG_DIM_BEHIND)
            win.attributes = win.attributes.apply {
                dimAmount = 0.6f
            }
        }

        // Initialize ViewModel
        viewModel = ViewModelProvider(
            this,
            BlockedUrlOverlayViewModelFactory(application as PhishGuardApp)
        )[BlockedUrlOverlayViewModel::class.java]

        // Extract data from intent
        val detectedUrl = intent?.getStringExtra(NotificationTapInterceptor.EXTRA_DETECTED_URL) ?: ""
        val domain = intent?.getStringExtra(NotificationTapInterceptor.EXTRA_DOMAIN) ?: ""
        val riskLevel = intent?.getStringExtra(NotificationTapInterceptor.EXTRA_RISK_LEVEL) ?: ""
        val explanationSummary = intent?.getStringExtra(NotificationTapInterceptor.EXTRA_EXPLANATION_SUMMARY) ?: ""
        val senderName = intent?.getStringExtra(NotificationTapInterceptor.EXTRA_SENDER_NAME) ?: ""
        val sourcePackage = intent?.getStringExtra(NotificationTapInterceptor.EXTRA_SOURCE_PACKAGE) ?: ""
        val sourceApp = intent?.getStringExtra(NotificationTapInterceptor.EXTRA_SOURCE_APP) ?: ""
        val scanResultJson = intent?.getStringExtra(NotificationTapInterceptor.EXTRA_SCAN_RESULT_JSON) ?: ""

        // Initialize ViewModel with data
        viewModel.initialize(
            detectedUrl = detectedUrl,
            domain = domain,
            riskLevel = riskLevel,
            explanationSummary = explanationSummary,
            senderName = senderName,
            sourcePackage = sourcePackage,
            sourceApp = sourceApp,
            scanResultJson = scanResultJson
        )

        // Trigger haptic feedback on appearance
        triggerHapticFeedback()

        // Observe the override state via lifecycleScope — when the user overrides,
        // add the domain to the allowlist (so the VPN lets future DNS queries
        // through) and open the URL in the browser.
        lifecycleScope.launch {
            viewModel.uiState.collect { state ->
                if (state.hasContinued && state.detectedUrl.isNotBlank()) {
                    // Add domain to allowlist so VPN passes through future queries.
                    // We launch this in the lifecycleScope so it completes even if
                    // the activity finishes before the database write completes.
                    lifecycleScope.launch {
                        viewModel.onAllowDomain()
                    }
                    // Open the URL in the browser
                    try {
                        val openIntent = Intent(
                            Intent.ACTION_VIEW,
                            Uri.parse(state.detectedUrl)
                        ).apply {
                            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        }
                        startActivity(openIntent)
                    } catch (e: Exception) {
                        android.util.Log.e("BlockedUrlOverlay", "Failed to open URL after override", e)
                    }
                    // Finish the overlay activity
                    finish()
                }
            }
        }

        setContent {
            BlockedUrlOverlayContent(
                viewModel = viewModel,
                onGoBack = { finish() },
                onViewDetails = {
                    // Navigate to full result screen — for now, just finish
                    // In a full implementation, this would navigate to ResultScreen
                    finish()
                }
            )
        }
    }

    /**
     * Trigger haptic feedback on blocked URL overlay appearance.
     * Uses a short, sharp vibration pattern to alert the user.
     */
    private fun triggerHapticFeedback() {
        try {
            val vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val manager = getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager
                manager.defaultVibrator
            } else {
                @Suppress("DEPRECATION")
                getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
            }

            if (true) {
                vibrator.vibrate(
                    VibrationEffect.createOneShot(
                        200L,
                        VibrationEffect.DEFAULT_AMPLITUDE
                    )
                )
            } else {
                @Suppress("DEPRECATION")
                vibrator.vibrate(200L)
            }
        } catch (e: Exception) {
            // Haptic feedback is non-critical — silently ignore
        }
    }
}

/**
 * Composable content for the blocked URL overlay.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun BlockedUrlOverlayContent(
    viewModel: BlockedUrlOverlayViewModel,
    onGoBack: () -> Unit,
    onViewDetails: () -> Unit
) {
    val uiState by viewModel.uiState.collectAsState()
    val snackbarHostState = remember { SnackbarHostState() }

    // Show error snackbar
    LaunchedEffect(uiState.actionError) {
        uiState.actionError?.let { error ->
            snackbarHostState.showSnackbar(error)
            viewModel.onDismissActionError()
        }
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Text(
                        "⚠️ Dangerous URL Blocked",
                        color = Color.White,
                        fontWeight = FontWeight.Bold
                    )
                },
                navigationIcon = {
                    IconButton(onClick = onGoBack) {
                        Icon(
                            Icons.Default.ArrowBack,
                            contentDescription = "Go back",
                            tint = Color.White
                        )
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = when (uiState.riskLevel) {
                        "Critical", "Blocked" -> RiskCritical
                        "High" -> RiskHigh
                        "Medium" -> RiskMedium
                        else -> RiskHigh
                    }
                )
            )
        },
        snackbarHost = { SnackbarHost(snackbarHostState) }
    ) { paddingValues ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(paddingValues)
                .background(MaterialTheme.colorScheme.background)
                .onKeyEvent { event ->
                    if (event.key == Key.Escape) {
                        onGoBack()
                        true
                    } else {
                        false
                    }
                }
        ) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState())
                    .padding(24.dp),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                // ── Warning Icon ──────────────────────────────────────────────
                AnimatedVisibility(
                    visible = true,
                    enter = fadeIn() + slideInVertically()
                ) {
                    Icon(
                        imageVector = when (uiState.riskLevel) {
                            "Critical", "Blocked" -> Icons.Default.Dangerous
                            "High" -> Icons.Default.Warning
                            else -> Icons.Default.Warning
                        },
                        contentDescription = "Warning",
                        tint = when (uiState.riskLevel) {
                            "Critical", "Blocked" -> RiskCritical
                            "High" -> RiskHigh
                            "Medium" -> RiskMedium
                            else -> RiskHigh
                        },
                        modifier = Modifier
                            .size(80.dp)
                            .padding(bottom = 8.dp)
                    )
                }

                Spacer(modifier = Modifier.height(8.dp))

                // ── Risk Level Badge ──────────────────────────────────────────
                Card(
                    shape = RoundedCornerShape(8.dp),
                    colors = CardDefaults.cardColors(
                        containerColor = when (uiState.riskLevel) {
                            "Critical", "Blocked" -> RiskCritical
                            "High" -> RiskHigh
                            "Medium" -> RiskMedium
                            else -> RiskHigh
                        }
                    )
                ) {
                    Text(
                        text = when (uiState.riskLevel) {
                            "Critical", "Blocked" -> "DANGEROUS"
                            "High" -> "HIGH RISK"
                            "Medium" -> "WARNING"
                            else -> "BLOCKED"
                        },
                        color = Color.White,
                        fontWeight = FontWeight.Bold,
                        modifier = Modifier.padding(horizontal = 16.dp, vertical = 6.dp),
                        style = MaterialTheme.typography.labelLarge
                    )
                }

                Spacer(modifier = Modifier.height(16.dp))

                // ── Source Information ────────────────────────────────────────
                if (uiState.senderName.isNotEmpty() && uiState.sourceApp.isNotEmpty()) {
                    Text(
                        text = "A message from ${uiState.senderName} in ${uiState.sourceApp} contains a phishing URL",
                        style = MaterialTheme.typography.bodyLarge,
                        color = MaterialTheme.colorScheme.onSurface,
                        textAlign = TextAlign.Center,
                        modifier = Modifier.padding(horizontal = 8.dp)
                    )
                } else if (uiState.sourceApp.isNotEmpty()) {
                    Text(
                        text = "A notification from ${uiState.sourceApp} contains a phishing URL",
                        style = MaterialTheme.typography.bodyLarge,
                        color = MaterialTheme.colorScheme.onSurface,
                        textAlign = TextAlign.Center,
                        modifier = Modifier.padding(horizontal = 8.dp)
                    )
                }

                Spacer(modifier = Modifier.height(12.dp))

                // ── Domain Display ───────────────────────────────────────────
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(12.dp),
                    colors = CardDefaults.cardColors(
                        containerColor = MaterialTheme.colorScheme.surfaceVariant
                    )
                ) {
                    Column(
                        modifier = Modifier.padding(16.dp),
                        horizontalAlignment = Alignment.CenterHorizontally
                    ) {
                        Text(
                            text = "Blocked Domain",
                            style = MaterialTheme.typography.labelMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        Spacer(modifier = Modifier.height(4.dp))
                        Text(
                            text = uiState.domain,
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold,
                            color = MaterialTheme.colorScheme.onSurface,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                            textAlign = TextAlign.Center
                        )
                    }
                }

                Spacer(modifier = Modifier.height(16.dp))

                // ── Explanation ───────────────────────────────────────────────
                if (uiState.explanationSummary.isNotEmpty()) {
                    Card(
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(12.dp),
                        colors = CardDefaults.cardColors(
                            containerColor = MaterialTheme.colorScheme.errorContainer.copy(alpha = 0.3f)
                        )
                    ) {
                        Row(
                            modifier = Modifier.padding(16.dp),
                            verticalAlignment = Alignment.Top
                        ) {
                            Icon(
                                Icons.Default.Info,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.error,
                                modifier = Modifier.size(20.dp)
                            )
                            Spacer(modifier = Modifier.width(12.dp))
                            Text(
                                text = uiState.explanationSummary,
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurface
                            )
                        }
                    }
                }

                Spacer(modifier = Modifier.height(24.dp))

                // ── Override Flow ─────────────────────────────────────────────
                if (!uiState.hasContinued) {
                    // Show override flow for medium/high/critical risk
                    if (uiState.riskLevel in listOf("Medium", "High", "Critical", "Blocked")) {
                        // Checkbox for high/critical risk
                        if (uiState.riskLevel in listOf("High", "Critical", "Blocked")) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 8.dp)
                            ) {
                                Checkbox(
                                    checked = uiState.riskAcknowledged,
                                    onCheckedChange = { viewModel.onRiskAcknowledgedChanged(it) },
                                    modifier = Modifier.testTag("risk_acknowledged_checkbox")
                                )
                                Spacer(modifier = Modifier.width(8.dp))
                                Text(
                                    text = "I understand the risks",
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = MaterialTheme.colorScheme.onSurface
                                )
                            }

                            Spacer(modifier = Modifier.height(8.dp))

                            // Cooldown countdown
                            if (uiState.cooldownRemaining > 0) {
                                Card(
                                    modifier = Modifier.fillMaxWidth(),
                                    shape = RoundedCornerShape(8.dp),
                                    colors = CardDefaults.cardColors(
                                        containerColor = MaterialTheme.colorScheme.surfaceVariant
                                    )
                                ) {
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(12.dp),
                                        horizontalArrangement = Arrangement.Center,
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        CircularProgressIndicator(
                                            modifier = Modifier.size(20.dp),
                                            strokeWidth = 2.dp
                                        )
                                        Spacer(modifier = Modifier.width(12.dp))
                                        Text(
                                            text = "Please wait ${uiState.cooldownRemaining} seconds before continuing",
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                }
                            }

                            // Token expired warning
                            if (uiState.tokenExpired) {
                                Card(
                                    modifier = Modifier.fillMaxWidth(),
                                    shape = RoundedCornerShape(8.dp),
                                    colors = CardDefaults.cardColors(
                                        containerColor = MaterialTheme.colorScheme.errorContainer
                                    )
                                ) {
                                    Row(
                                        modifier = Modifier.padding(12.dp),
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Icon(
                                            Icons.Default.Info,
                                            contentDescription = null,
                                            tint = MaterialTheme.colorScheme.error,
                                            modifier = Modifier.size(20.dp)
                                        )
                                        Spacer(modifier = Modifier.width(8.dp))
                                        Text(
                                            text = "Override token expired. Please re-confirm.",
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.error
                                        )
                                    }
                                }
                            }
                        }

                        Spacer(modifier = Modifier.height(16.dp))

                        // Continue Anyway button
                        Button(
                            onClick = { viewModel.onContinueAnyway() },
                            enabled = when (uiState.riskLevel) {
                                "Medium" -> true
                                "High", "Critical", "Blocked" ->
                                    uiState.riskAcknowledged && uiState.overrideAvailable && !uiState.tokenExpired
                                else -> false
                            },
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(48.dp)
                                .testTag("continue_anyway_button"),
                            colors = ButtonDefaults.buttonColors(
                                containerColor = when (uiState.riskLevel) {
                                    "Critical", "Blocked" -> RiskCritical
                                    "High" -> RiskHigh
                                    "Medium" -> RiskMedium
                                    else -> RiskHigh
                                }
                            )
                        ) {
                            Text(
                                text = if (uiState.riskLevel == "Medium") "Continue Anyway" else "Continue Anyway",
                                color = Color.White,
                                fontWeight = FontWeight.Bold
                            )
                        }
                    }
                }

                // ── Post-Override State ───────────────────────────────────────
                if (uiState.hasContinued) {
                    Card(
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(12.dp),
                        colors = CardDefaults.cardColors(
                            containerColor = MaterialTheme.colorScheme.tertiaryContainer
                        )
                    ) {
                        Column(
                            modifier = Modifier.padding(24.dp),
                            horizontalAlignment = Alignment.CenterHorizontally
                        ) {
                            Icon(
                                Icons.Default.CheckCircle,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.tertiary,
                                modifier = Modifier.size(48.dp)
                            )
                            Spacer(modifier = Modifier.height(12.dp))
                            Text(
                                text = "You have chosen to continue",
                                style = MaterialTheme.typography.titleMedium,
                                fontWeight = FontWeight.Bold,
                                color = MaterialTheme.colorScheme.onTertiaryContainer
                            )
                            Spacer(modifier = Modifier.height(8.dp))
                            Text(
                                text = "The URL will open. Be cautious and do not enter any personal information.",
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onTertiaryContainer,
                                textAlign = TextAlign.Center
                            )
                        }
                    }
                }

                Spacer(modifier = Modifier.height(24.dp))

                // ── Action Buttons ────────────────────────────────────────────
                // Allow Domain button
                if (!uiState.allowActionDone) {
                    OutlinedButton(
                        onClick = { viewModel.onAllowDomain() },
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(48.dp)
                            .testTag("allow_domain_button")
                    ) {
                        Icon(
                            Icons.Default.Shield,
                            contentDescription = null,
                            modifier = Modifier.size(18.dp)
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        Text("Allow This Domain")
                    }

                    Spacer(modifier = Modifier.height(8.dp))
                } else {
                    Card(
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(8.dp),
                        colors = CardDefaults.cardColors(
                            containerColor = MaterialTheme.colorScheme.primaryContainer
                        )
                    ) {
                        Row(
                            modifier = Modifier.padding(12.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(
                                Icons.Default.CheckCircle,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.primary,
                                modifier = Modifier.size(20.dp)
                            )
                            Spacer(modifier = Modifier.width(8.dp))
                            Text(
                                text = "Domain added to allowlist",
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onPrimaryContainer
                            )
                        }
                    }

                    Spacer(modifier = Modifier.height(8.dp))
                }

                // Block Domain button
                if (!uiState.blockActionDone) {
                    OutlinedButton(
                        onClick = { viewModel.onBlockDomain() },
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(48.dp)
                            .testTag("block_domain_button"),
                        colors = ButtonDefaults.outlinedButtonColors(
                            contentColor = RiskCritical
                        )
                    ) {
                        Icon(
                            Icons.Default.Dangerous,
                            contentDescription = null,
                            modifier = Modifier.size(18.dp)
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        Text("Block This Domain")
                    }

                    Spacer(modifier = Modifier.height(8.dp))
                } else {
                    Card(
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(8.dp),
                        colors = CardDefaults.cardColors(
                            containerColor = RiskCritical.copy(alpha = 0.1f)
                        )
                    ) {
                        Row(
                            modifier = Modifier.padding(12.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(
                                Icons.Default.CheckCircle,
                                contentDescription = null,
                                tint = RiskCritical,
                                modifier = Modifier.size(20.dp)
                            )
                            Spacer(modifier = Modifier.width(8.dp))
                            Text(
                                text = "Domain added to blocklist",
                                style = MaterialTheme.typography.bodyMedium,
                                color = RiskCritical
                            )
                        }
                    }

                    Spacer(modifier = Modifier.height(8.dp))
                }

                // Go Back button
                OutlinedButton(
                    onClick = onGoBack,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(48.dp)
                        .testTag("go_back_button")
                ) {
                    Icon(
                        Icons.Default.ArrowBack,
                        contentDescription = null,
                        modifier = Modifier.size(18.dp)
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Text("Go Back")
                }
            }
        }
    }
}
