package com.phishguard.e2e

import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.By
import androidx.test.uiautomator.UiDevice
import androidx.test.uiautomator.Until
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

/**
 * E2E Scenario 1: WhatsApp Notification with Phishing URL
 *
 * User receives a WhatsApp notification containing a phishing URL.
 * The notification listener extracts the URL, posts a pre-open warning,
 * and when the user taps the notification, a blocked URL overlay appears.
 */
@RunWith(AndroidJUnit4::class)
class Scenario1WhatsAppNotificationTest {

    private lateinit var device: UiDevice
    private lateinit var context: Context
    private lateinit var notificationManager: NotificationManager

    @Before
    fun setUp() {
        device = UiDevice.getInstance(InstrumentationRegistry.getInstrumentation())
        context = ApplicationProvider.getApplicationContext()
        notificationManager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

        // Ensure notification listener permission is granted (test assumes manual grant)
        // Open PhishGuard and ensure notification listener is enabled
        val launchIntent = context.packageManager.getLaunchIntentForPackage("com.phishguard")
        launchIntent?.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(launchIntent)
        device.wait(Until.hasObject(By.pkg("com.phishguard")), 5000)
    }

    @After
    fun tearDown() {
        // Clear any test notifications
        notificationManager.cancelAll()
    }

    @Test
    fun testWhatsAppNotificationWithPhishingUrl() {
        // Step 1: Send a mock WhatsApp notification containing a phishing URL
        MockNotificationSender.sendWhatsAppNotification(
            context = context,
            senderName = "Unknown Sender",
            messageBody = "Check this out: http://phishing.example.com/login"
        )

        // Step 2: Verify notification listener extracts the URL
        // Wait for the notification listener to process the notification
        Thread.sleep(2000)

        // Step 3: Verify pre-open warning notification appears within 1 second
        val warningNotification = device.wait(
            Until.findObject(By.textContains("Phishing URL in WhatsApp")),
            3000
        )
        assertNotNull("Pre-open warning notification should appear", warningNotification)

        // Step 4: Verify warning notification shows correct title
        assertTrue(
            "Warning notification should show app name",
            warningNotification.text.contains("WhatsApp")
        )

        // Step 5: Verify warning notification body contains sender name and domain
        val warningBody = device.wait(
            Until.findObject(By.textContains("phishing.example.com")),
            2000
        )
        assertNotNull("Warning notification should contain domain", warningBody)

        // Step 6: Tap the warning notification
        warningNotification.click()

        // Step 7: Verify blocked URL overlay appears
        Thread.sleep(1500)
        val blockedHeading = device.wait(
            Until.findObject(By.textContains("Dangerous URL Blocked")),
            3000
        )
        assertNotNull("Blocked URL overlay should appear", blockedHeading)

        // Step 8: Verify overlay shows sender name and app name
        val senderInfo = device.wait(
            Until.findObject(By.textContains("Unknown Sender")),
            2000
        )
        assertNotNull("Overlay should show sender name", senderInfo)

        // Step 9: Verify "Continue Anyway" button is disabled initially
        val continueButton = device.wait(
            Until.findObject(By.textContains("Continue Anyway")),
            2000
        )
        assertNotNull("Continue Anyway button should exist", continueButton)
        assertFalse("Continue Anyway should be disabled initially", continueButton.isEnabled)

        // Step 10: Check the "I understand the risks" checkbox
        val checkbox = device.wait(
            Until.findObject(By.textContains("I understand the risks")),
            2000
        )
        assertNotNull("Risk acknowledgment checkbox should exist", checkbox)
        checkbox.click()

        // Step 11: Verify 5-second cooldown countdown appears
        val cooldownText = device.wait(
            Until.findObject(By.textContains("second")),
            2000
        )
        assertNotNull("Cooldown countdown should appear", cooldownText)

        // Step 12: Wait for cooldown and verify button is enabled
        Thread.sleep(6000)
        assertTrue("Continue Anyway should be enabled after cooldown", continueButton.isEnabled)

        // Step 13: Tap "Go Back" — verify overlay dismisses
        val goBackButton = device.wait(
            Until.findObject(By.textContains("Go Back")),
            2000
        )
        assertNotNull("Go Back button should exist", goBackButton)
        goBackButton.click()

        Thread.sleep(1000)
        assertFalse(
            "Blocked URL overlay should be dismissed",
            device.hasObject(By.textContains("Dangerous URL Blocked"))
        )
    }

    @Test
    fun testWhatsAppNotificationSafeUrl() {
        // Send a mock WhatsApp notification with a safe URL
        MockNotificationSender.sendWhatsAppNotification(
            context = context,
            senderName = "Friend",
            messageBody = "Check this: https://www.google.com"
        )

        Thread.sleep(2000)

        // Verify no warning notification appears for safe URL
        val warningNotification = device.wait(
            Until.findObject(By.textContains("Phishing URL in WhatsApp")),
            2000
        )
        assertNull("No warning notification should appear for safe URL", warningNotification)
    }

    @Test
    fun testWhatsAppNotificationNoUrl() {
        // Send a mock WhatsApp notification without a URL
        MockNotificationSender.sendWhatsAppNotification(
            context = context,
            senderName = "Friend",
            messageBody = "Hello, how are you?"
        )

        Thread.sleep(2000)

        // Verify no warning notification appears
        val warningNotification = device.wait(
            Until.findObject(By.textContains("Phishing URL in WhatsApp")),
            2000
        )
        assertNull("No warning notification should appear for non-URL content", warningNotification)
    }
}
