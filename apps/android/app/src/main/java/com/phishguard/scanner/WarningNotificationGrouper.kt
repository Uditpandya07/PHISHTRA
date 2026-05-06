/**
 * Warning notification grouper for intelligent notification grouping.
 *
 * AGENT_ANDROID — Sprint 16: Notification grouping and priority management (S16-T5)
 *
 * Implements intelligent notification grouping and priority management for
 * warning notifications, ensuring users see the most important warnings first
 * without notification spam.
 *
 * # Features
 * - Notification grouping by source app: all warnings from WhatsApp grouped together,
 *   all from Signal grouped together, etc.
 * - Notification grouping by conversation: warnings from same conversation grouped together
 * - Priority sorting: CRITICAL warnings appear before MEDIUM warnings, regardless of time
 * - Summary notifications: "3 suspicious URLs detected in WhatsApp" when multiple
 *   warnings exist for same app
 * - Notification channel management:
 *   - "Critical Warnings" channel (high priority, alerting, vibration)
 *   - "Warnings" channel (default priority, no vibration)
 *   - "Info" channel (low priority, no sound, no vibration)
 * - Notification importance mapping:
 *   - CRITICAL risk → Critical Warnings channel (pop on screen, vibration)
 *   - HIGH risk → Critical Warnings channel (pop on screen, vibration)
 *   - MEDIUM risk → Warnings channel (in notification shade, no pop)
 *   - LOW risk → Info channel (silent, in notification shade)
 * - Notification expiry: warnings older than 24 hours are automatically removed
 * - "Mark All as Read" action on grouped notifications
 *
 * # Privacy
 * - Only domain, risk level, and source app metadata are used for grouping
 * - No notification content is stored or logged
 * - Grouping keys are derived from package names and sender names, not message content
 */
package com.phishguard.scanner

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.phishguard.MainActivity
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.ConcurrentLinkedDeque

/**
 * Manages intelligent grouping and priority sorting of warning notifications.
 *
 * This class works alongside [PreOpenWarningNotificationManager] to ensure
 * warning notifications are grouped intelligently by source app and conversation,
 * sorted by priority, and managed through appropriate notification channels.
 *
 * @param context The application context.
 */
class WarningNotificationGrouper(private val context: Context) {

    private val TAG = "WarningGrouper"

    // ── Group tracking ─────────────────────────────────────────────────────────

    /** Tracks active notification groups: groupKey -> group metadata. */
    private val activeGroups = ConcurrentHashMap<String, GroupMetadata>()

    /** Tracks notifications within each group: groupKey -> list of notification IDs. */
    private val groupNotifications = ConcurrentHashMap<String, MutableList<Int>>()

    /** Tracks conversation-specific groups: conversationKey -> groupKey. */
    private val conversationGroups = ConcurrentHashMap<String, String>()

    /** Ordered list of group keys by priority (CRITICAL groups first). */
    private val priorityOrderedGroups = ConcurrentLinkedDeque<String>()

    /**
     * Metadata for a notification group.
     */
    data class GroupMetadata(
        val groupKey: String,
        val sourceApp: String,
        val sourcePackage: String,
        val highestRiskLevel: String = "Low",
        val notificationCount: Int = 0,
        val lastNotificationTimeMs: Long = System.currentTimeMillis(),
        val isConversationGroup: Boolean = false,
        val conversationKey: String? = null
    )

    /**
     * Register a warning notification for grouping.
     *
     * This method determines the appropriate group for the notification based on
     * the source app and conversation, updates group metadata, and posts or
     * updates the group summary notification.
     *
     * @param domain The domain of the detected URL.
     * @param riskLevel The risk level (Low, Medium, High, Critical).
     * @param sourceApp The display name of the source app.
     * @param sourcePackage The package name of the source app.
     * @param senderName The name of the message sender (may be empty).
     * @param notificationId The unique ID of the notification being posted.
     */
    fun registerNotification(
        domain: String,
        riskLevel: String,
        sourceApp: String,
        sourcePackage: String,
        senderName: String,
        notificationId: Int
    ) {
        // Determine the group key
        val groupKey = if (senderName.isNotBlank()) {
            // Conversation-level grouping
            val conversationKey = "${sourcePackage}:${senderName}"
            conversationGroups.getOrPut(conversationKey) {
                "conv_${sourcePackage}_${senderName.filter { it.isLetterOrDigit() }}"
            }
        } else {
            // App-level grouping
            "app_${sourcePackage}"
        }

        // Update group metadata
        val existing = activeGroups[groupKey]
        val updatedHighestRisk = if (existing != null) {
            maxRiskLevel(existing.highestRiskLevel, riskLevel)
        } else {
            riskLevel
        }

        activeGroups[groupKey] = GroupMetadata(
            groupKey = groupKey,
            sourceApp = sourceApp,
            sourcePackage = sourcePackage,
            highestRiskLevel = updatedHighestRisk,
            notificationCount = (existing?.notificationCount ?: 0) + 1,
            lastNotificationTimeMs = System.currentTimeMillis(),
            isConversationGroup = senderName.isNotBlank(),
            conversationKey = if (senderName.isNotBlank()) "${sourcePackage}:${senderName}" else null
        )

        // Track notification ID in group
        groupNotifications.getOrPut(groupKey) { mutableListOf() }
            .add(notificationId)

        // Update priority ordering
        updatePriorityOrdering()

        // Post or update the group summary notification
        postGroupSummary(groupKey)

        Log.d(TAG, "Registered notification for group $groupKey " +
                "(risk: $updatedHighestRisk, count: ${activeGroups[groupKey]?.notificationCount})")
    }

    /**
     * Post or update a group summary notification.
     *
     * The summary notification shows:
     * - For app groups: "3 suspicious URLs detected in WhatsApp"
     * - For conversation groups: "2 suspicious URLs from John in WhatsApp"
     *
     * @param groupKey The key of the group to post a summary for.
     */
    private fun postGroupSummary(groupKey: String) {
        val metadata = activeGroups[groupKey] ?: return

        val channelId = when (metadata.highestRiskLevel) {
            "Critical", "High" -> WarningNotificationPriorityManager.CHANNEL_CRITICAL_WARNINGS
            "Medium" -> WarningNotificationPriorityManager.CHANNEL_WARNINGS
            else -> WarningNotificationPriorityManager.CHANNEL_INFO
        }

        val priority = when (metadata.highestRiskLevel) {
            "Critical", "High" -> NotificationCompat.PRIORITY_HIGH
            "Medium" -> NotificationCompat.PRIORITY_DEFAULT
            else -> NotificationCompat.PRIORITY_LOW
        }

        val summaryTitle = if (metadata.isConversationGroup && metadata.conversationKey != null) {
            val senderName = metadata.conversationKey!!.substringAfter(":")
            "${metadata.notificationCount} suspicious URL${if (metadata.notificationCount != 1) "s" else ""} from $senderName in ${metadata.sourceApp}"
        } else {
            "${metadata.notificationCount} suspicious URL${if (metadata.notificationCount != 1) "s" else ""} detected in ${metadata.sourceApp}"
        }

        val summaryBody = when (metadata.highestRiskLevel) {
            "Critical" -> "Contains critical threats — tap to review immediately"
            "High" -> "Contains high-risk threats — tap to review"
            "Medium" -> "Contains suspicious URLs — tap to review"
            else -> "Tap to view all warnings from ${metadata.sourceApp}"
        }

        val summaryNotification = NotificationCompat.Builder(context, channelId)
            .setSmallIcon(android.R.drawable.ic_dialog_alert)
            .setContentTitle(summaryTitle)
            .setContentText(summaryBody)
            .setStyle(
                NotificationCompat.BigTextStyle()
                    .bigText("$summaryTitle\n\n$summaryBody\n\n" +
                            "Highest risk: ${metadata.highestRiskLevel}\n" +
                            "Total warnings: ${metadata.notificationCount}")
                    .setSummaryText("Risk: ${metadata.highestRiskLevel}")
            )
            .setGroup(groupKey)
            .setGroupSummary(true)
            .setAutoCancel(true)
            .setPriority(priority)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setContentIntent(createGroupContentIntent(metadata))
            .addAction(
                NotificationCompat.Action.Builder(
                    android.R.drawable.ic_menu_close_clear_cancel,
                    "Mark All as Read",
                    createMarkAllAsReadPendingIntent(groupKey)
                ).build()
            )
            .build()

        try {
            val summaryNotificationId = "${groupKey}_summary".hashCode()
            NotificationManagerCompat.from(context).notify(summaryNotificationId, summaryNotification)
            Log.d(TAG, "Posted group summary for $groupKey: $summaryTitle")
        } catch (e: SecurityException) {
            Log.w(TAG, "Failed to post group summary for $groupKey: ${e.message}")
        }
    }

    /**
     * Create a PendingIntent that opens the conversation warning list for the group.
     */
    private fun createGroupContentIntent(metadata: GroupMetadata): PendingIntent {
        val intent = Intent(context, MainActivity::class.java).apply {
            putExtra("navigate_to_conversation_warnings", true)
            putExtra("source_app", metadata.sourceApp)
            putExtra("source_package", metadata.sourcePackage)
            if (metadata.isConversationGroup && metadata.conversationKey != null) {
                putExtra("sender_name", metadata.conversationKey!!.substringAfter(":"))
            }
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }

        return PendingIntent.getActivity(
            context,
            "group_content_${metadata.groupKey}".hashCode(),
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    /**
     * Create a PendingIntent that marks all notifications in a group as read.
     */
    private fun createMarkAllAsReadPendingIntent(groupKey: String): PendingIntent {
        val intent = Intent(context, MarkAllAsReadReceiver::class.java).apply {
            putExtra("group_key", groupKey)
        }

        return PendingIntent.getBroadcast(
            context,
            "mark_read_${groupKey}".hashCode(),
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    /**
     * Mark all notifications in a group as read (dismiss them).
     *
     * @param groupKey The key of the group to dismiss.
     */
    fun markGroupAsRead(groupKey: String) {
        val notificationIds = groupNotifications[groupKey] ?: return
        val manager = NotificationManagerCompat.from(context)

        // Cancel all child notifications in the group
        for (notificationId in notificationIds) {
            manager.cancel(notificationId)
        }

        // Cancel the group summary notification
        val summaryNotificationId = "${groupKey}_summary".hashCode()
        manager.cancel(summaryNotificationId)

        // Remove from tracking
        groupNotifications.remove(groupKey)
        activeGroups.remove(groupKey)

        // Clean up conversation tracking if applicable
        val metadata = activeGroups[groupKey]
        if (metadata?.conversationKey != null) {
            conversationGroups.entries.removeAll { it.value == groupKey }
        }

        // Update priority ordering
        priorityOrderedGroups.remove(groupKey)

        Log.d(TAG, "Marked group $groupKey as read (${notificationIds.size} notifications dismissed)")
    }

    /**
     * Update the priority ordering of groups.
     *
     * CRITICAL groups are moved to the front, MEDIUM groups to the back.
     * Within the same risk level, groups are ordered by most recent notification.
     */
    private fun updatePriorityOrdering() {
        val sortedGroups = activeGroups.entries
            .sortedWith(compareByDescending<Map.Entry<String, GroupMetadata>> { riskLevelPriority(it.value.highestRiskLevel) }
                .thenByDescending { it.value.lastNotificationTimeMs })
            .map { it.key }

        priorityOrderedGroups.clear()
        priorityOrderedGroups.addAll(sortedGroups)
    }

    /**
     * Get the priority order of groups for display.
     *
     * @return List of group keys in priority order (CRITICAL first).
     */
    fun getPriorityOrderedGroups(): List<String> {
        return priorityOrderedGroups.toList()
    }

    /**
     * Get metadata for a specific group.
     *
     * @param groupKey The key of the group.
     * @return The group metadata, or null if not found.
     */
    fun getGroupMetadata(groupKey: String): GroupMetadata? {
        return activeGroups[groupKey]
    }

    /**
     * Get all active groups.
     *
     * @return Map of group key to group metadata.
     */
    fun getAllGroups(): Map<String, GroupMetadata> {
        return activeGroups.toMap()
    }

    /**
     * Get the total count of active warning notifications across all groups.
     *
     * @return Total notification count.
     */
    fun getTotalNotificationCount(): Int {
        return groupNotifications.values.sumOf { it.size }
    }

    /**
     * Get the count of active groups.
     *
     * @return Number of active groups.
     */
    fun getActiveGroupCount(): Int {
        return activeGroups.size
    }

    /**
     * Remove expired warnings (older than the specified duration).
     *
     * Warnings older than [maxAgeMs] are automatically removed from tracking
     * and their notifications are cancelled.
     *
     * @param maxAgeMs Maximum age of warnings to keep in milliseconds.
     */
    fun removeExpiredWarnings(maxAgeMs: Long = DEFAULT_WARNING_EXPIRY_MS) {
        val cutoffTime = System.currentTimeMillis() - maxAgeMs
        val manager = NotificationManagerCompat.from(context)

        val expiredGroups = activeGroups.entries
            .filter { it.value.lastNotificationTimeMs < cutoffTime }
            .map { it.key }

        for (groupKey in expiredGroups) {
            // Cancel all notifications in the group
            val notificationIds = groupNotifications[groupKey] ?: emptyList()
            for (notificationId in notificationIds) {
                manager.cancel(notificationId)
            }

            // Cancel the group summary
            val summaryNotificationId = "${groupKey}_summary".hashCode()
            manager.cancel(summaryNotificationId)

            // Remove from tracking
            groupNotifications.remove(groupKey)
            activeGroups.remove(groupKey)
            priorityOrderedGroups.remove(groupKey)

            Log.d(TAG, "Removed expired group $groupKey (${notificationIds.size} notifications)")
        }

        // Clean up conversation tracking for expired groups
        conversationGroups.entries.removeAll { it.value in expiredGroups }
    }

    /**
     * Clear all groups and cancel all notifications.
     */
    fun clearAll() {
        val manager = NotificationManagerCompat.from(context)

        // Cancel all child notifications
        for ((_, notificationIds) in groupNotifications) {
            for (notificationId in notificationIds) {
                manager.cancel(notificationId)
            }
        }

        // Cancel all group summaries
        for (groupKey in activeGroups.keys) {
            val summaryNotificationId = "${groupKey}_summary".hashCode()
            manager.cancel(summaryNotificationId)
        }

        // Clear all tracking
        groupNotifications.clear()
        activeGroups.clear()
        conversationGroups.clear()
        priorityOrderedGroups.clear()

        Log.d(TAG, "Cleared all notification groups")
    }

    /**
     * Get the risk level priority value (higher = more important).
     */
    private fun riskLevelPriority(riskLevel: String): Int {
        return when (riskLevel) {
            "Critical" -> 4
            "High" -> 3
            "Medium" -> 2
            "Low" -> 1
            else -> 0
        }
    }

    /**
     * Get the maximum of two risk levels.
     */
    private fun maxRiskLevel(a: String, b: String): String {
        return if (riskLevelPriority(a) >= riskLevelPriority(b)) a else b
    }

    companion object {
        /** Default warning expiry: 24 hours. */
        const val DEFAULT_WARNING_EXPIRY_MS = 24 * 60 * 60 * 1000L

        /** Maximum notifications per group before Android's per-app limit. */
        const val MAX_NOTIFICATIONS_PER_GROUP = 25
    }
}
