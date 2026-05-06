/**
 * ViewModel for the per-app notification scanning configuration screen.
 *
 * AGENT_ANDROID — Sprint 16: Per-app notification scanning configuration (S16-T4)
 *
 * Manages the state of the notification app config screen, including:
 * - Loading installed apps with their notification scanning config
 * - Toggling scanning on/off for individual apps
 * - Toggling warning notifications on/off for individual apps
 * - Toggling block-before-open on/off for individual apps
 * - Searching/filtering apps
 * - Bulk enable/disable operations
 * - Auto-discovery of new apps that send notifications
 */
package com.phishguard.ui.notification

import android.app.Application
import android.content.pm.PackageManager
import android.util.Log
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.phishguard.PhishGuardApp
import com.phishguard.data.dao.NotificationAppDao
import com.phishguard.data.entity.NotificationAppConfig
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
 * UI state for the notification app config screen.
 */
data class NotificationAppConfigUiState(
    /** All apps with their notification scanning config. */
    val allApps: List<NotificationAppConfig> = emptyList(),
    /** Recommended apps (messaging, social, email). */
    val recommendedApps: List<NotificationAppConfig> = emptyList(),
    /** System apps. */
    val systemApps: List<NotificationAppConfig> = emptyList(),
    /** Other apps. */
    val otherApps: List<NotificationAppConfig> = emptyList(),
    /** Whether data is still loading. */
    val isLoading: Boolean = true,
    /** Number of apps currently being scanned. */
    val enabledCount: Int = 0,
    /** Error message to display, if any. */
    val errorMessage: String? = null
)

/**
 * ViewModel for managing per-app notification scanning configuration.
 */
class NotificationAppConfigViewModel(
    application: Application
) : AndroidViewModel(application) {

    private val TAG = "NotificationAppConfigVM"

    /** DAO for notification app config. */
    private val notificationAppDao: NotificationAppDao by lazy {
        PhishGuardApp.instance.database.notificationAppDao()
    }

    /** Package manager for discovering installed apps. */
    private val packageManager: PackageManager = application.packageManager

    /** Search query state. */
    private val _searchQuery = MutableStateFlow("")
    val searchQuery: StateFlow<String> = _searchQuery.asStateFlow()

    /** Error message. */
    private val _errorMessage = MutableStateFlow<String?>(null)
    val errorMessage: StateFlow<String?> = _errorMessage.asStateFlow()

    /** Whether data is loading. */
    private val _isLoading = MutableStateFlow(true)
    val isLoading: StateFlow<Boolean> = _isLoading.asStateFlow()

    /** The combined UI state. */
    @OptIn(ExperimentalCoroutinesApi::class)
    val uiState: StateFlow<NotificationAppConfigUiState> = _searchQuery
        .flatMapLatest { query ->
            if (query.isBlank()) {
                notificationAppDao.getAllConfigsFlow()
            } else {
                notificationAppDao.searchConfigsFlow(query)
            }
        }
        .combine(_isLoading) { configs, loading ->
            val enabledCount = configs.count { it.scanningEnabled }

            NotificationAppConfigUiState(
                allApps = configs,
                recommendedApps = configs.filter { it.isRecommended },
                systemApps = configs.filter { it.isSystemApp && !it.isRecommended },
                otherApps = configs.filter {
                    !it.isRecommended && !it.isSystemApp
                },
                isLoading = loading,
                enabledCount = enabledCount,
                errorMessage = _errorMessage.value
            )
        }
        .stateIn(
            scope = viewModelScope,
            started = SharingStarted.WhileSubscribed(5_000),
            initialValue = NotificationAppConfigUiState()
        )

    init {
        initializeConfig()
    }

    /**
     * Initialize the notification scanning configuration.
     *
     * Discovers installed apps and creates config entries if none exist.
     */
    private fun initializeConfig() {
        viewModelScope.launch(Dispatchers.IO) {
            try {
                // Check if configs already exist
                val existingCount = notificationAppDao.getTotalCount()
                if (existingCount == 0) {
                    // Discover all installed apps
                    val configs = discoverInstalledApps()
                    if (configs.isNotEmpty()) {
                        notificationAppDao.setConfigs(configs)
                        Log.i(TAG, "Initialized notification app config for ${configs.size} apps")
                    }
                }

                _isLoading.value = false
            } catch (e: Exception) {
                Log.e(TAG, "Failed to initialize notification app config: ${e.message}", e)
                _errorMessage.value = "Failed to load app list: ${e.message}"
                _isLoading.value = false
            }
        }
    }

    /**
     * Discover all installed apps and create config entries.
     *
     * @return List of NotificationAppConfig entries for all installed apps.
     */
    private fun discoverInstalledApps(): List<NotificationAppConfig> {
        val configs = mutableListOf<NotificationAppConfig>()

        try {
            val intent = android.content.Intent(android.content.Intent.ACTION_MAIN).apply {
                addCategory(android.content.Intent.CATEGORY_LAUNCHER)
            }
            val resolveInfos = packageManager.queryIntentActivities(intent, 0)
            val seenPackages = mutableSetOf<String>()

            for (info in resolveInfos) {
                val packageName = info.activityInfo.packageName
                if (packageName in seenPackages) continue
                seenPackages.add(packageName)

                val appName = try {
                    val appInfo = packageManager.getApplicationInfo(packageName, 0)
                    packageManager.getApplicationLabel(appInfo).toString()
                } catch (e: Exception) {
                    packageName
                }

                val isSystemApp = try {
                    val appInfo = packageManager.getApplicationInfo(packageName, 0)
                    (appInfo.flags and android.content.pm.ApplicationInfo.FLAG_SYSTEM) != 0
                } catch (e: Exception) {
                    false
                }

                val isRecommended = packageName in NotificationAppConfig.RECOMMENDED_PACKAGE_PATTERNS

                configs.add(
                    NotificationAppConfig(
                        packageName = packageName,
                        appDisplayName = appName,
                        scanningEnabled = isRecommended || !isSystemApp,
                        warningNotificationsEnabled = true,
                        blockBeforeOpenEnabled = true,
                        isRecommended = isRecommended,
                        isSystemApp = isSystemApp
                    )
                )
            }
        } catch (e: Exception) {
            Log.w(TAG, "Failed to discover installed apps: ${e.message}", e)
        }

        return configs
    }

    /**
     * Toggle scanning for a specific app.
     *
     * @param packageName The package name of the app.
     * @param enabled Whether scanning should be enabled.
     */
    fun toggleScanning(packageName: String, enabled: Boolean) {
        viewModelScope.launch(Dispatchers.IO) {
            try {
                notificationAppDao.setScanningEnabled(packageName, enabled)
                Log.d(TAG, "Toggled notification scanning for $packageName: $enabled")
            } catch (e: Exception) {
                Log.e(TAG, "Failed to toggle scanning: ${e.message}", e)
                _errorMessage.value = "Failed to update scanning setting"
            }
        }
    }

    /**
     * Toggle warning notifications for a specific app.
     *
     * @param packageName The package name of the app.
     * @param enabled Whether warning notifications should be enabled.
     */
    fun toggleWarningNotifications(packageName: String, enabled: Boolean) {
        viewModelScope.launch(Dispatchers.IO) {
            try {
                notificationAppDao.setWarningNotificationsEnabled(packageName, enabled)
                Log.d(TAG, "Toggled warning notifications for $packageName: $enabled")
            } catch (e: Exception) {
                Log.e(TAG, "Failed to toggle warning notifications: ${e.message}", e)
                _errorMessage.value = "Failed to update warning notifications setting"
            }
        }
    }

    /**
     * Toggle block-before-open for a specific app.
     *
     * @param packageName The package name of the app.
     * @param enabled Whether block-before-open should be enabled.
     */
    fun toggleBlockBeforeOpen(packageName: String, enabled: Boolean) {
        viewModelScope.launch(Dispatchers.IO) {
            try {
                notificationAppDao.setBlockBeforeOpenEnabled(packageName, enabled)
                Log.d(TAG, "Toggled block-before-open for $packageName: $enabled")
            } catch (e: Exception) {
                Log.e(TAG, "Failed to toggle block-before-open: ${e.message}", e)
                _errorMessage.value = "Failed to update block-before-open setting"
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
     * Enable scanning for all non-system apps.
     */
    fun enableAllNonSystemApps() {
        viewModelScope.launch(Dispatchers.IO) {
            try {
                notificationAppDao.enableAllNonSystemApps()
                Log.i(TAG, "Enabled notification scanning for all non-system apps")
            } catch (e: Exception) {
                Log.e(TAG, "Failed to enable all apps: ${e.message}", e)
                _errorMessage.value = "Failed to enable all apps"
            }
        }
    }

    /**
     * Disable scanning for all apps.
     */
    fun disableAllApps() {
        viewModelScope.launch(Dispatchers.IO) {
            try {
                notificationAppDao.disableAllApps()
                Log.i(TAG, "Disabled notification scanning for all apps")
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
                val newConfigs = discoverInstalledApps()
                val existingConfigs = notificationAppDao.getAllConfigs()
                val existingPackages = existingConfigs.map { it.packageName }.toSet()

                // Only add apps that don't already have configs
                val configsToAdd = newConfigs.filter { it.packageName !in existingPackages }
                if (configsToAdd.isNotEmpty()) {
                    notificationAppDao.setConfigs(configsToAdd)
                    Log.i(TAG, "Added ${configsToAdd.size} newly installed apps")
                }

                // Clean up uninstalled apps
                val installedPackages = newConfigs.map { it.packageName }
                notificationAppDao.deleteUninstalledApps(installedPackages)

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
}
