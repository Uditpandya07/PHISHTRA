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
        Pattern.CASE_INSENSITIVE
    )

    /**
     * Deduplication cache: URL -> timestamp of last scan.
     * Prevents redundant scans of the same URL within the dedup window.
     */
    private val dedupCache = ConcurrentHashMap<String, Long>()

    /**
     * Extract unique URLs from a notification's title and body.
     *
     * PRIORITY 7: Delayed String creation. Keep extraction tokenized until
     * the actual threat scanning stage to reduce GC churn in burst notifications.
     *
     * @param sbn The StatusBarNotification to extract URLs from.
     * @return A set of unique materialized URL strings.
     */
    fun extractUrls(sbn: StatusBarNotification): Set<String> {
        val urls = mutableSetOf<String>()
        val extras = sbn.notification.extras

        // Extract from all possible text fields without materializing strings prematurely
        val fields = listOf(
            android.app.Notification.EXTRA_TITLE,
            android.app.Notification.EXTRA_TEXT,
            android.app.Notification.EXTRA_SUB_TEXT,
            android.app.Notification.EXTRA_INFO_TEXT,
            android.app.Notification.EXTRA_BIG_TEXT
        )

        for (field in fields) {
            val cs = extras.getCharSequence(field)
            if (cs != null && cs.isNotEmpty()) {
                val tokens = StreamingUrlParser.extractUrls(cs)
                for (token in tokens) {
                    // Materialize ONLY when we are sure we have a URL token
                    val materialized = token.materialize(cs).toString()
                    val cleaned = cleanTrailingPunctuation(materialized)
                    if (isValidUrl(cleaned)) {
                        urls.add(cleaned)
                    }
                }
            }
        }

        if (BuildConfig.DEBUG && urls.isNotEmpty()) {
            Log.d(TAG, "Extracted ${urls.size} URL(s) from notification (pkg=${sbn.packageName})")
        }

        return urls
    }

    /** Convenience extractor retained for callers/tests operating on raw text. */
    fun findUrlsInText(text: CharSequence): List<String> {
        return StreamingUrlParser.extractUrls(text)
            .map { token -> cleanTrailingPunctuation(token.materialize(text).toString()) }
            .filter(::isValidUrl)
            .distinct()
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
