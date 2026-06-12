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
import androidx.compose.material.icons.filled.CheckCircle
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
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.runtime.Composable
import androidx.compose.foundation.Image
import androidx.compose.ui.res.painterResource
import androidx.compose.foundation.layout.offset
import com.phishguard.R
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
import androidx.compose.ui.unit.sp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.phishguard.data.entity.ScanHistoryEntity
import com.phishguard.scanner.ScannerService
import com.phishguard.ui.theme.RiskCritical
import com.phishguard.ui.theme.RiskHigh
import com.phishguard.ui.theme.RiskMedium
import com.phishguard.ui.theme.RiskSafe
import com.phishguard.ui.theme.NeonBlue
import com.phishguard.ui.theme.neonGlow
import com.phishguard.ui.theme.glassmorphicBorder
import com.phishguard.ui.components.HeuristicGauge
import com.phishguard.ui.components.LiveWaveformGraph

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

    LaunchedEffect(uiState.lastScanHistoryId) {
        uiState.lastScanHistoryId?.let { scanId ->
            viewModel.onNavigatedToResult()
            onNavigateToResult(scanId)
        }
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Column {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Image(
                                painter = painterResource(id = R.drawable.phishtra_logo_transparent),
                                contentDescription = null,
                                modifier = Modifier.size(34.dp)
                            )
                            Spacer(modifier = Modifier.width(10.dp))
                            Column {
                                Text(
                                    "PHISHTRA",
                                    fontWeight = FontWeight.ExtraBold,
                                    fontSize = 24.sp,
                                    color = Color.White,
                                    letterSpacing = 1.5.sp,
                                    modifier = Modifier.offset(y = (-2).dp)
                                )
                                Text(
                                    "PROACTIVE SHIELD",
                                    fontSize = 9.sp,
                                    color = Color.Gray,
                                    letterSpacing = 2.sp,
                                    fontWeight = FontWeight.Bold,
                                    modifier = Modifier.offset(y = (-4).dp)
                                )
                            }
                        }
                    }
                },
                actions = {
                    val licenseInfo = com.phishguard.license.LocalLicenseGateInfo.current
                    if (licenseInfo.daysRemaining > 0 || licenseInfo.state == com.phishguard.license.LicenseState.Licensed) {
                        com.phishguard.license.LicenseBadge(
                            state = licenseInfo.state,
                            daysRemaining = licenseInfo.daysRemaining,
                            onClick = licenseInfo.onBadgeClick
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                    }
                    IconButton(
                        onClick = onNavigateToHistory,
                        modifier = Modifier
                            .padding(end = 4.dp)
                            .size(36.dp)
                            .border(1.dp, Color(0xFF263238), RoundedCornerShape(8.dp))
                    ) {
                        Icon(Icons.Default.History, contentDescription = "History", tint = Color.LightGray, modifier = Modifier.size(18.dp))
                    }
                    Spacer(modifier = Modifier.width(4.dp))
                    IconButton(
                        onClick = onNavigateToSettings,
                        modifier = Modifier
                            .size(36.dp)
                            .border(1.dp, Color(0xFF263238), RoundedCornerShape(8.dp))
                    ) {
                        Icon(Icons.Default.Settings, contentDescription = "Settings", tint = Color.LightGray, modifier = Modifier.size(18.dp))
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = MaterialTheme.colorScheme.background
                )
            )
        }
    ) { paddingValues ->
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(paddingValues),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            // ── Top Row Metrics (Network, Threat, System Usage) ──────────────
            item {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Card(
                        modifier = Modifier
                            .weight(1f)
                            .glassmorphicBorder(),
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
                    ) {
                        Column(modifier = Modifier.padding(10.dp)) {
                            Text("NET TRAFFIC", fontSize = 8.sp, fontWeight = FontWeight.Bold, color = Color.Gray)
                            Text("%.1f Mbps".format(uiState.netTrafficMbps), fontSize = 12.sp, fontWeight = FontWeight.Bold, color = Color.White)
                            Spacer(modifier = Modifier.height(4.dp))
                            Box(modifier = Modifier.height(24.dp)) {
                                LiveWaveformGraph(
                                    dataPoints = uiState.netTrafficHistory,
                                    lineColor = NeonBlue,
                                    fillColor = NeonBlue.copy(alpha = 0.1f)
                                )
                            }
                        }
                    }

                    Card(
                        modifier = Modifier
                            .weight(1f)
                            .glassmorphicBorder(),
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
                    ) {
                        Column(modifier = Modifier.padding(10.dp)) {
                            Text("THREAT LOG", fontSize = 8.sp, fontWeight = FontWeight.Bold, color = Color.Gray)
                            val hasThreats = uiState.activeThreats > 0
                            Text(
                                text = "${uiState.activeThreats} ACTIVE",
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Bold,
                                color = if (hasThreats) RiskCritical else RiskSafe
                            )
                            Spacer(modifier = Modifier.height(4.dp))
                            Box(modifier = Modifier.height(24.dp)) {
                                LiveWaveformGraph(
                                    dataPoints = uiState.threatLogHistory,
                                    lineColor = if (hasThreats) RiskCritical else RiskSafe,
                                    fillColor = (if (hasThreats) RiskCritical else RiskSafe).copy(alpha = 0.1f)
                                )
                            }
                        }
                    }

                    Card(
                        modifier = Modifier
                            .weight(1f)
                            .glassmorphicBorder(),
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
                    ) {
                        Column(modifier = Modifier.padding(10.dp)) {
                            Text("SYS USAGE", fontSize = 8.sp, fontWeight = FontWeight.Bold, color = Color.Gray)
                            Text("%.1f%% CPU".format(uiState.sysCpuUsage), fontSize = 12.sp, fontWeight = FontWeight.Bold, color = NeonBlue)
                            Spacer(modifier = Modifier.height(4.dp))
                            Box(modifier = Modifier.height(24.dp)) {
                                LiveWaveformGraph(
                                    dataPoints = uiState.sysCpuHistory,
                                    lineColor = NeonBlue,
                                    fillColor = NeonBlue.copy(alpha = 0.1f)
                                )
                            }
                        }
                    }
                }
            }

            // ── Premium Dashboard Overview (Real-time Spectrum) ─────────────
            item {
                Card(
                    modifier = Modifier
                        .fillMaxWidth()
                        .neonGlow(NeonBlue.copy(alpha = 0.1f))
                        .glassmorphicBorder(),
                    colors = CardDefaults.cardColors(
                        containerColor = MaterialTheme.colorScheme.surface
                    )
                ) {
                    Column(modifier = Modifier.padding(16.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                text = "DATA FLOW REAL-TIME SPECTRUM",
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Bold,
                                color = Color.Gray
                            )
                            Surface(
                                shape = RoundedCornerShape(50),
                                color = RiskSafe.copy(alpha = 0.15f)
                            ) {
                                Text(
                                    text = "SHIELD ACTIVE",
                                    fontSize = 10.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = RiskSafe,
                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp)
                                )
                            }
                        }

                        Spacer(modifier = Modifier.height(8.dp))

                        // Waveform Graph representing scanned threats / traffic patterns
                        LiveWaveformGraph(
                            dataPoints = uiState.realTimeSpectrum,
                            lineColor = NeonBlue,
                            fillColor = NeonBlue
                        )
                    }
                }
            }

            // ── Gauges Side by Side ──────────────────────────────────────────
            item {
                val entropyVal = uiState.entropyValue
                val entropyStatusText = when {
                    entropyVal > 4.5f -> "HIGH RANDOMNESS"
                    entropyVal > 3.0f -> "MODERATE COMPLEXITY"
                    entropyVal > 0.1f -> "LOW ENTROPY"
                    else -> "NO SCAN RESULT"
                }
                val entropyStatusColor = when {
                    entropyVal > 4.5f -> RiskCritical
                    entropyVal > 3.0f -> RiskHigh
                    entropyVal > 2.0f -> RiskMedium
                    entropyVal > 0.1f -> RiskSafe
                    else -> Color.Gray
                }

                val similarityVal = uiState.similarityValue
                val similarityStatusText = when {
                    similarityVal > 80f -> "HIGH SPOOF RISK"
                    similarityVal > 50f -> "SUSPICIOUS SIMILARITY"
                    similarityVal > 15f -> "LOW SIMILARITY"
                    similarityVal > 0.1f -> "NO BRAND MATCH"
                    else -> "NO SCAN RESULT"
                }
                val similarityStatusColor = when {
                    similarityVal > 80f -> RiskCritical
                    similarityVal > 50f -> RiskHigh
                    similarityVal > 15f -> RiskSafe
                    else -> Color.Gray
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    Card(
                        modifier = Modifier
                            .weight(1f)
                            .glassmorphicBorder(),
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
                    ) {
                        HeuristicGauge(
                            value = entropyVal,
                            maxValue = 8f,
                            title = "MATHEMATICAL ENTROPY",
                            statusText = entropyStatusText,
                            statusColor = entropyStatusColor
                        )
                    }

                    Card(
                        modifier = Modifier
                            .weight(1f)
                            .glassmorphicBorder(),
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
                    ) {
                        HeuristicGauge(
                            value = similarityVal,
                            maxValue = 100f,
                            title = "CREDENTIAL SIMILARITY",
                            statusText = similarityStatusText,
                            statusColor = similarityStatusColor,
                            unitText = "%"
                        )
                    }
                }
            }

            // ── System Threat Overview Progress ──────────────────────────────
            item {
                Card(
                    modifier = Modifier
                        .fillMaxWidth()
                        .glassmorphicBorder(),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
                ) {
                    Column(modifier = Modifier.padding(16.dp)) {
                        Text(
                            text = "SYSTEM THREAT OVERVIEW",
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold,
                            color = Color.Gray
                        )
                        Spacer(modifier = Modifier.height(10.dp))
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            val threatColor = when (uiState.systemThreatLevel) {
                                "CRITICAL" -> RiskCritical
                                "HIGH" -> RiskHigh
                                "MEDIUM" -> RiskMedium
                                else -> RiskSafe
                            }
                            Text(
                                text = "Threat Level: ${uiState.systemThreatLevel}",
                                fontSize = 14.sp,
                                fontWeight = FontWeight.Bold,
                                color = threatColor,
                                modifier = Modifier.weight(1f)
                            )
                            Text(
                                text = "%.1f%% Critical".format(uiState.systemThreatProgress * 100),
                                fontSize = 12.sp,
                                color = Color.LightGray
                            )
                        }
                        Spacer(modifier = Modifier.height(6.dp))
                        val progressColor = when (uiState.systemThreatLevel) {
                            "CRITICAL" -> RiskCritical
                            "HIGH" -> RiskHigh
                            "MEDIUM" -> RiskMedium
                            else -> RiskSafe
                        }
                        LinearProgressIndicator(
                            progress = uiState.systemThreatProgress,
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(6.dp),
                            color = progressColor,
                            trackColor = Color(0xFF263238)
                        )
                    }
                }
            }

            // ── Active Background Security Processes ────────────────────────
            item {
                Card(
                    modifier = Modifier
                        .fillMaxWidth()
                        .glassmorphicBorder(),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
                ) {
                    Column(modifier = Modifier.padding(16.dp)) {
                        Text(
                            text = "ACTIVE SECURITY PROCESSES",
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold,
                            color = Color.Gray,
                            modifier = Modifier.padding(bottom = 12.dp)
                        )

                        val processes = listOf(
                            Pair("VPN Packet Forwarder", "ACTIVE"),
                            Pair("Notification Interceptor", "ACTIVE"),
                            Pair("Screen Monitor Service", "ACTIVE"),
                            Pair("Rust Heuristic Engine", "STANDBY")
                        )

                        processes.forEach { (name, status) ->
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(vertical = 6.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Icon(
                                        imageVector = Icons.Default.CheckCircle,
                                        contentDescription = null,
                                        tint = if (status == "ACTIVE") RiskSafe else NeonBlue,
                                        modifier = Modifier.size(16.dp)
                                    )
                                    Spacer(modifier = Modifier.width(8.dp))
                                    Text(name, fontSize = 13.sp, color = Color.White, fontWeight = FontWeight.Medium)
                                }
                                Text(
                                    status,
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = if (status == "ACTIVE") RiskSafe else NeonBlue
                                )
                            }
                        }
                    }
                }
            }

            // ── URL Manual Scanner ──────────────────────────────────────────
            item {
                Card(
                    modifier = Modifier
                        .fillMaxWidth()
                        .glassmorphicBorder(),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
                ) {
                    Column(modifier = Modifier.padding(16.dp)) {
                        Text(
                            text = "OFFLINE URL INJECTOR",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold,
                            color = Color.Gray,
                            modifier = Modifier.padding(bottom = 12.dp)
                        )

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
                            label = { Text("Enter target URL for manual scanning") },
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
                                        Icon(Icons.Default.Clear, contentDescription = "Clear input", tint = Color.LightGray)
                                    }
                                }
                            }
                        )

                        Spacer(modifier = Modifier.height(12.dp))

                        Button(
                            onClick = { viewModel.onScanClicked() },
                            modifier = Modifier.fillMaxWidth(),
                            enabled = uiState.urlInput.isNotBlank()
                                    && uiState.validationError == null
                                    && !uiState.isScanning,
                            colors = ButtonDefaults.buttonColors(
                                containerColor = NeonBlue,
                                contentColor = Color.Black
                            )
                        ) {
                            if (uiState.isScanning) {
                                CircularProgressIndicator(
                                    modifier = Modifier.size(20.dp),
                                    strokeWidth = 2.dp,
                                    color = Color.Black
                                )
                                Spacer(modifier = Modifier.width(8.dp))
                                Text("SCANNERS WORKING...", fontWeight = FontWeight.Bold)
                            } else {
                                Icon(Icons.Default.QrCodeScanner, contentDescription = null)
                                Spacer(modifier = Modifier.width(8.dp))
                                Text("RUN OFFLINE CHECK", fontWeight = FontWeight.Bold)
                            }
                        }

                        Spacer(modifier = Modifier.height(8.dp))

                        Text(
                            text = "Scanning is 100% local — zero data is uploaded to cloud servers.",
                            style = MaterialTheme.typography.labelSmall,
                            color = Color.Gray,
                            textAlign = TextAlign.Center,
                            modifier = Modifier.fillMaxWidth()
                        )
                    }
                }
            }

            // ── Scan Result ─────────────────────────────────────────────────
            item {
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
            }

            // ── Recent History or Empty State ───────────────────────────────
            if (uiState.recentHistory.isNotEmpty()) {
                item {
                    Text(
                        text = "RECENT INJECTIONS LOG",
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Bold,
                        color = Color.Gray,
                        modifier = Modifier.padding(top = 8.dp)
                    )
                }
                items(uiState.recentHistory, key = { it.id }) { entry ->
                    HistoryItem(
                        entry = entry,
                        onClick = { onNavigateToResult(entry.id) }
                    )
                }
            } else if (uiState.scanResult == null && uiState.scanError == null) {
                item {
                    EmptyScannerState()
                }
            }
        }
    }
}

@Composable
private fun EmptyScannerState() {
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
            .height(200.dp),
        contentAlignment = Alignment.Center
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Icon(
                imageVector = Icons.Default.Shield,
                contentDescription = null,
                modifier = Modifier
                    .size(64.dp)
                    .scale(scale),
                tint = NeonBlue.copy(alpha = iconAlpha)
            )
            Spacer(modifier = Modifier.height(16.dp))
            Text(
                text = "Secure Sandbox Ready",
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.SemiBold,
                color = Color.LightGray
            )
            Spacer(modifier = Modifier.height(8.dp))
            Text(
                text = "Enter a URL above to perform a local vulnerability check.",
                style = MaterialTheme.typography.bodyMedium,
                color = Color.Gray,
                textAlign = TextAlign.Center
            )
        }
    }
}

@Composable
private fun ErrorCard(
    error: String,
    onRetry: () -> Unit
) {
    Card(
        modifier = Modifier
            .fillMaxWidth()
            .glassmorphicBorder(colors = listOf(RiskCritical.copy(alpha = 0.3f), RiskCritical.copy(alpha = 0.05f))),
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.surface
        )
    ) {
        Column(modifier = Modifier.padding(16.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(
                    imageVector = Icons.Default.Info,
                    contentDescription = null,
                    tint = RiskCritical,
                    modifier = Modifier.size(24.dp)
                )
                Spacer(modifier = Modifier.width(8.dp))
                Text(
                    text = "Scan Failed",
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold,
                    color = RiskCritical
                )
            }
            Spacer(modifier = Modifier.height(8.dp))
            Text(
                text = error,
                style = MaterialTheme.typography.bodySmall,
                color = Color.LightGray
            )
            Spacer(modifier = Modifier.height(12.dp))
            OutlinedButton(
                onClick = onRetry,
                modifier = Modifier.fillMaxWidth(),
                colors = ButtonDefaults.outlinedButtonColors(contentColor = NeonBlue)
            ) {
                Icon(
                    imageVector = Icons.Default.Refresh,
                    contentDescription = null,
                    modifier = Modifier.size(18.dp)
                )
                Spacer(modifier = Modifier.width(8.dp))
                Text("Retry Check")
            }
        }
    }
}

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

    Card(
        modifier = Modifier
            .fillMaxWidth()
            .neonGlow(riskColor.copy(alpha = 0.15f))
            .glassmorphicBorder(colors = listOf(riskColor.copy(alpha = 0.4f), riskColor.copy(alpha = 0.05f))),
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.surface
        )
    ) {
        Column(modifier = Modifier.padding(16.dp)) {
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
                        text = result.riskLevel.uppercase(),
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold,
                        color = riskColor
                    )
                    Text(
                        text = result.domain,
                        style = MaterialTheme.typography.bodySmall,
                        color = Color.Gray,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
            }

            Spacer(modifier = Modifier.height(8.dp))

            Text(
                text = result.explanationSummary,
                style = MaterialTheme.typography.bodyMedium,
                color = Color.LightGray,
                maxLines = 3,
                overflow = TextOverflow.Ellipsis
            )

            if (result.ruleMatchCount > 0) {
                Spacer(modifier = Modifier.height(4.dp))
                Text(
                    text = "${result.ruleMatchCount} heuristics signal(s) flagged",
                    style = MaterialTheme.typography.bodySmall,
                    color = Color.Gray
                )
            }

            Spacer(modifier = Modifier.height(8.dp))
            ScanDurationPill(durationMs = result.scanDurationMs)

            Spacer(modifier = Modifier.height(12.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                OutlinedButton(
                    onClick = onViewDetails,
                    modifier = Modifier.weight(1f),
                    colors = ButtonDefaults.outlinedButtonColors(contentColor = NeonBlue)
                ) {
                    Icon(
                        imageVector = Icons.Default.Visibility,
                        contentDescription = null,
                        modifier = Modifier.size(16.dp)
                    )
                    Spacer(modifier = Modifier.width(4.dp))
                    Text("Details", style = MaterialTheme.typography.labelMedium)
                }

                OutlinedButton(
                    onClick = onAllowDomain,
                    modifier = Modifier.weight(1f),
                    colors = ButtonDefaults.outlinedButtonColors(
                        contentColor = RiskSafe
                    )
                ) {
                    Text("Allow", style = MaterialTheme.typography.labelMedium)
                }

                Button(
                    onClick = onBlockDomain,
                    modifier = Modifier.weight(1f),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = RiskCritical,
                        contentColor = Color.Black
                    )
                ) {
                    Text("Block", style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.Bold)
                }
            }
        }
    }
}

@Composable
private fun ScanDurationPill(durationMs: Long) {
    Surface(
        shape = RoundedCornerShape(50),
        color = MaterialTheme.colorScheme.surfaceVariant,
        contentColor = Color.LightGray
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(4.dp)
        ) {
            Icon(
                imageVector = Icons.Default.AccessTime,
                contentDescription = null,
                modifier = Modifier.size(12.dp),
                tint = NeonBlue
            )
            Text(
                text = "${durationMs}ms check duration",
                style = MaterialTheme.typography.labelSmall
            )
        }
    }
}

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

    val relativeTime = DateUtils.getRelativeTimeSpanString(
        entry.scannedAt,
        System.currentTimeMillis(),
        DateUtils.MINUTE_IN_MILLIS,
        DateUtils.FORMAT_ABBREV_RELATIVE
    ).toString()

    Card(
        onClick = onClick,
        modifier = modifier.fillMaxWidth().glassmorphicBorder(borderRadius = 8.dp),
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.surface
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
                    color = Color.White,
                    fontWeight = FontWeight.Medium,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                Text(
                    text = relativeTime,
                    style = MaterialTheme.typography.labelSmall,
                    color = Color.Gray
                )
            }
            Text(
                text = entry.riskLevel.uppercase(),
                style = MaterialTheme.typography.labelMedium,
                color = riskColor,
                fontWeight = FontWeight.Bold
            )
        }
    }
}
