/**
 * Unified threat dashboard screen composable.
 *
 * AGENT_ANDROID — Sprint 18: Unified threat dashboard (S18-T2)
 *
 * Shows all detected threats from all proactive features in one place,
 * with summary cards, threat timeline, filtering, statistics, and export.
 */
package com.phishguard.ui.threat

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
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
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.Brush
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.Block
import androidx.compose.material.icons.filled.ContentPaste
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Download
import androidx.compose.material.icons.filled.FilterList
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Shield
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.ExposedDropdownMenuDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.phishguard.data.dao.ThreatHistoryDao
import com.phishguard.data.entity.ThreatHistoryEntity
import com.phishguard.ui.theme.RiskCritical
import com.phishguard.ui.theme.RiskHigh
import com.phishguard.ui.theme.RiskMedium
import com.phishguard.ui.theme.RiskSafe
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Threat dashboard screen composable.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ThreatDashboardScreen(
    onNavigateBack: () -> Unit = {},
    viewModel: ThreatDashboardViewModel = viewModel()
) {
    val uiState by viewModel.uiState.collectAsState()
    val listState = rememberLazyListState()

    // Pagination trigger
    val shouldLoadMore = remember {
        derivedStateOf {
            val lastVisibleItem = listState.layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: 0
            lastVisibleItem >= listState.layoutInfo.totalItemsCount - 5
        }
    }

    LaunchedEffect(shouldLoadMore.value) {
        if (shouldLoadMore.value && !uiState.isLoadingMore && uiState.hasMore) {
            viewModel.loadNextPage()
        }
    }

    // ── Filter Dialog ────────────────────────────────────────────────────────
    var showFilterDialog by remember { mutableStateOf(false) }
    if (showFilterDialog) {
        FilterDialog(
            currentSource = uiState.filterSource,
            currentRiskLevel = uiState.filterRiskLevel,
            currentSearchQuery = uiState.searchQuery,
            distinctSourceApps = uiState.distinctSourceApps,
            onApply = { source, riskLevel, searchQuery ->
                viewModel.setFilterSource(source)
                viewModel.setFilterRiskLevel(riskLevel)
                viewModel.setSearchQuery(searchQuery)
                showFilterDialog = false
            },
            onClear = {
                viewModel.clearFilters()
                showFilterDialog = false
            },
            onDismiss = { showFilterDialog = false }
        )
    }

    // ── Export Result Dialog ─────────────────────────────────────────────────
    if (uiState.exportResult != null) {
        AlertDialog(
            onDismissRequest = { viewModel.clearExportResult() },
            title = { Text("Export Complete") },
            text = { Text(uiState.exportResult ?: "") },
            confirmButton = {
                TextButton(onClick = { viewModel.clearExportResult() }) {
                    Text("OK")
                }
            }
        )
    }

    // ── Clear All Confirmation Dialog ────────────────────────────────────────
    var showClearConfirmation by remember { mutableStateOf(false) }
    if (showClearConfirmation) {
        AlertDialog(
            onDismissRequest = { showClearConfirmation = false },
            title = { Text("Clear All Threat Data") },
            text = { Text("This will permanently delete all threat history records. This action cannot be undone.") },
            confirmButton = {
                Button(
                    onClick = {
                        showClearConfirmation = false
                        viewModel.deleteAllThreats()
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = RiskCritical)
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

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Threat Dashboard") },
                navigationIcon = {
                    IconButton(onClick = onNavigateBack) {
                        Icon(Icons.Default.ArrowBack, contentDescription = "Go back")
                    }
                },
                actions = {
                    IconButton(onClick = { showFilterDialog = true }) {
                        Icon(Icons.Default.FilterList, contentDescription = "Filter")
                    }
                    IconButton(onClick = { viewModel.exportThreatData() }) {
                        Icon(Icons.Default.Download, contentDescription = "Export")
                    }
                    IconButton(onClick = { showClearConfirmation = true }) {
                        Icon(Icons.Default.Delete, contentDescription = "Clear all")
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = MaterialTheme.colorScheme.surface
                )
            )
        }
    ) { paddingValues ->
        if (uiState.isLoading) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(paddingValues),
                contentAlignment = Alignment.Center
            ) {
                CircularProgressIndicator()
            }
        } else if (uiState.error != null) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(paddingValues),
                contentAlignment = Alignment.Center
            ) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Icon(
                        Icons.Default.Warning,
                        contentDescription = null,
                        tint = RiskCritical,
                        modifier = Modifier.padding(bottom = 8.dp)
                    )
                    Text(
                        text = uiState.error ?: "Unknown error",
                        color = MaterialTheme.colorScheme.error
                    )
                    Spacer(modifier = Modifier.height(16.dp))
                    Button(onClick = { viewModel.loadDashboard() }) {
                        Text("Retry")
                    }
                }
            }
        } else if (uiState.totalThreatCount == 0) {
            // Empty state
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(paddingValues),
                contentAlignment = Alignment.Center
            ) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Icon(
                        Icons.Default.Shield,
                        contentDescription = null,
                        modifier = Modifier.padding(bottom = 16.dp),
                        tint = RiskSafe
                    )
                    Text(
                        text = "No threats detected",
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold
                    )
                    Spacer(modifier = Modifier.height(8.dp))
                    Text(
                        text = "You're protected! All proactive features are keeping you safe.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }
        } else {
            LazyColumn(
                state = listState,
                modifier = Modifier
                    .fillMaxSize()
                    .padding(paddingValues)
                    .padding(horizontal = 16.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                // ── Summary Cards ─────────────────────────────────────────────
                item {
                    Spacer(modifier = Modifier.height(8.dp))
                    Text(
                        text = "Summary",
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.SemiBold,
                        color = MaterialTheme.colorScheme.primary
                    )
                    Spacer(modifier = Modifier.height(8.dp))
                }

                item {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        SummaryCard(
                            title = "Blocked Today",
                            value = "${uiState.threatsBlockedToday}",
                            color = RiskCritical,
                            modifier = Modifier.weight(1f)
                        )
                        SummaryCard(
                            title = "Total Threats",
                            value = "${uiState.totalThreatCount}",
                            color = RiskHigh,
                            modifier = Modifier.weight(1f)
                        )
                    }
                }

                // ── Statistics Section ────────────────────────────────────────
                if (uiState.threatsBySource.isNotEmpty()) {
                    item {
                        Spacer(modifier = Modifier.height(16.dp))
                        Text(
                            text = "Threats by Source",
                            style = MaterialTheme.typography.titleSmall,
                            fontWeight = FontWeight.SemiBold,
                            color = MaterialTheme.colorScheme.primary
                        )
                        Spacer(modifier = Modifier.height(8.dp))
                    }

                    item {
                        Card(
                            modifier = Modifier.fillMaxWidth(),
                            colors = CardDefaults.cardColors(
                                containerColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.3f)
                            )
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(16.dp),
                                horizontalArrangement = Arrangement.spacedBy(16.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                ThreatDonutChart(
                                    threatsBySource = uiState.threatsBySource,
                                    totalCount = uiState.totalThreatCount,
                                    modifier = Modifier.weight(1.2f)
                                )
                                Column(
                                    modifier = Modifier.weight(1.8f),
                                    verticalArrangement = Arrangement.spacedBy(8.dp)
                                ) {
                                    uiState.threatsBySource.forEach { sc ->
                                        LegendRow(sc = sc, totalCount = uiState.totalThreatCount)
                                    }
                                }
                            }
                        }
                    }
                }

                // ── Weekly Activity Chart ──────────────────────────────────────
                if (uiState.threatsByDay.isNotEmpty()) {
                    item {
                        Spacer(modifier = Modifier.height(16.dp))
                        Text(
                            text = "Weekly Activity",
                            style = MaterialTheme.typography.titleSmall,
                            fontWeight = FontWeight.SemiBold,
                            color = MaterialTheme.colorScheme.primary
                        )
                        Spacer(modifier = Modifier.height(8.dp))
                    }

                    item {
                        Card(
                            modifier = Modifier.fillMaxWidth(),
                            colors = CardDefaults.cardColors(
                                containerColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.3f)
                            )
                        ) {
                            Column(modifier = Modifier.padding(16.dp)) {
                                ThreatTimelineSplineChart(
                                    threatsByDay = uiState.threatsByDay,
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .height(140.dp)
                                )
                                Spacer(modifier = Modifier.height(8.dp))
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween
                                ) {
                                    val sdf = SimpleDateFormat("EEE", Locale.getDefault())
                                    (0..6).forEach { i ->
                                        val time = System.currentTimeMillis() - (6 - i) * 86400000L
                                        Text(
                                            text = sdf.format(Date(time)),
                                            style = MaterialTheme.typography.labelSmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                }
                            }
                        }
                    }
                }

                // ── Threat Timeline ──────────────────────────────────────────
                item {
                    Spacer(modifier = Modifier.height(16.dp))
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = "Threat Timeline",
                            style = MaterialTheme.typography.titleSmall,
                            fontWeight = FontWeight.SemiBold,
                            color = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.weight(1f)
                        )
                        if (uiState.filterSource != null || uiState.filterRiskLevel != null || uiState.searchQuery != null) {
                            TextButton(onClick = { viewModel.clearFilters() }) {
                                Text("Clear Filters")
                            }
                        }
                    }
                    Spacer(modifier = Modifier.height(8.dp))
                }

                items(uiState.threats, key = { it.id }) { threat ->
                    ThreatTimelineItem(
                        threat = threat,
                        onViewDetails = { viewModel.markAsViewed(threat.id) }
                    )
                }

                // Loading more indicator
                if (uiState.isLoadingMore) {
                    item {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(16.dp),
                            contentAlignment = Alignment.Center
                        ) {
                            CircularProgressIndicator(modifier = Modifier.padding(8.dp))
                        }
                    }
                }

                // End of list
                if (!uiState.hasMore && uiState.threats.isNotEmpty()) {
                    item {
                        Text(
                            text = "All threats loaded",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(16.dp)
                        )
                    }
                }

                item {
                    Spacer(modifier = Modifier.height(16.dp))
                }
            }
        }
    }
}

/**
 * Summary card showing a single metric.
 */
@Composable
private fun SummaryCard(
    title: String,
    value: String,
    color: Color,
    modifier: Modifier = Modifier
) {
    Card(
        modifier = modifier,
        colors = CardDefaults.cardColors(
            containerColor = color.copy(alpha = 0.1f)
        )
    ) {
        Column(
            modifier = Modifier.padding(12.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Text(
                text = value,
                style = MaterialTheme.typography.headlineMedium,
                fontWeight = FontWeight.Bold,
                color = color
            )
            Text(
                text = title,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
    }
}

/**
 * A row showing threat count by source with a visual bar.
 */
@Composable
private fun SourceStatRow(
    source: String,
    count: Int,
    totalCount: Int
) {
    val percentage = if (totalCount > 0) (count.toFloat() / totalCount) * 100 else 0f
    val sourceColor = when (source) {
        "Screen" -> RiskMedium
        "Notification" -> RiskHigh
        "Clipboard" -> RiskSafe
        "VPN" -> RiskCritical
        else -> MaterialTheme.colorScheme.primary
    }

    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(
            text = source,
            style = MaterialTheme.typography.bodySmall,
            fontWeight = FontWeight.Medium,
            modifier = Modifier.width(100.dp)
        )
        Text(
            text = "$count",
            style = MaterialTheme.typography.bodySmall,
            fontWeight = FontWeight.Bold,
            color = sourceColor,
            modifier = Modifier.width(40.dp)
        )
        // Visual bar
        Box(
            modifier = Modifier
                .weight(1f)
                .height(8.dp)
                .padding(end = 8.dp)
        ) {
            // Background
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(8.dp)
                    .background(
                        MaterialTheme.colorScheme.surfaceVariant,
                        shape = RoundedCornerShape(4.dp)
                    )
            )
            // Fill
            Box(
                modifier = Modifier
                    .fillMaxWidth(percentage / 100f)
                    .height(8.dp)
                    .background(
                        sourceColor,
                        shape = RoundedCornerShape(4.dp)
                    )
            )
        }
        Text(
            text = "%.0f%%".format(percentage),
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )
    }
}

/**
 * A single threat timeline item.
 */
@Composable
private fun ThreatTimelineItem(
    threat: ThreatHistoryEntity,
    onViewDetails: () -> Unit
) {
    val riskColor = when (threat.riskLevel.lowercase()) {
        "critical" -> RiskCritical
        "high" -> RiskHigh
        "medium" -> RiskMedium
        "low", "safe" -> RiskSafe
        else -> MaterialTheme.colorScheme.onSurfaceVariant
    }

    val sourceIcon = when (threat.source) {
        "Screen" -> Icons.Default.Visibility
        "Notification" -> Icons.Default.Warning
        "Clipboard" -> Icons.Default.ContentPaste
        "VPN" -> Icons.Default.Block
        else -> Icons.Default.Shield
    }

    val dateFormat = remember { SimpleDateFormat("MMM dd, HH:mm", Locale.getDefault()) }

    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.3f)
        ),
        onClick = onViewDetails
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(12.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            // Risk level indicator
            Box(
                modifier = Modifier
                    .width(4.dp)
                    .height(48.dp)
                    .background(
                        riskColor,
                        shape = RoundedCornerShape(2.dp)
                    )
            )

            Spacer(modifier = Modifier.width(12.dp))

            // Source icon
            Icon(
                sourceIcon,
                contentDescription = threat.source,
                tint = riskColor,
                modifier = Modifier.padding(end = 8.dp)
            )

            // Details
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = threat.domain,
                    style = MaterialTheme.typography.bodyMedium,
                    fontWeight = FontWeight.Medium,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                Text(
                    text = "${threat.source} · ${threat.riskLevel}",
                    style = MaterialTheme.typography.bodySmall,
                    color = riskColor
                )
                if (threat.sourceAppName != null) {
                    Text(
                        text = "via ${threat.sourceAppName}",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                Text(
                    text = dateFormat.format(Date(threat.detectedAt)),
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }

            // Action badge
            Text(
                text = threat.actionTaken,
                style = MaterialTheme.typography.labelSmall,
                fontWeight = FontWeight.Bold,
                color = when (threat.actionTaken) {
                    "Blocked" -> RiskCritical
                    "Warned" -> RiskHigh
                    "Allowed" -> RiskSafe
                    else -> MaterialTheme.colorScheme.onSurfaceVariant
                }
            )
        }
    }
}

/**
 * Filter dialog for the threat dashboard.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun FilterDialog(
    currentSource: String?,
    currentRiskLevel: String?,
    currentSearchQuery: String?,
    distinctSourceApps: List<ThreatHistoryDao.SourceAppInfo>,
    onApply: (source: String?, riskLevel: String?, searchQuery: String?) -> Unit,
    onClear: () -> Unit,
    onDismiss: () -> Unit
) {
    var selectedSource by remember { mutableStateOf(currentSource ?: "") }
    var selectedRiskLevel by remember { mutableStateOf(currentRiskLevel ?: "") }
    var searchQuery by remember { mutableStateOf(currentSearchQuery ?: "") }
    var sourceExpanded by remember { mutableStateOf(false) }
    var riskExpanded by remember { mutableStateOf(false) }

    val sources = listOf("", "Screen", "Notification", "Clipboard", "VPN")
    val riskLevels = listOf("", "Safe", "Low", "Medium", "High", "Critical")

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Filter Threats") },
        text = {
            Column {
                // Search by domain
                OutlinedTextField(
                    value = searchQuery,
                    onValueChange = { searchQuery = it },
                    label = { Text("Search domain") },
                    leadingIcon = { Icon(Icons.Default.Search, contentDescription = null) },
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true
                )

                Spacer(modifier = Modifier.height(12.dp))

                // Source filter
                ExposedDropdownMenuBox(
                    expanded = sourceExpanded,
                    onExpandedChange = { sourceExpanded = !sourceExpanded }
                ) {
                    OutlinedTextField(
                        value = if (selectedSource.isEmpty()) "All Sources" else selectedSource,
                        onValueChange = {},
                        readOnly = true,
                        label = { Text("Source") },
                        trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = sourceExpanded) },
                        modifier = Modifier
                            .menuAnchor()
                            .fillMaxWidth()
                    )
                    ExposedDropdownMenu(
                        expanded = sourceExpanded,
                        onDismissRequest = { sourceExpanded = false }
                    ) {
                        sources.forEach { source ->
                            DropdownMenuItem(
                                text = { Text(if (source.isEmpty()) "All Sources" else source) },
                                onClick = {
                                    selectedSource = source
                                    sourceExpanded = false
                                }
                            )
                        }
                    }
                }

                Spacer(modifier = Modifier.height(8.dp))

                // Risk level filter
                ExposedDropdownMenuBox(
                    expanded = riskExpanded,
                    onExpandedChange = { riskExpanded = !riskExpanded }
                ) {
                    OutlinedTextField(
                        value = if (selectedRiskLevel.isEmpty()) "All Risk Levels" else selectedRiskLevel,
                        onValueChange = {},
                        readOnly = true,
                        label = { Text("Risk Level") },
                        trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = riskExpanded) },
                        modifier = Modifier
                            .menuAnchor()
                            .fillMaxWidth()
                    )
                    ExposedDropdownMenu(
                        expanded = riskExpanded,
                        onDismissRequest = { riskExpanded = false }
                    ) {
                        riskLevels.forEach { level ->
                            DropdownMenuItem(
                                text = { Text(if (level.isEmpty()) "All Risk Levels" else level) },
                                onClick = {
                                    selectedRiskLevel = level
                                    riskExpanded = false
                                }
                            )
                        }
                    }
                }
            }
        },
        confirmButton = {
            Button(onClick = {
                onApply(
                    selectedSource.ifEmpty { null },
                    selectedRiskLevel.ifEmpty { null },
                    searchQuery.ifEmpty { null }
                )
            }) {
                Text("Apply")
            }
        },
        dismissButton = {
            Row {
                TextButton(onClick = onClear) {
                    Text("Clear All")
                }
                TextButton(onClick = onDismiss) {
                    Text("Cancel")
                }
            }
        }
    )
}

@Composable
private fun ThreatDonutChart(
    threatsBySource: List<com.phishguard.data.dao.ThreatHistoryDao.SourceCount>,
    totalCount: Int,
    modifier: Modifier = Modifier
) {
    val animateStroke = remember { Animatable(0f) }
    LaunchedEffect(threatsBySource) {
        animateStroke.animateTo(
            targetValue = 1f,
            animationSpec = tween(durationMillis = 1000, easing = androidx.compose.animation.core.FastOutSlowInEasing)
        )
    }

    Box(
        modifier = modifier,
        contentAlignment = Alignment.Center
    ) {
        Canvas(modifier = Modifier.size(140.dp)) {
            val strokeWidth = 16.dp.toPx()
            var startAngle = -90f
            
            if (totalCount == 0) {
                drawCircle(
                    color = Color.LightGray.copy(alpha = 0.3f),
                    style = Stroke(width = strokeWidth)
                )
                return@Canvas
            }

            threatsBySource.forEach { sc ->
                val sourceColor = when (sc.source) {
                    "Screen" -> RiskMedium
                    "Notification" -> RiskHigh
                    "Clipboard" -> RiskSafe
                    "VPN" -> RiskCritical
                    else -> Color(0xFF3B82F6)
                }
                val sweepAngle = (sc.count.toFloat() / totalCount) * 360f * animateStroke.value
                drawArc(
                    color = sourceColor,
                    startAngle = startAngle,
                    sweepAngle = sweepAngle,
                    useCenter = false,
                    style = Stroke(width = strokeWidth, cap = StrokeCap.Round)
                )
                startAngle += sweepAngle
            }
        }
        
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Text(
                text = "$totalCount",
                style = MaterialTheme.typography.titleLarge,
                fontWeight = FontWeight.Bold,
                color = MaterialTheme.colorScheme.onSurface
            )
            Text(
                text = "Threats",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
    }
}

@Composable
private fun LegendRow(
    sc: com.phishguard.data.dao.ThreatHistoryDao.SourceCount,
    totalCount: Int
) {
    val percentage = if (totalCount > 0) (sc.count.toFloat() / totalCount) * 100 else 0f
    val sourceColor = when (sc.source) {
        "Screen" -> RiskMedium
        "Notification" -> RiskHigh
        "Clipboard" -> RiskSafe
        "VPN" -> RiskCritical
        else -> MaterialTheme.colorScheme.primary
    }

    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Box(
            modifier = Modifier
                .size(8.dp)
                .background(sourceColor, shape = androidx.compose.foundation.shape.CircleShape)
        )
        Spacer(modifier = Modifier.width(8.dp))
        Text(
            text = sc.source,
            style = MaterialTheme.typography.bodySmall,
            fontWeight = FontWeight.Medium,
            modifier = Modifier.weight(1f)
        )
        Text(
            text = "${sc.count} (%.0f%%)".format(percentage),
            style = MaterialTheme.typography.bodySmall,
            fontWeight = FontWeight.Bold,
            color = sourceColor
        )
    }
}

@Composable
private fun ThreatTimelineSplineChart(
    threatsByDay: List<com.phishguard.data.dao.ThreatHistoryDao.DayCount>,
    modifier: Modifier = Modifier
) {
    val animateProgress = remember { Animatable(0f) }
    LaunchedEffect(threatsByDay) {
        animateProgress.animateTo(
            targetValue = 1f,
            animationSpec = tween(durationMillis = 1200, easing = androidx.compose.animation.core.FastOutSlowInEasing)
        )
    }

    val todayEpochDays = System.currentTimeMillis() / 86400000L
    val last7DaysData = remember(threatsByDay) {
        (0..6).map { i ->
            val targetDay = todayEpochDays - (6 - i)
            val matched = threatsByDay.firstOrNull { it.day == targetDay }
            matched?.count ?: 0
        }
    }
    
    val maxCount = remember(last7DaysData) {
        (last7DaysData.maxOrNull() ?: 0).coerceAtLeast(4)
    }

    val primaryColor = MaterialTheme.colorScheme.primary
    val gradientColor = primaryColor.copy(alpha = 0.15f)

    Canvas(modifier = modifier) {
        val width = size.width
        val height = size.height
        val spacing = width / 6f

        val gridLines = 4
        for (i in 0..gridLines) {
            val y = height * (i.toFloat() / gridLines)
            drawLine(
                color = Color.Gray.copy(alpha = 0.1f),
                start = androidx.compose.ui.geometry.Offset(0f, y),
                end = androidx.compose.ui.geometry.Offset(width, y),
                strokeWidth = 1.dp.toPx()
            )
        }

        if (last7DaysData.isEmpty()) return@Canvas

        val points = last7DaysData.mapIndexed { index, count ->
            val x = index * spacing
            val y = height - (count.toFloat() / maxCount) * height * 0.8f - (height * 0.1f)
            androidx.compose.ui.geometry.Offset(x, y)
        }

        val strokePath = Path()
        val fillPath = Path()

        if (points.isNotEmpty()) {
            strokePath.moveTo(points[0].x, points[0].y)
            fillPath.moveTo(points[0].x, height)
            fillPath.lineTo(points[0].x, points[0].y)

            for (i in 0 until points.size - 1) {
                val p0 = points[i]
                val p1 = points[i + 1]
                val controlPoint1 = androidx.compose.ui.geometry.Offset(p0.x + (p1.x - p0.x) / 2f, p0.y)
                val controlPoint2 = androidx.compose.ui.geometry.Offset(p0.x + (p1.x - p0.x) / 2f, p1.y)

                strokePath.cubicTo(
                    controlPoint1.x, controlPoint1.y,
                    controlPoint2.x, controlPoint2.y,
                    p1.x, p1.y
                )
                
                fillPath.cubicTo(
                    controlPoint1.x, controlPoint1.y,
                    controlPoint2.x, controlPoint2.y,
                    p1.x, p1.y
                )
            }
            fillPath.lineTo(points.last().x, height)
            fillPath.close()
        }

        drawPath(
            path = strokePath,
            color = primaryColor,
            style = Stroke(width = 3.dp.toPx(), cap = StrokeCap.Round)
        )

        drawPath(
            path = fillPath,
            brush = Brush.verticalGradient(
                colors = listOf(gradientColor, Color.Transparent),
                startY = 0f,
                endY = height
            )
        )

        points.forEachIndexed { index, offset ->
            if (index * spacing <= width * animateProgress.value) {
                drawCircle(
                    color = primaryColor,
                    radius = 5.dp.toPx(),
                    center = offset
                )
                drawCircle(
                    color = Color.White,
                    radius = 2.5.dp.toPx(),
                    center = offset
                )
            }
        }
    }
}
