/**
 * Monitoring state synchronization manager for screen monitoring.
 *
 * AGENT_ANDROID — Sprint 15: Per-app screen monitoring opt-in/opt-out (S15-T4)
 *
 * Synchronizes the per-app monitoring configuration from the Room database
 * with the ScreenMonitorAccessibilityService. Ensures that changes to the
 * monitoring config take effect immediately (within 1 second).
 *
 * # Architecture
 *
 * ```
 * [AppMonitoringScreen] → [AppMonitoringViewModel] → [AppMonitoringDao]
 *                                                          ↓
 * [ScreenMonitorAccessibilityService] ← [AppMonitoringSyncManager] ← (Flow)
 * ```
 *
 * The sync manager observes changes to the monitoring config via Room Flow
 * and pushes updates to the accessibility service in real-time.
 */
package com.phishguard.scanner

import android.content.Context
import android.util.Log
import com.phishguard.PhishGuardApp
import com.phishguard.data.dao.AppMonitoringDao
import com.phishguard.data.entity.AppMonitoringConfig
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.launch

/**
 * Manages synchronization of per-app monitoring configuration with the
 * ScreenMonitorAccessibilityService.
 *
 * @property context Application context.
 */
class AppMonitoringSyncManager(
    private val context: Context
) {

    private val TAG = "AppMonitoringSync"

    /** Coroutine scope for background operations. */
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    /** Reference to the monitoring DAO. */
    private val monitoringDao: AppMonitoringDao by lazy {
        PhishGuardApp.instance.database.appMonitoringDao()
    }

    /** Job for the config observation flow. */
    private var observationJob: Job? = null

    /** Whether the sync manager is currently active. */
    private var isActive: Boolean = false

    /** Current set of enabled package names (for quick lookup). */
    private val _enabledPackages = MutableStateFlow<Set<String>>(emptySet())
    val enabledPackages: StateFlow<Set<String>> = _enabledPackages.asStateFlow()

    /** Current set of sensitive (auto-excluded) package names. */
    private val _sensitivePackages = MutableStateFlow<Set<String>>(emptySet())
    val sensitivePackages: StateFlow<Set<String>> = _sensitivePackages.asStateFlow()

    /** Current set of packages with badge display enabled. */
    private val _badgeEnabledPackages = MutableStateFlow<Set<String>>(emptySet())
    val badgeEnabledPackages: StateFlow<Set<String>> = _badgeEnabledPackages.asStateFlow()

    /** Whether monitoring is paused (global pause). */
    private var isPaused: Boolean = false

    /**
     * Start observing monitoring config changes.
     *
     * This launches a coroutine that observes the Room database Flow
     * and updates the in-memory state whenever config changes.
     */
    fun startObserving() {
        if (isActive) return
        isActive = true

        observationJob = scope.launch {
            monitoringDao.getAllConfigsFlow().collectLatest { configs ->
                updateState(configs)
            }
        }

        Log.i(TAG, "Started observing monitoring config changes")
    }

    /**
     * Stop observing monitoring config changes.
     */
    fun stopObserving() {
        isActive = false
        observationJob?.cancel()
        observationJob = null
        Log.i(TAG, "Stopped observing monitoring config changes")
    }

    /**
     * Pause all monitoring (global pause).
     *
     * This is called when the user toggles the "Pause Monitoring" quick toggle.
     */
    fun pauseMonitoring() {
        isPaused = true
        _enabledPackages.value = emptySet()
        Log.i(TAG, "Monitoring paused globally")
    }

    /**
     * Resume all monitoring (global resume).
     */
    fun resumeMonitoring() {
        isPaused = false
        // Re-trigger state update by re-observing
        scope.launch {
            val configs = monitoringDao.getAllConfigs()
            updateState(configs)
        }
        Log.i(TAG, "Monitoring resumed globally")
    }

    /**
     * Check if monitoring is currently paused.
     */
    fun isMonitoringPaused(): Boolean = isPaused

    /**
     * Check if a specific package should be monitored.
     *
     * @param packageName The package name to check.
     * @return true if the package should be monitored.
     */
    fun shouldMonitorPackage(packageName: String): Boolean {
        if (isPaused) return false
        return packageName in _enabledPackages.value
    }

    /**
     * Check if badge display is enabled for a specific package.
     *
     * @param packageName The package name to check.
     * @return true if badge display is enabled for this package.
     */
    fun isBadgeEnabledForPackage(packageName: String): Boolean {
        return packageName in _badgeEnabledPackages.value
    }

    /**
     * Get the current count of enabled (monitored) apps.
     */
    fun getEnabledCount(): Int = _enabledPackages.value.size

    /**
     * Get the current count of sensitive (auto-excluded) apps.
     */
    fun getSensitiveCount(): Int = _sensitivePackages.value.size

    /**
     * Refresh the monitoring state from the database.
     */
    suspend fun refresh() {
        val configs = monitoringDao.getAllConfigs()
        updateState(configs)
    }

    /**
     * Initialize the monitoring config with all installed apps.
     *
     * This should be called when screen monitoring is first enabled.
     * It discovers all installed apps and creates config entries for them.
     */
    suspend fun initializeAppConfigs() {
        val existingConfigs = monitoringDao.getAllConfigs()
        if (existingConfigs.isNotEmpty()) {
            // Configs already exist — just refresh
            refresh()
            return
        }

        // Discover all installed apps
        val detector = SensitiveAppDetector(context)
        val configs = detector.discoverInstalledApps()

        if (configs.isNotEmpty()) {
            monitoringDao.setConfigs(configs)
            Log.i(TAG, "Initialized monitoring config for ${configs.size} apps")
        }
    }

    /**
     * Clean up configs for apps that are no longer installed.
     */
    suspend fun cleanupUninstalledApps() {
        try {
            val pm = context.packageManager
            val installedApps = pm.getInstalledApplications(0)
            val installedPackages = installedApps.map { it.packageName }
            monitoringDao.deleteUninstalledApps(installedPackages)
            Log.d(TAG, "Cleaned up configs for uninstalled apps")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to cleanup uninstalled apps: ${e.message}", e)
        }
    }

    /**
     * Update the in-memory state from a list of configs.
     *
     * @param configs The list of AppMonitoringConfig from the database.
     */
    private fun updateState(configs: List<AppMonitoringConfig>) {
        if (isPaused) return

        val enabled = configs
            .filter { it.monitoringEnabled && !it.isSensitiveApp }
            .map { it.packageName }
            .toSet()

        val sensitive = configs
            .filter { it.isSensitiveApp }
            .map { it.packageName }
            .toSet()

        val badgeEnabled = configs
            .filter { it.badgeDisplayEnabled }
            .map { it.packageName }
            .toSet()

        _enabledPackages.value = enabled
        _sensitivePackages.value = sensitive
        _badgeEnabledPackages.value = badgeEnabled

        Log.d(TAG, "Updated state: ${enabled.size} enabled, " +
                "${sensitive.size} sensitive, " +
                "${badgeEnabled.size} badge-enabled")
    }

    /**
     * Release all resources.
     */
    fun destroy() {
        stopObserving()
        scope.cancel()
    }
}
