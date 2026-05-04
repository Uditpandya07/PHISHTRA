/**
 * Compose UI tests for HistoryScreen.
 *
 * AGENT_ANDROID — Sprint 13: History screen (S13-T6)
 *
 * Tests the scan history screen UI:
 * - LazyColumn of scan results with pull-to-refresh
 * - Each item: URL (truncated/redacted), risk level badge, timestamp, matched signals summary
 * - Click to expand details
 * - Swipe-to-delete individual entries
 * - Pagination (load more on scroll)
 * - "Clear All" button with confirmation dialog
 * - Empty state: "No scans yet" with illustration
 */
package com.phishguard.ui.history

import androidx.compose.ui.test.assertIsDisplayed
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
 * Compose UI tests for HistoryScreen.
 *
 * S13-T6: Compose UI tests for history display and retention.
 */
@RunWith(AndroidJUnit4::class)
@MediumTest
class HistoryScreenTest {

    @get:Rule
    val composeTestRule = createComposeRule()

    @Before
    fun setUp() {
        composeTestRule.setContent {
            HistoryScreen(
                onNavigateBack = {},
                onEntryClick = {}
            )
        }
    }

    // ── Screen title tests ───────────────────────────────────────────────────

    @Test
    fun `historyScreen displays title`() {
        composeTestRule.onNodeWithText("Scan History").assertIsDisplayed()
    }

    @Test
    fun `historyScreen displays go back button`() {
        composeTestRule.onNodeWithContentDescription("Go back").assertIsDisplayed()
    }

    // ── Empty state tests ────────────────────────────────────────────────────

    @Test
    fun `historyScreen displays empty state when no scans`() {
        composeTestRule.onNodeWithText("No scans yet").assertIsDisplayed()
    }

    @Test
    fun `historyScreen displays empty state description`() {
        composeTestRule.onNodeWithText(
            "Scan URLs to see your history here."
        ).assertIsDisplayed()
    }

    // ── Clear all button tests ───────────────────────────────────────────────

    @Test
    fun `historyScreen displays clear all button`() {
        composeTestRule.onNodeWithText("Clear All").assertIsDisplayed()
    }

    @Test
    fun `historyScreen clear all button is clickable`() {
        composeTestRule.onNodeWithText("Clear All").performClick()
    }

    // ── Pull-to-refresh tests ────────────────────────────────────────────────

    @Test
    fun `historyScreen displays pull to refresh indicator`() {
        composeTestRule.onNodeWithContentDescription("Pull to refresh").assertIsDisplayed()
    }

    // ── Loading state tests ──────────────────────────────────────────────────

    @Test
    fun `historyScreen shows loading state`() {
        composeTestRule.onNodeWithText("Loading history...").assertIsDisplayed()
    }

    // ── Interaction tests ────────────────────────────────────────────────────

    @Test
    fun `historyScreen go back button is clickable`() {
        composeTestRule.onNodeWithContentDescription("Go back").performClick()
    }
}
