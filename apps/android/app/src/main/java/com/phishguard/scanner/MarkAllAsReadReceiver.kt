/**
 * Broadcast receiver for "Mark All as Read" notification action.
 *
 * AGENT_ANDROID — Sprint 16: Notification grouping and priority management (S16-T5)
 *
 * Handles the "Mark All as Read" action on grouped warning notifications.
 * When the user taps this action on a group summary notification, all
 * notifications in that group are dismissed.
 *
 * # Privacy
 * - No notification content is logged or stored
 * - Only the group key is used to identify which notifications to dismiss
 */
package com.phishguard.scanner

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log

/**
 * Broadcast receiver that handles "Mark All as Read" action on
 * grouped warning notifications.
 *
 * When triggered, it cancels all notifications in the specified group
 * and removes the group from tracking.
 */
class MarkAllAsReadReceiver : BroadcastReceiver() {

    private val TAG = "MarkAllAsReadReceiver"

    override fun onReceive(context: Context, intent: Intent) {
        val groupKey = intent.getStringExtra("group_key") ?: return

        Log.d(TAG, "Marking group as read: $groupKey")

        // Get the WarningNotificationGrouper instance and mark the group as read
        val grouper = WarningNotificationGrouper(context)
        grouper.markGroupAsRead(groupKey)
    }
}
