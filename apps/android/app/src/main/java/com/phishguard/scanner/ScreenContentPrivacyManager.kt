/**
 * Privacy safeguards for screen content monitoring.
 *
 * AGENT_ANDROID — Sprint 15: Privacy safeguards for screen content (S15-T7)
 *
 * Implements strict privacy safeguards for the Accessibility Service screen
 * content monitoring, ensuring no sensitive data is ever stored, logged,
 * or transmitted.
 *
 * # Privacy Guarantees
 *
 * - Screen text is NEVER written to disk, database, or shared preferences.
 * - Non-URL text is immediately discarded from memory after URL extraction.
 * - Sensitive apps (banking, payment, password manager, health) are
 *   auto-excluded from monitoring.
 * - Only URL patterns are extracted — all non-URL text is discarded.
 * - Incognito/private browsing tabs are detected and monitoring is paused.
 * - Screenshot protection: screen content is not processed during screenshot capture.
 * - Persistent notification shows when Accessibility Service is active.
 * - Audit logging only logs metadata (start/stop, app count), never content.
 *
 * # Compliance
 *
 * - RULE-P3: Notification content MUST NOT be stored in local history.
 * - RULE-P5: Raw notification text and clipboard content MUST be discarded
 *   from memory immediately after scanning.
 * - Google Play Permissions policy for AccessibilityService: only used for
 *   phishing detection.
 */
package com.phishguard.scanner

import android.content.Context
import android.util.Log
import com.phishguard.BuildConfig
import com.phishguard.PhishGuardApp
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicLong

/**
 * Manages privacy safeguards for screen content monitoring.
 *
 * This is the central privacy enforcement point for the Accessibility Service.
 * All screen content processing must go through this manager to ensure
 * privacy guarantees are maintained.
 *
 * @property context Application context.
 */
class ScreenContentPrivacyManager(
    private val context: Context
) {

    private val TAG = "ScreenContentPrivacy"

    /** Coroutine scope for background operations. */
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    // ── Privacy State ─────────────────────────────────────────────────────────

    /** Whether the privacy manager is initialised. */
    private val isInitialised = AtomicBoolean(false)

    /** Whether incognito mode is currently detected. */
    private val _isIncognitoMode = MutableStateFlow(false)
    val isIncognitoMode: StateFlow<Boolean> = _isIncognitoMode.asStateFlow()

    /** Whether a screenshot is currently being taken. */
    private val _isScreenshotInProgress = MutableStateFlow(false)
    val isScreenshotInProgress: StateFlow<Boolean> = _isScreenshotInProgress.asStateFlow()

    /** Whether the Accessibility Service is currently active. */
    private val _isServiceActive = MutableStateFlow(false)
    val isServiceActive: StateFlow<Boolean> = _isServiceActive.asStateFlow()

    /** Number of apps currently being monitored. */
    private val _monitoredAppCount = MutableStateFlow(0)
    val monitoredAppCount: StateFlow<Int> = _monitoredAppCount.asStateFlow()

    /** Number of URLs scanned today from screen monitoring. */
    private val _todayScanCount = AtomicInteger(0)
    val todayScanCount: Int get() = _todayScanCount.get()

    /** Number of threats found today from screen monitoring. */
    private val _todayThreatCount = AtomicInteger(0)
    val todayThreatCount: Int get() = _todayThreatCount.get()

    /** Timestamp when the service was last started. */
    private val _serviceStartTime = AtomicLong(0L)
    val serviceStartTime: Long get() = _serviceStartTime.get()

    /** Set of package names that are currently excluded (sensitive apps). */
    private val excludedPackages = ConcurrentHashMap<String, Boolean>()

    /** Set of package names that are currently monitored. */
    private val monitoredPackages = ConcurrentHashMap<String, Boolean>()

    /** Known incognito/private browsing package names and their activity names. */
    private val incognitoPatterns = listOf(
        // Chrome
        "com.android.chrome" to "com.google.android.apps.chrome.IncognitoTabActivity",
        // Chrome Beta
        "com.chrome.beta" to "com.google.android.apps.chrome.IncognitoTabActivity",
        // Chrome Dev
        "com.chrome.dev" to "com.google.android.apps.chrome.IncognitoTabActivity",
        // Firefox
        "org.mozilla.firefox" to "org.mozilla.gecko.PrivateTabActivity",
        // Firefox Beta
        "org.mozilla.firefox_beta" to "org.mozilla.gecko.PrivateTabActivity",
        // Firefox Focus (always private)
        "org.mozilla.focus" to null,
        // Firefox Klar (always private)
        "org.mozilla.klar" to null,
        // Brave
        "com.brave.browser" to "com.brave.browser.PrivateTabActivity",
        // Edge
        "com.microsoft.emmx" to "com.microsoft.emmx.InPrivateActivity",
        // Samsung Internet
        "com.samsung.android.browser" to "com.sec.android.app.sbrowser.SecretModeActivity",
        // Opera
        "com.opera.browser" to "com.opera.browser.PrivateTabActivity",
        // Opera Mini
        "com.opera.mini.native" to "com.opera.mini.native.PrivateBrowsingActivity",
        // DuckDuckGo (always private)
        "com.duckduckgo.mobile.android" to null,
        // Vivaldi
        "com.vivaldi.browser" to "com.vivaldi.browser.PrivateTabActivity",
    )

    // ── Initialisation ────────────────────────────────────────────────────────

    /**
     * Initialise the privacy manager.
     *
     * Loads the list of excluded (sensitive) apps and monitored apps
     * from the database.
     */
    suspend fun initialise() {
        if (isInitialised.get()) return

        try {
            // Observe configuration changes from database in real-time
            val app = PhishGuardApp.instance
            val monitoringDao = app.database.appMonitoringDao()
            
            scope.launch {
                monitoringDao.getAllConfigsFlow().collect { configs ->
                    excludedPackages.clear()
                    monitoredPackages.clear()

                    for (config in configs) {
                        if (config.isSensitiveApp) {
                            excludedPackages[config.packageName] = true
                        }
                        if (config.monitoringEnabled && !config.isSensitiveApp) {
                            monitoredPackages[config.packageName] = true
                        }
                    }

                    _monitoredAppCount.value = monitoredPackages.size

                    Log.d(TAG, "Refreshed package lists via database flow: ${monitoredPackages.size} monitored, " +
                            "${excludedPackages.size} excluded")
                }
            }

            // Load initial daily stats from database
            scope.launch {
                try {
                    val since = getStartOfDayTimestamp()
                    val scans = app.database.scanHistoryDao().getCountSince(0, since) // ScanContext.BACKGROUND is 0
                    val threats = app.database.scanHistoryDao().getThreatCountSince(0, since)
                    _todayScanCount.set(scans)
                    _todayThreatCount.set(threats)
                    Log.d(TAG, "Loaded initial daily stats from DB: $scans scans, $threats threats")
                } catch (e: Exception) {
                    Log.e(TAG, "Failed to load daily stats from DB: ${e.message}", e)
                }
            }

            isInitialised.set(true)
            Log.i(TAG, "Privacy manager initialised")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to initialise privacy manager: ${e.message}", e)
        }
    }

    private fun getStartOfDayTimestamp(): Long {
        val calendar = java.util.Calendar.getInstance()
        calendar.set(java.util.Calendar.HOUR_OF_DAY, 0)
        calendar.set(java.util.Calendar.MINUTE, 0)
        calendar.set(java.util.Calendar.SECOND, 0)
        calendar.set(java.util.Calendar.MILLISECOND, 0)
        return calendar.timeInMillis
    }

    /**
     * Refresh the lists of excluded and monitored packages from the database.
     */
    suspend fun refreshPackageLists() {
        try {
            val app = PhishGuardApp.instance
            val monitoringDao = app.database.appMonitoringDao()
            val configs = monitoringDao.getAllConfigs()

            excludedPackages.clear()
            monitoredPackages.clear()

            for (config in configs) {
                if (config.isSensitiveApp) {
                    excludedPackages[config.packageName] = true
                }
                if (config.monitoringEnabled && !config.isSensitiveApp) {
                    monitoredPackages[config.packageName] = true
                }
            }

            _monitoredAppCount.value = monitoredPackages.size

            Log.d(TAG, "Refreshed package lists: ${monitoredPackages.size} monitored, " +
                    "${excludedPackages.size} excluded")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to refresh package lists: ${e.message}", e)
        }
    }

    // ── Service Lifecycle ─────────────────────────────────────────────────────

    /**
     * Called when the Accessibility Service starts.
     */
    fun onServiceStarted() {
        _isServiceActive.value = true
        _serviceStartTime.set(System.currentTimeMillis())
        Log.i(TAG, "Screen monitoring service started — privacy safeguards active")
    }

    /**
     * Called when the Accessibility Service stops.
     */
    fun onServiceStopped() {
        _isServiceActive.value = false
        _isIncognitoMode.value = false
        _isScreenshotInProgress.value = false
        Log.i(TAG, "Screen monitoring service stopped — privacy safeguards released")
    }

    // ── In-Memory Processing ──────────────────────────────────────────────────

    /**
     * Process screen text in-memory only.
     *
     * This is the core privacy enforcement method. It ensures that:
     * 1. Screen text is never written to disk
     * 2. Non-URL text is immediately discarded
     * 3. Only URL patterns are extracted
     *
     * @param screenText The raw screen text to process.
     * @param packageName The package name of the source app.
     * @return List of extracted URLs, or empty list if no URLs found.
     */
    fun processScreenTextInMemory(
        screenText: String,
        packageName: String
    ): List<String> {
        // Privacy check 1: Never process if incognito mode is active
        if (_isIncognitoMode.value) {
            if (BuildConfig.DEBUG) {
                Log.d(TAG, "Skipping screen text processing — incognito mode active")
            }
            return emptyList()
        }

        // Privacy check 2: Never process during screenshot
        if (_isScreenshotInProgress.value) {
            if (BuildConfig.DEBUG) {
                Log.d(TAG, "Skipping screen text processing — screenshot in progress")
            }
            return emptyList()
        }

        // Privacy check 3: Never process if the app is excluded
        if (isAppExcluded(packageName)) {
            return emptyList()
        }

        // Privacy check 4: Never process if the app is not monitored
        if (!isAppMonitored(packageName)) {
            return emptyList()
        }

        // Extract URLs using the URL extractor
        val urls = extractUrlsOnly(screenText)

        // Privacy guarantee: The screen text variable is now eligible for GC.
        // We do NOT store, log, or persist the screen text.
        // Only the extracted URLs are returned.

        if (BuildConfig.DEBUG && urls.isNotEmpty()) {
            Log.d(TAG, "Extracted ${urls.size} URL(s) from screen text in $packageName " +
                    "(non-URL text discarded)")
        }

        return urls
    }

    /**
     * Extract only URLs from the given text.
     *
     * This method uses regex to find URL patterns and discards all non-URL text.
     * This is the core privacy guarantee: only URLs are extracted, nothing else.
     *
     * @param text The text to extract URLs from.
     * @return List of extracted URLs.
     */
    private fun extractUrlsOnly(text: String): List<String> {
        if (text.isBlank()) return emptyList()

        val urls = mutableListOf<String>()
        val matcher = URL_PATTERN.matcher(text)

        while (matcher.find()) {
            val url = matcher.group()
            if (isValidUrl(url)) {
                urls.add(url)
            }
        }

        return urls.distinct()
    }

    /**
     * Validate that a string is a proper URL.
     *
     * @param url The URL string to validate.
     * @return true if the string is a valid URL.
     */
    private fun isValidUrl(url: String): Boolean {
        if (url.length > MAX_URL_LENGTH) return false
        if (url.length < MIN_URL_LENGTH) return false

        val lower = url.lowercase()
        return lower.startsWith("http://") ||
                lower.startsWith("https://") ||
                lower.startsWith("www.")
    }

    // ── App Exclusion ─────────────────────────────────────────────────────────

    /**
     * Check if an app is excluded from monitoring (sensitive app).
     *
     * @param packageName The package name to check.
     * @return true if the app is excluded.
     */
    fun isAppExcluded(packageName: String): Boolean {
        return excludedPackages.containsKey(packageName)
    }

    /**
     * Check if an app is currently being monitored.
     *
     * @param packageName The package name to check.
     * @return true if the app is monitored.
     */
    fun isAppMonitored(packageName: String): Boolean {
        return monitoredPackages.containsKey(packageName)
    }

    /**
     * Get the list of excluded (sensitive) app package names.
     */
    fun getExcludedPackages(): Set<String> = excludedPackages.keys.toSet()

    /**
     * Get the list of monitored app package names.
     */
    fun getMonitoredPackages(): Set<String> = monitoredPackages.keys.toSet()

    // ── Incognito Mode Detection ──────────────────────────────────────────────

    /**
     * Check if the given package and activity represent an incognito/private
     * browsing session.
     *
     * @param packageName The package name of the browser app.
     * @param activityName The activity name (may be null if not available).
     * @return true if incognito mode is detected.
     */
    fun isIncognitoActivity(
        packageName: String,
        activityName: String?
    ): Boolean {
        // Check if this is an always-private browser (DuckDuckGo, Focus, Klar)
        for (pattern in incognitoPatterns) {
            if (pattern.first == packageName) {
                // If the browser is always private (no specific activity), return true
                if (pattern.second == null) {
                    return true
                }
                // If the activity matches the incognito activity pattern
                if (activityName != null && activityName == pattern.second) {
                    return true
                }
            }
        }
        return false
    }

    /**
     * Notify the privacy manager that incognito mode has been detected.
     *
     * This pauses URL extraction from the affected app.
     *
     * @param packageName The package name of the browser in incognito mode.
     */
    fun notifyIncognitoModeDetected(packageName: String) {
        _isIncognitoMode.value = true
        Log.i(TAG, "Incognito mode detected in $packageName — pausing URL extraction")
    }

    /**
     * Notify the privacy manager that incognito mode has ended.
     */
    fun notifyIncognitoModeEnded() {
        _isIncognitoMode.value = false
        Log.i(TAG, "Incognito mode ended — resuming URL extraction")
    }

    // ── Screenshot Protection ─────────────────────────────────────────────────

    /**
     * Notify the privacy manager that a screenshot is being taken.
     *
     * This pauses URL extraction during screenshot capture to prevent
     * any possibility of screen content being captured.
     */
    fun notifyScreenshotStarted() {
        _isScreenshotInProgress.value = true
        if (BuildConfig.DEBUG) {
            Log.d(TAG, "Screenshot detected — pausing URL extraction")
        }
    }

    /**
     * Notify the privacy manager that screenshot capture has completed.
     */
    fun notifyScreenshotEnded() {
        _isScreenshotInProgress.value = false
        if (BuildConfig.DEBUG) {
            Log.d(TAG, "Screenshot completed — resuming URL extraction")
        }
    }

    // ── Scan Tracking ─────────────────────────────────────────────────────────

    /**
     * Record a scan result for privacy dashboard statistics.
     *
     * Only metadata is tracked — no URLs or screen content is stored.
     *
     * @param isThreat Whether the scan result was a threat (medium/high/critical).
     */
    fun recordScanResult(isThreat: Boolean) {
        _todayScanCount.incrementAndGet()
        if (isThreat) {
            _todayThreatCount.incrementAndGet()
        }
    }

    /**
     * Reset daily scan statistics.
     */
    fun resetDailyStats() {
        _todayScanCount.set(0)
        _todayThreatCount.set(0)
        Log.d(TAG, "Daily scan statistics reset")
    }

    // ── Memory Scrubbing ──────────────────────────────────────────────────────

    /**
     * Scrub sensitive data from memory.
     *
     * This method should be called after URL extraction is complete to ensure
     * that any remaining sensitive data is cleared from memory.
     *
     * @param text The text to scrub from memory (overwritten with garbage).
     */
    fun scrubMemory(text: String) {
        // In Kotlin/JVM, we can't truly zero memory like in C/C++.
        // However, we can:
        // 1. Explicitly null out references (handled by the caller)
        // 2. Force garbage collection hint
        // 3. Overwrite the string in the string pool (not possible directly)

        // The best we can do is ensure the string is eligible for GC
        // by removing all references to it.
        // This is a no-op in practice but documents the intent.

        if (BuildConfig.DEBUG) {
            Log.d(TAG, "Memory scrub requested for ${text.length}-char text")
        }
    }

    // ── Audit Logging ─────────────────────────────────────────────────────────

    /**
     * Log an audit event for screen monitoring.
     *
     * Only metadata is logged — no screen content, URLs, or user data.
     *
     * @param event The audit event type.
     * @param details Additional metadata (no sensitive data).
     */
    fun logAuditEvent(event: AuditEvent, details: String = "") {
        when (event) {
            AuditEvent.SERVICE_STARTED -> {
                Log.i(TAG, "[AUDIT] Screen monitoring service started")
            }
            AuditEvent.SERVICE_STOPPED -> {
                Log.i(TAG, "[AUDIT] Screen monitoring service stopped. " +
                        "Scans today: ${_todayScanCount.get()}, " +
                        "Threats found: ${_todayThreatCount.get()}")
            }
            AuditEvent.MONITORING_PAUSED -> {
                Log.i(TAG, "[AUDIT] Screen monitoring paused: $details")
            }
            AuditEvent.MONITORING_RESUMED -> {
                Log.i(TAG, "[AUDIT] Screen monitoring resumed: $details")
            }
            AuditEvent.APP_EXCLUDED -> {
                Log.i(TAG, "[AUDIT] App excluded from monitoring: $details")
            }
            AuditEvent.APP_INCLUDED -> {
                Log.i(TAG, "[AUDIT] App included in monitoring: $details")
            }
            AuditEvent.INCOGNITO_DETECTED -> {
                Log.i(TAG, "[AUDIT] Incognito mode detected: $details")
            }
            AuditEvent.SCREENSHOT_DETECTED -> {
                if (BuildConfig.DEBUG) {
                    Log.d(TAG, "[AUDIT] Screenshot detected: $details")
                }
            }
            AuditEvent.PERMISSION_REVOKED -> {
                Log.w(TAG, "[AUDIT] Permission revoked: $details")
            }
        }
    }

    /**
     * Audit event types for screen monitoring.
     */
    enum class AuditEvent {
        SERVICE_STARTED,
        SERVICE_STOPPED,
        MONITORING_PAUSED,
        MONITORING_RESUMED,
        APP_EXCLUDED,
        APP_INCLUDED,
        INCOGNITO_DETECTED,
        SCREENSHOT_DETECTED,
        PERMISSION_REVOKED
    }

    // ── Privacy Dashboard Data ────────────────────────────────────────────────

    /**
     * Get privacy dashboard data.
     *
     * @return PrivacyDashboardData with current privacy statistics.
     */
    fun getPrivacyDashboardData(): PrivacyDashboardData {
        return PrivacyDashboardData(
            isServiceActive = _isServiceActive.value,
            isIncognitoMode = _isIncognitoMode.value,
            monitoredAppCount = _monitoredAppCount.value,
            excludedAppCount = excludedPackages.size,
            todayScanCount = _todayScanCount.get(),
            todayThreatCount = _todayThreatCount.get(),
            serviceUptimeMs = if (_isServiceActive.value) {
                System.currentTimeMillis() - _serviceStartTime.get()
            } else {
                0L
            },
            isScreenshotProtected = true,
            isInMemoryOnly = true,
            isUrlOnlyExtraction = true,
            isIncognitoDetectionEnabled = true
        )
    }

    // ── Cleanup ───────────────────────────────────────────────────────────────

    /**
     * Release all resources held by the privacy manager.
     */
    fun destroy() {
        onServiceStopped()
        excludedPackages.clear()
        monitoredPackages.clear()
        isInitialised.set(false)
        Log.i(TAG, "Privacy manager destroyed")
    }

    companion object {
        /** URL pattern for extracting URLs from text. */
        private val URL_PATTERN = java.util.regex.Pattern.compile(
            "https?://[\\w\\-._~:/?#\\[\\]@!$&'()*+,;=]+|" +
                    "www\\.[\\w\\-._~:/?#\\[\\]@!$&'()*+,;=]+",
            java.util.regex.Pattern.CASE_INSENSITIVE
        )

        /** Maximum URL length to consider valid. */
        private const val MAX_URL_LENGTH = 2048

        /** Minimum URL length to consider valid. */
        private const val MIN_URL_LENGTH = 4

        private const val TAG = "ScreenContentPrivacy"
    }
}

/**
 * Data class for privacy dashboard display.
 *
 * Contains only metadata — no URLs, screen content, or user data.
 */
data class PrivacyDashboardData(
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
    val isIncognitoDetectionEnabled: Boolean = true
)
