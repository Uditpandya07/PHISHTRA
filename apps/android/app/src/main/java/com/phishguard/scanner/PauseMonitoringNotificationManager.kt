/**
 * "Pause Monitoring" notification quick toggle for screen monitoring.
 *
 * AGENT_ANDROID — Sprint 15: Per-app screen monitoring opt-in/opt-out (S15-T4)
 *
 * Manages a persistent notification that shows when the Accessibility Service
 * is active, providing a quick toggle to pause/resume screen monitoring.
 *
 * # Privacy
 *
 * - The notification only shows monitoring status and app count.
 * - No screen content, URLs, or user data is included in the notification.
 * - The notification is silent (LOW priority) and does not vibrate.
 */
package com.phishguard.scanner

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat

/**
 * Manages the persistent notification for the Accessibility Service monitoring status.
 *
 * Provides a quick toggle to pause/resume screen monitoring without opening the app.
 *
 * @property context Application context.
 * @property syncManager Reference to the AppMonitoringSyncManager for pause/resume.
 */
class PauseMonitoringNotificationManager(
    private val context: Context,
    private val syncManager: AppMonitoringSyncManager
) {

    private val TAG = "PauseMonitoringNotif"

    companion object {
        /** Notification channel ID for monitoring status. */
        const val CHANNEL_ID = "monitoring_status"

        /** Notification ID for the persistent monitoring notification. */
        const val NOTIFICATION_ID = 1001

        /** Action: Pause monitoring. */
        const val ACTION_PAUSE = "com.phishguard.action.PAUSE_MONITORING"

        /** Action: Resume monitoring. */
        const val ACTION_RESUME = "com.phishguard.action.RESUME_MONITORING"

        /** Action: Open app monitoring settings. */
        const val ACTION_OPEN_SETTINGS = "com.phishguard.action.OPEN_MONITORING_SETTINGS"

        /** Request code for pause PendingIntent. */
        private const val REQUEST_PAUSE = 2001

        /** Request code for resume PendingIntent. */
        private const val REQUEST_RESUME = 2002

        /** Request code for open settings PendingIntent. */
        private const val REQUEST_OPEN_SETTINGS = 2003
    }

    /** Notification manager instance. */
    private val notificationManager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

    /** Whether the notification is currently shown. */
    private var isNotificationShown: Boolean = false

    /** Broadcast receiver for notification actions. */
    private var actionReceiver: MonitoringActionReceiver? = null

    /**
     * Create the notification channel for monitoring status.
     *
     * This should be called once during app initialization.
     */
    fun createNotificationChannel() {
        val channel = NotificationChannel(
            CHANNEL_ID,
            "Screen Monitoring",
            NotificationManager.IMPORTANCE_LOW
        ).apply {
            description = "Shows when screen monitoring is active with pause/resume controls"
            setShowBadge(false)
            enableVibration(false)
            enableLights(false)
            setSound(null, null)
        }
        notificationManager.createNotificationChannel(channel)
        Log.d(TAG, "Created monitoring status notification channel")
    }

    /**
     * Show the persistent monitoring notification.
     *
     * @param enabledCount Number of apps currently being monitored.
     * @param isPaused Whether monitoring is currently paused.
     */
    fun showNotification(enabledCount: Int, isPaused: Boolean) {
        registerReceiver()

        val title = if (isPaused) {
            "Screen Monitoring Paused"
        } else {
            "Screen Monitoring Active"
        }

        val body = if (isPaused) {
            "Tap Resume to continue monitoring"
        } else {
            "Monitoring $enabledCount app${if (enabledCount != 1) "s" else ""} for phishing URLs"
        }

        val actionText = if (isPaused) "Resume" else "Pause"
        val action = if (isPaused) ACTION_RESUME else ACTION_PAUSE
        val requestCode = if (isPaused) REQUEST_RESUME else REQUEST_PAUSE

        // Create PendingIntent for pause/resume action
        val pauseIntent = PendingIntent.getBroadcast(
            context,
            requestCode,
            Intent(action).setPackage(context.packageName),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        // Create PendingIntent for opening settings (direct Activity launch)
        val launchIntent = context.packageManager.getLaunchIntentForPackage(context.packageName)?.apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra("navigate_to", "app_monitoring")
        }
        val settingsPendingIntent = PendingIntent.getActivity(
            context,
            REQUEST_OPEN_SETTINGS,
            launchIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val notification = NotificationCompat.Builder(context, CHANNEL_ID)
            .setContentTitle(title)
            .setContentText(body)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setOngoing(true)
            .setSilent(true)
            .setShowWhen(false)
            .addAction(
                NotificationCompat.Action.Builder(
                    android.R.drawable.ic_media_play,
                    actionText,
                    pauseIntent
                ).build()
            )
            .addAction(
                NotificationCompat.Action.Builder(
                    android.R.drawable.ic_menu_manage,
                    "Settings",
                    settingsPendingIntent
                ).build()
            )
            .setContentIntent(settingsPendingIntent)
            .build()

        notificationManager.notify(NOTIFICATION_ID, notification)
        isNotificationShown = true

        Log.d(TAG, "Shown monitoring notification: $title ($body)")
    }

    /**
     * Update the notification with new monitoring state.
     *
     * @param enabledCount Number of apps currently being monitored.
     * @param isPaused Whether monitoring is currently paused.
     */
    fun updateNotification(enabledCount: Int, isPaused: Boolean) {
        if (isNotificationShown) {
            showNotification(enabledCount, isPaused)
        }
    }

    /**
     * Dismiss the monitoring notification.
     */
    fun dismissNotification() {
        try {
            notificationManager.cancel(NOTIFICATION_ID)
        } catch (e: Exception) {
            Log.e(TAG, "Failed to dismiss notification: ${e.message}", e)
        }
        isNotificationShown = false
        unregisterReceiver()
    }

    /**
     * Check if the notification is currently shown.
     */
    fun isShowing(): Boolean = isNotificationShown

    /**
     * Register the broadcast receiver for notification actions.
     */
    private fun registerReceiver() {
        if (actionReceiver == null) {
            actionReceiver = MonitoringActionReceiver(syncManager, this)
            val filter = IntentFilter().apply {
                addAction(ACTION_PAUSE)
                addAction(ACTION_RESUME)
                addAction(ACTION_OPEN_SETTINGS)
            }
            ContextCompat.registerReceiver(
                context,
                actionReceiver,
                filter,
                ContextCompat.RECEIVER_NOT_EXPORTED
            )
        }
    }

    /**
     * Unregister the broadcast receiver.
     */
    private fun unregisterReceiver() {
        try {
            actionReceiver?.let { context.unregisterReceiver(it) }
        } catch (e: Exception) {
            Log.e(TAG, "Failed to unregister receiver: ${e.message}", e)
        }
        actionReceiver = null
    }

    /**
     * Release all resources.
     */
    fun destroy() {
        dismissNotification()
        unregisterReceiver()
    }

    /**
     * Broadcast receiver for monitoring notification actions.
     *
     * Handles pause, resume, and open settings actions from the notification.
     */
    class MonitoringActionReceiver(
        private val syncManager: AppMonitoringSyncManager,
        private val notificationManager: PauseMonitoringNotificationManager
    ) : BroadcastReceiver() {

        private val TAG = "MonitoringActionRcvr"

        override fun onReceive(context: Context, intent: Intent) {
            when (intent.action) {
                ACTION_PAUSE -> {
                    Log.i(TAG, "Pause monitoring action received")
                    syncManager.pauseMonitoring()
                    notificationManager.showNotification(
                        enabledCount = 0,
                        isPaused = true
                    )
                }
                ACTION_RESUME -> {
                    Log.i(TAG, "Resume monitoring action received")
                    syncManager.resumeMonitoring()
                    // Update notification after resume
                    val count = syncManager.getEnabledCount()
                    notificationManager.showNotification(
                        enabledCount = count,
                        isPaused = false
                    )
                }
                ACTION_OPEN_SETTINGS -> {
                    Log.i(TAG, "Open monitoring settings action received")
                    // Open the app's monitoring settings screen
                    val launchIntent = context.packageManager.getLaunchIntentForPackage(
                        context.packageName
                    )?.apply {
                        flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
                        putExtra("navigate_to", "app_monitoring")
                    }
                    if (launchIntent != null) {
                        context.startActivity(launchIntent)
                    }
                }
            }
        }
    }
}
