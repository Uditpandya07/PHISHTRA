/**
 * Tracks URL positions on screen for badge overlay positioning.
 *
 * AGENT_ANDROID — Sprint 15: Real-time URL extraction from screen text (S15-T2)
 *
 * Maintains a mapping of detected URLs to their screen positions (bounding boxes)
 * and source app metadata. This is used by the ThreatBadgeOverlayService (S15-T3)
 * to position threat badges next to detected URLs on screen.
 *
 * # Position Tracking
 *
 * - Each URL is tracked with its bounding box coordinates on screen.
 * - Positions are updated as the user scrolls or the screen content changes.
 * - URLs that leave the viewport are automatically removed.
 * - Multiple occurrences of the same URL on screen are tracked separately.
 *
 * # Privacy
 *
 * - Only URL strings and bounding box coordinates are tracked.
 * - No screen content text is stored (RULE-P3, RULE-P5).
 * - Position data is in-memory only — never persisted to disk.
 * - Data is cleared when the service is disconnected or paused.
 */
package com.phishguard.scanner

import android.graphics.Rect
import android.util.Log
import com.phishguard.BuildConfig
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CopyOnWriteArrayList

/**
 * Tracks URL positions on screen for badge overlay positioning.
 *
 * This class maintains a real-time mapping of detected URLs to their
 * screen positions. It supports:
 * - Adding/updating URL positions as new detections arrive
 * - Removing URLs that leave the viewport
 * - Querying positions for badge placement
 * - Tracking source app metadata for each URL
 * - Handling overlapping URLs and position conflicts
 *
 * @param maxTrackedUrls Maximum number of URLs to track simultaneously.
 *                       Default: 100 (safety limit for memory).
 */
class UrlPositionTracker(
    private val maxTrackedUrls: Int = DEFAULT_MAX_TRACKED_URLS
) {

    private val TAG = "UrlPositionTracker"

    /**
     * Internal map of tracked URL positions.
     * Key: unique position ID (auto-generated).
     * Value: TrackedUrlPosition with position and metadata.
     */
    private val trackedPositions = ConcurrentHashMap<String, TrackedUrlPosition>()

    /**
     * Index of URL -> position IDs for fast lookup.
     * Maps a URL string to all position IDs where it appears.
     */
    private val urlIndex = ConcurrentHashMap<String, MutableList<String>>()

    /**
     * Counter for generating unique position IDs.
     */
    private var nextPositionId: Int = 0

    /**
     * Timestamp of the last position update.
     */
    @Volatile
    private var lastUpdateTimeMs: Long = 0L

    // ── Position Management ────────────────────────────────────────────────────

    /**
     * Add or update a URL position on screen.
     *
     * If the URL already exists at a similar position (within overlap threshold),
     * the existing position is updated. Otherwise, a new position is created.
     *
     * @param url The URL string.
     * @param bounds The bounding box of the URL on screen.
     * @param sourcePackage The package name of the source app.
     * @param sourceText The original text that contained the URL (for context).
     *                   This is NOT stored — only used for immediate processing.
     * @return The position ID of the tracked URL.
     */
    fun addOrUpdatePosition(
        url: String,
        bounds: Rect,
        sourcePackage: String,
        sourceText: String = ""
    ): String {
        // Check if we've reached the maximum tracked URLs
        if (trackedPositions.size >= maxTrackedUrls) {
            // Remove the oldest position to make room
            removeOldestPosition()
        }

        // Check if this URL already exists at a similar position
        val existingId = findExistingPosition(url, bounds)
        if (existingId != null) {
            // Update the existing position
            val existing = trackedPositions[existingId]
            if (existing != null) {
                val updated = existing.copy(
                    bounds = Rect(bounds),
                    lastSeenTimeMs = System.currentTimeMillis(),
                    seenCount = existing.seenCount + 1
                )
                trackedPositions[existingId] = updated
                lastUpdateTimeMs = System.currentTimeMillis()

                if (BuildConfig.DEBUG) {
                    Log.d(TAG, "Updated position for $url at $bounds (seen ${updated.seenCount}x)")
                }

                return existingId
            }
        }

        // Create a new position
        val positionId = generatePositionId()
        val now = System.currentTimeMillis()

        val trackedPosition = TrackedUrlPosition(
            positionId = positionId,
            url = url,
            bounds = Rect(bounds),
            sourcePackage = sourcePackage,
            firstSeenTimeMs = now,
            lastSeenTimeMs = now,
            seenCount = 1
        )

        trackedPositions[positionId] = trackedPosition

        // Update URL index
        urlIndex.computeIfAbsent(url) { CopyOnWriteArrayList() }.add(positionId)

        lastUpdateTimeMs = now

        if (BuildConfig.DEBUG) {
            Log.d(TAG, "Added position for $url at $bounds (total tracked: ${trackedPositions.size})")
        }

        return positionId
    }

    /**
     * Remove a URL position by its position ID.
     *
     * @param positionId The position ID to remove.
     * @return true if the position was found and removed.
     */
    fun removePosition(positionId: String): Boolean {
        val position = trackedPositions.remove(positionId) ?: return false

        // Remove from URL index
        urlIndex[position.url]?.remove(positionId)
        if (urlIndex[position.url]?.isEmpty() == true) {
            urlIndex.remove(position.url)
        }

        if (BuildConfig.DEBUG) {
            Log.d(TAG, "Removed position $positionId for ${position.url}")
        }

        return true
    }

    /**
     * Remove all positions for a specific URL.
     *
     * @param url The URL to remove all positions for.
     * @return Number of positions removed.
     */
    fun removeAllPositionsForUrl(url: String): Int {
        val positionIds = urlIndex.remove(url) ?: return 0
        var removed = 0

        for (positionId in positionIds) {
            if (trackedPositions.remove(positionId) != null) {
                removed++
            }
        }

        if (BuildConfig.DEBUG && removed > 0) {
            Log.d(TAG, "Removed $removed position(s) for $url")
        }

        return removed
    }

    /**
     * Remove all positions for a specific source app.
     *
     * @param sourcePackage The package name of the app to remove positions for.
     * @return Number of positions removed.
     */
    fun removeAllPositionsForApp(sourcePackage: String): Int {
        val toRemove = trackedPositions.values
            .filter { it.sourcePackage == sourcePackage }
            .map { it.positionId }

        var removed = 0
        for (positionId in toRemove) {
            if (removePosition(positionId)) {
                removed++
            }
        }

        if (BuildConfig.DEBUG && removed > 0) {
            Log.d(TAG, "Removed $removed position(s) for app $sourcePackage")
        }

        return removed
    }

    /**
     * Remove all positions that are outside the given viewport bounds.
     *
     * @param viewportBounds The current viewport bounds (screen dimensions).
     * @return Number of positions removed.
     */
    fun removePositionsOutsideViewport(viewportBounds: Rect): Int {
        val toRemove = trackedPositions.values
            .filter { !Rect.intersects(it.bounds, viewportBounds) }
            .map { it.positionId }

        var removed = 0
        for (positionId in toRemove) {
            if (removePosition(positionId)) {
                removed++
            }
        }

        if (BuildConfig.DEBUG && removed > 0) {
            Log.d(TAG, "Removed $removed position(s) outside viewport")
        }

        return removed
    }

    /**
     * Remove stale positions that haven't been seen in a while.
     *
     * @param staleThresholdMs The threshold in milliseconds for considering
     *                         a position stale. Default: 30 seconds.
     * @return Number of stale positions removed.
     */
    fun removeStalePositions(staleThresholdMs: Long = 30_000L): Int {
        val now = System.currentTimeMillis()
        val toRemove = trackedPositions.values
            .filter { (now - it.lastSeenTimeMs) > staleThresholdMs }
            .map { it.positionId }

        var removed = 0
        for (positionId in toRemove) {
            if (removePosition(positionId)) {
                removed++
            }
        }

        if (BuildConfig.DEBUG && removed > 0) {
            Log.d(TAG, "Removed $removed stale position(s)")
        }

        return removed
    }

    // ── Query Methods ──────────────────────────────────────────────────────────

    /**
     * Get the position for a specific position ID.
     *
     * @param positionId The position ID to look up.
     * @return The TrackedUrlPosition, or null if not found.
     */
    fun getPosition(positionId: String): TrackedUrlPosition? {
        return trackedPositions[positionId]
    }

    /**
     * Get all positions for a specific URL.
     *
     * @param url The URL to look up.
     * @return List of TrackedUrlPosition for the URL.
     */
    fun getPositionsForUrl(url: String): List<TrackedUrlPosition> {
        val positionIds = urlIndex[url] ?: return emptyList()
        return positionIds.mapNotNull { trackedPositions[it] }
    }

    /**
     * Get all currently tracked positions.
     *
     * @return List of all TrackedUrlPosition.
     */
    fun getAllPositions(): List<TrackedUrlPosition> {
        return trackedPositions.values.toList()
    }

    /**
     * Get all tracked URLs (unique).
     *
     * @return Set of unique URL strings.
     */
    fun getAllTrackedUrls(): Set<String> {
        return urlIndex.keys.toSet()
    }

    /**
     * Get the number of currently tracked positions.
     */
    fun getTrackedCount(): Int = trackedPositions.size

    /**
     * Get the number of unique URLs being tracked.
     */
    fun getUniqueUrlCount(): Int = urlIndex.size

    /**
     * Get the timestamp of the last position update.
     */
    fun getLastUpdateTimeMs(): Long = lastUpdateTimeMs

    /**
     * Check if a URL is currently being tracked.
     *
     * @param url The URL to check.
     * @return true if the URL has at least one tracked position.
     */
    fun isUrlTracked(url: String): Boolean {
        return urlIndex.containsKey(url) &&
                (urlIndex[url]?.any { trackedPositions.containsKey(it) } == true)
    }

    /**
     * Get the best position for a URL (for badge placement).
     *
     * If a URL appears multiple times on screen, this returns the position
     * that was seen most recently.
     *
     * @param url The URL to get the best position for.
     * @return The best TrackedUrlPosition, or null if not found.
     */
    fun getBestPositionForUrl(url: String): TrackedUrlPosition? {
        val positions = getPositionsForUrl(url)
        if (positions.isEmpty()) return null

        // Return the most recently seen position
        return positions.maxByOrNull { it.lastSeenTimeMs }
    }

    /**
     * Get all positions that overlap with a given point.
     *
     * @param x The x coordinate (screen space).
     * @param y The y coordinate (screen space).
     * @return List of TrackedUrlPosition that contain the point.
     */
    fun getPositionsAtPoint(x: Int, y: Int): List<TrackedUrlPosition> {
        return trackedPositions.values
            .filter { it.bounds.contains(x, y) }
    }

    // ── Bulk Operations ────────────────────────────────────────────────────────

    /**
     * Update positions in bulk from a list of ScreenUrlData.
     *
     * This is the main entry point for updating positions after a screen scan.
     * It adds/updates positions for all detected URLs and removes positions
     * for URLs that are no longer on screen.
     *
     * @param urlDataList List of ScreenUrlData from the latest screen scan.
     * @param viewportBounds The current viewport bounds.
     */
    fun updatePositionsFromScan(
        urlDataList: List<ScreenUrlData>,
        viewportBounds: Rect
    ) {
        // Track which URLs are still present
        val seenUrls = mutableSetOf<String>()

        for (urlData in urlDataList) {
            val bounds = Rect(
                urlData.boundingLeft,
                urlData.boundingTop,
                urlData.boundingRight,
                urlData.boundingBottom
            )

            // Only track URLs within the viewport
            if (Rect.intersects(bounds, viewportBounds)) {
                addOrUpdatePosition(
                    url = urlData.url,
                    bounds = bounds,
                    sourcePackage = urlData.sourcePackage
                )
                seenUrls.add(urlData.url)
            }
        }

        // Remove positions for URLs that are no longer on screen
        val trackedUrls = getAllTrackedUrls()
        for (url in trackedUrls) {
            if (url !in seenUrls) {
                removeAllPositionsForUrl(url)
            }
        }

        // Remove positions outside viewport
        removePositionsOutsideViewport(viewportBounds)

        // Remove stale positions
        removeStalePositions()
    }

    /**
     * Clear all tracked positions.
     */
    fun clear() {
        trackedPositions.clear()
        urlIndex.clear()
        nextPositionId = 0
        lastUpdateTimeMs = 0L

        Log.d(TAG, "All positions cleared")
    }

    // ── Private Helpers ────────────────────────────────────────────────────────

    /**
     * Find an existing position for a URL at a similar location.
     *
     * Two positions are considered "similar" if their bounding boxes
     * overlap by more than the overlap threshold.
     *
     * @param url The URL to find.
     * @param bounds The bounding box to compare.
     * @return The position ID if a similar position exists, null otherwise.
     */
    private fun findExistingPosition(url: String, bounds: Rect): String? {
        val positionIds = urlIndex[url] ?: return null

        for (positionId in positionIds) {
            val position = trackedPositions[positionId] ?: continue
            if (isOverlapping(position.bounds, bounds)) {
                return positionId
            }
        }

        return null
    }

    /**
     * Check if two rectangles overlap significantly.
     *
     * @param a First rectangle.
     * @param b Second rectangle.
     * @return true if the rectangles overlap by more than the threshold.
     */
    private fun isOverlapping(a: Rect, b: Rect): Boolean {
        val intersect = Rect(a)
        if (!intersect.intersect(b)) return false

        val overlapArea = intersect.width().toLong() * intersect.height().toLong()
        val areaA = a.width().toLong() * a.height().toLong()
        val areaB = b.width().toLong() * b.height().toLong()
        val minArea = minOf(areaA, areaB)

        return minArea > 0 && (overlapArea.toFloat() / minArea.toFloat()) > OVERLAP_THRESHOLD
    }

    /**
     * Remove the oldest tracked position (by last seen time).
     */
    private fun removeOldestPosition() {
        val oldest = trackedPositions.values.minByOrNull { it.lastSeenTimeMs }
        if (oldest != null) {
            removePosition(oldest.positionId)
        }
    }

    /**
     * Generate a unique position ID.
     */
    private fun generatePositionId(): String {
        return "pos_${++nextPositionId}_${System.nanoTime()}"
    }

    companion object {
        /** Default maximum number of tracked URLs. */
        const val DEFAULT_MAX_TRACKED_URLS = 100

        /**
         * Overlap threshold for considering two positions as the same.
         * Two bounding boxes are considered overlapping if their intersection
         * area is more than 50% of the smaller box.
         */
        private const val OVERLAP_THRESHOLD = 0.5f

        /** Minimum overlap area in pixels to consider positions as matching. */
        private const val MIN_OVERLAP_AREA = 100
    }
}

/**
 * Represents a tracked URL position on screen.
 *
 * @property positionId Unique identifier for this position.
 * @property url The URL string.
 * @property bounds The bounding box on screen (screen coordinates).
 * @property sourcePackage The package name of the source app.
 * @property firstSeenTimeMs Timestamp when this URL was first detected.
 * @property lastSeenTimeMs Timestamp when this URL was last detected.
 * @property seenCount Number of times this URL has been detected at this position.
 */
data class TrackedUrlPosition(
    val positionId: String,
    val url: String,
    val bounds: Rect,
    val sourcePackage: String,
    val firstSeenTimeMs: Long,
    val lastSeenTimeMs: Long,
    val seenCount: Int
) {
    /**
     * Get the center x coordinate of the bounding box.
     */
    val centerX: Int get() = bounds.centerX()

    /**
     * Get the center y coordinate of the bounding box.
     */
    val centerY: Int get() = bounds.centerY()

    /**
     * Get the width of the bounding box.
     */
    val width: Int get() = bounds.width()

    /**
     * Get the height of the bounding box.
     */
    val height: Int get() = bounds.height()
}
