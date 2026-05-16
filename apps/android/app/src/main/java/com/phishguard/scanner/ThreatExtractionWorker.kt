package com.phishguard.scanner

import android.view.accessibility.AccessibilityNodeInfo

/**
 * Handles the extraction of URLs from the accessibility node tree.
 * Zero-latency path for visual anchoring.
 * 
 * AGENT_ANDROID — Sprint 18: Architectural Split (Issue 7)
 */
class ThreatExtractionWorker(
    private val nodeParser: AccessibilityNodeParser
) {
    fun extractUrls(rootNode: AccessibilityNodeInfo, packageName: String): List<ScreenUrlPosition> {
        return nodeParser.parseNodeTree(rootNode, packageName)
    }
}
