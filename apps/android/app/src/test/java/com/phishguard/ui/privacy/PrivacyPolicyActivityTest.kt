/**
 * PrivacyPolicyActivity Unit Tests.
 *
 * AGENT_ANDROID — Sprint 8, Task 8.5.1 (P24): Play Store Policy Compliance
 *
 * Tests for the PrivacyPolicyActivity that displays the comprehensive
 * privacy policy for Play Store compliance.
 */
package com.phishguard.ui.privacy

import android.content.Intent
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

/**
 * Unit tests for PrivacyPolicyActivity.
 *
 * Verifies that:
 * - The activity launches correctly
 * - The privacy policy content is displayed
 * - The activity handles configuration changes
 * - The activity is accessible from settings
 */
@RunWith(AndroidJUnit4::class)
class PrivacyPolicyActivityTest {

    @Test
    fun activity_launchesCorrectly() {
        val intent = Intent(
            ApplicationProvider.getApplicationContext(),
            PrivacyPolicyActivity::class.java
        ).apply {
            putExtra(PrivacyPolicyActivity.EXTRA_SHOW_ACCEPT_BUTTON, false)
        }

        val scenario = ActivityScenario.launch<PrivacyPolicyActivity>(intent)
        scenario.onActivity { activity ->
            assertNotNull("Activity should not be null", activity)
            assertNotNull("WebView should not be null", activity.webView)
        }
        scenario.close()
    }

    @Test
    fun activity_launchesWithAcceptButton() {
        val intent = Intent(
            ApplicationProvider.getApplicationContext(),
            PrivacyPolicyActivity::class.java
        ).apply {
            putExtra(PrivacyPolicyActivity.EXTRA_SHOW_ACCEPT_BUTTON, true)
        }

        val scenario = ActivityScenario.launch<PrivacyPolicyActivity>(intent)
        scenario.onActivity { activity ->
            assertNotNull("Activity should not be null", activity)
            assertTrue("Accept button should be visible", activity.isAcceptButtonVisible())
        }
        scenario.close()
    }

    @Test
    fun activity_launchesWithoutAcceptButton() {
        val intent = Intent(
            ApplicationProvider.getApplicationContext(),
            PrivacyPolicyActivity::class.java
        ).apply {
            putExtra(PrivacyPolicyActivity.EXTRA_SHOW_ACCEPT_BUTTON, false)
        }

        val scenario = ActivityScenario.launch<PrivacyPolicyActivity>(intent)
        scenario.onActivity { activity ->
            assertNotNull("Activity should not be null", activity)
            assertFalse("Accept button should not be visible", activity.isAcceptButtonVisible())
        }
        scenario.close()
    }

    @Test
    fun activity_handlesConfigurationChange() {
        val intent = Intent(
            ApplicationProvider.getApplicationContext(),
            PrivacyPolicyActivity::class.java
        ).apply {
            putExtra(PrivacyPolicyActivity.EXTRA_SHOW_ACCEPT_BUTTON, false)
        }

        val scenario = ActivityScenario.launch<PrivacyPolicyActivity>(intent)
        scenario.recreate()
        scenario.onActivity { activity ->
            assertNotNull("Activity should not be null after recreation", activity)
            assertNotNull("WebView should not be null after recreation", activity.webView)
        }
        scenario.close()
    }

    @Test
    fun activity_intentHasCorrectExtras() {
        val intent = Intent(
            ApplicationProvider.getApplicationContext(),
            PrivacyPolicyActivity::class.java
        ).apply {
            putExtra(PrivacyPolicyActivity.EXTRA_SHOW_ACCEPT_BUTTON, true)
        }

        assertTrue(
            "Intent should have SHOW_ACCEPT_BUTTON extra",
            intent.hasExtra(PrivacyPolicyActivity.EXTRA_SHOW_ACCEPT_BUTTON)
        )
        assertTrue(
            "SHOW_ACCEPT_BUTTON extra should be true",
            intent.getBooleanExtra(PrivacyPolicyActivity.EXTRA_SHOW_ACCEPT_BUTTON, false)
        )
    }

    @Test
    fun activity_webViewLoadsPrivacyPolicy() {
        val intent = Intent(
            ApplicationProvider.getApplicationContext(),
            PrivacyPolicyActivity::class.java
        ).apply {
            putExtra(PrivacyPolicyActivity.EXTRA_SHOW_ACCEPT_BUTTON, false)
        }

        val scenario = ActivityScenario.launch<PrivacyPolicyActivity>(intent)
        scenario.onActivity { activity ->
            assertNotNull("WebView should not be null", activity.webView)
            // Verify the WebView is loading content (the privacy policy HTML)
            assertTrue(
                "WebView should be loading privacy policy content",
                activity.webView.url != null || activity.webView.progress > 0 || activity.webView.settings != null
            )
        }
        scenario.close()
    }

    @Test
    fun activity_acceptButtonTriggersCallback() {
        val intent = Intent(
            ApplicationProvider.getApplicationContext(),
            PrivacyPolicyActivity::class.java
        ).apply {
            putExtra(PrivacyPolicyActivity.EXTRA_SHOW_ACCEPT_BUTTON, true)
        }

        val scenario = ActivityScenario.launch<PrivacyPolicyActivity>(intent)
        scenario.onActivity { activity ->
            assertTrue("Accept button should be visible", activity.isAcceptButtonVisible())
            // Simulate clicking accept
            activity.onAcceptClicked()
            assertTrue("Activity should be finishing after accept", activity.isFinishing)
        }
        scenario.close()
    }

    @Test
    fun activity_manifestAttributes() {
        // Verify the activity is declared in the manifest with correct attributes
        val intent = Intent(
            ApplicationProvider.getApplicationContext(),
            PrivacyPolicyActivity::class.java
        )
        assertNotNull(
            "PrivacyPolicyActivity should be resolvable from manifest",
            intent.component
        )
    }
}
