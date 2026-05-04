/**
 * Allowlist/blocklist management screen composable for PhishGuard Android.
 *
 * AGENT_ANDROID — Sprint 13: Allowlist/blocklist UI (S13-T7)
 *
 * Two-tab layout for managing allowed and blocked domains with add/remove/search.
 *
 * S13-T7 Subtasks:
 * - Two-tab layout: Allowed Domains / Blocked Domains
 * - Each tab shows LazyColumn with domain name, date added, remove icon
 * - "Add Domain" button with dialog input and validation
 * - Allowlist entries show green shield icon
 * - Blocklist entries show red block icon with precedence warning text
 * - Domain validation: reject invalid domain formats, prevent duplicates
 * - Search/filter across both lists
 * - Empty states: "No allowed domains" / "No blocked domains" with explanation
 * - Blocklist entries have higher precedence than allowlist (documented in UI)
 */
package com.phishguard.ui.allowblock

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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.Block
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Shield
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.AlertDialog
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
import androidx.compose.material3.Tab
import androidx.compose.material3.TabRow
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.phishguard.data.entity.AllowBlockEntity
import com.phishguard.ui.theme.RiskCritical
import com.phishguard.ui.theme.RiskSafe
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Allowlist/blocklist management screen composable.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AllowBlockListScreen(
    onNavigateBack: () -> Unit = {},
    viewModel: AllowBlockListViewModel = viewModel(factory = AllowBlockListViewModel.Factory())
) {
    val uiState by viewModel.uiState.collectAsState()
    var selectedTab by remember { mutableIntStateOf(0) }

    // ── Add Domain Dialog ─────────────────────────────────────────────────────
    var showAddDialog by remember { mutableStateOf(false) }
    var addDomainInput by remember { mutableStateOf("") }
    var addDomainError by remember { mutableStateOf<String?>(null) }

    if (showAddDialog) {
        val isBlockTab = selectedTab == 1
        AlertDialog(
            onDismissRequest = {
                showAddDialog = false
                addDomainInput = ""
                addDomainError = null
            },
            title = {
                Text(if (isBlockTab) "Add to Blocklist" else "Add to Allowlist")
            },
            text = {
                Column {
                    Text(
                        text = "Enter a domain name (e.g., example.com):",
                        style = MaterialTheme.typography.bodyMedium
                    )
                    Spacer(modifier = Modifier.height(8.dp))
                    OutlinedTextField(
                        value = addDomainInput,
                        onValueChange = {
                            addDomainInput = it
                            addDomainError = null
                        },
                        label = { Text("Domain") },
                        placeholder = { Text("example.com") },
                        isError = addDomainError != null,
                        supportingText = addDomainError?.let { { Text(it) } },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        val error = viewModel.validateDomain(addDomainInput)
                        if (error != null) {
                            addDomainError = error
                        } else {
                            if (isBlockTab) {
                                viewModel.addToBlocklist(addDomainInput)
                            } else {
                                viewModel.addToAllowlist(addDomainInput)
                            }
                            showAddDialog = false
                            addDomainInput = ""
                            addDomainError = null
                        }
                    }
                ) {
                    Text("Add")
                }
            },
            dismissButton = {
                TextButton(onClick = {
                    showAddDialog = false
                    addDomainInput = ""
                    addDomainError = null
                }) {
                    Text("Cancel")
                }
            }
        )
    }

    // ── Add Domain Success Dialog ─────────────────────────────────────────────
    if (uiState.addDomainSuccess) {
        AlertDialog(
            onDismissRequest = { viewModel.onDismissAddDomainSuccess() },
            title = { Text("Domain Added") },
            text = { Text("The domain has been added to the list.") },
            confirmButton = {
                TextButton(onClick = { viewModel.onDismissAddDomainSuccess() }) {
                    Text("OK")
                }
            }
        )
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Allow & Block Lists") },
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
        ) {
            // ── Search Bar ────────────────────────────────────────────────────
            OutlinedTextField(
                value = uiState.searchQuery,
                onValueChange = { viewModel.onSearchQueryChanged(it) },
                placeholder = { Text("Search domains...") },
                leadingIcon = {
                    Icon(Icons.Default.Search, contentDescription = "Search")
                },
                singleLine = true,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 8.dp)
            )

            // ── Blocklist Precedence Warning ──────────────────────────────────
            Card(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 4.dp),
                colors = CardDefaults.cardColors(
                    containerColor = RiskCritical.copy(alpha = 0.1f)
                )
            ) {
                Row(
                    modifier = Modifier.padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(
                        Icons.Default.Warning,
                        contentDescription = null,
                        tint = RiskCritical,
                        modifier = Modifier.size(20.dp)
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Text(
                        text = "Blocked domains take precedence over allowed domains.",
                        style = MaterialTheme.typography.bodySmall,
                        color = RiskCritical
                    )
                }
            }

            Spacer(modifier = Modifier.height(8.dp))

            // ── Tab Row ───────────────────────────────────────────────────────
            TabRow(selectedTabIndex = selectedTab) {
                Tab(
                    selected = selectedTab == 0,
                    onClick = { selectedTab = 0 },
                    text = {
                        Text("Allowed (${uiState.allowedDomains.size})")
                    },
                    icon = {
                        Icon(
                            Icons.Default.CheckCircle,
                            contentDescription = null,
                            tint = if (selectedTab == 0) RiskSafe else MaterialTheme.colorScheme.onSurface
                        )
                    }
                )
                Tab(
                    selected = selectedTab == 1,
                    onClick = { selectedTab = 1 },
                    text = {
                        Text("Blocked (${uiState.blockedDomains.size})")
                    },
                    icon = {
                        Icon(
                            Icons.Default.Block,
                            contentDescription = null,
                            tint = if (selectedTab == 1) RiskCritical else MaterialTheme.colorScheme.onSurface
                        )
                    }
                )
            }

            // ── Content ───────────────────────────────────────────────────────
            when {
                uiState.isLoading -> {
                    Box(
                        modifier = Modifier.fillMaxSize(),
                        contentAlignment = Alignment.Center
                    ) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(48.dp),
                            strokeWidth = 4.dp
                        )
                    }
                }

                selectedTab == 0 -> {
                    val filteredAllowed = viewModel.getFilteredAllowed()
                    if (filteredAllowed.isEmpty()) {
                        EmptyListState(
                            icon = Icons.Default.CheckCircle,
                            title = "No allowed domains",
                            message = "Allowed domains will bypass scanning and be treated as safe.\n" +
                                    "Add a domain to allow it.",
                            tint = RiskSafe
                        )
                    } else {
                        DomainList(
                            domains = filteredAllowed,
                            isBlocked = false,
                            onRemove = { viewModel.removeDomain(it) }
                        )
                    }
                }

                selectedTab == 1 -> {
                    val filteredBlocked = viewModel.getFilteredBlocked()
                    if (filteredBlocked.isEmpty()) {
                        EmptyListState(
                            icon = Icons.Default.Block,
                            title = "No blocked domains",
                            message = "Blocked domains will be immediately blocked without scanning.\n" +
                                    "Add a domain to block it.",
                            tint = RiskCritical
                        )
                    } else {
                        DomainList(
                            domains = filteredBlocked,
                            isBlocked = true,
                            onRemove = { viewModel.removeDomain(it) }
                        )
                    }
                }
            }

            // ── Add Domain FAB ────────────────────────────────────────────────
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(16.dp)
            ) {
                OutlinedButton(
                    onClick = { showAddDialog = true },
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("add_domain_button")
                ) {
                    Icon(
                        Icons.Default.Add,
                        contentDescription = null,
                        modifier = Modifier.size(16.dp)
                    )
                    Spacer(modifier = Modifier.width(4.dp))
                    Text("Add Domain")
                }
            }
        }
    }
}

/**
 * A list of domains with remove functionality.
 */
@Composable
private fun DomainList(
    domains: List<AllowBlockEntity>,
    isBlocked: Boolean,
    onRemove: (AllowBlockEntity) -> Unit
) {
    val dateFormat = remember { SimpleDateFormat("MMM dd, yyyy", Locale.getDefault()) }

    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = 16.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp)
    ) {
        items(
            items = domains,
            key = { it.id }
        ) { entity ->
            DomainCard(
                entity = entity,
                isBlocked = isBlocked,
                dateFormat = dateFormat,
                onRemove = { onRemove(entity) }
            )
        }
    }
}

/**
 * A single domain card with icon, name, date, and remove button.
 */
@Composable
private fun DomainCard(
    entity: AllowBlockEntity,
    isBlocked: Boolean,
    dateFormat: SimpleDateFormat,
    onRemove: () -> Unit
) {
    val icon = if (isBlocked) Icons.Default.Block else Icons.Default.CheckCircle
    val iconTint = if (isBlocked) RiskCritical else RiskSafe

    Card(
        modifier = Modifier.fillMaxWidth(),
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
            Icon(
                icon,
                contentDescription = if (isBlocked) "Blocked" else "Allowed",
                tint = iconTint,
                modifier = Modifier.size(28.dp)
            )

            Spacer(modifier = Modifier.width(12.dp))

            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = entity.domain,
                    style = MaterialTheme.typography.bodyMedium,
                    fontWeight = FontWeight.Medium,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                Text(
                    text = "Added ${dateFormat.format(Date(entity.addedAt))}",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }

            IconButton(
                onClick = onRemove,
                modifier = Modifier.size(32.dp)
            ) {
                Icon(
                    Icons.Default.Delete,
                    contentDescription = "Remove domain",
                    tint = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.5f),
                    modifier = Modifier.size(18.dp)
                )
            }
        }
    }
}

/**
 * Empty state for when no domains are in the list.
 */
@Composable
private fun EmptyListState(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    title: String,
    message: String,
    tint: androidx.compose.ui.graphics.Color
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
                icon,
                contentDescription = null,
                tint = tint.copy(alpha = 0.5f),
                modifier = Modifier.size(64.dp)
            )
            Spacer(modifier = Modifier.height(16.dp))
            Text(
                text = title,
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            Spacer(modifier = Modifier.height(8.dp))
            Text(
                text = message,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center
            )
        }
    }
}
