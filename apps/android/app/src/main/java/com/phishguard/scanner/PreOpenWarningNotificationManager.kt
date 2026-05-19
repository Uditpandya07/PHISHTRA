/**
 * Pre-open warning notification manager for encrypted chat app URLs.
 *
 * AGENT_ANDROID — Sprint 16: Pre-open URL warning notification (S16-T2)
 *
 * When a URL is detected in a notification from an encrypted chat app
 * (WhatsApp, Signal, Telegram, Messenger), this manager immediately posts
 * a warning notification BEFORE the user opens the chat or taps the URL.
 *
 * This gives the user a chance to see the warning before interacting with
 * the URL, matching the Chrome extension's proactive protection behavior.
 *
 * # Features
 * - Warning notification with risk level, source app, and sender name
 * - Notification actions: View Details, Block This Sender, Mark as Safe, Dismiss
 * - Notification grouping by source app (WhatsApp warnings, Signal warnings, etc.)
 * - Notification summary: "3 suspicious URLs detected in WhatsApp"
 * - Conversation-specific warning tracking
 * - Rate limiting: max 1 notification per URL per 5 minutes
 * - Warning notifications posted even when app is in background
 *
 * # Privacy
 * - Warning notifications only contain domain, risk level, and sender name
 * - No full URL or notification content is included in notifications
 * - No notification content is stored or logged
 */
package com.phishguard.scanner

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.phishguard.MainActivity
import com.phishguard.PhishGuardApp
import java.util.concurrent.ConcurrentHashMap

/**
 * Manages posting pre-open warning notifications for URLs detected in
 * encrypted chat app notifications.
 *
 * These warnings appear BEFORE the user opens the chat or taps the URL,
 * giving them a chance to see the risk before interacting with the URL.
 *
 * @param context The application context.
 */
class PreOpenWarningNotificationManager(private val context: Context) {

    private val TAG = "PreOpenWarningManager"

    /** Rate limiter: URL -> timestamp of last notification. */
    private val notificationRateLimiter = ConcurrentHashMap<String, Long>()

    /** Conversation warning tracker: conversationKey -> list of warning entries. */
    private val conversationWarnings = ConcurrentHashMap<String, MutableList<WarningEntry>>()

    /**
     * A single warning entry for a detected URL.
     */
    data class WarningEntry(
        val url: String,
        val domain: String,
        val riskLevel: String,
        val explanationSummary: String,
        val senderName: String,
        val sourceApp: String,
        val sourcePackage: String,
        val timestampMs: Long,
        val scanResultJson: String
    )

    /**
     * Post a pre-open warning notification for a URL detected in a chat notification.
     *
     * Posts an Android system notification with:
     * - Title: "⚠️ Phishing URL in [App Name]"
     * - Body: "A message from [Sender Name] contains a suspicious URL: [domain]"
     * - Explanation: "This URL appears to be a phishing attempt. Do not tap it."
     * - Priority: HIGH for critical, DEFAULT for medium
     * - Notification channel: "URL Warnings" (separate from general warnings)
     * - Actions: View Details, Block This Sender, Mark as Safe, Dismiss
     *
     * @param url The detected URL.
     * @param domain The extracted domain.
     * @param riskLevel The risk level (Medium, High, Critical).
     * @param explanationSummary Summary of why the URL is risky.
     * @param senderName The name of the message sender.
     * @param sourceApp The display name of the source app (e.g., "WhatsApp").
     * @param sourcePackage The package name of the source app.
     * @param scanResultJson The raw scan result JSON for detail navigation.
     */
    fun postWarningNotification(
        url: String,
        domain: String,
        riskLevel: String,
        explanationSummary: String,
        senderName: String,
        sourceApp: String,
        sourcePackage: String,
        scanResultJson: String
    ) {
        // Rate limiting: max 1 notification per URL per 5 minutes
        if (isRateLimited(domain)) {
            Log.d(TAG, "Rate limited: skipping notification for $domain")
            return
        }

        // Only post for medium, high, and critical risk levels
        if (riskLevel !in listOf("Medium", "High", "Critical")) {
            Log.d(TAG, "Skipping notification for safe risk level: $riskLevel")
            return
        }

        val channelId = when (riskLevel) {
            "Critical" -> PhishGuardApp.CHANNEL_DANGEROUS
            else -> PhishGuardApp.CHANNEL_WARNING
        }

        val priority = when (riskLevel) {
            "Critical" -> NotificationCompat.PRIORITY_HIGH
            "High" -> NotificationCompat.PRIORITY_HIGH
            "Medium" -> NotificationCompat.PRIORITY_DEFAULT
            else -> NotificationCompat.PRIORITY_DEFAULT
        }

        // Create notification group for grouping by source app
        val groupKey = "preopen_${sourcePackage}"
        val groupSummaryKey = "${groupKey}_summary"

        // Build the notification title and body
        val title = "\u26A0\uFE0F Phishing URL in $sourceApp"
        val body = "A message from $senderName contains a suspicious URL: $domain"
        val bigText = "$body\n\n$explanationSummary\n\nRisk Level: $riskLevel"

        // Build the notification
        val notification = NotificationCompat.Builder(context, channelId)
            .setSmallIcon(android.R.drawable.ic_dialog_alert)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(
                NotificationCompat.BigTextStyle()
                    .bigText(bigText)
                    .setBigContentTitle(title)
                    .setSummaryText("Risk Level: $riskLevel")
            )
            .setPriority(priority)
            .setAutoCancel(true)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setGroup(groupKey)
            .setGroupAlertBehavior(NotificationCompat.GROUP_ALERT_CHILDREN)
            .addAction(
                NotificationCompat.Action.Builder(
                    android.R.drawable.ic_menu_info_details,
                    "View Details",
                    createViewDetailsPendingIntent(scanResultJson, domain, riskLevel)
                ).build()
            )
            .addAction(
                NotificationCompat.Action.Builder(
                    android.R.drawable.ic_menu_delete,
                    "Block This Sender",
                    createBlockSenderPendingIntent(senderName, sourcePackage)
                ).build()
            )
            .addAction(
                NotificationCompat.Action.Builder(
                    android.R.drawable.ic_menu_add,
                    "Mark as Safe",
                    createMarkAsSafePendingIntent(domain)
                ).build()
            )
            .setDeleteIntent(createDismissPendingIntent(domain))
            .build()

        // Post the notification
        try {
            val notificationId = "preopen_${domain}_${sourcePackage}".hashCode()
            NotificationManagerCompat.from(context).notify(notificationId, notification)

            // Record for rate limiting
            recordNotification(domain)

            // Track conversation warning
            trackConversationWarning(
                url = url,
                domain = domain,
                riskLevel = riskLevel,
                explanationSummary = explanationSummary,
                senderName = senderName,
                sourceApp = sourceApp,
                sourcePackage = sourcePackage,
                scanResultJson = scanResultJson
            )

            // Post group summary notification
            postGroupSummary(groupKey, groupSummaryKey, sourceApp)

            Log.i(TAG, "Posted pre-open $riskLevel warning for $domain from $sourceApp ($senderName)")
        } catch (e: SecurityException) {
            Log.w(TAG, "Failed to post pre-open notification: ${e.message}")
        }
    }

    /**
     * Post a group summary notification for grouped pre-open warnings.
     *
     * This ensures that multiple warnings from the same app are
     * grouped together in the notification shade with a summary count.
     */
    private fun postGroupSummary(groupKey: String, summaryKey: String, sourceApp: String) {
        // Count warnings for this app
        val warningCount = conversationWarnings.values.flatten()
            .count { it.sourceApp == sourceApp }

        val summaryTitle = if (warningCount > 1) {
            "$warningCount suspicious URLs detected in $sourceApp"
        } else {
            "1 suspicious URL detected in $sourceApp"
        }

        val summaryNotification = NotificationCompat.Builder(context, PhishGuardApp.CHANNEL_WARNING)
            .setSmallIcon(android.R.drawable.ic_dialog_alert)
            .setContentTitle(summaryTitle)
            .setContentText("Tap to view all warnings from $sourceApp")
            .setGroup(groupKey)
            .setGroupSummary(true)
            .setAutoCancel(true)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setContentIntent(createConversationWarningListIntent(sourceApp))
            .build()

        try {
            NotificationManagerCompat.from(context).notify(
                summaryKey.hashCode(),
                summaryNotification
            )
        } catch (e: SecurityException) {
            Log.w(TAG, "Failed to post group summary: ${e.message}")
        }
    }

    /**
     * Create a PendingIntent that opens the warning detail screen.
     */
    private fun createViewDetailsPendingIntent(
        scanResultJson: String,
        domain: String,
        riskLevel: String
    ): PendingIntent {
        val intent = Intent(context, MainActivity::class.java).apply {
            putExtra("navigate_to_result", true)
            putExtra("scan_result_json", scanResultJson)
            putExtra("domain", domain)
            putExtra("risk_level", riskLevel)
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }

        return PendingIntent.getActivity(
            context,
            "preopen_view_${domain}".hashCode(),
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    /**
     * Create a PendingIntent that blocks the sender.
     *
     * Adds the sender name to a blocklist so future messages from
     * this sender are flagged.
     */
    private fun createBlockSenderPendingIntent(senderName: String, sourcePackage: String): PendingIntent {
        val intent = Intent(context, BlockThisSenderReceiver::class.java).apply {
            putExtra("sender_name", senderName)
            putExtra("source_package", sourcePackage)
        }

        return PendingIntent.getBroadcast(
            context,
            "preopen_block_${senderName}_${sourcePackage}".hashCode(),
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    /**
     * Create a PendingIntent that marks a domain as safe.
     *
     * Adds the domain to the allowlist so future scans of this
     * domain will not trigger warnings.
     */
    private fun createMarkAsSafePendingIntent(domain: String): PendingIntent {
        val intent = Intent(context, MarkAsSafeReceiver::class.java).apply {
            putExtra("domain", domain)
        }

        return PendingIntent.getBroadcast(
            context,
            "preopen_safe_${domain}".hashCode(),
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    /**
     * Create a PendingIntent that logs notification dismissal.
     */
    private fun createDismissPendingIntent(domain: String): PendingIntent {
        val intent = Intent(context, NotificationDismissReceiver::class.java).apply {
            putExtra("domain", domain)
        }

        return PendingIntent.getBroadcast(
            context,
            "preopen_dismiss_${domain}".hashCode(),
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    /**
     * Create a PendingIntent that opens the conversation warning list screen.
     */
    private fun createConversationWarningListIntent(sourceApp: String): PendingIntent {
        val intent = Intent(context, MainActivity::class.java).apply {
            putExtra("navigate_to_conversation_warnings", true)
            putExtra("source_app", sourceApp)
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }

        return PendingIntent.getActivity(
            context,
            "preopen_conversation_${sourceApp}".hashCode(),
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    /**
     * Track a conversation warning for later retrieval.
     */
    private fun trackConversationWarning(
        url: String,
        domain: String,
        riskLevel: String,
        explanationSummary: String,
        senderName: String,
        sourceApp: String,
        sourcePackage: String,
        scanResultJson: String
    ) {
        val conversationKey = "${sourcePackage}:${senderName}"
        val entry = WarningEntry(
            url = url,
            domain = domain,
            riskLevel = riskLevel,
            explanationSummary = explanationSummary,
            senderName = senderName,
            sourceApp = sourceApp,
            sourcePackage = sourcePackage,
            timestampMs = System.currentTimeMillis(),
            scanResultJson = scanResultJson
        )

        conversationWarnings.getOrPut(conversationKey) { mutableListOf() }
            .add(entry)

        // Limit warnings per conversation to prevent memory issues
        val warnings = conversationWarnings[conversationKey] ?: return
        if (warnings.size > MAX_WARNINGS_PER_CONVERSATION) {
            warnings.removeAt(0)
        }

        Log.d(TAG, "Tracked warning for conversation $conversationKey (${warnings.size} total)")
    }

    /**
     * Get warnings for a specific conversation.
     *
     * @param sourcePackage The package name of the source app.
     * @param senderName The name of the sender.
     * @return List of warning entries for the conversation.
     */
    fun getWarningsForConversation(sourcePackage: String, senderName: String): List<WarningEntry> {
        val conversationKey = "${sourcePackage}:${senderName}"
        return conversationWarnings[conversationKey]?.toList() ?: emptyList()
    }

    /**
     * Get warnings for a specific source app.
     *
     * @param sourceApp The display name of the source app.
     * @return List of warning entries for the app.
     */
    fun getWarningsForApp(sourceApp: String): List<WarningEntry> {
        return conversationWarnings.values.flatten()
            .filter { it.sourceApp == sourceApp }
            .sortedByDescending { it.timestampMs }
    }

    /**
     * Get all tracked warnings.
     *
     * @return List of all warning entries across all conversations.
     */
    fun getAllWarnings(): List<WarningEntry> {
        return conversationWarnings.values.flatten()
            .sortedByDescending { it.timestampMs }
    }

    /**
     * Get the count of warnings for a specific source app.
     *
     * @param sourceApp The display name of the source app.
     * @return The number of warnings for the app.
     */
    fun getWarningCountForApp(sourceApp: String): Int {
        return conversationWarnings.values.flatten()
            .count { it.sourceApp == sourceApp }
    }

    /**
     * Clear warnings older than the specified duration.
     *
     * @param maxAgeMs Maximum age of warnings to keep in milliseconds.
     */
    fun clearOldWarnings(maxAgeMs: Long = DEFAULT_WARNING_RETENTION_MS) {
        val cutoffTime = System.currentTimeMillis() - maxAgeMs
        val iterator = conversationWarnings.entries.iterator()

        while (iterator.hasNext()) {
            val (key, warnings) = iterator.next()
            warnings.removeAll { it.timestampMs < cutoffTime }
            if (warnings.isEmpty()) {
                iterator.remove()
            }
        }

        Log.d(TAG, "Cleared warnings older than ${maxAgeMs / 1000 / 60} minutes")
    }

    /**
     * Clear all tracked warnings.
     */
    fun clearAllWarnings() {
        conversationWarnings.clear()
        Log.d(TAG, "Cleared all conversation warnings")
    }

    /**
     * Check if a notification for this domain is rate limited.
     *
     * @param domain The domain to check.
     * @return true if a notification was posted within the rate limit window.
     */
    private fun isRateLimited(domain: String): Boolean {
        val now = System.currentTimeMillis()
        val lastNotification = notificationRateLimiter.getOrDefault(domain, 0L)
        return (now - lastNotification) < RATE_LIMIT_WINDOW_MS
    }

    /**
     * Record that a notification was posted for rate limiting.
     */
    private fun recordNotification(domain: String) {
        notificationRateLimiter[domain] = System.currentTimeMillis()
    }

    /**
     * Clear the rate limiter cache.
     */
    fun clearRateLimiter() {
        notificationRateLimiter.clear()
    }

    companion object {
        /** Rate limit window: max 1 notification per URL per 5 minutes. */
        private const val RATE_LIMIT_WINDOW_MS = 5 * 60 * 1000L

        /** Maximum warnings to track per conversation. */
        private const val MAX_WARNINGS_PER_CONVERSATION = 50

        /** Default warning retention: 24 hours. */
        private const val DEFAULT_WARNING_RETENTION_MS = 24 * 60 * 60 * 1000L
    }
}
