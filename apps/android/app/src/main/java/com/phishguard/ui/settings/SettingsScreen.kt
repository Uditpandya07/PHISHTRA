/**
 * Settings screen composable for PhishGuard Android.
 *
 * AGENT_ANDROID — Sprint 13: Settings screen (S13-T6)
 *
 * Provides all user-configurable settings: scanner toggle, history toggle,
 * notification scanner toggle, QR scanner default, history retention days,
 * max history entries, clear history action, and about section.
 *
 * S13-T6 Subtasks:
 * - Toggle switches: Scanner Enabled, History Enabled, Notification Scanner, QR Scanner Default
 * - Dropdown: History Retention Days (1-90)
 * - Dropdown: Max History Entries (10-1000)
 * - "Clear All History" button with confirmation dialog
 * - About section: version, licenses link, privacy policy link
 */
package com.phishguard.ui.settings

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.ExposedDropdownMenuDefaults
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
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.phishguard.scanner.DiagnosticsExporter
import com.phishguard.ui.theme.RiskCritical
import kotlinx.coroutines.launch
import androidx.compose.material.icons.filled.Shield

/**
 * Settings screen composable.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SettingsScreen(
    onNavigateBack: () -> Unit = {},
    onNavigateToLicense: () -> Unit = {},
    onNavigateToAppMonitoring: () -> Unit = {},
    onNavigateToAccessibilityOnboarding: () -> Unit = {},
    onNavigateToPrivacyDashboard: () -> Unit = {},
    onNavigateToNotificationAppConfig: () -> Unit = {},
    onNavigateToProactiveDashboard: () -> Unit = {},
    onNavigateToThreatDashboard: () -> Unit = {},
    onNavigateToOpenSourceLicenses: () -> Unit = {},
    viewModel: SettingsViewModel = viewModel(factory = SettingsViewModel.Factory())
) {
    val uiState by viewModel.uiState.collectAsState()

    // ── Clear History Confirmation Dialog ─────────────────────────────────────

    var showClearConfirmation by remember { mutableStateOf(false) }

    if (showClearConfirmation) {
        AlertDialog(
            onDismissRequest = { showClearConfirmation = false },
            title = { Text("Clear All History") },
            text = {
                Text("This will permanently delete all scan history records. " +
                        "This action cannot be undone.")
            },
            confirmButton = {
                Button(
                    onClick = {
                        showClearConfirmation = false
                        viewModel.onClearHistoryClicked()
                    },
                    colors = ButtonDefaults.buttonColors(
                        containerColor = RiskCritical
                    )
                ) {
                    Text("Clear All")
                }
            },
            dismissButton = {
                TextButton(onClick = { showClearConfirmation = false }) {
                    Text("Cancel")
                }
            }
        )
    }

    // ── Clear History Done Dialog ─────────────────────────────────────────────
    if (uiState.clearHistoryDone) {
        AlertDialog(
            onDismissRequest = { viewModel.onDismissClearHistoryDone() },
            title = { Text("History Cleared") },
            text = { Text("All scan history records have been deleted.") },
            confirmButton = {
                TextButton(onClick = { viewModel.onDismissClearHistoryDone() }) {
                    Text("OK")
                }
            }
        )
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Settings") },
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
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(paddingValues)
                .verticalScroll(rememberScrollState())
                .padding(16.dp)
        ) {
            // ── Scanner Settings Section ──────────────────────────────────────
            SectionHeader("Scanner")

            Spacer(modifier = Modifier.height(8.dp))

            SettingsToggle(
                title = "Scanner Enabled",
                description = "Enable or disable the URL scanner",
                checked = uiState.scannerEnabled,
                onCheckedChange = { viewModel.onScannerEnabledChanged(it) },
                testTag = "scanner_enabled_toggle"
            )

            Spacer(modifier = Modifier.height(4.dp))

            SettingsToggle(
                title = "Notification Scanner",
                description = "Automatically scan URLs from notifications",
                checked = uiState.notificationScannerEnabled,
                onCheckedChange = { viewModel.onNotificationScannerEnabledChanged(it) },
                testTag = "notification_scanner_toggle"
            )

            Spacer(modifier = Modifier.height(8.dp))

            OutlinedButton(
                onClick = onNavigateToNotificationAppConfig,
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("notification_app_config_button")
            ) {
                Icon(
                    Icons.Default.Info,
                    contentDescription = null,
                    modifier = Modifier.padding(end = 8.dp)
                )
                Text("Notification App Settings")
            }

            Spacer(modifier = Modifier.height(4.dp))

            SettingsToggle(
                title = "QR Scanner Default",
                description = "Open QR scanner by default when launching the app",
                checked = uiState.qrScannerDefault,
                onCheckedChange = { viewModel.onQrScannerDefaultChanged(it) },
                testTag = "qr_scanner_default_toggle"
            )

            Spacer(modifier = Modifier.height(8.dp))

            // ── Clipboard Monitoring Toggle (S16-T6) ────────────────────────────
            SettingsToggle(
                title = "Clipboard Monitoring",
                description = "Automatically scan URLs copied to clipboard. " +
                        "Clipboard content is scanned locally and never stored or sent to any server.",
                checked = uiState.clipboardMonitoringEnabled,
                onCheckedChange = { viewModel.onClipboardMonitoringEnabledChanged(it) },
                testTag = "clipboard_monitoring_toggle"
            )

            Spacer(modifier = Modifier.height(16.dp))

            // ── History Settings Section ──────────────────────────────────────
            SectionHeader("History")

            Spacer(modifier = Modifier.height(8.dp))

            SettingsToggle(
                title = "History Enabled",
                description = "Record scan results in history",
                checked = uiState.historyEnabled,
                onCheckedChange = { viewModel.onHistoryEnabledChanged(it) },
                testTag = "history_enabled_toggle"
            )

            Spacer(modifier = Modifier.height(12.dp))

            // History Retention Days dropdown
            SettingsDropdown(
                title = "History Retention Days",
                description = "Automatically delete entries older than this",
                selectedValue = "${uiState.historyRetentionDays} days",
                options = (1..90).map { "$it days" },
                onOptionSelected = { selected ->
                    val days = selected.split(" ").first().toIntOrNull() ?: 30
                    viewModel.onHistoryRetentionDaysChanged(days)
                },
                testTag = "retention_days_dropdown"
            )

            Spacer(modifier = Modifier.height(12.dp))

            // Max History Entries dropdown
            SettingsDropdown(
                title = "Max History Entries",
                description = "Maximum number of entries to keep",
                selectedValue = "${uiState.maxHistoryEntries}",
                options = listOf("10", "50", "100", "200", "500", "1000"),
                onOptionSelected = { selected ->
                    val entries = selected.toIntOrNull() ?: 500
                    viewModel.onMaxHistoryEntriesChanged(entries)
                },
                testTag = "max_entries_dropdown"
            )

            Spacer(modifier = Modifier.height(16.dp))

            // Clear All History button
            OutlinedButton(
                onClick = { showClearConfirmation = true },
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("clear_history_button"),
                enabled = !uiState.isClearingHistory,
                colors = ButtonDefaults.outlinedButtonColors(
                    contentColor = RiskCritical
                )
            ) {
                Icon(
                    Icons.Default.Delete,
                    contentDescription = null,
                    modifier = Modifier.padding(end = 8.dp)
                )
                Text(
                    if (uiState.isClearingHistory) "Clearing..." else "Clear All History"
                )
            }

            Spacer(modifier = Modifier.height(16.dp))

            // ── Screen Monitoring Section (S15-T4) ─────────────────────────────
            SectionHeader("Screen Monitoring")

            Spacer(modifier = Modifier.height(8.dp))

            OutlinedButton(
                onClick = onNavigateToAppMonitoring,
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("app_monitoring_button")
            ) {
                Icon(
                    Icons.Default.Info,
                    contentDescription = null,
                    modifier = Modifier.padding(end = 8.dp)
                )
                Text("App Monitoring Settings")
            }

            Spacer(modifier = Modifier.height(8.dp))

            OutlinedButton(
                onClick = onNavigateToAccessibilityOnboarding,
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("accessibility_onboarding_button")
            ) {
                Icon(
                    Icons.Default.Visibility,
                    contentDescription = null,
                    modifier = Modifier.padding(end = 8.dp)
                )
                Text("Screen Protection Setup")
            }

            Spacer(modifier = Modifier.height(16.dp))

            // ── Proactive Protection Section (S18-T1) ───────────────────────────
            SectionHeader("Proactive Protection")

            Spacer(modifier = Modifier.height(8.dp))

            OutlinedButton(
                onClick = onNavigateToProactiveDashboard,
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("proactive_dashboard_button")
            ) {
                Icon(
                    Icons.Default.Shield,
                    contentDescription = null,
                    modifier = Modifier.padding(end = 8.dp)
                )
                Text("Proactive Protection Dashboard")
            }

            Spacer(modifier = Modifier.height(16.dp))

            // ── Threat Dashboard Section (S18-T2) ────────────────────────────────
            SectionHeader("Threat Dashboard")

            Spacer(modifier = Modifier.height(8.dp))

            OutlinedButton(
                onClick = onNavigateToThreatDashboard,
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("threat_dashboard_button")
            ) {
                Icon(
                    Icons.Default.Shield,
                    contentDescription = null,
                    modifier = Modifier.padding(end = 8.dp)
                )
                Text("View Threat Dashboard")
            }

            Spacer(modifier = Modifier.height(16.dp))

            // ── Privacy Section (S15-T7) ───────────────────────────────────────
            SectionHeader("Privacy")

            Spacer(modifier = Modifier.height(8.dp))

            OutlinedButton(
                onClick = onNavigateToPrivacyDashboard,
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("privacy_dashboard_button")
            ) {
                Icon(
                    Icons.Default.Lock,
                    contentDescription = null,
                    modifier = Modifier.padding(end = 8.dp)
                )
                Text("Privacy Dashboard")
            }

            Spacer(modifier = Modifier.height(16.dp))

            // ── Diagnostics Section ────────────────────────────────────────────
            SectionHeader("Diagnostics")

            Spacer(modifier = Modifier.height(8.dp))

            // Export Diagnostics button (S14-T5)
            val context = LocalContext.current
            val scope = rememberCoroutineScope()
            var showExportConfirmation by remember { mutableStateOf(false) }
            var showExportDone by remember { mutableStateOf(false) }

            if (showExportConfirmation) {
                AlertDialog(
                    onDismissRequest = { showExportConfirmation = false },
                    title = { Text("Export Diagnostics") },
                    text = {
                        Text("This will create a diagnostics file containing:\n\n" +
                                "• App version and device info\n" +
                                "• Scanner configuration (no sensitive values)\n" +
                                "• Scan count and statistics\n" +
                                "• Error logs (URLs redacted)\n" +
                                "• Crash reports (if any)\n\n" +
                                "No notification content or personal data is included. " +
                                "The file is saved locally and can be shared at your discretion.")
                    },
                    confirmButton = {
                        Button(onClick = {
                            showExportConfirmation = false
                            scope.launch {
                                val exporter = DiagnosticsExporter(context)
                                val file = exporter.generateExport()
                                if (file != null) {
                                    exporter.shareExport(file)
                                }
                                showExportDone = true
                            }
                        }) {
                            Text("Export")
                        }
                    },

                    dismissButton = {
                        TextButton(onClick = { showExportConfirmation = false }) {
                            Text("Cancel")
                        }
                    }
                )
            }

            if (showExportDone) {
                AlertDialog(
                    onDismissRequest = { showExportDone = false },
                    title = { Text("Export Complete") },
                    text = { Text("Diagnostics export has been generated and shared.") },
                    confirmButton = {
                        TextButton(onClick = { showExportDone = false }) {
                            Text("OK")
                        }
                    }
                )
            }

            OutlinedButton(
                onClick = { showExportConfirmation = true },
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("export_diagnostics_button")
            ) {
                Icon(
                    Icons.Default.Info,
                    contentDescription = null,
                    modifier = Modifier.padding(end = 8.dp)
                )
                Text("Export Diagnostics")
            }

            Spacer(modifier = Modifier.height(24.dp))

            // ── About Section ─────────────────────────────────────────────────
            SectionHeader("About")

            Spacer(modifier = Modifier.height(8.dp))

            Card(
                modifier = Modifier.fillMaxWidth(),
                colors = CardDefaults.cardColors(
                    containerColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f)
                )
            ) {
                Column(modifier = Modifier.padding(16.dp)) {
                    AboutRow("Version", "1.0.0-beta")
                    Spacer(modifier = Modifier.height(4.dp))
                    AboutRow("Scanner Engine", "pg-core 0.1.0")
                    Spacer(modifier = Modifier.height(4.dp))
                    AboutRow("Privacy", "100% offline — no data collected")
                }
            }

            Spacer(modifier = Modifier.height(8.dp))

            // Licenses and Privacy Policy links
            TextButton(
                onClick = onNavigateToOpenSourceLicenses,
                modifier = Modifier.fillMaxWidth()
            ) {
                Icon(Icons.Default.Info, contentDescription = null, modifier = Modifier.padding(end = 8.dp))
                Text("Open Source Licenses")
            }

            TextButton(
                onClick = { 
                    val intent = android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse("https://phishguard.com/privacy"))
                    context.startActivity(intent)
                },
                modifier = Modifier.fillMaxWidth()
            ) {
                Icon(Icons.Default.Info, contentDescription = null, modifier = Modifier.padding(end = 8.dp))
                Text("Privacy Policy")
            }

            Spacer(modifier = Modifier.height(24.dp))
        }
    }
}

/**
 * Section header text.
 */
@Composable
private fun SectionHeader(title: String) {
    Text(
        text = title,
        style = MaterialTheme.typography.titleSmall,
        fontWeight = FontWeight.SemiBold,
        color = MaterialTheme.colorScheme.primary
    )
}

/**
 * A settings toggle row with title, description, and switch.
 */
@Composable
private fun SettingsToggle(
    title: String,
    description: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
    testTag: String
) {
    Card(
        modifier = Modifier
            .fillMaxWidth()
            .testTag(testTag),
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.3f)
        )
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(12.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = title,
                    style = MaterialTheme.typography.bodyMedium,
                    fontWeight = FontWeight.Medium
                )
                Text(
                    text = description,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
            Spacer(modifier = Modifier.width(12.dp))
            Switch(
                checked = checked,
                onCheckedChange = onCheckedChange
            )
        }
    }
}

/**
 * A settings dropdown row with title, description, and dropdown selector.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun SettingsDropdown(
    title: String,
    description: String,
    selectedValue: String,
    options: List<String>,
    onOptionSelected: (String) -> Unit,
    testTag: String
) {
    var expanded by remember { mutableStateOf(false) }

    Card(
        modifier = Modifier
            .fillMaxWidth()
            .testTag(testTag),
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.3f)
        )
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(12.dp)
        ) {
            Text(
                text = title,
                style = MaterialTheme.typography.bodyMedium,
                fontWeight = FontWeight.Medium
            )
            Text(
                text = description,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            Spacer(modifier = Modifier.height(8.dp))

            ExposedDropdownMenuBox(
                expanded = expanded,
                onExpandedChange = { expanded = !expanded }
            ) {
                OutlinedTextField(
                    value = selectedValue,
                    onValueChange = {},
                    readOnly = true,
                    trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = expanded) },
                    modifier = Modifier
                        .menuAnchor()
                        .fillMaxWidth()
                )

                ExposedDropdownMenu(
                    expanded = expanded,
                    onDismissRequest = { expanded = false }
                ) {
                    options.forEach { option ->
                        DropdownMenuItem(
                            text = { Text(option) },
                            onClick = {
                                onOptionSelected(option)
                                expanded = false
                            }
                        )
                    }
                }
            }
        }
    }
}

/**
 * A row in the About section showing a label and value.
 */
@Composable
private fun AboutRow(label: String, value: String) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.weight(0.4f)
        )
        Text(
            text = value,
            style = MaterialTheme.typography.bodySmall,
            fontWeight = FontWeight.Medium
        )
    }
}
