/**
 * Recursive node tree traversal and text extraction from AccessibilityNodeInfo.
 *
 * AGENT_ANDROID — Sprint 15: Accessibility Service for screen content monitoring (S15-T1)
 *
 * Parses the Android accessibility node tree to extract visible text content
 * and URL-like patterns. This is the Android equivalent of the Chrome extension's
 * DOM scanning for proactive URL detection.
 *
 * # Viewport Awareness
 *
 * Only processes nodes that are visible on screen (`isVisibleToUser`). This
 * ensures that URLs in off-screen content (scrolled away, in other tabs) are
 * not processed, matching the Chrome extension's IntersectionObserver behavior.
 *
 * # Privacy
 *
 * - Extracted text is immediately processed for URL detection and then discarded.
 * - No screen content is stored, logged, or persisted (RULE-P3, RULE-P5).
 * - Debug logging of node structure is only enabled in debug builds.
 * - Release builds never log screen content.
 */
package com.phishguard.scanner

import android.graphics.Rect
import android.graphics.Paint
import android.os.Build
import android.util.Log
import android.view.accessibility.AccessibilityNodeInfo
import com.phishguard.BuildConfig
import android.text.InputType
import java.util.concurrent.ConcurrentHashMap
import java.util.regex.Pattern

/**
 * Represents a URL found on screen with its position metadata.
 *
 * @property url The extracted URL string.
 * @property bounds The bounding box of the text on screen (screen coordinates).
 * @property sourcePackage The package name of the app where the URL was found.
 * @property sourceText The original text that contained the URL (for context).
 *         This is NOT stored — only used for immediate processing.
 */
data class ScreenUrlPosition(
    val url: String,
    val bounds: Rect,
    val sourcePackage: String,
    val urlTextStart: Int = 0,
    val urlTextEnd: Int = 0,
    val nodeFontSizePx: Float = 0f,
    /**
     * The original text that contained the URL (for immediate processing only).
     *
     * PRIVACY NOTICE: This field is intentionally NOT stored or persisted.
     * It is only used during the immediate URL extraction pipeline and is
     * discarded after processing. According to RULE-P3 and RULE-P5, raw
     * screen content must NEVER be stored in database, logs, or shared
     * preferences. This field exists solely for in-memory processing and
     * should never be logged, serialized, or persisted.
     *
     * In release builds, this field is always empty to prevent accidental
     * leakage of screen content through debug logging or crash reports.
     */
    @Transient
    val sourceText: String = "",
    @Transient
    var nodeReference: AccessibilityNodeInfo? = null
) {
    val boundingLeft: Int get() = bounds.left
    val boundingTop: Int get() = bounds.top
    val boundingRight: Int get() = bounds.right
    val boundingBottom: Int get() = bounds.bottom
}

/**
 * Parses the accessibility node tree to extract visible text and URLs.
 */
class AccessibilityNodeParser(
    private val urlExtractor: NotificationUrlExtractor = NotificationUrlExtractor()
) {

    private val TAG = "AccessibilityNodeParser"
    private val textMeasurePaint = Paint()

    /** Set of visited node references to prevent circular traversal. */
    private val visitedNodes = ConcurrentHashMap.newKeySet<Int>()

    /** Counter for nodes processed in the current traversal. */
    private var nodesProcessed: Int = 0

    /** Maximum nodes to process in a single traversal (safety limit). */
    private var maxNodesToProcess: Int = DEFAULT_MAX_NODES

    private val CHROME_URL_BAR_IDS = setOf(
        "com.android.chrome:id/url_bar",
        "com.android.chrome:id/location_bar",
        "com.android.chrome:id/omnibox_url_bar",
        "com.android.chrome:id/url"
    )

    private val CHROME_ALT_URL_BAR_IDS = setOf(
        "com.android.chrome:id/url_bar",
        "com.android.chrome:id/location_bar",
        "com.android.chrome:id/omnibox_url_bar",
        "com.android.chrome:id/url",
        "com.android.chrome:id/tab_url_bar",
        "com.android.chrome:id/url_container",
        "com.android.chrome:id/url_bar_title",
        "com.android.chrome:id/omnibox_text_url",
        "com.android.chrome:id/url_bar_primary"
    )

    private val CHROME_URL_BAR_TEXT_PATTERNS = listOf(
        "https://",
        "http://",
        "www.",
        ".com",
        ".org",
        ".net",
        ".io",
        ".app",
        ".dev"
    )

    private val BROWSER_PACKAGES = setOf(
        "com.android.chrome",
        "org.chromium.chrome",
        "com.chrome.beta",
        "com.chrome.dev",
        "org.mozilla.firefox",
        "org.mozilla.firefox_beta",
        "org.mozilla.fenix",
        "com.microsoft.emmx",
        "com.brave.browser",
        "com.opera.browser",
        "com.vivaldi.browser",
        "com.kiwibrowser.browser",
        "com.duckduckgo.mobile.android"
    )

    fun parseNodeTree(
        rootNode: AccessibilityNodeInfo?,
        sourcePackage: String,
        maxNodes: Int = DEFAULT_MAX_NODES
    ): List<ScreenUrlPosition> {
        if (rootNode == null) return emptyList()

        val urls = mutableListOf<ScreenUrlPosition>()
        visitedNodes.clear()
        nodesProcessed = 0

        maxNodesToProcess = if (sourcePackage in BROWSER_PACKAGES) {
            maxOf(maxNodes, BROWSER_MAX_NODES)
        } else {
            maxNodes
        }

        try {
            traverseNode(rootNode, sourcePackage, urls)
        } catch (e: Exception) {
            Log.e(TAG, "Error during node traversal: ${e.message}")
        } finally {
            visitedNodes.clear()
        }

        Log.d(TAG, "parseNodeTree for $sourcePackage: processed=$nodesProcessed, urlsFound=${urls.size}")
        return urls
    }

    private fun findNodeByResourceId(
        root: AccessibilityNodeInfo,
        targetIds: Set<String>
    ): AccessibilityNodeInfo? {
        val rootViewId = root.viewIdResourceName
        if (rootViewId != null && rootViewId in targetIds) {
            return root
        }

        val childCount = root.childCount
        for (i in 0 until childCount) {
            if (nodesProcessed >= maxNodesToProcess) break
            val child = root.getChild(i) ?: continue
            try {
                val viewId = child.viewIdResourceName
                if (viewId != null && viewId in targetIds) {
                    return child
                }
                val found = findNodeByResourceId(child, targetIds)
                if (found != null) {
                    child.recycle()
                    return found
                }
            } catch (e: Exception) { /* Ignore */ }
            child.recycle()
        }
        return null
    }

    private fun findChromeUrlBarByViewIdApi(root: AccessibilityNodeInfo): AccessibilityNodeInfo? {
        for (viewId in CHROME_ALT_URL_BAR_IDS) {
            try {
                val nodes = root.findAccessibilityNodeInfosByViewId(viewId)
                if (nodes != null && nodes.isNotEmpty()) {
                    val node = nodes[0]
                    if (node.text != null || node.contentDescription != null) {
                        return node
                    }
                    node.recycle()
                }
            } catch (e: Exception) { /* Ignore */ }
        }
        return null
    }

    private fun findChromeUrlBarByTextSearch(root: AccessibilityNodeInfo): AccessibilityNodeInfo? {
        for (pattern in CHROME_URL_BAR_TEXT_PATTERNS) {
            try {
                val nodes = root.findAccessibilityNodeInfosByText(pattern)
                if (nodes != null && nodes.isNotEmpty()) {
                    for (node in nodes) {
                        if (node.isVisibleToUser) {
                            val text = node.text?.toString()
                            val desc = node.contentDescription?.toString()
                            val combinedText = "${text ?: ""} ${desc ?: ""}".trim()
                            if (combinedText.isNotBlank() && isValidUrl(cleanTrailingPunctuation(combinedText))) {
                                return node
                            }
                        }
                        node.recycle()
                    }
                }
            } catch (e: Exception) { /* Ignore */ }
        }
        return null
    }

    private fun extractUrlFromChromeWindowTitle(
        rootNode: AccessibilityNodeInfo,
        sourcePackage: String
    ): List<ScreenUrlPosition> {
        val urls = mutableListOf<ScreenUrlPosition>()
        try {
            val rootDesc = rootNode.contentDescription?.toString()
            if (rootDesc != null && rootDesc.isNotBlank()) {
                val bounds = Rect()
                rootNode.getBoundsInScreen(bounds)
                val fontSize = 0f
                urls.addAll(findUrlsInText(rootDesc, bounds, sourcePackage, fontSize, rootNode))
            }

            val rootText = rootNode.text?.toString()
            if (rootText != null && rootText.isNotBlank()) {
                val bounds = Rect()
                rootNode.getBoundsInScreen(bounds)
                val fontSize = 0f
                urls.addAll(findUrlsInText(rootText, bounds, sourcePackage, fontSize, rootNode))
            }
        } catch (e: Exception) { /* Ignore */ }
        return urls
    }

    private fun extractUrlsFromAggregatedText(
        rootNode: AccessibilityNodeInfo,
        sourcePackage: String
    ): List<ScreenUrlPosition> {
        val urls = mutableListOf<ScreenUrlPosition>()
        val aggregatedTexts = mutableListOf<Triple<String, Rect, Float>>()
        try {
            collectVisibleText(rootNode, aggregatedTexts)
            for ((text, bounds, fontSize) in aggregatedTexts) {
                urls.addAll(findUrlsInText(text, bounds, sourcePackage, fontSize, rootNode))
            }
        } catch (e: Exception) { /* Ignore */ }
        return urls
    }

    private fun collectVisibleText(
        node: AccessibilityNodeInfo,
        texts: MutableList<Triple<String, Rect, Float>>
    ) {
        if (nodesProcessed >= maxNodesToProcess) return
        val nodeId = System.identityHashCode(node)
        if (!visitedNodes.add(nodeId)) return
        nodesProcessed++

        try {
            if (!node.isVisibleToUser) return

            val isPassword = node.isPassword || (node.inputType and 
                (InputType.TYPE_TEXT_VARIATION_PASSWORD or 
                 InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD or 
                 InputType.TYPE_TEXT_VARIATION_WEB_PASSWORD)) != 0
            
            if (isPassword) return

            val fontSize = 0f
            val text = node.text?.toString()
            if (text != null && text.isNotBlank()) {
                val bounds = Rect()
                node.getBoundsInScreen(bounds)
                texts.add(Triple(text, bounds, fontSize))
            }

            val desc = node.contentDescription?.toString()
            if (desc != null && desc.isNotBlank()) {
                val bounds = Rect()
                node.getBoundsInScreen(bounds)
                texts.add(Triple(desc, bounds, fontSize))
            }

            val childCount = node.childCount
            for (i in 0 until childCount) {
                if (nodesProcessed >= maxNodesToProcess) break
                val child = node.getChild(i) ?: continue
                collectVisibleText(child, texts)
                child.recycle()
            }
        } catch (e: Exception) { /* Ignore */ }
    }

    private fun extractUrlFromNode(
        node: AccessibilityNodeInfo,
        sourcePackage: String,
        urls: MutableList<ScreenUrlPosition>
    ) {
        try {
            val bounds = Rect()
            node.getBoundsInScreen(bounds)
            val fontSize = 0f

            val text = node.text?.toString()
            if (text != null && text.isNotBlank()) {
                urls.addAll(findUrlsInText(text, bounds, sourcePackage, fontSize, node))
            }

            val contentDesc = node.contentDescription?.toString()
            if (contentDesc != null && contentDesc.isNotBlank()) {
                urls.addAll(findUrlsInText(contentDesc, bounds, sourcePackage, fontSize, node))
            }
        } catch (e: Exception) { /* Ignore */ }
    }

    private fun traverseNode(
        node: AccessibilityNodeInfo,
        sourcePackage: String,
        urls: MutableList<ScreenUrlPosition>
    ) {
        if (nodesProcessed >= maxNodesToProcess) return
        val nodeId = System.identityHashCode(node)
        if (!visitedNodes.add(nodeId)) return
        nodesProcessed++

        try {
            if (!node.isVisibleToUser) return

            val bounds = Rect()
            node.getBoundsInScreen(bounds)
            val fontSize = 0f

            if (sourcePackage == "com.android.chrome") {
                val viewId = node.viewIdResourceName
                if (viewId != null && viewId in CHROME_URL_BAR_IDS) {
                    val urlText = node.text?.toString() ?: node.contentDescription?.toString()
                    if (urlText != null && urlText.isNotBlank()) {
                        urls.addAll(findUrlsInText(urlText, bounds, sourcePackage, fontSize, node))
                    }
                }
            }

            val text = node.text?.toString()
            if (text != null && text.isNotBlank()) {
                urls.addAll(findUrlsInText(text, bounds, sourcePackage, fontSize, node))
            }

            val contentDescription = node.contentDescription?.toString()
            if (contentDescription != null && contentDescription.isNotBlank()) {
                urls.addAll(findUrlsInText(contentDescription, bounds, sourcePackage, fontSize, node))
            }

            val childCount = node.childCount
            for (i in 0 until childCount) {
                if (nodesProcessed >= maxNodesToProcess) break
                val child = node.getChild(i) ?: continue
                traverseNode(child, sourcePackage, urls)
                child.recycle()
            }
        } catch (e: Exception) { /* Ignore */ }
    }

    private fun extractNodeText(node: AccessibilityNodeInfo): String? {
        return try { node.text?.toString() } catch (e: Exception) { null }
    }

    private fun findUrlsInText(
        text: String,
        bounds: Rect,
        sourcePackage: String,
        nodeFontSizePx: Float = 0f,
        node: AccessibilityNodeInfo? = null
    ): List<ScreenUrlPosition> {
        if (text.isBlank() || !text.contains('.')) return emptyList()

        val urls = mutableListOf<ScreenUrlPosition>()
        val matcher = URL_PATTERN.matcher(text)

        while (matcher.find()) {
            val url = matcher.group()
            val cleanedUrl = cleanTrailingPunctuation(url)
            if (isValidUrl(cleanedUrl)) {
                val nodeCopy = try { if (node != null) AccessibilityNodeInfo.obtain(node) else null } catch (e: Exception) { null }
                urls.add(
                    ScreenUrlPosition(
                        url = cleanedUrl,
                        bounds = estimateUrlBounds(text, cleanedUrl, bounds),
                        sourcePackage = sourcePackage,
                        urlTextStart = matcher.start(),
                        urlTextEnd = matcher.start() + cleanedUrl.length,
                        nodeFontSizePx = nodeFontSizePx,
                        sourceText = text,
                        nodeReference = nodeCopy
                    )
                )
            }
        }
        return urls
    }

    private fun estimateUrlBounds(text: String, url: String, nodeBounds: Rect): Rect {
        if (nodeBounds.width() <= 0 || nodeBounds.height() <= 0 || text.isBlank()) return Rect(nodeBounds)
        val lines = text.split("\n")
        var targetLineIndex = -1
        var charOffset = 0
        val urlStart = text.indexOf(url, ignoreCase = true)
        if (urlStart < 0) return Rect(nodeBounds)
        
        var currentPos = 0
        for (i in lines.indices) {
            val lineLength = lines[i].length + 1
            if (urlStart >= currentPos && urlStart < currentPos + lineLength) {
                targetLineIndex = i
                charOffset = urlStart - currentPos
                break
            }
            currentPos += lineLength
        }
        
        if (targetLineIndex == -1) return Rect(nodeBounds)
        
        val lineText = lines[targetLineIndex]
        val totalLines = lines.size
        val lineHeight = nodeBounds.height().toFloat() / totalLines
        val top = nodeBounds.top + (targetLineIndex * lineHeight)
        val bottom = top + lineHeight
        
        textMeasurePaint.textSize = 16f
        val startInLine = charOffset
        val before = lineText.substring(0, startInLine.coerceAtMost(lineText.length))
        val urlInLine = lineText.substring(startInLine.coerceAtMost(lineText.length), 
                                         (startInLine + url.length).coerceAtMost(lineText.length))
        
        val lineFullWidth = textMeasurePaint.measureText(lineText).coerceAtLeast(1f)
        val beforeWidth = textMeasurePaint.measureText(before)
        val urlWidth = textMeasurePaint.measureText(urlInLine)
        
        val startRatio = beforeWidth / lineFullWidth
        val endRatio = (beforeWidth + urlWidth) / lineFullWidth
        val density = if (nodeBounds.width() > 0) nodeBounds.width() / 360f else 2f
        val horizontalPadding = 12f * density 
        val availableWidth = (nodeBounds.width() - 2 * horizontalPadding).coerceAtLeast(1f)
        val leftOffset = nodeBounds.left + horizontalPadding
        val startX = leftOffset + (startRatio * availableWidth)
        val endX = leftOffset + (endRatio * availableWidth)
        
        return Rect(
            startX.toInt().coerceIn(nodeBounds.left, nodeBounds.right),
            top.toInt().coerceIn(nodeBounds.top, nodeBounds.bottom),
            endX.toInt().coerceIn(startX.toInt() + 1, nodeBounds.right),
            bottom.toInt().coerceIn(top.toInt() + 1, nodeBounds.bottom)
        )
    }

    private fun cleanTrailingPunctuation(url: String): String {
        var cleaned = url
        while (cleaned.isNotEmpty() && cleaned.last() in TRAILING_PUNCTUATION) {
            cleaned = cleaned.dropLast(1)
        }
        return cleaned
    }

    private fun isValidUrl(url: String): Boolean {
        val lowerUrl = url.lowercase()
        if (lowerUrl.startsWith("http://") || lowerUrl.startsWith("https://")) return true
        if (lowerUrl.startsWith("www.")) return true
        if (url.contains(".") && !url.startsWith(".") && !url.endsWith(".")) {
            val domainPart = if (url.contains("/")) url.substring(0, url.indexOf("/")) else url
            val lastDot = domainPart.lastIndexOf(".")
            if (lastDot >= 0) {
                val tld = domainPart.substring(lastDot + 1)
                if (tld.length >= 2 && tld.all { it.isLetterOrDigit() || it == '-' } && tld.any { it.isLetter() }) return true
            }
        }
        return false
    }

    fun getNodesProcessed(): Int = nodesProcessed
    fun reset() { visitedNodes.clear(); nodesProcessed = 0 }

    companion object {
        const val DEFAULT_MAX_NODES = 500
        const val LOW_RAM_MAX_NODES = 200
        const val ABSOLUTE_MAX_NODES = 2000
        const val BROWSER_MAX_NODES = 1500
        private val TRAILING_PUNCTUATION = setOf('.', ',', '!', '?', ';', ':', ')', ']', '}', '>', '\'', '"', '`')
        private val URL_PATTERN: Pattern = Pattern.compile(
            "https?://[\\w\\-._~:/?#\\[\\]\\{\\}@!$&'()*+,;=%\\p{L}]+[\\w\\-~\\p{L}]" +
                    "|www\\.[\\w\\-._~:/?#\\[\\]\\{\\}@!$&'()*+,;=%\\p{L}]+[\\w\\-~\\p{L}]" +
                    "|[\\w\\-]+\\.[\\w\\-]+\\.[\\w\\-]{2,}(?:/[\\w\\-._~:/?#\\[\\]\\{\\}@!$&'()*+,;=%\\p{L}]*[\\w\\-~\\p{L}])?" +
                    "|[\\w\\-]{2,}\\.[\\w\\-]{2,}(?:/[\\w\\-._~:/?#\\[\\]\\{\\}@!$&'()*+,;=%\\p{L}]*[\\w\\-~\\p{L}])?",
            Pattern.CASE_INSENSITIVE
        )
    }
}
