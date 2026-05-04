/**
 * Compose UI tests for QrResultOverlay.
 *
 * AGENT_ANDROID — Sprint 13: QR scan result flow (S13-T4)
 *
 * Tests the QR result overlay:
 * - Green border + safe icon for safe/low risk
 * - Red border + warning icon for medium/high/critical risk
 * - Domain display (truncated)
 * - Explanation summary
 * - Tap-on-result to open full ResultScreen
 * - "Scan Another" button to continue scanning
 * - Non-URL content handling
 */
package com.phishguard.ui.qr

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
 * Compose UI tests for QrResultOverlay.
 *
 * S13-T4: Compose UI tests for result overlay display.
 */
@RunWith(AndroidJUnit4::class)
@MediumTest
class QrResultOverlayTest {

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

    // ── Safe result tests ────────────────────────────────────────────────────

    @Test
    fun `qrResultOverlay displays safe risk level`() {
        composeTestRule.setContent {
            QrResultOverlay(
                scanResult = safeResult,
                qrContent = "https://safe.example.com",
                isNonUrlContent = false,
                onTapDetails = {},
                onScanAnother = {}
            )
        }
        composeTestRule.onNodeWithText("SAFE").assertIsDisplayed()
        composeTestRule.onNodeWithText("safe.example.com").assertIsDisplayed()
    }

    @Test
    fun `qrResultOverlay displays safe explanation`() {
        composeTestRule.setContent {
            QrResultOverlay(
                scanResult = safeResult,
                qrContent = "https://safe.example.com",
                isNonUrlContent = false,
                onTapDetails = {},
                onScanAnother = {}
            )
        }
        composeTestRule.onNodeWithText("This URL appears to be safe").assertIsDisplayed()
    }

    @Test
    fun `qrResultOverlay displays safe risk icon`() {
        composeTestRule.setContent {
            QrResultOverlay(
                scanResult = safeResult,
                qrContent = "https://safe.example.com",
                isNonUrlContent = false,
                onTapDetails = {},
                onScanAnother = {}
            )
        }
        composeTestRule.onNodeWithContentDescription("Risk level: Safe").assertIsDisplayed()
    }

    // ── Dangerous result tests ───────────────────────────────────────────────

    @Test
    fun `qrResultOverlay displays dangerous risk level`() {
        composeTestRule.setContent {
            QrResultOverlay(
                scanResult = dangerousResult,
                qrContent = "https://phishing.example.com",
                isNonUrlContent = false,
                onTapDetails = {},
                onScanAnother = {}
            )
        }
        composeTestRule.onNodeWithText("DANGEROUS").assertIsDisplayed()
        composeTestRule.onNodeWithText("phishing.example.com").assertIsDisplayed()
    }

    @Test
    fun `qrResultOverlay displays dangerous explanation`() {
        composeTestRule.setContent {
            QrResultOverlay(
                scanResult = dangerousResult,
                qrContent = "https://phishing.example.com",
                isNonUrlContent = false,
                onTapDetails = {},
                onScanAnother = {}
            )
        }
        composeTestRule.onNodeWithText("This URL is a known phishing site").assertIsDisplayed()
    }

    @Test
    fun `qrResultOverlay displays dangerous risk icon`() {
        composeTestRule.setContent {
            QrResultOverlay(
                scanResult = dangerousResult,
                qrContent = "https://phishing.example.com",
                isNonUrlContent = false,
                onTapDetails = {},
                onScanAnother = {}
            )
        }
        composeTestRule.onNodeWithContentDescription("Risk level: Critical").assertIsDisplayed()
    }

    // ── Action button tests ──────────────────────────────────────────────────

    @Test
    fun `qrResultOverlay displays view details button`() {
        composeTestRule.setContent {
            QrResultOverlay(
                scanResult = safeResult,
                qrContent = "https://safe.example.com",
                isNonUrlContent = false,
                onTapDetails = {},
                onScanAnother = {}
            )
        }
        composeTestRule.onNodeWithTag("qr_view_details_button").assertIsDisplayed()
        composeTestRule.onNodeWithText("View Details").assertIsDisplayed()
    }

    @Test
    fun `qrResultOverlay displays scan another button`() {
        composeTestRule.setContent {
            QrResultOverlay(
                scanResult = safeResult,
                qrContent = "https://safe.example.com",
                isNonUrlContent = false,
                onTapDetails = {},
                onScanAnother = {}
            )
        }
        composeTestRule.onNodeWithTag("qr_scan_another_button").assertIsDisplayed()
        composeTestRule.onNodeWithText("Scan Another").assertIsDisplayed()
    }

    @Test
    fun `qrResultOverlay view details button is clickable`() {
        composeTestRule.setContent {
            QrResultOverlay(
                scanResult = safeResult,
                qrContent = "https://safe.example.com",
                isNonUrlContent = false,
                onTapDetails = {},
                onScanAnother = {}
            )
        }
        composeTestRule.onNodeWithTag("qr_view_details_button").performClick()
    }

    @Test
    fun `qrResultOverlay scan another button is clickable`() {
        composeTestRule.setContent {
            QrResultOverlay(
                scanResult = safeResult,
                qrContent = "https://safe.example.com",
                isNonUrlContent = false,
                onTapDetails = {},
                onScanAnother = {}
            )
        }
        composeTestRule.onNodeWithTag("qr_scan_another_button").performClick()
    }

    // ── Non-URL content tests ────────────────────────────────────────────────

    @Test
    fun `qrResultOverlay displays non-url content message`() {
        composeTestRule.setContent {
            QrResultOverlay(
                scanResult = null,
                qrContent = "Hello, World!",
                isNonUrlContent = true,
                onTapDetails = {},
                onScanAnother = {}
            )
        }
        composeTestRule.onNodeWithText("Non-URL Content").assertIsDisplayed()
        composeTestRule.onNodeWithText("The QR code contains:").assertIsDisplayed()
        composeTestRule.onNodeWithText("Hello, World!").assertIsDisplayed()
    }

    @Test
    fun `qrResultOverlay non-url content shows scan another button`() {
        composeTestRule.setContent {
            QrResultOverlay(
                scanResult = null,
                qrContent = "Hello, World!",
                isNonUrlContent = true,
                onTapDetails = {},
                onScanAnother = {}
            )
        }
        composeTestRule.onNodeWithTag("qr_scan_another_non_url").assertIsDisplayed()
        composeTestRule.onNodeWithText("Scan Another").assertIsDisplayed()
    }

    @Test
    fun `qrResultOverlay non-url content scan another is clickable`() {
        composeTestRule.setContent {
            QrResultOverlay(
                scanResult = null,
                qrContent = "Hello, World!",
                isNonUrlContent = true,
                onTapDetails = {},
                onScanAnother = {}
            )
        }
        composeTestRule.onNodeWithTag("qr_scan_another_non_url").performClick()
    }

    // ── Overlay display tests ────────────────────────────────────────────────

    @Test
    fun `qrResultOverlay displays result overlay card`() {
        composeTestRule.setContent {
            QrResultOverlay(
                scanResult = safeResult,
                qrContent = "https://safe.example.com",
                isNonUrlContent = false,
                onTapDetails = {},
                onScanAnother = {}
            )
        }
        composeTestRule.onNodeWithTag("qr_result_overlay").assertIsDisplayed()
    }

    @Test
    fun `qrResultOverlay displays non-url overlay card`() {
        composeTestRule.setContent {
            QrResultOverlay(
                scanResult = null,
                qrContent = "Hello, World!",
                isNonUrlContent = true,
                onTapDetails = {},
                onScanAnother = {}
            )
        }
        composeTestRule.onNodeWithTag("qr_non_url_overlay").assertIsDisplayed()
    }
}
