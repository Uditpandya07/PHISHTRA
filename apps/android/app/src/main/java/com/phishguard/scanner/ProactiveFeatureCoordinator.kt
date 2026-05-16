/**
 * Proactive feature coordinator for cross-feature integration and conflict resolution.
 *
 * AGENT_ANDROID — Sprint 18: Cross-feature integration and conflict resolution (S18-T1)
 *
 * Integrates all proactive features (Accessibility Service, notification listener,
 * VPN blocker, clipboard monitor) into a cohesive protection system. Ensures
 * features work together without conflicts and provide consistent user experience.
 *
 * # Responsibilities
 *
 * 1. **Feature lifecycle management**: Start/stop all proactive features.
 * 2. **Duplicate work prevention**: Same URL detected by multiple features is
 *    scanned only once via the shared scan result cache.
 * 3. **Cross-feature result sharing**: One scan result is used by badge overlay,
 *    notification warning, and VPN blocker.
 * 4. **Feature priority**: VPN blocker has highest priority (prevents URL from
 *    loading), followed by notification warnings, then badge overlays.
 * 5. **Feature dependency management**: Ensures features can coexist without
 *    conflicts (e.g., Accessibility + VPN, notification listener + VPN).
 * 6. **Unified settings**: Single settings section for all proactive features.
 * 7. **Feature status dashboard**: Shows which features are active, which
 *    permissions are granted, which are pending.
 * 8. **Quick Enable All**: Enables all proactive features with a single tap.
 *
 * # Feature Priority
 *
 * 1. VPN Blocker (highest) — prevents URL from loading at network level
 * 2. Notification Tap Interception — blocks URL before it opens in browser
 * 3. Pre-Open Warning Notifications — warns user before they open chat
 * 4. Threat Badge Overlays — shows visual indicator on screen
 * 5. Clipboard Monitor — scans copied URLs
 *
 * # Privacy
 *
 * - No user data is shared between features beyond scan results.
 * - Each feature maintains its own privacy safeguards.
 * - The coordinator only manages lifecycle and result sharing.
 */
package com.phishguard.scanner

import android.Manifest
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.VpnService
import android.os.Build
import android.provider.Settings
import android.util.Log
import androidx.core.content.ContextCompat
import com.phishguard.data.AppDatabase
import com.phishguard.data.entity.SettingsEntity
import com.phishguard.vpn.UrlBlockingEngine
import com.phishguard.vpn.VpnStatusManager
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Status of a proactive feature.
 */
data class FeatureStatus(
    /** Whether the feature is enabled in settings. */
    val enabled: Boolean,
    /** Whether the feature is currently active (permission granted + running). */
    val active: Boolean,
    /** Whether the required permission is granted. */
    val permissionGranted: Boolean,
    /** A human-readable status message. */
    val statusMessage: String,
    /** The feature's priority level (higher = more important). */
    val priority: Int
)

/**
 * State of all proactive features.
 */
data class ProactiveFeaturesState(
    /** Screen monitoring (Accessibility Service). */
    val screenMonitoring: FeatureStatus = FeatureStatus(false, false, false, "Disabled", 3),
    /** Notification protection (Notification Listener). */
    val notificationProtection: FeatureStatus = FeatureStatus(false, false, false, "Disabled", 4),
    /** URL blocker (VPN Service). */
    val urlBlocker: FeatureStatus = FeatureStatus(false, false, false, "Disabled", 5),
    /** Clipboard monitoring. */
    val clipboardMonitoring: FeatureStatus = FeatureStatus(false, false, false, "Disabled", 2),
    /** Threat badge overlay (System Alert Window). */
    val threatBadgeOverlay: FeatureStatus = FeatureStatus(false, false, false, "Disabled", 1),
    /** Whether all features are being enabled (Quick Enable All in progress). */
    val quickEnableInProgress: Boolean = false,
    /** Whether any feature is currently active. */
    val anyFeatureActive: Boolean = false,
    /** Number of active features. */
    val activeFeatureCount: Int = 0,
    /** Number of enabled features (in settings). */
    val enabledCount: Int = 0,
    /** Total number of features. */
    val totalFeatureCount: Int = 5
)

/**
 * Coordinates all proactive features to ensure they work together without conflicts.
 *
 * This is the central manager for the proactive protection system. It handles:
 * - Feature lifecycle (start/stop)
 * - Cross-feature result sharing via SharedScanResultCache
 * - Feature conflict resolution
 * - Unified settings management
 * - Quick Enable All flow
 */
class ProactiveFeatureCoordinator(
    private val context: Context,
    private val database: AppDatabase,
    private val sharedCache: SharedScanResultCache,
    private val urlBlockingEngine: UrlBlockingEngine? = null,
    private val vpnStatusManager: VpnStatusManager? = null
) {
    private val TAG = "ProactiveFeatureCoordinator"
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    private val _state = MutableStateFlow(ProactiveFeaturesState())
    val state: StateFlow<ProactiveFeaturesState> = _state.asStateFlow()

    // Feature-specific managers (lazily initialized)
    private var clipboardMonitor: ClipboardMonitor? = null

    /** Whether the coordinator has been initialized. */
    private val isInitialized = AtomicBoolean(false)

    /**
     * Initialize the coordinator.
     *
     * Loads settings, checks permission states, and updates feature statuses.
     * Also auto-starts services (ClipboardMonitor, ThreatBadgeOverlay) based on
     * saved settings so that previously enabled features are active immediately
     * after app restart without requiring the user to toggle them again.
     *
     * This method is idempotent — calling it multiple times is safe and will
     * only perform initialization once.
     */
    suspend fun initialize() {
        if (!isInitialized.compareAndSet(false, true)) {
            Log.d(TAG, "ProactiveFeatureCoordinator already initialized, skipping")
            return
        }

        Log.i(TAG, "Initializing ProactiveFeatureCoordinator")

        // Initialize shared cache
        sharedCache.initialize()

        // Load settings and update feature states
        refreshAllFeatureStatesNow()

        // ── Auto-start services based on saved settings ─────────────────────
        // This ensures that features which were previously enabled by the user
        // are automatically started after app restart, without requiring the
        // user to manually toggle them again.
        val settingsDao = database.settingsDao()

        // Auto-start ClipboardMonitor if clipboard monitoring was enabled
        val clipboardEnabled = settingsDao.getBoolean(
            SettingsEntity.KEY_CLIPBOARD_MONITORING_ENABLED, false
        )
        if (clipboardEnabled) {
            startClipboardMonitor()
        }

        // Auto-start ThreatBadgeOverlay if overlay was enabled and permission granted
        val overlayEnabled = settingsDao.getBoolean(
            SettingsEntity.KEY_THREAT_BADGE_OVERLAY_ENABLED, false
        )
        if (overlayEnabled) {
            startThreatBadgeOverlay()
        }

        // BUG-12 FIX: Auto-start NotificationListenerService if notification
        // protection was enabled. This ensures the service is started after
        // app restart so the binding retry mechanism can attempt to connect.
        val notificationProtectionEnabled = settingsDao.getBoolean(
            SettingsEntity.KEY_NOTIFICATION_PROTECTION_ENABLED, false
        )
        if (notificationProtectionEnabled) {
            startNotificationListenerService()
        }

        // BUG-5/BUG-12 FIX: Auto-start ScreenMonitorAccessibilityService if
        // screen monitoring was enabled. This ensures the service is started
        // after app restart so the system can bind to it again. After force-stop,
        // the system clears the accessibility service binding, but starting the
        // service explicitly can help re-establish the connection.
        val screenMonitoringEnabled = settingsDao.getBoolean(
            SettingsEntity.KEY_SCREEN_MONITORING_ENABLED, false
        )
        if (screenMonitoringEnabled) {
            startScreenMonitorAccessibilityService()
        }

        // BUG-10/BUG-11 FIX (Sprint 17): Auto-start PhishGuardVpnService if
        // VPN blocker was enabled. This ensures the VPN service is started
        // after app restart so it can intercept and block unsafe URLs at the
        // network level. Without this, the VPN service would never be started
        // automatically, leaving the user unprotected even though they had
        // previously enabled the VPN blocker.
        //
        // The VPN service requires explicit user consent via VpnService.prepare().
        // If the user has already granted VPN permission (prepare() returns null),
        // we can start the service directly. If permission hasn't been granted,
        // we log a warning so the user can be prompted to grant it.
        val vpnBlockerEnabled = settingsDao.getBoolean(
            SettingsEntity.KEY_VPN_BLOCKER_ENABLED, false
        )
        if (vpnBlockerEnabled) {
            startVpnService()
        }

        Log.i(TAG, "ProactiveFeatureCoordinator initialized. Active features: ${_state.value.activeFeatureCount}")
    }

    /**
     * Refresh the state of all proactive features.
     *
     * Checks settings and permission states for each feature.
     * This is a fire-and-forget call that launches a coroutine on the IO dispatcher.
     * For immediate state updates (e.g., after a permission grant callback),
     * use [refreshAllFeatureStatesNow] directly.
     */
    fun refreshAllFeatureStates() {
        scope.launch {
            refreshAllFeatureStatesNow()
        }
    }

    /**
     * Notify the coordinator that a permission state has changed.
     *
     * This is a convenience method that immediately refreshes all feature states
     * to reflect the new permission state. It should be called after:
     * - POST_NOTIFICATIONS permission is granted/denied (Android 13+)
     * - User returns from system Settings (Accessibility, Notification Listener, etc.)
     * - VPN permission is granted/denied
     * - Overlay permission is granted/denied
     *
     * Unlike [refreshAllFeatureStates], this method ensures the state is updated
     * even if the coordinator was not fully initialized when the ViewModel was created.
     */
    fun notifyPermissionChanged() {
        scope.launch {
            // Ensure coordinator is initialized
            if (!isInitialized.get()) {
                initialize()
            } else {
                refreshAllFeatureStatesNow()
            }
        }
    }

    private suspend fun refreshAllFeatureStatesNow() {
        val settingsDao = database.settingsDao()

        val screenMonitoringEnabled = settingsDao.getBoolean(
            SettingsEntity.KEY_SCREEN_MONITORING_ENABLED, true
        )
        val notificationProtectionEnabled = settingsDao.getBoolean(
            SettingsEntity.KEY_NOTIFICATION_PROTECTION_ENABLED, true
        )
        val urlBlockerEnabled = settingsDao.getBoolean(
            SettingsEntity.KEY_VPN_BLOCKER_ENABLED, false
        )
        val clipboardMonitoringEnabled = settingsDao.getBoolean(
            SettingsEntity.KEY_CLIPBOARD_MONITORING_ENABLED, false
        )
        val threatBadgeOverlayEnabled = settingsDao.getBoolean(
            SettingsEntity.KEY_THREAT_BADGE_OVERLAY_ENABLED, false
        )

        val screenMonitoring = createFeatureStatus(
            enabled = screenMonitoringEnabled,
            permissionCheck = { isAccessibilityServiceEnabled() },
            permissionLabel = "Accessibility Service",
            priority = 3
        )

        // Notification Protection requires BOTH the Notification Listener service
        // AND the POST_NOTIFICATIONS runtime permission (Android 13+).
        // The Notification Listener service enables URL extraction from notifications,
        // while POST_NOTIFICATIONS allows the app to post warning notifications
        // about detected phishing URLs. Both are required for the feature to be active.
        val notificationProtection = createFeatureStatus(
            enabled = notificationProtectionEnabled,
            permissionCheck = { isNotificationListenerEnabled() && isNotificationPostPermissionGranted() },
            permissionLabel = "Notification Access + Post Permission",
            priority = 4
        )

        val urlBlocker = createFeatureStatus(
            enabled = urlBlockerEnabled,
            permissionCheck = { isVpnPermissionGranted() },
            permissionLabel = "VPN Permission",
            priority = 5
        )

        val clipboardMonitoring = createFeatureStatus(
            enabled = clipboardMonitoringEnabled,
            permissionCheck = { true }, // No special permission needed
            permissionLabel = "",
            priority = 2
        )

        val threatBadgeOverlay = createFeatureStatus(
            enabled = threatBadgeOverlayEnabled,
            permissionCheck = { isOverlayPermissionGranted() },
            permissionLabel = "Display Overlay",
            priority = 1
        )

        val activeFeatures = listOf(screenMonitoring, notificationProtection, urlBlocker, clipboardMonitoring, threatBadgeOverlay)
            .count { it.active }

        val enabledFeatures = listOf(screenMonitoring, notificationProtection, urlBlocker, clipboardMonitoring, threatBadgeOverlay)
            .count { it.enabled }

        _state.value = ProactiveFeaturesState(
            screenMonitoring = screenMonitoring,
            notificationProtection = notificationProtection,
            urlBlocker = urlBlocker,
            clipboardMonitoring = clipboardMonitoring,
            threatBadgeOverlay = threatBadgeOverlay,
            anyFeatureActive = activeFeatures > 0,
            activeFeatureCount = activeFeatures,
            enabledCount = enabledFeatures
        )
    }

    /**
     * Create a FeatureStatus with permission check.
     *
     * IMPORTANT: Even when the feature is disabled in settings, we still check
     * the actual system-level permission. This ensures the dashboard can show
     * the correct permission state (e.g., "Granted" vs "Not Granted") regardless
     * of whether the feature toggle is on or off. Without this, the "Grant" button
     * would always show for disabled features, making it appear broken when the
     * user grants permission but the UI doesn't update because the feature is
     * still disabled.
     */
    private fun createFeatureStatus(
        enabled: Boolean,
        permissionCheck: () -> Boolean,
        permissionLabel: String,
        priority: Int
    ): FeatureStatus {
        // Always check the actual system-level permission, even when the feature
        // is disabled. This allows the dashboard to accurately reflect the
        // permission state so the "Grant" button can be shown/hidden correctly.
        val permissionGranted = permissionCheck()

        if (!enabled) {
            return FeatureStatus(
                enabled = false,
                active = false,
                permissionGranted = permissionGranted,
                statusMessage = if (permissionGranted) "Disabled (permission granted)" else "Disabled",
                priority = priority
            )
        }

        if (!permissionGranted) {
            return FeatureStatus(
                enabled = true,
                active = false,
                permissionGranted = false,
                statusMessage = "Permission required: $permissionLabel",
                priority = priority
            )
        }

        return FeatureStatus(
            enabled = true,
            active = true,
            permissionGranted = true,
            statusMessage = "Active",
            priority = priority
        )
    }

    /** In-memory set of user-allowed domains for zero-latency verification. */
    private val inMemoryAllowedDomains = java.util.concurrent.ConcurrentHashMap.newKeySet<String>()

    /**
     * Handle a scan result from any proactive feature.
     *
     * Shares the result across all features:
     * 1. Store in shared cache (prevents duplicate scanning)
     * 2. If VPN blocker is active, update blocklist
     * 3. If badge overlay is active, update badge state
     * 4. If notification protection is active, update warning state
     *
     * @param url The URL that was scanned.
     * @param result The scan result.
     * @param sourceFeature The feature that detected this URL.
     */
    fun onScanResult(
        url: String,
        result: ScannerService.ScanResult,
        sourceFeature: String,
        sourcePackage: String = ""
    ) {
        val normalizedDomain = result.domain.lowercase().trim()
        if (inMemoryAllowedDomains.contains(normalizedDomain)) {
            sharedCache.put(
                url = url,
                domain = result.domain,
                riskLevel = "Allowed",
                riskScore = 0.0,
                action = "Allow",
                explanationSummary = "Domain allowed by user via in-memory allowlist",
                matchedSignals = emptyList(),
                sourceFeature = sourceFeature,
                rawJson = """{"decision":{"risk_level":"Allowed","action":"Allow"}}"""
            )
            Log.i(TAG, "Skipping blocking — domain ${result.domain} is in in-memory allowlist")
            return
        }

        // 1. Store in shared cache
        sharedCache.putFromScanResult(url, result, sourceFeature)

        // 2. If VPN blocker is active, update blocklist for unsafe results
        val riskLevel = result.riskLevel.uppercase()
        if (_state.value.urlBlocker.active && urlBlockingEngine != null) {
            if (riskLevel in listOf("HIGH", "CRITICAL", "DANGEROUS", "BLOCKED")) {
                urlBlockingEngine.blockDomain(
                    domain = result.domain,
                    riskLevel = riskLevel,
                    source = sourceFeature
                )
                Log.i(TAG, "VPN blocklist updated: ${result.domain} (risk: $riskLevel, source: $sourceFeature)")
            }
        }

        // If the URL is actively loaded in Chrome/Browser (not a messaging app), proactively launch the blocking page
        if (sourcePackage.contains("chrome") || sourcePackage.contains("browser") || sourcePackage.contains("firefox") || sourcePackage.contains("edge")) {
            if (riskLevel in listOf("HIGH", "CRITICAL", "DANGEROUS", "BLOCKED")) {
                scope.launch {
                    try {
                        val isAllowed = inMemoryAllowedDomains.contains(normalizedDomain) || (database.allowBlockDao().getByDomain(result.domain)?.let { !it.isBlocked } ?: false)
                        if (!isAllowed) {
                            val overlayIntent = com.phishguard.ui.blocked.BlockedUrlOverlayActivity.createIntent(
                                context = context,
                                detectedUrl = url,
                                domain = result.domain,
                                riskLevel = result.riskLevel,
                                explanationSummary = result.explanationSummary,
                                sourcePackage = sourcePackage,
                                sourceApp = "PhishGuard Browser Protection",
                                scanResultJson = result.rawJson
                            ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                            context.startActivity(overlayIntent)
                            Log.i(TAG, "Proactively launched BlockedUrlOverlayActivity for browser navigation to ${result.domain}")
                        } else {
                            Log.i(TAG, "Skipping BlockedUrlOverlayActivity launch — domain ${result.domain} is in allowlist")
                        }
                    } catch (e: Exception) {
                        Log.e(TAG, "Failed to launch BlockedUrlOverlayActivity: ${e.message}", e)
                    }
                }
            }
        }

        // 3. If badge overlay is active, the badge manager will pick up
        //    the result from the shared cache on next refresh cycle

        // 4. If notification protection is active, the notification manager
        //    will pick up the result from the shared cache

        Log.i(TAG, "Scan result shared across features: ${result.domain} (risk: ${result.riskLevel}, source: $sourceFeature)")
    }

    /**
     * Handle a domain allow action from any feature.
     *
     * Updates all features that maintain allowlists:
     * 1. VPN blocker allowlist
     * 2. Badge overlay state
     * 3. Notification warning state
     *
     * @param domain The domain to allow.
     * @param sourceFeature The feature that initiated the allow action.
     */
    fun onDomainAllowed(domain: String, sourceFeature: String) {
        val normalizedDomain = domain.lowercase().trim()
        inMemoryAllowedDomains.add(normalizedDomain)

        // Update VPN blocker allowlist
        if (_state.value.urlBlocker.active && urlBlockingEngine != null) {
            urlBlockingEngine.allowDomain(domain, "user:$sourceFeature")
            Log.i(TAG, "VPN allowlist updated: $domain (source: $sourceFeature)")
        }

        // Update shared cache to reflect allowed state
        val cached = sharedCache.getByDomain(domain)
        if (cached != null) {
            sharedCache.put(
                url = cached.url,
                domain = cached.domain,
                riskLevel = "Allowed",
                riskScore = 0.0,
                action = "Allow",
                explanationSummary = "Domain allowed by user via ${FeatureSource.label(sourceFeature)}",
                matchedSignals = emptyList(),
                sourceFeature = sourceFeature,
                rawJson = """{"decision":{"risk_level":"Allowed","action":"Allow"}}"""
            )
        }
    }

    /**
     * Handle a domain block action from any feature.
     *
     * Updates all features that maintain blocklists:
     * 1. VPN blocker blocklist
     * 2. Badge overlay state
     * 3. Notification warning state
     *
     * @param domain The domain to block.
     * @param sourceFeature The feature that initiated the block action.
     */
    fun onDomainBlocked(domain: String, sourceFeature: String) {
        // Update VPN blocker blocklist
        if (_state.value.urlBlocker.active && urlBlockingEngine != null) {
            urlBlockingEngine.blockDomain(domain, "BLOCKED", sourceFeature)
            Log.i(TAG, "VPN blocklist updated: $domain (source: $sourceFeature)")
        }

        // Update shared cache to reflect blocked state
        val cached = sharedCache.getByDomain(domain)
        if (cached != null) {
            sharedCache.put(
                url = cached.url,
                domain = cached.domain,
                riskLevel = "Blocked",
                riskScore = 1.0,
                action = "Block",
                explanationSummary = "Domain blocked by user via ${FeatureSource.label(sourceFeature)}",
                matchedSignals = emptyList(),
                sourceFeature = sourceFeature,
                rawJson = """{"decision":{"risk_level":"Blocked","action":"Block"}}"""
            )
        }
    }

    /**
     * Enable all proactive features sequentially.
     *
     * Shows permission prompts in the correct order:
     * 1. Notification Access (most commonly granted)
     * 2. POST_NOTIFICATIONS runtime permission (Android 13+)
     * 3. Accessibility Service
     * 4. Display Overlay (SYSTEM_ALERT_WINDOW)
     * 5. VPN Permission
     *
     * Clipboard monitoring requires no special permission.
     *
     * NOTE: This method returns ONLY system settings intents (Notification Listener,
     * Accessibility, Overlay, VPN). The POST_NOTIFICATIONS runtime permission
     * cannot be requested via an Intent — it must be requested via
     * ActivityResultContracts.RequestPermission. The caller (ProactiveStatusDashboard)
     * is responsible for launching the POST_NOTIFICATIONS permission request
     * separately using the notificationPermissionLauncher.
     *
     * @return List of intents to open for permission prompts, in order.
     */
    fun getQuickEnablePermissionIntents(): List<Intent> {
        val intents = mutableListOf<Intent>()

        // 1. Notification Access
        if (!isNotificationListenerEnabled()) {
            val intent = Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            intents.add(intent)
        }

        // 2. Accessibility Service
        if (!isAccessibilityServiceEnabled()) {
            val intent = Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            intents.add(intent)
        }

        // 3. Display Overlay
        if (!isOverlayPermissionGranted()) {
            val intent = Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION).apply {
                data = android.net.Uri.parse("package:${context.packageName}")
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            intents.add(intent)
        }

        // 4. VPN Permission
        if (!isVpnPermissionGranted()) {
            val intent = VpnService.prepare(context)
            if (intent != null) {
                intents.add(intent)
            }
        }

        return intents
    }

    /**
     * Enable all proactive features in settings (without permission prompts).
     *
     * This enables the features in settings. The user still needs to grant
     * permissions for each feature to become active.
     */
    fun enableAllFeatures() {
        val settingsDao = database.settingsDao()
        scope.launch {
            settingsDao.setBoolean(SettingsEntity.KEY_SCREEN_MONITORING_ENABLED, true)
            settingsDao.setBoolean(SettingsEntity.KEY_NOTIFICATION_PROTECTION_ENABLED, true)
            settingsDao.setBoolean(SettingsEntity.KEY_VPN_BLOCKER_ENABLED, true)
            settingsDao.setBoolean(SettingsEntity.KEY_CLIPBOARD_MONITORING_ENABLED, true)
            settingsDao.setBoolean(SettingsEntity.KEY_THREAT_BADGE_OVERLAY_ENABLED, true)
            
            // Start all services
            startScreenMonitorAccessibilityService()
            startNotificationListenerService()
            startVpnService()
            startClipboardMonitor()
            startThreatBadgeOverlay()
            
            refreshAllFeatureStatesNow()
        }
    }

    /**
     * Disable all proactive features.
     */
    fun disableAllFeatures() {
        val settingsDao = database.settingsDao()
        scope.launch {
            settingsDao.setBoolean(SettingsEntity.KEY_SCREEN_MONITORING_ENABLED, false)
            settingsDao.setBoolean(SettingsEntity.KEY_NOTIFICATION_PROTECTION_ENABLED, false)
            settingsDao.setBoolean(SettingsEntity.KEY_VPN_BLOCKER_ENABLED, false)
            settingsDao.setBoolean(SettingsEntity.KEY_CLIPBOARD_MONITORING_ENABLED, false)
            settingsDao.setBoolean(SettingsEntity.KEY_THREAT_BADGE_OVERLAY_ENABLED, false)
            
            // Stop all services
            stopScreenMonitorAccessibilityService()
            stopNotificationListenerService()
            stopVpnService()
            stopClipboardMonitor()
            stopThreatBadgeOverlay()
            
            refreshAllFeatureStatesNow()
        }
    }

    /**
     * Toggle a specific feature.
     *
     * @param featureKey The settings key for the feature.
     * @param enabled Whether the feature should be enabled.
     */
    fun toggleFeature(featureKey: String, enabled: Boolean) {
        val settingsDao = database.settingsDao()
        scope.launch {
            settingsDao.setBoolean(featureKey, enabled)
            // BUG-9 FIX (Sprint 16): KEY_NOTIFICATION_PROTECTION_ENABLED is now the single
            // source of truth. The deprecated KEY_NOTIFICATION_SCANNER_ENABLED is no longer
            // synced here. Backward compatibility is handled in NotificationListenerService.

            // Manage ClipboardMonitor lifecycle when clipboard monitoring is toggled
            if (featureKey == SettingsEntity.KEY_CLIPBOARD_MONITORING_ENABLED) {
                if (enabled) {
                    startClipboardMonitor()
                } else {
                    stopClipboardMonitor()
                }
            }

            // Manage ThreatBadgeOverlayService lifecycle when overlay toggle is changed
            if (featureKey == SettingsEntity.KEY_THREAT_BADGE_OVERLAY_ENABLED) {
                if (enabled) {
                    startThreatBadgeOverlay()
                } else {
                    stopThreatBadgeOverlay()
                }
            }

            // BUG-5/BUG-12: Manage ScreenMonitorAccessibilityService lifecycle when
            // screen monitoring toggle is changed. This ensures the service
            // is started/stopped immediately when the user toggles the feature.
            if (featureKey == SettingsEntity.KEY_SCREEN_MONITORING_ENABLED) {
                if (enabled) {
                    startScreenMonitorAccessibilityService()
                } else {
                    stopScreenMonitorAccessibilityService()
                }
            }

            // BUG-12: Manage NotificationListenerService lifecycle when
            // notification protection toggle is changed. This ensures the
            // service is started/stopped immediately when the user toggles
            // the feature, and the binding retry mechanism is triggered.
            if (featureKey == SettingsEntity.KEY_NOTIFICATION_PROTECTION_ENABLED) {
                if (enabled) {
                    startNotificationListenerService()
                } else {
                    stopNotificationListenerService()
                }
            }

            // BUG-10/BUG-11 FIX (Sprint 17): Manage PhishGuardVpnService lifecycle
            // when VPN blocker toggle is changed. This ensures the VPN service
            // is started/stopped immediately when the user toggles the feature.
            if (featureKey == SettingsEntity.KEY_VPN_BLOCKER_ENABLED) {
                if (enabled) {
                    startVpnService()
                } else {
                    stopVpnService()
                }
            }

            refreshAllFeatureStatesNow()
        }
    }

    /**
     * Start the clipboard monitor if it's not already running.
     */
    private fun startClipboardMonitor() {
        if (clipboardMonitor != null) {
            Log.d(TAG, "Clipboard monitor already running")
            return
        }
        try {
            val app = context.applicationContext as? com.phishguard.PhishGuardApp
            if (app != null) {
                clipboardMonitor = ClipboardMonitor(
                    context = context,
                    scannerService = app.scannerService,
                    database = database
                )
                clipboardMonitor?.startMonitoring()
                Log.i(TAG, "Clipboard monitor started via coordinator")
            }
        } catch (e: Exception) {
            Log.e(TAG, "Failed to start clipboard monitor: ${e.message}", e)
        }
    }

    /**
     * Stop the clipboard monitor if it's running.
     */
    private fun stopClipboardMonitor() {
        clipboardMonitor?.let { monitor ->
            monitor.stopMonitoring()
            monitor.destroy()
            clipboardMonitor = null
            Log.i(TAG, "Clipboard monitor stopped via coordinator")
        }
    }

    /**
     * Start the ThreatBadgeOverlayService if overlay permission is granted.
     *
     * This ensures the overlay service is running when the user enables the
     * threat badge overlay toggle, so badges can be displayed immediately
     * when unsafe URLs are detected.
     */
    private fun startThreatBadgeOverlay() {
        try {
            if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.M &&
                !android.provider.Settings.canDrawOverlays(context)
            ) {
                Log.d(TAG, "Overlay permission not granted — cannot start overlay service")
                return
            }

            val intent = Intent(context, ThreatBadgeOverlayService::class.java).apply {
                action = ThreatBadgeOverlayService.ACTION_START
                // Use FLAG_RECEIVER_FOREGROUND for service intents instead of
                // FLAG_ACTIVITY_NEW_TASK which is an Activity-only flag
            }
            context.startService(intent)
            Log.i(TAG, "ThreatBadgeOverlayService started via coordinator")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to start ThreatBadgeOverlayService: ${e.message}", e)
        }
    }

    /**
     * Stop the ThreatBadgeOverlayService.
     */
    private fun stopThreatBadgeOverlay() {
        try {
            val intent = Intent(context, ThreatBadgeOverlayService::class.java).apply {
                action = ThreatBadgeOverlayService.ACTION_STOP
            }
            context.startService(intent)
            Log.i(TAG, "ThreatBadgeOverlayService stopped via coordinator")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to stop ThreatBadgeOverlayService: ${e.message}", e)
        }
    }

    /**
     * BUG-12 FIX: Start the NotificationListenerService.
     *
     * This method starts the NotificationListenerService explicitly so that
     * the binding retry mechanism (BUG-1/BUG-3 fix) can attempt to connect
     * to the system's notification listener service.
     *
     * The service's onStartCommand() will:
     * 1. Initialise the service (load settings, opt-out list)
     * 2. Start the binding retry mechanism (requestRebind() with exponential backoff)
     * 3. Return START_STICKY so the service restarts after process kill
     *
     * This is called during coordinator initialization if the notification
     * protection setting was enabled before app restart.
     */
    private fun startNotificationListenerService() {
        try {
            val intent = Intent(context, NotificationListenerService::class.java)
            context.startService(intent)
            Log.i(TAG, "NotificationListenerService started via coordinator")

            // Also call requestRebind() to force the system to bind to the service.
            // This is necessary because after app restart, the system may not
            // automatically bind to the service even if it was previously enabled.
            val cn = ComponentName(context, NotificationListenerService::class.java)
            android.service.notification.NotificationListenerService.requestRebind(cn)
            Log.i(TAG, "requestRebind() called for NotificationListenerService via coordinator")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to start NotificationListenerService: ${e.message}", e)
        }
    }

    /**
     * BUG-5/BUG-12 FIX: Start the ScreenMonitorAccessibilityService.
     *
     * This method starts the ScreenMonitorAccessibilityService explicitly so that
     * the system can bind to it again after app restart or force-stop.
     *
     * After force-stop, Android clears the `enabled_accessibility_services` system
     * setting, which means the system will not automatically bind to the service.
     * Starting the service explicitly can help re-establish the connection.
     *
     * This is called during coordinator initialization if the screen monitoring
     * setting was enabled before app restart.
     */
    private fun startScreenMonitorAccessibilityService() {
        try {
            val intent = Intent(context, ScreenMonitorAccessibilityService::class.java)
            context.startService(intent)
            Log.i(TAG, "ScreenMonitorAccessibilityService started via coordinator")

            // Check if the accessibility service is actually enabled in system settings.
            // If not, log a warning so the user can be prompted to re-enable it.
            if (!isAccessibilityServiceEnabled()) {
                Log.w(TAG, "BUG-5: Accessibility service not enabled in system settings. " +
                        "User may need to re-enable it manually in Settings > Accessibility.")
            }
        } catch (e: Exception) {
            Log.e(TAG, "Failed to start ScreenMonitorAccessibilityService: ${e.message}", e)
        }
    }

    /**
     * BUG-12: Stop the NotificationListenerService.
     *
     * This method stops the NotificationListenerService explicitly when the user
     * toggles the notification protection feature off. This ensures the service
     * is not left running in the background when the user has disabled the feature.
     *
     * This is called:
     * 1. When the user toggles the notification protection feature off
     */
    private fun stopNotificationListenerService() {
        try {
            val intent = Intent(context, NotificationListenerService::class.java)
            context.stopService(intent)
            Log.i(TAG, "NotificationListenerService stopped via coordinator")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to stop NotificationListenerService: ${e.message}", e)
        }
    }

    /**
     * BUG-5/BUG-12: Stop the ScreenMonitorAccessibilityService.
     *
     * This method stops the ScreenMonitorAccessibilityService explicitly when the user
     * toggles the screen monitoring feature off. This ensures the service is not left
     * running in the background when the user has disabled the feature.
     *
     * Note: The accessibility service is bound by the system, so stopping it via
     * stopService() may not immediately unbind it. The service's onDestroy() will
     * clean up resources and the system will eventually unbind it.
     *
     * This is called:
     * 1. When the user toggles the screen monitoring feature off
     */
    private fun stopScreenMonitorAccessibilityService() {
        try {
            val intent = Intent(context, ScreenMonitorAccessibilityService::class.java)
            context.stopService(intent)
            Log.i(TAG, "ScreenMonitorAccessibilityService stopped via coordinator")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to stop ScreenMonitorAccessibilityService: ${e.message}", e)
        }
    }

    /**
     * BUG-10/BUG-11 FIX (Sprint 17): Start the PhishGuardVpnService.
     *
     * This method starts the PhishGuardVpnService explicitly so that it can
     * intercept and block unsafe URLs at the network level. The VPN service
     * creates a TUN interface and routes all device traffic through it,
     * inspecting DNS queries and TLS handshakes for unsafe domains.
     *
     * The VPN service requires explicit user consent via VpnService.prepare().
     * If the user has already granted VPN permission (prepare() returns null),
     * we can start the service directly. If permission hasn't been granted,
     * we log a warning so the user can be prompted to grant it.
     *
     * This is called:
     * 1. During coordinator initialization if the VPN blocker setting was enabled
     * 2. When the user toggles the VPN blocker feature on
     *
     * Without this, the VPN service would never be started automatically,
     * leaving the user unprotected even though they had previously enabled
     * the VPN blocker (BUG-10). And without the VPN service running, there
     * is no mechanism to block unsafe URLs before they load in the browser
     * (BUG-11).
     */
    private fun startVpnService() {
        try {
            // Check if VPN permission has been granted
            if (!isVpnPermissionGranted()) {
                Log.w(TAG, "BUG-10: VPN permission not granted. " +
                        "User needs to grant VPN permission in system settings. " +
                        "Cannot start PhishGuardVpnService without VPN permission.")
                return
            }

            // Check if another VPN is already active to avoid conflicts
            val connectivityManager = context.getSystemService(Context.CONNECTIVITY_SERVICE)
                    as? android.net.ConnectivityManager
            val activeNetwork = connectivityManager?.activeNetwork
            val networkCapabilities = activeNetwork?.let { connectivityManager.getNetworkCapabilities(it) }
            val isOtherVpnActive = networkCapabilities?.hasTransport(
                android.net.NetworkCapabilities.TRANSPORT_VPN
            ) == true

            if (isOtherVpnActive) {
                Log.w(TAG, "BUG-10: Another VPN is already active. " +
                        "Cannot start PhishGuardVpnService while another VPN is running.")
                vpnStatusManager?.updateState(
                    com.phishguard.vpn.VpnState.ERROR,
                    "Another VPN is active"
                )
                return
            }

            // Start the VPN service
            val intent = Intent(context, com.phishguard.vpn.PhishGuardVpnService::class.java).apply {
                action = com.phishguard.vpn.PhishGuardVpnService.ACTION_START
            }
            context.startForegroundService(intent)
            Log.i(TAG, "BUG-10: PhishGuardVpnService started via coordinator")

            // Update VpnStatusManager to reflect the starting state
            vpnStatusManager?.updateState(
                com.phishguard.vpn.VpnState.CONNECTING,
                "VPN starting via coordinator"
            )
        } catch (e: Exception) {
            Log.e(TAG, "BUG-10: Failed to start PhishGuardVpnService: ${e.message}", e)
            vpnStatusManager?.updateState(
                com.phishguard.vpn.VpnState.ERROR,
                "Failed to start VPN: ${e.message}"
            )
        }
    }

    /**
     * BUG-10/BUG-11 FIX (Sprint 17): Stop the PhishGuardVpnService.
     *
     * This method stops the PhishGuardVpnService explicitly when the user
     * toggles the VPN blocker feature off.
     *
     * This is called:
     * 1. When the user toggles the VPN blocker feature off
     */
    private fun stopVpnService() {
        try {
            val intent = Intent(context, com.phishguard.vpn.PhishGuardVpnService::class.java).apply {
                action = com.phishguard.vpn.PhishGuardVpnService.ACTION_STOP
            }
            context.startService(intent)
            Log.i(TAG, "BUG-10: PhishGuardVpnService stopped via coordinator")

            // Update VpnStatusManager to reflect the stopped state
            vpnStatusManager?.updateState(
                com.phishguard.vpn.VpnState.DISCONNECTED,
                "VPN stopped via coordinator"
            )
        } catch (e: Exception) {
            Log.e(TAG, "BUG-10: Failed to stop PhishGuardVpnService: ${e.message}", e)
        }
    }

    /**
     * Check if the Accessibility Service is enabled for this app.
     */
    fun isAccessibilityServiceEnabled(): Boolean {
        try {
            val enabledServices = Settings.Secure.getString(
                context.contentResolver,
                Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES
            ) ?: return false

            val componentName = "${context.packageName}/com.phishguard.scanner.ScreenMonitorAccessibilityService"
            return enabledServices.split(':').any { it.equals(componentName, ignoreCase = true) }
        } catch (e: Exception) {
            return false
        }
    }

    /**
     * Check if the Notification Listener is enabled for this app.
     */
    fun isNotificationListenerEnabled(): Boolean {
        try {
            val enabledListeners = Settings.Secure.getString(
                context.contentResolver,
                "enabled_notification_listeners"
            ) ?: return false

            val componentName = "${context.packageName}/com.phishguard.scanner.NotificationListenerService"
            return enabledListeners.split(':').any { it.equals(componentName, ignoreCase = true) }
        } catch (e: Exception) {
            return false
        }
    }

    /**
     * Check if the VPN permission has been granted.
     *
     * Uses VpnService.prepare() to check if VPN permission has been granted.
     * Returns true if VPN permission is granted (prepare returns null),
     * false otherwise.
     */
    fun isVpnPermissionGranted(): Boolean {
        return VpnService.prepare(context) == null
    }

    /**
     * Check if the SYSTEM_ALERT_WINDOW overlay permission is granted.
     */
    fun isOverlayPermissionGranted(): Boolean {
        return Settings.canDrawOverlays(context)
    }

    /**
     * Check if the POST_NOTIFICATIONS runtime permission is granted.
     *
     * On Android 13+ (API 33+), apps must request the POST_NOTIFICATIONS
     * runtime permission to post notifications. On older versions, this
     * permission is granted at install time.
     *
     * This check is critical for the Notification Protection feature because
     * even if the Notification Listener service is enabled, the app cannot
     * post warning notifications about detected phishing URLs without this
     * runtime permission.
     *
     * @return true if the app has permission to post notifications.
     */
    fun isNotificationPostPermissionGranted(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
        } else {
            // On Android 12 and below, notification permission is granted at install time
            true
        }
    }

    /**
     * Get a summary of all feature states for the status dashboard.
     */
    fun getFeatureSummary(): String {
        val state = _state.value
        val parts = mutableListOf<String>()

        if (state.screenMonitoring.active) parts.add("Screen Monitoring")
        if (state.notificationProtection.active) parts.add("Notification Protection")
        if (state.urlBlocker.active) parts.add("URL Blocker")
        if (state.clipboardMonitoring.active) parts.add("Clipboard Monitor")
        if (state.threatBadgeOverlay.active) parts.add("Threat Badges")

        return if (parts.isEmpty()) {
            "No proactive features active"
        } else {
            "${parts.size} active: ${parts.joinToString(", ")}"
        }
    }

    /**
     * Clean up resources.
     */
    fun shutdown() {
        sharedCache.clear()
        Log.i(TAG, "ProactiveFeatureCoordinator shut down")
    }
}
