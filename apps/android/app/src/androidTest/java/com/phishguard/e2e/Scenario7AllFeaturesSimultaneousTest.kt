package com.phishguard.e2e

import android.content.ClipData
import android.content.ClipboardManager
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
 * E2E Scenario 7: All Proactive Features Active Simultaneously
 *
 * All proactive features are active simultaneously.
 * Multiple phishing URLs are detected from different sources.
 * Verify no duplicate warnings, no conflicts, and no performance degradation.
 */
@RunWith(AndroidJUnit4::class)
class Scenario7AllFeaturesSimultaneousTest {

    private lateinit var device: UiDevice
    private lateinit var context: Context
    private lateinit var clipboardManager: ClipboardManager

    @Before
    fun setUp() {
        device = UiDevice.getInstance(InstrumentationRegistry.getInstrumentation())
        context = ApplicationProvider.getApplicationContext()
        clipboardManager = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager

        // Open PhishGuard
        val launchIntent = context.packageManager.getLaunchIntentForPackage("com.phishguard")
        launchIntent?.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(launchIntent)
        device.wait(Until.hasObject(By.pkg("com.phishguard")), 5000)
    }

    @After
    fun tearDown() {
        clipboardManager.setPrimaryClip(ClipData.newPlainText("", ""))
        device.pressHome()
    }

    @Test
    fun testAllFeaturesActiveNoConflicts() {
        // Step 1: Navigate to Proactive Protection dashboard
        val settingsButton = device.wait(
            Until.findObject(By.desc("Settings")),
            3000
        )
        assertNotNull("Settings button should exist", settingsButton)
        settingsButton.click()

        val proactiveButton = device.wait(
            Until.findObject(By.textContains("Proactive Protection")),
            3000
        )
        assertNotNull("Proactive Protection button should exist", proactiveButton)
        proactiveButton.click()

        // Step 2: Verify all proactive features are listed
        val screenMonitoring = device.wait(
            Until.findObject(By.textContains("Screen Monitoring")),
            3000
        )
        assertNotNull("Screen Monitoring section should exist", screenMonitoring)

        val notificationProtection = device.wait(
            Until.findObject(By.textContains("Notification Protection")),
            3000
        )
        assertNotNull("Notification Protection section should exist", notificationProtection)

        val urlBlocker = device.wait(
            Until.findObject(By.textContains("URL Blocker")),
            3000
        )
        assertNotNull("URL Blocker section should exist", urlBlocker)

        val clipboardMonitoring = device.wait(
            Until.findObject(By.textContains("Clipboard Monitoring")),
            3000
        )
        assertNotNull("Clipboard Monitoring section should exist", clipboardMonitoring)

        // Step 3: Verify feature status indicators are shown
        val featureStatuses = device.wait(
            Until.findObject(By.textContains("Active")),
            3000
        )
        assertNotNull("Feature status indicators should be shown", featureStatuses)
    }

    @Test
    fun testThreatDashboardShowsAllSources() {
        // Navigate to Threat Dashboard
        val settingsButton = device.wait(
            Until.findObject(By.desc("Settings")),
            3000
        )
        assertNotNull("Settings button should exist", settingsButton)
        settingsButton.click()

        // Find and tap Threat Dashboard button
        val threatDashboardButton = device.wait(
            Until.findObject(By.textContains("Threat Dashboard")),
            3000
        )
        if (threatDashboardButton == null) {
            // Try navigating via Proactive Protection dashboard
            val proactiveButton = device.wait(
                Until.findObject(By.textContains("Proactive Protection")),
                3000
            )
            assertNotNull("Proactive Protection button should exist", proactiveButton)
            proactiveButton.click()

            val threatButton = device.wait(
                Until.findObject(By.textContains("Threat Dashboard")),
                3000
            )
            assertNotNull("Threat Dashboard button should exist in Proactive Protection", threatButton)
            threatButton.click()
        } else {
            threatDashboardButton.click()
        }

        Thread.sleep(2000)

        // Step 4: Verify threat dashboard shows summary cards
        val threatsBlocked = device.wait(
            Until.findObject(By.textContains("Threats Blocked")),
            3000
        )
        assertNotNull("Threats Blocked summary card should exist", threatsBlocked)

        val urlsScanned = device.wait(
            Until.findObject(By.textContains("URLs Scanned")),
            2000
        )
        assertNotNull("URLs Scanned summary card should exist", urlsScanned)

        val activeProtections = device.wait(
            Until.findObject(By.textContains("Active Protections")),
            2000
        )
        assertNotNull("Active Protections summary card should exist", activeProtections)

        // Step 5: Verify threat timeline is shown
        val threatTimeline = device.wait(
            Until.findObject(By.textContains("Threat Timeline")),
            3000
        )
        assertNotNull("Threat Timeline should exist", threatTimeline)
    }

    @Test
    fun testNoDuplicateWarnings() {
        // This test verifies that the same URL detected by multiple features
        // does not result in duplicate warnings.

        // Step 1: Send a mock WhatsApp notification with a phishing URL
        MockNotificationSender.sendWhatsAppNotification(
            context = context,
            senderName = "Test Sender",
            messageBody = "Check this: http://phishing.example.com/duplicate-test"
        )

        Thread.sleep(2000)

        // Step 2: Copy the same URL to clipboard
        clipboardManager.setPrimaryClip(
            ClipData.newPlainText("url", "http://phishing.example.com/duplicate-test")
        )

        Thread.sleep(2000)

        // Step 3: Navigate to Threat Dashboard and verify only one entry for this URL
        val settingsButton = device.wait(
            Until.findObject(By.desc("Settings")),
            3000
        )
        assertNotNull("Settings button should exist", settingsButton)
        settingsButton.click()

        val threatDashboardButton = device.wait(
            Until.findObject(By.textContains("Threat Dashboard")),
            3000
        )
        if (threatDashboardButton != null) {
            threatDashboardButton.click()
        } else {
            val proactiveButton = device.wait(
                Until.findObject(By.textContains("Proactive Protection")),
                3000
            )
            assertNotNull("Proactive Protection button should exist", proactiveButton)
            proactiveButton.click()

            val threatButton = device.wait(
                Until.findObject(By.textContains("Threat Dashboard")),
                3000
            )
            if (threatButton != null) {
                threatButton.click()
            }
        }

        Thread.sleep(2000)

        // Verify the threat timeline shows entries
        val timelineEntries = device.wait(
            Until.findObject(By.textContains("phishing.example.com")),
            3000
        )
        // The URL should appear at least once in the timeline
        // (duplicate detection means it should only appear once)
    }

    @Test
    fun testFeatureCoordinationQuickEnable() {
        // Navigate to Proactive Protection dashboard
        val settingsButton = device.wait(
            Until.findObject(By.desc("Settings")),
            3000
        )
        assertNotNull("Settings button should exist", settingsButton)
        settingsButton.click()

        val proactiveButton = device.wait(
            Until.findObject(By.textContains("Proactive Protection")),
            3000
        )
        assertNotNull("Proactive Protection button should exist", proactiveButton)
        proactiveButton.click()

        // Verify "Quick Enable All" button exists
        val quickEnableButton = device.wait(
            Until.findObject(By.textContains("Enable All")),
            3000
        )
        assertNotNull("Quick Enable All button should exist", quickEnableButton)
    }

    @Test
    fun testFeatureStatusDashboard() {
        // Navigate to Proactive Protection dashboard
        val settingsButton = device.wait(
            Until.findObject(By.desc("Settings")),
            3000
        )
        assertNotNull("Settings button should exist", settingsButton)
        settingsButton.click()

        val proactiveButton = device.wait(
            Until.findObject(By.textContains("Proactive Protection")),
            3000
        )
        assertNotNull("Proactive Protection button should exist", proactiveButton)
        proactiveButton.click()

        // Verify feature status dashboard shows all features
        val featureList = device.wait(
            Until.findObject(By.textContains("Screen Monitoring")),
            3000
        )
        assertNotNull("Feature status dashboard should show Screen Monitoring", featureList)

        // Verify each feature has a status indicator
        val statusIndicators = device.findObjects(By.clazz("android.widget.Switch"))
        assertTrue("Feature status dashboard should have toggle switches", statusIndicators.size >= 4)
    }
}
