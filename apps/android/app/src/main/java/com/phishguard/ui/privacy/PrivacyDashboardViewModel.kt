/**
 * ViewModel for the Privacy Dashboard screen.
 *
 * AGENT_ANDROID — Sprint 15: Privacy safeguards for screen content (S15-T7)
 *
 * Manages the state of the privacy dashboard, including:
 * - Service status (active/inactive)
 * - Today's scan and threat counts
 * - Monitored and excluded app counts
 * - Privacy guarantee status
 * - Service uptime
 *
 * # Privacy
 *
 * - Only metadata (counts, status, uptime) is exposed.
 * - No URLs, screen content, or user data is stored in the ViewModel.
 */
package com.phishguard.ui.privacy

import android.app.Application
import android.util.Log
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.phishguard.PhishGuardApp
import com.phishguard.scanner.ScreenContentPrivacyManager
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/**
 * UI state for the privacy dashboard.
 */
data class PrivacyDashboardUiState(
    /** Whether the Accessibility Service is currently active. */
    val isServiceActive: Boolean = false,
    /** Whether incognito mode is currently detected. */
    val isIncognitoMode: Boolean = false,
    /** Number of apps currently being monitored. */
    val monitoredAppCount: Int = 0,
    /** Number of apps excluded from monitoring (sensitive apps). */
    val excludedAppCount: Int = 0,
    /** Number of URLs scanned today from screen monitoring. */
    val todayScanCount: Int = 0,
    /** Number of threats found today from screen monitoring. */
    val todayThreatCount: Int = 0,
    /** Service uptime in milliseconds. */
    val serviceUptimeMs: Long = 0L,
    /** Whether screenshot protection is enabled. */
    val isScreenshotProtected: Boolean = true,
    /** Whether screen content is processed in-memory only. */
    val isInMemoryOnly: Boolean = true,
    /** Whether only URLs are extracted (non-URL text discarded). */
    val isUrlOnlyExtraction: Boolean = true,
    /** Whether incognito mode detection is enabled. */
    val isIncognitoDetectionEnabled: Boolean = true,
    /** Whether data is still loading. */
    val isLoading: Boolean = true
)

/**
 * ViewModel for the Privacy Dashboard screen.
 *
 * Provides privacy-related statistics and status information
 * about screen content monitoring.
 */
class PrivacyDashboardViewModel(
    application: Application
) : AndroidViewModel(application) {

    private val TAG = "PrivacyDashboardVM"

    /** Reference to the privacy manager. */
    private val privacyManager: ScreenContentPrivacyManager by lazy {
        PhishGuardApp.instance.screenContentPrivacyManager
    }

    /** The UI state. */
    private val _uiState = MutableStateFlow(PrivacyDashboardUiState())
    val uiState: StateFlow<PrivacyDashboardUiState> = _uiState.asStateFlow()

    init {
        refreshDashboard()
    }

    /**
     * Refresh the dashboard data from the privacy manager.
     */
    fun refreshDashboard() {
        viewModelScope.launch(Dispatchers.Default) {
            try {
                _uiState.value = _uiState.value.copy(isLoading = true)

                // Get data from privacy manager
                val data = privacyManager.getPrivacyDashboardData()

                _uiState.value = PrivacyDashboardUiState(
                    isServiceActive = data.isServiceActive,
                    isIncognitoMode = data.isIncognitoMode,
                    monitoredAppCount = data.monitoredAppCount,
                    excludedAppCount = data.excludedAppCount,
                    todayScanCount = data.todayScanCount,
                    todayThreatCount = data.todayThreatCount,
                    serviceUptimeMs = data.serviceUptimeMs,
                    isScreenshotProtected = data.isScreenshotProtected,
                    isInMemoryOnly = data.isInMemoryOnly,
                    isUrlOnlyExtraction = data.isUrlOnlyExtraction,
                    isIncognitoDetectionEnabled = data.isIncognitoDetectionEnabled,
                    isLoading = false
                )

                Log.d(TAG, "Dashboard refreshed: ${data.todayScanCount} scans, " +
                        "${data.todayThreatCount} threats, " +
                        "${data.monitoredAppCount} monitored, " +
                        "${data.excludedAppCount} excluded")
            } catch (e: Exception) {
                Log.e(TAG, "Failed to refresh dashboard: ${e.message}", e)
                _uiState.value = _uiState.value.copy(isLoading = false)
            }
        }
    }

    /**
     * Factory for creating PrivacyDashboardViewModel.
     */
    class Factory(
        private val application: Application
    ) : androidx.lifecycle.ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : androidx.lifecycle.ViewModel> create(modelClass: Class<T>): T {
            if (modelClass.isAssignableFrom(PrivacyDashboardViewModel::class.java)) {
                return PrivacyDashboardViewModel(application) as T
            }
            throw IllegalArgumentException("Unknown ViewModel class: ${modelClass.name}")
        }

        companion object {
            private var cachedFactory: Factory? = null

            fun create(application: Application): Factory {
                return cachedFactory ?: Factory(application).also { cachedFactory = it }
            }
        }
    }
}
