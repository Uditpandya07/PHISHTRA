/**
 * ViewModel for the blocked URL overlay screen.
 *
 * AGENT_ANDROID — Sprint 16: Notification action to block URL before opening (S16-T3)
 * AGENT_ANDROID — Sprint 4, Task 4.1 (P6): Overlay Enforcement Reliability
 *   - 4.1.2: Overlay Retry Mechanism with exponential backoff (500ms, 1s, 2s), max 3 retries
 *   - 4.1.5: Notification-Only Fallback when overlay fails after all retries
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
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.phishguard.PhishGuardApp
import com.phishguard.data.AppDatabase
import com.phishguard.data.entity.AllowBlockEntity
import com.phishguard.data.entity.ScanHistoryEntity
import com.phishguard.scanner.NotificationTapInterceptor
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
    val actionError: String? = null,

    // ── Overlay Retry State (Task 4.1.2) ─────────────────────────────────
    /** Current retry attempt number (0 = first attempt, 1-3 = retries). */
    val retryAttempt: Int = 0,
    /** Maximum number of retry attempts. */
    val maxRetries: Int = 3,
    /** Whether the overlay launch has failed and retries are in progress. */
    val isRetrying: Boolean = false,
    /** Whether all retry attempts have been exhausted. */
    val retriesExhausted: Boolean = false,
    /** The delay in ms before the next retry attempt. */
    val retryDelayMs: Long = 500L
)

/**
 * ViewModel for the blocked URL overlay screen.
 *
 * Manages the override state machine:
 * - Medium risk: single click to continue (no cooldown)
 * - High/Critical risk: checkbox + 5-second cooldown + override token
 * - Override token expires after 30 seconds
 *
 * Task 4.1.2 (P6): Overlay Retry Mechanism
 * - If startActivity() fails, retry with exponential backoff (500ms, 1s, 2s)
 * - Max 3 retries
 * - Log failures for diagnostics
 *
 * Task 4.1.5 (P6): Notification-Only Fallback
 * - If overlay fails after all retries, post high-priority notification
 * - Notification includes "Open Warning" action button
 * - User is always warned even if overlay can't appear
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

    /** Job for the overlay retry mechanism. */
    private var retryJob: Job? = null

    /** Secure random for token generation. */
    private val secureRandom = SecureRandom()

    companion object {
        /** Cooldown duration for high/critical risk override (seconds). */
        const val OVERRIDE_COOLDOWN_SECONDS = 5

        /** Override token expiry duration (milliseconds). */
        const val TOKEN_EXPIRY_MS = 30_000L

        /** Override token byte length. */
        private const val TOKEN_BYTE_LENGTH = 16

        // ── Task 4.1.2: Retry Constants ──────────────────────────────────
        /** Initial retry delay in milliseconds. */
        private const val RETRY_DELAY_BASE_MS = 500L

        /** Maximum number of retry attempts. */
        private const val MAX_RETRIES = 3

        // ── Task 4.1.5: Fallback Notification Constants ──────────────────
        /** Notification channel ID for overlay fallback notifications. */
        private const val FALLBACK_CHANNEL_ID = "phishguard_overlay_fallback"

        /** Notification channel name for overlay fallback. */
        private const val FALLBACK_CHANNEL_NAME = "Overlay Fallback Warnings"

        /** Notification ID for the fallback notification. */
        private const val FALLBACK_NOTIFICATION_ID = 9001

        /** Request code for the "Open Warning" pending intent. */
        private const val REQUEST_CODE_OPEN_WARNING = 3001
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
                PhishGuardApp.instance.proactiveFeatureCoordinator?.onDomainAllowed(state.domain, "BlockedUrlOverlay")
                _uiState.value = _uiState.value.copy(hasContinued = true)
            }
            "High", "Critical", "Blocked" -> {
                // High/Critical risk: require checkbox + cooldown + valid token
                if (state.riskAcknowledged && state.overrideAvailable && !state.tokenExpired) {
                    PhishGuardApp.instance.proactiveFeatureCoordinator?.onDomainAllowed(state.domain, "BlockedUrlOverlay")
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
        PhishGuardApp.instance.proactiveFeatureCoordinator?.onDomainAllowed(state.domain, "BlockedUrlOverlay")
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

    // ═══════════════════════════════════════════════════════════════════════
    // Task 4.1.2 — Overlay Retry Mechanism
    // ═══════════════════════════════════════════════════════════════════════

    /**
     * Get the retry delay for a given attempt number using exponential backoff.
     *
     * Attempt 0: 500ms (base)
     * Attempt 1: 1000ms (2x)
     * Attempt 2: 2000ms (4x)
     *
     * @param attempt The retry attempt number (0-based).
     * @return The delay in milliseconds before the next retry.
     */
    fun getRetryDelay(attempt: Int): Long {
        return RETRY_DELAY_BASE_MS * (1L shl attempt) // 500ms, 1000ms, 2000ms
    }

    /**
     * Called when the overlay launch attempt fails.
     *
     * This method:
     * 1. Increments the retry counter
     * 2. If retries remain, schedules the next attempt with exponential backoff
     * 3. If all retries exhausted, triggers the notification-only fallback (Task 4.1.5)
     *
     * @param errorMessage The error message from the failed launch attempt.
     * @param onRetry Callback to execute for each retry attempt (e.g., startActivity).
     * @param onFallback Callback to execute when all retries are exhausted.
     */
    fun onOverlayLaunchFailed(
        errorMessage: String,
        onRetry: java.lang.Runnable,
        onFallback: java.lang.Runnable
    ) {
        val currentState = _uiState.value
        val nextAttempt = currentState.retryAttempt + 1

        android.util.Log.w(
            "BlockedUrlOverlayVM",
            "Overlay launch failed (attempt ${currentState.retryAttempt}/$MAX_RETRIES): $errorMessage"
        )

        if (nextAttempt < MAX_RETRIES) {
            // Schedule next retry with exponential backoff
            val delayMs = getRetryDelay(currentState.retryAttempt)
            _uiState.value = currentState.copy(
                retryAttempt = nextAttempt,
                isRetrying = true,
                retryDelayMs = delayMs
            )

            retryJob?.cancel()
            retryJob = viewModelScope.launch {
                delay(delayMs)
                _uiState.value = _uiState.value.copy(isRetrying = false)
                onRetry.run()
            }
        } else {
            // All retries exhausted — trigger notification-only fallback
            android.util.Log.e(
                "BlockedUrlOverlayVM",
                "All overlay retry attempts exhausted for domain: ${currentState.domain}"
            )
            _uiState.value = currentState.copy(
                retriesExhausted = true,
                isRetrying = false
            )
            onFallback.run()
        }
    }

    /**
     * Reset the retry state (e.g., when a retry attempt succeeds).
     */
    fun resetRetryState() {
        retryJob?.cancel()
        _uiState.value = _uiState.value.copy(
            retryAttempt = 0,
            isRetrying = false,
            retriesExhausted = false
        )
    }

    // ═══════════════════════════════════════════════════════════════════════
    // Task 4.1.5 — Notification-Only Fallback
    // ═══════════════════════════════════════════════════════════════════════

    /**
     * Post a high-priority fallback notification when the overlay cannot be shown.
     *
     * This notification:
     * - Has HIGH importance to break through DND
     * - Includes an "Open Warning" action button that retries the overlay
     * - Includes a "Dismiss" action button
     * - Logs the fallback event for diagnostics
     *
     * @param context The application context.
     */
    fun postFallbackNotification(context: Context) {
        val state = _uiState.value

        // Create the notification channel (safe to call multiple times)
        createFallbackNotificationChannel(context)

        // Create the "Open Warning" pending intent — retries the overlay
        val openWarningIntent = Intent(context, BlockedUrlOverlayActivity::class.java).apply {
            putExtra(NotificationTapInterceptor.EXTRA_DETECTED_URL, state.detectedUrl)
            putExtra(NotificationTapInterceptor.EXTRA_DOMAIN, state.domain)
            putExtra(NotificationTapInterceptor.EXTRA_RISK_LEVEL, state.riskLevel)
            putExtra(NotificationTapInterceptor.EXTRA_EXPLANATION_SUMMARY, state.explanationSummary)
            putExtra(NotificationTapInterceptor.EXTRA_SOURCE_APP, state.sourceApp)
            putExtra(NotificationTapInterceptor.EXTRA_SCAN_RESULT_JSON, state.scanResultJson)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        }

        val openWarningPendingIntent = PendingIntent.getActivity(
            context,
            REQUEST_CODE_OPEN_WARNING + state.domain.hashCode(),
            openWarningIntent,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )

        // Create the dismiss pending intent
        val dismissIntent = Intent(context, com.phishguard.scanner.NotificationDismissReceiver::class.java).apply {
            putExtra(NotificationTapInterceptor.EXTRA_DOMAIN, state.domain)
        }
        val dismissPendingIntent = PendingIntent.getBroadcast(
            context,
            REQUEST_CODE_OPEN_WARNING + 1000 + state.domain.hashCode(),
            dismissIntent,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )

        // Build the notification
        val notification = NotificationCompat.Builder(context, FALLBACK_CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_dialog_alert)
            .setContentTitle("⚠️ Phishing URL Blocked")
            .setContentText("PhishGuard blocked a dangerous URL: ${state.domain}")
            .setStyle(
                NotificationCompat.BigTextStyle()
                    .bigText(
                        "PhishGuard blocked a dangerous URL:\n\n" +
                        "Domain: ${state.domain}\n" +
                        "Risk Level: ${state.riskLevel}\n\n" +
                        "Explanation: ${state.explanationSummary}\n\n" +
                        "Tap 'Open Warning' to view details."
                    )
            )
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setAutoCancel(true)
            .setContentIntent(openWarningPendingIntent)
            .addAction(
                android.R.drawable.ic_menu_view,
                "Open Warning",
                openWarningPendingIntent
            )
            .addAction(
                android.R.drawable.ic_menu_close_clear_cancel,
                "Dismiss",
                dismissPendingIntent
            )
            .build()

        // Post the notification
        try {
            val notificationManager =
                context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            notificationManager.notify(FALLBACK_NOTIFICATION_ID, notification)
            android.util.Log.i(
                "BlockedUrlOverlayVM",
                "Fallback notification posted for domain: ${state.domain}"
            )
        } catch (e: Exception) {
            android.util.Log.e(
                "BlockedUrlOverlayVM",
                "Failed to post fallback notification: ${e.message}"
            )
        }
    }

    /**
     * Create the notification channel for overlay fallback notifications.
     * Safe to call multiple times — Android ignores duplicate channels.
     */
    private fun createFallbackNotificationChannel(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return

        try {
            val channel = NotificationChannel(
                FALLBACK_CHANNEL_ID,
                FALLBACK_CHANNEL_NAME,
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "Fallback warnings when the blocking overlay cannot be displayed"
                enableVibration(true)
                setShowBadge(true)
            }

            val notificationManager =
                context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            notificationManager.createNotificationChannel(channel)
        } catch (e: Exception) {
            android.util.Log.e("BlockedUrlOverlayVM", "Failed to create fallback notification channel", e)
        }
    }

    override fun onCleared() {
        super.onCleared()
        cooldownJob?.cancel()
        tokenExpiryJob?.cancel()
        retryJob?.cancel()
    }
}
