/**
 * ViewModel for the proactive feature status dashboard.
 *
 * AGENT_ANDROID — Sprint 18: Cross-feature integration and conflict resolution (S18-T1)
 *
 * Manages the state of the proactive feature status dashboard, including
 * feature toggles, permission states, and Quick Enable All flow.
 */
package com.phishguard.ui.proactive

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.phishguard.PhishGuardApp
import com.phishguard.scanner.ProactiveFeatureCoordinator
import com.phishguard.scanner.ProactiveFeaturesState
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/**
 * UI state for the proactive status dashboard.
 */
data class ProactiveDashboardUiState(
    /** The feature states from the coordinator. */
    val featuresState: ProactiveFeaturesState = ProactiveFeaturesState(),
    /** Whether the Quick Enable All flow is in progress. */
    val quickEnableInProgress: Boolean = false,
    /** The current step in the Quick Enable All flow. */
    val quickEnableStep: Int = 0,
    /** Total steps in the Quick Enable All flow. */
    val quickEnableTotalSteps: Int = 4,
    /** Error message to display, if any. */
    val errorMessage: String? = null,
    /** Success message to display, if any. */
    val successMessage: String? = null,
    /** Whether the dashboard is loading. */
    val isLoading: Boolean = true
)

/**
 * ViewModel for the proactive feature status dashboard.
 *
 * Handles the lifecycle of the proactive feature coordinator and ensures
 * the dashboard state is properly synced with the coordinator's state.
 *
 * # Crash Prevention
 *
 * The coordinator is obtained safely with a retry mechanism. If the app
 * is not fully initialized when the ViewModel is created (e.g., during
 * cold start), the ViewModel will retry up to 5 times with 100ms delays
 * to wait for the coordinator to become available. This prevents the
 * dashboard from showing a permanent "App not initialized" error.
 *
 * # State Sync
 *
 * The ViewModel observes the coordinator's state flow and updates the
 * UI state accordingly. It also provides a [notifyPermissionChanged]
 * method that can be called after permission grants to immediately
 * refresh the feature states.
 */
class ProactiveStatusViewModel(
    application: Application
) : AndroidViewModel(application) {
    private var coordinator: ProactiveFeatureCoordinator? = null
    private val _uiState = MutableStateFlow(ProactiveDashboardUiState())
    val uiState: StateFlow<ProactiveDashboardUiState> = _uiState.asStateFlow()

    init {
        // Retry getting the coordinator with backoff — the app may not be
        // fully initialized when the ViewModel is created during cold start.
        // This prevents the dashboard from showing a permanent error state.
        viewModelScope.launch {
            coordinator = getCoordinatorWithRetry()

            if (coordinator != null) {
                // Do NOT call coordinator.initialize() here — it's already called from
                // PhishGuardApp.onCreate(). Instead, just observe the state.
                // Force an immediate refresh to ensure we have the latest state,
                // especially if the coordinator was initialized before this ViewModel
                // was created (which is the normal case).
                coordinator!!.refreshAllFeatureStates()

                // Observe coordinator state changes
                launch {
                    coordinator!!.state.collect { state ->
                        _uiState.value = _uiState.value.copy(
                            featuresState = state,
                            quickEnableInProgress = state.quickEnableInProgress,
                            isLoading = false
                        )
                    }
                }
            } else {
                _uiState.value = _uiState.value.copy(
                    isLoading = false,
                    errorMessage = "App not initialized"
                )
            }
        }
    }

    /**
     * Safely get the coordinator with retry logic.
     *
     * During cold start, the PhishGuardApp.onCreate() may not have completed
     * initializing the coordinator before the ViewModel is created. This method
     * retries up to [MAX_RETRIES] times with [RETRY_DELAY_MS] delay between
     * attempts to wait for the coordinator to become available.
     *
     * @return The coordinator, or null if it could not be obtained.
     */
    private suspend fun getCoordinatorWithRetry(): ProactiveFeatureCoordinator? {
        for (attempt in 1..MAX_RETRIES) {
            try {
                val app = getApplication<Application>() as? PhishGuardApp
                val coord = app?.proactiveFeatureCoordinator
                if (coord != null) {
                    return coord
                }
            } catch (e: Exception) {
                // App not yet initialized — will retry
            }
            if (attempt < MAX_RETRIES) {
                delay(RETRY_DELAY_MS)
            }
        }
        return null
    }

    /**
     * Notify the coordinator that a permission state has changed.
     *
     * This should be called after:
     * - POST_NOTIFICATIONS permission is granted/denied (Android 13+)
     * - User returns from system Settings (Accessibility, Notification Listener, etc.)
     * - VPN permission is granted/denied
     * - Overlay permission is granted/denied
     *
     * This ensures the dashboard immediately reflects the new permission state
     * without waiting for the next lifecycle event.
     *
     * If the coordinator is not yet available (e.g., during cold start), this
     * method will attempt to obtain it with retry logic before notifying.
     */
    fun notifyPermissionChanged() {
        val coord = coordinator
        if (coord != null) {
            coord.notifyPermissionChanged()
        } else {
            // Coordinator not yet available — try to obtain it and notify
            viewModelScope.launch {
                val c = getCoordinatorWithRetry()
                if (c != null) {
                    coordinator = c
                    c.notifyPermissionChanged()
                }
            }
        }
    }

    /**
     * Refresh all feature states.
     *
     * Ensures the coordinator is initialized before refreshing. If the coordinator
     * is not yet available (e.g., during cold start), this method will attempt to
     * obtain it with retry logic before refreshing.
     *
     * This is called from the lifecycle observer in ProactiveStatusDashboard when
     * the user returns from system Settings (e.g., Accessibility settings,
     * Notification Listener settings). Without this safeguard, the dashboard
     * would show stale permission states if the coordinator was not yet obtained
     * when the lifecycle event fires.
     */
    fun refresh() {
        val coord = coordinator
        if (coord != null) {
            coord.refreshAllFeatureStates()
        } else {
            // Coordinator not yet available — try to obtain it and refresh
            viewModelScope.launch {
                val c = getCoordinatorWithRetry()
                if (c != null) {
                    coordinator = c
                    c.refreshAllFeatureStates()
                }
            }
        }
    }

    /**
     * Toggle a specific feature.
     */
    fun toggleFeature(featureKey: String, enabled: Boolean) {
        coordinator?.toggleFeature(featureKey, enabled)
    }

    /**
     * Enable all features (Quick Enable All).
     *
     * This enables all features in settings and returns the list of
     * permission intents to show to the user.
     */
    fun quickEnableAll() {
        _uiState.value = _uiState.value.copy(
            quickEnableInProgress = true,
            quickEnableStep = 0,
            errorMessage = null,
            successMessage = null
        )

        // Enable all features in settings
        coordinator?.enableAllFeatures()

        // Get permission intents
        val intents = coordinator?.getQuickEnablePermissionIntents() ?: emptyList()

        if (intents.isEmpty()) {
            // All permissions already granted
            _uiState.value = _uiState.value.copy(
                quickEnableInProgress = false,
                successMessage = "All protections are now active!",
                quickEnableStep = _uiState.value.quickEnableTotalSteps
            )
        } else {
            _uiState.value = _uiState.value.copy(
                quickEnableStep = 1,
                successMessage = "Features enabled. Please grant the required permissions."
            )
        }
    }

    /**
     * Get the list of permission intents for Quick Enable All.
     */
    fun getQuickEnablePermissionIntents() = coordinator?.getQuickEnablePermissionIntents() ?: emptyList()

    /**
     * Advance to the next step in the Quick Enable All flow.
     */
    fun advanceQuickEnableStep() {
        val currentStep = _uiState.value.quickEnableStep
        val totalSteps = _uiState.value.quickEnableTotalSteps

        if (currentStep < totalSteps) {
            _uiState.value = _uiState.value.copy(
                quickEnableStep = currentStep + 1
            )
        }

        if (currentStep + 1 >= totalSteps) {
            // All steps completed
            _uiState.value = _uiState.value.copy(
                quickEnableInProgress = false,
                successMessage = "All protections are now active!",
                quickEnableStep = totalSteps
            )
            coordinator?.refreshAllFeatureStates()
        }
    }

    /**
     * Disable all proactive features.
     */
    fun disableAllProtections() {
        coordinator?.disableAllFeatures()
        _uiState.value = _uiState.value.copy(
            successMessage = "All protections disabled"
        )
    }

    /**
     * Dismiss the success message.
     */
    fun dismissSuccess() {
        _uiState.value = _uiState.value.copy(successMessage = null)
    }

    /**
     * Dismiss the error message.
     */
    fun dismissError() {
        _uiState.value = _uiState.value.copy(errorMessage = null)
    }

    /**
     * Get the feature summary text.
     */
    fun getFeatureSummary(): String {
        return coordinator?.getFeatureSummary() ?: "No features available"
    }

    override fun onCleared() {
        super.onCleared()
    }

    companion object {
        /** Maximum number of retries to get the coordinator during cold start. */
        private const val MAX_RETRIES = 5

        /** Delay between retry attempts (milliseconds). */
        private const val RETRY_DELAY_MS = 100L
    }
}
