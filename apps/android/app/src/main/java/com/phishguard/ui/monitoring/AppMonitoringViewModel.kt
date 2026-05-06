/**
 * ViewModel for the per-app screen monitoring configuration screen.
 *
 * AGENT_ANDROID — Sprint 15: Per-app screen monitoring opt-in/opt-out (S15-T4)
 *
 * Manages the state of the app monitoring screen, including:
 * - Loading installed apps with their monitoring config
 * - Toggling monitoring on/off for individual apps
 * - Toggling badge display on/off for individual apps
 * - Searching/filtering apps
 * - Bulk enable/disable operations
 * - Pause/resume monitoring
 * - Auto-discovery of new apps
 */
package com.phishguard.ui.monitoring

import android.app.Application
import android.util.Log
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.phishguard.PhishGuardApp
import com.phishguard.data.dao.AppMonitoringDao
import com.phishguard.data.entity.AppMonitoringConfig
import com.phishguard.scanner.AppMonitoringSyncManager
import com.phishguard.scanner.PauseMonitoringNotificationManager
import com.phishguard.scanner.SensitiveAppDetector
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

/**
 * UI state for the app monitoring screen.
 */
data class AppMonitoringUiState(
    /** All apps with their monitoring config. */
    val allApps: List<AppMonitoringConfig> = emptyList(),
    /** Recommended apps (messaging, social, email). */
    val recommendedApps: List<AppMonitoringConfig> = emptyList(),
    /** Sensitive apps (auto-excluded from monitoring). */
    val sensitiveApps: List<AppMonitoringConfig> = emptyList(),
    /** System apps. */
    val systemApps: List<AppMonitoringConfig> = emptyList(),
    /** Other apps. */
    val otherApps: List<AppMonitoringConfig> = emptyList(),
    /** Whether data is still loading. */
    val isLoading: Boolean = true,
    /** Current search query. */
    val searchQuery: String = "",
    /** Whether monitoring is paused globally. */
    val isPaused: Boolean = false,
    /** Number of apps currently being monitored. */
    val enabledCount: Int = 0,
    /** Number of sensitive apps auto-excluded. */
    val sensitiveCount: Int = 0,
    /** Error message to display, if any. */
    val errorMessage: String? = null
)

/**
 * ViewModel for managing per-app screen monitoring configuration.
 */
class AppMonitoringViewModel(
    application: Application
) : AndroidViewModel(application) {

    private val TAG = "AppMonitoringVM"

    /** DAO for app monitoring config. */
    private val monitoringDao: AppMonitoringDao by lazy {
        PhishGuardApp.instance.database.appMonitoringDao()
    }

    /** Sensitive app detector. */
    private val sensitiveDetector = SensitiveAppDetector(application)

    /** Sync manager for monitoring state. */
    private val syncManager: AppMonitoringSyncManager by lazy {
        PhishGuardApp.instance.appMonitoringSyncManager
    }

    /** Notification manager for pause/resume. */
    private val notificationManager: PauseMonitoringNotificationManager by lazy {
        PhishGuardApp.instance.pauseMonitoringNotificationManager
    }

    /** Search query state. */
    private val _searchQuery = MutableStateFlow("")
    val searchQuery: StateFlow<String> = _searchQuery.asStateFlow()

    /** Whether monitoring is paused. */
    private val _isPaused = MutableStateFlow(false)
    val isPaused: StateFlow<Boolean> = _isPaused.asStateFlow()

    /** Error message. */
    private val _errorMessage = MutableStateFlow<String?>(null)
    val errorMessage: StateFlow<String?> = _errorMessage.asStateFlow()

    /** Whether data is loading. */
    private val _isLoading = MutableStateFlow(true)
    val isLoading: StateFlow<Boolean> = _isLoading.asStateFlow()

    /** The combined UI state. */
    @OptIn(ExperimentalCoroutinesApi::class)
    val uiState: StateFlow<AppMonitoringUiState> = _searchQuery
        .flatMapLatest { query ->
            if (query.isBlank()) {
                monitoringDao.getAllConfigsFlow()
            } else {
                monitoringDao.searchConfigsFlow(query)
            }
        }
        .combine(_isPaused) { configs, paused ->
            val enabledCount = configs.count { it.monitoringEnabled && !it.isSensitiveApp }
            val sensitiveCount = configs.count { it.isSensitiveApp }

            AppMonitoringUiState(
                allApps = configs,
                recommendedApps = configs.filter { it.isRecommended },
                sensitiveApps = configs.filter { it.isSensitiveApp },
                systemApps = configs.filter { it.isSystemApp && !it.isSensitiveApp && !it.isRecommended },
                otherApps = configs.filter {
                    !it.isRecommended && !it.isSensitiveApp && !it.isSystemApp
                },
                isLoading = false,
                searchQuery = _searchQuery.value,
                isPaused = paused,
                enabledCount = enabledCount,
                sensitiveCount = sensitiveCount,
                errorMessage = _errorMessage.value
            )
        }
        .stateIn(
            scope = viewModelScope,
            started = SharingStarted.WhileSubscribed(5_000),
            initialValue = AppMonitoringUiState()
        )

    init {
        initializeMonitoring()
    }

    /**
     * Initialize the monitoring configuration.
     *
     * Discovers installed apps and creates config entries if none exist.
     */
    private fun initializeMonitoring() {
        viewModelScope.launch(Dispatchers.IO) {
            try {
                // Check if configs already exist
                val existingCount = monitoringDao.getTotalCount()
                if (existingCount == 0) {
                    // Discover all installed apps
                    val configs = sensitiveDetector.discoverInstalledApps()
                    if (configs.isNotEmpty()) {
                        monitoringDao.setConfigs(configs)
                        Log.i(TAG, "Initialized monitoring config for ${configs.size} apps")
                    }
                }

                // Start observing config changes
                syncManager.startObserving()

                // Clean up uninstalled apps
                syncManager.cleanupUninstalledApps()

                _isLoading.value = false
            } catch (e: Exception) {
                Log.e(TAG, "Failed to initialize monitoring: ${e.message}", e)
                _errorMessage.value = "Failed to load app list: ${e.message}"
                _isLoading.value = false
            }
        }
    }

    /**
     * Toggle monitoring for a specific app.
     *
     * @param packageName The package name of the app.
     * @param enabled Whether monitoring should be enabled.
     */
    fun toggleMonitoring(packageName: String, enabled: Boolean) {
        viewModelScope.launch(Dispatchers.IO) {
            try {
                monitoringDao.setMonitoringEnabled(packageName, enabled)
                Log.d(TAG, "Toggled monitoring for $packageName: $enabled")

                // Update the pause notification
                val count = monitoringDao.getMonitoredCount()
                notificationManager.updateNotification(
                    enabledCount = count,
                    isPaused = _isPaused.value
                )
            } catch (e: Exception) {
                Log.e(TAG, "Failed to toggle monitoring: ${e.message}", e)
                _errorMessage.value = "Failed to update monitoring setting"
            }
        }
    }

    /**
     * Toggle badge display for a specific app.
     *
     * @param packageName The package name of the app.
     * @param enabled Whether badge display should be enabled.
     */
    fun toggleBadgeDisplay(packageName: String, enabled: Boolean) {
        viewModelScope.launch(Dispatchers.IO) {
            try {
                monitoringDao.setBadgeDisplayEnabled(packageName, enabled)
                Log.d(TAG, "Toggled badge display for $packageName: $enabled")
            } catch (e: Exception) {
                Log.e(TAG, "Failed to toggle badge display: ${e.message}", e)
                _errorMessage.value = "Failed to update badge display setting"
            }
        }
    }

    /**
     * Update the search query.
     *
     * @param query The search query string.
     */
    fun updateSearchQuery(query: String) {
        _searchQuery.value = query
    }

    /**
     * Pause all monitoring.
     */
    fun pauseMonitoring() {
        syncManager.pauseMonitoring()
        _isPaused.value = true
        notificationManager.showNotification(
            enabledCount = 0,
            isPaused = true
        )
        Log.i(TAG, "Monitoring paused by user")
    }

    /**
     * Resume all monitoring.
     */
    fun resumeMonitoring() {
        syncManager.resumeMonitoring()
        _isPaused.value = false
        viewModelScope.launch(Dispatchers.IO) {
            val count = monitoringDao.getMonitoredCount()
            notificationManager.showNotification(
                enabledCount = count,
                isPaused = false
            )
        }
        Log.i(TAG, "Monitoring resumed by user")
    }

    /**
     * Enable monitoring for all non-sensitive, non-system apps.
     */
    fun enableAllNonSensitiveApps() {
        viewModelScope.launch(Dispatchers.IO) {
            try {
                monitoringDao.enableAllNonSensitiveApps()
                Log.i(TAG, "Enabled monitoring for all non-sensitive apps")
            } catch (e: Exception) {
                Log.e(TAG, "Failed to enable all apps: ${e.message}", e)
                _errorMessage.value = "Failed to enable all apps"
            }
        }
    }

    /**
     * Disable monitoring for all apps.
     */
    fun disableAllApps() {
        viewModelScope.launch(Dispatchers.IO) {
            try {
                monitoringDao.disableAllApps()
                Log.i(TAG, "Disabled monitoring for all apps")
            } catch (e: Exception) {
                Log.e(TAG, "Failed to disable all apps: ${e.message}", e)
                _errorMessage.value = "Failed to disable all apps"
            }
        }
    }

    /**
     * Refresh the app list (discover newly installed apps).
     */
    fun refreshAppList() {
        viewModelScope.launch(Dispatchers.IO) {
            try {
                _isLoading.value = true

                // Discover newly installed apps
                val newConfigs = sensitiveDetector.discoverInstalledApps()
                val existingConfigs = monitoringDao.getAllConfigs()
                val existingPackages = existingConfigs.map { it.packageName }.toSet()

                // Only add apps that don't already have configs
                val configsToAdd = newConfigs.filter { it.packageName !in existingPackages }
                if (configsToAdd.isNotEmpty()) {
                    monitoringDao.setConfigs(configsToAdd)
                    Log.i(TAG, "Added ${configsToAdd.size} newly installed apps")
                }

                // Clean up uninstalled apps
                syncManager.cleanupUninstalledApps()

                _isLoading.value = false
            } catch (e: Exception) {
                Log.e(TAG, "Failed to refresh app list: ${e.message}", e)
                _errorMessage.value = "Failed to refresh app list"
                _isLoading.value = false
            }
        }
    }

    /**
     * Clear any error message.
     */
    fun clearError() {
        _errorMessage.value = null
    }

    override fun onCleared() {
        super.onCleared()
        // Don't destroy sync manager here — it's managed by the app instance
    }
}
