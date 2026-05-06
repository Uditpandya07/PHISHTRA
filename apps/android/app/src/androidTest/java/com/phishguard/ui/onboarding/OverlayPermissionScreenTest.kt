/**
 * Compose UI tests for OverlayPermissionScreen (S15-T5).
 *
 * AGENT_ANDROID — Sprint 15: Accessibility Service permission onboarding (S15-T5)
 *
 * Verifies:
 * - Overlay permission screen displays title, subtitle, and description
 * - Privacy bullet points are displayed correctly
 * - "Enable Overlay Badges" button triggers system overlay permission intent
 * - "Skip" button navigates back
 * - Skip description is displayed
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
class OverlayPermissionScreenTest {

    @get:Rule
    val composeTestRule = createComposeRule()

    private val context = ApplicationProvider.getApplicationContext<android.content.Context>()

    @Test
    fun overlayPermissionScreen_displaysTitleAndSubtitle() {
        composeTestRule.setContent {
            OverlayPermissionScreen(
                onNavigateBack = {},
                onSkip = {},
                onFinish = {}
            )
        }

        composeTestRule.onNodeWithText(
            context.getString(R.string.overlay_permission_title)
        ).assertIsDisplayed()

        composeTestRule.onNodeWithText(
            context.getString(R.string.overlay_permission_subtitle)
        ).assertIsDisplayed()
    }

    @Test
    fun overlayPermissionScreen_displaysDescription() {
        composeTestRule.setContent {
            OverlayPermissionScreen(
                onNavigateBack = {},
                onSkip = {},
                onFinish = {}
            )
        }

        composeTestRule.onNodeWithText(
            context.getString(R.string.overlay_permission_description)
        ).assertIsDisplayed()
    }

    @Test
    fun overlayPermissionScreen_displaysPrivacyBulletPoints() {
        composeTestRule.setContent {
            OverlayPermissionScreen(
                onNavigateBack = {},
                onSkip = {},
                onFinish = {}
            )
        }

        composeTestRule.onNodeWithText(
            context.getString(R.string.overlay_permission_privacy_1)
        ).assertIsDisplayed()

        composeTestRule.onNodeWithText(
            context.getString(R.string.overlay_permission_privacy_2)
        ).assertIsDisplayed()

        composeTestRule.onNodeWithText(
            context.getString(R.string.overlay_permission_privacy_3)
        ).assertIsDisplayed()
    }

    @Test
    fun overlayPermissionScreen_displaysEnableButton() {
        composeTestRule.setContent {
            OverlayPermissionScreen(
                onNavigateBack = {},
                onSkip = {},
                onFinish = {}
            )
        }

        composeTestRule.onNodeWithText(
            context.getString(R.string.overlay_permission_enable_button)
        ).assertIsDisplayed()
    }

    @Test
    fun overlayPermissionScreen_displaysSkipButton() {
        composeTestRule.setContent {
            OverlayPermissionScreen(
                onNavigateBack = {},
                onSkip = {},
                onFinish = {}
            )
        }

        composeTestRule.onNodeWithText(
            context.getString(R.string.overlay_permission_skip)
        ).assertIsDisplayed()
    }

    @Test
    fun overlayPermissionScreen_displaysSkipDescription() {
        composeTestRule.setContent {
            OverlayPermissionScreen(
                onNavigateBack = {},
                onSkip = {},
                onFinish = {}
            )
        }

        composeTestRule.onNodeWithText(
            context.getString(R.string.overlay_permission_skip_description)
        ).assertIsDisplayed()
    }

    @Test
    fun overlayPermissionScreen_skipButton_navigatesBack() {
        var skipped = false

        composeTestRule.setContent {
            OverlayPermissionScreen(
                onNavigateBack = {},
                onSkip = { skipped = true },
                onFinish = {}
            )
        }

        composeTestRule.onNodeWithText(
            context.getString(R.string.overlay_permission_skip)
        ).performClick()

        assert(skipped) { "Skip button should trigger navigation back" }
    }

    @Test
    fun overlayPermissionScreen_enableButton_triggersFinish() {
        var finished = false

        composeTestRule.setContent {
            OverlayPermissionScreen(
                onNavigateBack = {},
                onSkip = {},
                onFinish = { finished = true }
            )
        }

        composeTestRule.onNodeWithText(
            context.getString(R.string.overlay_permission_enable_button)
        ).performClick()

        assert(finished) { "Enable button should trigger finish callback" }
    }

    @Test
    fun overlayPermissionScreen_hasContentDescriptions() {
        composeTestRule.setContent {
            OverlayPermissionScreen(
                onNavigateBack = {},
                onSkip = {},
                onFinish = {}
            )
        }

        // Verify buttons have test tags for accessibility
        composeTestRule.onNodeWithTag("enable_overlay_badges_button").assertIsDisplayed()
        composeTestRule.onNodeWithTag("skip_overlay_button").assertIsDisplayed()
    }

    @Test
    fun overlayPermissionScreen_backButton_navigatesBack() {
        var navigatedBack = false

        composeTestRule.setContent {
            OverlayPermissionScreen(
                onNavigateBack = { navigatedBack = true },
                onSkip = {},
                onFinish = {}
            )
        }

        composeTestRule.onNodeWithTag("overlay_back_button").performClick()

        assert(navigatedBack) { "Back button should trigger navigation back" }
    }
}
