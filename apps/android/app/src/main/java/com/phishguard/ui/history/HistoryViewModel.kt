/**
 * ViewModel for the scan history screen.
 *
 * AGENT_ANDROID — Sprint 13: History screen (S13-T6)
 *
 * Manages paginated scan history display with pull-to-refresh, swipe-to-delete,
 * expandable details, and clear-all functionality.
 */
package com.phishguard.ui.history

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.phishguard.PhishGuardApp
import com.phishguard.data.AppDatabase
import com.phishguard.data.entity.ScanHistoryEntity
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/**
 * UI state for the history screen.
 */
data class HistoryUiState(
    val entries: List<ScanHistoryEntity> = emptyList(),
    val isLoading: Boolean = true,
    val isRefreshing: Boolean = false,
    val isLoadingMore: Boolean = false,
    val hasMore: Boolean = true,
    val errorMessage: String? = null,
    val clearHistoryDone: Boolean = false,
    val isClearingHistory: Boolean = false
)

/**
 * ViewModel for the scan history screen.
 *
 * Loads paginated scan history from the Room database.
 */
class HistoryViewModel(
    private val database: AppDatabase
) : ViewModel() {

    private val _uiState = MutableStateFlow(HistoryUiState())
    val uiState: StateFlow<HistoryUiState> = _uiState.asStateFlow()

    companion object {
        /** Number of entries to load per page. */
        private const val PAGE_SIZE = 20
    }

    init {
        loadHistory()
    }

    /**
     * Load the first page of scan history.
     */
    private fun loadHistory() {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(isLoading = true)
            try {
                val entries = database.scanHistoryDao().getPaginated(PAGE_SIZE, 0)
                _uiState.value = _uiState.value.copy(
                    entries = entries,
                    isLoading = false,
                    hasMore = entries.size >= PAGE_SIZE
                )
            } catch (e: Exception) {
                _uiState.value = _uiState.value.copy(
                    isLoading = false,
                    errorMessage = "Failed to load history: ${e.message}"
                )
            }
        }
    }

    /**
     * Refresh the history list (pull-to-refresh).
     */
    fun onRefresh() {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(isRefreshing = true)
            try {
                val entries = database.scanHistoryDao().getPaginated(PAGE_SIZE, 0)
                _uiState.value = _uiState.value.copy(
                    entries = entries,
                    isRefreshing = false,
                    hasMore = entries.size >= PAGE_SIZE
                )
            } catch (e: Exception) {
                _uiState.value = _uiState.value.copy(
                    isRefreshing = false,
                    errorMessage = "Failed to refresh: ${e.message}"
                )
            }
        }
    }

    /**
     * Load more entries (pagination).
     */
    fun onLoadMore() {
        if (_uiState.value.isLoadingMore || !_uiState.value.hasMore) return

        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(isLoadingMore = true)
            try {
                val currentCount = _uiState.value.entries.size
                val moreEntries = database.scanHistoryDao().getPaginated(PAGE_SIZE, currentCount)
                _uiState.value = _uiState.value.copy(
                    entries = _uiState.value.entries + moreEntries,
                    isLoadingMore = false,
                    hasMore = moreEntries.size >= PAGE_SIZE
                )
            } catch (e: Exception) {
                _uiState.value = _uiState.value.copy(
                    isLoadingMore = false,
                    errorMessage = "Failed to load more: ${e.message}"
                )
            }
        }
    }

    /**
     * Delete a single history entry (swipe-to-delete).
     */
    fun onDeleteEntry(entity: ScanHistoryEntity) {
        viewModelScope.launch {
            try {
                database.scanHistoryDao().delete(entity)
                _uiState.value = _uiState.value.copy(
                    entries = _uiState.value.entries.filter { it.id != entity.id }
                )
            } catch (e: Exception) {
                _uiState.value = _uiState.value.copy(
                    errorMessage = "Failed to delete entry: ${e.message}"
                )
            }
        }
    }

    /**
     * Clear all history entries.
     */
    fun onClearAll() {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(isClearingHistory = true)
            try {
                database.scanHistoryDao().deleteAll()
                _uiState.value = _uiState.value.copy(
                    entries = emptyList(),
                    isClearingHistory = false,
                    clearHistoryDone = true,
                    hasMore = false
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
     * Dismiss the error message.
     */
    fun onDismissError() {
        _uiState.value = _uiState.value.copy(errorMessage = null)
    }

    /**
     * Factory for creating HistoryViewModel with dependencies.
     */
    class Factory : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T {
            val app = PhishGuardApp.instance
            return HistoryViewModel(app.database) as T
        }
    }
}
