/**
 * Compose UI tests for NotificationOnboardingScreen.
 *
 * AGENT_ANDROID — Sprint 13: Notification permission onboarding (S13-T5)
 *
 * Tests the notification permission onboarding screen:
 * - Privacy copy display
 * - "Enable Protection" button
 * - "Maybe Later" button
 * - Permission granted state
 * - Feature disabled state
 * - How it works cards
 * - Privacy bullet points
 */
package com.phishguard.ui.onboarding

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.filters.MediumTest
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/**
 * Compose UI tests for NotificationOnboardingScreen.
 *
 * S13-T5: Compose UI tests for onboarding flow.
 */
@RunWith(AndroidJUnit4::class)
@MediumTest
class NotificationOnboardingScreenTest {

    @get:Rule
    val composeTestRule = createComposeRule()

    @Before
    fun setUp() {
        // Default setup
    }

    // ── Screen title tests ───────────────────────────────────────────────────

    @Test
    fun `onboardingScreen displays title`() {
        composeTestRule.setContent {
            NotificationOnboardingScreen(
                onNavigateBack = {},
                onMaybeLater = {},
                isPermissionGranted = false
            )
        }
        composeTestRule.onNodeWithText("Notification Protection").assertIsDisplayed()
    }

    @Test
    fun `onboardingScreen displays headline`() {
        composeTestRule.setContent {
            NotificationOnboardingScreen(
                onNavigateBack = {},
                onMaybeLater = {},
                isPermissionGranted = false
            )
        }
        composeTestRule.onNodeWithText("Proactive Notification Protection").assertIsDisplayed()
    }

    // ── Description tests ────────────────────────────────────────────────────

    @Test
    fun `onboardingScreen displays description`() {
        composeTestRule.setContent {
            NotificationOnboardingScreen(
                onNavigateBack = {},
                onMaybeLater = {},
                isPermissionGranted = false
            )
        }
        composeTestRule.onNodeWithText(
            "PhishGuard can automatically scan URLs from incoming notifications and warn you about phishing links before you open them."
        ).assertIsDisplayed()
    }

    // ── How it works section tests ───────────────────────────────────────────

    @Test
    fun `onboardingScreen displays how it works section`() {
        composeTestRule.setContent {
            NotificationOnboardingScreen(
                onNavigateBack = {},
                onMaybeLater = {},
                isPermissionGranted = false
            )
        }
        composeTestRule.onNodeWithText("How It Works").assertIsDisplayed()
    }

    @Test
    fun `onboardingScreen displays URL detection card`() {
        composeTestRule.setContent {
            NotificationOnboardingScreen(
                onNavigateBack = {},
                onMaybeLater = {},
                isPermissionGranted = false
            )
        }
        composeTestRule.onNodeWithText("URL Detection").assertIsDisplayed()
    }

    @Test
    fun `onboardingScreen displays local scanning card`() {
        composeTestRule.setContent {
            NotificationOnboardingScreen(
                onNavigateBack = {},
                onMaybeLater = {},
                isPermissionGranted = false
            )
        }
        composeTestRule.onNodeWithText("Local Scanning").assertIsDisplayed()
    }

    @Test
    fun `onboardingScreen displays warning alerts card`() {
        composeTestRule.setContent {
            NotificationOnboardingScreen(
                onNavigateBack = {},
                onMaybeLater = {},
                isPermissionGranted = false
            )
        }
        composeTestRule.onNodeWithText("Warning Alerts").assertIsDisplayed()
    }

    // ── Privacy section tests ────────────────────────────────────────────────

    @Test
    fun `onboardingScreen displays privacy section`() {
        composeTestRule.setContent {
            NotificationOnboardingScreen(
                onNavigateBack = {},
                onMaybeLater = {},
                isPermissionGranted = false
            )
        }
        composeTestRule.onNodeWithText("Your Privacy Is Protected").assertIsDisplayed()
    }

    @Test
    fun `onboardingScreen displays privacy bullet points`() {
        composeTestRule.setContent {
            NotificationOnboardingScreen(
                onNavigateBack = {},
                onMaybeLater = {},
                isPermissionGranted = false
            )
        }
        composeTestRule.onNodeWithText(
            "We only scan URLs — we never read your messages"
        ).assertIsDisplayed()
        composeTestRule.onNodeWithText(
            "No notification content is stored or sent to any server"
        ).assertIsDisplayed()
        composeTestRule.onNodeWithText(
            "Only the risk decision is saved locally"
        ).assertIsDisplayed()
        composeTestRule.onNodeWithText(
            "You can disable notification scanning at any time"
        ).assertIsDisplayed()
    }

    // ── Action button tests (permission not granted) ─────────────────────────

    @Test
    fun `onboardingScreen displays enable protection button when permission not granted`() {
        composeTestRule.setContent {
            NotificationOnboardingScreen(
                onNavigateBack = {},
                onMaybeLater = {},
                isPermissionGranted = false
            )
        }
        composeTestRule.onNodeWithText("Enable Protection").assertIsDisplayed()
    }

    @Test
    fun `onboardingScreen displays maybe later button when permission not granted`() {
        composeTestRule.setContent {
            NotificationOnboardingScreen(
                onNavigateBack = {},
                onMaybeLater = {},
                isPermissionGranted = false
            )
        }
        composeTestRule.onNodeWithText("Maybe Later").assertIsDisplayed()
    }

    @Test
    fun `onboardingScreen maybe later button is clickable`() {
        composeTestRule.setContent {
            NotificationOnboardingScreen(
                onNavigateBack = {},
                onMaybeLater = {},
                isPermissionGranted = false
            )
        }
        composeTestRule.onNodeWithText("Maybe Later").performClick()
    }

    // ── Permission granted state tests ───────────────────────────────────────

    @Test
    fun `onboardingScreen shows permission granted state`() {
        composeTestRule.setContent {
            NotificationOnboardingScreen(
                onNavigateBack = {},
                onMaybeLater = {},
                isPermissionGranted = true
            )
        }
        composeTestRule.onNodeWithText("Notification access is enabled").assertIsDisplayed()
        composeTestRule.onNodeWithText("Continue").assertIsDisplayed()
    }

    @Test
    fun `onboardingScreen continue button is clickable when permission granted`() {
        composeTestRule.setContent {
            NotificationOnboardingScreen(
                onNavigateBack = {},
                onMaybeLater = {},
                isPermissionGranted = true
            )
        }
        composeTestRule.onNodeWithText("Continue").performClick()
    }

    // ── Feature disabled state tests ─────────────────────────────────────────

    @Test
    fun `onboardingScreen shows feature disabled state when permission not granted`() {
        composeTestRule.setContent {
            NotificationOnboardingScreen(
                onNavigateBack = {},
                onMaybeLater = {},
                isPermissionGranted = false
            )
        }
        composeTestRule.onNodeWithText(
            "Notification scanning is disabled until you grant access."
        ).assertIsDisplayed()
    }

    // ── Go back button tests ─────────────────────────────────────────────────

    @Test
    fun `onboardingScreen displays go back button`() {
        composeTestRule.setContent {
            NotificationOnboardingScreen(
                onNavigateBack = {},
                onMaybeLater = {},
                isPermissionGranted = false
            )
        }
        composeTestRule.onNodeWithContentDescription("Go back").assertIsDisplayed()
    }

    @Test
    fun `onboardingScreen go back button is clickable`() {
        composeTestRule.setContent {
            NotificationOnboardingScreen(
                onNavigateBack = {},
                onMaybeLater = {},
                isPermissionGranted = false
            )
        }
        composeTestRule.onNodeWithContentDescription("Go back").performClick()
    }
}
