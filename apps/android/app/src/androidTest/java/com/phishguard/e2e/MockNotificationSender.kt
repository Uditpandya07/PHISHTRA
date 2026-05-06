package com.phishguard.e2e

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.os.Build
import androidx.core.app.NotificationCompat

/**
 * Mock notification sender for E2E testing.
 * Sends mock notifications that simulate notifications from various messaging apps.
 */
object MockNotificationSender {

    private const val CHANNEL_ID = "e2e_test_channel"
    private const val CHANNEL_NAME = "E2E Test Notifications"

    fun ensureChannelExists(context: Context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val notificationManager =
                context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            val channel = NotificationChannel(
                CHANNEL_ID,
                CHANNEL_NAME,
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "Channel for E2E test notifications"
            }
            notificationManager.createNotificationChannel(channel)
        }
    }

    /**
     * Sends a mock WhatsApp notification.
     * WhatsApp typically uses the sender name as the title and message as the body.
     */
    fun sendWhatsAppNotification(
        context: Context,
        senderName: String,
        messageBody: String,
        notificationId: Int = 1001
    ) {
        ensureChannelExists(context)
        val notificationManager =
            context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

        val notification = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle(senderName)
            .setContentText(messageBody)
            .setStyle(NotificationCompat.BigTextStyle().bigText(messageBody))
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .build()

        notificationManager.notify(notificationId, notification)
    }

    /**
     * Sends a mock Signal notification.
     * Signal uses a similar format to WhatsApp.
     */
    fun sendSignalNotification(
        context: Context,
        senderName: String,
        messageBody: String,
        notificationId: Int = 2001
    ) {
        ensureChannelExists(context)
        val notificationManager =
            context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

        val notification = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle(senderName)
            .setContentText(messageBody)
            .setStyle(NotificationCompat.BigTextStyle().bigText(messageBody))
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .build()

        notificationManager.notify(notificationId, notification)
    }

    /**
     * Sends a mock Telegram notification.
     * Telegram uses "Message from {sender}" as the title.
     */
    fun sendTelegramNotification(
        context: Context,
        senderName: String,
        messageBody: String,
        notificationId: Int = 3001
    ) {
        ensureChannelExists(context)
        val notificationManager =
            context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

        val notification = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle("Message from $senderName")
            .setContentText(messageBody)
            .setStyle(NotificationCompat.BigTextStyle().bigText(messageBody))
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .build()

        notificationManager.notify(notificationId, notification)
    }

    /**
     * Sends a mock Facebook Messenger notification.
     * Messenger uses the sender name as the title.
     */
    fun sendMessengerNotification(
        context: Context,
        senderName: String,
        messageBody: String,
        notificationId: Int = 4001
    ) {
        ensureChannelExists(context)
        val notificationManager =
            context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

        val notification = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle(senderName)
            .setContentText(messageBody)
            .setStyle(NotificationCompat.BigTextStyle().bigText(messageBody))
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .build()

        notificationManager.notify(notificationId, notification)
    }

    /**
     * Sends a mock SMS notification.
     */
    fun sendSmsNotification(
        context: Context,
        senderName: String,
        messageBody: String,
        notificationId: Int = 5001
    ) {
        ensureChannelExists(context)
        val notificationManager =
            context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

        val notification = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle("SMS from $senderName")
            .setContentText(messageBody)
            .setStyle(NotificationCompat.BigTextStyle().bigText(messageBody))
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .build()

        notificationManager.notify(notificationId, notification)
    }

    /**
     * Sends a grouped notification (multiple messages from same conversation).
     */
    fun sendGroupedNotification(
        context: Context,
        groupKey: String,
        senderName: String,
        messages: List<String>,
        notificationId: Int = 6001
    ) {
        ensureChannelExists(context)
        val notificationManager =
            context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

        // Send individual messages
        messages.forEachIndexed { index, message ->
            val notification = NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(android.R.drawable.ic_dialog_info)
                .setContentTitle(senderName)
                .setContentText(message)
                .setStyle(NotificationCompat.BigTextStyle().bigText(message))
                .setCategory(NotificationCompat.CATEGORY_MESSAGE)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setGroup(groupKey)
                .setAutoCancel(true)
                .build()

            notificationManager.notify(notificationId + index, notification)
        }

        // Send summary notification
        val summaryNotification = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle("$senderName ($messages.size messages)")
            .setContentText("${messages.size} new messages")
            .setStyle(NotificationCompat.BigTextStyle().bigText("${messages.size} new messages"))
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setGroup(groupKey)
            .setGroupSummary(true)
            .setAutoCancel(true)
            .build()

        notificationManager.notify(notificationId + messages.size, summaryNotification)
    }

    /**
     * Clears all mock notifications.
     */
    fun clearAllNotifications(context: Context) {
        val notificationManager =
            context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        notificationManager.cancelAll()
    }
}
