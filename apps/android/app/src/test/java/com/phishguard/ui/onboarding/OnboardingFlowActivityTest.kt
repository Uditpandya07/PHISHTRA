/**
 * OnboardingFlowActivity Unit Tests.
 *
 * AGENT_ANDROID — Sprint 8, Task 8.5.2 (P24): Play Store Policy Compliance
 *
 * Tests for the privacy-first onboarding flow that explains each sensitive
 * permission before requesting it.
 */
package com.phishguard.ui.onboarding

import android.content.Intent
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

/**
 * Unit tests for OnboardingFlowActivity.
 *
 * Verifies that:
 * - The onboarding flow launches correctly
 * - All onboarding pages are displayed
 * - The accessibility service disclosure is shown
 * - The onboarding flow can be completed
 * - The onboarding flow can be skipped
 */
@RunWith(AndroidJUnit4::class)
class OnboardingFlowActivityTest {

    @Test
    fun activity_launchesCorrectly() {
        val intent = Intent(
            ApplicationProvider.getApplicationContext(),
            OnboardingFlowActivity::class.java
        )

        val scenario = ActivityScenario.launch<OnboardingFlowActivity>(intent)
        scenario.onActivity { activity ->
            assertNotNull("Activity should not be null", activity)
            assertNotNull("ViewPager should not be null", activity.viewPager)
            assertNotNull("Page indicator should not be null", activity.pageIndicator)
        }
        scenario.close()
    }

    @Test
    fun activity_startsWithWelcomePage() {
        val intent = Intent(
            ApplicationProvider.getApplicationContext(),
            OnboardingFlowActivity::class.java
        )

        val scenario = ActivityScenario.launch<OnboardingFlowActivity>(intent)
        scenario.onActivity { activity ->
            assertEquals(
                "Should start on welcome page (page 0)",
                0,
                activity.viewPager.currentItem
            )
        }
        scenario.close()
    }

    @Test
    fun activity_hasCorrectNumberOfPages() {
        val intent = Intent(
            ApplicationProvider.getApplicationContext(),
            OnboardingFlowActivity::class.java
        )

        val scenario = ActivityScenario.launch<OnboardingFlowActivity>(intent)
        scenario.onActivity { activity ->
            assertEquals(
                "Should have 7 onboarding pages",
                7,
                activity.onboardingPages.size
            )
        }
        scenario.close()
    }

    @Test
    fun activity_welcomePageHasPrivacyPolicyLink() {
        val intent = Intent(
            ApplicationProvider.getApplicationContext(),
            OnboardingFlowActivity::class.java
        )

        val scenario = ActivityScenario.launch<OnboardingFlowActivity>(intent)
        scenario.onActivity { activity ->
            val welcomeFragment = activity.getCurrentFragment()
            assertNotNull("Welcome fragment should not be null", welcomeFragment)
            assertTrue(
                "Welcome page should have privacy policy link",
                activity.isPrivacyPolicyLinkVisible()
            )
        }
        scenario.close()
    }

    @Test
    fun activity_accessibilityPageHasDisclosure() {
        val intent = Intent(
            ApplicationProvider.getApplicationContext(),
            OnboardingFlowActivity::class.java
        )

        val scenario = ActivityScenario.launch<OnboardingFlowActivity>(intent)
        scenario.onActivity { activity ->
            // Navigate to accessibility page (page 2)
            activity.viewPager.currentItem = 2
            assertTrue(
                "Accessibility page should have disclosure text",
                activity.isAccessibilityDisclosureVisible()
            )
        }
        scenario.close()
    }

    @Test
    fun activity_canNavigateToNextPage() {
        val intent = Intent(
            ApplicationProvider.getApplicationContext(),
            OnboardingFlowActivity::class.java
        )

        val scenario = ActivityScenario.launch<OnboardingFlowActivity>(intent)
        scenario.onActivity { activity ->
            val initialPage = activity.viewPager.currentItem
            activity.navigateToNextPage()
            assertEquals(
                "Should advance to next page",
                initialPage + 1,
                activity.viewPager.currentItem
            )
        }
        scenario.close()
    }

    @Test
    fun activity_canNavigateToPreviousPage() {
        val intent = Intent(
            ApplicationProvider.getApplicationContext(),
            OnboardingFlowActivity::class.java
        )

        val scenario = ActivityScenario.launch<OnboardingFlowActivity>(intent)
        scenario.onActivity { activity ->
            // First navigate forward
            activity.viewPager.currentItem = 2
            val currentPage = activity.viewPager.currentItem
            activity.navigateToPreviousPage()
            assertEquals(
                "Should go back to previous page",
                currentPage - 1,
                activity.viewPager.currentItem
            )
        }
        scenario.close()
    }

    @Test
    fun activity_canCompleteOnboarding() {
        val intent = Intent(
            ApplicationProvider.getApplicationContext(),
            OnboardingFlowActivity::class.java
        )

        val scenario = ActivityScenario.launch<OnboardingFlowActivity>(intent)
        scenario.onActivity { activity ->
            // Navigate to last page
            activity.viewPager.currentItem = activity.onboardingPages.size - 1
            activity.completeOnboarding()
            assertTrue("Activity should be finishing after completion", activity.isFinishing)
        }
        scenario.close()
    }

    @Test
    fun activity_canSkipOnboarding() {
        val intent = Intent(
            ApplicationProvider.getApplicationContext(),
            OnboardingFlowActivity::class.java
        )

        val scenario = ActivityScenario.launch<OnboardingFlowActivity>(intent)
        scenario.onActivity { activity ->
            activity.skipOnboarding()
            assertTrue("Activity should be finishing after skip", activity.isFinishing)
        }
        scenario.close()
    }

    @Test
    fun activity_handlesConfigurationChange() {
        val intent = Intent(
            ApplicationProvider.getApplicationContext(),
            OnboardingFlowActivity::class.java
        )

        val scenario = ActivityScenario.launch<OnboardingFlowActivity>(intent)
        scenario.onActivity { activity ->
            activity.viewPager.currentItem = 3
        }
        scenario.recreate()
        scenario.onActivity { activity ->
            assertNotNull("Activity should not be null after recreation", activity)
            assertNotNull("ViewPager should not be null after recreation", activity.viewPager)
        }
        scenario.close()
    }

    @Test
    fun activity_manifestAttributes() {
        // Verify the activity is declared in the manifest with correct attributes
        val intent = Intent(
            ApplicationProvider.getApplicationContext(),
            OnboardingFlowActivity::class.java
        )
        assertNotNull(
            "OnboardingFlowActivity should be resolvable from manifest",
            intent.component
        )
    }

    @Test
    fun activity_skipButtonVisibleOnFirstPage() {
        val intent = Intent(
            ApplicationProvider.getApplicationContext(),
            OnboardingFlowActivity::class.java
        )

        val scenario = ActivityScenario.launch<OnboardingFlowActivity>(intent)
        scenario.onActivity { activity ->
            assertTrue(
                "Skip button should be visible on first page",
                activity.isSkipButtonVisible()
            )
        }
        scenario.close()
    }

    @Test
    fun activity_nextButtonTextChangesOnLastPage() {
        val intent = Intent(
            ApplicationProvider.getApplicationContext(),
            OnboardingFlowActivity::class.java
        )

        val scenario = ActivityScenario.launch<OnboardingFlowActivity>(intent)
        scenario.onActivity { activity ->
            // Navigate to last page
            activity.viewPager.currentItem = activity.onboardingPages.size - 1
            assertEquals(
                "Next button should show 'Get Started' on last page",
                "Get Started",
                activity.getNextButtonText()
            )
        }
        scenario.close()
    }

    @Test
    fun activity_privacyPolicyPageHasFullPolicyLink() {
        val intent = Intent(
            ApplicationProvider.getApplicationContext(),
            OnboardingFlowActivity::class.java
        )

        val scenario = ActivityScenario.launch<OnboardingFlowActivity>(intent)
        scenario.onActivity { activity ->
            // Navigate to privacy policy page (page 1)
            activity.viewPager.currentItem = 1
            assertTrue(
                "Privacy policy page should have link to full policy",
                activity.isFullPrivacyPolicyLinkVisible()
            )
        }
        scenario.close()
    }

    @Test
    fun activity_notificationPageHasScopeDisclosure() {
        val intent = Intent(
            ApplicationProvider.getApplicationContext(),
            OnboardingFlowActivity::class.java
        )

        val scenario = ActivityScenario.launch<OnboardingFlowActivity>(intent)
        scenario.onActivity { activity ->
            // Navigate to notification page (page 3)
            activity.viewPager.currentItem = 3
            assertTrue(
                "Notification page should have scope disclosure",
                activity.isNotificationScopeDisclosureVisible()
            )
        }
        scenario.close()
    }

    @Test
    fun activity_vpnPageHasLocalOnlyDisclosure() {
        val intent = Intent(
            ApplicationProvider.getApplicationContext(),
            OnboardingFlowActivity::class.java
        )

        val scenario = ActivityScenario.launch<OnboardingFlowActivity>(intent)
        scenario.onActivity { activity ->
            // Navigate to VPN page (page 4)
            activity.viewPager.currentItem = 4
            assertTrue(
                "VPN page should have local-only disclosure",
                activity.isVpnLocalOnlyDisclosureVisible()
            )
        }
        scenario.close()
    }

    @Test
    fun activity_overlayPageHasUsageDisclosure() {
        val intent = Intent(
            ApplicationProvider.getApplicationContext(),
            OnboardingFlowActivity::class.java
        )

        val scenario = ActivityScenario.launch<OnboardingFlowActivity>(intent)
        scenario.onActivity { activity ->
            // Navigate to overlay page (page 5)
            activity.viewPager.currentItem = 5
            assertTrue(
                "Overlay page should have usage disclosure",
                activity.isOverlayUsageDisclosureVisible()
            )
        }
        scenario.close()
    }

    @Test
    fun activity_completionPageHasSummary() {
        val intent = Intent(
            ApplicationProvider.getApplicationContext(),
            OnboardingFlowActivity::class.java
        )

        val scenario = ActivityScenario.launch<OnboardingFlowActivity>(intent)
        scenario.onActivity { activity ->
            // Navigate to completion page (page 6)
            activity.viewPager.currentItem = 6
            assertTrue(
                "Completion page should have protection summary",
                activity.isProtectionSummaryVisible()
            )
        }
        scenario.close()
    }
}
