/**
 * Notification listener service for proactive URL scanning.
 *
 * AGENT_ANDROID — Sprint 12: Notification listener (S12-T3)
 * AGENT_ANDROID — Sprint 12: Notification URL extraction (S12-T4)
 * AGENT_ANDROID — Sprint 12: Warning notification behavior (S12-T5)
 * AGENT_ANDROID — Sprint 16: Enhanced notification listener for encrypted chat apps (S16-T1)
 *
 * Monitors incoming notifications, extracts URLs, and triggers background
 * scanning. Posts warning notifications for high-risk results.
 *
 * Features:
 * - URL extraction from notification title, body, sub text, info text, and big text
 * - App-specific URL extraction for encrypted chat apps (WhatsApp, Signal, Telegram, Messenger, SMS)
 * - Conversation-aware deduplication: same URL from same conversation scanned only once per 5 minutes
 * - MessagingStyle notification support for extracting URLs from individual messages
 * - Grouped notification handling for multiple messages from same conversation
 * - Per-app opt-out list (user-configurable)
 * - Deduplication: same URL scanned only once per 5-minute window
 * - Rate limiting: max 10 scans per minute to prevent battery drain
 * - Infinite loop prevention: ignores notifications from own app
 * - Service lifecycle management: restarts after process kill
 * - Graceful permission revocation handling
 *
 * # Privacy
 *
 * - Raw notification content is NEVER stored in the database (RULE-P3).
 * - URLs are extracted, scanned, and the result is stored — the original
 *   notification text is discarded immediately after URL extraction (RULE-P5).
 * - No notification content is logged in release builds.
 * - The service only activates after explicit user permission (RULE-P4).
 */
package com.phishguard.scanner

import android.content.ComponentName
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.IBinder
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import android.util.Log
import com.phishguard.PhishGuardApp
import com.phishguard.data.entity.SettingsEntity
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.util.concurrent.ConcurrentHashMap

/**
 * Notification listener that extracts URLs and triggers scanning.
 *
 * Requires explicit user grant of BIND_NOTIFICATION_LISTENER_SERVICE permission.
 * The service is automatically restarted by Android if killed, using
 * START_STICKY behavior.
 *
 * Enhanced in Sprint 16 with:
 * - App-specific URL extraction for encrypted chat apps
 * - Conversation-aware deduplication
 * - MessagingStyle notification support
 * - Grouped notification handling
 */
class NotificationListenerService : NotificationListenerService() {

    private val TAG = "NotificationListener"
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    /** URL extractor for notification text content (Sprint 12). */
    private val urlExtractor = NotificationUrlExtractor()

    /** App-specific URL extractor for encrypted chat apps (Sprint 16). */
    private val encryptedChatExtractor = EncryptedChatUrlExtractor()

    /** Conversation-aware deduplicator (Sprint 16). */
    private val conversationDeduplicator = ConversationAwareDeduplicator()

    /** Warning notification manager for posting scan result notifications. */
    private lateinit var warningNotificationManager: WarningNotificationManager

    /** Rate limiter: track scans per minute. */
    private val scanTimestamps = mutableListOf<Long>()

    /** Per-app opt-out set: package names that are excluded from scanning. */
    private val optOutPackages = mutableSetOf<String>()

    /** Whether the service has been initialised. */
    private var isInitialised = false

    override fun onCreate() {
        super.onCreate()
        warningNotificationManager = WarningNotificationManager(this)
        Log.i(TAG, "Notification listener service created")
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        Log.i(TAG, "Notification listener service starting (flags=$flags, startId=$startId)")

        // Initialise the service
        if (!isInitialised) {
            initialiseService()
        }

        // Return START_STICKY to restart after process kill
        return START_STICKY
    }

    override fun onBind(intent: Intent?): IBinder? {
        // Return the super implementation for NotificationListenerService binding
        return super.onBind(intent)
    }

    override fun onListenerConnected() {
        Log.i(TAG, "Notification listener connected")
        isInitialised = true

        // Load per-app opt-out list
        loadOptOutPackages()
    }

    override fun onListenerDisconnected() {
        Log.w(TAG, "Notification listener disconnected")
        isInitialised = false

        // Clear caches
        urlExtractor.clearDedupCache()
        conversationDeduplicator.clear()
        scanTimestamps.clear()
    }

    override fun onDestroy() {
        Log.i(TAG, "Notification listener service destroyed")
        isInitialised = false
        super.onDestroy()
    }

    override fun onNotificationPosted(sbn: StatusBarNotification) {
        // Skip if service is not initialised
        if (!isInitialised) return

        // Skip if notification is from our own app (infinite loop prevention)
        if (sbn.packageName == packageName) return

        // Check if notification scanner is enabled in settings
        val app = PhishGuardApp.instance
        scope.launch {
            try {
                val settingsDao = app.database.settingsDao()
                val enabled = settingsDao.getBoolean(
                    SettingsEntity.KEY_NOTIFICATION_SCANNER_ENABLED,
                    false
                )
                if (!enabled) return@launch

                // Check per-app opt-out
                val pkgName = sbn.packageName
                if (pkgName in optOutPackages) {
                    Log.d(TAG, "Skipping notification from opted-out app: $pkgName")
                    return@launch
                }

                // Extract URLs using app-specific extractor for encrypted chat apps,
                // falling back to generic extractor for other apps
                val urls = if (EncryptedChatUrlExtractor.isEncryptedChatApp(pkgName)) {
                    encryptedChatExtractor.extractUrls(sbn)
                } else {
                    urlExtractor.extractUrls(sbn)
                }

                if (urls.isEmpty()) return@launch

                // Apply rate limiting
                if (!checkRateLimit()) {
                    Log.d(TAG, "Rate limit reached, skipping notification scan")
                    return@launch
                }

                // Extract conversation ID for conversation-aware deduplication
                val conversationId = extractConversationId(sbn, pkgName)

                // Scan each unique URL
                for (url in urls) {
                    // Conversation-aware deduplication check
                    if (conversationDeduplicator.isDuplicate(pkgName, conversationId, url)) {
                        Log.d(TAG, "Skipping duplicate URL in conversation: $url")
                        continue
                    }

                    // Also check global deduplication for non-encrypted chat apps
                    if (!EncryptedChatUrlExtractor.isEncryptedChatApp(pkgName)) {
                        if (urlExtractor.isDuplicate(url)) {
                            Log.d(TAG, "Skipping duplicate URL: $url")
                            continue
                        }
                        urlExtractor.recordScan(url)
                    }

                    // Record scan for conversation-aware deduplication
                    conversationDeduplicator.recordScan(pkgName, conversationId, url)

                    // Perform scan
                    val scannerService = app.scannerService
                    val result = scannerService.scanUrl(
                        url,
                        ScanContext.NOTIFICATION
                    )

                    // Post warning notification for medium/high/critical results
                    if (result != null && result.riskLevel in listOf("Medium", "High", "Critical")) {
                        warningNotificationManager.postWarningNotification(
                            result = result,
                            sourcePackage = pkgName
                        )
                    }
                }
            } catch (e: Exception) {
                Log.e(TAG, "Error processing notification: ${e.message}", e)
            }
        }
    }

    override fun onNotificationRemoved(sbn: StatusBarNotification) {
        // No action needed on removal
    }

    /**
     * Extract a conversation identifier from a notification.
     *
     * For encrypted chat apps, the conversation ID is typically:
     * - WhatsApp: sender phone number or group ID (from title or override group key)
     * - Signal: sender identifier (from title or override group key)
     * - Telegram: chat ID (from title or override group key)
     * - Messenger: sender ID (from title or override group key)
     * - SMS: sender phone number (from title)
     *
     * For other apps, uses the override group key or package name as fallback.
     *
     * @param sbn The StatusBarNotification to extract conversation ID from.
     * @param packageName The package name of the source app.
     * @return A unique conversation identifier string.
     */
    private fun extractConversationId(
        sbn: StatusBarNotification,
        packageName: String
    ): String {
        // Try override group key first (Android's grouping mechanism)
        val overrideGroupKey = sbn.overrideGroupKey
        if (!overrideGroupKey.isNullOrBlank()) {
            return overrideGroupKey
        }

        // Try notification tag (often contains conversation ID)
        val tag = sbn.tag
        if (!tag.isNullOrBlank()) {
            return tag
        }

        // Try notification group key
        val groupKey = sbn.notification.group
        if (!groupKey.isNullOrBlank()) {
            return groupKey
        }

        // Try conversation title from MessagingStyle
        try {
            val conversationTitle = sbn.notification.extras.getCharSequence(
                android.app.Notification.EXTRA_CONVERSATION_TITLE
            )?.toString()
            if (!conversationTitle.isNullOrBlank()) {
                return conversationTitle
            }
        } catch (e: Exception) {
            // Best-effort
        }

        // Try notification title (often sender name for chat apps)
        try {
            val title = sbn.notification.extras.getCharSequence(
                android.app.Notification.EXTRA_TITLE
            )?.toString()
            if (!title.isNullOrBlank()) {
                return title
            }
        } catch (e: Exception) {
            // Best-effort
        }

        // Fallback: use package name + notification ID
        return "$packageName:${sbn.id}"
    }

    /**
     * Initialise the service: load settings and opt-out list.
     */
    private fun initialiseService() {
        scope.launch {
            try {
                val app = PhishGuardApp.instance
                val settingsDao = app.database.settingsDao()

                // Load per-app opt-out list
                loadOptOutPackages()

                isInitialised = true
                Log.i(TAG, "Notification listener service initialised")
            } catch (e: Exception) {
                Log.e(TAG, "Failed to initialise service: ${e.message}", e)
                // Retry after a delay
                delay(5000)
                initialiseService()
            }
        }
    }

    /**
     * Load the per-app opt-out list from settings.
     *
     * The opt-out list is stored as a comma-separated string of package names
     * in the settings database. Users can add/remove apps from the opt-out
     * list in the Settings screen.
     */
    private fun loadOptOutPackages() {
        scope.launch {
            try {
                val app = PhishGuardApp.instance
                val settingsDao = app.database.settingsDao()
                val optOutString = settingsDao.getString(
                    SettingsEntity.KEY_NOTIFICATION_OPT_OUT_PACKAGES,
                    ""
                )

                optOutPackages.clear()
                if (optOutString.isNotBlank()) {
                    optOutPackages.addAll(
                        optOutString.split(",")
                            .map { it.trim() }
                            .filter { it.isNotBlank() }
                    )
                }

                Log.d(TAG, "Loaded ${optOutPackages.size} opted-out package(s)")
            } catch (e: Exception) {
                Log.e(TAG, "Failed to load opt-out packages: ${e.message}", e)
            }
        }
    }

    /**
     * Add a package to the per-app opt-out list.
     *
     * @param packageName The package name to opt out.
     */
    fun addOptOutPackage(packageName: String) {
        optOutPackages.add(packageName)
        persistOptOutPackages()
    }

    /**
     * Remove a package from the per-app opt-out list.
     *
     * @param packageName The package name to remove from opt-out.
     */
    fun removeOptOutPackage(packageName: String) {
        optOutPackages.remove(packageName)
        persistOptOutPackages()
    }

    /**
     * Check if a package is in the opt-out list.
     *
     * @param packageName The package name to check.
     * @return true if the package is opted out.
     */
    fun isOptedOut(packageName: String): Boolean {
        return packageName in optOutPackages
    }

    /**
     * Get the current list of opted-out package names.
     */
    fun getOptOutPackages(): Set<String> = optOutPackages.toSet()

    /**
     * Persist the opt-out list to settings.
     */
    private fun persistOptOutPackages() {
        scope.launch {
            try {
                val app = PhishGuardApp.instance
                val settingsDao = app.database.settingsDao()
                val optOutString = optOutPackages.joinToString(",")
                settingsDao.putString(
                    SettingsEntity.KEY_NOTIFICATION_OPT_OUT_PACKAGES,
                    optOutString
                )
                Log.d(TAG, "Persisted ${optOutPackages.size} opted-out package(s)")
            } catch (e: Exception) {
                Log.e(TAG, "Failed to persist opt-out packages: ${e.message}", e)
            }
        }
    }

    /**
     * Check rate limit: max N scans per minute.
     *
     * @return true if the scan is allowed, false if rate limited.
     */
    private fun checkRateLimit(): Boolean {
        val now = System.currentTimeMillis()
        val windowStart = now - RATE_LIMIT_WINDOW_MS

        // Remove old timestamps
        scanTimestamps.removeAll { it < windowStart }

        // Check limit
        if (scanTimestamps.size >= MAX_SCANS_PER_MINUTE) return false

        scanTimestamps.add(now)
        return true
    }

    companion object {
        /** Deduplication window: don't scan the same URL within 5 minutes. */
        private const val DEDUP_WINDOW_MS = 5 * 60 * 1000L

        /** Rate limit: max 10 scans per minute from notifications. */
        private const val MAX_SCANS_PER_MINUTE = 10
        private const val RATE_LIMIT_WINDOW_MS = 60 * 1000L
    }
}
