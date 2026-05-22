/**
 * Real-time URL extraction from screen text for Accessibility Service.
 *
 * AGENT_ANDROID — Sprint 15: Real-time URL extraction from screen text (S15-T2)
 *
 * Provides robust URL detection logic for text extracted from screen content
 * via the Accessibility Service. Handles the unique constraints of UI text:
 * short snippets, mixed languages, emoji, partial URLs, non-clickable text URLs.
 *
 * This is the Android equivalent of the Chrome extension's DOM URL extraction
 * for proactive link detection.
 *
 * # URL Formats Handled
 *
 * - Standard http/https URLs
 * - Shortened URLs (bit.ly, t.co, ow.ly, etc.)
 * - URLs without scheme (www. prefixed domains)
 * - URLs with special characters and query parameters
 * - Internationalized domain names (IDN / Unicode)
 * - URLs split across multiple text nodes
 * - URLs with tracking parameters (stripped during normalization)
 *
 * # Privacy
 *
 * - Extracted text is immediately processed for URL detection and then discarded.
 * - No screen content is stored, logged, or persisted (RULE-P3, RULE-P5).
 * - Only URL patterns are extracted — all non-URL text is discarded.
 * - Debug logging of URL counts is only enabled in debug builds.
 * - Release builds never log screen content.
 */
package com.phishguard.scanner

import android.util.Log
import com.phishguard.BuildConfig
import java.net.URI
import java.util.concurrent.ConcurrentHashMap
import java.util.regex.Pattern

/**
 * Extracts URLs from screen text content with position metadata.
 *
 * This class handles URL detection from text extracted via the Accessibility
 * Service's node tree traversal. It is optimized for UI text which may be
 * short, contain emoji, mix languages, and include partial or truncated URLs.
 *
 * @property dedupWindowMs The deduplication window in milliseconds.
 *                          Default: 5 minutes (300,000ms).
 */
class ScreenUrlExtractor(
    private val dedupWindowMs: Long = DEFAULT_DEDUP_WINDOW_MS
) {

    private val TAG = "ScreenUrlExtractor"

    /**
     * URL regex pattern optimized for UI screen text.
     *
     * This pattern handles:
     * - Standard http/https URLs with full path, query, fragment
     * - URLs with authentication (user:pass@host)
     * - URLs with ports (host:port/path)
     * - URLs with special characters in path/query
     * - Internationalized domain names (Unicode characters via \p{L})
     * - URLs without scheme (www. prefixed)
     * - Shortened URLs (any domain with path)
     *
     * The pattern is case-insensitive and matches URLs that may be
     * surrounded by punctuation, whitespace, emoji, or other text.
     */
    private val urlPattern: Pattern = Pattern.compile(
        "https?://[\\w\\-._~:/?#\\[\\]\\{\\}@!$&'()*+,;=%\\p{L}]+[\\w\\-~\\p{L}]" +
                "|www\\.[\\w\\-._~:/?#\\[\\]\\{\\}@!$&'()*+,;=%\\p{L}]+[\\w\\-~\\p{L}]",
        Pattern.CASE_INSENSITIVE
    )

    /**
     * Pattern for detecting shortened URL services.
     * These are URLs where the path is a short code (typically 4-8 alphanumeric chars).
     */
    private val shortenedUrlPattern: Pattern = Pattern.compile(
        "https?://(bit\\.ly|t\\.co|ow\\.ly|tinyurl\\.com|is\\.gd|cli\\.gs|" +
                "short\\.link|rb\\.gy|buff\\.ly|lnkd\\.in|goo\\.gl|tiny\\.cc|" +
                "shorte\\.st|adf\\.ly|bc\\.vc|v\\.gd|cutt\\.ly|rebrand\\.ly|" +
                "bl\\.ink|soo\\.gd|shorturl\\.at|url\\.ie|click\\.ru|" +
                "\\w{2,10}\\.\\w{2,3}/[\\w\\-]{3,10})(?:\\b|\\W|\\s|$)",
        Pattern.CASE_INSENSITIVE
    )

    /**
     * Deduplication cache: URL -> timestamp of last detection.
     * Prevents redundant processing of the same URL within the dedup window.
     */
    private val dedupCache = ConcurrentHashMap<String, Long>()

    /**
     * Counter for total URLs extracted since creation.
     */
    private var totalUrlsExtracted: Int = 0

    /**
     * Extract unique URLs from screen text content.
     *
     * Processes the text and returns all detected URLs with their
     * metadata. Non-URL text is immediately discarded.
     *
     * @param text The screen text content to extract URLs from.
     * @param sourcePackage The package name of the app where the text was found.
     * @param boundingLeft The left coordinate of the text bounding box.
     * @param boundingTop The top coordinate of the text bounding box.
     * @param boundingRight The right coordinate of the text bounding box.
     * @param boundingBottom The bottom coordinate of the text bounding box.
     * @return List of ScreenUrlData with detected URLs and metadata.
     */
    fun extractUrls(
        text: String,
        sourcePackage: String,
        boundingLeft: Int = 0,
        boundingTop: Int = 0,
        boundingRight: Int = 0,
        boundingBottom: Int = 0
    ): List<ScreenUrlData> {
        if (text.isBlank()) return emptyList()

        val urls = mutableListOf<ScreenUrlData>()
        val matcher = urlPattern.matcher(text)

        while (matcher.find()) {
            val rawUrl = matcher.group()

            // Clean trailing punctuation that might be part of surrounding text
            val cleanedUrl = cleanTrailingPunctuation(rawUrl)

            // Validate the extracted URL
            if (isValidUrl(cleanedUrl)) {
                // Normalize the URL
                val normalizedUrl = normalizeUrl(cleanedUrl)

                // Check deduplication
                if (!isDuplicate(normalizedUrl)) {
                    recordDetection(normalizedUrl)

                    val isShortened = isShortenedUrl(normalizedUrl)

                    urls.add(
                        ScreenUrlData(
                            url = normalizedUrl,
                            originalText = cleanedUrl,
                            sourcePackage = sourcePackage,
                            boundingLeft = boundingLeft,
                            boundingTop = boundingTop,
                            boundingRight = boundingRight,
                            boundingBottom = boundingBottom,
                            isShortened = isShortened,
                            domain = extractDomain(normalizedUrl)
                        )
                    )
                }
            }
        }

        totalUrlsExtracted += urls.size

        if (BuildConfig.DEBUG && urls.isNotEmpty()) {
            Log.d(TAG, "Extracted ${urls.size} URL(s) from text in $sourcePackage " +
                    "(total extracted: $totalUrlsExtracted)")
        }

        return urls
    }

    /**
     * Extract URLs from multiple text segments (e.g., from multiple nodes).
     *
     * This is useful when processing the entire accessibility node tree where
     * text may be split across multiple nodes. Each segment is processed
     * independently, and results are deduplicated across segments.
     *
     * @param textSegments List of text segments with their metadata.
     * @return List of ScreenUrlData with detected URLs and metadata.
     */
    fun extractUrlsFromSegments(
        textSegments: List<TextSegment>
    ): List<ScreenUrlData> {
        if (textSegments.isEmpty()) return emptyList()

        val allUrls = mutableListOf<ScreenUrlData>()

        for (segment in textSegments) {
            val urls = extractUrls(
                text = segment.text,
                sourcePackage = segment.sourcePackage,
                boundingLeft = segment.boundingLeft,
                boundingTop = segment.boundingTop,
                boundingRight = segment.boundingRight,
                boundingBottom = segment.boundingBottom
            )
            allUrls.addAll(urls)
        }

        // Final deduplication across all segments
        return deduplicateUrls(allUrls)
    }

    /**
     * Extract URLs from a single text string (simple API).
     *
     * @param text The text to search for URLs.
     * @return List of unique URL strings found in the text.
     */
    fun findUrlsInText(text: String): List<String> {
        if (text.isBlank()) return emptyList()

        val urls = mutableListOf<String>()
        val matcher = urlPattern.matcher(text)

        while (matcher.find()) {
            val rawUrl = matcher.group()
            val cleanedUrl = cleanTrailingPunctuation(rawUrl)
            if (isValidUrl(cleanedUrl)) {
                val normalized = normalizeUrl(cleanedUrl)
                if (!urls.contains(normalized)) {
                    urls.add(normalized)
                }
            }
        }

        return urls
    }

    /**
     * Check if a URL has already been detected recently.
     *
     * @param url The URL to check.
     * @return true if the URL was detected within the dedup window.
     */
    fun isDuplicate(url: String): Boolean {
        val now = System.currentTimeMillis()
        val lastDetection = dedupCache.getOrDefault(url, 0L)
        return (now - lastDetection) < dedupWindowMs
    }

    /**
     * Record that a URL has been detected (for deduplication).
     *
     * @param url The URL that was detected.
     */
    fun recordDetection(url: String) {
        dedupCache[url] = System.currentTimeMillis()
    }

    /**
     * Clear the deduplication cache.
     */
    fun clearDedupCache() {
        dedupCache.clear()
    }

    /**
     * Get the current size of the deduplication cache.
     */
    fun dedupCacheSize(): Int = dedupCache.size

    /**
     * Get the total number of URLs extracted since creation.
     */
    fun getTotalUrlsExtracted(): Int = totalUrlsExtracted

    /**
     * Reset the extractor state.
     */
    fun reset() {
        dedupCache.clear()
        totalUrlsExtracted = 0
    }

    // ── URL Normalization ──────────────────────────────────────────────────────

    /**
     * Normalize a URL for consistent deduplication and comparison.
     *
     * Normalization steps:
     * 1. Lowercase the scheme and host
     * 2. Remove default ports (80 for http, 443 for https)
     * 3. Remove trailing slash (if path is empty or just "/")
     * 4. Remove common tracking parameters (utm_*, fbclid, gclid, etc.)
     * 5. Sort query parameters for consistent ordering
     * 6. Remove fragment (hash) for comparison purposes
     *
     * @param url The URL to normalize.
     * @return The normalized URL string.
     */
    fun normalizeUrl(url: String): String {
        if (url.isBlank()) return url

        var normalized = url.trim()

        // Add scheme if missing (www. prefixed)
        if (normalized.startsWith("www.", ignoreCase = true)) {
            normalized = "https://$normalized"
        }

        return try {
            val uri = URI(normalized)

            val scheme = uri.scheme?.lowercase() ?: "https"
            val host = uri.host?.lowercase() ?: return normalized
            val port = uri.port
            val path = uri.rawPath ?: ""
            val query = uri.rawQuery ?: ""
            val fragment = uri.rawFragment ?: ""

            // Remove default ports
            val portStr = when {
                port <= 0 -> ""
                port == 80 && scheme == "http" -> ""
                port == 443 && scheme == "https" -> ""
                else -> ":$port"
            }

            // Remove trailing slash if path is empty or just "/"
            val cleanPath = when {
                path.isEmpty() || path == "/" -> ""
                else -> path
            }

            // Remove tracking parameters from query
            val cleanQuery = if (query.isNotEmpty()) {
                removeTrackingParams(query)
            } else {
                ""
            }

            // Rebuild URL without fragment
            val sb = StringBuilder()
            sb.append(scheme).append("://").append(host).append(portStr)
            sb.append(cleanPath)
            if (cleanQuery.isNotEmpty()) {
                sb.append("?").append(cleanQuery)
            }

            sb.toString()
        } catch (e: Exception) {
            // If URI parsing fails, return the original
            normalized
        }
    }

    /**
     * Remove common tracking parameters from a query string.
     *
     * @param query The query string to clean.
     * @return The query string with tracking parameters removed.
     */
    private fun removeTrackingParams(query: String): String {
        val params = query.split("&")
            .map { it.trim() }
            .filter { it.isNotBlank() }
            .filter { param ->
                val key = param.split("=").firstOrNull()?.lowercase() ?: ""
                key !in TRACKING_PARAMS
            }

        return if (params.isNotEmpty()) {
            params.sorted().joinToString("&")
        } else {
            ""
        }
    }

    /**
     * Extract the domain from a URL.
     *
     * @param url The URL to extract the domain from.
     * @return The domain string, or the original URL if parsing fails.
     */
    fun extractDomain(url: String): String {
        return try {
            val uri = URI(url.trim())
            uri.host?.lowercase() ?: url
        } catch (e: Exception) {
            url
        }
    }

    /**
     * Check if a URL is from a known URL shortening service.
     *
     * @param url The URL to check.
     * @return true if the URL is from a known shortening service.
     */
    fun isShortenedUrl(url: String): Boolean {
        return shortenedUrlPattern.matcher(url).find()
    }

    // ── Deduplication ──────────────────────────────────────────────────────────

    /**
     * Deduplicate a list of ScreenUrlData by URL.
     *
     * Keeps the first occurrence of each unique URL.
     *
     * @param urls The list of ScreenUrlData to deduplicate.
     * @return Deduplicated list.
     */
    private fun deduplicateUrls(urls: List<ScreenUrlData>): List<ScreenUrlData> {
        val seen = mutableSetOf<String>()
        val result = mutableListOf<ScreenUrlData>()

        for (urlData in urls) {
            if (seen.add(urlData.url)) {
                result.add(urlData)
            }
        }

        return result
    }

    // ── URL Validation ─────────────────────────────────────────────────────────

    /**
     * Validate that a string is a valid http/https URL or www. prefixed domain.
     *
     * @param url The URL to validate.
     * @return true if the URL starts with http://, https://, or www..
     */
    private fun isValidUrl(url: String): Boolean {
        return url.startsWith("http://") ||
                url.startsWith("https://") ||
                url.startsWith("www.")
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
     * - Emoji and special characters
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

    companion object {
        /** Default deduplication window: 5 minutes. */
        const val DEFAULT_DEDUP_WINDOW_MS = 5 * 60 * 1000L

        /** Maximum URL length to process. */
        const val MAX_URL_LENGTH = 2048

        /** Characters that are likely trailing punctuation, not part of the URL. */
        private val TRAILING_PUNCTUATION = setOf(
            '.', ',', '!', '?', ';', ':',
            ')', ']', '}', '>',
            '\'', '"', '`',
            '\uD83C'..'\uDFFF' // Emoji range start characters
        )

        /**
         * Common tracking parameters that should be stripped during normalization.
         */
        private val TRACKING_PARAMS = setOf(
            "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content",
            "fbclid", "gclid", "gclsrc", "dclid", "msclkid",
            "twclid", "igshid", "mc_cid", "mc_eid",
            "yclid", "wickedid", "ref", "source", "si",
            "trk", "trkCampaign", "sc_campaign", "sc_channel",
            "sc_content", "sc_medium", "sc_outcome", "sc_geo",
            "sc_country", "pk_source", "pk_medium", "pk_campaign",
            "pk_keyword", "pk_content", "mtm_source", "mtm_medium",
            "mtm_campaign", "mtm_keyword", "mtm_content"
        )
    }
}

/**
 * Data class representing a URL found on screen with its metadata.
 *
 * @property url The normalized URL string.
 * @property originalText The original URL text as found (before normalization).
 * @property sourcePackage The package name of the app where the URL was found.
 * @property boundingLeft The left coordinate of the text bounding box.
 * @property boundingTop The top coordinate of the text bounding box.
 * @property boundingRight The right coordinate of the text bounding box.
 * @property boundingBottom The bottom coordinate of the text bounding box.
 * @property isShortened Whether the URL is from a known URL shortening service.
 * @property domain The extracted domain from the URL.
 */
data class ScreenUrlData(
    val url: String,
    val originalText: String,
    val sourcePackage: String,
    val boundingLeft: Int,
    val boundingTop: Int,
    val boundingRight: Int,
    val boundingBottom: Int,
    val isShortened: Boolean = false,
    val domain: String = ""
)

/**
 * Represents a text segment from the accessibility node tree with position metadata.
 *
 * @property text The text content of the segment.
 * @property sourcePackage The package name of the app.
 * @property boundingLeft The left coordinate of the bounding box.
 * @property boundingTop The top coordinate of the bounding box.
 * @property boundingRight The right coordinate of the bounding box.
 * @property boundingBottom The bottom coordinate of the bounding box.
 */
data class TextSegment(
    val text: String,
    val sourcePackage: String,
    val boundingLeft: Int = 0,
    val boundingTop: Int = 0,
    val boundingRight: Int = 0,
    val boundingBottom: Int = 0
)
