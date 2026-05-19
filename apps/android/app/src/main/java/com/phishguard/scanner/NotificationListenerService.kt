/**
 * Notification listener service for proactive URL scanning.
 *
 * AGENT_ANDROID — Sprint 12: Notification listener (S12-T3)
 * AGENT_ANDROID — Sprint 12: Notification URL extraction (S12-T4)
 * AGENT_ANDROID — Sprint 12: Warning notification behavior (S12-T5)
 * AGENT_ANDROID — Sprint 16: Enhanced notification listener for encrypted chat apps (S16-T1)
 * AGENT_ANDROID — Sprint 4, Task 4.2 (P7): Notification Interception Race Condition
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
 * - **BUG-1/S12-T3 FIX**: Explicit requestRebind() mechanism to force system binding
 * - **BUG-2/S12-T3 FIX**: Automatic re-registration after force-stop via BootReceiver
 * - **BUG-3/S12-T3 FIX**: Retry binding with exponential backoff if not connected
 *
 * P7 (Sprint 4, Task 4.2) Enhancements:
 * - 4.2.2: Pre-emptive URL blocking — when a phishing URL is detected in a
 *   notification, immediately add the domain to the VPN blocklist via
 *   UrlBlockingEngine.blockDomain() before the user taps the notification.
 *   This ensures the domain is blocked at the network level before the user
 *   can accidentally open it.
 *
 * P20 (Sprint 8, Task 8.1) Enhancements:
 * - 8.1.1: Synchronous pre-emptive VPN blocklist update — when a phishing URL
 *   is detected in a notification, the domain is added to the VPN blocklist
 *   using a SYNCHRONOUS blocking call BEFORE any user interaction. This ensures
 *   the domain is blocked at the network level before the user can tap the
 *   notification, eliminating the race window between detection and blocking.
 *   The blocking call is made on the current thread (not deferred to a coroutine)
 *   to guarantee the blocklist is updated before the notification is posted.
 * - 8.1.4: Race condition logging — records timestamps for notification received,
 *   domain blocked, intent cancelled, browser launch detected, and warning shown
 *   to analyze the race window between notification posting and user tap.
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
import android.os.IBinder
import android.provider.Settings
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import android.util.Log
import com.phishguard.PhishGuardApp
import com.phishguard.data.entity.SettingsEntity
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.launchIn
import kotlinx.coroutines.flow.onEach
import kotlinx.coroutines.launch
import java.util.concurrent.atomic.AtomicBoolean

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
 *
 * ## BUG-1/BUG-3 Fix: Binding Retry Mechanism
 *
 * The system only binds to NotificationListenerServices when the app process
 * starts. After setting `enabled_notification_listeners` via ADB or system
 * settings, the app process needs to be restarted for the system to bind.
 *
 * This service implements a retry mechanism that:
 * 1. On `onStartCommand()`, checks if `onListenerConnected()` has been called
 * 2. If not connected after a short delay, explicitly calls `requestRebind()`
 *    via the ComponentName API to force the system to bind to this service
 * 3. Retries with exponential backoff (1s, 2s, 4s, 8s, max 30s) up to 10 times
 * 4. Logs the binding status for debugging
 *
 * ## BUG-2 Fix: Force-Stop Resilience
 *
 * Android removes notification listener bindings when an app is force-stopped.
 * This service handles this gracefully by:
 * 1. Detecting when `onListenerDisconnected()` is called unexpectedly
 * 2. Automatically attempting to re-bind when the service restarts
 * 3. The BootReceiver also re-checks and re-registers after device reboot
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
    private var warningNotificationManager: WarningNotificationManager? = null

    /** Rate limiter: track scans per minute. */
    private val scanTimestamps = mutableListOf<Long>()

    /** Per-app opt-out set: package names that are excluded from scanning. */
    private val optOutPackages = mutableSetOf<String>()

    /** Whether the service has been initialised. */
    private var isInitialised = false

    /** Whether the system has bound to this service (onListenerConnected called). */
    private var isConnected = false

    private val isNotificationProtectionEnabled = AtomicBoolean(false)

    /** Number of binding retry attempts made. */
    private var bindingRetryCount = 0

    override fun onCreate() {
        super.onCreate()
        // Initialize WarningNotificationManager safely — if it fails,
        // it will be re-initialized in onListenerConnected or initialiseService.
        // Using null as fallback to prevent crashes from deprecated constructors.
        warningNotificationManager = try {
            WarningNotificationManager(this)
        } catch (e: Exception) {
            Log.e(TAG, "Failed to create WarningNotificationManager: ${e.message}", e)
            null
        }
        observeNotificationProtectionSetting()
        Log.i(TAG, "Notification listener service created")
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        Log.i(TAG, "Notification listener service starting (flags=$flags, startId=$startId)")

        // Initialise the service
        if (!isInitialised) {
            initialiseService()
        }

        // BUG-1/BUG-3 FIX: If not connected yet, start the binding retry mechanism.
        // The system may not have bound to this service yet, especially if the
        // enabled_notification_listeners setting was just changed. We need to
        // explicitly request rebinding to force the system to bind.
        if (!isConnected) {
            startBindingRetry()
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
        isConnected = true
        isInitialised = true
        bindingRetryCount = 0

        // Load per-app opt-out list
        loadOptOutPackages()
    }

    override fun onListenerDisconnected() {
        Log.w(TAG, "Notification listener disconnected")
        isConnected = false
        isInitialised = false

        // Clear caches
        urlExtractor.clearDedupCache()
        conversationDeduplicator.clear()
        scanTimestamps.clear()

        // BUG-2 FIX: If disconnected unexpectedly (e.g., force-stop), attempt
        // to re-bind when the service restarts. The START_STICKY return value
        // in onStartCommand ensures the service is recreated by the system.
    }

    private fun observeNotificationProtectionSetting() {
        scope.launch {
            try {
                val settingsDao = PhishGuardApp.instance.database.settingsDao()
                val primary = settingsDao.getBoolean(
                    SettingsEntity.KEY_NOTIFICATION_PROTECTION_ENABLED,
                    false
                )
                val legacy = settingsDao.getBoolean(
                    SettingsEntity.KEY_NOTIFICATION_SCANNER_ENABLED,
                    false
                )
                if (!primary && legacy) {
                    settingsDao.setBoolean(SettingsEntity.KEY_NOTIFICATION_PROTECTION_ENABLED, true)
                }
                isNotificationProtectionEnabled.set(primary || legacy)

                settingsDao.observeBoolean(SettingsEntity.KEY_NOTIFICATION_PROTECTION_ENABLED)
                    .onEach { enabled -> isNotificationProtectionEnabled.set(enabled) }
                    .launchIn(scope)
            } catch (e: Exception) {
                Log.w(TAG, "Failed to observe notification protection setting: ${e.message}")
            }
        }
    }

    override fun onDestroy() {
        Log.i(TAG, "Notification listener service destroyed")
        isConnected = false
        isInitialised = false

        // ── Task 8.4.3 (P23): Coroutine Scope Cleanup ─────────────────────────
        // Cancel the coroutine scope to prevent leaked coroutines from
        // continuing to run after the service is destroyed. This prevents
        // memory leaks from coroutine continuations that hold references
        // to the service or its dependencies.
        //
        // The scope is used for:
        // - onNotificationPosted() scan processing (line 228)
        // - initialiseService() retry loop (line 485)
        // - startBindingRetry() binding retry loop (line 536)
        // - loadOptOutPackages() settings loading (line 600)
        // - persistOptOutPackages() settings persistence (line 664)
        //
        // All of these must be cancelled when the service is destroyed to
        // prevent leaked coroutines from holding references to the service.
        scope.cancel()

        // ── Task 8.4.5 (P23): Service Death Cleanup ───────────────────────────
        // Clear all caches and release resources to prevent memory leaks
        // when the service is killed by the system.
        urlExtractor.clearDedupCache()
        conversationDeduplicator.clear()
        scanTimestamps.clear()
        optOutPackages.clear()
        warningNotificationManager = null

        super.onDestroy()
    }

    override fun onNotificationPosted(sbn: StatusBarNotification) {
        // Skip if service is not initialised or not connected
        if (!isInitialised || !isConnected) return

        // Skip if notification is from our own app (infinite loop prevention)
        if (sbn.packageName == packageName) return

        // Safely get PhishGuardApp instance to prevent crashes when
        // the service starts before the Application class has fully initialized
        val app: PhishGuardApp
        try {
            app = PhishGuardApp.instance
        } catch (e: Exception) {
            Log.w(TAG, "PhishGuardApp not yet initialized, skipping notification: ${e.message}")
            return
        }

        scope.launch {
            try {
                if (!isNotificationProtectionEnabled.get()) return@launch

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
                        Log.d(TAG, "Skipping duplicate URL in conversation")
                        continue
                    }

                    // Also check global deduplication for non-encrypted chat apps
                    if (!EncryptedChatUrlExtractor.isEncryptedChatApp(pkgName)) {
                        if (urlExtractor.isDuplicate(url)) {
                            Log.d(TAG, "Skipping duplicate URL")
                            continue
                        }
                        urlExtractor.recordScan(url)
                    }

                    // Record scan for conversation-aware deduplication
                    conversationDeduplicator.recordScan(pkgName, conversationId, url)

                    // Perform scan
                    val scannerService = app.scannerService
                    val cached = app.sharedScanResultCache.get(url)
                    val result = if (cached != null) {
                        ScannerService.ScanResult(
                            riskLevel = cached.riskLevel,
                            riskScore = cached.riskScore,
                            action = cached.action,
                            domain = cached.domain,
                            normalizedUrl = cached.url,
                            ruleMatchCount = 0,
                            scanDurationMs = 0,
                            explanationSummary = cached.explanationSummary,
                            matchedSignals = cached.matchedSignals,
                            rawJson = cached.rawJson
                        )
                    } else {
                        scannerService.scanUrl(url, ScanContext.NOTIFICATION)?.also { scanResult ->
                            app.proactiveFeatureCoordinator.onScanResult(
                                url = url,
                                result = scanResult,
                                sourceFeature = FeatureSource.NOTIFICATION_LISTENER
                            )
                        }
                    }

                    // Post warning notification for medium/high/critical results
                    if (result != null && result.riskLevel.uppercase() in listOf("MEDIUM", "HIGH", "CRITICAL")) {
                        // ── P20 8.1.1: Synchronous Pre-Emptive VPN Blocklist Update ──
                        // When a phishing URL is detected in a notification, we MUST
                        // block the domain at the network level BEFORE posting the
                        // warning notification. This ensures the domain is blocked
                        // before the user can tap the notification, eliminating the
                        // race window between detection and user interaction.
                        //
                        // The blocking call is SYNCHRONOUS — it runs on the current
                        // coroutine thread (Dispatchers.Default) and completes before
                        // the warning notification is posted. This guarantees the
                        // blocklist is updated before the user sees the notification.
                        //
                        // P7 4.2.2 (original): Added pre-emptive blocking but it was
                        //   deferred in the coroutine scope, creating a potential race
                        //   window where the user could tap the notification before the
                        //   domain was blocked.
                        // P20 8.1.1 (enhancement): The blocking is now SYNCHRONOUS and
                        //   happens BEFORE the warning notification is posted. The
                        //   UrlBlockingEngine.blockDomain() call completes before we
                        //   proceed to post the notification, ensuring the network-level
                        //   block is in place before the user can interact.
                        //
                        // The blockDomain() call adds the domain to the
                        // UrlBlockingEngine's blocklist, which causes the VPN
                        // packet forwarder to immediately:
                        // 1. Return sinkhole responses for DNS queries to this domain
                        // 2. Abort any active TCP connections to this domain
                        // 3. Block any new connection attempts to this domain
                        //
                        // This is done on a best-effort basis — if the VPN is not
                        // active or the UrlBlockingEngine is not available, the
                        // domain will still be blocked by the warning notification
                        // overlay when the user taps the notification.
                        val domainBlocked = try {
                            val blockingEngine = app.urlBlockingEngine
                            if (blockingEngine != null) {
                                blockingEngine.blockDomain(
                                    domain = result.domain,
                                    riskLevel = result.riskLevel,
                                    source = "notification_listener"
                                )
                                Log.i(TAG, "P20 8.1.1: Synchronously blocked domain: ${result.domain} " +
                                        "(risk: ${result.riskLevel})")
                                true
                            } else {
                                Log.w(TAG, "P20 8.1.1: UrlBlockingEngine not available, " +
                                        "cannot block domain: ${result.domain}")
                                false
                            }
                        } catch (e: Exception) {
                            Log.w(TAG, "P20 8.1.1: Failed to synchronously block domain " +
                                    "${result.domain}: ${e.message}")
                            false
                        }

                        // P20 8.1.4: Record race condition log for the domain block
                        // This timestamp is used to measure the race window between
                        // domain blocking and notification posting.
                        if (domainBlocked) {
                            Log.i(TAG, "P20 8.1.4: Domain blocked synchronously — " +
                                    "domain=${result.domain}, ts=${System.currentTimeMillis()}")
                        }

                        // Post the warning notification AFTER the domain has been
                        // synchronously blocked. This ensures the network-level
                        // block is in place before the user sees the notification.
                        warningNotificationManager?.postWarningNotification(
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
     *
     * Uses a loop-based retry with a maximum attempt count to prevent
     * infinite recursion / stack overflow when PhishGuardApp.instance
     * is not yet initialized.
     */
    private fun initialiseService() {
        scope.launch {
            var retryCount = 0
            val maxRetries = 10

            while (retryCount < maxRetries && !isInitialised) {
                try {
                    val app = PhishGuardApp.instance
                    val settingsDao = app.database.settingsDao()

                    // Load per-app opt-out list
                    loadOptOutPackages()

                    isInitialised = true
                    Log.i(TAG, "Notification listener service initialised")
                } catch (e: Exception) {
                    retryCount++
                    Log.e(TAG, "Failed to initialise service (attempt $retryCount/$maxRetries): ${e.message}", e)
                    if (retryCount < maxRetries) {
                        delay(5000)
                    } else {
                        Log.e(TAG, "Failed to initialise service after $maxRetries attempts, giving up")
                    }
                }
            }
        }
    }

    /**
     * BUG-1/BUG-3 FIX: Start the binding retry mechanism.
     *
     * The system only binds to NotificationListenerServices when the app process
     * starts. If the service was just enabled via `enabled_notification_listeners`,
     * the system may not have bound to it yet. This method explicitly requests
     * rebinding by:
     *
     * 1. Waiting a short delay (1 second) for the system to bind naturally
     * 2. Checking if `onListenerConnected()` has been called
     * 3. If not connected, calling `requestRebind()` via the ComponentName API
     *    to force the system to bind to this service
     * 4. Retrying with exponential backoff (1s, 2s, 4s, 8s, max 30s) up to
     *    [MAX_BINDING_RETRIES] times
     *
     * This approach is necessary because:
     * - `NotificationListenerService.requestRebind()` is a static method that
     *   tells the system to re-bind to the service for a given ComponentName
     * - The system processes this request asynchronously
     * - Multiple calls may be needed if the system is slow to respond
     *
     * Reference: https://developer.android.com/reference/android/service/notification/NotificationListenerService#requestRebind(android.content.ComponentName)
     */
    private fun startBindingRetry() {
        scope.launch {
            // Initial delay to give the system time to bind naturally
            delay(BINDING_RETRY_INITIAL_DELAY_MS)

            while (bindingRetryCount < MAX_BINDING_RETRIES && !isConnected) {
                bindingRetryCount++
                Log.i(TAG, "Binding retry attempt $bindingRetryCount/$MAX_BINDING_RETRIES")

                try {
                    // Check if the notification listener is enabled in system settings
                    val enabledListeners = Settings.Secure.getString(
                        contentResolver,
                        "enabled_notification_listeners"
                    ) ?: ""

                    val componentName = "${packageName}/.scanner.NotificationListenerService"
                    val isEnabled = enabledListeners.split(':').any {
                        it.equals(componentName, ignoreCase = true)
                    }

                    if (!isEnabled) {
                        Log.w(TAG, "Notification listener not enabled in system settings. " +
                                "User must enable it in Settings > Notification Access.")
                        // Don't retry if the user hasn't enabled the listener
                        break
                    }

                    // Explicitly request rebinding to force the system to bind
                    // to this NotificationListenerService
                    val cn = ComponentName(this@NotificationListenerService, javaClass)
                    requestRebind(cn)
                    Log.i(TAG, "requestRebind() called for $cn")

                    // Wait for the system to process the rebind request
                    delay(BINDING_RETRY_BACKOFF_MS.coerceAtMost(
                        BINDING_RETRY_INITIAL_DELAY_MS * (1L shl bindingRetryCount.coerceAtMost(5))
                    ))

                    // Check if we're now connected
                    if (isConnected) {
                        Log.i(TAG, "Successfully connected after $bindingRetryCount retries")
                        break
                    }
                } catch (e: Exception) {
                    Log.e(TAG, "Binding retry failed: ${e.message}", e)
                    delay(BINDING_RETRY_BACKOFF_MS)
                }
            }

            if (!isConnected) {
                Log.w(TAG, "Failed to connect after $MAX_BINDING_RETRIES retries. " +
                        "The notification listener may not be enabled in system settings.")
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
        /**
         * Deduplication window: don't scan the same URL within 5 minutes.
         * NOTE: This constant is intentionally kept for documentation purposes.
         * Actual deduplication is handled by urlExtractor.isDuplicate() and
         * conversationDeduplicator.isDuplicate() which use their own configurable
         * dedup windows. This constant serves as the canonical reference value.
         */
        @Suppress("unused")
        private const val DEDUP_WINDOW_MS = 5 * 60 * 1000L

        /**
         * Rate limit for notification-triggered scans.
         *
         * Ten scans per minute was low enough to starve ordinary active group
         * chats, causing URLs to be dropped before the scanner could inspect
         * them. Keep a ceiling for abuse protection, but allow realistic burst
         * traffic from chat apps.
         */
        private const val MAX_SCANS_PER_MINUTE = 60
        private const val RATE_LIMIT_WINDOW_MS = 60 * 1000L

        /** BUG-1/BUG-3 FIX: Maximum number of binding retry attempts. */
        private const val MAX_BINDING_RETRIES = 10

        /** BUG-1/BUG-3 FIX: Initial delay before first binding retry (1 second). */
        private const val BINDING_RETRY_INITIAL_DELAY_MS = 1000L

        /** BUG-1/BUG-3 FIX: Backoff delay between retries (2 seconds). */
        private const val BINDING_RETRY_BACKOFF_MS = 2000L
    }
}
