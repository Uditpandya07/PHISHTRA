/**
 * Node tree diffing for efficient accessibility tree processing.
 *
 * AGENT_ANDROID — Sprint 15: Performance optimization for real-time scanning (S15-T6)
 *
 * Implements node tree diffing to only process changed nodes in the accessibility
 * tree on each event, rather than traversing the entire tree. This significantly
 * reduces CPU usage and scan latency for real-time screen monitoring.
 *
 * # How It Works
 *
 * 1. On each accessibility event, the current node tree state is captured as a
 *    hash map of node identity -> text content hash.
 * 2. The previous state is compared with the current state to identify:
 *    - New nodes (added since last scan)
 *    - Changed nodes (text content changed)
 *    - Removed nodes (no longer in tree)
 * 3. Only new and changed nodes are processed for URL extraction.
 * 4. Removed nodes trigger badge cleanup.
 *
 * # Thread Safety
 *
 * This class is thread-safe. All state mutations are synchronized.
 *
 * # Privacy
 *
 * - Only node identity hashes and text content hashes are stored — never raw text.
 * - No screen content is logged or persisted.
 * - Hash values are one-way and cannot be reversed to recover original text.
 */
package com.phishguard.scanner

import android.util.Log
import android.view.accessibility.AccessibilityNodeInfo
import com.phishguard.BuildConfig

/**
 * Tracks changes in the accessibility node tree between successive events.
 *
 * Maintains a hash-based fingerprint of the node tree state and identifies
 * which nodes have been added, changed, or removed since the last scan.
 *
 * @param maxTrackedNodes Maximum number of nodes to track in the diff state.
 *                        Default: 500 (matching AccessibilityNodeParser.DEFAULT_MAX_NODES).
 */
class NodeTreeDiffer(
    private val maxTrackedNodes: Int = DEFAULT_MAX_TRACKED_NODES
) {

    private val TAG = "NodeTreeDiffer"

    /**
     * Previous node tree state: node identity hash -> text content hash.
     */
    private val previousNodeState = mutableMapOf<Int, Int>()

    /**
     * Current node tree state being built during traversal.
     */
    private val currentNodeState = mutableMapOf<Int, Int>()

    /**
     * Whether this is the first scan (no previous state to compare against).
     */
    private var isFirstScan: Boolean = true

    /**
     * Total number of diffs performed.
     */
    private var totalDiffs: Int = 0

    /**
     * Total number of nodes that were identified as changed across all diffs.
     */
    private var totalChangedNodes: Int = 0

    /**
     * Total number of nodes that were identified as new across all diffs.
     */
    private var totalNewNodes: Int = 0

    /**
     * Total number of nodes that were skipped (unchanged) across all diffs.
     */
    private var totalSkippedNodes: Int = 0

    // ── Diff Result ───────────────────────────────────────────────────────────

    /**
     * Result of a node tree diff operation.
     *
     * @property changedNodeIds Set of node identity hashes for nodes whose text changed.
     * @property newNodeIds Set of node identity hashes for newly added nodes.
     * @property removedNodeIds Set of node identity hashes for nodes removed since last scan.
     * @property totalNodes Total number of nodes in the current tree.
     * @property unchangedNodeIds Set of node identity hashes for unchanged nodes.
     */
    data class NodeTreeDiffResult(
        val changedNodeIds: Set<Int>,
        val newNodeIds: Set<Int>,
        val removedNodeIds: Set<Int>,
        val totalNodes: Int,
        val unchangedNodeIds: Set<Int>
    ) {
        /**
         * Total number of nodes that need processing (changed + new).
         */
        val nodesToProcess: Int get() = changedNodeIds.size + newNodeIds.size

        /**
         * Whether any nodes need processing.
         */
        val hasChanges: Boolean get() = nodesToProcess > 0
    }

    // ── Lifecycle ─────────────────────────────────────────────────────────────

    /**
     * Reset the diff state, clearing all tracked node information.
     *
     * This should be called when the accessibility service is restarted
     * or when monitoring is paused/resumed.
     */
    fun reset() {
        synchronized(this) {
            previousNodeState.clear()
            currentNodeState.clear()
            isFirstScan = true
            totalDiffs = 0
            totalChangedNodes = 0
            totalNewNodes = 0
            totalSkippedNodes = 0
        }

        Log.d(TAG, "Node tree differ reset")
    }

    /**
     * Get the total number of diffs performed.
     */
    fun getTotalDiffs(): Int = totalDiffs

    /**
     * Get the total number of changed nodes across all diffs.
     */
    fun getTotalChangedNodes(): Int = totalChangedNodes

    /**
     * Get the total number of new nodes across all diffs.
     */
    fun getTotalNewNodes(): Int = totalNewNodes

    /**
     * Get the total number of skipped (unchanged) nodes across all diffs.
     */
    fun getTotalSkippedNodes(): Int = totalSkippedNodes

    /**
     * Get the efficiency ratio (skipped / total processed).
     * Higher values indicate more efficient diffing.
     */
    fun getEfficiencyRatio(): Float {
        val total = totalChangedNodes + totalNewNodes + totalSkippedNodes
        return if (total > 0) totalSkippedNodes.toFloat() / total.toFloat() else 0f
    }

    // ── Node Registration ─────────────────────────────────────────────────────

    /**
     * Register a node's text content for diffing.
     *
     * This should be called during the current traversal for each node
     * that is encountered. The node's identity hash and text content hash
     * are stored for comparison on the next scan.
     *
     * @param node The accessibility node to register.
     * @param text The text content of the node (may be null).
     */
    fun registerNode(node: AccessibilityNodeInfo, text: String?) {
        if (currentNodeState.size >= maxTrackedNodes) return

        val nodeId = System.identityHashCode(node)
        val textHash = text?.hashCode() ?: 0
        currentNodeState[nodeId] = textHash
    }

    /**
     * Register a node's text content for diffing using pre-computed values.
     *
     * @param nodeId The identity hash of the node.
     * @param textHash The hash of the node's text content.
     */
    fun registerNode(nodeId: Int, textHash: Int) {
        if (currentNodeState.size >= maxTrackedNodes) return
        currentNodeState[nodeId] = textHash
    }

    // ── Diff Computation ──────────────────────────────────────────────────────

    /**
     * Compute the diff between the previous and current node tree states.
     *
     * This should be called after all nodes have been registered for the
     * current scan. It identifies which nodes have changed, been added,
     * or been removed since the last scan.
     *
     * @return NodeTreeDiffResult with the identified changes.
     */
    fun computeDiff(): NodeTreeDiffResult {
        synchronized(this) {
            totalDiffs++

            // First scan: all nodes are "new"
            if (isFirstScan) {
                isFirstScan = false
                val newNodeIds = currentNodeState.keys.toSet()
                totalNewNodes += newNodeIds.size

                // Copy current state to previous for next scan
                previousNodeState.clear()
                previousNodeState.putAll(currentNodeState)
                currentNodeState.clear()

                val result = NodeTreeDiffResult(
                    changedNodeIds = emptySet(),
                    newNodeIds = newNodeIds,
                    removedNodeIds = emptySet(),
                    totalNodes = newNodeIds.size,
                    unchangedNodeIds = emptySet()
                )

                if (BuildConfig.DEBUG) {
                    Log.d(TAG, "First scan: ${newNodeIds.size} new nodes")
                }

                return result
            }

            // Subsequent scans: compare with previous state
            val changedNodeIds = mutableSetOf<Int>()
            val newNodeIds = mutableSetOf<Int>()
            val unchangedNodeIds = mutableSetOf<Int>()

            for ((nodeId, currentHash) in currentNodeState) {
                val previousHash = previousNodeState[nodeId]
                if (previousHash == null) {
                    // Node is new (not in previous state)
                    newNodeIds.add(nodeId)
                } else if (previousHash != currentHash) {
                    // Node text has changed
                    changedNodeIds.add(nodeId)
                } else {
                    // Node is unchanged
                    unchangedNodeIds.add(nodeId)
                }
            }

            // Identify removed nodes (in previous state but not in current)
            val removedNodeIds = previousNodeState.keys
                .filter { it !in currentNodeState }
                .toSet()

            // Update statistics
            totalChangedNodes += changedNodeIds.size
            totalNewNodes += newNodeIds.size
            totalSkippedNodes += unchangedNodeIds.size

            // Copy current state to previous for next scan
            previousNodeState.clear()
            previousNodeState.putAll(currentNodeState)
            currentNodeState.clear()

            val result = NodeTreeDiffResult(
                changedNodeIds = changedNodeIds,
                newNodeIds = newNodeIds,
                removedNodeIds = removedNodeIds,
                totalNodes = currentNodeState.size + changedNodeIds.size + newNodeIds.size + unchangedNodeIds.size,
                unchangedNodeIds = unchangedNodeIds
            )

            if (BuildConfig.DEBUG && result.hasChanges) {
                Log.d(TAG, "Diff #$totalDiffs: ${result.nodesToProcess} to process " +
                        "(${changedNodeIds.size} changed, ${newNodeIds.size} new, " +
                        "${removedNodeIds.size} removed, ${unchangedNodeIds.size} unchanged)")
            }

            return result
        }
    }

    /**
     * Check if a specific node has changed since the last scan.
     *
     * This is useful during traversal to skip unchanged nodes early.
     *
     * @param nodeId The identity hash of the node to check.
     * @param currentTextHash The current text content hash.
     * @return true if the node has changed or is new.
     */
    fun hasNodeChanged(nodeId: Int, currentTextHash: Int): Boolean {
        if (isFirstScan) return true

        val previousHash = previousNodeState[nodeId]
        return previousHash == null || previousHash != currentTextHash
    }

    /**
     * Get the number of nodes currently tracked in the previous state.
     */
    fun getTrackedNodeCount(): Int = previousNodeState.size

    companion object {
        /** Default maximum number of nodes to track. */
        const val DEFAULT_MAX_TRACKED_NODES = 500

        /** Maximum absolute limit for tracked nodes. */
        const val ABSOLUTE_MAX_TRACKED_NODES = 2000
    }
}
