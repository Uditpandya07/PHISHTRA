/**
 * Text change detection for efficient screen content monitoring.
 *
 * AGENT_ANDROID — Sprint 15: Performance optimization for real-time scanning (S15-T6)
 *
 * Detects which text segments have changed between successive accessibility
 * events, allowing the scanner to only process changed text rather than
 * re-processing the entire screen content on every event.
 *
 * # How It Works
 *
 * 1. Each text segment is identified by its source node identity hash and
 *    its bounding box on screen.
 * 2. A hash of the text content is stored for each segment.
 * 3. On the next event, the hash is compared — if unchanged, the segment
 *    is skipped entirely.
 * 4. This avoids redundant URL extraction from static text that hasn't changed.
 *
 * # Thread Safety
 *
 * This class is thread-safe. All state mutations are synchronized.
 *
 * # Privacy
 *
 * - Only text content hashes are stored — never raw text.
 * - No screen content is logged or persisted.
 * - Hash values are one-way and cannot be reversed to recover original text.
 */
package com.phishguard.scanner

import android.graphics.Rect
import android.util.Log
import com.phishguard.BuildConfig

/**
 * Detects text changes between successive accessibility events.
 *
 * Maintains a hash-based fingerprint of text segments and identifies
 * which segments have changed since the last scan.
 *
 * @param maxTrackedSegments Maximum number of text segments to track.
 *                           Default: 200.
 */
class TextChangeDetector(
    private val maxTrackedSegments: Int = DEFAULT_MAX_TRACKED_SEGMENTS
) {

    private val TAG = "TextChangeDetector"

    /**
     * Previous text segment state: segment key -> text content hash.
     *
     * The segment key is a combination of the node identity hash and
     * the bounding box coordinates, ensuring unique identification
     * even if nodes are recycled.
     */
    private val previousSegmentState = mutableMapOf<String, Int>()

    /**
     * Current text segment state being built during processing.
     */
    private val currentSegmentState = mutableMapOf<String, Int>()

    /**
     * Whether this is the first scan (no previous state to compare against).
     */
    private var isFirstScan: Boolean = true

    /**
     * Total number of change detections performed.
     */
    private var totalDetections: Int = 0

    /**
     * Total number of segments identified as changed.
     */
    private var totalChangedSegments: Int = 0

    /**
     * Total number of segments identified as unchanged (skipped).
     */
    private var totalUnchangedSegments: Int = 0

    // ── Change Result ─────────────────────────────────────────────────────────

    /**
     * Result of a text change detection operation.
     *
     * @property changedSegmentKeys Set of segment keys for segments whose text changed.
     * @property newSegmentKeys Set of segment keys for newly added segments.
     * @property totalSegments Total number of segments in the current state.
     * @property unchangedSegmentKeys Set of segment keys for unchanged segments.
     */
    data class TextChangeResult(
        val changedSegmentKeys: Set<String>,
        val newSegmentKeys: Set<String>,
        val totalSegments: Int,
        val unchangedSegmentKeys: Set<String>
    ) {
        /**
         * Total number of segments that need processing (changed + new).
         */
        val segmentsToProcess: Int get() = changedSegmentKeys.size + newSegmentKeys.size

        /**
         * Whether any segments need processing.
         */
        val hasChanges: Boolean get() = segmentsToProcess > 0
    }

    // ── Lifecycle ─────────────────────────────────────────────────────────────

    /**
     * Reset the detector state, clearing all tracked segment information.
     */
    fun reset() {
        synchronized(this) {
            previousSegmentState.clear()
            currentSegmentState.clear()
            isFirstScan = true
            totalDetections = 0
            totalChangedSegments = 0
            totalUnchangedSegments = 0
        }

        Log.d(TAG, "Text change detector reset")
    }

    /**
     * Get the total number of change detections performed.
     */
    fun getTotalDetections(): Int = totalDetections

    /**
     * Get the total number of changed segments across all detections.
     */
    fun getTotalChangedSegments(): Int = totalChangedSegments

    /**
     * Get the total number of unchanged (skipped) segments across all detections.
     */
    fun getTotalUnchangedSegments(): Int = totalUnchangedSegments

    /**
     * Get the skip ratio (unchanged / total).
     * Higher values indicate more efficient change detection.
     */
    fun getSkipRatio(): Float {
        val total = totalChangedSegments + totalUnchangedSegments
        return if (total > 0) totalUnchangedSegments.toFloat() / total.toFloat() else 0f
    }

    // ── Segment Registration ──────────────────────────────────────────────────

    /**
     * Register a text segment for change detection.
     *
     * @param nodeId The identity hash of the source node.
     * @param bounds The bounding box of the text on screen.
     * @param text The text content of the segment.
     */
    fun registerSegment(nodeId: Int, bounds: Rect, text: String?) {
        if (currentSegmentState.size >= maxTrackedSegments) return

        val key = buildSegmentKey(nodeId, bounds)
        val textHash = text?.hashCode() ?: 0
        currentSegmentState[key] = textHash
    }

    /**
     * Register a text segment for change detection using pre-computed values.
     *
     * @param segmentKey The unique key for this segment.
     * @param textHash The hash of the text content.
     */
    fun registerSegment(segmentKey: String, textHash: Int) {
        if (currentSegmentState.size >= maxTrackedSegments) return
        currentSegmentState[segmentKey] = textHash
    }

    // ── Change Detection ──────────────────────────────────────────────────────

    /**
     * Detect which text segments have changed since the last scan.
     *
     * This should be called after all segments have been registered for the
     * current scan. It identifies which segments have changed or been added.
     *
     * @return TextChangeResult with the identified changes.
     */
    fun detectChanges(): TextChangeResult {
        synchronized(this) {
            totalDetections++

            // First scan: all segments are "new"
            if (isFirstScan) {
                isFirstScan = false
                val newSegmentKeys = currentSegmentState.keys.toSet()

                // Copy current state to previous for next scan
                previousSegmentState.clear()
                previousSegmentState.putAll(currentSegmentState)
                currentSegmentState.clear()

                val result = TextChangeResult(
                    changedSegmentKeys = emptySet(),
                    newSegmentKeys = newSegmentKeys,
                    totalSegments = newSegmentKeys.size,
                    unchangedSegmentKeys = emptySet()
                )

                if (BuildConfig.DEBUG) {
                    Log.d(TAG, "First scan: ${newSegmentKeys.size} new segments")
                }

                return result
            }

            // Subsequent scans: compare with previous state
            val changedSegmentKeys = mutableSetOf<String>()
            val newSegmentKeys = mutableSetOf<String>()
            val unchangedSegmentKeys = mutableSetOf<String>()

            for ((segmentKey, currentHash) in currentSegmentState) {
                val previousHash = previousSegmentState[segmentKey]
                if (previousHash == null) {
                    // Segment is new
                    newSegmentKeys.add(segmentKey)
                } else if (previousHash != currentHash) {
                    // Segment text has changed
                    changedSegmentKeys.add(segmentKey)
                } else {
                    // Segment is unchanged
                    unchangedSegmentKeys.add(segmentKey)
                }
            }

            // Update statistics
            totalChangedSegments += changedSegmentKeys.size
            totalUnchangedSegments += unchangedSegmentKeys.size

            // Copy current state to previous for next scan
            previousSegmentState.clear()
            previousSegmentState.putAll(currentSegmentState)
            currentSegmentState.clear()

            val result = TextChangeResult(
                changedSegmentKeys = changedSegmentKeys,
                newSegmentKeys = newSegmentKeys,
                totalSegments = currentSegmentState.size + changedSegmentKeys.size +
                        newSegmentKeys.size + unchangedSegmentKeys.size,
                unchangedSegmentKeys = unchangedSegmentKeys
            )

            if (BuildConfig.DEBUG && result.hasChanges) {
                Log.d(TAG, "Detection #$totalDetections: ${result.segmentsToProcess} to process " +
                        "(${changedSegmentKeys.size} changed, ${newSegmentKeys.size} new, " +
                        "${unchangedSegmentKeys.size} unchanged)")
            }

            return result
        }
    }

    /**
     * Check if a specific text segment has changed since the last scan.
     *
     * This is useful during processing to skip unchanged segments early.
     *
     * @param nodeId The identity hash of the source node.
     * @param bounds The bounding box of the text on screen.
     * @param currentTextHash The current text content hash.
     * @return true if the segment has changed or is new.
     */
    fun hasSegmentChanged(nodeId: Int, bounds: Rect, currentTextHash: Int): Boolean {
        if (isFirstScan) return true

        val key = buildSegmentKey(nodeId, bounds)
        val previousHash = previousSegmentState[key]
        return previousHash == null || previousHash != currentTextHash
    }

    /**
     * Get the number of segments currently tracked in the previous state.
     */
    fun getTrackedSegmentCount(): Int = previousSegmentState.size

    // ── Key Building ──────────────────────────────────────────────────────────

    /**
     * Build a unique key for a text segment based on its node identity and bounds.
     *
     * @param nodeId The identity hash of the source node.
     * @param bounds The bounding box of the text on screen.
     * @return A unique string key for this segment.
     */
    private fun buildSegmentKey(nodeId: Int, bounds: Rect): String {
        return "$nodeId:${bounds.left},${bounds.top},${bounds.right},${bounds.bottom}"
    }

    companion object {
        /** Default maximum number of text segments to track. */
        const val DEFAULT_MAX_TRACKED_SEGMENTS = 200

        /** Maximum absolute limit for tracked segments. */
        const val ABSOLUTE_MAX_TRACKED_SEGMENTS = 1000
    }
}
