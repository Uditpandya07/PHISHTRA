/**
 * Broadcast receiver for "Mark as Safe" notification action.
 *
 * AGENT_ANDROID — Sprint 16: Pre-open URL warning notification (S16-T2)
 *
 * Handles the "Mark as Safe" action from pre-open warning notifications.
 * Adds the domain to the allowlist so future scans of this domain
 * will not trigger warnings.
 *
 * # Privacy
 * - Only the domain is stored in the allowlist
 * - No message content or URLs are stored
 * - Allowlist is stored locally only
 */
package com.phishguard.scanner

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log
import com.phishguard.PhishGuardApp
import com.phishguard.data.entity.AllowBlockEntity
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

/**
 * Broadcast receiver that handles the "Mark as Safe" action
 * from pre-open warning notifications.
 *
 * When a user taps "Mark as Safe" on a warning notification,
 * this receiver adds the domain to the allowlist so future
 * scans of this domain will not trigger warnings.
 */
class MarkAsSafeReceiver : BroadcastReceiver() {

    private val TAG = "MarkAsSafeReceiver"

    override fun onReceive(context: Context, intent: Intent) {
        val domain = intent.getStringExtra("domain") ?: return

        Log.i(TAG, "Marking domain as safe: $domain")

        // Add domain to allowlist via Room database
        CoroutineScope(Dispatchers.IO).launch {
            try {
                val app = context.applicationContext as PhishGuardApp
                val existingEntry = app.database.allowBlockDao().getByDomain(domain)

                if (existingEntry == null) {
                    val entry = AllowBlockEntity(
                        domain = domain,
                        isBlocked = false,
                        reason = "Marked as safe from pre-open warning notification",
                        addedAt = System.currentTimeMillis()
                    )
                    app.database.allowBlockDao().insert(entry)
                    Log.i(TAG, "Added $domain to allowlist")
                } else if (existingEntry.isBlocked) {
                    // If domain is in blocklist, remove it from blocklist and add to allowlist
                    app.database.allowBlockDao().delete(existingEntry)
                    val entry = AllowBlockEntity(
                        domain = domain,
                        isBlocked = false,
                        reason = "Moved from blocklist to allowlist via pre-open warning",
                        addedAt = System.currentTimeMillis()
                    )
                    app.database.allowBlockDao().insert(entry)
                    Log.i(TAG, "Moved $domain from blocklist to allowlist")
                } else {
                    Log.d(TAG, "Domain already in allowlist: $domain")
                }
            } catch (e: Exception) {
                Log.e(TAG, "Failed to add $domain to allowlist: ${e.message}")
            }
        }
    }
}
