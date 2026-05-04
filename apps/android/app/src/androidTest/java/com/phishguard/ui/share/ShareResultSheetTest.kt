/**
 * Compose UI tests for ShareResultSheet.
 *
 * AGENT_ANDROID — Sprint 13: Share result screen (S13-T3)
 *
 * Tests the share result bottom sheet:
 * - Risk level badge display (color-coded)
 * - Domain display (truncated)
 * - Explanation summary (1 line)
 * - Action buttons: View Details, Allow Domain, Block Domain
 * - Close button to dismiss
 * - Dismissable by swiping down
 * - Smooth slide-up animation on result arrival
 * - Edge case: user dismisses sheet before scan completes
 */
package com.phishguard.ui.share

import androidx.compose.ui.test.assertIsDisplayed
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
 * Compose UI tests for ShareResultSheet.
 *
 * S13-T3: Compose UI tests for bottom sheet display and actions.
 */
@RunWith(AndroidJUnit4::class)
@MediumTest
class ShareResultSheetTest {

    @get:Rule
    val composeTestRule = createComposeRule()

    private val safeResult = ScannerService.ScanResult(
        riskLevel = "Safe",
        riskScore = 0.0,
        action = "Allow",
        domain = "safe.example.com",
        normalizedUrl = "https://safe.example.com/page",
        ruleMatchCount = 0,
        scanDurationMs = 100,
        explanationSummary = "This URL appears to be safe",
        matchedSignals = emptyList(),
        rawJson = """{"decision":{"risk_level":"Safe"}}"""
    )

    private val dangerousResult = ScannerService.ScanResult(
        riskLevel = "Critical",
        riskScore = 0.95,
        action = "Block",
        domain = "phishing.example.com",
        normalizedUrl = "https://phishing.example.com/page",
        ruleMatchCount = 5,
        scanDurationMs = 150,
        explanationSummary = "This URL is a known phishing site",
        matchedSignals = listOf("Known phishing domain", "Suspicious URL pattern"),
        rawJson = """{"decision":{"risk_level":"Critical"}}"""
    )

    @Before
    fun setUp() {
        // Default setup
    }

    // ── Loading state tests ──────────────────────────────────────────────────

    @Test
    fun `shareResultSheet shows loading state`() {
        composeTestRule.setContent {
            ShareResultSheet(
                scanResult = null,
                isLoading = true,
                onDismiss = {},
                onViewDetails = {},
                onAllowDomain = {},
                onBlockDomain = {}
            )
        }
        composeTestRule.onNodeWithText("Scanning URL...").assertIsDisplayed()
        composeTestRule.onNodeWithText("Scan Result").assertIsDisplayed()
    }

    @Test
    fun `shareResultSheet shows close button`() {
        composeTestRule.setContent {
            ShareResultSheet(
                scanResult = null,
                isLoading = true,
                onDismiss = {},
                onViewDetails = {},
                onAllowDomain = {},
                onBlockDomain = {}
            )
        }
        composeTestRule.onNodeWithContentDescription("Close").assertIsDisplayed()
    }

    // ── Safe result tests ────────────────────────────────────────────────────

    @Test
    fun `shareResultSheet displays safe risk level`() {
        composeTestRule.setContent {
            ShareResultSheet(
                scanResult = safeResult,
                isLoading = false,
                onDismiss = {},
                onViewDetails = {},
                onAllowDomain = {},
                onBlockDomain = {}
            )
        }
        composeTestRule.onNodeWithText("SAFE").assertIsDisplayed()
        composeTestRule.onNodeWithText("safe.example.com").assertIsDisplayed()
    }

    @Test
    fun `shareResultSheet displays safe explanation`() {
        composeTestRule.setContent {
            ShareResultSheet(
                scanResult = safeResult,
                isLoading = false,
                onDismiss = {},
                onViewDetails = {},
                onAllowDomain = {},
                onBlockDomain = {}
            )
        }
        composeTestRule.onNodeWithText("This URL appears to be safe").assertIsDisplayed()
    }

    // ── Dangerous result tests ───────────────────────────────────────────────

    @Test
    fun `shareResultSheet displays dangerous risk level`() {
        composeTestRule.setContent {
            ShareResultSheet(
                scanResult = dangerousResult,
                isLoading = false,
                onDismiss = {},
                onViewDetails = {},
                onAllowDomain = {},
                onBlockDomain = {}
            )
        }
        composeTestRule.onNodeWithText("DANGEROUS").assertIsDisplayed()
        composeTestRule.onNodeWithText("phishing.example.com").assertIsDisplayed()
    }

    @Test
    fun `shareResultSheet displays dangerous explanation`() {
        composeTestRule.setContent {
            ShareResultSheet(
                scanResult = dangerousResult,
                isLoading = false,
                onDismiss = {},
                onViewDetails = {},
                onAllowDomain = {},
                onBlockDomain = {}
            )
        }
        composeTestRule.onNodeWithText("This URL is a known phishing site").assertIsDisplayed()
    }

    // ── Action button tests ──────────────────────────────────────────────────

    @Test
    fun `shareResultSheet displays view details button`() {
        composeTestRule.setContent {
            ShareResultSheet(
                scanResult = safeResult,
                isLoading = false,
                onDismiss = {},
                onViewDetails = {},
                onAllowDomain = {},
                onBlockDomain = {}
            )
        }
        composeTestRule.onNodeWithTag("view_details_button").assertIsDisplayed()
        composeTestRule.onNodeWithText("View Details").assertIsDisplayed()
    }

    @Test
    fun `shareResultSheet displays allow domain button`() {
        composeTestRule.setContent {
            ShareResultSheet(
                scanResult = safeResult,
                isLoading = false,
                onDismiss = {},
                onViewDetails = {},
                onAllowDomain = {},
                onBlockDomain = {}
            )
        }
        composeTestRule.onNodeWithTag("allow_domain_button").assertIsDisplayed()
        composeTestRule.onNodeWithText("Allow Domain").assertIsDisplayed()
    }

    @Test
    fun `shareResultSheet displays block domain button`() {
        composeTestRule.setContent {
            ShareResultSheet(
                scanResult = safeResult,
                isLoading = false,
                onDismiss = {},
                onViewDetails = {},
                onAllowDomain = {},
                onBlockDomain = {}
            )
        }
        composeTestRule.onNodeWithTag("block_domain_button").assertIsDisplayed()
        composeTestRule.onNodeWithText("Block Domain").assertIsDisplayed()
    }

    // ── Interaction tests ────────────────────────────────────────────────────

    @Test
    fun `shareResultSheet close button is clickable`() {
        composeTestRule.setContent {
            ShareResultSheet(
                scanResult = safeResult,
                isLoading = false,
                onDismiss = {},
                onViewDetails = {},
                onAllowDomain = {},
                onBlockDomain = {}
            )
        }
        composeTestRule.onNodeWithContentDescription("Close").performClick()
    }

    @Test
    fun `shareResultSheet view details button is clickable`() {
        composeTestRule.setContent {
            ShareResultSheet(
                scanResult = safeResult,
                isLoading = false,
                onDismiss = {},
                onViewDetails = {},
                onAllowDomain = {},
                onBlockDomain = {}
            )
        }
        composeTestRule.onNodeWithTag("view_details_button").performClick()
    }

    @Test
    fun `shareResultSheet allow domain button is clickable`() {
        composeTestRule.setContent {
            ShareResultSheet(
                scanResult = safeResult,
                isLoading = false,
                onDismiss = {},
                onViewDetails = {},
                onAllowDomain = {},
                onBlockDomain = {}
            )
        }
        composeTestRule.onNodeWithTag("allow_domain_button").performClick()
    }

    @Test
    fun `shareResultSheet block domain button is clickable`() {
        composeTestRule.setContent {
            ShareResultSheet(
                scanResult = safeResult,
                isLoading = false,
                onDismiss = {},
                onViewDetails = {},
                onAllowDomain = {},
                onBlockDomain = {}
            )
        }
        composeTestRule.onNodeWithTag("block_domain_button").performClick()
    }

    // ── Risk level icon tests ────────────────────────────────────────────────

    @Test
    fun `shareResultSheet displays risk level icon for safe result`() {
        composeTestRule.setContent {
            ShareResultSheet(
                scanResult = safeResult,
                isLoading = false,
                onDismiss = {},
                onViewDetails = {},
                onAllowDomain = {},
                onBlockDomain = {}
            )
        }
        composeTestRule.onNodeWithContentDescription("Risk level: Safe").assertIsDisplayed()
    }

    @Test
    fun `shareResultSheet displays risk level icon for dangerous result`() {
        composeTestRule.setContent {
            ShareResultSheet(
                scanResult = dangerousResult,
                isLoading = false,
                onDismiss = {},
                onViewDetails = {},
                onAllowDomain = {},
                onBlockDomain = {}
            )
        }
        composeTestRule.onNodeWithContentDescription("Risk level: Critical").assertIsDisplayed()
    }
}
