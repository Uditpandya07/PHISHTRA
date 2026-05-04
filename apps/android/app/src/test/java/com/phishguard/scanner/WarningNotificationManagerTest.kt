/**
 * Unit tests for WarningNotificationManager.
 *
 * AGENT_ANDROID — Sprint 12: Warning notification behavior (S12-T5)
 *
 * Tests notification channel setup, notification posting, action handling,
 * notification grouping, rate limiting, and edge cases.
 */
package com.phishguard.scanner

import android.app.Notification
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowNotificationManager

/**
 * Tests for WarningNotificationManager notification creation and posting.
 *
 * Uses Robolectric to verify notification channel creation, notification
 * content, priority levels, and action buttons.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [Build.VERSION_CODES.O_MR1])
class WarningNotificationManagerTest {

    private lateinit var context: Context
    private lateinit var notificationManager: NotificationManager
    private lateinit var shadowNotificationManager: ShadowNotificationManager
    private lateinit var warningNotificationManager: WarningNotificationManager

    @Before
    fun setUp() {
        context = ApplicationProvider.getApplicationContext()
        notificationManager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        shadowNotificationManager = Shadows.shadowOf(notificationManager)
        warningNotificationManager = WarningNotificationManager(context)
    }

    // ── Notification channel tests ───────────────────────────────────────────

    @Test
    fun `createNotificationChannels creates warning channel`() {
        warningNotificationManager.createNotificationChannels()
        val channel = notificationManager.getNotificationChannel(
            WarningNotificationManager.CHANNEL_WARNING
        )
        assertNotNull(channel)
        assertEquals("Phishing URL Warnings", channel.name.toString())
    }

    @Test
    fun `createNotificationChannels creates dangerous channel`() {
        warningNotificationManager.createNotificationChannels()
        val channel = notificationManager.getNotificationChannel(
            WarningNotificationManager.CHANNEL_DANGEROUS
        )
        assertNotNull(channel)
        assertEquals("Critical Phishing Alerts", channel.name.toString())
    }

    @Test
    fun `createNotificationChannels creates scanning channel`() {
        warningNotificationManager.createNotificationChannels()
        val channel = notificationManager.getNotificationChannel(
            WarningNotificationManager.CHANNEL_SCANNING
        )
        assertNotNull(channel)
        assertEquals("Background Scanning", channel.name.toString())
    }

    // ── Notification posting tests ───────────────────────────────────────────

    @Test
    fun `postWarningNotification posts notification for medium risk`() {
        val result = createTestResult(riskLevel = "Medium", domain = "phishing.example.com")
        warningNotificationManager.postWarningNotification(result, "com.whatsapp")

        val notifications = shadowNotificationManager.getAllNotifications()
        assertEquals(1, notifications.size)

        val notification = notifications[0]
        assertTrue(notification.extras.getString(Notification.EXTRA_TITLE)
            ?.contains("Medium") == true)
    }

    @Test
    fun `postWarningNotification posts notification for high risk`() {
        val result = createTestResult(riskLevel = "High", domain = "malicious.example.com")
        warningNotificationManager.postWarningNotification(result, "com.sms")

        val notifications = shadowNotificationManager.getAllNotifications()
        assertEquals(1, notifications.size)

        val notification = notifications[0]
        assertTrue(notification.extras.getString(Notification.EXTRA_TITLE)
            ?.contains("High") == true)
    }

    @Test
    fun `postWarningNotification posts notification for critical risk`() {
        val result = createTestResult(riskLevel = "Critical", domain = "danger.example.com")
        warningNotificationManager.postWarningNotification(result, "com.email")

        val notifications = shadowNotificationManager.getAllNotifications()
        assertEquals(1, notifications.size)

        val notification = notifications[0]
        assertTrue(notification.extras.getString(Notification.EXTRA_TITLE)
            ?.contains("Critical") == true)
    }

    @Test
    fun `postWarningNotification does not post for safe risk`() {
        val result = createTestResult(riskLevel = "Safe", domain = "safe.example.com")
        warningNotificationManager.postWarningNotification(result, "com.test")

        val notifications = shadowNotificationManager.getAllNotifications()
        assertEquals(0, notifications.size)
    }

    @Test
    fun `postWarningNotification does not post for low risk`() {
        val result = createTestResult(riskLevel = "Low", domain = "low-risk.example.com")
        warningNotificationManager.postWarningNotification(result, "com.test")

        val notifications = shadowNotificationManager.getAllNotifications()
        assertEquals(0, notifications.size)
    }

    // ── Notification content tests ───────────────────────────────────────────

    @Test
    fun `postWarningNotification includes domain in title`() {
        val result = createTestResult(riskLevel = "High", domain = "phish.example.com")
        warningNotificationManager.postWarningNotification(result, "com.whatsapp")

        val notification = shadowNotificationManager.getAllNotifications()[0]
        val title = notification.extras.getString(Notification.EXTRA_TITLE)
        assertTrue(title?.contains("phish.example.com") == true)
    }

    @Test
    fun `postWarningNotification includes explanation in body`() {
        val result = createTestResult(
            riskLevel = "High",
            domain = "phish.example.com",
            explanationSummary = "Suspicious URL detected: lookalike domain"
        )
        warningNotificationManager.postWarningNotification(result, "com.whatsapp")

        val notification = shadowNotificationManager.getAllNotifications()[0]
        val body = notification.extras.getString(Notification.EXTRA_TEXT)
        assertTrue(body?.contains("Suspicious URL detected") == true)
    }

    @Test
    fun `postWarningNotification sets correct priority for critical`() {
        val result = createTestResult(riskLevel = "Critical", domain = "danger.example.com")
        warningNotificationManager.postWarningNotification(result, "com.test")

        val notification = shadowNotificationManager.getAllNotifications()[0]
        assertEquals(NotificationCompat.PRIORITY_HIGH, notification.priority)
    }

    @Test
    fun `postWarningNotification sets correct priority for medium`() {
        val result = createTestResult(riskLevel = "Medium", domain = "suspicious.example.com")
        warningNotificationManager.postWarningNotification(result, "com.test")

        val notification = shadowNotificationManager.getAllNotifications()[0]
        assertEquals(NotificationCompat.PRIORITY_DEFAULT, notification.priority)
    }

    // ── Rate limiting tests ──────────────────────────────────────────────────

    @Test
    fun `postWarningNotification respects rate limiting for same URL`() {
        val result = createTestResult(riskLevel = "High", domain = "phish.example.com")

        // First post should succeed
        warningNotificationManager.postWarningNotification(result, "com.whatsapp")
        assertEquals(1, shadowNotificationManager.getAllNotifications().size)

        // Second post for same URL within window should be rate limited
        warningNotificationManager.postWarningNotification(result, "com.whatsapp")
        assertEquals(1, shadowNotificationManager.getAllNotifications().size)
    }

    @Test
    fun `postWarningNotification allows different URLs`() {
        val result1 = createTestResult(riskLevel = "High", domain = "phish1.example.com")
        val result2 = createTestResult(riskLevel = "High", domain = "phish2.example.com")

        warningNotificationManager.postWarningNotification(result1, "com.whatsapp")
        warningNotificationManager.postWarningNotification(result2, "com.sms")

        assertEquals(2, shadowNotificationManager.getAllNotifications().size)
    }

    // ── Notification action tests ────────────────────────────────────────────

    @Test
    fun `postWarningNotification includes View Details action`() {
        val result = createTestResult(riskLevel = "High", domain = "phish.example.com")
        warningNotificationManager.postWarningNotification(result, "com.whatsapp")

        val notification = shadowNotificationManager.getAllNotifications()[0]
        val actions = notification.actions
        assertTrue(actions.any { it.title.toString().contains("View Details") })
    }

    @Test
    fun `postWarningNotification includes Allow Domain action`() {
        val result = createTestResult(riskLevel = "High", domain = "phish.example.com")
        warningNotificationManager.postWarningNotification(result, "com.whatsapp")

        val notification = shadowNotificationManager.getAllNotifications()[0]
        val actions = notification.actions
        assertTrue(actions.any { it.title.toString().contains("Allow Domain") })
    }

    // ── Helper ───────────────────────────────────────────────────────────────

    private fun createTestResult(
        riskLevel: String,
        domain: String,
        explanationSummary: String = "Test explanation"
    ): ScannerService.ScanResult {
        return ScannerService.ScanResult(
            riskLevel = riskLevel,
            riskScore = if (riskLevel == "Critical") 0.95 else if (riskLevel == "High") 0.75 else 0.5,
            action = if (riskLevel == "Safe") "Allow" else "Block",
            domain = domain,
            normalizedUrl = "https://$domain/page",
            ruleMatchCount = if (riskLevel == "Safe") 0 else 3,
            scanDurationMs = 150,
            explanationSummary = explanationSummary,
            matchedSignals = listOf("Signal 1", "Signal 2"),
            rawJson = """{"decision":{"risk_level":"$riskLevel"}}"""
        )
    }
}
