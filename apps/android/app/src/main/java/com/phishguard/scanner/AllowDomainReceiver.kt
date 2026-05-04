/**
 * Broadcast receiver for handling "Allow Domain" notification action.
 *
 * AGENT_ANDROID — Sprint 12: Warning notification behavior (S12-T5)
 *
 * When the user taps "Allow Domain" on a warning notification, this
 * receiver adds the domain to the allowlist in the database.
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
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

/**
 * Broadcast receiver that adds a domain to the allowlist.
 *
 * Triggered when the user taps "Allow Domain" on a warning notification.
 */
class AllowDomainReceiver : BroadcastReceiver() {

    private val TAG = "AllowDomainReceiver"
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    override fun onReceive(context: Context, intent: Intent) {
        val domain = intent.getStringExtra("domain") ?: return

        scope.launch {
            try {
                val app = PhishGuardApp.instance
                val existing = app.database.allowBlockDao().getByDomain(domain)

                if (existing == null) {
                    app.database.allowBlockDao().insert(
                        AllowBlockEntity(
                            domain = domain,
                            isBlocked = false,
                            reason = "Allowed from notification"
                        )
                    )
                    Log.i(TAG, "Domain $domain added to allowlist from notification action")
                } else if (existing.isBlocked) {
                    // Remove from blocklist and add to allowlist
                    app.database.allowBlockDao().delete(existing)
                    app.database.allowBlockDao().insert(
                        AllowBlockEntity(
                            domain = domain,
                            isBlocked = false,
                            reason = "Moved from blocklist to allowlist via notification"
                        )
                    )
                    Log.i(TAG, "Domain $domain moved from blocklist to allowlist")
                } else {
                    Log.d(TAG, "Domain $domain already in allowlist")
                }
            } catch (e: Exception) {
                Log.e(TAG, "Failed to add domain $domain to allowlist: ${e.message}", e)
            }
        }
    }
}
