/**
 * ViewModel for the blocked URL overlay screen.
 *
 * AGENT_ANDROID — Sprint 16: Notification action to block URL before opening (S16-T3)
 *
 * Manages the override state machine for the blocked URL overlay.
 * Provides the same override flow as ResultViewModel:
 * - Medium risk: single click to continue
 * - High/Critical risk: checkbox + 5-second cooldown + override token with 30-second expiry
 *
 * S16-T3 Subtasks:
 * - Full-screen warning overlay with override flow
 * - Checkbox + 5-second cooldown for high/critical risk
 * - Override token with 30-second expiry
 * - Action buttons: Go Back, View Details, Continue Anyway
 * - Haptic feedback on blocked URL overlay appearance
 */
package com.phishguard.ui.blocked

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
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
 * UI state for the blocked URL overlay screen.
 */
data class BlockedUrlOverlayUiState(
    /** The detected URL that was blocked. */
    val detectedUrl: String = "",
    /** The domain extracted from the URL. */
    val domain: String = "",
    /** The risk level of the scan result. */
    val riskLevel: String = "",
    /** The explanation summary from the scan. */
    val explanationSummary: String = "",
    /** The sender name from the notification. */
    val senderName: String = "",
    /** The source app package name. */
    val sourcePackage: String = "",
    /** The source app display name. */
    val sourceApp: String = "",
    /** The scan result JSON for persistence. */
    val scanResultJson: String = "",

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
 * ViewModel for the blocked URL overlay screen.
 *
 * Manages the override state machine:
 * - Medium risk: single click to continue (no cooldown)
 * - High/Critical risk: checkbox + 5-second cooldown + override token
 * - Override token expires after 30 seconds
 */
class BlockedUrlOverlayViewModel(
    application: Application,
    private val database: AppDatabase,
    private val scannerService: ScannerService
) : AndroidViewModel(application) {

    private val _uiState = MutableStateFlow(BlockedUrlOverlayUiState())
    val uiState: StateFlow<BlockedUrlOverlayUiState> = _uiState.asStateFlow()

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

    /**
     * Initialize the ViewModel with the blocked URL data.
     *
     * @param detectedUrl The detected URL.
     * @param domain The domain extracted from the URL.
     * @param riskLevel The risk level of the scan result.
     * @param explanationSummary The explanation summary.
     * @param senderName The sender name from the notification.
     * @param sourcePackage The source app package name.
     * @param sourceApp The source app display name.
     * @param scanResultJson The scan result JSON.
     */
    fun initialize(
        detectedUrl: String,
        domain: String,
        riskLevel: String,
        explanationSummary: String,
        senderName: String,
        sourcePackage: String,
        sourceApp: String,
        scanResultJson: String
    ) {
        _uiState.value = BlockedUrlOverlayUiState(
            detectedUrl = detectedUrl,
            domain = domain,
            riskLevel = riskLevel,
            explanationSummary = explanationSummary,
            senderName = senderName,
            sourcePackage = sourcePackage,
            sourceApp = sourceApp,
            scanResultJson = scanResultJson
        )

        // Persist the scan result to history
        persistScanResult(detectedUrl, domain, riskLevel, scanResultJson)

        // Start override flow based on risk level
        startOverrideFlow(riskLevel)
    }

    /**
     * Persist the scan result to the scan history database.
     */
    private fun persistScanResult(
        url: String,
        domain: String,
        riskLevel: String,
        resultJson: String
    ) {
        viewModelScope.launch {
            try {
                database.scanHistoryDao().insert(
                    ScanHistoryEntity(
                        url = url,
                        domain = domain,
                        riskLevel = riskLevel,
                        riskScore = 0.0,
                        action = "Block",
                        resultJson = resultJson,
                        ruleMatchCount = 0,
                        scanDurationMs = 0,
                        scanContext = 0,
                        scanContextLabel = "notification_blocked",
                        isViewed = false
                    )
                )
            } catch (e: Exception) {
                // Non-critical — log but don't block the UI
                android.util.Log.e("BlockedUrlOverlayVM", "Failed to persist scan result", e)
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
        val riskLevel = state.riskLevel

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
        val state = _uiState.value
        viewModelScope.launch {
            try {
                val allowBlockDao = database.allowBlockDao()
                // Check if domain is already in blocklist — if so, remove it first
                val existing = allowBlockDao.getByDomain(state.domain)
                if (existing != null && existing.isBlocked) {
                    allowBlockDao.delete(existing)
                }
                // Add to allowlist
                allowBlockDao.insert(
                    AllowBlockEntity(
                        domain = state.domain,
                        isBlocked = false,
                        reason = "Allowed from blocked URL overlay"
                    )
                )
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
        val state = _uiState.value
        viewModelScope.launch {
            try {
                val allowBlockDao = database.allowBlockDao()
                // Check if domain is already in allowlist — if so, remove it first
                val existing = allowBlockDao.getByDomain(state.domain)
                if (existing != null && !existing.isBlocked) {
                    allowBlockDao.delete(existing)
                }
                // Add to blocklist
                allowBlockDao.insert(
                    AllowBlockEntity(
                        domain = state.domain,
                        isBlocked = true,
                        reason = "Blocked from blocked URL overlay"
                    )
                )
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
}
