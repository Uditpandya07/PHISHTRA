/**
 * Compose UI tests for NotificationAppConfigScreen.
 *
 * AGENT_ANDROID — Sprint 16: Per-app notification scanning configuration (S16-T4)
 *
 * Tests:
 * - App list display with toggle switches
 * - Toggle scanning enabled/disabled
 * - Search/filter by app name
 * - Recommended apps section
 * - Empty state display
 * - Warning text display
 * - Navigation back
 */
package com.phishguard.ui.notification

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextClearance
import androidx.compose.ui.test.performTextInput
import com.phishguard.data.entity.NotificationAppConfig
import org.junit.Before
import org.junit.Rule
import org.junit.Test

/**
 * UI tests for NotificationAppConfigScreen.
 */
class NotificationAppConfigScreenTest {

    @get:Rule
    val composeTestRule = createComposeRule()

    // Sample app configs for testing
    private val whatsAppConfig = NotificationAppConfig(
        packageName = "com.whatsapp",
        appDisplayName = "WhatsApp",
        scanningEnabled = true,
        warningsEnabled = true,
        blockBeforeOpenEnabled = true
    )

    private val signalConfig = NotificationAppConfig(
        packageName = "org.thoughtcrime.securesms",
        appDisplayName = "Signal",
        scanningEnabled = true,
        warningsEnabled = true,
        blockBeforeOpenEnabled = false
    )

    private val telegramConfig = NotificationAppConfig(
        packageName = "org.telegram.messenger",
        appDisplayName = "Telegram",
        scanningEnabled = false,
        warningsEnabled = false,
        blockBeforeOpenEnabled = false
    )

    private val apps = listOf(whatsAppConfig, signalConfig, telegramConfig)

    @Before
    fun setUp() {
        // Default compose content
    }

    @Test
    fun `screen displays title and summary`() {
        composeTestRule.setContent {
            NotificationAppConfigScreen(
                onNavigateBack = {},
                apps = apps,
                recommendedAppPackages = setOf(
                    "com.whatsapp",
                    "org.thoughtcrime.securesms",
                    "org.telegram.messenger"
                ),
                systemAppPackages = emptySet(),
                searchQuery = "",
                onSearchQueryChanged = {},
                onScanningEnabledChanged = { _, _ -> },
                onWarningsEnabledChanged = { _, _ -> },
                onBlockBeforeOpenChanged = { _, _ -> }
            )
        }

        composeTestRule.onNodeWithText("Notification App Settings")
            .assertIsDisplayed()
        composeTestRule.onNodeWithText("Choose which apps' notifications to scan for phishing URLs")
            .assertIsDisplayed()
    }

    @Test
    fun `displays app list with toggle switches`() {
        composeTestRule.setContent {
            NotificationAppConfigScreen(
                onNavigateBack = {},
                apps = apps,
                recommendedAppPackages = setOf(
                    "com.whatsapp",
                    "org.thoughtcrime.securesms",
                    "org.telegram.messenger"
                ),
                systemAppPackages = emptySet(),
                searchQuery = "",
                onSearchQueryChanged = {},
                onScanningEnabledChanged = { _, _ -> },
                onWarningsEnabledChanged = { _, _ -> },
                onBlockBeforeOpenChanged = { _, _ -> }
            )
        }

        // Verify all apps are displayed
        composeTestRule.onNodeWithText("WhatsApp").assertIsDisplayed()
        composeTestRule.onNodeWithText("Signal").assertIsDisplayed()
        composeTestRule.onNodeWithText("Telegram").assertIsDisplayed()
    }

    @Test
    fun `displays recommended section header`() {
        composeTestRule.setContent {
            NotificationAppConfigScreen(
                onNavigateBack = {},
                apps = apps,
                recommendedAppPackages = setOf(
                    "com.whatsapp",
                    "org.thoughtcrime.securesms",
                    "org.telegram.messenger"
                ),
                systemAppPackages = emptySet(),
                searchQuery = "",
                onSearchQueryChanged = {},
                onScanningEnabledChanged = { _, _ -> },
                onWarningsEnabledChanged = { _, _ -> },
                onBlockBeforeOpenChanged = { _, _ -> }
            )
        }

        composeTestRule.onNodeWithText("Recommended").assertIsDisplayed()
        composeTestRule.onNodeWithText("Messaging, social, and email apps")
            .assertIsDisplayed()
    }

    @Test
    fun `displays warning text`() {
        composeTestRule.setContent {
            NotificationAppConfigScreen(
                onNavigateBack = {},
                apps = apps,
                recommendedAppPackages = setOf(
                    "com.whatsapp",
                    "org.thoughtcrime.securesms",
                    "org.telegram.messenger"
                ),
                systemAppPackages = emptySet(),
                searchQuery = "",
                onSearchQueryChanged = {},
                onScanningEnabledChanged = { _, _ -> },
                onWarningsEnabledChanged = { _, _ -> },
                onBlockBeforeOpenChanged = { _, _ -> }
            )
        }

        composeTestRule.onNodeWithText(
            "Disabling scanning for an app means PhishGuard cannot detect phishing URLs in that app's notifications"
        ).assertIsDisplayed()
    }

    @Test
    fun `search filters app list`() {
        var searchQuery = ""
        composeTestRule.setContent {
            NotificationAppConfigScreen(
                onNavigateBack = {},
                apps = if (searchQuery.isEmpty()) apps
                        else apps.filter {
                            it.appDisplayName.contains(searchQuery, ignoreCase = true)
                        },
                recommendedAppPackages = setOf(
                    "com.whatsapp",
                    "org.thoughtcrime.securesms",
                    "org.telegram.messenger"
                ),
                systemAppPackages = emptySet(),
                searchQuery = searchQuery,
                onSearchQueryChanged = { searchQuery = it },
                onScanningEnabledChanged = { _, _ -> },
                onWarningsEnabledChanged = { _, _ -> },
                onBlockBeforeOpenChanged = { _, _ -> }
            )
        }

        // Initially all apps visible
        composeTestRule.onNodeWithText("WhatsApp").assertIsDisplayed()
        composeTestRule.onNodeWithText("Signal").assertIsDisplayed()
        composeTestRule.onNodeWithText("Telegram").assertIsDisplayed()

        // Search for "whats"
        composeTestRule.onNodeWithTag("search_input")
            .performTextInput("whats")

        composeTestRule.onNodeWithText("WhatsApp").assertIsDisplayed()
        composeTestRule.onNodeWithText("Signal").assertIsNotDisplayed()
        composeTestRule.onNodeWithText("Telegram").assertIsNotDisplayed()
    }

    @Test
    fun `search with no matches shows empty state`() {
        var searchQuery = ""
        composeTestRule.setContent {
            NotificationAppConfigScreen(
                onNavigateBack = {},
                apps = if (searchQuery.isEmpty()) apps
                        else apps.filter {
                            it.appDisplayName.contains(searchQuery, ignoreCase = true)
                        },
                recommendedAppPackages = setOf(
                    "com.whatsapp",
                    "org.thoughtcrime.securesms",
                    "org.telegram.messenger"
                ),
                systemAppPackages = emptySet(),
                searchQuery = searchQuery,
                onSearchQueryChanged = { searchQuery = it },
                onScanningEnabledChanged = { _, _ -> },
                onWarningsEnabledChanged = { _, _ -> },
                onBlockBeforeOpenChanged = { _, _ -> }
            )
        }

        // Search for non-existent app
        composeTestRule.onNodeWithTag("search_input")
            .performTextInput("zzzzz")

        composeTestRule.onNodeWithText("No apps matching").assertIsDisplayed()
    }

    @Test
    fun `clear search shows all apps`() {
        var searchQuery = ""
        composeTestRule.setContent {
            NotificationAppConfigScreen(
                onNavigateBack = {},
                apps = if (searchQuery.isEmpty()) apps
                        else apps.filter {
                            it.appDisplayName.contains(searchQuery, ignoreCase = true)
                        },
                recommendedAppPackages = setOf(
                    "com.whatsapp",
                    "org.thoughtcrime.securesms",
                    "org.telegram.messenger"
                ),
                systemAppPackages = emptySet(),
                searchQuery = searchQuery,
                onSearchQueryChanged = { searchQuery = it },
                onScanningEnabledChanged = { _, _ -> },
                onWarningsEnabledChanged = { _, _ -> },
                onBlockBeforeOpenChanged = { _, _ -> }
            )
        }

        // Search for "whats"
        composeTestRule.onNodeWithTag("search_input")
            .performTextInput("whats")

        // Clear search
        composeTestRule.onNodeWithTag("search_input")
            .performTextClearance()

        // All apps should be visible again
        composeTestRule.onNodeWithText("WhatsApp").assertIsDisplayed()
        composeTestRule.onNodeWithText("Signal").assertIsDisplayed()
        composeTestRule.onNodeWithText("Telegram").assertIsDisplayed()
    }

    @Test
    fun `empty state is shown when no apps`() {
        composeTestRule.setContent {
            NotificationAppConfigScreen(
                onNavigateBack = {},
                apps = emptyList(),
                recommendedAppPackages = emptySet(),
                systemAppPackages = emptySet(),
                searchQuery = "",
                onSearchQueryChanged = {},
                onScanningEnabledChanged = { _, _ -> },
                onWarningsEnabledChanged = { _, _ -> },
                onBlockBeforeOpenChanged = { _, _ -> }
            )
        }

        composeTestRule.onNodeWithText("No apps found").assertIsDisplayed()
        composeTestRule.onNodeWithText(
            "Notifications from apps will appear here after they send a notification"
        ).assertIsDisplayed()
    }

    @Test
    fun `toggle scanning calls callback`() {
        var toggledPackage = ""
        var toggledValue = false

        composeTestRule.setContent {
            NotificationAppConfigScreen(
                onNavigateBack = {},
                apps = apps,
                recommendedAppPackages = setOf(
                    "com.whatsapp",
                    "org.thoughtcrime.securesms",
                    "org.telegram.messenger"
                ),
                systemAppPackages = emptySet(),
                searchQuery = "",
                onSearchQueryChanged = {},
                onScanningEnabledChanged = { pkg, enabled ->
                    toggledPackage = pkg
                    toggledValue = enabled
                },
                onWarningsEnabledChanged = { _, _ -> },
                onBlockBeforeOpenChanged = { _, _ -> }
            )
        }

        // Toggle WhatsApp scanning off
        composeTestRule.onNodeWithTag("scanning_toggle_com.whatsapp")
            .performClick()

        assert(toggledPackage == "com.whatsapp")
        assert(!toggledValue)
    }

    @Test
    fun `toggle warnings calls callback`() {
        var toggledPackage = ""
        var toggledValue = false

        composeTestRule.setContent {
            NotificationAppConfigScreen(
                onNavigateBack = {},
                apps = apps,
                recommendedAppPackages = setOf(
                    "com.whatsapp",
                    "org.thoughtcrime.securesms",
                    "org.telegram.messenger"
                ),
                systemAppPackages = emptySet(),
                searchQuery = "",
                onSearchQueryChanged = {},
                onScanningEnabledChanged = { _, _ -> },
                onWarningsEnabledChanged = { pkg, enabled ->
                    toggledPackage = pkg
                    toggledValue = enabled
                },
                onBlockBeforeOpenChanged = { _, _ -> }
            )
        }

        // Toggle WhatsApp warnings off
        composeTestRule.onNodeWithTag("warnings_toggle_com.whatsapp")
            .performClick()

        assert(toggledPackage == "com.whatsapp")
        assert(!toggledValue)
    }

    @Test
    fun `toggle block before open calls callback`() {
        var toggledPackage = ""
        var toggledValue = false

        composeTestRule.setContent {
            NotificationAppConfigScreen(
                onNavigateBack = {},
                apps = apps,
                recommendedAppPackages = setOf(
                    "com.whatsapp",
                    "org.thoughtcrime.securesms",
                    "org.telegram.messenger"
                ),
                systemAppPackages = emptySet(),
                searchQuery = "",
                onSearchQueryChanged = {},
                onScanningEnabledChanged = { _, _ -> },
                onWarningsEnabledChanged = { _, _ -> },
                onBlockBeforeOpenChanged = { pkg, enabled ->
                    toggledPackage = pkg
                    toggledValue = enabled
                },
            )
        }

        // Toggle WhatsApp block before open off
        composeTestRule.onNodeWithTag("block_before_open_toggle_com.whatsapp")
            .performClick()

        assert(toggledPackage == "com.whatsapp")
        assert(!toggledValue)
    }

    @Test
    fun `back button calls onNavigateBack`() {
        var navigatedBack = false

        composeTestRule.setContent {
            NotificationAppConfigScreen(
                onNavigateBack = { navigatedBack = true },
                apps = apps,
                recommendedAppPackages = setOf(
                    "com.whatsapp",
                    "org.thoughtcrime.securesms",
                    "org.telegram.messenger"
                ),
                systemAppPackages = emptySet(),
                searchQuery = "",
                onSearchQueryChanged = {},
                onScanningEnabledChanged = { _, _ -> },
                onWarningsEnabledChanged = { _, _ -> },
                onBlockBeforeOpenChanged = { _, _ -> }
            )
        }

        composeTestRule.onNodeWithTag("back_button")
            .performClick()

        assert(navigatedBack)
    }

    @Test
    fun `displays about section`() {
        composeTestRule.setContent {
            NotificationAppConfigScreen(
                onNavigateBack = {},
                apps = apps,
                recommendedAppPackages = setOf(
                    "com.whatsapp",
                    "org.thoughtcrime.securesms",
                    "org.telegram.messenger"
                ),
                systemAppPackages = emptySet(),
                searchQuery = "",
                onSearchQueryChanged = {},
                onScanningEnabledChanged = { _, _ -> },
                onWarningsEnabledChanged = { _, _ -> },
                onBlockBeforeOpenChanged = { _, _ -> }
            )
        }

        composeTestRule.onNodeWithText("About Notification Scanning")
            .assertIsDisplayed()
        composeTestRule.onNodeWithText(
            "PhishGuard scans URLs in notifications from selected apps to detect phishing attempts before you open them. Only URLs are extracted — no message content is stored or sent anywhere."
        ).assertIsDisplayed()
    }

    @Test
    fun `displays scanning status for each app`() {
        composeTestRule.setContent {
            NotificationAppConfigScreen(
                onNavigateBack = {},
                apps = apps,
                recommendedAppPackages = setOf(
                    "com.whatsapp",
                    "org.thoughtcrime.securesms",
                    "org.telegram.messenger"
                ),
                systemAppPackages = emptySet(),
                searchQuery = "",
                onSearchQueryChanged = {},
                onScanningEnabledChanged = { _, _ -> },
                onWarningsEnabledChanged = { _, _ -> },
                onBlockBeforeOpenChanged = { _, _ -> }
            )
        }

        // WhatsApp: scanning enabled
        composeTestRule.onNodeWithText("Scanning enabled").assertIsDisplayed()

        // Telegram: scanning disabled
        composeTestRule.onNodeWithText("Scanning disabled").assertIsDisplayed()
    }

    @Test
    fun `displays warning notifications status for each app`() {
        composeTestRule.setContent {
            NotificationAppConfigScreen(
                onNavigateBack = {},
                apps = apps,
                recommendedAppPackages = setOf(
                    "com.whatsapp",
                    "org.thoughtcrime.securesms",
                    "org.telegram.messenger"
                ),
                systemAppPackages = emptySet(),
                searchQuery = "",
                onSearchQueryChanged = {},
                onScanningEnabledChanged = { _, _ -> },
                onWarningsEnabledChanged = { _, _ -> },
                onBlockBeforeOpenChanged = { _, _ -> }
            )
        }

        // WhatsApp: warnings enabled
        composeTestRule.onNodeWithText("Warning notifications").assertIsDisplayed()

        // Telegram: warnings disabled
        composeTestRule.onNodeWithText("Warning notifications disabled").assertIsDisplayed()
    }

    @Test
    fun `displays block before open status for each app`() {
        composeTestRule.setContent {
            NotificationAppConfigScreen(
                onNavigateBack = {},
                apps = apps,
                recommendedAppPackages = setOf(
                    "com.whatsapp",
                    "org.thoughtcrime.securesms",
                    "org.telegram.messenger"
                ),
                systemAppPackages = emptySet(),
                searchQuery = "",
                onSearchQueryChanged = {},
                onScanningEnabledChanged = { _, _ -> },
                onWarningsEnabledChanged = { _, _ -> },
                onBlockBeforeOpenChanged = { _, _ -> }
            )
        }

        // WhatsApp: block before open enabled
        composeTestRule.onNodeWithText("Block before open").assertIsDisplayed()
    }

    @Test
    fun `search is case-insensitive`() {
        var searchQuery = ""
        composeTestRule.setContent {
            NotificationAppConfigScreen(
                onNavigateBack = {},
                apps = if (searchQuery.isEmpty()) apps
                        else apps.filter {
                            it.appDisplayName.contains(searchQuery, ignoreCase = true)
                        },
                recommendedAppPackages = setOf(
                    "com.whatsapp",
                    "org.thoughtcrime.securesms",
                    "org.telegram.messenger"
                ),
                systemAppPackages = emptySet(),
                searchQuery = searchQuery,
                onSearchQueryChanged = { searchQuery = it },
                onScanningEnabledChanged = { _, _ -> },
                onWarningsEnabledChanged = { _, _ -> },
                onBlockBeforeOpenChanged = { _, _ -> }
            )
        }

        // Search with uppercase
        composeTestRule.onNodeWithTag("search_input")
            .performTextInput("WHATSAPP")

        composeTestRule.onNodeWithText("WhatsApp").assertIsDisplayed()
    }

    @Test
    fun `system apps section is shown when system apps exist`() {
        val systemApp = NotificationAppConfig(
            packageName = "com.android.systemui",
            appDisplayName = "System UI",
            scanningEnabled = false,
            warningsEnabled = false,
            blockBeforeOpenEnabled = false
        )

        composeTestRule.setContent {
            NotificationAppConfigScreen(
                onNavigateBack = {},
                apps = apps + systemApp,
                recommendedAppPackages = setOf(
                    "com.whatsapp",
                    "org.thoughtcrime.securesms",
                    "org.telegram.messenger"
                ),
                systemAppPackages = setOf("com.android.systemui"),
                searchQuery = "",
                onSearchQueryChanged = {},
                onScanningEnabledChanged = { _, _ -> },
                onWarningsEnabledChanged = { _, _ -> },
                onBlockBeforeOpenChanged = { _, _ -> }
            )
        }

        composeTestRule.onNodeWithText("System Apps").assertIsDisplayed()
        composeTestRule.onNodeWithText("System UI").assertIsDisplayed()
    }
}
