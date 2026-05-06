/**
 * Per-app screen monitoring configuration screen.
 *
 * AGENT_ANDROID — Sprint 15: Per-app screen monitoring opt-in/opt-out (S15-T4)
 *
 * Displays a list of installed apps with monitoring toggle switches.
 * Supports search/filter, category sections (Recommended, Sensitive, System, Other),
 * and bulk enable/disable operations.
 *
 * # Privacy
 *
 * - Only package names and display names are shown.
 * - No screen content, URLs, or user data is displayed.
 * - Sensitive apps (banking, password managers) are auto-excluded with clear labeling.
 */
package com.phishguard.ui.monitoring

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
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
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Block
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Clear
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Shield
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.phishguard.data.entity.AppMonitoringConfig

/**
 * Main screen for per-app screen monitoring configuration.
 *
 * @param onNavigateBack Callback to navigate back to the previous screen.
 * @param viewModel The ViewModel for this screen.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AppMonitoringScreen(
    onNavigateBack: () -> Unit,
    viewModel: AppMonitoringViewModel = viewModel()
) {
    val uiState by viewModel.uiState.collectAsState()
    val searchQuery by viewModel.searchQuery.collectAsState()
    val isPaused by viewModel.isPaused.collectAsState()
    val errorMessage by viewModel.errorMessage.collectAsState()

    // Show error dialog if there's an error
    if (errorMessage != null) {
        AlertDialog(
            onDismissRequest = { viewModel.clearError() },
            title = { Text("Error") },
            text = { Text(errorMessage!!) },
            confirmButton = {
                TextButton(onClick = { viewModel.clearError() }) {
                    Text("OK")
                }
            }
        )
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Column {
                        Text("App Monitoring")
                        if (!uiState.isLoading) {
                            Text(
                                text = if (isPaused) "Paused" else "${uiState.enabledCount} apps monitored",
                                style = MaterialTheme.typography.bodySmall,
                                color = if (isPaused)
                                    MaterialTheme.colorScheme.error
                                else
                                    MaterialTheme.colorScheme.primary
                            )
                        }
                    }
                },
                navigationIcon = {
                    IconButton(onClick = onNavigateBack) {
                        Icon(Icons.Default.Clear, contentDescription = "Back")
                    }
                },
                actions = {
                    // Pause/Resume button
                    IconButton(onClick = {
                        if (isPaused) viewModel.resumeMonitoring()
                        else viewModel.pauseMonitoring()
                    }) {
                        Icon(
                            if (isPaused) Icons.Default.PlayArrow else Icons.Default.Pause,
                            contentDescription = if (isPaused) "Resume" else "Pause"
                        )
                    }
                    // Refresh button
                    IconButton(onClick = { viewModel.refreshAppList() }) {
                        Icon(Icons.Default.Refresh, contentDescription = "Refresh")
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = MaterialTheme.colorScheme.surface
                )
            )
        }
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
        ) {
            // ── Search bar ─────────────────────────────────────────────────────
            OutlinedTextField(
                value = searchQuery,
                onValueChange = { viewModel.updateSearchQuery(it) },
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 8.dp),
                placeholder = { Text("Search apps...") },
                leadingIcon = {
                    Icon(Icons.Default.Search, contentDescription = "Search")
                },
                trailingIcon = {
                    if (searchQuery.isNotEmpty()) {
                        IconButton(onClick = { viewModel.updateSearchQuery("") }) {
                            Icon(Icons.Default.Clear, contentDescription = "Clear search")
                        }
                    }
                },
                singleLine = true
            )

            // ── Pause banner ───────────────────────────────────────────────────
            AnimatedVisibility(
                visible = isPaused,
                enter = fadeIn(),
                exit = fadeOut()
            ) {
                Card(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 4.dp),
                    colors = CardDefaults.cardColors(
                        containerColor = MaterialTheme.colorScheme.errorContainer
                    )
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(12.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(
                            Icons.Default.Warning,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.error,
                            modifier = Modifier.size(24.dp)
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        Text(
                            text = "Screen monitoring is paused. Tap Resume to continue.",
                            style = MaterialTheme.typography.bodyMedium,
                            modifier = Modifier.weight(1f)
                        )
                        FilledTonalButton(onClick = { viewModel.resumeMonitoring() }) {
                            Text("Resume")
                        }
                    }
                }
            }

            // ── Bulk actions ───────────────────────────────────────────────────
            if (searchQuery.isBlank() && !uiState.isLoading) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 4.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    OutlinedButton(
                        onClick = { viewModel.enableAllNonSensitiveApps() },
                        modifier = Modifier.weight(1f)
                    ) {
                        Icon(Icons.Default.CheckCircle, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(modifier = Modifier.width(4.dp))
                        Text("Enable All", maxLines = 1)
                    }
                    OutlinedButton(
                        onClick = { viewModel.disableAllApps() },
                        modifier = Modifier.weight(1f)
                    ) {
                        Icon(Icons.Default.Block, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(modifier = Modifier.width(4.dp))
                        Text("Disable All", maxLines = 1)
                    }
                }
            }

            // ── Content ────────────────────────────────────────────────────────
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .weight(1f)
            ) {
                when {
                    uiState.isLoading -> {
                        CircularProgressIndicator(
                            modifier = Modifier.align(Alignment.Center)
                        )
                    }
                    uiState.allApps.isEmpty() -> {
                        EmptyState(
                            searchQuery = searchQuery,
                            onRefresh = { viewModel.refreshAppList() }
                        )
                    }
                    else -> {
                        AppListContent(
                            uiState = uiState,
                            searchQuery = searchQuery,
                            isPaused = isPaused,
                            onToggleMonitoring = { pkg, enabled ->
                                viewModel.toggleMonitoring(pkg, enabled)
                            },
                            onToggleBadge = { pkg, enabled ->
                                viewModel.toggleBadgeDisplay(pkg, enabled)
                            }
                        )
                    }
                }
            }
        }
    }
}

/**
 * Content of the app list with categorized sections.
 */
@Composable
private fun AppListContent(
    uiState: AppMonitoringUiState,
    searchQuery: String,
    isPaused: Boolean,
    onToggleMonitoring: (String, Boolean) -> Unit,
    onToggleBadge: (String, Boolean) -> Unit
) {
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = androidx.compose.foundation.layout.PaddingValues(
            start = 16.dp, end = 16.dp, top = 4.dp, bottom = 80.dp
        ),
        verticalArrangement = Arrangement.spacedBy(2.dp)
    ) {
        // If searching, show flat list
        if (searchQuery.isNotBlank()) {
            items(uiState.allApps, key = { it.packageName }) { config ->
                AppMonitoringItem(
                    config = config,
                    isPaused = isPaused,
                    onToggleMonitoring = { enabled -> onToggleMonitoring(config.packageName, enabled) },
                    onToggleBadge = { enabled -> onToggleBadge(config.packageName, enabled) }
                )
            }
            return@LazyColumn
        }

        // ── Recommended Apps section ───────────────────────────────────────────
        if (uiState.recommendedApps.isNotEmpty()) {
            item {
                SectionHeader(
                    title = AppMonitoringConfig.CATEGORY_RECOMMENDED,
                    subtitle = "Messaging, social, and email apps"
                )
            }
            items(uiState.recommendedApps, key = { it.packageName }) { config ->
                AppMonitoringItem(
                    config = config,
                    isPaused = isPaused,
                    onToggleMonitoring = { enabled -> onToggleMonitoring(config.packageName, enabled) },
                    onToggleBadge = { enabled -> onToggleBadge(config.packageName, enabled) }
                )
            }
            item { Spacer(modifier = Modifier.height(8.dp)) }
        }

        // ── Other Apps section ─────────────────────────────────────────────────
        if (uiState.otherApps.isNotEmpty()) {
            item {
                SectionHeader(
                    title = AppMonitoringConfig.CATEGORY_OTHER,
                    subtitle = "${uiState.otherApps.size} app${if (uiState.otherApps.size != 1) "s" else ""}"
                )
            }
            items(uiState.otherApps, key = { it.packageName }) { config ->
                AppMonitoringItem(
                    config = config,
                    isPaused = isPaused,
                    onToggleMonitoring = { enabled -> onToggleMonitoring(config.packageName, enabled) },
                    onToggleBadge = { enabled -> onToggleBadge(config.packageName, enabled) }
                )
            }
            item { Spacer(modifier = Modifier.height(8.dp)) }
        }

        // ── Sensitive Apps section ─────────────────────────────────────────────
        if (uiState.sensitiveApps.isNotEmpty()) {
            item {
                SectionHeader(
                    title = AppMonitoringConfig.CATEGORY_SENSITIVE,
                    subtitle = "Auto-excluded — banking, payment, password managers"
                )
            }
            items(uiState.sensitiveApps, key = { it.packageName }) { config ->
                AppMonitoringItem(
                    config = config,
                    isPaused = isPaused,
                    onToggleMonitoring = { enabled -> onToggleMonitoring(config.packageName, enabled) },
                    onToggleBadge = { enabled -> onToggleBadge(config.packageName, enabled) }
                )
            }
            item { Spacer(modifier = Modifier.height(8.dp)) }
        }

        // ── System Apps section ────────────────────────────────────────────────
        if (uiState.systemApps.isNotEmpty()) {
            item {
                SectionHeader(
                    title = AppMonitoringConfig.CATEGORY_SYSTEM,
                    subtitle = "${uiState.systemApps.size} app${if (uiState.systemApps.size != 1) "s" else ""}"
                )
            }
            items(uiState.systemApps, key = { it.packageName }) { config ->
                AppMonitoringItem(
                    config = config,
                    isPaused = isPaused,
                    onToggleMonitoring = { enabled -> onToggleMonitoring(config.packageName, enabled) },
                    onToggleBadge = { enabled -> onToggleBadge(config.packageName, enabled) }
                )
            }
        }

        // ── Footer ─────────────────────────────────────────────────────────────
        item {
            Spacer(modifier = Modifier.height(16.dp))
            Card(
                modifier = Modifier.fillMaxWidth(),
                colors = CardDefaults.cardColors(
                    containerColor = MaterialTheme.colorScheme.surfaceVariant
                )
            ) {
                Column(modifier = Modifier.padding(12.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(
                            Icons.Default.Info,
                            contentDescription = null,
                            modifier = Modifier.size(16.dp),
                            tint = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        Text(
                            text = "About App Monitoring",
                            style = MaterialTheme.typography.titleSmall,
                            fontWeight = FontWeight.SemiBold
                        )
                    }
                    Spacer(modifier = Modifier.height(4.dp))
                    Text(
                        text = "PhishGuard monitors screen content in selected apps to detect " +
                                "phishing URLs. Only URLs are extracted — no messages or personal " +
                                "data are read. Banking and password manager apps are automatically " +
                                "excluded for your privacy.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }
            Spacer(modifier = Modifier.height(16.dp))
        }
    }
}

/**
 * Section header for app categories.
 */
@Composable
private fun SectionHeader(
    title: String,
    subtitle: String
) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 8.dp, horizontal = 4.dp)
    ) {
        Text(
            text = title,
            style = MaterialTheme.typography.titleSmall,
            fontWeight = FontWeight.Bold,
            color = MaterialTheme.colorScheme.primary
        )
        Text(
            text = subtitle,
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )
    }
}

/**
 * Individual app monitoring configuration item.
 */
@Composable
private fun AppMonitoringItem(
    config: AppMonitoringConfig,
    isPaused: Boolean,
    onToggleMonitoring: (Boolean) -> Unit,
    onToggleBadge: (Boolean) -> Unit
) {
    var showDetails by remember { mutableStateOf(false) }

    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(
            containerColor = when {
                config.isSensitiveApp -> MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f)
                config.monitoringEnabled -> MaterialTheme.colorScheme.surface
                else -> MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.3f)
            }
        ),
        onClick = { showDetails = !showDetails }
    ) {
        Column(modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically
            ) {
                // App icon placeholder (shield icon)
                Icon(
                    imageVector = when {
                        config.isSensitiveApp -> Icons.Default.Block
                        config.monitoringEnabled -> Icons.Default.Shield
                        else -> Icons.Default.Shield
                    },
                    contentDescription = null,
                    tint = when {
                        config.isSensitiveApp -> MaterialTheme.colorScheme.error
                        config.monitoringEnabled -> MaterialTheme.colorScheme.primary
                        else -> MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.5f)
                    },
                    modifier = Modifier.size(24.dp)
                )

                Spacer(modifier = Modifier.width(12.dp))

                // App name and package
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = config.appDisplayName.ifEmpty { config.packageName },
                        style = MaterialTheme.typography.bodyLarge,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    Text(
                        text = config.packageName,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }

                // Status badges
                Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    if (config.isSensitiveApp) {
                        Card(
                            colors = CardDefaults.cardColors(
                                containerColor = MaterialTheme.colorScheme.errorContainer
                            )
                        ) {
                            Text(
                                text = "Excluded",
                                style = MaterialTheme.typography.labelSmall,
                                modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp),
                                color = MaterialTheme.colorScheme.onErrorContainer
                            )
                        }
                    }
                    if (config.isRecommended) {
                        Card(
                            colors = CardDefaults.cardColors(
                                containerColor = MaterialTheme.colorScheme.primaryContainer
                            )
                        ) {
                            Text(
                                text = "Recommended",
                                style = MaterialTheme.typography.labelSmall,
                                modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp),
                                color = MaterialTheme.colorScheme.onPrimaryContainer
                            )
                        }
                    }
                }

                // Monitoring toggle
                Switch(
                    checked = config.monitoringEnabled && !config.isSensitiveApp,
                    onCheckedChange = { enabled ->
                        if (!config.isSensitiveApp) {
                            onToggleMonitoring(enabled)
                        }
                    },
                    enabled = !isPaused && !config.isSensitiveApp
                )
            }

            // ── Expandable details ─────────────────────────────────────────────
            AnimatedVisibility(visible = showDetails) {
                Column(modifier = Modifier.padding(top = 8.dp, start = 36.dp)) {
                    // Badge display toggle
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = "Show threat badges",
                            style = MaterialTheme.typography.bodyMedium,
                            modifier = Modifier.weight(1f)
                        )
                        Switch(
                            checked = config.badgeDisplayEnabled,
                            onCheckedChange = { onToggleBadge(it) },
                            enabled = !isPaused && config.monitoringEnabled && !config.isSensitiveApp
                        )
                    }

                    if (config.lastScanTimestamp > 0L) {
                        Text(
                            text = "Last scan: ${formatTimestamp(config.lastScanTimestamp)}",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }

                    if (config.isSensitiveApp) {
                        Spacer(modifier = Modifier.height(4.dp))
                        Text(
                            text = "This app is auto-excluded from monitoring for your privacy. " +
                                    "You can enable monitoring manually if you wish.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.error
                        )
                    }
                }
            }
        }
    }
}

/**
 * Empty state when no apps match the search or no apps are installed.
 */
@Composable
private fun EmptyState(
    searchQuery: String,
    onRefresh: () -> Unit
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(32.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center
    ) {
        Icon(
            Icons.Default.Search,
            contentDescription = null,
            modifier = Modifier.size(64.dp),
            tint = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.5f)
        )
        Spacer(modifier = Modifier.height(16.dp))
        Text(
            text = if (searchQuery.isNotBlank()) "No apps matching \"$searchQuery\""
            else "No apps found",
            style = MaterialTheme.typography.titleMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )
        Spacer(modifier = Modifier.height(8.dp))
        Text(
            text = if (searchQuery.isNotBlank()) "Try a different search term"
            else "Tap Refresh to scan for installed apps",
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )
        Spacer(modifier = Modifier.height(16.dp))
        Button(onClick = onRefresh) {
            Icon(Icons.Default.Refresh, contentDescription = null)
            Spacer(modifier = Modifier.width(8.dp))
            Text("Refresh")
        }
    }
}

/**
 * Format a timestamp for display.
 */
private fun formatTimestamp(timestamp: Long): String {
    if (timestamp <= 0L) return "Never"
    val now = System.currentTimeMillis()
    val diff = now - timestamp
    return when {
        diff < 60_000L -> "Just now"
        diff < 3_600_000L -> "${diff / 60_000L}m ago"
        diff < 86_400_000L -> "${diff / 3_600_000L}h ago"
        diff < 604_800_000L -> "${diff / 86_400_000L}d ago"
        else -> {
            val sdf = java.text.SimpleDateFormat("MMM dd, yyyy", java.util.Locale.getDefault())
            sdf.format(java.util.Date(timestamp))
        }
    }
}
