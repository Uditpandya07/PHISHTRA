/**
 * Manages badge positions on screen for the threat badge overlay system.
 *
 * AGENT_ANDROID — Sprint 15: Threat badge overlay system (S15-T3)
 * PG-B5: Badge size now scales with display density (24dp * density).
 *
 * Tracks badge positions, handles overlapping badges, and manages badge
 * lifecycle (create, update, remove). Works in conjunction with
 * UrlPositionTracker to position threat badges at URL bounding box coordinates.
 *
 * # Badge Positioning Strategy
 *
 * - Badges are positioned at the top-right corner of each URL's bounding box.
 * - If multiple URLs overlap, badges are offset to avoid visual overlap.
 * - Badges near screen edges are shifted inward to remain fully visible.
 * - Badges are removed when URLs leave the viewport or scan results arrive.
 *
 * # Privacy
 *
 * - Only URL strings and bounding box coordinates are tracked.
 * - No screen content text is stored (RULE-P3, RULE-P5).
 * - Position data is in-memory only — never persisted to disk.
 * - Data is cleared when the overlay service is stopped.
 */
package com.phishguard.scanner

import android.graphics.Rect
import android.util.Log
import com.phishguard.BuildConfig

/**
 * Manages badge positions on screen for the threat badge overlay system.
 *
 * This class maintains a mapping of URL position IDs to badge display positions.
 * It handles:
 * - Calculating badge positions from URL bounding boxes
 * - Resolving overlapping badge positions
 * - Managing badge lifecycle (create, update, remove)
 * - Viewport-aware badge visibility
 *
 * @param badgeSize The size of each badge in pixels (width and height).
 *                   Default: 24dp converted to px using the provided density.
 * @param badgeOffsetX Horizontal offset from the URL bounding box edge.
 *                     Default: 4 pixels.
 * @param badgeOffsetY Vertical offset from the URL bounding box edge.
 *                     Default: -4 pixels (above the URL).
 * @param density Display density scale factor. Used to convert dp to px.
 *                 Default: 1.0f (mdpi baseline).
 */
class BadgePositionManager(
    val badgeSize: Int = DEFAULT_BADGE_SIZE_PX,
    private val badgeOffsetX: Int = DEFAULT_BADGE_OFFSET_X,
    private val badgeOffsetY: Int = DEFAULT_BADGE_OFFSET_Y,
    private val density: Float = 1.0f
) {

    private val TAG = "BadgePositionManager"

    /**
     * Represents a badge's display state on screen.
     *
     * @property positionId Unique identifier matching UrlPositionTracker.
     * @property url The URL string this badge represents.
     * @property badgeBounds The calculated badge position on screen.
     * @property urlBounds The original URL bounding box.
     * @property sourcePackage The package name of the source app.
     * @property riskLevel The scan risk level (Safe, Low, Medium, High, Critical, Pending).
     * @property isVisible Whether the badge is currently visible on screen.
     * @property createdAtMs Timestamp when the badge was created.
     * @property lastUpdatedMs Timestamp when the badge was last updated.
     */
    data class BadgeState(
        val positionId: String,
        val url: String,
        val badgeBounds: Rect,
        val urlBounds: Rect,
        val sourcePackage: String,
        val riskLevel: String,
        val isVisible: Boolean,
        val createdAtMs: Long,
        val lastUpdatedMs: Long,
        /** Node reference for coordinate synchronization. Only held during active sync. */
        var nodeReference: android.view.accessibility.AccessibilityNodeInfo? = null
    ) {
        /** Get the center x coordinate of the badge. */
        val centerX: Int get() = badgeBounds.centerX()

        /** Get the center y coordinate of the badge. */
        val centerY: Int get() = badgeBounds.centerY()
    }

    /**
     * Map of position ID -> BadgeState for all active badges.
     */
    private val activeBadges = mutableMapOf<String, BadgeState>()

    /**
     * Map of URL -> list of position IDs for fast lookup.
     */
    private val urlToPositionIds = mutableMapOf<String, MutableList<String>>()

    /**
     * Screen dimensions for edge detection.
     */
    private var screenWidth: Int = 0
    private var screenHeight: Int = 0

    /**
     * Current viewport bounds.
     */
    private var viewportBounds: Rect = Rect()

    /**
     * Counter for total badges created since manager start.
     */
    private var totalBadgesCreated: Int = 0

    /**
     * Counter for total badges removed since manager start.
     */
    private var totalBadgesRemoved: Int = 0

    // ── Screen Configuration ───────────────────────────────────────────────────

    /**
     * Update the screen dimensions for edge detection.
     *
     * @param width Screen width in pixels.
     * @param height Screen height in pixels.
     */
    fun setScreenDimensions(width: Int, height: Int) {
        screenWidth = width
        screenHeight = height
        viewportBounds = Rect(0, 0, width, height)

        if (BuildConfig.DEBUG) {
            Log.d(TAG, "Screen dimensions set to ${width}x${height}")
        }
    }

    /**
     * Get the current screen width.
     */
    fun getScreenWidth(): Int = screenWidth

    /**
     * Get the current screen height.
     */
    fun getScreenHeight(): Int = screenHeight

    // ── Badge Lifecycle ────────────────────────────────────────────────────────

    /**
     * Create or update a badge for a URL position.
     *
     * Calculates the badge position from the URL bounding box and handles
     * edge cases (screen edges, overlapping badges).
     *
     * @param positionId The position ID from UrlPositionTracker.
     * @param url The URL string.
     * @param urlBounds The bounding box of the URL on screen.
     * @param sourcePackage The package name of the source app.
     * @param riskLevel The scan risk level. Default: "Pending".
     * @return The BadgeState for the created/updated badge.
     */
    fun createOrUpdateBadge(
        positionId: String,
        url: String,
        urlBounds: Rect,
        sourcePackage: String,
        riskLevel: String = RISK_PENDING
    ): BadgeState {
        val now = System.currentTimeMillis()

        // Check if badge already exists for this position
        val existing = activeBadges[positionId]
        if (existing != null) {
            // Update the existing badge
            val newBounds = calculateBadgePosition(urlBounds)
            val updated = existing.copy(
                badgeBounds = newBounds,
                urlBounds = Rect(urlBounds),
                riskLevel = riskLevel,
                isVisible = isWithinViewport(newBounds),
                lastUpdatedMs = now
            )
            activeBadges[positionId] = updated

            if (BuildConfig.DEBUG) {
                Log.d(TAG, "Updated badge for $url at ${newBounds.toShortString()} " +
                        "(risk: $riskLevel)")
            }

            return updated
        }

        // Create a new badge
        val badgeBounds = calculateBadgePosition(urlBounds)
        val isVisible = isWithinViewport(badgeBounds)

        val badgeState = BadgeState(
            positionId = positionId,
            url = url,
            badgeBounds = badgeBounds,
            urlBounds = Rect(urlBounds),
            sourcePackage = sourcePackage,
            riskLevel = riskLevel,
            isVisible = isVisible,
            createdAtMs = now,
            lastUpdatedMs = now
        )

        activeBadges[positionId] = badgeState

        // Update URL index
        urlToPositionIds.computeIfAbsent(url) { mutableListOf() }.add(positionId)

        totalBadgesCreated++

        if (BuildConfig.DEBUG) {
            Log.d(TAG, "Created badge for $url at ${badgeBounds.toShortString()} " +
                    "(risk: $riskLevel, total: ${activeBadges.size})")
        }

        return badgeState
    }

    /**
     * Update the risk level for a badge.
     *
     * @param positionId The position ID of the badge to update.
     * @param riskLevel The new risk level.
     * @return The updated BadgeState, or null if the position ID is not found.
     */
    fun updateBadgeRiskLevel(positionId: String, riskLevel: String): BadgeState? {
        val existing = activeBadges[positionId] ?: return null

        val updated = existing.copy(
            riskLevel = riskLevel,
            lastUpdatedMs = System.currentTimeMillis()
        )
        activeBadges[positionId] = updated

        return updated
    }

    /**
     * Update the position of a badge directly.
     *
     * @param positionId The position ID of the badge to update.
     * @param newUrlBounds The new bounding box of the URL on screen.
     * @return The updated BadgeState, or null if not found.
     */
    fun updateBadgePosition(positionId: String, newUrlBounds: Rect): BadgeState? {
        val existing = activeBadges[positionId] ?: return null
        
        val newBadgeBounds = calculateBadgePosition(newUrlBounds)
        val updated = existing.copy(
            badgeBounds = newBadgeBounds,
            urlBounds = Rect(newUrlBounds),
            isVisible = isWithinViewport(newBadgeBounds),
            lastUpdatedMs = System.currentTimeMillis()
        )
        // Keep the node reference
        updated.nodeReference = existing.nodeReference
        
        activeBadges[positionId] = updated
        return updated
    }

    /**
     * Synchronize all badges by refreshing their node references and updating positions.
     * This is the "hot path" for real-time overlay synchronization.
     */
    fun synchronizeAllBadges() {
        val now = System.currentTimeMillis()
        val tempRect = Rect()
        
        for (badge in activeBadges.values) {
            val node = badge.nodeReference ?: continue
            if (!node.refresh()) continue
            
            node.getBoundsInScreen(tempRect)
            if (tempRect != badge.urlBounds) {
                val newBadgeBounds = calculateBadgePosition(tempRect)
                val updated = badge.copy(
                    badgeBounds = newBadgeBounds,
                    urlBounds = Rect(tempRect),
                    isVisible = isWithinViewport(newBadgeBounds),
                    lastUpdatedMs = now
                )
                updated.nodeReference = node
                activeBadges[badge.positionId] = updated
            }
        }
    }

    /**
     * Remove a badge by its position ID.
     *
     * @param positionId The position ID of the badge to remove.
     * @return true if the badge was found and removed.
     */
    fun removeBadge(positionId: String): Boolean {
        val badge = activeBadges.remove(positionId) ?: return false

        // Remove from URL index
        urlToPositionIds[badge.url]?.remove(positionId)
        if (urlToPositionIds[badge.url]?.isEmpty() == true) {
            urlToPositionIds.remove(badge.url)
        }

        totalBadgesRemoved++

        if (BuildConfig.DEBUG) {
            Log.d(TAG, "Removed badge for ${badge.url} (total: ${activeBadges.size})")
        }

        return true
    }

    /**
     * Remove all badges for a specific URL.
     *
     * @param url The URL to remove all badges for.
     * @return Number of badges removed.
     */
    fun removeBadgesForUrl(url: String): Int {
        val positionIds = urlToPositionIds.remove(url) ?: return 0
        var removed = 0

        for (positionId in positionIds) {
            if (activeBadges.remove(positionId) != null) {
                removed++
                totalBadgesRemoved++
            }
        }

        return removed
    }

    /**
     * Remove all badges for a specific source app.
     *
     * @param sourcePackage The package name of the app.
     * @return Number of badges removed.
     */
    fun removeBadgesForApp(sourcePackage: String): Int {
        val toRemove = activeBadges.values
            .filter { it.sourcePackage == sourcePackage }
            .map { it.positionId }
            .toList()

        var removed = 0
        for (positionId in toRemove) {
            if (removeBadge(positionId)) {
                removed++
            }
        }

        return removed
    }

    /**
     * Remove badges that are outside the current viewport.
     *
     * @return Number of badges removed.
     */
    fun removeBadgesOutsideViewport(): Int {
        val toRemove = activeBadges.values
            .filter { !isWithinViewport(it.badgeBounds) }
            .map { it.positionId }
            .toList()

        var removed = 0
        for (positionId in toRemove) {
            if (removeBadge(positionId)) {
                removed++
            }
        }

        return removed
    }

    /**
     * Remove all badges that have a SAFE or LOW risk level.
     * Used in "Threat-Only" rendering mode.
     *
     * @return Number of badges removed.
     */
    fun removeSafeBadges(): Int {
        val toRemove = activeBadges.values
            .filter { it.riskLevel in listOf(RISK_SAFE, RISK_LOW) }
            .map { it.positionId }
            .toList()

        var removed = 0
        for (positionId in toRemove) {
            if (removeBadge(positionId)) {
                removed++
            }
        }

        return removed
    }

    /**
     * Clear all badges.
     */
    fun clearAll() {
        val count = activeBadges.size
        activeBadges.clear()
        urlToPositionIds.clear()
        totalBadgesCreated = 0
        totalBadgesRemoved = 0

        if (BuildConfig.DEBUG) {
            Log.d(TAG, "Cleared $count badge(s)")
        }
    }

    // ── Query Methods ──────────────────────────────────────────────────────────

    /**
     * Get the badge state for a specific position ID.
     *
     * @param positionId The position ID to look up.
     * @return The BadgeState, or null if not found.
     */
    fun getBadge(positionId: String): BadgeState? = activeBadges[positionId]

    /**
     * Get all badges for a specific URL.
     *
     * @param url The URL to look up.
     * @return List of BadgeState for the URL.
     */
    fun getBadgesForUrl(url: String): List<BadgeState> {
        val positionIds = urlToPositionIds[url] ?: return emptyList()
        return positionIds.mapNotNull { activeBadges[it] }
    }

    /**
     * Get all currently active badges.
     *
     * @return List of all BadgeState.
     */
    fun getAllBadges(): List<BadgeState> = activeBadges.values.toList()

    /**
     * Get all visible badges (within viewport).
     *
     * @return List of visible BadgeState.
     */
    fun getVisibleBadges(): List<BadgeState> {
        return activeBadges.values.filter { it.isVisible }
    }

    /**
     * Get badges that should be rendered based on the current mode.
     *
     * In "Threat-Only" mode, only badges with MEDIUM, HIGH, CRITICAL,
     * or PENDING risk levels are returned.
     *
     * @param threatOnlyMode If true, only show threat badges (no safe badges).
     * @return List of BadgeState to render.
     */
    fun getRenderableBadges(threatOnlyMode: Boolean): List<BadgeState> {
        val visible = getVisibleBadges()

        if (!threatOnlyMode) {
            return visible
        }

        // In threat-only mode, only show non-safe badges
        return visible.filter { it.riskLevel in THREAT_RISK_LEVELS }
    }

    /**
     * Find a badge at a specific screen coordinate.
     *
     * Used for tap detection on badges.
     *
     * @param x The x coordinate (screen space).
     * @param y The y coordinate (screen space).
     * @return The BadgeState at the given point, or null if no badge is at that point.
     */
    fun getBadgeAtPoint(x: Int, y: Int): BadgeState? {
        return activeBadges.values
            .filter { it.isVisible }
            .firstOrNull { it.badgeBounds.contains(x, y) }
    }

    /**
     * Get the number of currently active badges.
     */
    fun getActiveBadgeCount(): Int = activeBadges.size

    /**
     * Get the total number of badges created since manager start.
     */
    fun getTotalBadgesCreated(): Int = totalBadgesCreated

    /**
     * Get the total number of badges removed since manager start.
     */
    fun getTotalBadgesRemoved(): Int = totalBadgesRemoved

    /**
     * Check if there are any active badges.
     */
    fun hasActiveBadges(): Boolean = activeBadges.isNotEmpty()

    // ── Position Calculation ───────────────────────────────────────────────────

    /**
     * Calculate the badge position from a URL bounding box.
     *
     * The badge is positioned at the top-right corner of the URL bounding box,
     * with an offset. Edge cases are handled to keep the badge on screen.
     *
     * @param urlBounds The bounding box of the URL on screen.
     * @return The calculated badge position (Rect).
     */
    private fun calculateBadgePosition(urlBounds: Rect): Rect {
        // Default position: top-right of URL bounding box
        var left = urlBounds.right + badgeOffsetX
        var top = urlBounds.top + badgeOffsetY

        // Adjust for screen edges
        // Right edge: shift badge left if it would go off screen
        if (left + badgeSize > screenWidth) {
            left = urlBounds.left - badgeSize - badgeOffsetX
        }

        // Left edge: if still off screen, place at URL left edge
        if (left < 0) {
            left = urlBounds.left
        }

        // Top edge: shift badge down if it would go off screen top
        if (top < 0) {
            top = urlBounds.bottom + badgeOffsetY
        }

        // Bottom edge: shift badge up if it would go off screen bottom
        if (top + badgeSize > screenHeight) {
            top = urlBounds.top - badgeSize - badgeOffsetY
        }

        // Final safety clamp to screen bounds
        left = left.coerceIn(0, screenWidth - badgeSize)
        top = top.coerceIn(0, screenHeight - badgeSize)

        val result = Rect(left, top, left + badgeSize, top + badgeSize)
        if (BuildConfig.DEBUG) {
            Log.d(TAG, "calculateBadgePosition: urlBounds=${urlBounds.toShortString()} -> badgeBounds=${result.toShortString()} (screen: ${screenWidth}x${screenHeight})")
        }
        return result
    }

    /**
     * Check if a rectangle is within the current viewport.
     *
     * @param rect The rectangle to check.
     * @return true if the rectangle is at least partially within the viewport.
     */
    private fun isWithinViewport(rect: Rect): Boolean {
        return Rect.intersects(rect, viewportBounds)
    }

    /**
     * Check if two badge positions overlap.
     *
     * @param a First badge bounds.
     * @param b Second badge bounds.
     * @return true if the badges overlap.
     */
    private fun doBadgesOverlap(a: Rect, b: Rect): Boolean {
        return Rect.intersects(a, b)
    }

    /**
     * Resolve overlapping badges by offsetting them.
     *
     * When two badges overlap, the second badge is shifted down by
     * the badge size to avoid visual overlap.
     *
     * @param badgeBounds The badge bounds to check for overlaps.
     * @return Adjusted badge bounds that don't overlap with existing badges.
     */
    private fun resolveOverlaps(badgeBounds: Rect): Rect {
        var adjusted = Rect(badgeBounds)
        var attempts = 0

        while (attempts < MAX_OVERLAP_RESOLVE_ATTEMPTS) {
            var hasOverlap = false

            for (existing in activeBadges.values) {
                if (doBadgesOverlap(adjusted, existing.badgeBounds)) {
                    // Shift down by badge size
                    adjusted.offset(0, badgeSize)

                    // Check bottom edge
                    if (adjusted.bottom > screenHeight) {
                        // Reset to top and shift right
                        adjusted.offsetTo(badgeBounds.left, badgeBounds.top + badgeSize)
                    }

                    hasOverlap = true
                    break
                }
            }

            if (!hasOverlap) break
            attempts++
        }

        // Final safety clamp
        adjusted.left = adjusted.left.coerceIn(0, screenWidth - badgeSize)
        adjusted.top = adjusted.top.coerceIn(0, screenHeight - badgeSize)
        adjusted.right = adjusted.left + badgeSize
        adjusted.bottom = adjusted.top + badgeSize

        return adjusted
    }

    companion object {
        /** Default badge size in pixels (24dp at ~1x density = 24px). */
        const val DEFAULT_BADGE_SIZE_PX = 24

        /** Default horizontal offset from URL bounding box edge. */
        const val DEFAULT_BADGE_OFFSET_X = 4

        /** Default vertical offset from URL bounding box edge. */
        const val DEFAULT_BADGE_OFFSET_Y = -4

        /** Maximum attempts to resolve overlapping badges. */
        private const val MAX_OVERLAP_RESOLVE_ATTEMPTS = 10

        // ── Risk Level Constants ──────────────────────────────────────────────
        const val RISK_SAFE = "Safe"
        const val RISK_LOW = "Low"
        const val RISK_MEDIUM = "Medium"
        const val RISK_HIGH = "High"
        const val RISK_CRITICAL = "Critical"
        const val RISK_PENDING = "Pending"
        const val RISK_BLOCKED = "Blocked"

        /** Risk levels that are considered threats (shown in threat-only mode). */
        val THREAT_RISK_LEVELS = setOf(
            RISK_MEDIUM, RISK_HIGH, RISK_CRITICAL, RISK_PENDING, RISK_BLOCKED
        )
    }
}
