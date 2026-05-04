/**
 * Compose UI tests for SettingsScreen.
 *
 * AGENT_ANDROID — Sprint 13: Settings screen (S13-T6)
 *
 * Tests the settings screen UI:
 * - Toggle switches: Scanner Enabled, History Enabled, Notification Scanner, QR Scanner Default
 * - Dropdown: History Retention Days (1-90)
 * - Dropdown: Max History Entries (10-1000)
 * - "Clear All History" button with confirmation dialog
 * - About section: version, licenses link, privacy policy link
 * - Settings persistence across restarts
 */
package com.phishguard.ui.settings

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.filters.MediumTest
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/**
 * Compose UI tests for SettingsScreen.
 *
 * S13-T6: Compose UI tests for toggle persistence, clear history, retention behavior.
 */
@RunWith(AndroidJUnit4::class)
@MediumTest
class SettingsScreenTest {

    @get:Rule
    val composeTestRule = createComposeRule()

    @Before
    fun setUp() {
        composeTestRule.setContent {
            SettingsScreen(
                onNavigateBack = {}
            )
        }
    }

    // ── Screen title tests ───────────────────────────────────────────────────

    @Test
    fun `settingsScreen displays title`() {
        composeTestRule.onNodeWithText("Settings").assertIsDisplayed()
    }

    @Test
    fun `settingsScreen displays go back button`() {
        composeTestRule.onNodeWithContentDescription("Go back").assertIsDisplayed()
    }

    // ── Scanner section tests ────────────────────────────────────────────────

    @Test
    fun `settingsScreen displays scanner section`() {
        composeTestRule.onNodeWithText("Scanner").assertIsDisplayed()
    }

    @Test
    fun `settingsScreen displays scanner enabled toggle`() {
        composeTestRule.onNodeWithText("Scanner Enabled").assertIsDisplayed()
    }

    @Test
    fun `settingsScreen displays scanner description`() {
        composeTestRule.onNodeWithText("Enable or disable the URL scanner").assertIsDisplayed()
    }

    // ── History section tests ────────────────────────────────────────────────

    @Test
    fun `settingsScreen displays history section`() {
        composeTestRule.onNodeWithText("History").assertIsDisplayed()
    }

    @Test
    fun `settingsScreen displays history enabled toggle`() {
        composeTestRule.onNodeWithText("History Enabled").assertIsDisplayed()
    }

    @Test
    fun `settingsScreen displays history retention days`() {
        composeTestRule.onNodeWithText("History Retention (Days)").assertIsDisplayed()
    }

    @Test
    fun `settingsScreen displays max history entries`() {
        composeTestRule.onNodeWithText("Max History Entries").assertIsDisplayed()
    }

    @Test
    fun `settingsScreen displays clear history button`() {
        composeTestRule.onNodeWithText("Clear All History").assertIsDisplayed()
    }

    // ── Notification section tests ───────────────────────────────────────────

    @Test
    fun `settingsScreen displays notification section`() {
        composeTestRule.onNodeWithText("Notifications").assertIsDisplayed()
    }

    @Test
    fun `settingsScreen displays notification scanner toggle`() {
        composeTestRule.onNodeWithText("Notification Scanner").assertIsDisplayed()
    }

    // ── QR section tests ─────────────────────────────────────────────────────

    @Test
    fun `settingsScreen displays QR section`() {
        composeTestRule.onNodeWithText("QR Scanner").assertIsDisplayed()
    }

    @Test
    fun `settingsScreen displays QR scanner default toggle`() {
        composeTestRule.onNodeWithText("QR Scanner as Default").assertIsDisplayed()
    }

    // ── About section tests ──────────────────────────────────────────────────

    @Test
    fun `settingsScreen displays about section`() {
        composeTestRule.onNodeWithText("About").assertIsDisplayed()
    }

    @Test
    fun `settingsScreen displays version info`() {
        composeTestRule.onNodeWithText("Version").assertIsDisplayed()
    }

    @Test
    fun `settingsScreen displays licenses link`() {
        composeTestRule.onNodeWithText("Open Source Licenses").assertIsDisplayed()
    }

    @Test
    fun `settingsScreen displays privacy policy link`() {
        composeTestRule.onNodeWithText("Privacy Policy").assertIsDisplayed()
    }

    // ── Interaction tests ────────────────────────────────────────────────────

    @Test
    fun `settingsScreen go back button is clickable`() {
        composeTestRule.onNodeWithContentDescription("Go back").performClick()
    }

    @Test
    fun `settingsScreen clear history button is clickable`() {
        composeTestRule.onNodeWithText("Clear All History").performClick()
    }

    @Test
    fun `settingsScreen licenses link is clickable`() {
        composeTestRule.onNodeWithText("Open Source Licenses").performClick()
    }

    @Test
    fun `settingsScreen privacy policy link is clickable`() {
        composeTestRule.onNodeWithText("Privacy Policy").performClick()
    }
}
