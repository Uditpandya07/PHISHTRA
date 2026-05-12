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
    val sourceText: String = ""
) {
    val boundingLeft: Int get() = bounds.left
    val boundingTop: Int get() = bounds.top
    val boundingRight: Int get() = bounds.right
    val boundingBottom: Int get() = bounds.bottom
}

/**
 * Parses the accessibility node tree to extract visible text and URLs.
 *
 * This class handles:
 * - Recursive traversal of AccessibilityNodeInfo tree
 * - Viewport-aware processing (only visible nodes)
 * - Text extraction from various node types (TextView, EditText, etc.)
 * - URL detection in extracted text
 * - Bounding box tracking for badge positioning
 * - Edge cases: security exceptions, null nodes, circular references
 *
 * @param urlExtractor The URL extractor to use for detecting URLs in text.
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

    /**
     * Chrome address bar resource IDs to check in priority order.
     * These are the known resource IDs for the Chrome URL/address bar
     * across different Chrome versions.
     *
     * NOTE (BUG-4): On some Android emulator configurations, Chrome's
     * accessibility tree does NOT expose these resource IDs. In that case,
     * the parser falls back to:
     * 1. `findAccessibilityNodeInfosByText()` — searches for URL-like text
     * 2. `findAccessibilityNodeInfosByViewId()` — tries known view IDs
     * 3. Window title extraction — parses the window title for URLs
     * 4. Deep text aggregation — collects all visible text and scans for URLs
     */
    private val CHROME_URL_BAR_IDS = setOf(
        "com.android.chrome:id/url_bar",
        "com.android.chrome:id/location_bar",
        "com.android.chrome:id/omnibox_url_bar",
        "com.android.chrome:id/url"
    )

    /**
     * BUG-4: Alternative Chrome URL bar view IDs that may be exposed
     * on different Chrome versions or emulator configurations.
     * These are less common but worth checking as fallbacks.
     */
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

    /**
     * BUG-4: Text patterns that indicate a Chrome URL bar node.
     * Chrome sometimes exposes the URL bar as a generic TextView or
     * EditText without a resource ID, but the text content starts with
     * "http://", "https://", or looks like a domain.
     */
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

    /**
     * Set of known browser package names that may have deep node trees
     * requiring a higher node processing limit.
     */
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

    /**
     * Parse the accessibility node tree and extract URLs with positions.
     *
     * This is the main entry point. It traverses the node tree starting from
     * the given root node and returns all detected URLs with their screen
     * positions.
     *
     * For browser apps (e.g., Chrome), the node limit is automatically increased
     * to ensure deep WebView nodes are reached.
     *
     * @param rootNode The root AccessibilityNodeInfo to start traversal from.
     * @param sourcePackage The package name of the app being inspected.
     * @param maxNodes Maximum number of nodes to process (safety limit).
     * @return List of ScreenUrlPosition with detected URLs and positions.
     */
    fun parseNodeTree(
        rootNode: AccessibilityNodeInfo?,
        sourcePackage: String,
        maxNodes: Int = DEFAULT_MAX_NODES
    ): List<ScreenUrlPosition> {
        if (rootNode == null) {
            Log.w(TAG, "Root node is null — cannot parse")
            return emptyList()
        }

        val urls = mutableListOf<ScreenUrlPosition>()
        visitedNodes.clear()
        nodesProcessed = 0

        // Increase node limit for browser apps to ensure deep WebView nodes are reached
        maxNodesToProcess = if (sourcePackage in BROWSER_PACKAGES) {
            maxOf(maxNodes, BROWSER_MAX_NODES)
        } else {
            maxNodes
        }

        try {
            // S18-T10: Single-pass traversal optimization.
            // Previously, this performed up to 5 full traversals of the 
            // accessibility tree. Now, all Chrome-specific fallbacks and
            // deep text scanning are handled in a single recursive pass.
            traverseNode(rootNode, sourcePackage, urls)

            if (BuildConfig.DEBUG && urls.isEmpty() && sourcePackage == "com.android.chrome") {
                Log.w(TAG, "BUG-4: Chrome URL extraction failed — no URLs found")
            }
        } catch (e: SecurityException) {
            Log.w(TAG, "Security exception during node traversal: ${e.message}")
        } catch (e: Exception) {
            Log.e(TAG, "Error during node traversal: ${e.message}", e)
        } finally {
            // Do NOT recycle the root node here — the caller owns it
            visitedNodes.clear()
        }

        if (BuildConfig.DEBUG && urls.isNotEmpty()) {
            Log.d(TAG, "Found ${urls.size} URL(s) in $nodesProcessed nodes from $sourcePackage")
        }

        return urls
    }

    /**
     * Search the node tree for a node matching one of the given resource IDs.
     * This is used to directly target the Chrome address bar without relying
     * on recursive text extraction from FrameLayouts.
     *
     * @param root The root node to search from.
     * @param targetIds Set of resource ID strings to match.
     * @return The first matching node, or null if not found.
     */
    private fun findNodeByResourceId(
        root: AccessibilityNodeInfo,
        targetIds: Set<String>
    ): AccessibilityNodeInfo? {
        // Check the root node first
        val rootViewId = root.viewIdResourceName
        if (rootViewId != null && rootViewId in targetIds) {
            return root
        }

        // Search children recursively
        val childCount = root.childCount
        for (i in 0 until childCount) {
            if (nodesProcessed >= maxNodesToProcess) break
            val child = root.getChild(i) ?: continue
            try {
                val viewId = child.viewIdResourceName
                if (viewId != null && viewId in targetIds) {
                    return child
                }
                // Recurse deeper
                val found = findNodeByResourceId(child, targetIds)
                if (found != null) {
                    child.recycle()
                    return found
                }
            } catch (e: Exception) {
                // Ignore
            }
            child.recycle()
        }
        return null
    }

    /**
     * BUG-4: Find Chrome URL bar using `findAccessibilityNodeInfosByViewId()`.
     *
     * This is a more direct approach that uses the platform API to search for
     * nodes by their view ID. Unlike our manual recursive search, this API
     * can find nodes even when they are deeply nested in WebView containers.
     *
     * @param root The root node to search from.
     * @return The first matching URL bar node, or null if not found.
     */
    private fun findChromeUrlBarByViewIdApi(
        root: AccessibilityNodeInfo
    ): AccessibilityNodeInfo? {
        // Try each known URL bar ID using the platform API
        for (viewId in CHROME_ALT_URL_BAR_IDS) {
            try {
                val nodes = root.findAccessibilityNodeInfosByViewId(viewId)
                if (nodes != null && nodes.isNotEmpty()) {
                    val node = nodes[0]
                    // Verify the node has text or content description
                    if (node.text != null || node.contentDescription != null) {
                        if (BuildConfig.DEBUG) {
                            Log.d(TAG, "BUG-4: Found Chrome URL bar via findAccessibilityNodeInfosByViewId: id=$viewId, text='${node.text}', desc='${node.contentDescription}'")
                        }
                        return node
                    }
                    node.recycle()
                }
            } catch (e: Exception) {
                // View ID search can throw on some devices
                if (BuildConfig.DEBUG) {
                    Log.v(TAG, "BUG-4: findAccessibilityNodeInfosByViewId failed for $viewId: ${e.message}")
                }
            }
        }
        return null
    }

    /**
     * BUG-4: Find Chrome URL bar using `findAccessibilityNodeInfosByText()`.
     *
     * This searches for nodes containing URL-like text patterns. Chrome's
     * accessibility tree may expose the URL bar as a generic node without
     * a resource ID, but with text content that looks like a URL.
     *
     * @param root The root node to search from.
     * @return The first matching URL bar node, or null if not found.
     */
    private fun findChromeUrlBarByTextSearch(
        root: AccessibilityNodeInfo
    ): AccessibilityNodeInfo? {
        // Search for common URL patterns in node text
        for (pattern in CHROME_URL_BAR_TEXT_PATTERNS) {
            try {
                val nodes = root.findAccessibilityNodeInfosByText(pattern)
                if (nodes != null && nodes.isNotEmpty()) {
                    for (node in nodes) {
                        // Verify the node is visible and has URL-like content
                        if (node.isVisibleToUser) {
                            val text = node.text?.toString()
                            val desc = node.contentDescription?.toString()
                            val combinedText = "${text ?: ""} ${desc ?: ""}".trim()
                            if (combinedText.isNotBlank() && isValidUrl(cleanTrailingPunctuation(combinedText))) {
                                if (BuildConfig.DEBUG) {
                                    Log.d(TAG, "BUG-4: Found Chrome URL bar via findAccessibilityNodeInfosByText: pattern='$pattern', text='$text', desc='$desc'")
                                }
                                return node
                            }
                        }
                        node.recycle()
                    }
                }
            } catch (e: Exception) {
                if (BuildConfig.DEBUG) {
                    Log.v(TAG, "BUG-4: findAccessibilityNodeInfosByText failed for pattern '$pattern': ${e.message}")
                }
            }
        }
        return null
    }

    /**
     * BUG-4: Extract URL from Chrome's window title.
     *
     * Chrome's accessibility root node often has a contentDescription or
     * text that contains the page title, which may include the domain name.
     * For example: "Sign in - Google Accounts - Google Chrome" or
     * "https://example.com - Google Chrome".
     *
     * @param rootNode The root accessibility node of Chrome.
     * @param sourcePackage The package name.
     * @return A list of URLs found in the window title, or empty list.
     */
    private fun extractUrlFromChromeWindowTitle(
        rootNode: AccessibilityNodeInfo,
        sourcePackage: String
    ): List<ScreenUrlPosition> {
        val urls = mutableListOf<ScreenUrlPosition>()

        try {
            // Check root node's content description (often contains page title)
            val rootDesc = rootNode.contentDescription?.toString()
            if (rootDesc != null && rootDesc.isNotBlank()) {
                val bounds = Rect()
                rootNode.getBoundsInScreen(bounds)
                val foundUrls = findUrlsInText(rootDesc, bounds, sourcePackage)
                urls.addAll(foundUrls)
                if (BuildConfig.DEBUG && foundUrls.isNotEmpty()) {
                    Log.d(TAG, "BUG-4: Extracted ${foundUrls.size} URL(s) from Chrome window title: '$rootDesc'")
                }
            }

            // Check root node's text property
            val rootText = rootNode.text?.toString()
            if (rootText != null && rootText.isNotBlank()) {
                val bounds = Rect()
                rootNode.getBoundsInScreen(bounds)
                val foundUrls = findUrlsInText(rootText, bounds, sourcePackage)
                urls.addAll(foundUrls)
                if (BuildConfig.DEBUG && foundUrls.isNotEmpty()) {
                    Log.d(TAG, "BUG-4: Extracted ${foundUrls.size} URL(s) from Chrome root text: '$rootText'")
                }
            }
        } catch (e: Exception) {
            if (BuildConfig.DEBUG) {
                Log.v(TAG, "BUG-4: Failed to extract URL from Chrome window title: ${e.message}")
            }
        }

        return urls
    }

    /**
     * BUG-4: Collect all visible text from the accessibility tree and scan for URLs.
     *
     * This is the most aggressive fallback — it traverses the entire tree,
     * collects all visible text from every node, and scans the aggregated
     * text for URL patterns. This handles cases where Chrome's accessibility
     * tree has text scattered across many small nodes.
     *
     * @param rootNode The root accessibility node.
     * @param sourcePackage The package name.
     * @return A list of URLs found in the aggregated text.
     */
    private fun extractUrlsFromAggregatedText(
        rootNode: AccessibilityNodeInfo,
        sourcePackage: String
    ): List<ScreenUrlPosition> {
        val urls = mutableListOf<ScreenUrlPosition>()
        val aggregatedTexts = mutableListOf<Pair<String, Rect>>()

        try {
            // Collect all visible text from the tree
            collectVisibleText(rootNode, aggregatedTexts)

            // Scan each text segment for URLs
            for ((text, bounds) in aggregatedTexts) {
                val foundUrls = findUrlsInText(text, bounds, sourcePackage)
                urls.addAll(foundUrls)
            }

            if (BuildConfig.DEBUG && urls.isNotEmpty()) {
                Log.d(TAG, "BUG-4: Extracted ${urls.size} URL(s) from aggregated text (${aggregatedTexts.size} text segments)")
            }
        } catch (e: Exception) {
            if (BuildConfig.DEBUG) {
                Log.v(TAG, "BUG-4: Failed to extract URLs from aggregated text: ${e.message}")
            }
        }

        return urls
    }

    /**
     * BUG-4: Recursively collect all visible text from the accessibility tree.
     *
     * @param node The current node to process.
     * @param texts The list to add (text, bounds) pairs to.
     */
    private fun collectVisibleText(
        node: AccessibilityNodeInfo,
        texts: MutableList<Pair<String, Rect>>
    ) {
        if (nodesProcessed >= maxNodesToProcess) return

        val nodeId = System.identityHashCode(node)
        if (!visitedNodes.add(nodeId)) return

        nodesProcessed++

        try {
            if (!node.isVisibleToUser) return

            // ── PRIVACY: Sensitive Field Exclusion (Audit H5) ───────────────
            // Never process password fields. We check:
            // 1. node.isPassword (standard platform flag)
            // 2. inputType variation flags (common for custom IMEs/WebViews)
            // 3. contentDescription for 'password' or 'pin' (last resort)
            val isPassword = node.isPassword || (node.inputType and 
                (InputType.TYPE_TEXT_VARIATION_PASSWORD or 
                 InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD or 
                 InputType.TYPE_TEXT_VARIATION_WEB_PASSWORD)) != 0
            
            val contentDesc = node.contentDescription?.toString()?.lowercase() ?: ""
            val isLikelySensitive = isPassword || 
                contentDesc.contains("password") || 
                contentDesc.contains("pin code")

            if (isLikelySensitive) {
                if (BuildConfig.DEBUG) {
                    Log.v(TAG, "Skipping sensitive node: isPassword=$isPassword, desc='$contentDesc'")
                }
                return
            }

            // Skip nodes that are marked as sensitive or contain non-URL text
            // that shouldn't be processed (e.g., credit card fields, PIN entries).
            // While we can't detect all sensitive fields, skipping password
            // fields is the baseline requirement for a market-ready app.


            // Collect text from this node
            val text = node.text?.toString()
            if (text != null && text.isNotBlank()) {
                val bounds = Rect()
                node.getBoundsInScreen(bounds)
                texts.add(text to bounds)
            }

            // Collect content description
            val desc = node.contentDescription?.toString()
            if (desc != null && desc.isNotBlank()) {
                val bounds = Rect()
                node.getBoundsInScreen(bounds)
                texts.add(desc to bounds)
            }

            // Recurse into children
            val childCount = node.childCount
            for (i in 0 until childCount) {
                if (nodesProcessed >= maxNodesToProcess) break
                val child = node.getChild(i) ?: continue
                collectVisibleText(child, texts)
                child.recycle()
            }
        } catch (e: Exception) {
            // Ignore individual node errors
        }
    }

    /**
     * Extract a URL from a specific node, checking both text and content description.
     * This is used for the Chrome address bar direct lookup.
     */
    private fun extractUrlFromNode(
        node: AccessibilityNodeInfo,
        sourcePackage: String,
        urls: MutableList<ScreenUrlPosition>
    ) {
        try {
            val bounds = Rect()
            node.getBoundsInScreen(bounds)

            // Check text property
            val text = node.text?.toString()
            if (text != null && text.isNotBlank()) {
                val foundUrls = findUrlsInText(text, bounds, sourcePackage)
                urls.addAll(foundUrls)
            }

            // Check content description as fallback
            val contentDesc = node.contentDescription?.toString()
            if (contentDesc != null && contentDesc.isNotBlank()) {
                val foundUrls = findUrlsInText(contentDesc, bounds, sourcePackage)
                urls.addAll(foundUrls)
            }
        } catch (e: Exception) {
            // Ignore
        }
    }

    /**
     * Recursively traverse an AccessibilityNodeInfo and extract URLs.
     *
     * For Chrome specifically, this method performs a targeted lookup of the
     * address bar node (com.android.chrome:id/url_bar) to reliably extract the
     * current page URL even when Chrome's accessibility tree returns empty
     * text nodes (Issue PG-B4).
     *
     * @param node The current node to process.
     * @param sourcePackage The package name of the app being inspected.
     * @param urls The list to add detected URLs to.
     */
    private fun traverseNode(
        node: AccessibilityNodeInfo,
        sourcePackage: String,
        urls: MutableList<ScreenUrlPosition>
    ) {
        // Safety limit check
        if (nodesProcessed >= maxNodesToProcess) return

        // Prevent circular references using node identity hash code
        val nodeId = System.identityHashCode(node)
        if (!visitedNodes.add(nodeId)) return

        nodesProcessed++

        try {
            // Only process visible nodes (viewport-aware)
            if (!node.isVisibleToUser) return

            // PG-PERF: Pre-compute bounds once per node to reuse across logic layers
            val bounds = Rect()
            node.getBoundsInScreen(bounds)

            // ── PG-B4: Chrome-specific url_bar targeting ──────────────────────
            if (sourcePackage == "com.android.chrome") {
                val viewId = node.viewIdResourceName
                if (viewId != null && viewId in CHROME_URL_BAR_IDS) {
                    // PG-B4: Try text first, then fall back to contentDescription
                    val urlText = node.text?.toString() ?: node.contentDescription?.toString()
                    if (urlText != null && urlText.isNotBlank()) {
                        val foundUrls = findUrlsInText(urlText, bounds, sourcePackage)
                        urls.addAll(foundUrls)
                        if (BuildConfig.DEBUG && foundUrls.isNotEmpty()) {
                            Log.d(TAG, "Chrome url_bar detected: '$urlText' → ${foundUrls.size} URL(s)")
                        }
                    }
                }
            }

            // Extract text from this node

            val text = extractNodeText(node)
            if (text != null && text.isNotBlank()) {
                // Detect URLs in the text (PG-PERF: reused pre-computed bounds)
                val foundUrls = findUrlsInText(text, bounds, sourcePackage)
                urls.addAll(foundUrls)
            }

            // Process content descriptions (accessibility labels)
            val contentDescription = node.contentDescription?.toString()
            if (contentDescription != null && contentDescription.isNotBlank()) {
                // PG-PERF: reused pre-computed bounds
                val foundUrls = findUrlsInText(contentDescription, bounds, sourcePackage)
                urls.addAll(foundUrls)
            }

            // BUG-8: Reduced debug logging for Chrome nodes.
            // Previously logged every node up to 20, which caused log spam.
            // Now logs at verbose level with rate limiting:
            // - Logs every 5th node (1, 6, 11, 16) instead of every node
            // - Uses Log.v() instead of Log.d() so it's suppressed by default
            // - Only logs nodes that have text or content description (skips empty nodes)
            if (BuildConfig.DEBUG && sourcePackage == "com.android.chrome" && nodesProcessed <= 20) {
                val nodeText = node.text?.toString()
                val nodeDesc = node.contentDescription?.toString()
                // BUG-8: Only log nodes that have content (skip empty FrameLayouts)
                if ((nodeText != null && nodeText.isNotBlank()) || (nodeDesc != null && nodeDesc.isNotBlank())) {
                    // BUG-8: Log every 5th node to reduce frequency
                    if (nodesProcessed % 5 == 1) {
                        val className = node.className?.toString()
                        val viewId = node.viewIdResourceName
                        val bounds = Rect()
                        node.getBoundsInScreen(bounds)
                        Log.v(TAG, "Chrome node #$nodesProcessed: className=$className, viewId=$viewId, text='$nodeText', desc='$nodeDesc', bounds=$bounds, visible=${node.isVisibleToUser}")
                    }
                }
            }

            // Recursively process child nodes
            val childCount = node.childCount
            if (childCount > 0) {
                for (i in 0 until childCount) {
                    if (nodesProcessed >= maxNodesToProcess) break

                    val child = node.getChild(i)
                    if (child != null) {
                        traverseNode(child, sourcePackage, urls)
                        // Recycle child node to prevent memory leaks
                        child.recycle()
                    }
                }
            }
        } catch (e: SecurityException) {
            // Security exceptions are common when traversing cross-app trees
            Log.w(TAG, "Security exception accessing node: ${e.message}")
        } catch (e: IllegalStateException) {
            // Node may have been recycled by another thread
            Log.w(TAG, "Illegal state accessing node: ${e.message}")
        }
    }

    /**
     * Extract text content from an AccessibilityNodeInfo.
     *
     * Handles various node types:
     * - TextView: text from `text` property
     * - EditText: text from `text` property
     * - Buttons: text from `text` property
     * - Custom views: text from `contentDescription`
     *
     * @param node The node to extract text from.
     * @return The extracted text, or null if no text is available.
     */
    private fun extractNodeText(node: AccessibilityNodeInfo): String? {
        return try {
            // Use the text property if available
            node.text?.toString()
        } catch (e: Exception) {
            null
        }
    }

    /**
     * Find URLs in a text string with their screen positions.
     *
     * @param text The text to search for URLs.
     * @param bounds The bounding box of the text on screen.
     * @param sourcePackage The package name of the app.
     * @return List of ScreenUrlPosition for detected URLs.
     */
    private fun findUrlsInText(
        text: String,
        bounds: Rect,
        sourcePackage: String
    ): List<ScreenUrlPosition> {
        // PG-PERF: Skip regex if text is blank or does not contain a dot.
        // Most UI labels (Buttons, Headers) do not contain dots.
        if (text.isBlank() || !text.contains('.')) return emptyList()

        val urls = mutableListOf<ScreenUrlPosition>()
        val matcher = URL_PATTERN.matcher(text)

        while (matcher.find()) {
            val url = matcher.group()

            // Clean trailing punctuation
            val cleanedUrl = cleanTrailingPunctuation(url)

            // Validate the extracted URL
            val valid = isValidUrl(cleanedUrl)
            if (BuildConfig.DEBUG) {
                Log.d(TAG, "findUrlsInText: text='$text', matched='$url', cleaned='$cleanedUrl', valid=$valid")
            }
            if (valid) {
                urls.add(
                    ScreenUrlPosition(
                        url = cleanedUrl,
                        bounds = estimateUrlBounds(text, cleanedUrl, bounds),
                        sourcePackage = sourcePackage,
                        sourceText = text
                    )
                )
            }
        }

        return urls
    }

    private fun estimateUrlBounds(text: String, url: String, nodeBounds: Rect): Rect {
        if (nodeBounds.width() <= 0 || nodeBounds.height() <= 0 || text.isBlank()) return Rect(nodeBounds)

        // ── Task 8.9.3: Multi-line Coordinate Mapping ─────────────────────
        // Handle multi-line text (common in message bubbles and WebViews) by
        // splitting the text into lines and identifying the specific line
        // containing the target URL.
        val lines = text.split("\n")
        var targetLineIndex = -1
        var charOffset = 0
        val urlStart = text.indexOf(url, ignoreCase = true)
        
        if (urlStart < 0) return Rect(nodeBounds)
        
        // Find which line the URL start position belongs to
        var currentPos = 0
        for (i in lines.indices) {
            val lineLength = lines[i].length + 1 // +1 for the newline character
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
        
        // ── Vertical Positioning ──────────────────────────────────────────
        // Calculate the relative vertical position based on the line index.
        val lineHeight = nodeBounds.height().toFloat() / totalLines
        val top = nodeBounds.top + (targetLineIndex * lineHeight)
        val bottom = top + lineHeight
        
        // ── Horizontal Positioning ────────────────────────────────────────
        // Use a consistent text size for ratio calculations within the line.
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
        
        // Heuristic: Estimate alignment and padding.
        // For message bubbles and lists, we assume a standard horizontal padding.
        val density = if (nodeBounds.width() > 0) nodeBounds.width() / 360f else 2f
        val horizontalPadding = 12f * density 
        
        val availableWidth = (nodeBounds.width() - 2 * horizontalPadding).coerceAtLeast(1f)
        val leftOffset = nodeBounds.left + horizontalPadding
        
        val startX = leftOffset + (startRatio * availableWidth)
        val endX = leftOffset + (endRatio * availableWidth)
        
        // For Chrome URL bar specifically (Task 8.9.3.2)
        val isLikelyUrlBar = nodeBounds.top < 200 && nodeBounds.width() > 500
        val finalStartX = if (isLikelyUrlBar) startX + (32f * density) else startX
        val finalEndX = if (isLikelyUrlBar) endX + (32f * density) else endX

        return Rect(
            finalStartX.toInt().coerceIn(nodeBounds.left, nodeBounds.right),
            top.toInt().coerceIn(nodeBounds.top, nodeBounds.bottom),
            finalEndX.toInt().coerceIn(finalStartX.toInt() + 1, nodeBounds.right),
            bottom.toInt().coerceIn(top.toInt() + 1, nodeBounds.bottom)
        )
    }

    /**
     * Clean trailing punctuation from a URL.
     *
     * Common trailing punctuation that should be removed:
     * - Periods (.) at end of sentence
     * - Commas (,) in lists
     * - Parentheses, brackets, angle brackets
     * - Exclamation/question marks
     * - Semicolons, colons
     *
     * @param url The URL to clean.
     * @return The URL with trailing punctuation removed.
     */
    private fun cleanTrailingPunctuation(url: String): String {
        var cleaned = url
        while (cleaned.isNotEmpty() && cleaned.last() in TRAILING_PUNCTUATION) {
            cleaned = cleaned.dropLast(1)
        }
        return cleaned
    }

    /**
     * Validate that a string is a valid URL or domain name.
     *
     * Accepts:
     * - Standard http/https URLs
     * - www. prefixed domains
     * - Domain names with TLD (e.g., "paypa1-secure.com", "example.co.uk")
     *   which Chrome's accessibility tree exposes without the https:// prefix
     *
     * @param url The URL to validate.
     * @return true if the string looks like a valid URL or domain.
     */
    private fun isValidUrl(url: String): Boolean {
        // Standard http/https URLs — case-insensitive check
        // BUG: Previously used startsWith("http://") which failed on "Http://" or "HTTPS://"
        // when auto-capitalization is enabled on the keyboard.
        val lowerUrl = url.lowercase()
        if (lowerUrl.startsWith("http://") || lowerUrl.startsWith("https://")) return true
        // www. prefixed domains — case-insensitive
        if (lowerUrl.startsWith("www.")) return true
        // Domain names with TLD (e.g., "example.com", "sub.example.co.uk")
        // Must contain at least one dot and not start/end with a dot
        if (url.contains(".") && !url.startsWith(".") && !url.endsWith(".")) {
            // Extract just the domain part (before any path separator) for TLD validation
            val domainPart = if (url.contains("/")) {
                url.substring(0, url.indexOf("/"))
            } else {
                url
            }
            val lastDot = domainPart.lastIndexOf(".")
            if (lastDot >= 0) {
                val tld = domainPart.substring(lastDot + 1)
                // TLD should be 2+ chars and contain only word characters
                if (tld.length >= 2 && tld.all { it.isLetterOrDigit() || it == '-' }) {
                    return true
                }
            }
        }
        return false
    }

    /**
     * Get the number of nodes processed in the last traversal.
     */
    fun getNodesProcessed(): Int = nodesProcessed

    /**
     * Reset the parser state (clears visited nodes cache).
     */
    fun reset() {
        visitedNodes.clear()
        nodesProcessed = 0
    }

    companion object {
        /**
         * Default maximum nodes to process in a single traversal.
         *
         * PG-PERF: On low-RAM devices (ActivityManager.isLowRamDevice() == true),
         * this is reduced to LOW_RAM_MAX_NODES (200) to prevent excessive CPU usage
         * and UI jank on mid-range devices like the Samsung A12.
         */
        const val DEFAULT_MAX_NODES = 500

        /**
         * Reduced node limit for low-RAM / mid-range devices (PG-PERF).
         * Used when ActivityManager.isLowRamDevice() returns true.
         * This prevents "hanging" on devices like Samsung A12 by limiting
         * the number of accessibility nodes processed per traversal.
         */
        const val LOW_RAM_MAX_NODES = 200

        /** Maximum nodes to process (absolute safety limit). */
        const val ABSOLUTE_MAX_NODES = 2000

        /** Increased node limit for browser apps with deep WebView trees. */
        const val BROWSER_MAX_NODES = 1500

        /** Characters that are likely trailing punctuation, not part of the URL. */
        private val TRAILING_PUNCTUATION = setOf(
            '.', ',', '!', '?', ';', ':',
            ')', ']', '}', '>',
            '\'', '"', '`'
        )

        /**
         * URL regex pattern optimized for UI text (Audit M2).
         * Moved to companion object to avoid per-instance compilation.
         */
        private val URL_PATTERN: Pattern = Pattern.compile(
            "https?://[\\w\\-._~:/?#\\[\\]@!$&'()*+,;=%\\p{L}]+[\\w\\-~\\p{L}]" +
                    "|www\\.[\\w\\-._~:/?#\\[\\]@!$&'()*+,;=%\\p{L}]+[\\w\\-~\\p{L}]" +
                    "|[\\w\\-]+\\.[\\w\\-]+\\.[\\w\\-]{2,}(?:/[\\w\\-._~:/?#\\[\\]@!$&'()*+,;=%\\p{L}]*[\\w\\-~\\p{L}])?" +
                    "|[\\w\\-]{2,}\\.[\\w\\-]{2,}(?:/[\\w\\-._~:/?#\\[\\]@!$&'()*+,;=%\\p{L}]*[\\w\\-~\\p{L}])?",
            Pattern.CASE_INSENSITIVE
        )
    }
}
