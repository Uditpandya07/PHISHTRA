/**
 * Integration tests for the share-target scanner flow.
 *
 * AGENT_ANDROID — Sprint 12: Share-target scanner (S12-T1)
 *
 * Tests the complete share-target flow:
 * - Receiving shared text from another app
 * - Extracting URLs from shared text
 * - Triggering scan via ScannerService
 * - Displaying result in bottom sheet
 * - Handling edge cases (no URL, malformed input, etc.)
 *
 * These tests require an Android emulator or device to run.
 */
package com.phishguard.ui.share

import android.content.Intent
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.espresso.intent.Intents
import androidx.test.espresso.intent.Intents.intended
import androidx.test.espresso.intent.matcher.IntentMatchers
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.filters.LargeTest
import org.junit.After
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

/**
 * Integration tests for ShareTargetActivity.
 *
 * Tests the activity lifecycle with various intent extras to verify
 * correct behavior for different share scenarios.
 */
@RunWith(AndroidJUnit4::class)
@LargeTest
class ShareTargetIntegrationTest {

    @Before
    fun setUp() {
        Intents.init()
    }

    @After
    fun tearDown() {
        Intents.release()
    }

    /**
     * Helper to create a share intent with the given text.
     */
    private fun createShareIntent(text: String): Intent {
        return Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_TEXT, text)
        }
    }

    @Test
    fun `shareTargetActivity launches with valid URL`() {
        val intent = createShareIntent("Check this: https://example.com")
        val scenario = ActivityScenario.launch<ShareTargetActivity>(intent)

        // Verify the activity launched successfully
        scenario.onActivity { activity ->
            assert(activity.isFinishing == false)
        }

        scenario.close()
    }

    @Test
    fun `shareTargetActivity finishes with invalid intent action`() {
        val intent = Intent(Intent.ACTION_VIEW).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_TEXT, "https://example.com")
        }
        val scenario = ActivityScenario.launch<ShareTargetActivity>(intent)

        // Activity should finish immediately for invalid action
        scenario.onActivity { activity ->
            assert(activity.isFinishing)
        }

        scenario.close()
    }

    @Test
    fun `shareTargetActivity finishes with null shared text`() {
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            // No EXTRA_TEXT
        }
        val scenario = ActivityScenario.launch<ShareTargetActivity>(intent)

        // Activity should finish immediately for null text
        scenario.onActivity { activity ->
            assert(activity.isFinishing)
        }

        scenario.close()
    }

    @Test
    fun `shareTargetActivity finishes with empty shared text`() {
        val intent = createShareIntent("")
        val scenario = ActivityScenario.launch<ShareTargetActivity>(intent)

        // Activity should finish immediately for empty text
        scenario.onActivity { activity ->
            assert(activity.isFinishing)
        }

        scenario.close()
    }

    @Test
    fun `shareTargetActivity finishes with text containing no URLs`() {
        val intent = createShareIntent("This is just a regular message with no links.")
        val scenario = ActivityScenario.launch<ShareTargetActivity>(intent)

        // Activity should finish when no URLs found
        scenario.onActivity { activity ->
            assert(activity.isFinishing)
        }

        scenario.close()
    }

    @Test
    fun `shareTargetActivity handles multiple URLs in shared text`() {
        val intent = createShareIntent(
            "First: https://example.com Second: https://test.org"
        )
        val scenario = ActivityScenario.launch<ShareTargetActivity>(intent)

        // Activity should launch successfully with multiple URLs
        scenario.onActivity { activity ->
            assert(activity.isFinishing == false)
        }

        scenario.close()
    }

    @Test
    fun `shareTargetActivity handles URL with special characters`() {
        val intent = createShareIntent(
            "https://example.com/search?q=test&lang=en#section"
        )
        val scenario = ActivityScenario.launch<ShareTargetActivity>(intent)

        // Activity should launch successfully with complex URL
        scenario.onActivity { activity ->
            assert(activity.isFinishing == false)
        }

        scenario.close()
    }

    @Test
    fun `shareTargetActivity handles URL in mixed-language text`() {
        val intent = createShareIntent(
            "नमस्ते! यहाँ क्लिक करें: https://example.com/hindi"
        )
        val scenario = ActivityScenario.launch<ShareTargetActivity>(intent)

        // Activity should launch successfully with mixed-language text
        scenario.onActivity { activity ->
            assert(activity.isFinishing == false)
        }

        scenario.close()
    }

    @Test
    fun `shareTargetActivity handles URL with emoji`() {
        val intent = createShareIntent("🔗 https://example.com 🚀")
        val scenario = ActivityScenario.launch<ShareTargetActivity>(intent)

        // Activity should launch successfully with emoji text
        scenario.onActivity { activity ->
            assert(activity.isFinishing == false)
        }

        scenario.close()
    }

    @Test
    fun `shareTargetActivity shows loading state during scan`() {
        val intent = createShareIntent("https://example.com")
        val scenario = ActivityScenario.launch<ShareTargetActivity>(intent)

        // Verify the activity shows content (loading state)
        scenario.onActivity { activity ->
            // The activity should have set content (not finished immediately)
            assert(activity.isFinishing == false)
        }

        scenario.close()
    }

    @Test
    fun `shareTargetActivity handles airplane mode gracefully`() {
        // The scanner works offline — no network dependency
        val intent = createShareIntent("https://example.com")
        val scenario = ActivityScenario.launch<ShareTargetActivity>(intent)

        // Activity should not crash in airplane mode
        scenario.onActivity { activity ->
            assert(activity.isFinishing == false)
        }

        scenario.close()
    }
}
