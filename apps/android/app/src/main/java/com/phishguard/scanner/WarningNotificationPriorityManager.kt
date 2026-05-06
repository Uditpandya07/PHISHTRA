/**
 * Warning notification priority manager for channel-based risk level mapping.
 *
 * AGENT_ANDROID — Sprint 16: Notification grouping and priority management (S16-T5)
 *
 * Manages notification channel management and importance mapping for
 * warning notifications. Maps risk levels to appropriate notification channels
 * with correct priority, alerting behavior, and vibration patterns.
 *
 * # Notification Channels
 * - "Critical Warnings" channel (high priority, alerting, vibration)
 *   - Used for CRITICAL and HIGH risk levels
 *   - Pops on screen, vibrates, shows as heads-up notification
 *   - Requires immediate user attention
 * - "Warnings" channel (default priority, no vibration)
 *   - Used for MEDIUM risk level
 *   - Appears in notification shade, no pop-up
 *   - User can review when convenient
 * - "Info" channel (low priority, no sound, no vibration)
 *   - Used for LOW risk level and informational notifications
 *   - Silent, appears at bottom of notification shade
 *   - Minimal interruption
 *
 * # Privacy
 * - Channel names and descriptions are generic and privacy-preserving
 * - No notification content is used in channel metadata
 * - Channel configuration is local-only
 */
package com.phishguard.scanner

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.media.AudioAttributes
import android.os.Build
import android.provider.Settings
import androidx.core.app.NotificationCompat

/**
 * Manages notification channel configuration and risk level to channel mapping.
 *
 * Provides a centralized place for determining which notification channel
 * and priority to use for a given risk level, ensuring consistent behavior
 * across all warning notifications.
 */
object WarningNotificationPriorityManager {

    private const val TAG = "WarningPriorityMgr"

    // ── Notification Channel IDs ───────────────────────────────────────────────

    /** Channel for critical warnings (CRITICAL, HIGH risk). High priority, alerting. */
    const val CHANNEL_CRITICAL_WARNINGS = "phishguard_critical_warnings"

    /** Channel for standard warnings (MEDIUM risk). Default priority, no vibration. */
    const val CHANNEL_WARNINGS = "phishguard_warnings"

    /** Channel for informational notifications (LOW risk). Low priority, silent. */
    const val CHANNEL_INFO = "phishguard_info"

    // ── Channel Display Names ──────────────────────────────────────────────────

    const val CHANNEL_CRITICAL_WARNINGS_NAME = "Critical Warnings"
    const val CHANNEL_WARNINGS_NAME = "Warnings"
    const val CHANNEL_INFO_NAME = "Info"

    // ── Channel Descriptions ───────────────────────────────────────────────────

    const val CHANNEL_CRITICAL_WARNINGS_DESC = "High-priority phishing alerts requiring immediate attention"
    const val CHANNEL_WARNINGS_DESC = "Suspicious URL warnings detected by PhishGuard"
    const val CHANNEL_INFO_DESC = "Informational notifications about scan results"

    /**
     * Create all notification channels for warning notifications.
     *
     * Safe to call multiple times — Android ignores duplicate channels.
     * Should be called during application startup.
     *
     * @param context The application context.
     */
    fun createNotificationChannels(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

        // ── Critical Warnings Channel ──────────────────────────────────────────
        val criticalChannel = NotificationChannel(
            CHANNEL_CRITICAL_WARNINGS,
            CHANNEL_CRITICAL_WARNINGS_NAME,
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = CHANNEL_CRITICAL_WARNINGS_DESC
            enableVibration(true)
            setShowBadge(true)
            enableLights(true)
            lightColor = android.graphics.Color.RED
            // Use system default alert sound for critical warnings
            setSound(
                Settings.System.DEFAULT_NOTIFICATION_URI,
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ALARM)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build()
            )
            lockscreenVisibility = NotificationCompat.VISIBILITY_PUBLIC
        }

        // ── Warnings Channel ───────────────────────────────────────────────────
        val warningsChannel = NotificationChannel(
            CHANNEL_WARNINGS,
            CHANNEL_WARNINGS_NAME,
            NotificationManager.IMPORTANCE_DEFAULT
        ).apply {
            description = CHANNEL_WARNINGS_DESC
            enableVibration(false)
            setShowBadge(true)
            enableLights(false)
            setSound(null, null) // No sound for standard warnings
            lockscreenVisibility = NotificationCompat.VISIBILITY_PRIVATE
        }

        // ── Info Channel ───────────────────────────────────────────────────────
        val infoChannel = NotificationChannel(
            CHANNEL_INFO,
            CHANNEL_INFO_NAME,
            NotificationManager.IMPORTANCE_LOW
        ).apply {
            description = CHANNEL_INFO_DESC
            enableVibration(false)
            setShowBadge(false)
            enableLights(false)
            setSound(null, null) // Silent
            lockscreenVisibility = NotificationCompat.VISIBILITY_PRIVATE
        }

        manager.createNotificationChannel(criticalChannel)
        manager.createNotificationChannel(warningsChannel)
        manager.createNotificationChannel(infoChannel)
    }

    /**
     * Normalize a risk level string to canonical form for consistent matching.
     * Handles case-insensitive comparison and maps aliases (e.g., "DANGEROUS" -> "Critical").
     */
    private fun normalizeRiskLevel(riskLevel: String): String {
        return when (riskLevel.uppercase()) {
            "CRITICAL", "DANGEROUS", "BLOCKED" -> "Critical"
            "HIGH" -> "High"
            "MEDIUM", "WARNING" -> "Medium"
            "LOW", "ALLOWED", "SAFE" -> "Low"
            else -> riskLevel // Return as-is for unknown levels
        }
    }

    /**
     * Get the notification channel ID for a given risk level.
     *
     * Uses case-insensitive matching and handles aliases (e.g., "DANGEROUS" -> Critical channel).
     *
     * @param riskLevel The risk level (case-insensitive).
     * @return The appropriate notification channel ID.
     */
    fun getChannelForRiskLevel(riskLevel: String): String {
        return when (normalizeRiskLevel(riskLevel)) {
            "Critical", "High" -> CHANNEL_CRITICAL_WARNINGS
            "Medium" -> CHANNEL_WARNINGS
            "Low" -> CHANNEL_INFO
            else -> CHANNEL_INFO
        }
    }

    /**
     * Get the notification priority for a given risk level.
     *
     * Uses case-insensitive matching and handles aliases.
     *
     * @param riskLevel The risk level (case-insensitive).
     * @return The appropriate NotificationCompat priority constant.
     */
    fun getPriorityForRiskLevel(riskLevel: String): Int {
        return when (normalizeRiskLevel(riskLevel)) {
            "Critical" -> NotificationCompat.PRIORITY_HIGH
            "High" -> NotificationCompat.PRIORITY_HIGH
            "Medium" -> NotificationCompat.PRIORITY_DEFAULT
            "Low" -> NotificationCompat.PRIORITY_LOW
            else -> NotificationCompat.PRIORITY_LOW
        }
    }

    /**
     * Get the notification importance for a given risk level.
     *
     * This is used for NotificationChannel importance, not NotificationCompat priority.
     *
     * @param riskLevel The risk level (case-insensitive).
     * @return The appropriate NotificationManager importance constant.
     */
    fun getImportanceForRiskLevel(riskLevel: String): Int {
        return when (normalizeRiskLevel(riskLevel)) {
            "Critical", "High" -> NotificationManager.IMPORTANCE_HIGH
            "Medium" -> NotificationManager.IMPORTANCE_DEFAULT
            "Low" -> NotificationManager.IMPORTANCE_LOW
            else -> NotificationManager.IMPORTANCE_LOW
        }
    }

    /**
     * Get the alert behavior for a given risk level.
     *
     * Determines whether the notification should pop on screen as a heads-up
     * notification or appear silently in the notification shade.
     *
     * @param riskLevel The risk level (case-insensitive).
     * @return The appropriate group alert behavior constant.
     */
    fun getGroupAlertBehaviorForRiskLevel(riskLevel: String): Int {
        return when (normalizeRiskLevel(riskLevel)) {
            "Critical", "High" -> NotificationCompat.GROUP_ALERT_CHILDREN
            "Medium" -> NotificationCompat.GROUP_ALERT_SUMMARY
            "Low" -> NotificationCompat.GROUP_ALERT_SUMMARY
            else -> NotificationCompat.GROUP_ALERT_SUMMARY
        }
    }

    /**
     * Get the notification category for a given risk level.
     *
     * @param riskLevel The risk level (case-insensitive).
     * @return The appropriate NotificationCompat category constant.
     */
    fun getCategoryForRiskLevel(riskLevel: String): String {
        return when (normalizeRiskLevel(riskLevel)) {
            "Critical", "High" -> NotificationCompat.CATEGORY_ALARM
            "Medium" -> NotificationCompat.CATEGORY_STATUS
            "Low" -> NotificationCompat.CATEGORY_STATUS
            else -> NotificationCompat.CATEGORY_STATUS
        }
    }

    /**
     * Get the visibility for a given risk level.
     *
     * Determines whether the notification content is visible on the lock screen.
     *
     * @param riskLevel The risk level (case-insensitive).
     * @return The appropriate NotificationCompat visibility constant.
     */
    fun getVisibilityForRiskLevel(riskLevel: String): Int {
        return when (normalizeRiskLevel(riskLevel)) {
            "Critical", "High" -> NotificationCompat.VISIBILITY_PUBLIC
            "Medium" -> NotificationCompat.VISIBILITY_PRIVATE
            "Low" -> NotificationCompat.VISIBILITY_PRIVATE
            else -> NotificationCompat.VISIBILITY_PRIVATE
        }
    }

    /**
     * Determine whether a notification should vibrate based on risk level.
     *
     * @param riskLevel The risk level (case-insensitive).
     * @return true if the notification should vibrate.
     */
    fun shouldVibrate(riskLevel: String): Boolean {
        return normalizeRiskLevel(riskLevel) in listOf("Critical", "High")
    }

    /**
     * Determine whether a notification should show as a heads-up notification.
     *
     * @param riskLevel The risk level (case-insensitive).
     * @return true if the notification should pop on screen.
     */
    fun shouldShowHeadsUp(riskLevel: String): Boolean {
        return normalizeRiskLevel(riskLevel) in listOf("Critical", "High")
    }

    /**
     * Get the timeout duration for a notification based on risk level.
     *
     * Critical notifications should not auto-dismiss, while info notifications
     * can auto-dismiss after a shorter period.
     *
     * @param riskLevel The risk level (case-insensitive).
     * @return The timeout in milliseconds, or 0 for no timeout.
     */
    fun getTimeoutMs(riskLevel: String): Long {
        return when (normalizeRiskLevel(riskLevel)) {
            "Critical" -> 0L // No timeout — user must explicitly dismiss
            "High" -> 0L // No timeout — user must explicitly dismiss
            "Medium" -> 30 * 60 * 1000L // 30 minutes
            "Low" -> 15 * 60 * 1000L // 15 minutes
            else -> 30 * 60 * 1000L
        }
    }

    /**
     * Get the maximum number of notifications to show for a given risk level
     * before Android's per-app notification limit is reached.
     *
     * @param riskLevel The risk level (case-insensitive).
     * @return The maximum number of notifications.
     */
    fun getMaxNotifications(riskLevel: String): Int {
        return when (normalizeRiskLevel(riskLevel)) {
            "Critical" -> 10
            "High" -> 8
            "Medium" -> 5
            "Low" -> 3
            else -> 5
        }
    }
}
