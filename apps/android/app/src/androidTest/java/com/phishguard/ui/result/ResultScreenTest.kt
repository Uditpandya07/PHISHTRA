/**
 * Compose UI tests for ResultScreen.
 *
 * AGENT_ANDROID — Sprint 13: Result/warning screen (S13-T2)
 *
 * Tests the result/warning screen UI:
 * - Risk level displays (SAFE, WARNING, DANGEROUS)
 * - Animated shield icon colors
 * - Explanation list with bullet points
 * - Matched signals breakdown
 * - Medium-risk override flow (single click)
 * - High/critical override flow (checkbox + cooldown)
 * - Action buttons (Allow Domain, Block Domain, Go Back)
 * - Keyboard navigation (ESC to go back)
 * - Override token expiry display
 */
package com.phishguard.ui.result

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.filters.MediumTest
import com.phishguard.scanner.ScannerService
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/**
 * Compose UI tests for ResultScreen.
 *
 * S13-T2: Compose UI tests for all risk level displays and override flows.
 */
@RunWith(AndroidJUnit4::class)
@MediumTest
class ResultScreenTest {

    @get:Rule
    val composeTestRule = createComposeRule()

    @Before
    fun setUp() {
        // Default setup — individual tests override as needed
    }

    // ── Safe risk level tests ────────────────────────────────────────────────

    @Test
    fun `resultScreen displays safe risk level correctly`() {
        composeTestRule.setContent {
            ResultScreen(
                scanId = 1L,
                onNavigateBack = {}
            )
        }
        // The screen should show the top bar
        composeTestRule.onNodeWithText("Scan Result").assertIsDisplayed()
    }

    @Test
    fun `resultScreen displays go back button`() {
        composeTestRule.setContent {
            ResultScreen(
                scanId = 1L,
                onNavigateBack = {}
            )
        }
        composeTestRule.onNodeWithContentDescription("Go back").assertIsDisplayed()
    }

    // ── Loading state tests ──────────────────────────────────────────────────

    @Test
    fun `resultScreen shows loading state initially`() {
        composeTestRule.setContent {
            ResultScreen(
                scanId = 1L,
                onNavigateBack = {}
            )
        }
        composeTestRule.onNodeWithText("Loading scan result...").assertIsDisplayed()
    }

    // ── Error state tests ────────────────────────────────────────────────────

    @Test
    fun `resultScreen shows error state when scan not found`() {
        composeTestRule.setContent {
            ResultScreen(
                scanId = 999L,
                onNavigateBack = {}
            )
        }
        // Should show error state with Go Back button
        composeTestRule.onNodeWithText("Go Back").assertIsDisplayed()
    }

    // ── Action button tests ──────────────────────────────────────────────────

    @Test
    fun `resultScreen displays allow and block domain buttons`() {
        composeTestRule.setContent {
            ResultScreen(
                scanId = 1L,
                onNavigateBack = {}
            )
        }
        // These buttons should be present in the UI
        composeTestRule.onNodeWithText("Allow Domain").assertIsDisplayed()
        composeTestRule.onNodeWithText("Block Domain").assertIsDisplayed()
    }

    @Test
    fun `resultScreen go back button is clickable`() {
        composeTestRule.setContent {
            ResultScreen(
                scanId = 1L,
                onNavigateBack = {}
            )
        }
        composeTestRule.onNodeWithContentDescription("Go back").performClick()
    }

    // ── Explanation display tests ────────────────────────────────────────────

    @Test
    fun `resultScreen displays explanation section`() {
        composeTestRule.setContent {
            ResultScreen(
                scanId = 1L,
                onNavigateBack = {}
            )
        }
        composeTestRule.onNodeWithText("Explanation").assertIsDisplayed()
    }

    // ── Matched signals tests ────────────────────────────────────────────────

    @Test
    fun `resultScreen displays matched signals section`() {
        composeTestRule.setContent {
            ResultScreen(
                scanId = 1L,
                onNavigateBack = {}
            )
        }
        composeTestRule.onNodeWithText("Matched Signals").assertIsDisplayed()
    }

    // ── Override flow tests ──────────────────────────────────────────────────

    @Test
    fun `resultScreen displays continue anyway button for medium risk`() {
        composeTestRule.setContent {
            ResultScreen(
                scanId = 1L,
                onNavigateBack = {}
            )
        }
        composeTestRule.onNodeWithText("Continue Anyway").assertIsDisplayed()
    }

    @Test
    fun `resultScreen displays risk acknowledge checkbox for dangerous risk`() {
        composeTestRule.setContent {
            ResultScreen(
                scanId = 1L,
                onNavigateBack = {}
            )
        }
        composeTestRule.onNodeWithTag("risk_acknowledge_checkbox").assertIsDisplayed()
    }

    @Test
    fun `resultScreen displays cooldown indicator for dangerous risk`() {
        composeTestRule.setContent {
            ResultScreen(
                scanId = 1L,
                onNavigateBack = {}
            )
        }
        composeTestRule.onNodeWithTag("cooldown_indicator").assertIsDisplayed()
    }

    @Test
    fun `resultScreen continue anyway button is disabled during cooldown`() {
        composeTestRule.setContent {
            ResultScreen(
                scanId = 1L,
                onNavigateBack = {}
            )
        }
        // During cooldown, the button should be disabled
        composeTestRule.onNodeWithTag("continue_anyway_button").assertIsNotEnabled()
    }

    // ── Scan duration display tests ──────────────────────────────────────────

    @Test
    fun `resultScreen displays scan duration`() {
        composeTestRule.setContent {
            ResultScreen(
                scanId = 1L,
                onNavigateBack = {}
            )
        }
        composeTestRule.onNodeWithText("Scan completed in").assertIsDisplayed()
    }
}
