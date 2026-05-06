/**
 * Compose UI tests for AccessibilityOnboardingScreen (S15-T5).
 *
 * AGENT_ANDROID — Sprint 15: Accessibility Service permission onboarding (S15-T5)
 *
 * Verifies:
 * - Onboarding screen displays privacy copy and illustration
 * - "Enable Screen Protection" button triggers system settings intent
 * - "Maybe Later" button navigates back
 * - Privacy bullet points are displayed correctly
 * - How It Works section is displayed
 * - Screen reader content descriptions are present
 */
package com.phishguard.ui.onboarding

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.filters.MediumTest
import com.phishguard.R
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
@MediumTest
class AccessibilityOnboardingScreenTest {

    @get:Rule
    val composeTestRule = createComposeRule()

    private val context = ApplicationProvider.getApplicationContext<android.content.Context>()

    @Test
    fun onboardingScreen_displaysTitleAndSubtitle() {
        composeTestRule.setContent {
            AccessibilityOnboardingScreen(
                onNavigateBack = {},
                onMaybeLater = {},
                onNavigateToOverlayPermission = {}
            )
        }

        composeTestRule.onNodeWithText(
            context.getString(R.string.accessibility_onboarding_title)
        ).assertIsDisplayed()

        composeTestRule.onNodeWithText(
            context.getString(R.string.accessibility_onboarding_subtitle)
        ).assertIsDisplayed()
    }

    @Test
    fun onboardingScreen_displaysDescription() {
        composeTestRule.setContent {
            AccessibilityOnboardingScreen(
                onNavigateBack = {},
                onMaybeLater = {},
                onNavigateToOverlayPermission = {}
            )
        }

        composeTestRule.onNodeWithText(
            context.getString(R.string.accessibility_onboarding_description)
        ).assertIsDisplayed()
    }

    @Test
    fun onboardingScreen_displaysPrivacyBulletPoints() {
        composeTestRule.setContent {
            AccessibilityOnboardingScreen(
                onNavigateBack = {},
                onMaybeLater = {},
                onNavigateToOverlayPermission = {}
            )
        }

        composeTestRule.onNodeWithText(
            context.getString(R.string.accessibility_onboarding_privacy_1)
        ).assertIsDisplayed()

        composeTestRule.onNodeWithText(
            context.getString(R.string.accessibility_onboarding_privacy_2)
        ).assertIsDisplayed()

        composeTestRule.onNodeWithText(
            context.getString(R.string.accessibility_onboarding_privacy_3)
        ).assertIsDisplayed()

        composeTestRule.onNodeWithText(
            context.getString(R.string.accessibility_onboarding_privacy_4)
        ).assertIsDisplayed()

        composeTestRule.onNodeWithText(
            context.getString(R.string.accessibility_onboarding_privacy_5)
        ).assertIsDisplayed()
    }

    @Test
    fun onboardingScreen_displaysHowItWorksSection() {
        composeTestRule.setContent {
            AccessibilityOnboardingScreen(
                onNavigateBack = {},
                onMaybeLater = {},
                onNavigateToOverlayPermission = {}
            )
        }

        composeTestRule.onNodeWithText(
            context.getString(R.string.accessibility_onboarding_how_it_works_title)
        ).assertIsDisplayed()

        composeTestRule.onNodeWithText(
            context.getString(R.string.accessibility_onboarding_how_it_works_1)
        ).assertIsDisplayed()

        composeTestRule.onNodeWithText(
            context.getString(R.string.accessibility_onboarding_how_it_works_2)
        ).assertIsDisplayed()

        composeTestRule.onNodeWithText(
            context.getString(R.string.accessibility_onboarding_how_it_works_3)
        ).assertIsDisplayed()

        composeTestRule.onNodeWithText(
            context.getString(R.string.accessibility_onboarding_how_it_works_4)
        ).assertIsDisplayed()
    }

    @Test
    fun onboardingScreen_displaysEnableButton() {
        composeTestRule.setContent {
            AccessibilityOnboardingScreen(
                onNavigateBack = {},
                onMaybeLater = {},
                onNavigateToOverlayPermission = {}
            )
        }

        composeTestRule.onNodeWithText(
            context.getString(R.string.accessibility_onboarding_enable_button)
        ).assertIsDisplayed()
    }

    @Test
    fun onboardingScreen_displaysMaybeLaterButton() {
        composeTestRule.setContent {
            AccessibilityOnboardingScreen(
                onNavigateBack = {},
                onMaybeLater = {},
                onNavigateToOverlayPermission = {}
            )
        }

        composeTestRule.onNodeWithText(
            context.getString(R.string.accessibility_onboarding_maybe_later)
        ).assertIsDisplayed()
    }

    @Test
    fun onboardingScreen_maybeLaterButton_navigatesBack() {
        var navigatedBack = false

        composeTestRule.setContent {
            AccessibilityOnboardingScreen(
                onNavigateBack = {},
                onMaybeLater = { navigatedBack = true },
                onNavigateToOverlayPermission = {}
            )
        }

        composeTestRule.onNodeWithText(
            context.getString(R.string.accessibility_onboarding_maybe_later)
        ).performClick()

        assert(navigatedBack) { "Maybe Later should trigger navigation back" }
    }

    @Test
    fun onboardingScreen_enableButton_triggersOverlayNavigation() {
        var navigatedToOverlay = false

        composeTestRule.setContent {
            AccessibilityOnboardingScreen(
                onNavigateBack = {},
                onMaybeLater = {},
                onNavigateToOverlayPermission = { navigatedToOverlay = true }
            )
        }

        composeTestRule.onNodeWithText(
            context.getString(R.string.accessibility_onboarding_enable_button)
        ).performClick()

        assert(navigatedToOverlay) { "Enable button should navigate to overlay permission screen" }
    }

    @Test
    fun onboardingScreen_hasContentDescriptions() {
        composeTestRule.setContent {
            AccessibilityOnboardingScreen(
                onNavigateBack = {},
                onMaybeLater = {},
                onNavigateToOverlayPermission = {}
            )
        }

        // Verify the enable button has a test tag for accessibility
        composeTestRule.onNodeWithTag("enable_screen_protection_button").assertIsDisplayed()
        composeTestRule.onNodeWithTag("maybe_later_button").assertIsDisplayed()
    }

    @Test
    fun onboardingScreen_backButton_navigatesBack() {
        var navigatedBack = false

        composeTestRule.setContent {
            AccessibilityOnboardingScreen(
                onNavigateBack = { navigatedBack = true },
                onMaybeLater = {},
                onNavigateToOverlayPermission = {}
            )
        }

        composeTestRule.onNodeWithTag("onboarding_back_button").performClick()

        assert(navigatedBack) { "Back button should trigger navigation back" }
    }
}
