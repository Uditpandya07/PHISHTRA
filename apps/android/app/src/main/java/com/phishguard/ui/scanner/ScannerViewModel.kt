/**
 * ViewModel for the scanner screen.
 *
 * AGENT_ANDROID — Sprint 11: ScannerService
 * AGENT_ANDROID — Sprint 13: Scanner screen (S13-T1)
 *
 * Manages the scanner UI state: URL input, scan progress, results,
 * allow/block domain actions, and View Details navigation.
 *
 * S13-T1 Subtasks:
 * - URL validation: reject non-http/https schemes, check URL length < 2048 chars
 * - Loading state with circular progress indicator during scan
 * - Result card with action buttons (View Details, Allow Domain, Block Domain)
 * - Keyboard actions: Enter to submit, Escape to clear
 * - Empty state: illustration and message when no scans performed yet
 * - Error state: scan failure message with retry option
 * - Copy explaining local-only scanning in the UI
 */
package com.phishguard.ui.scanner

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.phishguard.PhishGuardApp
import com.phishguard.data.AppDatabase
import com.phishguard.data.entity.AllowBlockEntity
import com.phishguard.data.entity.ScanHistoryEntity
import com.phishguard.scanner.ScanContext
import com.phishguard.scanner.ScannerService
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/**
 * UI state for the scanner screen.
 */
data class ScannerUiState(
    val urlInput: String = "",
    val validationError: String? = null,
    val isScanning: Boolean = false,
    val scanResult: ScannerService.ScanResult? = null,
    val scanError: String? = null,
    val recentHistory: List<ScanHistoryEntity> = emptyList(),
    val isScannerReady: Boolean = false,
    val lastScanHistoryId: Long? = null
)

/**
 * ViewModel for the scanner screen.
 *
 * @param database The Room database instance.
 * @param scannerService The scanner service instance.
 */
class ScannerViewModel(
    private val database: AppDatabase,
    private val scannerService: ScannerService
) : ViewModel() {

    private val _uiState = MutableStateFlow(ScannerUiState())
    val uiState: StateFlow<ScannerUiState> = _uiState.asStateFlow()

    /** Maximum URL length accepted by the scanner UI (S13-T1). */
    companion object {
        const val MAX_URL_LENGTH_UI = 2048
    }

    init {
        // Check if scanner is ready
        _uiState.value = _uiState.value.copy(
            isScannerReady = com.phishguard.scanner.RustBridge.isReady()
        )

        // Observe recent history
        viewModelScope.launch {
            database.scanHistoryDao().getAllFlow().collect { history ->
                _uiState.value = _uiState.value.copy(
                    recentHistory = history.take(10)
                )
            }
        }
    }

    /**
     * Update the URL input text and validate it.
     *
     * S13-T1: URL validation — reject non-http/https schemes,
     * check URL length < 2048 chars.
     */
    fun onUrlInputChanged(url: String) {
        val error = if (url.isNotBlank()) {
            validateUrlInput(url)
        } else {
            null
        }
        _uiState.value = _uiState.value.copy(
            urlInput = url,
            validationError = error,
            scanResult = null,
            scanError = null
        )
    }

    /**
     * Validate URL input for the UI layer.
     *
     * S13-T1: URL validation rules:
     * - Must start with http:// or https://
     * - Must not exceed 2048 characters
     * - Must pass ScannerService validation
     */
    private fun validateUrlInput(url: String): String? {
        val trimmed = url.trim()

        // Check length
        if (trimmed.length > MAX_URL_LENGTH_UI) {
            return "URL exceeds maximum length of $MAX_URL_LENGTH_UI characters"
        }

        // Must start with http:// or https://
        if (!trimmed.startsWith("http://") && !trimmed.startsWith("https://")) {
            return "URL must start with http:// or https://"
        }

        // Use ScannerService validation for deeper checks
        return scannerService.validateUrl(trimmed)
    }

    /**
     * Trigger a scan of the current URL input.
     *
     * S13-T1: Scan trigger with loading state and error handling.
     */
    fun onScanClicked() {
        val url = _uiState.value.urlInput.trim()
        val validationError = validateUrlInput(url)
        if (validationError != null) {
            _uiState.value = _uiState.value.copy(validationError = validationError)
            return
        }

        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(
                isScanning = true,
                scanResult = null,
                scanError = null
            )

            val result = scannerService.scanUrl(
                url,
                ScanContext.MANUAL_ENTRY
            )

            if (result != null) {
                _uiState.value = _uiState.value.copy(
                    isScanning = false,
                    scanResult = result
                )
            } else {
                _uiState.value = _uiState.value.copy(
                    isScanning = false,
                    scanError = "Scan failed. Please check the URL and try again."
                )
            }
        }
    }

    /**
     * Clear the current scan result and input.
     *
     * S13-T1: Escape key handler calls this.
     */
    fun onClearClicked() {
        _uiState.value = _uiState.value.copy(
            urlInput = "",
            validationError = null,
            scanResult = null,
            scanError = null
        )
    }

    /**
     * Handle View Details action — navigates to the full result screen.
     *
     * S13-T1: View Details action button.
     *
     * Uses the scan result's rawJson to find the matching history entry.
     * Falls back to searching by normalizedUrl if rawJson lookup fails.
     * After setting the navigation ID, the LaunchedEffect in ScannerScreen
     * will trigger navigation. The ID is consumed (reset to null) after
     * navigation to prevent re-navigation when returning from the result screen.
     */
    fun onViewDetailsClicked() {
        val result = _uiState.value.scanResult ?: return
        viewModelScope.launch {
            try {
                // First try to find the history entry by rawJson match
                // This is more reliable than URL matching since normalizedUrl
                // may only contain the host name
                val allHistory = database.scanHistoryDao().getPaginated(50, 0)
                val historyEntry = allHistory.firstOrNull { entry ->
                    entry.resultJson == result.rawJson
                } ?: database.scanHistoryDao()
                    .getMostRecentByUrl(result.normalizedUrl)

                if (historyEntry != null) {
                    _uiState.value = _uiState.value.copy(
                        lastScanHistoryId = historyEntry.id
                    )
                }
            } catch (e: Exception) {
                android.util.Log.e("ScannerVM", "Failed to find history entry: ${e.message}")
            }
        }
    }

    /**
     * Consume the last scan history ID after navigation has been triggered.
     * This prevents the LaunchedEffect from re-triggering navigation when
     * the user returns from the result screen.
     */
    fun onNavigatedToResult() {
        _uiState.value = _uiState.value.copy(lastScanHistoryId = null)
    }


    /**
     * Handle Allow Domain action — adds the domain to the allowlist.
     *
     * S13-T1: Allow Domain action button.
     */
    fun onAllowDomainClicked() {
        val result = _uiState.value.scanResult ?: return
        viewModelScope.launch {
            val allowBlockDao = database.allowBlockDao()
            // Check if domain is already in blocklist — if so, remove it first
            val existing = allowBlockDao.getByDomain(result.domain)
            if (existing != null && existing.isBlocked) {
                allowBlockDao.delete(existing)
            }
            // Add to allowlist
            allowBlockDao.insert(
                AllowBlockEntity(
                    domain = result.domain,
                    isBlocked = false,
                    reason = "Allowed from scanner"
                )
            )
            // Update scan history
            val historyEntry = database.scanHistoryDao()
                .getMostRecentByUrl(result.normalizedUrl)
            if (historyEntry != null) {
                database.scanHistoryDao().markAsAllowed(historyEntry.id)
            }
        }
    }

    /**
     * Handle Block Domain action — adds the domain to the blocklist.
     *
     * S13-T1: Block Domain action button.
     */
    fun onBlockDomainClicked() {
        val result = _uiState.value.scanResult ?: return
        viewModelScope.launch {
            val allowBlockDao = database.allowBlockDao()
            // Check if domain is already in allowlist — if so, remove it first
            val existing = allowBlockDao.getByDomain(result.domain)
            if (existing != null && !existing.isBlocked) {
                allowBlockDao.delete(existing)
            }
            // Add to blocklist
            allowBlockDao.insert(
                AllowBlockEntity(
                    domain = result.domain,
                    isBlocked = true,
                    reason = "Blocked from scanner"
                )
            )
            // Update scan history
            val historyEntry = database.scanHistoryDao()
                .getMostRecentByUrl(result.normalizedUrl)
            if (historyEntry != null) {
                database.scanHistoryDao().markAsBlocked(historyEntry.id)
            }
        }
    }

    /**
     * Factory for creating ScannerViewModel with dependencies.
     */
    class Factory : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T {
            val app = try {
                PhishGuardApp.instance
            } catch (e: Exception) {
                throw IllegalStateException("PhishGuardApp not initialized yet", e)
            }
            return ScannerViewModel(app.database, app.scannerService) as T
        }
    }
}
