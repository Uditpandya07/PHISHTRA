/**
 * Compose UI for license management in PhishGuard Android.
 *
 * S6_75-T5: ScannerGate composable — wraps scanner behind license check
 * S6_75-T6: ActivationScreen — enter license key to activate
 * S6_75-T7: RegenerationScreen — regenerate lost key via email
 * S6_75-T8: LicenseBadge, LicenseWarningBanner, LicenseStatusCard — license state indicators
 */
package com.phishguard.license

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.ShoppingCart
import androidx.compose.material.icons.filled.ContentPaste
import androidx.compose.material.icons.filled.Shield
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.viewmodel.compose.viewModel

/**
 * Data exposed by [ScannerGate] via [LocalLicenseGateInfo] so that child
 * composables (e.g. ScannerScreen TopAppBar) can render the license badge.
 */
data class LicenseGateInfo(
    val state: LicenseState = LicenseState.Unlicensed,
    val daysRemaining: Int = 0,
    val onBadgeClick: () -> Unit = {}
)

/**
 * CompositionLocal providing license gate information to child composables.
 */
val LocalLicenseGateInfo = compositionLocalOf { LicenseGateInfo() }

// ── Color helpers ───────────────────────────────────────────────────────────

private fun licenseColor(state: LicenseState): Color = when (state) {
    LicenseState.Licensed -> Color(0xFF166534)     // green
    LicenseState.TrialActive -> Color(0xFF1e40af)  // blue
    LicenseState.TrialExpired, LicenseState.Expired -> Color(0xFF92400e) // orange
    LicenseState.Unlicensed, LicenseState.Invalid -> Color(0xFFb71c1c)   // red
}

private fun licenseLabel(state: LicenseState): String = state.displayLabel()

// ═══════════════════════════════════════════════════════════════════════════════
// T8: License Warning Banner
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Threshold in days below which we show a nearing-expiry warning banner.
 */
private const val EXPIRY_WARNING_THRESHOLD_DAYS = 7

/**
 * Warning banner displayed when the license is expired or nearing expiry.
 *
 * S6_75-T8: License state UI indicators — warning banner on expiry.
 *
 * Three cases:
 * 1. Expired / Trial expired -> prominent red/orange banner with action CTA
 * 2. Invalid -> red banner prompting user to check their key
 * 3. Nearing expiry (<= 7 days) -> subtle amber banner reminding user to renew
 */
@Composable
fun LicenseWarningBanner(
    state: LicenseState,
    daysRemaining: Int,
    onActivate: () -> Unit = {},
    onBuy: () -> Unit = {}
) {
    // ── Case 1: Expired / Trial expired ──────────────────────────────────────
    if (state == LicenseState.TrialExpired || state == LicenseState.Expired) {
        val isTrial = state == LicenseState.TrialExpired
        Surface(
            shape = RoundedCornerShape(8.dp),
            color = Color(0xFFFEF2F2),
            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp)
        ) {
            Row(
                modifier = Modifier.padding(12.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = if (isTrial) "\u23F0" else "\uD83D\uDD34",
                    fontSize = 16.sp,
                    modifier = Modifier.padding(end = 8.dp)
                )
                Text(
                    text = if (isTrial)
                        "Your free trial has ended. Activate now."
                    else
                        "Your license has expired. Renew now.",
                    fontSize = 12.sp,
                    color = Color(0xFF991B1B),
                    modifier = Modifier.weight(1f)
                )
                if (isTrial) {
                    TextButton(onClick = onActivate) {
                        Text("Activate", fontSize = 12.sp, color = Color(0xFF991B1B))
                    }
                } else {
                    TextButton(onClick = onBuy) {
                        Text("Buy", fontSize = 12.sp, color = Color(0xFF991B1B))
                    }
                }
            }
        }
        return
    }

    // ── Case 2: Invalid license ──────────────────────────────────────────────
    if (state == LicenseState.Invalid) {
        Surface(
            shape = RoundedCornerShape(8.dp),
            color = Color(0xFFFEF2F2),
            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp)
        ) {
            Row(
                modifier = Modifier.padding(12.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = "\u26A0\uFE0F",
                    fontSize = 16.sp,
                    modifier = Modifier.padding(end = 8.dp)
                )
                Text(
                    text = "Your license key is invalid. Check your key or activate a new one.",
                    fontSize = 12.sp,
                    color = Color(0xFF991B1B),
                    modifier = Modifier.weight(1f)
                )
                TextButton(onClick = onActivate) {
                    Text("Activate", fontSize = 12.sp, color = Color(0xFF991B1B))
                }
            }
        }
        return
    }

    // ── Case 3: Nearing expiry (<= 7 days) ───────────────────────────────────
    if ((state == LicenseState.TrialActive || state == LicenseState.Licensed)
        && daysRemaining > 0 && daysRemaining <= EXPIRY_WARNING_THRESHOLD_DAYS) {
        val isTrial = state == LicenseState.TrialActive
        Surface(
            shape = RoundedCornerShape(8.dp),
            color = Color(0xFFFFFBEB),
            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp)
        ) {
            Row(
                modifier = Modifier.padding(12.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = if (isTrial) "\u23F3" else "\uD83D\uDFE1",
                    fontSize = 16.sp,
                    modifier = Modifier.padding(end = 8.dp)
                )
                Text(
                    text = if (isTrial)
                        "Your free trial ends in ${daysRemaining} day${if (daysRemaining == 1) "" else "s"}. Purchase to keep scanning."
                    else
                        "Your license expires in ${daysRemaining} day${if (daysRemaining == 1) "" else "s"}. Renew to avoid interruption.",
                    fontSize = 12.sp,
                    color = Color(0xFF92400E),
                    modifier = Modifier.weight(1f)
                )
                TextButton(onClick = onBuy) {
                    Text("Renew", fontSize = 12.sp, color = Color(0xFF92400E))
                }
            }
        }
        return
    }

    // ── No banner needed ─────────────────────────────────────────────────────
}

// ═══════════════════════════════════════════════════════════════════════════════
// T5: License gate — wraps scanner content behind license check
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Wraps scanner content. Shows the scanner if the user has a valid license
 * or trial, otherwise shows a locked overlay with activation/purchase CTAs.
 */
@Composable
fun ScannerGate(
    viewModel: LicenseViewModel = viewModel(),
    content: @Composable () -> Unit
) {
    val uiState by viewModel.uiState.collectAsState()
    val context = LocalContext.current
    var showDetailsDialog by remember { mutableStateOf(false) }

    LaunchedEffect(Unit) { viewModel.refreshLicenseState() }

    if (showDetailsDialog) {
        uiState.validationResult?.let { result ->
            LicensingDetailsDialog(
                state = uiState.state,
                daysRemaining = result.daysRemaining,
                onDismiss = { showDetailsDialog = false },
                onActivate = {
                    showDetailsDialog = false
                    viewModel.showActivationView()
                },
                onBuy = {
                    showDetailsDialog = false
                    val intent = android.content.Intent(
                        android.content.Intent.ACTION_VIEW,
                        android.net.Uri.parse("https://phishguard.com/pricing")
                    )
                    context.startActivity(intent)
                }
            )
        }
    }

    when {
        uiState.isLoading -> {
            Box(
                modifier = Modifier.fillMaxSize(),
                contentAlignment = Alignment.Center
            ) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    CircularProgressIndicator()
                    Spacer(modifier = Modifier.height(12.dp))
                    Text("Checking license\u2026", style = MaterialTheme.typography.bodyMedium)
                }
            }
        }
        uiState.canScan -> {
            // Provide license info to child composables so they can render
            // the badge inside their own TopAppBar (e.g. ScannerScreen).
            val gateInfo = uiState.validationResult?.let { result ->
                LicenseGateInfo(
                    state = uiState.state,
                    daysRemaining = result.daysRemaining,
                    onBadgeClick = { showDetailsDialog = true }
                )
            } ?: LicenseGateInfo()

            CompositionLocalProvider(LocalLicenseGateInfo provides gateInfo) {
                Column {
                    // T8: Warning banner for expired / nearing-expiry
                    uiState.validationResult?.let { result ->
                        LicenseWarningBanner(
                            state = uiState.state,
                            daysRemaining = result.daysRemaining,
                            onActivate = { viewModel.showActivationView() },
                            onBuy = { /* Open pricing page */ }
                        )
                    }

                    content()
                }
            }

            // Render dialogs if needed even when canScan is true (e.g. they triggered activate from the badge)
            when (uiState.currentView) {
                LicenseView.Activation -> ActivationDialog(viewModel = viewModel)
                LicenseView.Regeneration -> RegenerationDialog(viewModel = viewModel)
                LicenseView.Scanner -> { /* No dialog */ }
            }
        }
        else -> {
            LicenseLockedScreen(viewModel = viewModel, uiState = uiState)
        }
    }
}

// ═══════════════════════════════════════════════════════════════════════════════
// T5: Locked screen shown when scanner is unavailable
// ═══════════════════════════════════════════════════════════════════════════════

@Composable
private fun LicenseLockedScreen(
    viewModel: LicenseViewModel,
    uiState: LicenseUiState
) {
    Box(
        modifier = Modifier.fillMaxSize(),
        contentAlignment = Alignment.Center
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            modifier = Modifier.padding(32.dp)
        ) {
            Icon(
                imageVector = Icons.Default.Lock,
                contentDescription = null,
                modifier = Modifier.size(72.dp),
                tint = MaterialTheme.colorScheme.error
            )

            Spacer(modifier = Modifier.height(16.dp))

            Text(
                text = "Scanner Locked",
                style = MaterialTheme.typography.headlineSmall,
                fontWeight = FontWeight.Bold
            )

            Spacer(modifier = Modifier.height(8.dp))

            uiState.validationResult?.let { result ->
                Text(
                    text = result.message,
                    style = MaterialTheme.typography.bodyMedium,
                    textAlign = TextAlign.Center,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }

            Spacer(modifier = Modifier.height(24.dp))

            // T6: Activate button
            Button(
                onClick = { viewModel.showActivationView() },
                modifier = Modifier.fillMaxWidth()
            ) {
                Text("Activate License")
            }

            Spacer(modifier = Modifier.height(8.dp))

            // T6: Buy button
            OutlinedButton(
                onClick = {
                    // Open pricing page in browser
                },
                modifier = Modifier.fillMaxWidth()
            ) {
                Icon(
                    imageVector = Icons.Default.ShoppingCart,
                    contentDescription = null,
                    modifier = Modifier.size(18.dp)
                )
                Spacer(modifier = Modifier.width(8.dp))
                Text("Buy License")
            }

            Spacer(modifier = Modifier.height(12.dp))

            // T7: Regeneration link
            TextButton(onClick = { viewModel.showRegenerationView() }) {
                Text("Lost your license key?", color = MaterialTheme.colorScheme.primary)
            }

            uiState.errorMessage?.let { error ->
                Spacer(modifier = Modifier.height(12.dp))
                Text(
                    text = error,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.error,
                    textAlign = TextAlign.Center
                )
            }
        }
    }

    // Show activation/regeneration screens as dialogs
    when (uiState.currentView) {
        LicenseView.Activation -> ActivationDialog(viewModel = viewModel)
        LicenseView.Regeneration -> RegenerationDialog(viewModel = viewModel)
        LicenseView.Scanner -> { /* No dialog */ }
    }
}

// ═══════════════════════════════════════════════════════════════════════════════
// T6: Activation screen (dialog)
// ═══════════════════════════════════════════════════════════════════════════════

@Composable
private fun ActivationDialog(viewModel: LicenseViewModel) {
    var licenseKey by remember { mutableStateOf("") }
    val uiState by viewModel.uiState.collectAsState()

    AlertDialog(
        onDismissRequest = { viewModel.showScannerView() },
        title = { Text("Activate License") },
        text = {
            Column {
                Text(
                    text = "Enter your PhishGuard license key to activate the full scanner.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                Spacer(modifier = Modifier.height(12.dp))
                val clipboardManager = androidx.compose.ui.platform.LocalClipboardManager.current
                OutlinedTextField(
                    value = licenseKey,
                    onValueChange = { licenseKey = it },
                    label = { Text("License key") },
                    singleLine = true,
                    trailingIcon = {
                        IconButton(onClick = {
                            val clip = clipboardManager.getText()
                            if (clip != null) {
                                licenseKey = clip.text.trim()
                            }
                        }) {
                            Icon(
                                imageVector = Icons.Default.ContentPaste,
                                contentDescription = "Paste from clipboard"
                            )
                        }
                    },
                    modifier = Modifier.fillMaxWidth()
                )
                uiState.errorMessage?.let { error ->
                    Spacer(modifier = Modifier.height(8.dp))
                    Text(
                        text = error,
                        color = MaterialTheme.colorScheme.error,
                        style = MaterialTheme.typography.bodySmall
                    )
                }
            }
        },
        confirmButton = {
            Button(
                onClick = { viewModel.activateLicense(licenseKey) },
                enabled = licenseKey.isNotBlank() && !uiState.isLoading
            ) {
                if (uiState.isLoading) {
                    CircularProgressIndicator(
                        modifier = Modifier.size(18.dp),
                        strokeWidth = 2.dp
                    )
                } else {
                    Text("Activate")
                }
            }
        },
        dismissButton = {
            TextButton(onClick = { viewModel.showScannerView() }) {
                Text("Cancel")
            }
        }
    )
}

// ═══════════════════════════════════════════════════════════════════════════════
// T7: Regeneration screen (dialog)
// ═══════════════════════════════════════════════════════════════════════════════

@Composable
private fun RegenerationDialog(viewModel: LicenseViewModel) {
    var email by remember { mutableStateOf("") }
    val uiState by viewModel.uiState.collectAsState()

    AlertDialog(
        onDismissRequest = { viewModel.showScannerView() },
        title = { Text("Lost Your License Key?") },
        text = {
            Column {
                Text(
                    text = "Enter the email address you used to purchase PhishGuard. A new key will be issued.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                Spacer(modifier = Modifier.height(12.dp))
                OutlinedTextField(
                    value = email,
                    onValueChange = { email = it },
                    label = { Text("Purchase email") },
                    singleLine = true,
                    keyboardOptions = androidx.compose.foundation.text.KeyboardOptions(
                        keyboardType = androidx.compose.ui.text.input.KeyboardType.Email
                    ),
                    modifier = Modifier.fillMaxWidth()
                )
                uiState.errorMessage?.let { error ->
                    Spacer(modifier = Modifier.height(8.dp))
                    Text(
                        text = error,
                        color = MaterialTheme.colorScheme.error,
                        style = MaterialTheme.typography.bodySmall
                    )
                }
            }
        },
        confirmButton = {
            Button(
                onClick = { viewModel.regenerateLicense(email) },
                enabled = email.contains("@") && !uiState.isLoading
            ) {
                if (uiState.isLoading) {
                    CircularProgressIndicator(
                        modifier = Modifier.size(18.dp),
                        strokeWidth = 2.dp
                    )
                } else {
                    Text("Regenerate Key")
                }
            }
        },
        dismissButton = {
            TextButton(onClick = { viewModel.showScannerView() }) {
                Text("Cancel")
            }
        }
    )
}

// ═══════════════════════════════════════════════════════════════════════════════
// T8: License badge composable
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Small badge showing the current license state and days remaining.
 * Used in the corner of the scanner screen.
 */
@Composable
fun LicenseBadge(
    state: LicenseState,
    daysRemaining: Int,
    onClick: (() -> Unit)? = null
) {
    Surface(
        shape = RoundedCornerShape(12.dp),
        color = licenseColor(state).copy(alpha = 0.15f),
        modifier = Modifier
            .wrapContentSize()
            .then(
                if (onClick != null) {
                    Modifier.clickable(onClick = onClick)
                } else {
                    Modifier
                }
            )
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(4.dp)
        ) {
            Text(
                text = licenseLabel(state),
                fontSize = 11.sp,
                fontWeight = FontWeight.SemiBold,
                color = licenseColor(state)
            )
            if (state == LicenseState.TrialActive || state == LicenseState.Licensed) {
                Surface(
                    shape = RoundedCornerShape(10.dp),
                    color = licenseColor(state).copy(alpha = 0.2f)
                ) {
                    Text(
                        text = "${daysRemaining}d",
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Medium,
                        color = licenseColor(state),
                        modifier = Modifier.padding(horizontal = 6.dp, vertical = 1.dp)
                    )
                }
            }
        }
    }
}

// ═══════════════════════════════════════════════════════════════════════════════
// T8: License status overview (for settings screen)
// ═══════════════════════════════════════════════════════════════════════════════

@Composable
fun LicenseStatusCard(
    viewModel: LicenseViewModel = viewModel()
) {
    val uiState by viewModel.uiState.collectAsState()

    LaunchedEffect(Unit) { viewModel.refreshLicenseState() }

    Card(
        modifier = Modifier.fillMaxWidth().padding(16.dp),
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.surfaceVariant
        )
    ) {
        Column(modifier = Modifier.padding(16.dp)) {
            if (uiState.isLoading) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    CircularProgressIndicator(modifier = Modifier.size(16.dp), strokeWidth = 2.dp)
                    Spacer(modifier = Modifier.width(8.dp))
                    Text("Checking license\u2026", style = MaterialTheme.typography.bodySmall)
                }
            } else {
                // T8: Warning banner for expired / nearing-expiry
                uiState.validationResult?.let { result ->
                    LicenseWarningBanner(
                        state = uiState.state,
                        daysRemaining = result.daysRemaining,
                        onActivate = { viewModel.showActivationView() },
                        onBuy = { /* Open pricing page */ }
                    )
                }

                // Badge row
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    uiState.validationResult?.let { result ->
                        LicenseBadge(state = uiState.state, daysRemaining = result.daysRemaining)
                    }

                    // Actions for locked state
                    if (!uiState.canScan) {
                        TextButton(onClick = { viewModel.showActivationView() }) {
                            Text("Activate", fontSize = 12.sp)
                        }
                    }
                }

                // Message
                uiState.validationResult?.let { result ->
                    Spacer(modifier = Modifier.height(8.dp))
                    Text(
                        text = result.message,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }
        }
    }

    // Show dialogs for activation/regeneration
    when (uiState.currentView) {
        LicenseView.Activation -> ActivationDialog(viewModel = viewModel)
        LicenseView.Regeneration -> RegenerationDialog(viewModel = viewModel)
        LicenseView.Scanner -> { /* No dialog */ }
    }
}

// ═══════════════════════════════════════════════════════════════════════════════
// Full-screen License Screen (for NavHost route)
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Full-screen license management composable for use as a NavHost destination.
 *
 * Wraps [LicenseStatusCard] in a Scaffold with a top app bar and back navigation,
 * providing a proper full-screen experience rather than rendering the card alone.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun LicenseScreen(
    onNavigateBack: () -> Unit = {},
    viewModel: LicenseViewModel = viewModel()
) {
    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("License") },
                navigationIcon = {
                    IconButton(onClick = onNavigateBack) {
                        Icon(
                            imageVector = Icons.Default.ArrowBack,
                            contentDescription = "Go back"
                        )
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
        ) {
            LicenseStatusCard(viewModel = viewModel)
        }
    }
}

// ═══════════════════════════════════════════════════════════════════════════════
// T8: Licensing Details Dialog
// ═══════════════════════════════════════════════════════════════════════════════

@Composable
private fun LicensingDetailsDialog(
    state: LicenseState,
    daysRemaining: Int,
    onDismiss: () -> Unit,
    onActivate: () -> Unit,
    onBuy: () -> Unit
) {
    val title = when (state) {
        LicenseState.TrialActive -> "Trial Active"
        LicenseState.Licensed -> "Premium Licensed"
        LicenseState.TrialExpired -> "Trial Expired"
        LicenseState.Expired -> "License Expired"
        LicenseState.Unlicensed -> "Unlicensed"
        LicenseState.Invalid -> "Invalid License"
    }

    val stateColor = licenseColor(state)

    AlertDialog(
        onDismissRequest = onDismiss,
        icon = {
            Icon(
                imageVector = Icons.Default.Shield,
                contentDescription = null,
                tint = stateColor,
                modifier = Modifier.size(40.dp)
            )
        },
        title = {
            Text(
                text = title,
                fontWeight = FontWeight.Bold,
                textAlign = TextAlign.Center
            )
        },
        text = {
            Column(
                modifier = Modifier.fillMaxWidth(),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                // Status section
                Surface(
                    shape = RoundedCornerShape(8.dp),
                    color = stateColor.copy(alpha = 0.1f),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(modifier = Modifier.padding(12.dp)) {
                        Text(
                            text = "Status: ${state.displayLabel()}",
                            fontWeight = FontWeight.Bold,
                            color = stateColor,
                            style = MaterialTheme.typography.bodyMedium
                        )
                        Spacer(modifier = Modifier.height(4.dp))
                        Text(
                            text = "Time Remaining: ${daysRemaining} day${if (daysRemaining == 1) "" else "s"}",
                            fontWeight = FontWeight.Medium,
                            color = stateColor,
                            style = MaterialTheme.typography.bodySmall
                        )
                    }
                }

                // Description of features/trial
                Text(
                    text = "Your free trial gives you 100% local, offline phishing and malicious URL protection. No data ever leaves your device.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )

                Spacer(
                    modifier = Modifier
                        .height(1.dp)
                        .fillMaxWidth()
                        .background(MaterialTheme.colorScheme.outlineVariant)
                )

                // How to continue section
                Text(
                    text = "How to continue after 30 days:",
                    fontWeight = FontWeight.Bold,
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurface
                )

                Text(
                    text = "1. Buy a License Key: Get permanent access to premium offline scanning protection.\n\n" +
                           "2. Activate Key: If you have already purchased a key, activate it below.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        },
        confirmButton = {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                // Buy button
                Button(
                    onClick = onBuy,
                    modifier = Modifier.weight(1f),
                    colors = ButtonDefaults.buttonColors(containerColor = stateColor)
                ) {
                    Text("Buy License", fontSize = 12.sp)
                }
                
                // Activate button
                OutlinedButton(
                    onClick = onActivate,
                    modifier = Modifier.weight(1f)
                ) {
                    Text("Activate", fontSize = 12.sp)
                }
            }
        },
        dismissButton = {
            TextButton(
                onClick = onDismiss,
                modifier = Modifier.fillMaxWidth()
            ) {
                Text("Close", color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    )
}
