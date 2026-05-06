package com.phishguard.ui.threat

import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.phishguard.data.entity.ThreatHistoryEntity
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class ThreatDashboardScreenTest {

    @get:Rule
    val composeTestRule = createComposeRule()

    private lateinit var viewModel: ThreatDashboardViewModel

    @Before
    fun setUp() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        viewModel = ThreatDashboardViewModel(context as android.app.Application)
    }

    @Test
    fun dashboard_displays_summary_cards() {
        composeTestRule.setContent {
            ThreatDashboardScreen(viewModel = viewModel)
        }

        composeTestRule.onNodeWithText("Blocked Today").assertExists()
        composeTestRule.onNodeWithText("Total Threats").assertExists()
    }

    @Test
    fun dashboard_displays_threat_timeline() {
        composeTestRule.setContent {
            ThreatDashboardScreen(viewModel = viewModel)
        }

        composeTestRule.onNodeWithText("Threat Timeline").assertExists()
    }

    @Test
    fun dashboard_shows_empty_state_when_no_threats() {
        composeTestRule.setContent {
            ThreatDashboardScreen(viewModel = viewModel)
        }

        composeTestRule.onNodeWithText("No threats detected").assertExists()
    }

    @Test
    fun dashboard_displays_threat_entries() {
        val threats = listOf(
            ThreatHistoryEntity(
                id = 1,
                url = "https://phishing.example.com",
                domain = "phishing.example.com",
                riskLevel = "Critical",
                riskScore = 0.95,
                source = "Notification",
                actionTaken = "Blocked",
                sourceAppPackage = "com.whatsapp",
                sourceAppName = "WhatsApp",
                resultJson = "{}",
                ruleMatchCount = 3,
                scanDurationMs = 150,
                detectedAt = System.currentTimeMillis()
            )
        )
        viewModel.setThreats(threats)

        composeTestRule.setContent {
            ThreatDashboardScreen(viewModel = viewModel)
        }

        composeTestRule.onNodeWithText("phishing.example.com").assertExists()
        composeTestRule.onNodeWithText("Critical").assertExists()
        composeTestRule.onNodeWithText("Blocked").assertExists()
    }

    @Test
    fun dashboard_filter_by_source_works() {
        val threats = listOf(
            ThreatHistoryEntity(
                id = 1,
                url = "https://phishing1.example.com",
                domain = "phishing1.example.com",
                riskLevel = "High",
                riskScore = 0.75,
                source = "Notification",
                actionTaken = "Warned",
                sourceAppPackage = "com.whatsapp",
                sourceAppName = "WhatsApp",
                resultJson = "{}",
                ruleMatchCount = 2,
                scanDurationMs = 100,
                detectedAt = System.currentTimeMillis()
            ),
            ThreatHistoryEntity(
                id = 2,
                url = "https://phishing2.example.com",
                domain = "phishing2.example.com",
                riskLevel = "Critical",
                riskScore = 0.95,
                source = "VPN",
                actionTaken = "Blocked",
                sourceAppPackage = "com.android.chrome",
                sourceAppName = "Chrome",
                resultJson = "{}",
                ruleMatchCount = 4,
                scanDurationMs = 200,
                detectedAt = System.currentTimeMillis()
            )
        )
        viewModel.setThreats(threats)

        composeTestRule.setContent {
            ThreatDashboardScreen(viewModel = viewModel)
        }

        // Apply filter by source
        composeTestRule.onNodeWithText("Filter").performClick()
        composeTestRule.onNodeWithText("VPN").performClick()

        composeTestRule.onNodeWithText("phishing2.example.com").assertExists()
        composeTestRule.onNodeWithText("phishing1.example.com").assertDoesNotExist()
    }

    @Test
    fun dashboard_filter_by_risk_level_works() {
        val threats = listOf(
            ThreatHistoryEntity(
                id = 1,
                url = "https://phishing1.example.com",
                domain = "phishing1.example.com",
                riskLevel = "Low",
                riskScore = 0.2,
                source = "Screen",
                actionTaken = "Allowed",
                resultJson = "{}",
                ruleMatchCount = 1,
                scanDurationMs = 50,
                detectedAt = System.currentTimeMillis()
            ),
            ThreatHistoryEntity(
                id = 2,
                url = "https://phishing2.example.com",
                domain = "phishing2.example.com",
                riskLevel = "Critical",
                riskScore = 0.95,
                source = "VPN",
                actionTaken = "Blocked",
                resultJson = "{}",
                ruleMatchCount = 4,
                scanDurationMs = 200,
                detectedAt = System.currentTimeMillis()
            )
        )
        viewModel.setThreats(threats)

        composeTestRule.setContent {
            ThreatDashboardScreen(viewModel = viewModel)
        }

        // Apply filter by risk level
        composeTestRule.onNodeWithText("Filter").performClick()
        composeTestRule.onNodeWithText("Critical").performClick()

        composeTestRule.onNodeWithText("phishing2.example.com").assertExists()
        composeTestRule.onNodeWithText("phishing1.example.com").assertDoesNotExist()
    }

    @Test
    fun dashboard_search_by_domain_works() {
        val threats = listOf(
            ThreatHistoryEntity(
                id = 1,
                url = "https://phishing.example.com",
                domain = "phishing.example.com",
                riskLevel = "Critical",
                riskScore = 0.95,
                source = "VPN",
                actionTaken = "Blocked",
                resultJson = "{}",
                ruleMatchCount = 4,
                scanDurationMs = 200,
                detectedAt = System.currentTimeMillis()
            ),
            ThreatHistoryEntity(
                id = 2,
                url = "https://safe.example.com",
                domain = "safe.example.com",
                riskLevel = "Low",
                riskScore = 0.1,
                source = "Screen",
                actionTaken = "Allowed",
                resultJson = "{}",
                ruleMatchCount = 0,
                scanDurationMs = 50,
                detectedAt = System.currentTimeMillis()
            )
        )
        viewModel.setThreats(threats)

        composeTestRule.setContent {
            ThreatDashboardScreen(viewModel = viewModel)
        }

        // Search for phishing domain
        composeTestRule.onNodeWithTag("search_field").performTextInput("phishing")

        composeTestRule.onNodeWithText("phishing.example.com").assertExists()
        composeTestRule.onNodeWithText("safe.example.com").assertDoesNotExist()
    }

    @Test
    fun dashboard_threat_export_works() {
        val threats = listOf(
            ThreatHistoryEntity(
                id = 1,
                url = "https://phishing.example.com",
                domain = "phishing.example.com",
                riskLevel = "Critical",
                riskScore = 0.95,
                source = "Notification",
                actionTaken = "Blocked",
                sourceAppPackage = "com.whatsapp",
                sourceAppName = "WhatsApp",
                resultJson = "{}",
                ruleMatchCount = 3,
                scanDurationMs = 150,
                detectedAt = System.currentTimeMillis()
            )
        )
        viewModel.setThreats(threats)

        composeTestRule.setContent {
            ThreatDashboardScreen(viewModel = viewModel)
        }

        composeTestRule.onNodeWithText("Export").performClick()

        // Verify export dialog appears
        composeTestRule.onNodeWithText("Export Complete").assertExists()
    }

    @Test
    fun dashboard_shows_threat_statistics() {
        composeTestRule.setContent {
            ThreatDashboardScreen(viewModel = viewModel)
        }

        composeTestRule.onNodeWithText("Threats by Source").assertExists()
    }

    @Test
    fun dashboard_threat_count_matches_actual_data() {
        val threats = (1..5).map { i ->
            ThreatHistoryEntity(
                id = i.toLong(),
                url = "https://phishing$i.example.com",
                domain = "phishing$i.example.com",
                riskLevel = "Critical",
                riskScore = 0.95,
                source = "VPN",
                actionTaken = "Blocked",
                resultJson = "{}",
                ruleMatchCount = 3,
                scanDurationMs = 150,
                detectedAt = System.currentTimeMillis()
            )
        }
        viewModel.setThreats(threats)

        composeTestRule.setContent {
            ThreatDashboardScreen(viewModel = viewModel)
        }

        composeTestRule.onNodeWithText("5").assertExists() // Total Threats count
    }

    @Test
    fun dashboard_shows_threat_source_icons() {
        val threats = listOf(
            ThreatHistoryEntity(
                id = 1,
                url = "https://phishing.example.com",
                domain = "phishing.example.com",
                riskLevel = "Critical",
                riskScore = 0.95,
                source = "Screen",
                actionTaken = "Blocked",
                resultJson = "{}",
                ruleMatchCount = 3,
                scanDurationMs = 150,
                detectedAt = System.currentTimeMillis()
            ),
            ThreatHistoryEntity(
                id = 2,
                url = "https://phishing2.example.com",
                domain = "phishing2.example.com",
                riskLevel = "High",
                riskScore = 0.75,
                source = "Notification",
                actionTaken = "Warned",
                resultJson = "{}",
                ruleMatchCount = 2,
                scanDurationMs = 100,
                detectedAt = System.currentTimeMillis()
            ),
            ThreatHistoryEntity(
                id = 3,
                url = "https://phishing3.example.com",
                domain = "phishing3.example.com",
                riskLevel = "Medium",
                riskScore = 0.5,
                source = "Clipboard",
                actionTaken = "Warned",
                resultJson = "{}",
                ruleMatchCount = 1,
                scanDurationMs = 80,
                detectedAt = System.currentTimeMillis()
            ),
            ThreatHistoryEntity(
                id = 4,
                url = "https://phishing4.example.com",
                domain = "phishing4.example.com",
                riskLevel = "Critical",
                riskScore = 0.95,
                source = "VPN",
                actionTaken = "Blocked",
                resultJson = "{}",
                ruleMatchCount = 4,
                scanDurationMs = 200,
                detectedAt = System.currentTimeMillis()
            )
        )
        viewModel.setThreats(threats)

        composeTestRule.setContent {
            ThreatDashboardScreen(viewModel = viewModel)
        }

        // Verify all source types are displayed
        composeTestRule.onNodeWithText("Screen").assertExists()
        composeTestRule.onNodeWithText("Notification").assertExists()
        composeTestRule.onNodeWithText("Clipboard").assertExists()
        composeTestRule.onNodeWithText("VPN").assertExists()
    }

    @Test
    fun dashboard_clear_all_threats_works() {
        val threats = listOf(
            ThreatHistoryEntity(
                id = 1,
                url = "https://phishing.example.com",
                domain = "phishing.example.com",
                riskLevel = "Critical",
                riskScore = 0.95,
                source = "VPN",
                actionTaken = "Blocked",
                resultJson = "{}",
                ruleMatchCount = 4,
                scanDurationMs = 200,
                detectedAt = System.currentTimeMillis()
            )
        )
        viewModel.setThreats(threats)

        composeTestRule.setContent {
            ThreatDashboardScreen(viewModel = viewModel)
        }

        composeTestRule.onNodeWithText("Clear all").performClick()
        composeTestRule.onNodeWithText("Clear All").performClick()

        composeTestRule.onNodeWithText("No threats detected").assertExists()
    }
}
