/**
 * Proactive feature status dashboard composable.
 *
 * AGENT_ANDROID — Sprint 18: Cross-feature integration and conflict resolution (S18-T1)
 *
 * Displays the status of all proactive features (Screen Monitoring, Notification
 * Protection, URL Blocker, Clipboard Monitoring, Threat Badge Overlay) with
 * individual toggles, permission status indicators, and a "Quick Enable All" button.
 *
 * # Layout
 *
 * - Header: "Proactive Protection" title with summary status
 * - Quick Enable All button (prominent, primary color)
 * - Feature cards: each showing feature name, status, toggle, and permission state
 * - Status summary: "X of Y protections active"
 * - Success/error snackbar messages
 */
package com.phishguard.ui.proactive

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.net.VpnService
import android.os.Build
import android.provider.Settings
import android.util.Log
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.viewmodel.compose.viewModel
import com.phishguard.data.entity.SettingsEntity
import com.phishguard.scanner.FeatureStatus

/**
 * Data for a single feature card in the dashboard.
 */
private data class FeatureCardData(
    val name: String,
    val description: String,
    val icon: ImageVector,
    val iconTint: Color,
    val settingsKey: String,
    val status: FeatureStatus,
    val permissionIntent: (() -> Intent)? = null
)

/**
 * Proactive feature status dashboard screen.
 *
 * @param onNavigateToSettings Callback when user wants to go to detailed settings.
 * @param onNavigateToAppMonitoring Callback when user wants to configure app monitoring.
 * @param onNavigateToNotificationConfig Callback when user wants to configure notification apps.
 * @param onNavigateToVpnConfig Callback when user wants to configure VPN settings.
 * @param onNavigateToPrivacyDashboard Callback when user wants to view privacy dashboard.
 * @param onNavigateToThreatDashboard Callback when user wants to view threat dashboard.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ProactiveStatusDashboard(
    onNavigateToSettings: () -> Unit = {},
    onNavigateToAppMonitoring: () -> Unit = {},
    onNavigateToNotificationConfig: () -> Unit = {},
    onNavigateToVpnConfig: () -> Unit = {},
    onNavigateToPrivacyDashboard: () -> Unit = {},
    onNavigateToThreatDashboard: () -> Unit = {},
    onNavigateToAccessibilityOnboarding: () -> Unit = {},
    onNavigateToVpnOnboarding: () -> Unit = {},
    viewModel: ProactiveStatusViewModel = viewModel()
) {
    android.util.Log.d("ProactiveDashboard", "ProactiveStatusDashboard composed")
    val uiState by viewModel.uiState.collectAsState()
    val context = LocalContext.current
    val snackbarHostState = remember { SnackbarHostState() }

    // VPN permission launcher — uses ActivityResultContracts.StartActivityForResult
    // to properly handle the VPN permission grant result. When the user grants or
    // denies VPN permission, the callback refreshes the feature state so the UI
    // updates accordingly.
    //
    // IMPORTANT: The intent from VpnService.prepare() must be launched WITHOUT
    // FLAG_ACTIVITY_NEW_TASK when using an ActivityResultLauncher, because the
    // launcher needs to deliver the result back to the calling Activity. Adding
    // FLAG_ACTIVITY_NEW_TASK would start the VPN permission dialog in a separate
    // task, preventing the result from being delivered to the launcher callback.
    // The FLAG_ACTIVITY_NEW_TASK flag is only needed when starting from a
    // non-Activity context (e.g., a Service or BroadcastReceiver).
    val vpnPermissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.StartActivityForResult()
    ) { result ->
        // Refresh feature states after VPN permission result
        // The result.resultCode will be RESULT_OK if the user granted permission,
        // or RESULT_CANCELED if they denied it. Either way, we refresh to update
        // the UI to reflect the current permission state.
        // Use notifyPermissionChanged() instead of refresh() to ensure the
        // coordinator is properly initialized before refreshing.
        viewModel.notifyPermissionChanged()
    }


    // POST_NOTIFICATIONS permission launcher for Android 13+
    // This launcher handles the runtime permission request for posting notifications.
    // When the user grants or denies the permission, the callback immediately
    // notifies the coordinator so the dashboard state is updated without waiting
    // for the next lifecycle event (ON_RESUME).
    //
    // IMPORTANT: Using notifyPermissionChanged() instead of refresh() ensures
    // that even if the coordinator was not fully initialized when the ViewModel
    // was created (e.g., during cold start), it will be properly initialized
    // before the feature states are refreshed. This prevents the dashboard from
    // showing stale permission states after the user grants POST_NOTIFICATIONS.
    val notificationPermissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission()
    ) { granted ->
        // Immediately notify the coordinator of the permission change.
        // This ensures the dashboard reflects the new permission state
        // without waiting for the next lifecycle event.
        viewModel.notifyPermissionChanged()
    }


    // Refresh feature states when the screen is first composed, and when returning
    // from system Settings (e.g., Accessibility settings, Notification Listener settings,
    // VPN permission, Overlay permission).
    //
    // Uses a LifecycleEventObserver to detect when the activity resumes (ON_RESUME),
    // which happens when the user returns from system Settings after granting permissions.
    // This is critical because:
    // 1. User clicks "Grant" for Screen Monitoring → opens Accessibility Settings
    // 2. User enables the accessibility service and presses back
    // 3. Activity resumes → ON_RESUME fires → notifyPermissionChanged() is called
    // 4. Dashboard updates to show permission as granted
    //
    // Without this lifecycle observer, the dashboard would show stale permission states
    // until the user manually refreshes or re-enters the screen.
    //
    // We use notifyPermissionChanged() instead of refresh() because it has the safeguard
    // of initializing the coordinator if it was not yet fully initialized when the
    // ViewModel was created. This ensures the dashboard always reflects the current
    // permission state, even after cold start or force-stop.
    //
    // We also refresh on ON_START to catch cases where the lifecycle owner might skip
    // ON_RESUME (e.g., when the composable is first created after the lifecycle is already
    // in RESUMED state).
    //
    // Uses a LifecycleEventObserver to detect when the activity resumes (ON_RESUME),
    // which happens when the user returns from system Settings after granting permissions.
    // This is critical because:
    // 1. User clicks "Grant" for Screen Monitoring → opens Accessibility Settings
    // 2. User enables the accessibility service and presses back
    // 3. Activity resumes → ON_RESUME fires → notifyPermissionChanged() is called
    // 4. Dashboard updates to show permission as granted
    //
    // Without this lifecycle observer, the dashboard would show stale permission states
    // until the user manually refreshes or re-enters the screen.
    //
    // We use notifyPermissionChanged() instead of refresh() because it has the safeguard
    // of initializing the coordinator if it was not yet fully initialized when the
    // ViewModel was created. This ensures the dashboard always reflects the current
    // permission state, even after cold start or force-stop.
    //
    // We also refresh on ON_START to catch cases where the lifecycle owner might skip
    // ON_RESUME (e.g., when the composable is first created after the lifecycle is already
    // in RESUMED state).
    val lifecycleOwner = LocalLifecycleOwner.current
    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME || event == Lifecycle.Event.ON_START) {
                viewModel.notifyPermissionChanged()
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose {
            lifecycleOwner.lifecycle.removeObserver(observer)
        }
    }



    // Show success/error messages
    LaunchedEffect(uiState.successMessage) {
        uiState.successMessage?.let {
            snackbarHostState.showSnackbar(it, duration = SnackbarDuration.Short)
            viewModel.dismissSuccess()
        }
    }

    LaunchedEffect(uiState.errorMessage) {
        uiState.errorMessage?.let {
            snackbarHostState.showSnackbar(it, duration = SnackbarDuration.Long)
            viewModel.dismissError()
        }
    }

    Scaffold(
        snackbarHost = { SnackbarHost(snackbarHostState) },
        topBar = {
            // UI Enhancement #9: brand TopAppBar
            TopAppBar(
                title = {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(
                            imageVector = Icons.Default.Shield,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.size(22.dp)
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        Text(
                            "Proactive Protection",
                            fontWeight = FontWeight.ExtraBold,
                            color = MaterialTheme.colorScheme.primary
                        )
                    }
                },
                actions = {
                    IconButton(onClick = onNavigateToSettings) {
                        Icon(Icons.Default.Settings, contentDescription = "Settings")
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = MaterialTheme.colorScheme.surface
                )
            )
        }
    ) { padding ->
        if (uiState.isLoading) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(padding),
                contentAlignment = Alignment.Center
            ) {
                CircularProgressIndicator()
            }
        } else {
            LazyColumn(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(padding)
                    .padding(horizontal = 16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
                contentPadding = PaddingValues(bottom = 24.dp)
            ) {
                // Summary header
                item {
                    ProtectionSummaryCard(
                        activeCount = uiState.featuresState.activeFeatureCount,
                        totalCount = uiState.featuresState.totalFeatureCount,
                        anyActive = uiState.featuresState.anyFeatureActive
                    )
                }

                // Bulk Actions
                item {
                    BulkActionButtons(
                        enableEnabled = !uiState.quickEnableInProgress && uiState.featuresState.activeFeatureCount < uiState.featuresState.totalFeatureCount,
                        disableEnabled = !uiState.quickEnableInProgress && uiState.featuresState.enabledCount > 0,
                        inProgress = uiState.quickEnableInProgress,
                        onEnableClick = {
                            viewModel.quickEnableAll()
                            // Get permission intents
                            val permissionIntents = viewModel.getQuickEnablePermissionIntents()
                            
                            // Note: We don't start all intents at once because that would be chaotic.
                            // The user can grant permissions via the individual cards.
                            // But for "Enable All", we can at least start the first required one.
                            if (permissionIntents.isNotEmpty()) {
                                try {
                                    context.startActivity(permissionIntents.first())
                                } catch (e: Exception) {
                                    Log.e("ProactiveDashboard", "Failed to start first permission intent: ${e.message}")
                                }
                            }
                            
                            // Also request POST_NOTIFICATIONS runtime permission (Android 13+)
                            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                                val hasPostPermission = ContextCompat.checkSelfPermission(
                                    context,
                                    Manifest.permission.POST_NOTIFICATIONS
                                ) == PackageManager.PERMISSION_GRANTED
                                if (!hasPostPermission) {
                                    try {
                                        notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                                    } catch (e: Exception) {
                                        Log.e("ProactiveDashboard", "Failed to launch notification permission request: ${e.message}")
                                    }
                                }
                            }
                        },
                        onDisableClick = {
                            viewModel.disableAllProtections()
                        }
                    )
                }

                // Feature cards
                val featureCards = getFeatureCards(uiState.featuresState)
                items(featureCards) { card ->
                    FeatureCard(
                        card = card,
                        onToggle = { enabled ->
                            viewModel.toggleFeature(card.settingsKey, enabled)
                        },
                        onConfigure = when (card.settingsKey) {
                            SettingsEntity.KEY_SCREEN_MONITORING_ENABLED -> onNavigateToAppMonitoring
                            SettingsEntity.KEY_NOTIFICATION_PROTECTION_ENABLED -> onNavigateToNotificationConfig
                            SettingsEntity.KEY_VPN_BLOCKER_ENABLED -> onNavigateToVpnConfig
                            else -> null
                        },
                        onPermissionHelp = when (card.settingsKey) {
                            SettingsEntity.KEY_SCREEN_MONITORING_ENABLED -> {
                                {
                                    // Open system Accessibility settings
                                    val intent = Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)
                                    context.startActivity(intent)
                                }
                            }
                            SettingsEntity.KEY_NOTIFICATION_PROTECTION_ENABLED -> {
                                {
                                    // Notification Protection requires TWO permissions:
                                    // 1. Notification Listener Service (system settings) — enables URL extraction
                                    // 2. POST_NOTIFICATIONS runtime permission (Android 13+) — enables posting warnings
                                    //
                                    // First, open the Notification Listener settings if not already enabled.
                                    // Then, request the POST_NOTIFICATIONS runtime permission.
                                    // Both are needed for the feature to be fully active.
                                    
                                    // Step 1: Open Notification Listener settings
                                    try {
                                        val intent = Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)
                                        context.startActivity(intent)
                                    } catch (e: Exception) {
                                        Log.e("ProactiveDashboard", "Failed to open notification listener settings: ${e.message}")
                                    }
                                    
                                    // Step 2: Request POST_NOTIFICATIONS runtime permission (Android 13+)
                                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                                        val hasPostPermission = ContextCompat.checkSelfPermission(
                                            context,
                                            Manifest.permission.POST_NOTIFICATIONS
                                        ) == PackageManager.PERMISSION_GRANTED
                                        
                                        if (!hasPostPermission) {
                                            try {
                                                notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                                            } catch (e: Exception) {
                                                Log.e("ProactiveDashboard", "Failed to launch notification permission request: ${e.message}")
                                            }
                                        }
                                    }
                                }
                            }
                            SettingsEntity.KEY_VPN_BLOCKER_ENABLED -> {
                                {
                                    // Open VPN permission dialog using ActivityResultLauncher
                                    // VpnService.prepare() returns an Intent if permission hasn't been granted.
                                    // Using vpnPermissionLauncher ensures we get the result callback
                                    // so the feature state can be refreshed after the user grants/denies permission.
                                    //
                                    // CRITICAL: Do NOT add FLAG_ACTIVITY_NEW_TASK when using an
                                    // ActivityResultLauncher. The launcher needs to deliver the result
                                    // back to the calling Activity. Adding FLAG_ACTIVITY_NEW_TASK would
                                    // start the VPN permission dialog in a separate task, preventing
                                    // the result from being delivered to the launcher callback.
                                    try {
                                        val intent = VpnService.prepare(context)
                                        if (intent != null) {
                                            vpnPermissionLauncher.launch(intent)
                                        } else {
                                            // Permission already granted — refresh state to update UI
                                            viewModel.refresh()
                                        }
                                    } catch (e: Exception) {
                                        // Fallback: open VPN settings directly if VpnService.prepare() fails
                                        Log.e("ProactiveDashboard", "Failed to prepare VPN intent: ${e.message}")
                                        try {
                                            val fallbackIntent = Intent(Settings.ACTION_VPN_SETTINGS)
                                            context.startActivity(fallbackIntent)
                                        } catch (e2: Exception) {
                                            Log.e("ProactiveDashboard", "Failed to open VPN settings: ${e2.message}")
                                        }
                                    }
                                }
                            }



                            SettingsEntity.KEY_THREAT_BADGE_OVERLAY_ENABLED -> {
                                {
                                    // Open overlay permission settings
                                    val intent = Intent(
                                        Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                                        Uri.parse("package:${context.packageName}")
                                    ).apply {
                                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                                    }
                                    context.startActivity(intent)
                                }
                            }
                            else -> null
                        }
                    )
                }

                // Navigation links
                item {
                    Spacer(modifier = Modifier.height(8.dp))
                    Text(
                        "Dashboards",
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.padding(vertical = 8.dp)
                    )
                }

                item {
                    DashboardLinkCard(
                        title = "Threat Dashboard",
                        description = "View all detected threats from all sources",
                        icon = Icons.Default.Shield,
                        onClick = onNavigateToThreatDashboard
                    )
                }

                item {
                    DashboardLinkCard(
                        title = "Privacy Dashboard",
                        description = "Review what data is being monitored",
                        icon = Icons.Default.PrivacyTip,
                        onClick = onNavigateToPrivacyDashboard
                    )
                }
            }
        }
    }
}

/**
 * Summary card showing overall protection status.
 */
@Composable
private fun ProtectionSummaryCard(
    activeCount: Int,
    totalCount: Int,
    anyActive: Boolean
) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(
            containerColor = if (anyActive)
                MaterialTheme.colorScheme.primaryContainer
            else
                MaterialTheme.colorScheme.surfaceVariant
        )
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(20.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            // UI Enhancement #8: progress ring showing X/Y active
            Box(
                modifier = Modifier.size(52.dp),
                contentAlignment = Alignment.Center
            ) {
                CircularProgressIndicator(
                    progress = { if (totalCount > 0) activeCount.toFloat() / totalCount else 0f },
                    modifier = Modifier.size(52.dp),
                    color = if (anyActive) MaterialTheme.colorScheme.primary
                            else MaterialTheme.colorScheme.outline,
                    strokeWidth = 4.dp,
                    trackColor = MaterialTheme.colorScheme.surfaceVariant
                )
                Text(
                    text = "$activeCount/$totalCount",
                    style = MaterialTheme.typography.labelSmall,
                    fontWeight = FontWeight.Bold,
                    color = if (anyActive) MaterialTheme.colorScheme.onPrimaryContainer
                            else MaterialTheme.colorScheme.onSurfaceVariant
                )
            }

            Spacer(modifier = Modifier.width(16.dp))

            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = if (anyActive) "Protection active"
                    else "Protection needs setup",
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold,
                    color = if (anyActive) MaterialTheme.colorScheme.onPrimaryContainer
                    else MaterialTheme.colorScheme.onSurfaceVariant
                )
                Spacer(modifier = Modifier.height(4.dp))
                Text(
                    text = "$activeCount of $totalCount protections active",
                    style = MaterialTheme.typography.bodyMedium,
                    color = if (anyActive) MaterialTheme.colorScheme.onPrimaryContainer.copy(alpha = 0.8f)
                    else MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.8f)
                )
            }
        }
    }
}

/**
 * Bulk action buttons (Enable All / Disable All).
 */
@Composable
private fun BulkActionButtons(
    enableEnabled: Boolean,
    disableEnabled: Boolean,
    inProgress: Boolean,
    onEnableClick: () -> Unit,
    onDisableClick: () -> Unit
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .height(56.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        // Enable All Button
        Button(
            onClick = onEnableClick,
            enabled = enableEnabled && !inProgress,
            modifier = Modifier
                .weight(1f)
                .fillMaxHeight(),
            shape = RoundedCornerShape(16.dp),
            colors = ButtonDefaults.buttonColors(
                containerColor = MaterialTheme.colorScheme.primary
            )
        ) {
            if (inProgress) {
                CircularProgressIndicator(
                    modifier = Modifier.size(20.dp),
                    color = MaterialTheme.colorScheme.onPrimary,
                    strokeWidth = 2.dp
                )
            } else {
                Icon(
                    imageVector = Icons.Default.PlayArrow,
                    contentDescription = null,
                    modifier = Modifier.size(20.dp)
                )
                Spacer(modifier = Modifier.width(8.dp))
                Text(
                    "Enable All",
                    style = MaterialTheme.typography.labelLarge,
                    fontWeight = FontWeight.Bold
                )
            }
        }

        // Disable All Button
        OutlinedButton(
            onClick = onDisableClick,
            enabled = disableEnabled && !inProgress,
            modifier = Modifier
                .weight(1f)
                .fillMaxHeight(),
            shape = RoundedCornerShape(16.dp),
            colors = ButtonDefaults.outlinedButtonColors(
                contentColor = MaterialTheme.colorScheme.error
            ),
            border = androidx.compose.foundation.BorderStroke(
                1.dp, 
                if (disableEnabled) MaterialTheme.colorScheme.error.copy(alpha = 0.5f)
                else MaterialTheme.colorScheme.outline.copy(alpha = 0.12f)
            )
        ) {
            Icon(
                imageVector = Icons.Default.Stop,
                contentDescription = null,
                modifier = Modifier.size(20.dp)
            )
            Spacer(modifier = Modifier.width(8.dp))
            Text(
                "Disable All",
                style = MaterialTheme.typography.labelLarge,
                fontWeight = FontWeight.Bold
            )
        }
    }
}

/**
 * Card for a single proactive feature.
 * UI Enhancement #11: squircle icon + animated color on toggle.
 * UI Enhancement #7: pulsing status dot when active.
 */
@Composable
private fun FeatureCard(
    card: FeatureCardData,
    onToggle: (Boolean) -> Unit,
    onConfigure: (() -> Unit)?,
    onPermissionHelp: (() -> Unit)?
) {
    // UI Enhancement #11: animated color transitions when feature is toggled
    val iconBgColor by animateColorAsState(
        targetValue = if (card.status.active) card.iconTint.copy(alpha = 0.15f)
                      else MaterialTheme.colorScheme.surfaceVariant,
        animationSpec = tween(durationMillis = 300),
        label = "iconBg_${card.settingsKey}"
    )
    val iconTintColor by animateColorAsState(
        targetValue = if (card.status.active) card.iconTint
                      else MaterialTheme.colorScheme.onSurfaceVariant,
        animationSpec = tween(durationMillis = 300),
        label = "iconTint_${card.settingsKey}"
    )
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.surface
        ),
        elevation = CardDefaults.cardElevation(defaultElevation = 1.dp)
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp)
        ) {
            // Header row: icon, name, toggle
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically
            ) {
                // UI Enhancement #11: squircle (RoundedCornerShape) instead of CircleShape
                Box(
                    modifier = Modifier
                        .size(40.dp)
                        .clip(RoundedCornerShape(12.dp))
                        .background(iconBgColor),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(
                        imageVector = card.icon,
                        contentDescription = null,
                        tint = iconTintColor,
                        modifier = Modifier.size(24.dp)
                    )
                }

                Spacer(modifier = Modifier.width(12.dp))

                // Name and description
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = card.name,
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.SemiBold
                    )
                    Text(
                        text = card.description,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1
                    )
                }

                // Toggle switch
                Switch(
                    checked = card.status.enabled,
                    onCheckedChange = onToggle,
                    enabled = true
                )
            }

            // Status row
            Spacer(modifier = Modifier.height(8.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically
            ) {
                // UI Enhancement #7: pulsing dot when feature is active
                val isActive = card.status.active
                val pulseTrans = rememberInfiniteTransition(label = "dot_${card.settingsKey}")
                val dotScale by pulseTrans.animateFloat(
                    initialValue = 1f,
                    targetValue = if (isActive) 1.6f else 1f,
                    animationSpec = infiniteRepeatable(
                        animation = tween(700),
                        repeatMode = RepeatMode.Reverse
                    ),
                    label = "dotScale_${card.settingsKey}"
                )
                val dotColor = when {
                    card.status.active                                    -> Color(0xFF4CAF50)
                    card.status.enabled && !card.status.permissionGranted -> Color(0xFFFF9800)
                    else                                                  -> Color(0xFF9E9E9E)
                }
                Box(
                    modifier = Modifier
                        .size((8 * (if (isActive) dotScale else 1f)).dp)
                        .clip(CircleShape)
                        .background(dotColor)
                )
                Spacer(modifier = Modifier.width(8.dp))
                Text(
                    text = card.status.statusMessage,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )

                Spacer(modifier = Modifier.weight(1f))

                // Action buttons
                // Show "Grant" button when permission is not granted, regardless of whether
                // the feature is enabled in settings. This allows users to grant permissions
                // proactively before enabling the feature.
                if (!card.status.permissionGranted && onPermissionHelp != null) {
                    TextButton(
                        onClick = onPermissionHelp,
                        contentPadding = PaddingValues(horizontal = 8.dp, vertical = 4.dp)
                    ) {
                        Icon(
                            Icons.Default.Help,
                            contentDescription = "Grant permission",
                            modifier = Modifier.size(16.dp)
                        )
                        Spacer(modifier = Modifier.width(4.dp))
                        Text("Grant", style = MaterialTheme.typography.bodySmall)
                    }
                }


                if (card.status.active && onConfigure != null) {
                    TextButton(
                        onClick = onConfigure,
                        contentPadding = PaddingValues(horizontal = 8.dp, vertical = 4.dp)
                    ) {
                        Text("Configure", style = MaterialTheme.typography.bodySmall)
                    }
                }
            }
        }
    }
}

/**
 * Dashboard link card for navigating to sub-dashboards.
 */
@Composable
private fun DashboardLinkCard(
    title: String,
    description: String,
    icon: ImageVector,
    onClick: () -> Unit
) {
    Card(
        onClick = onClick,
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.surface
        ),
        elevation = CardDefaults.cardElevation(defaultElevation = 1.dp)
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.primary,
                modifier = Modifier.size(24.dp)
            )
            Spacer(modifier = Modifier.width(12.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = title,
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.SemiBold
                )
                Text(
                    text = description,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
            Icon(
                imageVector = Icons.Default.ChevronRight,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
    }
}

/**
 * Get the list of feature cards based on the current feature states.
 */
private fun getFeatureCards(state: com.phishguard.scanner.ProactiveFeaturesState): List<FeatureCardData> {
    return listOf(
        FeatureCardData(
            name = "Screen Monitoring",
            description = "Detect URLs on screen in real-time",
            icon = Icons.Default.Visibility,
            iconTint = Color(0xFF2196F3), // Blue
            settingsKey = SettingsEntity.KEY_SCREEN_MONITORING_ENABLED,
            status = state.screenMonitoring
        ),
        FeatureCardData(
            name = "Notification Protection",
            description = "Scan URLs in notifications from chat apps",
            icon = Icons.Default.Notifications,
            iconTint = Color(0xFF9C27B0), // Purple
            settingsKey = SettingsEntity.KEY_NOTIFICATION_PROTECTION_ENABLED,
            status = state.notificationProtection
        ),
        FeatureCardData(
            name = "URL Blocker (VPN)",
            description = "Block unsafe URLs before they load",
            icon = Icons.Default.VpnLock,
            iconTint = Color(0xFFF44336), // Red
            settingsKey = SettingsEntity.KEY_VPN_BLOCKER_ENABLED,
            status = state.urlBlocker
        ),
        FeatureCardData(
            name = "Clipboard Monitoring",
            description = "Scan URLs when copied to clipboard",
            icon = Icons.Default.ContentCopy,
            iconTint = Color(0xFF4CAF50), // Green
            settingsKey = SettingsEntity.KEY_CLIPBOARD_MONITORING_ENABLED,
            status = state.clipboardMonitoring
        ),
        FeatureCardData(
            name = "Threat Badge Overlay",
            description = "Show shield icons next to unsafe URLs",
            icon = Icons.Default.Shield,
            iconTint = Color(0xFFFF9800), // Orange
            settingsKey = SettingsEntity.KEY_THREAT_BADGE_OVERLAY_ENABLED,
            status = state.threatBadgeOverlay
        )
    )
}
