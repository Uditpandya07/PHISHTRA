/**
 * Broadcast receiver for logging notification dismissal.
 *
 * AGENT_ANDROID — Sprint 12: Warning notification behavior (S12-T5)
 *
 * Logs when the user dismisses a warning notification. This is used
 * for diagnostics and does not store any user-identifiable information.
 *
 * # Privacy
 *
 * - Only the domain and timestamp are logged (debug builds only).
 * - No notification content is stored or logged.
 * - Release builds do not log dismissals.
 */
package com.phishguard.scanner

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log
import com.phishguard.BuildConfig

/**
 * Broadcast receiver that logs notification dismissal for diagnostics.
 *
 * Triggered when the user dismisses a warning notification.
 * Only logs in debug builds — no-op in release builds.
 */
class NotificationDismissReceiver : BroadcastReceiver() {

    private val TAG = "NotificationDismiss"

    override fun onReceive(context: Context, intent: Intent) {
        val domain = intent.getStringExtra("domain") ?: return

        // Only log in debug builds — never log notification content in release
        if (BuildConfig.DEBUG) {
            Log.d(TAG, "Warning notification dismissed for domain: $domain")
        }
    }
}
