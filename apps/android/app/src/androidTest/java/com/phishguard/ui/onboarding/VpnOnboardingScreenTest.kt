/**
 * Compose UI tests for VpnOnboardingScreen.
 *
 * AGENT_ANDROID — Sprint 17: Local VPN/DNS URL Blocker (S17-T3)
 *
 * Tests VPN permission onboarding flow, privacy copy, and button behavior.
 */
package com.phishguard.ui.onboarding

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import org.junit.Rule
import org.junit.Test

class VpnOnboardingScreenTest {

    @get:Rule
    val composeTestRule = createComposeRule()

    // ── Screen Display ─────────────────────────────────────────────────────────

    @Test
    fun `vpnOnboardingScreen displays title`() {
        composeTestRule.setContent {
            VpnOnboardingScreen(
                onEnableVpn = {},
                onMaybeLater = {}
            )
        }

        composeTestRule.onNodeWithTag("vpn_onboarding_title")
            .assertIsDisplayed()
    }

    @Test
    fun `vpnOnboardingScreen displays privacy bullet points`() {
        composeTestRule.setContent {
            VpnOnboardingScreen(
                onEnableVpn = {},
                onMaybeLater = {}
            )
        }

        composeTestRule.onNodeWithTag("vpn_privacy_bullets")
            .assertIsDisplayed()
    }

    @Test
    fun `vpnOnboardingScreen displays enable button`() {
        composeTestRule.setContent {
            VpnOnboardingScreen(
                onEnableVpn = {},
                onMaybeLater = {}
            )
        }

        composeTestRule.onNodeWithTag("vpn_enable_button")
            .assertIsDisplayed()
    }

    @Test
    fun `vpnOnboardingScreen displays maybe later button`() {
        composeTestRule.setContent {
            VpnOnboardingScreen(
                onEnableVpn = {},
                onMaybeLater = {}
            )
        }

        composeTestRule.onNodeWithTag("vpn_maybe_later_button")
            .assertIsDisplayed()
    }

    @Test
    fun `vpnOnboardingScreen displays illustration`() {
        composeTestRule.setContent {
            VpnOnboardingScreen(
                onEnableVpn = {},
                onMaybeLater = {}
            )
        }

        composeTestRule.onNodeWithTag("vpn_onboarding_illustration")
            .assertIsDisplayed()
    }

    // ── Button Actions ─────────────────────────────────────────────────────────

    @Test
    fun `enable button triggers onEnableVpn callback`() {
        var enableClicked = false

        composeTestRule.setContent {
            VpnOnboardingScreen(
                onEnableVpn = { enableClicked = true },
                onMaybeLater = {}
            )
        }

        composeTestRule.onNodeWithTag("vpn_enable_button").performClick()

        assert(enableClicked) { "onEnableVpn should be called when enable button is clicked" }
    }

    @Test
    fun `maybe later button triggers onMaybeLater callback`() {
        var maybeLaterClicked = false

        composeTestRule.setContent {
            VpnOnboardingScreen(
                onEnableVpn = {},
                onMaybeLater = { maybeLaterClicked = true }
            )
        }

        composeTestRule.onNodeWithTag("vpn_maybe_later_button").performClick()

        assert(maybeLaterClicked) { "onMaybeLater should be called when maybe later button is clicked" }
    }

    // ── Privacy Copy ───────────────────────────────────────────────────────────

    @Test
    fun `vpnOnboardingScreen displays privacy text about domain-only checking`() {
        composeTestRule.setContent {
            VpnOnboardingScreen(
                onEnableVpn = {},
                onMaybeLater = {}
            )
        }

        composeTestRule.onNodeWithTag("vpn_privacy_domain_only")
            .assertIsDisplayed()
    }

    @Test
    fun `vpnOnboardingScreen displays privacy text about no data sent`() {
        composeTestRule.setContent {
            VpnOnboardingScreen(
                onEnableVpn = {},
                onMaybeLater = {}
            )
        }

        composeTestRule.onNodeWithTag("vpn_privacy_no_data_sent")
            .assertIsDisplayed()
    }

    @Test
    fun `vpnOnboardingScreen displays privacy text about local decisions`() {
        composeTestRule.setContent {
            VpnOnboardingScreen(
                onEnableVpn = {},
                onMaybeLater = {}
            )
        }

        composeTestRule.onNodeWithTag("vpn_privacy_local_decisions")
            .assertIsDisplayed()
    }

    @Test
    fun `vpnOnboardingScreen displays privacy text about pausing VPN`() {
        composeTestRule.setContent {
            VpnOnboardingScreen(
                onEnableVpn = {},
                onMaybeLater = {}
            )
        }

        composeTestRule.onNodeWithTag("vpn_privacy_pause")
            .assertIsDisplayed()
    }

    @Test
    fun `vpnOnboardingScreen displays privacy text about safe traffic`() {
        composeTestRule.setContent {
            VpnOnboardingScreen(
                onEnableVpn = {},
                onMaybeLater = {}
            )
        }

        composeTestRule.onNodeWithTag("vpn_privacy_safe_traffic")
            .assertIsDisplayed()
    }

    // ── VPN Impact Information ─────────────────────────────────────────────────

    @Test
    fun `vpnOnboardingScreen displays battery impact note`() {
        composeTestRule.setContent {
            VpnOnboardingScreen(
                onEnableVpn = {},
                onMaybeLater = {}
            )
        }

        composeTestRule.onNodeWithTag("vpn_battery_impact_note")
            .assertIsDisplayed()
    }

    @Test
    fun `vpnOnboardingScreen displays corporate VPN conflict note`() {
        composeTestRule.setContent {
            VpnOnboardingScreen(
                onEnableVpn = {},
                onMaybeLater = {}
            )
        }

        composeTestRule.onNodeWithTag("vpn_corporate_conflict_note")
            .assertIsDisplayed()
    }

    // ── Edge Cases ─────────────────────────────────────────────────────────────

    @Test
    fun `vpnOnboardingScreen handles rapid button clicks`() {
        var clickCount = 0

        composeTestRule.setContent {
            VpnOnboardingScreen(
                onEnableVpn = { clickCount++ },
                onMaybeLater = {}
            )
        }

        // Click enable button multiple times rapidly
        composeTestRule.onNodeWithTag("vpn_enable_button").performClick()
        composeTestRule.onNodeWithTag("vpn_enable_button").performClick()
        composeTestRule.onNodeWithTag("vpn_enable_button").performClick()

        // Each click should trigger the callback
        assert(clickCount == 3) { "Each click should trigger callback, got $clickCount" }
    }

    @Test
    fun `vpnOnboardingScreen shows all privacy points without scrolling`() {
        composeTestRule.setContent {
            VpnOnboardingScreen(
                onEnableVpn = {},
                onMaybeLater = {}
            )
        }

        // All privacy points should be visible
        composeTestRule.onNodeWithTag("vpn_privacy_domain_only").assertIsDisplayed()
        composeTestRule.onNodeWithTag("vpn_privacy_no_data_sent").assertIsDisplayed()
        composeTestRule.onNodeWithTag("vpn_privacy_local_decisions").assertIsDisplayed()
        composeTestRule.onNodeWithTag("vpn_privacy_pause").assertIsDisplayed()
        composeTestRule.onNodeWithTag("vpn_privacy_safe_traffic").assertIsDisplayed()
    }
}
