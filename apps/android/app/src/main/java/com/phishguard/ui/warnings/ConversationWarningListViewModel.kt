/**
 * ViewModel for the conversation warning list screen.
 *
 * AGENT_ANDROID — Sprint 16: Pre-open URL warning notification (S16-T2)
 *
 * Manages the state for displaying warnings grouped by conversation
 * from encrypted chat apps. Provides filtering by source app and
 * access to warning details.
 */
package com.phishguard.ui.warnings

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.phishguard.PhishGuardApp
import com.phishguard.scanner.PreOpenWarningNotificationManager
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/**
 * UI state for the conversation warning list screen.
 */
data class ConversationWarningListUiState(
    /** All warnings grouped by conversation. */
    val conversationGroups: List<ConversationWarningGroup> = emptyList(),
    /** The currently selected source app filter (null = all apps). */
    val selectedSourceApp: String? = null,
    /** Whether the list is loading. */
    val isLoading: Boolean = false,
    /** Error message if loading failed. */
    val errorMessage: String? = null
)

/**
 * A group of warnings from the same conversation.
 */
data class ConversationWarningGroup(
    /** The display name of the source app. */
    val sourceApp: String,
    /** The name of the sender. */
    val senderName: String,
    /** The package name of the source app. */
    val sourcePackage: String,
    /** The warnings in this conversation. */
    val warnings: List<PreOpenWarningNotificationManager.WarningEntry>,
    /** The highest risk level in this conversation. */
    val highestRiskLevel: String,
    /** The timestamp of the most recent warning. */
    val lastWarningTimestampMs: Long
)

/**
 * ViewModel for the conversation warning list screen.
 *
 * Provides access to warnings detected by the pre-open warning
 * notification manager, grouped by conversation.
 */
class ConversationWarningListViewModel : ViewModel() {

    private val _uiState = MutableStateFlow(ConversationWarningListUiState())
    val uiState: StateFlow<ConversationWarningListUiState> = _uiState.asStateFlow()

    /** Available source apps for filtering. */
    private val _availableApps = MutableStateFlow<List<String>>(emptyList())
    val availableApps: StateFlow<List<String>> = _availableApps.asStateFlow()

    init {
        loadWarnings()
    }

    /**
     * Load warnings from the pre-open warning notification manager.
     */
    fun loadWarnings() {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(isLoading = true, errorMessage = null)

            try {
                val app = PhishGuardApp.instance
                val warningManager = PreOpenWarningNotificationManager(app)
                val allWarnings = warningManager.getAllWarnings()

                // Group warnings by conversation
                val groups = allWarnings
                    .groupBy { "${it.sourcePackage}:${it.senderName}" }
                    .map { (_, warnings) ->
                        val first = warnings.first()
                        ConversationWarningGroup(
                            sourceApp = first.sourceApp,
                            senderName = first.senderName,
                            sourcePackage = first.sourcePackage,
                            warnings = warnings.sortedByDescending { it.timestampMs },
                            highestRiskLevel = warnings.maxOf { riskLevelPriority(it.riskLevel) }
                                .let { priority -> riskLevelFromPriority(priority) },
                            lastWarningTimestampMs = warnings.maxOf { it.timestampMs }
                        )
                    }
                    .sortedByDescending { it.lastWarningTimestampMs }

                // Extract available apps for filtering
                val apps = groups.map { it.sourceApp }.distinct()

                _availableApps.value = apps

                // Apply current filter
                val filteredGroups = if (_uiState.value.selectedSourceApp != null) {
                    groups.filter { it.sourceApp == _uiState.value.selectedSourceApp }
                } else {
                    groups
                }

                _uiState.value = _uiState.value.copy(
                    conversationGroups = filteredGroups,
                    isLoading = false
                )
            } catch (e: Exception) {
                _uiState.value = _uiState.value.copy(
                    isLoading = false,
                    errorMessage = "Failed to load warnings: ${e.message}"
                )
            }
        }
    }

    /**
     * Filter warnings by source app.
     *
     * @param sourceApp The source app to filter by, or null to show all.
     */
    fun filterByApp(sourceApp: String?) {
        _uiState.value = _uiState.value.copy(selectedSourceApp = sourceApp)
        loadWarnings()
    }

    /**
     * Clear all warnings.
     */
    fun clearAllWarnings() {
        viewModelScope.launch {
            try {
                val app = PhishGuardApp.instance
                val warningManager = PreOpenWarningNotificationManager(app)
                warningManager.clearAllWarnings()
                loadWarnings()
            } catch (e: Exception) {
                _uiState.value = _uiState.value.copy(
                    errorMessage = "Failed to clear warnings: ${e.message}"
                )
            }
        }
    }

    /**
     * Get the risk level priority for sorting.
     * Higher number = higher priority.
     */
    private fun riskLevelPriority(riskLevel: String): Int {
        return when (riskLevel) {
            "Critical" -> 4
            "High" -> 3
            "Medium" -> 2
            "Low" -> 1
            else -> 0
        }
    }

    /**
     * Convert a priority number back to a risk level string.
     */
    private fun riskLevelFromPriority(priority: Int): String {
        return when (priority) {
            4 -> "Critical"
            3 -> "High"
            2 -> "Medium"
            1 -> "Low"
            else -> "Unknown"
        }
    }
}
