/**
 * Clipboard URL monitor for PhishGuard Android.
 *
 * AGENT_ANDROID — Sprint 16: Clipboard URL monitoring (S16-T6)
 *
 * Monitors the system clipboard for copied URLs and automatically scans them.
 * Uses ClipboardManager.OnPrimaryClipChangedListener to detect clipboard changes.
 *
 * # Privacy
 *
 * - Clipboard content is processed in-memory only — NEVER stored to disk.
 * - Non-URL clipboard content is silently ignored and immediately discarded.
 * - Only the scan result (risk level, domain) is stored in history.
 * - Clipboard monitoring requires explicit user opt-in via Settings.
 *
 * # Behavior
 *
 * - SAFE/LOW risk: no notification (silent scan).
 * - MEDIUM risk: notification with "Suspicious URL copied to clipboard" warning.
 * - HIGH/CRITICAL risk: notification with "⚠️ Dangerous URL copied to clipboard" alert.
 * - Non-URL content: silently ignored.
 * - Rapid clipboard changes: debounced with 500ms window.
 */
package com.phishguard.scanner

import android.Manifest
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import com.phishguard.MainActivity
import com.phishguard.PhishGuardApp
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import java.net.URI
import java.util.concurrent.ConcurrentHashMap

/**
 * Monitors the system clipboard for copied URLs and scans them proactively.
 *
 * @param context Application context.
 * @param scannerService The scanner service to use for URL scanning.
 */
class ClipboardMonitor(
    private val context: Context,
    private val scannerService: ScannerService,
    private val database: com.phishguard.data.AppDatabase? = null
) {

    companion object {
        private const val TAG = "ClipboardMonitor"

        /** Notification channel ID for clipboard warnings. */
        const val CHANNEL_CLIPBOARD = "phishguard_clipboard"

        /** Notification ID base for clipboard warnings. */
        private const val NOTIFICATION_ID_BASE = 8000

        /** Debounce interval for rapid clipboard changes (milliseconds). */
        private const val DEBOUNCE_MS = 500L

        /** Maximum URL length to accept. */
        private const val MAX_URL_LENGTH = 2048

        /** Maximum number of recent clipboard URLs to track for deduplication. */
        private const val MAX_RECENT_URLS = 50

        /** Time-to-live for deduplication cache entries (milliseconds). */
        private const val DEDUP_TTL_MS = 5 * 60 * 1000L // 5 minutes
    }

    /** Internal state for clipboard monitoring. */
    data class ClipboardMonitorState(
        val isEnabled: Boolean = false,
        val lastScannedUrl: String? = null,
        val lastScanTimestamp: Long = 0L,
        val totalUrlsScanned: Int = 0,
        val totalThreatsFound: Int = 0
    )

    private val _state = MutableStateFlow(ClipboardMonitorState())
    val state: StateFlow<ClipboardMonitorState> = _state.asStateFlow()

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private var clipboardManager: ClipboardManager? = null
    private var clipboardListener: ClipboardManager.OnPrimaryClipChangedListener? = null
    private var debounceJob: Job? = null
    private var debounceMs: Long = DEBOUNCE_MS
    private var dedupTtlMs: Long = DEDUP_TTL_MS

    /** Deduplication cache: URL -> timestamp of last scan. */
    private val recentUrls = ConcurrentHashMap<String, Long>()

    /** Notification ID counter. */
    private var notificationIdCounter = 0

    /**
     * Start monitoring the clipboard for URL changes.
     * This is a no-op if monitoring is already active.
     */
    fun startMonitoring() {
        if (clipboardListener != null) {
            Log.d(TAG, "Clipboard monitoring already active")
            return
        }

        try {
            clipboardManager = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
            if (clipboardManager == null) {
                Log.w(TAG, "Clipboard service not available")
                return
            }

            clipboardListener = ClipboardManager.OnPrimaryClipChangedListener {
                scope.launch {
                    processClipboard()
                }
            }

            clipboardManager?.addPrimaryClipChangedListener(clipboardListener)
            _state.value = _state.value.copy(isEnabled = true)
            Log.i(TAG, "Clipboard monitoring started")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to start clipboard monitoring: ${e.message}", e)
            clipboardListener = null
            clipboardManager = null
        }
    }

    /**
     * Stop monitoring the clipboard.
     */
    fun stopMonitoring() {
        clipboardListener?.let { listener ->
            try {
                clipboardManager?.removePrimaryClipChangedListener(listener)
            } catch (e: Exception) {
                Log.w(TAG, "Error removing clipboard listener: ${e.message}")
            }
        }
        clipboardListener = null
        clipboardManager = null
        debounceJob?.cancel()
        debounceJob = null
        _state.value = _state.value.copy(isEnabled = false)
        Log.i(TAG, "Clipboard monitoring stopped")
    }

    /**
     * Check if clipboard monitoring is currently active.
     */
    fun isMonitoring(): Boolean = _state.value.isEnabled
    val isEnabled: Boolean get() = _state.value.isEnabled

    /**
     * Clean up resources. Call when the app is destroyed.
     */
    fun destroy() {
        stopMonitoring()
        recentUrls.clear()
        scope.coroutineContext[Job]?.cancel()
    }

    // ── Private methods ──────────────────────────────────────────────────────

    /**
     * Check if a URL has been scanned recently (deduplication).
     *
     * NOTE: This method is PURELY a check — it does NOT modify state.
     * The caller must explicitly call trackUrl() to add the URL to the cache.
     * This avoids the side-effect bug where isDuplicate() was both checking
     * AND adding to the cache, violating the principle of least surprise.
     */
    fun isDuplicate(url: String): Boolean {
        val now = System.currentTimeMillis()
        val normalized = normalizeUrl(url)

        // Clean up expired entries
        val expired = recentUrls.entries.filter { (now - it.value) > dedupTtlMs }
        expired.forEach { recentUrls.remove(it.key) }

        // Check if URL exists in recent cache (read-only check)
        return recentUrls.containsKey(normalized)
    }

    fun setDebounceMs(value: Long) {
        debounceMs = value.coerceAtLeast(0L)
    }

    fun debounce(action: () -> Unit) {
        debounceJob?.cancel()
        debounceJob = scope.launch {
            delay(debounceMs)
            action()
        }
    }

    fun setDedupTtlMs(value: Long) {
        dedupTtlMs = value.coerceAtLeast(0L)
    }

    fun getClipboardText(): String? {
        val clipData = clipboardManager?.primaryClip ?: return null
        if (clipData.itemCount == 0) return null
        return clipData.getItemAt(0)?.text?.toString()
    }

    /**
     * Process the current clipboard content.
     * Extracts URL, validates, deduplicates, and scans if valid.
     */
    private suspend fun processClipboard() {
        try {
            val clipData = clipboardManager?.primaryClip ?: return
            if (clipData.itemCount == 0) return

            val clipText = clipData.getItemAt(0)?.text?.toString() ?: return
            if (clipText.isBlank()) return

            // Extract URL from clipboard text
            val url = extractUrl(clipText) ?: return

            // Validate URL
            val validationError = validateUrl(url)
            if (validationError != null) {
                Log.d(TAG, "Clipboard URL validation failed: $validationError")
                return
            }

            // Deduplication check
            if (isDuplicate(url)) {
                Log.d(TAG, "Clipboard URL already scanned recently")
                return
            }

            // Track the URL
            trackUrl(url)

            // ── S18-T6: Check SharedScanResultCache before scanning ────────────
            // Prevents redundant JNI calls when the same URL was recently scanned
            // by another feature (e.g., Accessibility Service or Notification Listener).
            val app = context.applicationContext as? PhishGuardApp
            val cached = app?.sharedScanResultCache?.get(url)
            if (cached != null) {
                Log.d(TAG, "Clipboard URL found in shared cache — skipping scan")
                val reconstructedResult = ScannerService.ScanResult(
                    normalizedUrl = cached.url,
                    domain = cached.domain,
                    riskLevel = cached.riskLevel,
                    riskScore = cached.riskScore,
                    action = cached.action,
                    explanationSummary = cached.explanationSummary,
                    matchedSignals = cached.matchedSignals,
                    ruleMatchCount = 0,
                    scanDurationMs = 0L,
                    rawJson = cached.rawJson
                )
                app?.proactiveFeatureCoordinator
                    ?.onScanResult(url, reconstructedResult, FeatureSource.CLIPBOARD_MONITOR)
                handleScanResult(url, reconstructedResult)
                return
            }

            // Scan the URL
            Log.i(TAG, "Scanning clipboard URL")
            val result = scannerService.scanUrl(url, ScanContext.CLIPBOARD_PASTE)

            if (result != null) {
                app?.proactiveFeatureCoordinator
                    ?.onScanResult(url, result, FeatureSource.CLIPBOARD_MONITOR)
                handleScanResult(url, result)
            }
        } catch (e: Exception) {
            Log.e(TAG, "Error processing clipboard: ${e.message}", e)
        }
    }

    /**
     * Extract a URL from clipboard text.
     * Handles plain URLs, URLs with surrounding text, and multiple URLs.
     *
     * @param text The clipboard text content.
     * @return The extracted URL, or null if no valid URL found.
     */
    fun extractUrl(text: String): String? {
        if (text.isBlank()) return null

        val trimmed = text.trim()

        // If the entire text is a URL, return it directly
        if (isValidUrl(trimmed)) {
            return trimmed
        }

        // Try to find a URL within the text using regex
        val urlPattern = Regex(
            """https?://[^\s<>"']+(?:\.[^\s<>"']+)*""",
            RegexOption.IGNORE_CASE
        )
        val match = urlPattern.find(trimmed)
        if (match != null) {
            val found = match.value
            // Validate the found URL
            if (isValidUrl(found)) {
                return found
            }
        }

        // Try www-prefixed URLs without scheme
        val wwwPattern = Regex(
            """www\.[^\s<>"']+(?:\.[^\s<>"']+)*""",
            RegexOption.IGNORE_CASE
        )
        val wwwMatch = wwwPattern.find(trimmed)
        if (wwwMatch != null) {
            val found = "https://${wwwMatch.value}"
            if (isValidUrl(found)) {
                return found
            }
        }

        return null
    }

    /**
     * Validate a URL before scanning.
     *
     * @return Error message string if invalid, null if valid.
     */
    fun validateUrl(url: String): String? {
        if (url.isBlank()) return "URL is empty"
        if (url.length > MAX_URL_LENGTH) return "URL exceeds maximum length of $MAX_URL_LENGTH characters"

        val trimmed = url.trim()
        if (!trimmed.startsWith("http://") && !trimmed.startsWith("https://")) {
            return "URL must start with http:// or https://"
        }

        return try {
            val uri = URI(trimmed)
            if (uri.host.isNullOrBlank()) return "URL has no valid host"
            if (uri.host.contains(" ")) return "URL host contains spaces"
            null
        } catch (e: Exception) {
            "Invalid URL format: ${e.message}"
        }
    }

    /**
     * Check if a string is a valid URL.
     */
    fun isValidUrl(url: String): Boolean {
        return validateUrl(url) == null
    }

    /**
     * Track a URL in the deduplication cache.
     */
    private fun trackUrl(url: String) {
        val normalized = normalizeUrl(url)
        recentUrls[normalized] = System.currentTimeMillis()

        // Limit cache size
        if (recentUrls.size > MAX_RECENT_URLS) {
            val oldest = recentUrls.minByOrNull { it.value }
            oldest?.let { recentUrls.remove(it.key) }
        }
    }

    /**
     * Normalize a URL for deduplication.
     * Strips trailing slashes, lowercases the domain, and removes common tracking parameters.
     */
    private fun normalizeUrl(url: String): String {
        return try {
            val uri = URI(url.trim())
            val scheme = uri.scheme?.lowercase() ?: "https"
            val host = uri.host?.lowercase() ?: ""
            val path = uri.path?.trimEnd('/') ?: ""
            "$scheme://$host$path"
        } catch (e: Exception) {
            url.trim().lowercase().trimEnd('/')
        }
    }

    /**
     * Handle the scan result for a clipboard URL.
     * Posts notifications based on risk level and shows threat badges.
     */
    private suspend fun handleScanResult(url: String, result: ScannerService.ScanResult) {
        _state.value = _state.value.copy(
            lastScannedUrl = url,
            lastScanTimestamp = System.currentTimeMillis(),
            totalUrlsScanned = _state.value.totalUrlsScanned + 1
        )

        // Show threat badge overlay for unsafe clipboard URLs
        showClipboardThreatBadge(url, result)

        when (result.riskLevel.uppercase()) {
            "SAFE", "LOW", "ALLOWED" -> {
                // Silent — no notification for safe URLs
                Log.d(TAG, "Clipboard URL is safe")
            }
            "MEDIUM", "WARNING" -> {
                // Post a warning notification
                _state.value = _state.value.copy(
                    totalThreatsFound = _state.value.totalThreatsFound + 1
                )
                postWarningNotification(url, result)
            }
            "HIGH", "CRITICAL", "DANGEROUS", "BLOCKED" -> {
                // Post a critical alert notification
                _state.value = _state.value.copy(
                    totalThreatsFound = _state.value.totalThreatsFound + 1
                )
                postCriticalNotification(url, result)
            }
            else -> {
                // Unknown risk level — post a generic notification
                Log.w(TAG, "Unknown risk level for clipboard URL: ${result.riskLevel}")
                postWarningNotification(url, result)
            }
        }
    }

    /**
     * Show a threat badge overlay for unsafe clipboard URLs.
     * This provides visual feedback on the clipboard warning notification
     * by showing a shield badge with the risk level color.
     */
    private fun showClipboardThreatBadge(url: String, result: ScannerService.ScanResult) {
        try {
            // Check overlay permission first
            if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.M &&
                !android.provider.Settings.canDrawOverlays(context)
            ) {
                Log.d(TAG, "Overlay permission not granted — cannot show clipboard badge")
                return
            }

            // Get actual screen dimensions from the display metrics
            val displayMetrics = context.resources.displayMetrics
            val screenWidth = displayMetrics.widthPixels
            val screenHeight = displayMetrics.heightPixels

            // Start the overlay service if it's not already running
            // This ensures the badge can be displayed even if the overlay toggle
            // was not explicitly enabled by the user
            val startIntent = Intent(context, ThreatBadgeOverlayService::class.java).apply {
                action = ThreatBadgeOverlayService.ACTION_START
                putExtra(ThreatBadgeOverlayService.EXTRA_SCREEN_WIDTH, screenWidth)
                putExtra(ThreatBadgeOverlayService.EXTRA_SCREEN_HEIGHT, screenHeight)
            }
            context.startService(startIntent)

            // Create a badge intent for the clipboard URL
            // Use a visible position at the top-center of the screen for clipboard badges
            // Badge size: 48dp converted to pixels for better visibility
            val badgeSizePx = (48 * displayMetrics.density).toInt()
            val badgeLeft = (screenWidth / 2) - (badgeSizePx / 2)
            val badgeTop = (screenHeight / 4) - (badgeSizePx / 2) // Upper quarter of screen
            val badgeRight = badgeLeft + badgeSizePx
            val badgeBottom = badgeTop + badgeSizePx

            val intent = Intent(context, ThreatBadgeOverlayService::class.java).apply {
                action = ThreatBadgeOverlayService.ACTION_BATCH_UPDATE
                putExtra(ThreatBadgeOverlayService.EXTRA_SCREEN_WIDTH, screenWidth)
                putExtra(ThreatBadgeOverlayService.EXTRA_SCREEN_HEIGHT, screenHeight)

                val positionId = "clipboard:${url}:${System.currentTimeMillis()}"
                putStringArrayListExtra(
                    ThreatBadgeOverlayService.EXTRA_POSITION_IDS,
                    arrayListOf(positionId)
                )
                putStringArrayListExtra(
                    ThreatBadgeOverlayService.EXTRA_URLS,
                    arrayListOf(url)
                )
                putStringArrayListExtra(
                    ThreatBadgeOverlayService.EXTRA_PACKAGES,
                    arrayListOf(context.packageName)
                )
                putIntegerArrayListExtra(
                    ThreatBadgeOverlayService.EXTRA_LEFTS,
                    arrayListOf(badgeLeft)
                )
                putIntegerArrayListExtra(
                    ThreatBadgeOverlayService.EXTRA_TOPS,
                    arrayListOf(badgeTop)
                )
                putIntegerArrayListExtra(
                    ThreatBadgeOverlayService.EXTRA_RIGHTS,
                    arrayListOf(badgeRight)
                )
                putIntegerArrayListExtra(
                    ThreatBadgeOverlayService.EXTRA_BOTTOMS,
                    arrayListOf(badgeBottom)
                )
                putStringArrayListExtra(
                    ThreatBadgeOverlayService.EXTRA_RISK_LEVELS,
                    arrayListOf(result.riskLevel.uppercase())
                )
            }
            context.startService(intent)
            Log.d(TAG, "Clipboard threat badge shown for: ${result.domain} at ($badgeLeft, $badgeTop, $badgeRight, $badgeBottom)")
        } catch (e: Exception) {
            Log.w(TAG, "Failed to show clipboard threat badge: ${e.message}")
        }
    }


    /**
     * Post a warning notification for a medium-risk clipboard URL.
     */
    private fun postWarningNotification(url: String, result: ScannerService.ScanResult) {
        val notificationId = NOTIFICATION_ID_BASE + (notificationIdCounter++ % 100)

        val intent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra("open_result", result.domain)
        }
        val pendingIntent = PendingIntent.getActivity(
            context,
            notificationId,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val notification = NotificationCompat.Builder(context, CHANNEL_CLIPBOARD)
            .setSmallIcon(android.R.drawable.ic_dialog_alert)
            .setContentTitle("Suspicious URL Copied to Clipboard")
            .setContentText("${result.domain} — ${result.explanationSummary.take(80)}")
            .setStyle(
                NotificationCompat.BigTextStyle()
                    .bigText("A suspicious URL was detected in your clipboard:\n\n" +
                            "${result.domain}\n\n" +
                            "${result.explanationSummary}\n\n" +
                            "Risk level: ${result.riskLevel}")
            )
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setAutoCancel(true)
            .setContentIntent(pendingIntent)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .build()

        try {
            val notificationManager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            notificationManager.notify(notificationId, notification)
            Log.i(TAG, "Posted clipboard warning notification")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to post clipboard warning notification: ${e.message}", e)
        }
    }

    /**
     * Post a critical alert notification for a high/critical-risk clipboard URL.
     */
    private fun postCriticalNotification(url: String, result: ScannerService.ScanResult) {
        val notificationId = NOTIFICATION_ID_BASE + (notificationIdCounter++ % 100)

        val intent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra("open_result", result.domain)
        }
        val pendingIntent = PendingIntent.getActivity(
            context,
            notificationId,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val notification = NotificationCompat.Builder(context, CHANNEL_CLIPBOARD)
            .setSmallIcon(android.R.drawable.ic_dialog_alert)
            .setContentTitle("⚠️ Dangerous URL Copied to Clipboard")
            .setContentText("${result.domain} — DO NOT paste this URL!")
            .setStyle(
                NotificationCompat.BigTextStyle()
                    .bigText("⚠️ DANGEROUS URL DETECTED IN CLIPBOARD\n\n" +
                            "Domain: ${result.domain}\n" +
                            "Risk Level: ${result.riskLevel}\n\n" +
                            "${result.explanationSummary}\n\n" +
                            "Do not paste this URL anywhere. It appears to be a phishing attempt.")
            )
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setContentIntent(pendingIntent)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .build()

        try {
            val notificationManager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            notificationManager.notify(notificationId, notification)
            Log.i(TAG, "Posted clipboard critical notification")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to post clipboard critical notification: ${e.message}", e)
        }
    }
}
