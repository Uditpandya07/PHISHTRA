package com.phishguard.e2e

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
 * E2E Scenario 5: Share URL from Browser to PhishGuard
 *
 * User shares a phishing URL from a browser to PhishGuard via the Android share sheet.
 * The share target scanner detects the URL and shows a bottom sheet result.
 */
@RunWith(AndroidJUnit4::class)
class Scenario5ShareTargetTest {

    private lateinit var device: UiDevice
    private lateinit var context: Context

    @Before
    fun setUp() {
        device = UiDevice.getInstance(InstrumentationRegistry.getInstrumentation())
        context = ApplicationProvider.getApplicationContext()
    }

    @After
    fun tearDown() {
        device.pressHome()
    }

    @Test
    fun testShareTargetReceivesUrl() {
        // Simulate sharing a URL to PhishGuard via intent
        val shareIntent = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_TEXT, "http://phishing.example.com/login")
            `package` = "com.phishguard"
        }

        // Launch ShareTargetActivity directly
        shareIntent.component = android.content.ComponentName(
            "com.phishguard",
            "com.phishguard.ui.share.ShareTargetActivity"
        )
        shareIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(shareIntent)

        // Wait for the share target activity to open
        Thread.sleep(2000)

        // Verify the bottom sheet result appears
        val riskBadge = device.wait(
            Until.findObject(By.textContains("Risk")),
            5000
        )
        assertNotNull("Risk level badge should appear in bottom sheet", riskBadge)

        // Verify domain is displayed
        val domain = device.wait(
            Until.findObject(By.textContains("phishing.example.com")),
            3000
        )
        assertNotNull("Domain should be displayed in bottom sheet", domain)

        // Verify action buttons are present
        val viewDetailsButton = device.wait(
            Until.findObject(By.textContains("View Details")),
            3000
        )
        assertNotNull("View Details button should exist", viewDetailsButton)

        val allowDomainButton = device.wait(
            Until.findObject(By.textContains("Allow Domain")),
            2000
        )
        assertNotNull("Allow Domain button should exist", allowDomainButton)

        val blockDomainButton = device.wait(
            Until.findObject(By.textContains("Block Domain")),
            2000
        )
        assertNotNull("Block Domain button should exist", blockDomainButton)
    }

    @Test
    fun testShareTargetViewDetails() {
        // Share a URL
        val shareIntent = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_TEXT, "http://phishing.example.com/login")
            `package` = "com.phishguard"
        }
        shareIntent.component = android.content.ComponentName(
            "com.phishguard",
            "com.phishguard.ui.share.ShareTargetActivity"
        )
        shareIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(shareIntent)

        Thread.sleep(2000)

        // Tap "View Details"
        val viewDetailsButton = device.wait(
            Until.findObject(By.textContains("View Details")),
            3000
        )
        assertNotNull("View Details button should exist", viewDetailsButton)
        viewDetailsButton.click()

        // Verify ResultScreen opens
        Thread.sleep(1500)
        val resultScreen = device.wait(
            Until.findObject(By.textContains("Scan Result")),
            3000
        )
        assertNotNull("ResultScreen should open after tapping View Details", resultScreen)
    }

    @Test
    fun testShareTargetAllowDomain() {
        // Share a URL
        val shareIntent = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_TEXT, "http://phishing.example.com/login")
            `package` = "com.phishguard"
        }
        shareIntent.component = android.content.ComponentName(
            "com.phishguard",
            "com.phishguard.ui.share.ShareTargetActivity"
        )
        shareIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(shareIntent)

        Thread.sleep(2000)

        // Tap "Allow Domain"
        val allowDomainButton = device.wait(
            Until.findObject(By.textContains("Allow Domain")),
            3000
        )
        assertNotNull("Allow Domain button should exist", allowDomainButton)
        allowDomainButton.click()

        // Verify domain is added to allowlist (navigate to allowlist to check)
        Thread.sleep(1000)

        // Navigate to Settings -> Allowlist/Blocklist
        val settingsButton = device.wait(
            Until.findObject(By.desc("Settings")),
            3000
        )
        if (settingsButton != null) {
            settingsButton.click()

            val allowBlockButton = device.wait(
                Until.findObject(By.textContains("Allowlist")),
                3000
            )
            if (allowBlockButton != null) {
                allowBlockButton.click()

                // Verify the domain appears in allowlist
                val allowedDomain = device.wait(
                    Until.findObject(By.textContains("phishing.example.com")),
                    3000
                )
                assertNotNull("Allowed domain should appear in allowlist", allowedDomain)
            }
        }
    }

    @Test
    fun testShareTargetNoUrlInText() {
        // Share text without a URL
        val shareIntent = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_TEXT, "Check this out!")
            `package` = "com.phishguard"
        }
        shareIntent.component = android.content.ComponentName(
            "com.phishguard",
            "com.phishguard.ui.share.ShareTargetActivity"
        )
        shareIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(shareIntent)

        Thread.sleep(2000)

        // Verify error message is shown
        val errorMessage = device.wait(
            Until.findObject(By.textContains("No URL found")),
            3000
        )
        assertNotNull("Error message should appear for non-URL text", errorMessage)
    }

    @Test
    fun testShareTargetDismissBottomSheet() {
        // Share a URL
        val shareIntent = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_TEXT, "http://phishing.example.com/login")
            `package` = "com.phishguard"
        }
        shareIntent.component = android.content.ComponentName(
            "com.phishguard",
            "com.phishguard.ui.share.ShareTargetActivity"
        )
        shareIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(shareIntent)

        Thread.sleep(2000)

        // Dismiss the bottom sheet by pressing back
        device.pressBack()

        Thread.sleep(1000)

        // Verify the bottom sheet is dismissed
        val riskBadge = device.wait(
            Until.findObject(By.textContains("Risk")),
            1000
        )
        assertNull("Bottom sheet should be dismissed", riskBadge)
    }
}
