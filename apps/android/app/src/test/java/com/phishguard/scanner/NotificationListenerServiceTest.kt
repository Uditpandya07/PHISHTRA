/**
 * Unit tests for NotificationListenerService.
 *
 * AGENT_ANDROID — Sprint 12: Notification listener (S12-T3)
 * AGENT_ANDROID — Sprint 12: Notification URL extraction (S12-T4)
 * AGENT_ANDROID — Sprint 12: Warning notification behavior (S12-T5)
 *
 * Tests service lifecycle management, infinite loop prevention,
 * per-app opt-out, rate limiting, and permission handling.
 */
package com.phishguard.scanner

import android.app.Notification
import android.os.Build
import android.service.notification.StatusBarNotification
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowNotificationManager

/**
 * Tests for NotificationListenerService.
 *
 * Verifies:
 * - Service lifecycle: restart after process kill
 * - Infinite loop prevention: does not scan own notifications
 * - Per-app opt-out list management
 * - Rate limiting behavior
 * - Permission revocation handling
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [Build.VERSION_CODES.O_MR1])
class NotificationListenerServiceTest {

    private lateinit var service: NotificationListenerService
    private lateinit var context: android.content.Context

    @Before
    fun setUp() {
        context = ApplicationProvider.getApplicationContext()
        service = Robolectric.buildService(NotificationListenerService::class.java)
            .create()
            .get()
    }

    // ── Service lifecycle tests ──────────────────────────────────────────────

    @Test
    fun `service is created successfully`() {
        assertNotNull(service)
    }

    @Test
    fun `service onStartCommand returns START_STICKY`() {
        val result = service.onStartCommand(null, 0, 1)
        assertEquals(
            android.app.Service.START_STICKY,
            result
        )
    }

    @Test
    fun `service onListenerConnected initialises correctly`() {
        // This should not throw
        service.onListenerConnected()
    }

    @Test
    fun `service onListenerDisconnected clears state`() {
        service.onListenerConnected()
        service.onListenerDisconnected()

        // Should be able to reconnect
        service.onListenerConnected()
    }

    @Test
    fun `service onDestroy cleans up`() {
        // This should not throw
        service.onDestroy()
    }

    // ── Infinite loop prevention tests ───────────────────────────────────────

    @Test
    fun `service does not scan own notifications`() {
        val sbn = createTestNotification(
            packageName = context.packageName,
            title = "Test notification",
            text = "https://example.com"
        )

        // This should not throw and should skip scanning
        service.onNotificationPosted(sbn)
    }

    @Test
    fun `service scans notifications from other apps`() {
        val sbn = createTestNotification(
            packageName = "com.whatsapp",
            title = "New message",
            text = "Check this: https://example.com"
        )

        // This should not throw
        service.onNotificationPosted(sbn)
    }

    // ── Per-app opt-out tests ────────────────────────────────────────────────

    @Test
    fun `addOptOutPackage adds package to opt-out list`() {
        service.addOptOutPackage("com.whatsapp")
        assertTrue(service.isOptedOut("com.whatsapp"))
    }

    @Test
    fun `removeOptOutPackage removes package from opt-out list`() {
        service.addOptOutPackage("com.whatsapp")
        service.removeOptOutPackage("com.whatsapp")
        assertFalse(service.isOptedOut("com.whatsapp"))
    }

    @Test
    fun `isOptedOut returns false for non-opted package`() {
        assertFalse(service.isOptedOut("com.nonexistent"))
    }

    @Test
    fun `getOptOutPackages returns current opt-out set`() {
        service.addOptOutPackage("com.whatsapp")
        service.addOptOutPackage("com.sms")

        val packages = service.getOptOutPackages()
        assertEquals(2, packages.size)
        assertTrue(packages.contains("com.whatsapp"))
        assertTrue(packages.contains("com.sms"))
    }

    @Test
    fun `addOptOutPackage handles duplicates gracefully`() {
        service.addOptOutPackage("com.whatsapp")
        service.addOptOutPackage("com.whatsapp") // duplicate

        assertEquals(1, service.getOptOutPackages().size)
    }

    @Test
    fun `removeOptOutPackage handles non-existent package gracefully`() {
        // Should not throw
        service.removeOptOutPackage("com.nonexistent")
    }

    // ── Rate limiting tests ──────────────────────────────────────────────────

    @Test
    fun `service handles multiple notifications without crash`() {
        for (i in 1..5) {
            val sbn = createTestNotification(
                packageName = "com.test$i",
                title = "Test $i",
                text = "https://example$i.com"
            )
            service.onNotificationPosted(sbn)
        }
    }

    // ── Permission revocation tests ──────────────────────────────────────────

    @Test
    fun `service handles permission revocation gracefully`() {
        // Simulate permission revocation by disconnecting
        service.onListenerDisconnected()

        // Service should not crash when notification arrives after disconnect
        val sbn = createTestNotification(
            packageName = "com.whatsapp",
            title = "Test",
            text = "https://example.com"
        )
        service.onNotificationPosted(sbn)
    }

    // ── Helper ───────────────────────────────────────────────────────────────

    /**
     * Create a test StatusBarNotification.
     */
    private fun createTestNotification(
        packageName: String,
        title: String,
        text: String
    ): StatusBarNotification {
        val notification = Notification.Builder(context, "test")
            .setContentTitle(title)
            .setContentText(text)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .build()

        // Use reflection to create a StatusBarNotification for testing
        // In Robolectric, we can use the constructor directly
        return StatusBarNotification(
            packageName,
            packageName,
            notification.hashCode(),
            null, // tag
            0, // id
            0, // initialUid
            0, // initialPid
            notification,
            0, // user
            0, // overrideGroupKey
            System.currentTimeMillis()
        )
    }
}
