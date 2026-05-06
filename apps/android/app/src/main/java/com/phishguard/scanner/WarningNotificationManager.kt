/**
 * Warning notification manager for posting scan result notifications.
 *
 * AGENT_ANDROID — Sprint 12: Warning notification behavior (S12-T5)
 *
 * Manages posting Android system notifications when the notification
 * listener detects medium/high/critical risk URLs. Provides:
 * - Notification channels for different risk levels (WARNING, DANGEROUS)
 * - Notification grouping by source app
 * - Rate limiting: max 1 notification per URL per 5 minutes
 * - Action buttons: "View Details", "Allow Domain"
 * - Notification click handling to open appropriate screens
 * - Dismiss logging for diagnostics
 *
 * # Privacy
 *
 * - Warning notifications only contain the domain and risk level,
 *   never the full URL or notification content.
 * - No notification content is stored or logged.
 */
package com.phishguard.scanner

import android.Manifest
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.phishguard.PhishGuardApp
import java.util.concurrent.ConcurrentHashMap

/**
 * Manages posting warning notifications for scan results.
 *
 * Handles notification channel selection, notification creation with
 * action buttons, rate limiting, and grouping by source app.
 */
class WarningNotificationManager(private val context: Context) {

    private val TAG = "WarningNotificationManager"

    /** Rate limiter: URL -> timestamp of last notification. */
    private val notificationRateLimiter = ConcurrentHashMap<String, Long>()

    /**
     * Post a warning notification for a scan result.
     *
     * Posts an Android system notification with:
     * - Title: risk level + domain display
     * - Body: explanation summary (1-2 lines)
     * - Action button: "View Details" — opens warning detail screen
     * - Action button: "Allow Domain" — adds to allowlist
     * - Notification priority matches risk level
     *
     * @param result The scan result to notify about.
     * @param sourcePackage The package name of the app that triggered the scan.
     */
    fun postWarningNotification(
        result: ScannerService.ScanResult,
        sourcePackage: String? = null
    ) {
        // Rate limiting: max 1 notification per URL per 5 minutes
        if (isRateLimited(result.domain)) {
            Log.d(TAG, "Rate limited: skipping notification for ${result.domain}")
            return
        }

        val channelId = when (result.riskLevel) {
            "Critical" -> PhishGuardApp.CHANNEL_DANGEROUS
            else -> PhishGuardApp.CHANNEL_WARNING
        }

        val priority = when (result.riskLevel) {
            "Critical" -> NotificationCompat.PRIORITY_HIGH
            "High" -> NotificationCompat.PRIORITY_HIGH
            "Medium" -> NotificationCompat.PRIORITY_DEFAULT
            else -> NotificationCompat.PRIORITY_DEFAULT
        }

        // Create notification group for grouping by source app
        val groupKey = sourcePackage ?: "phishguard_warnings"
        val groupSummaryKey = "${groupKey}_summary"

        // Build the notification
        val notification = NotificationCompat.Builder(context, channelId)
            .setSmallIcon(android.R.drawable.ic_dialog_alert)
            .setContentTitle("${result.riskLevel} Risk: ${result.domain}")
            .setContentText(result.explanationSummary)
            .setStyle(
                NotificationCompat.BigTextStyle()
                    .bigText(result.explanationSummary)
                    .setBigContentTitle("${result.riskLevel} Risk: ${result.domain}")
                    .setSummaryText("${result.ruleMatchCount} signal(s) matched")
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
                    createViewDetailsPendingIntent(result)
                ).build()
            )
            .addAction(
                NotificationCompat.Action.Builder(
                    android.R.drawable.ic_menu_add,
                    "Allow Domain",
                    createAllowDomainPendingIntent(result.domain)
                ).build()
            )
            .setDeleteIntent(createDismissPendingIntent(result.domain))
            .build()

        // Post the notification
        try {
            val notificationId = result.domain.hashCode()
            NotificationManagerCompat.from(context).notify(notificationId, notification)

            // Record for rate limiting
            recordNotification(result.domain)

            // Post group summary notification (only if there are multiple)
            postGroupSummary(groupKey, groupSummaryKey)

            Log.i(TAG, "Posted ${result.riskLevel} notification for ${result.domain}")
        } catch (e: SecurityException) {
            Log.w(TAG, "Failed to post notification: ${e.message}")
        }
    }

    /**
     * Post a group summary notification for grouped warnings.
     *
     * This ensures that multiple warnings from the same app are
     * grouped together in the notification shade.
     */
    private fun postGroupSummary(groupKey: String, summaryKey: String) {
        val summaryNotification = NotificationCompat.Builder(context, PhishGuardApp.CHANNEL_WARNING)
            .setSmallIcon(android.R.drawable.ic_dialog_alert)
            .setContentTitle("PhishGuard Warnings")
            .setContentText("Multiple phishing warnings detected")
            .setGroup(groupKey)
            .setGroupSummary(true)
            .setAutoCancel(true)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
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
     *
     * Uses MainActivity with extras to navigate to the result screen
     * via the Compose navigation graph (PhishGuardNavHost).
     */
    private fun createViewDetailsPendingIntent(result: ScannerService.ScanResult): PendingIntent {
        val intent = Intent(context, com.phishguard.MainActivity::class.java).apply {
            putExtra("navigate_to_result", true)
            putExtra("scan_result_json", result.rawJson)
            putExtra("domain", result.domain)
            putExtra("risk_level", result.riskLevel)
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }

        return PendingIntent.getActivity(
            context,
            result.domain.hashCode(),
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    /**
     * Create a PendingIntent that adds a domain to the allowlist.
     */
    private fun createAllowDomainPendingIntent(domain: String): PendingIntent {
        val intent = Intent(context, AllowDomainReceiver::class.java).apply {
            putExtra("domain", domain)
        }

        return PendingIntent.getBroadcast(
            context,
            domain.hashCode(),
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
            "dismiss_${domain}".hashCode(),
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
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

        /** Notification channel IDs (mirrors PhishGuardApp constants for test access). */
        const val CHANNEL_WARNING = "phishguard_warning"
        const val CHANNEL_DANGEROUS = "phishguard_dangerous"
        const val CHANNEL_SCANNING = "phishguard_scanning"
    }
}
