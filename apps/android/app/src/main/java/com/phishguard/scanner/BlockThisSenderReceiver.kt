/**
 * Broadcast receiver for "Block This Sender" notification action.
 *
 * AGENT_ANDROID — Sprint 16: Pre-open URL warning notification (S16-T2)
 *
 * Handles the "Block This Sender" action from pre-open warning notifications.
 * Adds the sender name to a blocklist so future messages from this sender
 * are flagged for additional scrutiny.
 *
 * # Privacy
 * - Only the sender name and source package are stored
 * - No message content or URLs are stored
 * - Blocked sender list is stored locally only
 */
package com.phishguard.scanner

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log

/**
 * Broadcast receiver that handles the "Block This Sender" action
 * from pre-open warning notifications.
 *
 * When a user taps "Block This Sender" on a warning notification,
 * this receiver adds the sender to a blocklist so future messages
 * from this sender are flagged.
 */
class BlockThisSenderReceiver : BroadcastReceiver() {

    private val TAG = "BlockThisSenderReceiver"

    override fun onReceive(context: Context, intent: Intent) {
        val senderName = intent.getStringExtra("sender_name") ?: return
        val sourcePackage = intent.getStringExtra("source_package") ?: return

        Log.i(TAG, "Blocking sender: $senderName from package: $sourcePackage")

        // Store the blocked sender in shared preferences
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val existingBlockedSenders = getBlockedSenders(prefs)

        val senderKey = "$sourcePackage:$senderName"
        if (senderKey !in existingBlockedSenders) {
            existingBlockedSenders.add(senderKey)
            prefs.edit()
                .putStringSet(KEY_BLOCKED_SENDERS, existingBlockedSenders)
                .apply()
            Log.i(TAG, "Added blocked sender: $senderKey")
        } else {
            Log.d(TAG, "Sender already blocked: $senderKey")
        }
    }

    companion object {
        private const val PREFS_NAME = "phishguard_blocked_senders"
        private const val KEY_BLOCKED_SENDERS = "blocked_senders"

        /**
         * Check if a sender is blocked.
         *
         * @param context The application context.
         * @param senderName The name of the sender.
         * @param sourcePackage The package name of the source app.
         * @return true if the sender is blocked.
         */
        fun isSenderBlocked(context: Context, senderName: String, sourcePackage: String): Boolean {
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val blockedSenders = getBlockedSenders(prefs)
            val senderKey = "$sourcePackage:$senderName"
            return senderKey in blockedSenders
        }

        /**
         * Get the list of all blocked senders.
         *
         * @param context The application context.
         * @return Set of blocked sender keys in format "package:senderName".
         */
        fun getBlockedSenders(context: Context): Set<String> {
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            return getBlockedSenders(prefs)
        }

        /**
         * Unblock a sender.
         *
         * @param context The application context.
         * @param senderName The name of the sender.
         * @param sourcePackage The package name of the source app.
         */
        fun unblockSender(context: Context, senderName: String, sourcePackage: String) {
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val blockedSenders = getBlockedSenders(prefs).toMutableSet()
            val senderKey = "$sourcePackage:$senderName"
            if (blockedSenders.remove(senderKey)) {
                prefs.edit()
                    .putStringSet(KEY_BLOCKED_SENDERS, blockedSenders)
                    .apply()
                Log.i("BlockThisSenderReceiver", "Unblocked sender: $senderKey")
            }
        }

        /**
         * Get blocked senders from shared preferences.
         */
        private fun getBlockedSenders(prefs: android.content.SharedPreferences): MutableSet<String> {
            return prefs.getStringSet(KEY_BLOCKED_SENDERS, mutableSetOf())?.toMutableSet()
                ?: mutableSetOf()
        }
    }
}
