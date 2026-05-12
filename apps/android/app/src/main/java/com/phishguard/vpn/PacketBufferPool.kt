/**
 * Object pool for ByteArray buffers to reduce GC pressure.
 *
 * AGENT_ANDROID — Sprint 6, Task 6.2.2 (P14): Performance & Memory Optimization
 *
 * Provides a thread-safe pool of reusable ByteArray buffers to reduce
 * garbage collection pressure from frequent allocations during packet
 * processing. The pool is bounded to prevent memory leaks.
 *
 * Features:
 * - Thread-safe via @Synchronized methods
 * - Max pool size of 50 buffers
 * - Buffer size of 2048 bytes (suitable for most DNS and small packets)
 * - Automatic buffer clearing on release to prevent data leakage
 * - Graceful degradation: returns new ByteArray if pool is exhausted
 * - Tracks pool statistics (acquires, releases, misses, created)
 *
 * Usage:
 * ```
 * val pool = PacketBufferPool()
 * val buffer = pool.acquire()
 * try {
 *     // Use the buffer
 * } finally {
 *     pool.release(buffer)
 * }
 * ```
 */
package com.phishguard.vpn

import android.util.Log

/**
 * Thread-safe object pool for ByteArray buffers.
 *
 * The pool maintains a fixed-size stack of reusable buffers. When a buffer
 * is acquired, it is removed from the pool. When released, it is returned
 * to the pool after clearing. If the pool is empty, a new buffer is created.
 * If the pool is full, the released buffer is discarded.
 *
 * @property bufferSize The size of each buffer in bytes (default: 2048).
 * @property maxPoolSize The maximum number of buffers to keep in the pool (default: 50).
 */
class PacketBufferPool(
    private val bufferSize: Int = DEFAULT_BUFFER_SIZE,
    private val maxPoolSize: Int = DEFAULT_MAX_POOL_SIZE
) {
    companion object {
        private const val TAG = "PacketBufferPool"

        /** Default buffer size: 2048 bytes (suitable for most DNS and small packets). */
        const val DEFAULT_BUFFER_SIZE = 2048

        /** Default max pool size: 50 buffers. */
        const val DEFAULT_MAX_POOL_SIZE = 50

        /** Large buffer size for jumbo frames: 9000 bytes. */
        const val LARGE_BUFFER_SIZE = 9000

        /** Max pool size for large buffers: 10. */
        const val LARGE_MAX_POOL_SIZE = 10
    }

    /** The pool of reusable buffers (backed by an ArrayList for fast access). */
    private val pool = ArrayList<ByteArray>(maxPoolSize)

    // ── Statistics ────────────────────────────────────────────────────────────

    /** Total number of buffers acquired from the pool. */
    @Volatile
    var acquireCount: Long = 0
        private set

    /** Total number of buffers released back to the pool. */
    @Volatile
    var releaseCount: Long = 0
        private set

    /** Total number of times the pool was empty and a new buffer was created. */
    @Volatile
    var missCount: Long = 0
        private set

    /** Total number of buffers created (new allocations). */
    @Volatile
    var createdCount: Long = 0
        private set

    /** Current number of buffers in the pool. */
    @Volatile
    var availableCount: Int = 0
        private set

    /**
     * Acquire a buffer from the pool.
     *
     * If a buffer is available in the pool, it is returned. Otherwise,
     * a new buffer is created. The returned buffer is cleared (zero-filled).
     *
     * @return A ByteArray of [bufferSize] bytes.
     */
    @Synchronized
    fun acquire(): ByteArray {
        acquireCount++
        if (pool.isNotEmpty()) {
            availableCount = pool.size - 1
            return pool.removeAt(pool.size - 1)
        }
        // Pool exhausted — create a new buffer
        missCount++
        createdCount++
        return ByteArray(bufferSize)
    }

    /**
     * Release a buffer back to the pool.
     *
     * The buffer is cleared (zero-filled) before being returned to prevent
     * data leakage between uses. If the pool is full, the buffer is discarded.
     *
     * @param buffer The buffer to release. Must have been acquired from this pool.
     */
    @Synchronized
    fun release(buffer: ByteArray) {
        if (buffer.size != bufferSize) {
            // Buffer of wrong size — discard silently
            Log.w(TAG, "Released buffer has wrong size: ${buffer.size} (expected $bufferSize)")
            return
        }
        releaseCount++
        if (pool.size < maxPoolSize) {
            // Clear the buffer to prevent data leakage
            buffer.fill(0)
            pool.add(buffer)
            availableCount = pool.size
        }
        // Pool full — buffer is discarded (GC will collect it)
    }

    /**
     * Pre-allocate buffers in the pool.
     *
     * This can be called during initialization to warm up the pool
     * and avoid allocation latency during packet processing.
     *
     * @param count The number of buffers to pre-allocate.
     */
    @Synchronized
    fun preAllocate(count: Int) {
        val toAllocate = count.coerceIn(0, maxPoolSize - pool.size)
        for (i in 0 until toAllocate) {
            pool.add(ByteArray(bufferSize))
            createdCount++
        }
        availableCount = pool.size
        Log.i(TAG, "Pre-allocated $toAllocate buffers (pool size: ${pool.size})")
    }

    /**
     * Clear all buffers from the pool.
     *
     * This releases all pooled buffers for garbage collection.
     * Call this when the VPN service is stopped to free memory.
     */
    @Synchronized
    fun clear() {
        val count = pool.size
        pool.clear()
        availableCount = 0
        Log.i(TAG, "Cleared $count buffers from pool")
    }

    /**
     * Get the current pool statistics as a formatted string.
     */
    fun getStats(): String {
        return "PacketBufferPool: " +
                "acquireCount=$acquireCount, " +
                "releaseCount=$releaseCount, " +
                "missCount=$missCount, " +
                "createdCount=$createdCount, " +
                "availableCount=$availableCount, " +
                "bufferSize=$bufferSize, " +
                "maxPoolSize=$maxPoolSize"
    }

    /**
     * Reset all statistics counters.
     */
    @Synchronized
    fun resetStats() {
        acquireCount = 0
        releaseCount = 0
        missCount = 0
        createdCount = 0
    }
}
