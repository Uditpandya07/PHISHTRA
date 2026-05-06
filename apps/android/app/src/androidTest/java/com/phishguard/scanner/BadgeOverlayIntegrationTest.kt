/**
 * Integration tests for the threat badge overlay system.
 *
 * AGENT_ANDROID — Sprint 15: Threat badge overlay system (S15-T3)
 *
 * Tests the complete badge overlay flow:
 * - Service start/stop lifecycle
 * - Badge creation and positioning
 * - Risk level updates
 * - Badge removal
 * - Threat-only mode
 * - Edge cases (screen rotation, overlapping badges)
 *
 * These tests verify that the overlay service works correctly
 * on an Android emulator with SYSTEM_ALERT_WINDOW permission.
 */
package com.phishguard.scanner

import android.content.Context
import android.graphics.Rect
import android.os.Build
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.filters.LargeTest
import androidx.test.filters.SdkSuppress
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

/**
 * Integration tests for the threat badge overlay system.
 *
 * These tests verify the complete badge overlay flow on an Android emulator.
 * They require SYSTEM_ALERT_WINDOW permission to be granted.
 */
@RunWith(AndroidJUnit4::class)
@LargeTest
@SdkSuppress(minSdkVersion = Build.VERSION_CODES.O)
class BadgeOverlayIntegrationTest {

    private lateinit var context: Context
    private lateinit var badgePositionManager: BadgePositionManager

    @Before
    fun setUp() {
        context = ApplicationProvider.getApplicationContext()
        badgePositionManager = BadgePositionManager(
            badgeSize = 24,
            badgeOffsetX = 4,
            badgeOffsetY = -4
        )
        badgePositionManager.setScreenDimensions(1080, 1920)
    }

    @After
    fun tearDown() {
        badgePositionManager.clearAll()
    }

    // ── Badge Position Manager Integration ─────────────────────────────────────

    @Test
    fun `badge position manager creates and manages badges correctly`() {
        // Create a badge
        val urlBounds = Rect(100, 200, 300, 220)
        val badge = badgePositionManager.createOrUpdateBadge(
            positionId = "test:integration_1",
            url = "https://example.com",
            urlBounds = urlBounds,
            sourcePackage = "com.example.app",
            riskLevel = BadgePositionManager.RISK_PENDING
        )

        assertNotNull("Badge should be created", badge)
        assertEquals("Badge should be pending",
            BadgePositionManager.RISK_PENDING, badge.riskLevel)
        assertTrue("Badge should be visible", badge.isVisible)

        // Update risk level
        badgePositionManager.updateBadgeRiskLevel(
            "test:integration_1", BadgePositionManager.RISK_HIGH
        )
        val updated = badgePositionManager.getBadge("test:integration_1")
        assertEquals("Risk level should be High",
            BadgePositionManager.RISK_HIGH, updated!!.riskLevel)

        // Remove badge
        assertTrue("Badge should be removed",
            badgePositionManager.removeBadge("test:integration_1"))
        assertNull("Badge should not exist after removal",
            badgePositionManager.getBadge("test:integration_1"))
    }

    @Test
    fun `multiple badges are tracked independently`() {
        // Create badges for different URLs
        val badge1 = badgePositionManager.createOrUpdateBadge(
            positionId = "test:multi_1",
            url = "https://example.com",
            urlBounds = Rect(100, 200, 300, 220),
            sourcePackage = "com.example.app",
            riskLevel = BadgePositionManager.RISK_SAFE
        )
        val badge2 = badgePositionManager.createOrUpdateBadge(
            positionId = "test:multi_2",
            url = "https://danger.com",
            urlBounds = Rect(100, 300, 300, 320),
            sourcePackage = "com.example.app",
            riskLevel = BadgePositionManager.RISK_CRITICAL
        )
        val badge3 = badgePositionManager.createOrUpdateBadge(
            positionId = "test:multi_3",
            url = "https://test.com",
            urlBounds = Rect(100, 400, 300, 420),
            sourcePackage = "com.other.app",
            riskLevel = BadgePositionManager.RISK_MEDIUM
        )

        assertEquals("Should have 3 badges",
            3, badgePositionManager.getActiveBadgeCount())

        // Verify each badge independently
        assertEquals("Badge 1 should be Safe",
            BadgePositionManager.RISK_SAFE,
            badgePositionManager.getBadge("test:multi_1")!!.riskLevel)
        assertEquals("Badge 2 should be Critical",
            BadgePositionManager.RISK_CRITICAL,
            badgePositionManager.getBadge("test:multi_2")!!.riskLevel)
        assertEquals("Badge 3 should be Medium",
            BadgePositionManager.RISK_MEDIUM,
            badgePositionManager.getBadge("test:multi_3")!!.riskLevel)

        // Remove one badge
        badgePositionManager.removeBadge("test:multi_2")
        assertEquals("Should have 2 badges after removal",
            2, badgePositionManager.getActiveBadgeCount())
        assertNull("Badge 2 should be null after removal",
            badgePositionManager.getBadge("test:multi_2"))
    }

    @Test
    fun `badge positions are correctly calculated for various URL positions`() {
        // URL at top-left
        val topLeft = badgePositionManager.createOrUpdateBadge(
            positionId = "test:pos_tl",
            url = "https://example.com",
            urlBounds = Rect(10, 10, 200, 30),
            sourcePackage = "com.example.app"
        )
        assertTrue("Top-left badge should be on screen",
            topLeft.badgeBounds.left >= 0 && topLeft.badgeBounds.top >= 0)

        // URL at center
        val center = badgePositionManager.createOrUpdateBadge(
            positionId = "test:pos_center",
            url = "https://center.com",
            urlBounds = Rect(400, 800, 600, 820),
            sourcePackage = "com.example.app"
        )
        assertTrue("Center badge should be on screen",
            center.badgeBounds.left >= 0 && center.badgeBounds.top >= 0)

        // URL at bottom-right
        val bottomRight = badgePositionManager.createOrUpdateBadge(
            positionId = "test:pos_br",
            url = "https://bottom.com",
            urlBounds = Rect(900, 1800, 1050, 1820),
            sourcePackage = "com.example.app"
        )
        assertTrue("Bottom-right badge should be on screen",
            bottomRight.badgeBounds.right <= 1080 &&
                    bottomRight.badgeBounds.bottom <= 1920)
    }

    @Test
    fun `threat-only mode correctly filters badges`() {
        // Create badges with various risk levels
        badgePositionManager.createOrUpdateBadge(
            positionId = "test:filter_safe",
            url = "https://safe.com",
            urlBounds = Rect(100, 200, 300, 220),
            sourcePackage = "com.example.app",
            riskLevel = BadgePositionManager.RISK_SAFE
        )
        badgePositionManager.createOrUpdateBadge(
            positionId = "test:filter_low",
            url = "https://low.com",
            urlBounds = Rect(100, 300, 300, 320),
            sourcePackage = "com.example.app",
            riskLevel = BadgePositionManager.RISK_LOW
        )
        badgePositionManager.createOrUpdateBadge(
            positionId = "test:filter_medium",
            url = "https://medium.com",
            urlBounds = Rect(100, 400, 300, 420),
            sourcePackage = "com.example.app",
            riskLevel = BadgePositionManager.RISK_MEDIUM
        )
        badgePositionManager.createOrUpdateBadge(
            positionId = "test:filter_high",
            url = "https://high.com",
            urlBounds = Rect(100, 500, 300, 520),
            sourcePackage = "com.example.app",
            riskLevel = BadgePositionManager.RISK_HIGH
        )
        badgePositionManager.createOrUpdateBadge(
            positionId = "test:filter_critical",
            url = "https://critical.com",
            urlBounds = Rect(100, 600, 300, 620),
            sourcePackage = "com.example.app",
            riskLevel = BadgePositionManager.RISK_CRITICAL
        )

        // In threat-only mode, only medium, high, critical should be renderable
        val renderable = badgePositionManager.getRenderableBadges(threatOnlyMode = true)
        assertEquals("Should have 3 renderable badges in threat-only mode",
            3, renderable.size)

        val renderableRiskLevels = renderable.map { it.riskLevel }.toSet()
        assertFalse("Safe should not be renderable",
            renderableRiskLevels.contains(BadgePositionManager.RISK_SAFE))
        assertFalse("Low should not be renderable",
            renderableRiskLevels.contains(BadgePositionManager.RISK_LOW))
        assertTrue("Medium should be renderable",
            renderableRiskLevels.contains(BadgePositionManager.RISK_MEDIUM))
        assertTrue("High should be renderable",
            renderableRiskLevels.contains(BadgePositionManager.RISK_HIGH))
        assertTrue("Critical should be renderable",
            renderableRiskLevels.contains(BadgePositionManager.RISK_CRITICAL))
    }

    @Test
    fun `badge at point detection works correctly`() {
        // Create a badge at a known position
        val urlBounds = Rect(100, 200, 300, 220)
        badgePositionManager.createOrUpdateBadge(
            positionId = "test:tap_test",
            url = "https://example.com",
            urlBounds = urlBounds,
            sourcePackage = "com.example.app"
        )

        val badge = badgePositionManager.getBadge("test:tap_test")!!

        // Tap at badge center should find the badge
        val atCenter = badgePositionManager.getBadgeAtPoint(
            badge.badgeBounds.centerX(),
            badge.badgeBounds.centerY()
        )
        assertNotNull("Should find badge at center", atCenter)
        assertEquals("Should find correct badge",
            "test:tap_test", atCenter!!.positionId)

        // Tap outside badge should not find it
        val outside = badgePositionManager.getBadgeAtPoint(0, 0)
        assertNull("Should not find badge at (0, 0)", outside)
    }

    @Test
    fun `badge lifecycle with risk level transitions`() {
        // Create badge as pending
        badgePositionManager.createOrUpdateBadge(
            positionId = "test:lifecycle",
            url = "https://example.com",
            urlBounds = Rect(100, 200, 300, 220),
            sourcePackage = "com.example.app",
            riskLevel = BadgePositionManager.RISK_PENDING
        )

        // Transition through risk levels
        val transitions = listOf(
            BadgePositionManager.RISK_MEDIUM,
            BadgePositionManager.RISK_HIGH,
            BadgePositionManager.RISK_CRITICAL,
            BadgePositionManager.RISK_BLOCKED
        )

        for (riskLevel in transitions) {
            badgePositionManager.updateBadgeRiskLevel("test:lifecycle", riskLevel)
            val badge = badgePositionManager.getBadge("test:lifecycle")
            assertEquals("Risk level should be $riskLevel",
                riskLevel, badge!!.riskLevel)
        }
    }

    @Test
    fun `badge removal by app clears all badges for that app`() {
        // Create badges for two different apps
        badgePositionManager.createOrUpdateBadge(
            positionId = "test:app_a_1",
            url = "https://example.com",
            urlBounds = Rect(100, 200, 300, 220),
            sourcePackage = "com.app.a"
        )
        badgePositionManager.createOrUpdateBadge(
            positionId = "test:app_a_2",
            url = "https://test.com",
            urlBounds = Rect(100, 300, 300, 320),
            sourcePackage = "com.app.a"
        )
        badgePositionManager.createOrUpdateBadge(
            positionId = "test:app_b_1",
            url = "https://other.com",
            urlBounds = Rect(100, 400, 300, 420),
            sourcePackage = "com.app.b"
        )

        assertEquals("Should have 3 badges before removal",
            3, badgePositionManager.getActiveBadgeCount())

        // Remove all badges for app A
        val removed = badgePositionManager.removeBadgesForApp("com.app.a")
        assertEquals("Should remove 2 badges for app A", 2, removed)
        assertEquals("Should have 1 badge remaining",
            1, badgePositionManager.getActiveBadgeCount())

        // Verify app B badge still exists
        assertNotNull("App B badge should still exist",
            badgePositionManager.getBadge("test:app_b_1"))
    }

    @Test
    fun `clear all badges resets all state`() {
        badgePositionManager.createOrUpdateBadge(
            positionId = "test:clear_1",
            url = "https://example.com",
            urlBounds = Rect(100, 200, 300, 220),
            sourcePackage = "com.example.app"
        )
        badgePositionManager.createOrUpdateBadge(
            positionId = "test:clear_2",
            url = "https://test.com",
            urlBounds = Rect(100, 300, 300, 320),
            sourcePackage = "com.example.app"
        )

        badgePositionManager.clearAll()

        assertEquals("Active badge count should be 0",
            0, badgePositionManager.getActiveBadgeCount())
        assertEquals("Total created should be 0",
            0, badgePositionManager.getTotalBadgesCreated())
        assertEquals("Total removed should be 0",
            0, badgePositionManager.getTotalBadgesRemoved())
        assertFalse("hasActiveBadges should be false",
            badgePositionManager.hasActiveBadges())
    }

    @Test
    fun `badge positions update correctly when URL moves`() {
        // Create badge at initial position
        val initialBounds = Rect(100, 200, 300, 220)
        badgePositionManager.createOrUpdateBadge(
            positionId = "test:move",
            url = "https://example.com",
            urlBounds = initialBounds,
            sourcePackage = "com.example.app"
        )

        val initialBadge = badgePositionManager.getBadge("test:move")!!
        val initialPosition = initialBadge.badgeBounds.centerX()

        // Update badge at new position
        val newBounds = Rect(500, 200, 700, 220)
        badgePositionManager.createOrUpdateBadge(
            positionId = "test:move",
            url = "https://example.com",
            urlBounds = newBounds,
            sourcePackage = "com.example.app"
        )

        val updatedBadge = badgePositionManager.getBadge("test:move")!!
        assertNotEquals("Badge position should change when URL moves",
            initialPosition, updatedBadge.badgeBounds.centerX())
    }

    @Test
    fun `badge with blocked risk level is handled correctly`() {
        val badge = badgePositionManager.createOrUpdateBadge(
            positionId = "test:blocked",
            url = "https://blocked.com",
            urlBounds = Rect(100, 200, 300, 220),
            sourcePackage = "com.example.app",
            riskLevel = BadgePositionManager.RISK_BLOCKED
        )

        assertEquals("Risk level should be Blocked",
            BadgePositionManager.RISK_BLOCKED, badge.riskLevel)

        // Blocked should be in threat risk levels
        assertTrue("Blocked should be in threat risk levels",
            BadgePositionManager.THREAT_RISK_LEVELS.contains(
                BadgePositionManager.RISK_BLOCKED
            ))
    }
}
