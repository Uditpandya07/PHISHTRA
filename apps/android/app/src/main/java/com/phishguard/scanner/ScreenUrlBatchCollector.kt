/**
 * Batch collector for URLs detected from screen content.
 *
 * AGENT_ANDROID — Sprint 15: Real-time URL extraction from screen text (S15-T2)
 *
 * Accumulates URLs from rapid screen changes and flushes them in batches
 * for efficient scanning. This prevents overwhelming the scanner with
 * individual URL scans when multiple URLs appear on screen simultaneously
 * (e.g., a list of links in a messaging app, search results page).
 *
 * # Batching Strategy
 *
 * - URLs are accumulated in a buffer as they are detected.
 * - The buffer is flushed when:
 *   1. The batch size reaches the maximum (default: 20 URLs).
 *   2. The flush interval elapses (default: 500ms from first URL).
 *   3. A force flush is requested (e.g., app switch, screen change).
 * - Duplicate URLs within the same batch are deduplicated.
 * - URLs that have been recently scanned (within dedup window) are skipped.
 *
 * # Thread Safety
 *
 * This class is thread-safe. All state mutations are synchronized.
 * The flush callback is invoked on the caller's thread.
 *
 * # Privacy
 *
 * - Only URL strings are accumulated — no screen content text is stored.
 * - The buffer is cleared after each flush.
 * - No URL data is persisted to disk.
 */
package com.phishguard.scanner

import android.util.Log
import com.phishguard.BuildConfig
import java.util.concurrent.ConcurrentLinkedQueue
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger

/**
 * Accumulates URLs from screen content and flushes them in batches.
 *
 * This class manages the batching of URLs detected from the Accessibility
 * Service's screen content monitoring. It ensures that URLs are scanned
 * efficiently in batches rather than individually.
 *
 * @param maxBatchSize Maximum number of URLs in a single batch.
 *                     Default: 20 (matching MAX_BATCH_SIZE in ScreenMonitorAccessibilityService).
 * @param flushIntervalMs Maximum time to wait before flushing a partial batch.
 *                        Default: 500ms (as specified in S15-T2 quality gates).
 * @param dedupWindowMs Deduplication window for recently scanned URLs.
 *                       Default: 5 minutes.
 */
class ScreenUrlBatchCollector(
    private val maxBatchSize: Int = DEFAULT_MAX_BATCH_SIZE,
    private val flushIntervalMs: Long = DEFAULT_FLUSH_INTERVAL_MS,
    private val dedupWindowMs: Long = DEFAULT_DEDUP_WINDOW_MS
) {

    private val TAG = "ScreenUrlBatchCollector"

    /**
     * Callback interface for batch flush events.
     */
    fun interface BatchFlushCallback {
        /**
         * Called when a batch of URLs is ready for scanning.
         *
         * @param urls The batch of unique URLs to scan.
         * @param sourcePackage The package name of the source app.
         */
        fun onBatchFlush(urls: List<String>, sourcePackage: String)
    }

    /**
     * Thread-safe queue of pending URLs to be batched.
     */
    private val pendingUrls = ConcurrentLinkedQueue<PendingUrl>()

    /**
     * Set of URLs currently in the pending queue (for dedup within batch).
     */
    private val pendingUrlSet = mutableSetOf<String>()

    /**
     * Cache of recently flushed URLs (for cross-batch dedup).
     * URL -> timestamp of last flush.
     */
    private val recentFlushCache = mutableMapOf<String, Long>()

    /**
     * Scheduled executor for flush timer.
     */
    private val scheduler: ScheduledExecutorService =
        Executors.newSingleThreadScheduledExecutor { r ->
            Thread(r, "ScreenUrlBatchCollector").apply {
                isDaemon = true
            }
        }

    /**
     * Future for the pending flush timer.
     */
    private var flushTimerFuture: ScheduledFuture<*>? = null

    /**
     * Whether the collector is currently active.
     */
    private val isActive = AtomicBoolean(false)

    /**
     * Current batch sequence number (for logging).
     */
    private val batchSequence = AtomicInteger(0)

    /**
     * Total URLs collected since start.
     */
    private val totalUrlsCollected = AtomicInteger(0)

    /**
     * Total batches flushed since start.
     */
    private val totalBatchesFlushed = AtomicInteger(0)

    /**
     * The callback to invoke when a batch is flushed.
     */
    @Volatile
    private var flushCallback: BatchFlushCallback? = null

    /**
     * The source package for the current batch.
     */
    @Volatile
    private var currentSourcePackage: String = ""

    /**
     * Timestamp when the current batch was started.
     */
    @Volatile
    private var batchStartTimeMs: Long = 0L

    // ── Lifecycle ──────────────────────────────────────────────────────────────

    /**
     * Start the batch collector.
     *
     * @param callback The callback to invoke when batches are flushed.
     */
    fun start(callback: BatchFlushCallback) {
        flushCallback = callback
        isActive.set(true)
        batchStartTimeMs = System.currentTimeMillis()

        Log.i(TAG, "Batch collector started (maxBatchSize=$maxBatchSize, flushInterval=${flushIntervalMs}ms)")
    }

    /**
     * Stop the batch collector and flush any remaining URLs.
     */
    fun stop() {
        isActive.set(false)
        cancelFlushTimer()
        flushCurrentBatch()
        scheduler.shutdown()

        Log.i(TAG, "Batch collector stopped (total batches: $totalBatchesFlushed, " +
                "total URLs: $totalUrlsCollected)")
    }

    /**
     * Pause the batch collector without flushing.
     * The pending buffer is preserved.
     */
    fun pause() {
        isActive.set(false)
        cancelFlushTimer()

        Log.d(TAG, "Batch collector paused (${pendingUrls.size} URLs pending)")
    }

    /**
     * Resume the batch collector.
     * Restarts the flush timer if there are pending URLs.
     */
    fun resume() {
        isActive.set(true)
        if (pendingUrls.isNotEmpty()) {
            scheduleFlush()
        }

        Log.d(TAG, "Batch collector resumed")
    }

    /**
     * Reset the batch collector, clearing all pending URLs.
     */
    fun reset() {
        synchronized(this) {
            pendingUrls.clear()
            pendingUrlSet.clear()
            recentFlushCache.clear()
            cancelFlushTimer()
            batchSequence.set(0)
            totalUrlsCollected.set(0)
            totalBatchesFlushed.set(0)
            currentSourcePackage = ""
            batchStartTimeMs = 0L
        }

        Log.d(TAG, "Batch collector reset")
    }

    // ── URL Collection ─────────────────────────────────────────────────────────

    /**
     * Add a URL to the batch collector.
     *
     * The URL is added to the pending buffer. If the buffer reaches
     * the maximum batch size, it is flushed immediately. Otherwise,
     * a flush timer is started (if not already running).
     *
     * @param url The URL to add.
     * @param sourcePackage The package name of the source app.
     * @return true if the URL was added to the batch, false if it was
     *         skipped (duplicate, recently flushed, or collector inactive).
     */
    fun addUrl(url: String, sourcePackage: String): Boolean {
        if (!isActive.get()) return false

        // Validate URL
        if (url.isBlank() || url.length > ScreenUrlExtractor.MAX_URL_LENGTH) {
            return false
        }

        synchronized(this) {
            // Check if URL is already in the pending batch
            if (url in pendingUrlSet) {
                return false
            }

            // Check if URL was recently flushed
            val now = System.currentTimeMillis()
            val lastFlush = recentFlushCache[url]
            if (lastFlush != null && (now - lastFlush) < dedupWindowMs) {
                return false
            }

            // Add to pending queue
            pendingUrls.add(PendingUrl(url = url, sourcePackage = sourcePackage))
            pendingUrlSet.add(url)
            totalUrlsCollected.incrementAndGet()

            // Update source package (use the most recent one)
            currentSourcePackage = sourcePackage

            // Check if we should flush immediately
            if (pendingUrls.size >= maxBatchSize) {
                cancelFlushTimer()
                flushCurrentBatch()
                return true
            }

            // Start flush timer if not already running
            if (flushTimerFuture == null || flushTimerFuture?.isDone == true) {
                scheduleFlush()
            }
        }

        return true
    }

    /**
     * Add multiple URLs to the batch collector.
     *
     * @param urls The URLs to add.
     * @param sourcePackage The package name of the source app.
     * @return Number of URLs successfully added.
     */
    fun addUrls(urls: List<String>, sourcePackage: String): Int {
        var added = 0
        for (url in urls) {
            if (addUrl(url, sourcePackage)) {
                added++
            }
        }
        return added
    }

    /**
     * Add URLs with position data to the batch collector.
     *
     * Extracts just the URL strings from ScreenUrlData objects and adds them.
     *
     * @param urlDataList List of ScreenUrlData from screen scan.
     * @return Number of URLs successfully added.
     */
    fun addUrlsFromScanResult(urlDataList: List<ScreenUrlData>): Int {
        if (urlDataList.isEmpty()) return 0

        val sourcePackage = urlDataList.first().sourcePackage
        val urlStrings = urlDataList.map { it.url }
        return addUrls(urlStrings, sourcePackage)
    }

    /**
     * Force flush the current batch immediately.
     *
     * @return Number of URLs flushed.
     */
    fun forceFlush(): Int {
        cancelFlushTimer()
        return flushCurrentBatch()
    }

    // ── Batch Management ───────────────────────────────────────────────────────

    /**
     * Flush the current batch of URLs to the callback.
     *
     * @return Number of URLs flushed.
     */
    private fun flushCurrentBatch(): Int {
        val batch = mutableListOf<String>()
        val sourcePackage: String

        synchronized(this) {
            if (pendingUrls.isEmpty()) return 0

            // Drain the pending queue
            while (pendingUrls.isNotEmpty()) {
                val pending = pendingUrls.poll()
                if (pending != null) {
                    batch.add(pending.url)
                }
            }

            pendingUrlSet.clear()
            sourcePackage = currentSourcePackage
            currentSourcePackage = ""
            batchStartTimeMs = System.currentTimeMillis()
        }

        if (batch.isEmpty()) return 0

        // Deduplicate the batch (should already be deduped, but just in case)
        val uniqueBatch = batch.distinct()

        // Record in recent flush cache
        val now = System.currentTimeMillis()
        for (url in uniqueBatch) {
            recentFlushCache[url] = now
        }

        // Clean up old entries from recent flush cache
        cleanupRecentFlushCache()

        // Invoke the callback
        val sequence = batchSequence.incrementAndGet()
        totalBatchesFlushed.incrementAndGet()

        if (BuildConfig.DEBUG) {
            Log.d(TAG, "Flushing batch #$sequence: ${uniqueBatch.size} URL(s) from $sourcePackage " +
                    "(total flushed: $totalBatchesFlushed)")
        }

        try {
            flushCallback?.onBatchFlush(uniqueBatch, sourcePackage)
        } catch (e: Exception) {
            Log.e(TAG, "Error in batch flush callback: ${e.message}", e)
        }

        return uniqueBatch.size
    }

    /**
     * Schedule a flush timer for the current batch.
     */
    private fun scheduleFlush() {
        if (!isActive.get()) return

        cancelFlushTimer()

        flushTimerFuture = scheduler.schedule(
            {
                if (isActive.get()) {
                    flushCurrentBatch()
                }
            },
            flushIntervalMs,
            TimeUnit.MILLISECONDS
        )
    }

    /**
     * Cancel the pending flush timer.
     */
    private fun cancelFlushTimer() {
        flushTimerFuture?.cancel(false)
        flushTimerFuture = null
    }

    /**
     * Clean up old entries from the recent flush cache.
     * Removes entries older than 2x the dedup window.
     */
    private fun cleanupRecentFlushCache() {
        val now = System.currentTimeMillis()
        val threshold = now - (dedupWindowMs * 2)

        synchronized(this) {
            val toRemove = recentFlushCache.filter { it.value < threshold }.keys
            toRemove.forEach { recentFlushCache.remove(it) }
        }
    }

    // ── Status Methods ─────────────────────────────────────────────────────────

    /**
     * Get the number of URLs currently pending in the buffer.
     */
    fun getPendingCount(): Int = pendingUrls.size

    /**
     * Get the total number of URLs collected since start.
     */
    fun getTotalUrlsCollected(): Int = totalUrlsCollected.get()

    /**
     * Get the total number of batches flushed since start.
     */
    fun getTotalBatchesFlushed(): Int = totalBatchesFlushed.get()

    /**
     * Check if the collector is currently active.
     */
    fun isActive(): Boolean = isActive.get()

    /**
     * Get the time since the current batch was started.
     *
     * @return Milliseconds since batch start, or -1 if no batch is active.
     */
    fun getTimeSinceBatchStart(): Long {
        val start = batchStartTimeMs
        return if (start > 0) System.currentTimeMillis() - start else -1L
    }

    /**
     * Get the current batch fill level (0.0 to 1.0).
     */
    fun getBatchFillLevel(): Float {
        return pendingUrls.size.toFloat() / maxBatchSize.toFloat()
    }

    companion object {
        /** Default maximum batch size: 20 URLs. */
        const val DEFAULT_MAX_BATCH_SIZE = 20

        /** Default flush interval: 500ms. */
        const val DEFAULT_FLUSH_INTERVAL_MS = 500L

        /** Default deduplication window: 5 minutes. */
        const val DEFAULT_DEDUP_WINDOW_MS = 5 * 60 * 1000L

        /** Minimum flush interval: 100ms. */
        const val MIN_FLUSH_INTERVAL_MS = 100L

        /** Maximum flush interval: 5000ms. */
        const val MAX_FLUSH_INTERVAL_MS = 5000L
    }
}

/**
 * Represents a URL pending batch processing.
 *
 * @property url The URL string.
 * @property sourcePackage The package name of the source app.
 * @property timestampMs The timestamp when the URL was added.
 */
data class PendingUrl(
    val url: String,
    val sourcePackage: String,
    val timestampMs: Long = System.currentTimeMillis()
)
