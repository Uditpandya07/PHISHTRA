/**
 * Conversation-aware URL deduplication for notification scanning.
 *
 * AGENT_ANDROID — Sprint 16: Enhanced notification listener for encrypted chat apps (S16-T1)
 *
 * Provides conversation-level URL deduplication for notifications from
 * encrypted chat apps. Tracks which URLs have been seen in which conversations,
 * preventing redundant scans of the same URL from the same conversation
 * within a configurable time window.
 *
 * # Deduplication Strategy
 *
 * - Same URL from same conversation: deduplicated within 5-minute window
 * - Same URL from different conversations: NOT deduplicated (different context)
 * - Same URL from different apps: NOT deduplicated (different source)
 * - Same URL from same app but different conversations: NOT deduplicated
 *
 * # Privacy
 *
 * - Only URL strings and conversation identifiers are stored in memory.
 * - No notification content is stored.
 * - The deduplication cache is cleared when the service is disconnected.
 * - Cache entries expire automatically after the TTL window.
 */
package com.phishguard.scanner

import android.util.Log
import com.phishguard.BuildConfig
import java.util.concurrent.ConcurrentHashMap

/**
 * Conversation-aware URL deduplication.
 *
 * Tracks URLs per conversation per app to prevent redundant scans
 * while allowing the same URL to be scanned in different contexts.
 *
 * @param dedupWindowMs The deduplication window in milliseconds.
 *                      Default: 5 minutes (300,000ms).
 * @param maxCacheSize Maximum number of entries in the cache.
 *                     Default: 1000 entries.
 */
class ConversationAwareDeduplicator(
    private val dedupWindowMs: Long = DEFAULT_DEDUP_WINDOW_MS,
    private val maxCacheSize: Int = DEFAULT_MAX_CACHE_SIZE
) {

    private val TAG = "ConversationDedup"

    /**
     * Cache key: "packageName:conversationId:url" -> timestamp of last scan.
     *
     * Using a composite key ensures that the same URL from different
     * conversations or different apps is treated as separate entries.
     */
    private val dedupCache = ConcurrentHashMap<String, Long>()

    /**
     * Counter for cache cleanup operations.
     */
    private var cleanupCount: Int = 0

    /**
     * Check if a URL from a specific conversation has been scanned recently.
     *
     * @param packageName The package name of the source app.
     * @param conversationId A unique identifier for the conversation.
     *                       For WhatsApp/Signal/Telegram, this is typically
     *                       the sender's phone number or group ID.
     * @param url The URL to check.
     * @return true if the URL was scanned within the dedup window.
     */
    fun isDuplicate(packageName: String, conversationId: String, url: String): Boolean {
        val key = makeKey(packageName, conversationId, url)
        val now = System.currentTimeMillis()
        val lastScan = dedupCache.getOrDefault(key, 0L)
        return (now - lastScan) < dedupWindowMs
    }

    /**
     * Record that a URL from a specific conversation has been scanned.
     *
     * @param packageName The package name of the source app.
     * @param conversationId A unique identifier for the conversation.
     * @param url The URL that was scanned.
     */
    fun recordScan(packageName: String, conversationId: String, url: String) {
        val key = makeKey(packageName, conversationId, url)
        dedupCache[key] = System.currentTimeMillis()

        // Periodic cache cleanup
        cleanupCount++
        if (cleanupCount % CLEANUP_INTERVAL == 0) {
            cleanup()
        }
    }

    /**
     * Check if a URL from any conversation in a specific app has been scanned.
     *
     * This is a broader check that ignores the conversation ID.
     * Useful for checking if a URL has been seen anywhere in an app.
     *
     * @param packageName The package name of the source app.
     * @param url The URL to check.
     * @return true if the URL was scanned from any conversation in the app.
     */
    fun isDuplicateInApp(packageName: String, url: String): Boolean {
        val now = System.currentTimeMillis()
        val prefix = "$packageName:"

        return dedupCache.any { (key, timestamp) ->
            key.startsWith(prefix) && key.endsWith(":$url") &&
                    (now - timestamp) < dedupWindowMs
        }
    }

    /**
     * Get the number of unique conversations tracked for a specific app.
     *
     * @param packageName The package name to check.
     * @return The number of unique conversations tracked.
     */
    fun getConversationCount(packageName: String): Int {
        val prefix = "$packageName:"
        return dedupCache.keys
            .filter { it.startsWith(prefix) }
            .map { key ->
                // Extract conversation ID from key: "pkg:convId:url"
                val parts = key.split(":", limit = 3)
                if (parts.size >= 2) parts[1] else ""
            }
            .distinct()
            .count()
    }

    /**
     * Get the total number of entries in the deduplication cache.
     */
    fun cacheSize(): Int = dedupCache.size

    /**
     * Clear the entire deduplication cache.
     */
    fun clear() {
        dedupCache.clear()
        cleanupCount = 0
        if (BuildConfig.DEBUG) {
            Log.d(TAG, "Deduplication cache cleared")
        }
    }

    /**
     * Remove expired entries from the cache.
     *
     * This is called periodically to prevent the cache from growing
     * indefinitely. Entries older than the dedup window are removed.
     */
    fun cleanup() {
        val now = System.currentTimeMillis()
        val cutoff = now - dedupWindowMs

        val beforeSize = dedupCache.size
        dedupCache.entries.removeIf { (_, timestamp) ->
            timestamp < cutoff
        }
        val afterSize = dedupCache.size
        val removed = beforeSize - afterSize

        // If cache is still too large, remove oldest entries
        if (afterSize > maxCacheSize) {
            val excess = afterSize - maxCacheSize
            val sortedEntries = dedupCache.entries
                .sortedBy { (_, timestamp) -> timestamp }
            sortedEntries.take(excess).forEach { (key, _) ->
                dedupCache.remove(key)
            }
            if (BuildConfig.DEBUG) {
                Log.d(TAG, "Cache size limit reached: removed $excess oldest entries")
            }
        }

        if (BuildConfig.DEBUG && removed > 0) {
            Log.d(TAG, "Cleaned up $removed expired entries (cache size: $afterSize)")
        }
    }

    /**
     * Create a composite cache key from package name, conversation ID, and URL.
     */
    private fun makeKey(packageName: String, conversationId: String, url: String): String {
        return "$packageName:$conversationId:$url"
    }

    companion object {
        /** Default deduplication window: 5 minutes. */
        const val DEFAULT_DEDUP_WINDOW_MS = 5 * 60 * 1000L

        /** Default maximum cache size: 1000 entries. */
        const val DEFAULT_MAX_CACHE_SIZE = 1000

        /** Cleanup interval: run cleanup every N recordScan calls. */
        private const val CLEANUP_INTERVAL = 50
    }
}
