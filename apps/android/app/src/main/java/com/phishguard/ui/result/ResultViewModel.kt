/**
 * ViewModel for the result/warning screen.
 *
 * AGENT_ANDROID — Sprint 13: Result/warning screen (S13-T2)
 *
 * Manages the override state machine for medium, high, and critical risk levels.
 * Provides override token generation with 30-second expiry, cooldown timer
 * management, and allow/block domain actions.
 *
 * S13-T2 Subtasks:
 * - Medium-risk flow: warning with "Continue Anyway" button (single-step)
 * - High/critical flow: checkbox + 5-second cooldown before override available
 * - Override token with 30-second expiry
 * - Countdown timer display during cooldown
 * - Action buttons: Go Back, Allow Domain, Block Domain
 * - Keyboard navigation: ESC to go back, Tab to cycle buttons
 */
package com.phishguard.ui.result

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.phishguard.PhishGuardApp
import com.phishguard.data.AppDatabase
import com.phishguard.data.entity.AllowBlockEntity
import com.phishguard.data.entity.ScanHistoryEntity
import com.phishguard.scanner.ScannerService
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import java.security.SecureRandom
import java.util.Base64

/**
 * UI state for the result/warning screen.
 */
data class ResultUiState(
    /** The scan result to display. */
    val scanResult: ScannerService.ScanResult? = null,
    /** The scan history entity (for persistence). */
    val historyEntity: ScanHistoryEntity? = null,
    /** Whether the result data is still loading. */
    val isLoading: Boolean = true,
    /** Error message if loading failed. */
    val errorMessage: String? = null,

    // ── Override flow state ──────────────────────────────────────────────
    /** Whether the user has checked the "I understand the risks" checkbox. */
    val riskAcknowledged: Boolean = false,
    /** Remaining cooldown seconds (0 = cooldown complete). */
    val cooldownRemaining: Int = 5,
    /** Whether the override is currently available. */
    val overrideAvailable: Boolean = false,
    /** The current override token (null if not generated). */
    val overrideToken: String? = null,
    /** Whether the override token has expired. */
    val tokenExpired: Boolean = false,
    /** Whether the user has chosen to continue despite the warning. */
    val hasContinued: Boolean = false,

    // ── Action feedback ──────────────────────────────────────────────────
    /** Whether the domain was just added to the allowlist. */
    val allowActionDone: Boolean = false,
    /** Whether the domain was just added to the blocklist. */
    val blockActionDone: Boolean = false,
    /** Error message for action failures. */
    val actionError: String? = null
)

/**
 * ViewModel for the result/warning screen.
 *
 * Manages the override state machine:
 * - Medium risk: single click to continue (no cooldown)
 * - High/Critical risk: checkbox + 5-second cooldown + override token
 * - Override token expires after 30 seconds
 */
class ResultViewModel(
    private val database: AppDatabase,
    private val scannerService: ScannerService,
    private val scanId: Long? = null
) : ViewModel() {

    private val _uiState = MutableStateFlow(ResultUiState())
    val uiState: StateFlow<ResultUiState> = _uiState.asStateFlow()

    /** Job for the cooldown countdown timer. */
    private var cooldownJob: Job? = null

    /** Job for the override token expiry timer. */
    private var tokenExpiryJob: Job? = null

    /** Secure random for token generation. */
    private val secureRandom = SecureRandom()

    companion object {
        /** Cooldown duration for high/critical risk override (seconds). */
        const val OVERRIDE_COOLDOWN_SECONDS = 5

        /** Override token expiry duration (milliseconds). */
        const val TOKEN_EXPIRY_MS = 30_000L

        /** Override token byte length. */
        private const val TOKEN_BYTE_LENGTH = 16
    }

    init {
        loadScanResult()
    }

    /**
     * Load the scan result from the database by scan ID.
     */
    private fun loadScanResult() {
        if (scanId == null) {
            _uiState.value = _uiState.value.copy(
                isLoading = false,
                errorMessage = "No scan result ID provided"
            )
            return
        }

        viewModelScope.launch {
            try {
                val entity = database.scanHistoryDao().getById(scanId)
                if (entity == null) {
                    _uiState.value = _uiState.value.copy(
                        isLoading = false,
                        errorMessage = "Scan result not found"
                    )
                    return@launch
                }

                // Parse the scan result from stored JSON
                val result = scannerService.parseResultFromJson(
                    entity.resultJson,
                    entity.url,
                    entity.domain,
                    entity.scanDurationMs
                )

                if (result == null) {
                    _uiState.value = _uiState.value.copy(
                        isLoading = false,
                        errorMessage = "Failed to parse scan result"
                    )
                    return@launch
                }

                // Mark as viewed
                database.scanHistoryDao().markAsViewed(scanId)

                _uiState.value = _uiState.value.copy(
                    isLoading = false,
                    scanResult = result,
                    historyEntity = entity
                )

                // Start override flow based on risk level
                startOverrideFlow(result.riskLevel)

            } catch (e: Exception) {
                _uiState.value = _uiState.value.copy(
                    isLoading = false,
                    errorMessage = "Failed to load scan result: ${e.message}"
                )
            }
        }
    }

    /**
     * Start the override flow based on risk level.
     *
     * - Safe/Low/Allowed: no override needed
     * - Medium: override available immediately (single click)
     * - High/Critical: requires checkbox + cooldown
     */
    private fun startOverrideFlow(riskLevel: String) {
        when (riskLevel) {
            "Medium" -> {
                // Medium risk: override available immediately
                _uiState.value = _uiState.value.copy(
                    cooldownRemaining = 0,
                    overrideAvailable = true
                )
            }
            "High", "Critical", "Blocked" -> {
                // High/Critical risk: start cooldown
                startCooldown()
            }
            // Safe/Low/Allowed: no override needed
        }
    }

    /**
     * Start the 5-second cooldown countdown for high/critical risk.
     */
    private fun startCooldown() {
        cooldownJob?.cancel()
        cooldownJob = viewModelScope.launch {
            _uiState.value = _uiState.value.copy(cooldownRemaining = OVERRIDE_COOLDOWN_SECONDS)

            for (i in OVERRIDE_COOLDOWN_SECONDS downTo 1) {
                delay(1000L)
                _uiState.value = _uiState.value.copy(cooldownRemaining = i - 1)
            }

            // Cooldown complete — check if checkbox is checked
            if (_uiState.value.riskAcknowledged) {
                enableOverride()
            }
        }
    }

    /**
     * Handle the "I understand the risks" checkbox toggle.
     *
     * @param checked Whether the checkbox is checked.
     */
    fun onRiskAcknowledgedChanged(checked: Boolean) {
        _uiState.value = _uiState.value.copy(riskAcknowledged = checked)

        // If cooldown is complete and checkbox is checked, enable override
        if (checked && _uiState.value.cooldownRemaining <= 0) {
            enableOverride()
        }
    }

    /**
     * Enable the override: generate token and start expiry timer.
     */
    private fun enableOverride() {
        val token = generateOverrideToken()
        _uiState.value = _uiState.value.copy(
            overrideAvailable = true,
            overrideToken = token,
            tokenExpired = false
        )

        // Start token expiry timer (30 seconds)
        startTokenExpiryTimer()
    }

    /**
     * Start the 30-second override token expiry timer.
     */
    private fun startTokenExpiryTimer() {
        tokenExpiryJob?.cancel()
        tokenExpiryJob = viewModelScope.launch {
            delay(TOKEN_EXPIRY_MS)
            _uiState.value = _uiState.value.copy(
                tokenExpired = true,
                overrideAvailable = false,
                overrideToken = null
            )
        }
    }

    /**
     * Generate a cryptographically secure override token.
     *
     * @return Base64-encoded token string.
     */
    private fun generateOverrideToken(): String {
        val bytes = ByteArray(TOKEN_BYTE_LENGTH)
        secureRandom.nextBytes(bytes)
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes)
    }

    /**
     * Validate an override token.
     *
     * @param token The token to validate.
     * @return true if the token is valid and not expired.
     */
    fun validateOverrideToken(token: String): Boolean {
        val state = _uiState.value
        return state.overrideAvailable
                && !state.tokenExpired
                && state.overrideToken == token
    }

    /**
     * Handle the "Continue Anyway" action.
     *
     * For medium risk: proceeds immediately.
     * For high/critical risk: requires checkbox + cooldown + valid token.
     */
    fun onContinueAnyway() {
        val state = _uiState.value
        val riskLevel = state.scanResult?.riskLevel ?: return

        when (riskLevel) {
            "Medium" -> {
                // Medium risk: proceed immediately
                _uiState.value = _uiState.value.copy(hasContinued = true)
            }
            "High", "Critical", "Blocked" -> {
                // High/Critical risk: require checkbox + cooldown + valid token
                if (state.riskAcknowledged && state.overrideAvailable && !state.tokenExpired) {
                    _uiState.value = _uiState.value.copy(hasContinued = true)
                }
            }
        }
    }

    /**
     * Handle the "Go Back" action.
     */
    fun onGoBack() {
        // Navigation is handled by the UI layer
    }

    /**
     * Handle the "Allow Domain" action.
     */
    fun onAllowDomain() {
        val result = _uiState.value.scanResult ?: return
        viewModelScope.launch {
            try {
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
                        reason = "Allowed from result screen"
                    )
                )
                // Update scan history
                val historyEntry = _uiState.value.historyEntity
                if (historyEntry != null) {
                    database.scanHistoryDao().markAsAllowed(historyEntry.id)
                }
                _uiState.value = _uiState.value.copy(allowActionDone = true)
            } catch (e: Exception) {
                _uiState.value = _uiState.value.copy(
                    actionError = "Failed to allow domain: ${e.message}"
                )
            }
        }
    }

    /**
     * Handle the "Block Domain" action.
     */
    fun onBlockDomain() {
        val result = _uiState.value.scanResult ?: return
        viewModelScope.launch {
            try {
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
                        reason = "Blocked from result screen"
                    )
                )
                // Update scan history
                val historyEntry = _uiState.value.historyEntity
                if (historyEntry != null) {
                    database.scanHistoryDao().markAsBlocked(historyEntry.id)
                }
                _uiState.value = _uiState.value.copy(blockActionDone = true)
            } catch (e: Exception) {
                _uiState.value = _uiState.value.copy(
                    actionError = "Failed to block domain: ${e.message}"
                )
            }
        }
    }

    /**
     * Dismiss the action error message.
     */
    fun onDismissActionError() {
        _uiState.value = _uiState.value.copy(actionError = null)
    }

    override fun onCleared() {
        super.onCleared()
        cooldownJob?.cancel()
        tokenExpiryJob?.cancel()
    }

    /**
     * Factory for creating ResultViewModel with dependencies.
     */
    class Factory(private val scanId: Long? = null) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T {
            val app = PhishGuardApp.instance
            return ResultViewModel(app.database, app.scannerService, scanId) as T
        }
    }
}
