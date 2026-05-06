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
 * E2E Scenario 4: Clipboard Copy of Phishing URL
 *
 * User copies a phishing URL from any app.
 * The clipboard monitor detects the URL, scans it, and shows a warning notification.
 */
@RunWith(AndroidJUnit4::class)
class Scenario4ClipboardMonitoringTest {

    private lateinit var device: UiDevice
    private lateinit var context: Context
    private lateinit var clipboardManager: ClipboardManager

    @Before
    fun setUp() {
        device = UiDevice.getInstance(InstrumentationRegistry.getInstrumentation())
        context = ApplicationProvider.getApplicationContext()
        clipboardManager = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager

        // Open PhishGuard and enable clipboard monitoring
        val launchIntent = context.packageManager.getLaunchIntentForPackage("com.phishguard")
        launchIntent?.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(launchIntent)
        device.wait(Until.hasObject(By.pkg("com.phishguard")), 5000)
    }

    @After
    fun tearDown() {
        // Clear clipboard
        clipboardManager.setPrimaryClip(ClipData.newPlainText("", ""))
        device.pressHome()
    }

    @Test
    fun testClipboardMonitoringEnabled() {
        // Step 1: Navigate to Settings
        val settingsButton = device.wait(
            Until.findObject(By.desc("Settings")),
            3000
        )
        assertNotNull("Settings button should exist", settingsButton)
        settingsButton.click()

        // Step 2: Find clipboard monitoring toggle
        val clipboardToggle = device.wait(
            Until.findObject(By.textContains("Clipboard Monitoring")),
            3000
        )
        assertNotNull("Clipboard Monitoring toggle should exist", clipboardToggle)

        // Step 3: Verify clipboard monitoring toggle is present with privacy note
        val privacyNote = device.wait(
            Until.findObject(By.textContains("scanned locally")),
            3000
        )
        assertNotNull("Privacy note should be visible near clipboard toggle", privacyNote)
    }

    @Test
    fun testClipboardMonitoringToggle() {
        // Navigate to Settings
        val settingsButton = device.wait(
            Until.findObject(By.desc("Settings")),
            3000
        )
        assertNotNull("Settings button should exist", settingsButton)
        settingsButton.click()

        // Find clipboard monitoring toggle switch
        val clipboardToggleSwitch = device.wait(
            Until.findObject(By.clazz("android.widget.Switch")),
            3000
        )
        assertNotNull("Clipboard monitoring toggle switch should exist", clipboardToggleSwitch)

        // Toggle clipboard monitoring on
        if (!clipboardToggleSwitch.isChecked) {
            clipboardToggleSwitch.click()
        }

        // Verify toggle is now checked
        assertTrue("Clipboard monitoring should be enabled", clipboardToggleSwitch.isChecked)

        // Toggle clipboard monitoring off
        clipboardToggleSwitch.click()
        assertFalse("Clipboard monitoring should be disabled", clipboardToggleSwitch.isChecked)
    }

    @Test
    fun testClipboardPhishingUrlDetection() {
        // Enable clipboard monitoring first
        val settingsButton = device.wait(
            Until.findObject(By.desc("Settings")),
            3000
        )
        assertNotNull("Settings button should exist", settingsButton)
        settingsButton.click()

        val clipboardToggleSwitch = device.wait(
            Until.findObject(By.clazz("android.widget.Switch")),
            3000
        )
        assertNotNull("Clipboard monitoring toggle switch should exist", clipboardToggleSwitch)
        if (!clipboardToggleSwitch.isChecked) {
            clipboardToggleSwitch.click()
        }

        // Step 1: Copy a phishing URL to the clipboard
        clipboardManager.setPrimaryClip(
            ClipData.newPlainText("url", "http://phishing.example.com/login")
        )

        // Step 2: Wait for clipboard monitor to process
        Thread.sleep(2000)

        // Step 3: Verify warning notification appears (for HIGH/CRITICAL risk)
        val warningNotification = device.wait(
            Until.findObject(By.textContains("Dangerous URL copied")),
            5000
        )
        assertNotNull("Warning notification should appear for phishing URL", warningNotification)
    }

    @Test
    fun testClipboardSafeUrlNoNotification() {
        // Enable clipboard monitoring
        val settingsButton = device.wait(
            Until.findObject(By.desc("Settings")),
            3000
        )
        assertNotNull("Settings button should exist", settingsButton)
        settingsButton.click()

        val clipboardToggleSwitch = device.wait(
            Until.findObject(By.clazz("android.widget.Switch")),
            3000
        )
        if (clipboardToggleSwitch != null && !clipboardToggleSwitch.isChecked) {
            clipboardToggleSwitch.click()
        }

        // Copy a safe URL
        clipboardManager.setPrimaryClip(
            ClipData.newPlainText("url", "https://www.google.com")
        )

        Thread.sleep(2000)

        // Verify no warning notification appears for safe URL
        val warningNotification = device.wait(
            Until.findObject(By.textContains("Dangerous URL copied")),
            2000
        )
        assertNull("No warning notification should appear for safe URL", warningNotification)
    }

    @Test
    fun testClipboardNonUrlContentIgnored() {
        // Enable clipboard monitoring
        val settingsButton = device.wait(
            Until.findObject(By.desc("Settings")),
            3000
        )
        assertNotNull("Settings button should exist", settingsButton)
        settingsButton.click()

        val clipboardToggleSwitch = device.wait(
            Until.findObject(By.clazz("android.widget.Switch")),
            3000
        )
        if (clipboardToggleSwitch != null && !clipboardToggleSwitch.isChecked) {
            clipboardToggleSwitch.click()
        }

        // Copy non-URL text
        clipboardManager.setPrimaryClip(
            ClipData.newPlainText("text", "Hello world")
        )

        Thread.sleep(2000)

        // Verify no notification appears
        val warningNotification = device.wait(
            Until.findObject(By.textContains("Dangerous URL copied")),
            2000
        )
        assertNull("No notification should appear for non-URL content", warningNotification)
    }
}
