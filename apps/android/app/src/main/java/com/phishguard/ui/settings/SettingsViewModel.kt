/**
 * ViewModel for the settings screen.
 *
 * AGENT_ANDROID — Sprint 13: Settings screen (S13-T6)
 *
 * Manages all user-configurable settings: scanner toggle, history toggle,
 * notification scanner toggle, QR scanner default, history retention days,
 * max history entries, and clear history action.
 */
package com.phishguard.ui.settings

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.phishguard.PhishGuardApp
import com.phishguard.data.AppDatabase
import com.phishguard.data.entity.SettingsEntity
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/**
 * UI state for the settings screen.
 */
data class SettingsUiState(
    val scannerEnabled: Boolean = true,
    val historyEnabled: Boolean = true,
    val notificationScannerEnabled: Boolean = false,
    val qrScannerDefault: Boolean = false,
    val historyRetentionDays: Int = 30,
    val maxHistoryEntries: Int = 500,
    val isClearingHistory: Boolean = false,
    val clearHistoryDone: Boolean = false,
    val clipboardMonitoringEnabled: Boolean = false,
    val errorMessage: String? = null
)

/**
 * ViewModel for the settings screen.
 *
 * Loads and persists all settings through the Room database.
 */
class SettingsViewModel(
    private val database: AppDatabase
) : ViewModel() {

    private val _uiState = MutableStateFlow(SettingsUiState())
    val uiState: StateFlow<SettingsUiState> = _uiState.asStateFlow()

    init {
        loadSettings()
    }

    /**
     * Load all settings from the database.
     */
    private fun loadSettings() {
        viewModelScope.launch {
            try {
                val settingsDao = database.settingsDao()
                _uiState.value = SettingsUiState(
                    scannerEnabled = settingsDao.getBoolean(
                        SettingsEntity.KEY_SCANNER_ENABLED,
                        true
                    ),
                    historyEnabled = settingsDao.getBoolean(
                        SettingsEntity.KEY_HISTORY_ENABLED,
                        true
                    ),
                    // BUG-9 FIX (Sprint 16): Use KEY_NOTIFICATION_PROTECTION_ENABLED as the
                    // single source of truth. Fall back to the deprecated key for backward
                    // compatibility with existing installations.
                    notificationScannerEnabled = settingsDao.getBoolean(
                        SettingsEntity.KEY_NOTIFICATION_PROTECTION_ENABLED,
                        false
                    ) || settingsDao.getBoolean(
                        SettingsEntity.KEY_NOTIFICATION_SCANNER_ENABLED,
                        false
                    ),
                    qrScannerDefault = settingsDao.getBoolean(
                        SettingsEntity.KEY_QR_SCANNER_DEFAULT,
                        false
                    ),
                    historyRetentionDays = settingsDao.getInt(
                        SettingsEntity.KEY_HISTORY_RETENTION_DAYS,
                        30
                    ),
                    maxHistoryEntries = settingsDao.getInt(
                        SettingsEntity.KEY_MAX_HISTORY_ENTRIES,
                        500
                    ),
                    clipboardMonitoringEnabled = settingsDao.getBoolean(
                        SettingsEntity.KEY_CLIPBOARD_MONITORING_ENABLED,
                        false
                    )
                )
            } catch (e: Exception) {
                _uiState.value = _uiState.value.copy(
                    errorMessage = "Failed to load settings: ${e.message}"
                )
            }
        }
    }

    /**
     * Toggle scanner enabled/disabled.
     */
    fun onScannerEnabledChanged(enabled: Boolean) {
        _uiState.value = _uiState.value.copy(scannerEnabled = enabled)
        viewModelScope.launch {
            database.settingsDao().setBoolean(
                SettingsEntity.KEY_SCANNER_ENABLED,
                enabled
            )
        }
    }

    /**
     * Toggle history recording enabled/disabled.
     */
    fun onHistoryEnabledChanged(enabled: Boolean) {
        _uiState.value = _uiState.value.copy(historyEnabled = enabled)
        viewModelScope.launch {
            database.settingsDao().setBoolean(
                SettingsEntity.KEY_HISTORY_ENABLED,
                enabled
            )
        }
    }

    /**
     * Toggle notification scanner enabled/disabled.
     *
     * BUG-9 FIX (Sprint 16): Uses KEY_NOTIFICATION_PROTECTION_ENABLED as the
     * single source of truth. The deprecated KEY_NOTIFICATION_SCANNER_ENABLED
     * is no longer written to. Backward compatibility is handled in
     * NotificationListenerService and BootReceiver.
     *
     * BUG-12 FIX (Sprint 18): Also notifies the ProactiveFeatureCoordinator
     * to manage the NotificationListenerService lifecycle (start/stop).
     */
    fun onNotificationScannerEnabledChanged(enabled: Boolean) {
        _uiState.value = _uiState.value.copy(notificationScannerEnabled = enabled)
        viewModelScope.launch {
            database.settingsDao().setBoolean(
                SettingsEntity.KEY_NOTIFICATION_PROTECTION_ENABLED,
                enabled
            )
            // BUG-12: Notify coordinator to manage service lifecycle
            PhishGuardApp.instance.proactiveFeatureCoordinator.toggleFeature(
                SettingsEntity.KEY_NOTIFICATION_PROTECTION_ENABLED,
                enabled
            )
        }
    }


    /**
     * Toggle QR scanner as default scanner.
     */
    fun onQrScannerDefaultChanged(enabled: Boolean) {
        _uiState.value = _uiState.value.copy(qrScannerDefault = enabled)
        viewModelScope.launch {
            database.settingsDao().setBoolean(
                SettingsEntity.KEY_QR_SCANNER_DEFAULT,
                enabled
            )
        }
    }

    /**
     * Update history retention days.
     */
    fun onHistoryRetentionDaysChanged(days: Int) {
        val clamped = days.coerceIn(1, 90)
        _uiState.value = _uiState.value.copy(historyRetentionDays = clamped)
        viewModelScope.launch {
            database.settingsDao().setInt(
                SettingsEntity.KEY_HISTORY_RETENTION_DAYS,
                clamped
            )
        }
    }

    /**
     * Update max history entries.
     */
    fun onMaxHistoryEntriesChanged(entries: Int) {
        val clamped = entries.coerceIn(10, 1000)
        _uiState.value = _uiState.value.copy(maxHistoryEntries = clamped)
        viewModelScope.launch {
            database.settingsDao().setInt(
                SettingsEntity.KEY_MAX_HISTORY_ENTRIES,
                clamped
            )
        }
    }

    /**
     * Clear all scan history.
     */
    fun onClearHistoryClicked() {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(isClearingHistory = true)
            try {
                database.scanHistoryDao().deleteAll()
                _uiState.value = _uiState.value.copy(
                    isClearingHistory = false,
                    clearHistoryDone = true
                )
            } catch (e: Exception) {
                _uiState.value = _uiState.value.copy(
                    isClearingHistory = false,
                    errorMessage = "Failed to clear history: ${e.message}"
                )
            }
        }
    }

    /**
     * Dismiss the clear history confirmation.
     */
    fun onDismissClearHistoryDone() {
        _uiState.value = _uiState.value.copy(clearHistoryDone = false)
    }

    /**
     * Toggle clipboard monitoring enabled/disabled.
     *
     * BUG-12 FIX (Sprint 18): Also notifies the ProactiveFeatureCoordinator
     * to manage the ClipboardMonitor lifecycle (start/stop).
     */
    fun onClipboardMonitoringEnabledChanged(enabled: Boolean) {
        _uiState.value = _uiState.value.copy(clipboardMonitoringEnabled = enabled)
        viewModelScope.launch {
            database.settingsDao().setBoolean(
                SettingsEntity.KEY_CLIPBOARD_MONITORING_ENABLED,
                enabled
            )
            // BUG-12: Notify coordinator to manage service lifecycle
            PhishGuardApp.instance.proactiveFeatureCoordinator.toggleFeature(
                SettingsEntity.KEY_CLIPBOARD_MONITORING_ENABLED,
                enabled
            )
        }
    }

    /**
     * Dismiss the error message.
     */
    fun onDismissError() {
        _uiState.value = _uiState.value.copy(errorMessage = null)
    }

    /**
     * Factory for creating SettingsViewModel with dependencies.
     */
    class Factory : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T {
            val app = PhishGuardApp.instance
            return SettingsViewModel(app.database) as T
        }
    }
}
