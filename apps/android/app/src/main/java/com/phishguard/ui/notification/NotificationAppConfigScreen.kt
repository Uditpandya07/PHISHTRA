/**
 * Per-app notification scanning configuration screen.
 *
 * AGENT_ANDROID — Sprint 16: Per-app notification scanning configuration (S16-T4)
 *
 * Displays a list of installed apps with notification scanning toggle switches.
 * Supports search/filter, category sections (Recommended, System, Other),
 * and bulk enable/disable operations.
 *
 * Each app has three configurable settings:
 * - Scanning enabled/disabled: whether URLs in notifications are scanned
 * - Warning notifications enabled/disabled: whether warning notifications are posted
 * - Block before open enabled/disabled: whether phishing URLs are blocked before opening
 *
 * # Privacy
 *
 * - Only package names and display names are shown.
 * - No notification content, URLs, or user data is displayed.
 * - Disabling scanning for an app means its notifications are never inspected.
 */
package com.phishguard.ui.notification

import androidx.compose.animation.AnimatedVisibility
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
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.NotificationsOff
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Shield
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.VisibilityOff
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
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
import com.phishguard.data.entity.NotificationAppConfig

/**
 * Main screen for per-app notification scanning configuration.
 *
 * @param onNavigateBack Callback to navigate back to the previous screen.
 * @param viewModel The ViewModel for this screen.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NotificationAppConfigScreen(
    onNavigateBack: () -> Unit,
    viewModel: NotificationAppConfigViewModel = viewModel()
) {
    val uiState by viewModel.uiState.collectAsState()
    val searchQuery by viewModel.searchQuery.collectAsState()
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
                        Text("Notification Scanning")
                        if (!uiState.isLoading) {
                            Text(
                                text = "${uiState.enabledCount} apps monitored",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.primary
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

            // ── Info banner ────────────────────────────────────────────────────
            Card(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 4.dp),
                colors = CardDefaults.cardColors(
                    containerColor = MaterialTheme.colorScheme.tertiaryContainer
                )
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(
                        Icons.Default.Info,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.onTertiaryContainer,
                        modifier = Modifier.size(24.dp)
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Text(
                        text = "Disabling scanning for an app means PhishGuard cannot detect " +
                                "phishing URLs in that app's notifications.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onTertiaryContainer,
                        modifier = Modifier.weight(1f)
                    )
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
                        onClick = { viewModel.enableAllNonSystemApps() },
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
                            onToggleScanning = { pkg, enabled ->
                                viewModel.toggleScanning(pkg, enabled)
                            },
                            onToggleWarningNotifications = { pkg, enabled ->
                                viewModel.toggleWarningNotifications(pkg, enabled)
                            },
                            onToggleBlockBeforeOpen = { pkg, enabled ->
                                viewModel.toggleBlockBeforeOpen(pkg, enabled)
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
    uiState: NotificationAppConfigUiState,
    searchQuery: String,
    onToggleScanning: (String, Boolean) -> Unit,
    onToggleWarningNotifications: (String, Boolean) -> Unit,
    onToggleBlockBeforeOpen: (String, Boolean) -> Unit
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
                NotificationAppItem(
                    config = config,
                    onToggleScanning = { enabled -> onToggleScanning(config.packageName, enabled) },
                    onToggleWarningNotifications = { enabled -> onToggleWarningNotifications(config.packageName, enabled) },
                    onToggleBlockBeforeOpen = { enabled -> onToggleBlockBeforeOpen(config.packageName, enabled) }
                )
            }
            return@LazyColumn
        }

        // ── Recommended Apps section ───────────────────────────────────────────
        if (uiState.recommendedApps.isNotEmpty()) {
            item {
                SectionHeader(
                    title = NotificationAppConfig.CATEGORY_RECOMMENDED,
                    subtitle = "Messaging, social, and email apps"
                )
            }
            items(uiState.recommendedApps, key = { it.packageName }) { config ->
                NotificationAppItem(
                    config = config,
                    onToggleScanning = { enabled -> onToggleScanning(config.packageName, enabled) },
                    onToggleWarningNotifications = { enabled -> onToggleWarningNotifications(config.packageName, enabled) },
                    onToggleBlockBeforeOpen = { enabled -> onToggleBlockBeforeOpen(config.packageName, enabled) }
                )
            }
            item { Spacer(modifier = Modifier.height(8.dp)) }
        }

        // ── Other Apps section ─────────────────────────────────────────────────
        if (uiState.otherApps.isNotEmpty()) {
            item {
                SectionHeader(
                    title = NotificationAppConfig.CATEGORY_OTHER,
                    subtitle = "${uiState.otherApps.size} app${if (uiState.otherApps.size != 1) "s" else ""}"
                )
            }
            items(uiState.otherApps, key = { it.packageName }) { config ->
                NotificationAppItem(
                    config = config,
                    onToggleScanning = { enabled -> onToggleScanning(config.packageName, enabled) },
                    onToggleWarningNotifications = { enabled -> onToggleWarningNotifications(config.packageName, enabled) },
                    onToggleBlockBeforeOpen = { enabled -> onToggleBlockBeforeOpen(config.packageName, enabled) }
                )
            }
            item { Spacer(modifier = Modifier.height(8.dp)) }
        }

        // ── System Apps section ────────────────────────────────────────────────
        if (uiState.systemApps.isNotEmpty()) {
            item {
                SectionHeader(
                    title = NotificationAppConfig.CATEGORY_SYSTEM,
                    subtitle = "${uiState.systemApps.size} app${if (uiState.systemApps.size != 1) "s" else ""}"
                )
            }
            items(uiState.systemApps, key = { it.packageName }) { config ->
                NotificationAppItem(
                    config = config,
                    onToggleScanning = { enabled -> onToggleScanning(config.packageName, enabled) },
                    onToggleWarningNotifications = { enabled -> onToggleWarningNotifications(config.packageName, enabled) },
                    onToggleBlockBeforeOpen = { enabled -> onToggleBlockBeforeOpen(config.packageName, enabled) }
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
                            text = "About Notification Scanning",
                            style = MaterialTheme.typography.titleSmall,
                            fontWeight = FontWeight.SemiBold
                        )
                    }
                    Spacer(modifier = Modifier.height(4.dp))
                    Text(
                        text = "PhishGuard scans URLs in notifications from selected apps to detect " +
                                "phishing links before you tap them. Only URLs are extracted — no message " +
                                "content is stored or sent anywhere. You can disable scanning for any app " +
                                "at any time.",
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
 * Individual app notification scanning configuration item.
 *
 * Shows the app name, package name, and three toggle switches:
 * - Scanning: whether URLs in notifications are scanned
 * - Warning notifications: whether warning notifications are posted
 * - Block before open: whether phishing URLs are blocked before opening
 */
@Composable
private fun NotificationAppItem(
    config: NotificationAppConfig,
    onToggleScanning: (Boolean) -> Unit,
    onToggleWarningNotifications: (Boolean) -> Unit,
    onToggleBlockBeforeOpen: (Boolean) -> Unit
) {
    var showDetails by remember { mutableStateOf(false) }

    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(
            containerColor = when {
                config.scanningEnabled -> MaterialTheme.colorScheme.surface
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
                    imageVector = if (config.scanningEnabled) Icons.Default.Shield else Icons.Default.Shield,
                    contentDescription = null,
                    tint = if (config.scanningEnabled)
                        MaterialTheme.colorScheme.primary
                    else
                        MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.5f),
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

                // Scanning toggle
                Switch(
                    checked = config.scanningEnabled,
                    onCheckedChange = { onToggleScanning(it) }
                )
            }

            // ── Expandable details ─────────────────────────────────────────────
            AnimatedVisibility(visible = showDetails) {
                Column(modifier = Modifier.padding(top = 8.dp, start = 36.dp)) {
                    // Warning notifications toggle
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(
                            if (config.warningNotificationsEnabled)
                                Icons.Default.Notifications
                            else
                                Icons.Default.NotificationsOff,
                            contentDescription = null,
                            modifier = Modifier.size(20.dp),
                            tint = if (config.warningNotificationsEnabled)
                                MaterialTheme.colorScheme.primary
                            else
                                MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        Text(
                            text = "Warning notifications",
                            style = MaterialTheme.typography.bodyMedium,
                            modifier = Modifier.weight(1f)
                        )
                        Switch(
                            checked = config.warningNotificationsEnabled,
                            onCheckedChange = { onToggleWarningNotifications(it) },
                            enabled = config.scanningEnabled
                        )
                    }

                    Spacer(modifier = Modifier.height(4.dp))

                    // Block before open toggle
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(
                            if (config.blockBeforeOpenEnabled)
                                Icons.Default.Visibility
                            else
                                Icons.Default.VisibilityOff,
                            contentDescription = null,
                            modifier = Modifier.size(20.dp),
                            tint = if (config.blockBeforeOpenEnabled)
                                MaterialTheme.colorScheme.primary
                            else
                                MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        Text(
                            text = "Block before open",
                            style = MaterialTheme.typography.bodyMedium,
                            modifier = Modifier.weight(1f)
                        )
                        Switch(
                            checked = config.blockBeforeOpenEnabled,
                            onCheckedChange = { onToggleBlockBeforeOpen(it) },
                            enabled = config.scanningEnabled
                        )
                    }

                    if (config.lastScanTimestamp > 0L) {
                        Spacer(modifier = Modifier.height(4.dp))
                        Text(
                            text = "Last scan: ${formatTimestamp(config.lastScanTimestamp)}",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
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
