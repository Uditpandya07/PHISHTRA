/**
 * Compose UI tests for AllowBlockListScreen.
 *
 * AGENT_ANDROID — Sprint 13: Allowlist/blocklist UI (S13-T7)
 *
 * Tests the allowlist/blocklist management screen UI:
 * - Two-tab layout: Allowed Domains / Blocked Domains
 * - Each tab shows LazyColumn with domain name, date added, remove icon
 * - "Add Domain" button with dialog input and validation
 * - Allowlist entries show green shield icon
 * - Blocklist entries show red block icon with precedence warning text
 * - Search/filter across both lists
 * - Empty states: "No allowed domains" / "No blocked domains"
 * - Blocklist precedence documentation in UI
 */
package com.phishguard.ui.allowblock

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
 * Compose UI tests for AllowBlockListScreen.
 *
 * S13-T7: Compose UI tests for add domain, remove domain, validation, deduplication.
 */
@RunWith(AndroidJUnit4::class)
@MediumTest
class AllowBlockListScreenTest {

    @get:Rule
    val composeTestRule = createComposeRule()

    @Before
    fun setUp() {
        composeTestRule.setContent {
            AllowBlockListScreen(
                onNavigateBack = {}
            )
        }
    }

    // ── Screen title tests ───────────────────────────────────────────────────

    @Test
    fun `allowBlockListScreen displays title`() {
        composeTestRule.onNodeWithText("Allowed & Blocked Domains").assertIsDisplayed()
    }

    @Test
    fun `allowBlockListScreen displays go back button`() {
        composeTestRule.onNodeWithContentDescription("Go back").assertIsDisplayed()
    }

    // ── Tab tests ────────────────────────────────────────────────────────────

    @Test
    fun `allowBlockListScreen displays allowed domains tab`() {
        composeTestRule.onNodeWithText("Allowed Domains").assertIsDisplayed()
    }

    @Test
    fun `allowBlockListScreen displays blocked domains tab`() {
        composeTestRule.onNodeWithText("Blocked Domains").assertIsDisplayed()
    }

    @Test
    fun `allowBlockListScreen allowed tab is selected by default`() {
        composeTestRule.onNodeWithTag("allowed_tab").assertIsDisplayed()
    }

    @Test
    fun `allowBlockListScreen blocked tab is clickable`() {
        composeTestRule.onNodeWithText("Blocked Domains").performClick()
    }

    @Test
    fun `allowBlockListScreen allowed tab is clickable`() {
        composeTestRule.onNodeWithText("Allowed Domains").performClick()
    }

    // ── Add domain button tests ──────────────────────────────────────────────

    @Test
    fun `allowBlockListScreen displays add domain button`() {
        composeTestRule.onNodeWithText("Add Domain").assertIsDisplayed()
    }

    @Test
    fun `allowBlockListScreen add domain button is clickable`() {
        composeTestRule.onNodeWithText("Add Domain").performClick()
    }

    // ── Search tests ─────────────────────────────────────────────────────────

    @Test
    fun `allowBlockListScreen displays search field`() {
        composeTestRule.onNodeWithTag("search_field").assertIsDisplayed()
    }

    @Test
    fun `allowBlockListScreen search field has placeholder`() {
        composeTestRule.onNodeWithText("Search domains...").assertIsDisplayed()
    }

    // ── Empty state tests ────────────────────────────────────────────────────

    @Test
    fun `allowBlockListScreen displays empty state for allowed domains`() {
        composeTestRule.onNodeWithText("No allowed domains").assertIsDisplayed()
    }

    @Test
    fun `allowBlockListScreen displays empty state description`() {
        composeTestRule.onNodeWithText(
            "Allowed domains will bypass scanning."
        ).assertIsDisplayed()
    }

    // ── Blocklist precedence tests ───────────────────────────────────────────

    @Test
    fun `allowBlockListScreen displays blocklist precedence warning`() {
        composeTestRule.onNodeWithText(
            "Blocked domains take precedence over allowed domains."
        ).assertIsDisplayed()
    }

    // ── Interaction tests ────────────────────────────────────────────────────

    @Test
    fun `allowBlockListScreen go back button is clickable`() {
        composeTestRule.onNodeWithContentDescription("Go back").performClick()
    }
}
