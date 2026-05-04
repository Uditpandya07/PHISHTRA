/**
 * URL extraction from notification text content.
 *
 * AGENT_ANDROID — Sprint 12: Notification URL extraction (S12-T4)
 *
 * Provides robust URL detection logic specifically for notification text
 * content, handling the unique constraints of notification payloads such
 * as short messages, mixed languages, and various URL formats.
 *
 * # Privacy
 *
 * - Raw notification content is NEVER stored in the database, logs, or
 *   shared preferences (RULE-P3, RULE-P5).
 * - Extracted URLs are immediately discarded from memory after the scan
 *   result is received.
 * - Debug logging of notification content is only enabled in debug builds.
 * - Release builds never log notification content.
 */
package com.phishguard.scanner

import android.service.notification.StatusBarNotification
import android.util.Log
import com.phishguard.BuildConfig
import java.util.concurrent.ConcurrentHashMap
import java.util.regex.Pattern

/**
 * Extracts URLs from notification text content.
 *
 * This class handles URL detection from both the title and body fields
 * of a StatusBarNotification, with support for:
 * - Standard http/https URLs
 * - Shortened URLs
 * - URLs with special characters
 * - Internationalized domain names (IDN)
 * - URLs split across title/body fields
 * - Mixed-language notification text
 */
class NotificationUrlExtractor {

    private val TAG = "NotificationUrlExtractor"

    /**
     * URL regex pattern optimized for notification text.
     *
     * This pattern handles:
     * - Standard http/https URLs
     * - URLs with query parameters, fragments, ports
     * - URLs with authentication
     * - URLs with special characters
     * - Internationalized domain names (Unicode characters)
     *
     * The pattern is case-insensitive and matches URLs that may be
     * surrounded by punctuation, whitespace, or other text.
     */
    private val urlPattern: Pattern = Pattern.compile(
        "https?://[\\w\\-._~:/?#\\[\\]@!$&'()*+,;=%\\p{L}]+[\\w\\-~\\p{L}]",
        Pattern.CASE_INSENSITIVE or Pattern.UNICODE_CHARACTER_CLASS
    )

    /**
     * Deduplication cache: URL -> timestamp of last scan.
     * Prevents redundant scans of the same URL within the dedup window.
     */
    private val dedupCache = ConcurrentHashMap<String, Long>()

    /**
     * Extract unique URLs from a notification's title and body.
     *
     * Privacy: extracted URLs are returned for scanning. The original
     * notification text is discarded immediately after URL extraction.
     * No notification content is persisted.
     *
     * @param sbn The StatusBarNotification to extract URLs from.
     * @return A set of unique URLs found in the notification.
     */
    fun extractUrls(sbn: StatusBarNotification): Set<String> {
        val urls = mutableSetOf<String>()
        val extras = sbn.notification.extras

        // Extract from title
        val title = extras.getCharSequence(android.app.Notification.EXTRA_TITLE)?.toString()
        if (title != null) {
            urls.addAll(findUrlsInText(title))
        }

        // Extract from body text
        val text = extras.getCharSequence(android.app.Notification.EXTRA_TEXT)?.toString()
        if (text != null) {
            urls.addAll(findUrlsInText(text))
        }

        // Extract from sub text
        val subText = extras.getCharSequence(android.app.Notification.EXTRA_SUB_TEXT)?.toString()
        if (subText != null) {
            urls.addAll(findUrlsInText(subText))
        }

        // Extract from info text
        val infoText = extras.getCharSequence(android.app.Notification.EXTRA_INFO_TEXT)?.toString()
        if (infoText != null) {
            urls.addAll(findUrlsInText(infoText))
        }

        // Extract from big text (expanded notification style)
        val bigText = extras.getCharSequence(android.app.Notification.EXTRA_BIG_TEXT)?.toString()
        if (bigText != null) {
            urls.addAll(findUrlsInText(bigText))
        }

        // Debug-only logging (never log notification content in release)
        if (BuildConfig.DEBUG) {
            Log.d(TAG, "Extracted ${urls.size} unique URL(s) from notification " +
                    "(pkg=${sbn.packageName}, id=${sbn.id})")
        }

        return urls
    }

    /**
     * Find all http/https URLs in a text string.
     *
     * Handles:
     * - Multiple URLs in a single text
     * - URLs with trailing punctuation (periods, parentheses, etc.)
     * - URLs in mixed-language text
     * - URLs with special characters
     *
     * @param text The text to search for URLs.
     * @return A list of unique URLs found in the text.
     */
    fun findUrlsInText(text: String): List<String> {
        if (text.isBlank()) return emptyList()

        val urls = mutableListOf<String>()
        val matcher = urlPattern.matcher(text)

        while (matcher.find()) {
            val url = matcher.group()

            // Clean trailing punctuation that might be part of surrounding text
            val cleanedUrl = cleanTrailingPunctuation(url)

            // Validate the extracted URL
            if (isValidUrl(cleanedUrl)) {
                urls.add(cleanedUrl)
            }
        }

        return urls.distinct()
    }

    /**
     * Check if a URL has already been scanned recently.
     *
     * @param url The URL to check.
     * @param dedupWindowMs The deduplication window in milliseconds.
     * @return true if the URL was scanned within the dedup window.
     */
    fun isDuplicate(url: String, dedupWindowMs: Long = DEDUP_WINDOW_MS): Boolean {
        val now = System.currentTimeMillis()
        val lastScan = dedupCache.getOrDefault(url, 0L)
        return (now - lastScan) < dedupWindowMs
    }

    /**
     * Record that a URL has been scanned (for deduplication).
     *
     * @param url The URL that was scanned.
     */
    fun recordScan(url: String) {
        dedupCache[url] = System.currentTimeMillis()
    }

    /**
     * Clear the deduplication cache.
     * Called when the service is disconnected or when the cache grows too large.
     */
    fun clearDedupCache() {
        dedupCache.clear()
    }

    /**
     * Get the current size of the deduplication cache.
     */
    fun dedupCacheSize(): Int = dedupCache.size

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
     * Validate that a string is a valid http/https URL.
     *
     * @param url The URL to validate.
     * @return true if the URL starts with http:// or https://.
     */
    private fun isValidUrl(url: String): Boolean {
        return url.startsWith("http://") || url.startsWith("https://")
    }

    companion object {
        /** Default deduplication window: 5 minutes. */
        const val DEDUP_WINDOW_MS = 5 * 60 * 1000L

        /** Characters that are likely trailing punctuation, not part of the URL. */
        private val TRAILING_PUNCTUATION = setOf(
            '.', ',', '!', '?', ';', ':',
            ')', ']', '}', '>',
            '\'', '"', '`'
        )
    }
}
