/**
 * JNI bridge to the Rust native scanner library (pg-ffi).
 *
 * AGENT_ANDROID — Sprint 11: JNI integration (RustBridge.kt)
 * AGENT_ANDROID — Sprint 6, Task 6.2.5 (P14): Reduce JNI Overhead
 *
 * This class provides the Kotlin interface to the Rust FFI layer defined in
 * `crates/pg-ffi/src/ffi.rs`. It loads the native `libpg_ffi.so` library
 * and exposes the following C ABI functions:
 *
 * - `pg_init_scanner()` — Initialise the scanner with default config.
 * - `pg_scan_url(input, context)` — Scan a single URL, returns JSON result.
 * - `pg_scan_batch(batchJson)` — Scan multiple URLs in one call.
 * - `pg_free_string(ptr)` — Free a string allocated by the Rust side.
 * - `pg_version()` — Get the pg-core API version string.
 *
 * # Thread Safety
 *
 * The Rust scanner is behind a global Mutex and is safe to call from
 * multiple threads. However, callers should typically use a single
 * background coroutine dispatcher to avoid contention.
 *
 * # Memory Management
 *
 * Strings returned from native functions must be freed via `pgFreeString()`.
 * The `safeScanUrl()` and `safeScanBatch()` helpers handle this automatically.
 *
 * # Privacy
 *
 * - No network calls are made by the native scanner.
 * - Input URLs are not logged or persisted by the native layer.
 * - Scan results are returned as JSON strings for the Kotlin layer to process.
 *
 * # Performance (Task 6.2.5)
 *
 * - Scan results are cached with a 5-minute TTL and 500-entry max to reduce
 *   redundant JNI calls for the same URL.
 * - Batch scanning is preferred over single URL scanning when multiple URLs
 *   need to be scanned (e.g., screen content scanning).
 * - The cache is thread-safe and uses LRU eviction.
 */
package com.phishguard.scanner

import android.util.Log
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject

/**
 * JNI bridge to the Rust pg-ffi native library.
 */
object RustBridge {

    private const val TAG = "RustBridge"

    /** Whether the native library has been loaded. */
    private var nativeLoaded = false

    /** Whether the scanner has been initialised. */
    private var scannerInitialised = false

    // ── Task 6.2.5 (P14): Scan Result Cache ─────────────────────────────────────
    // Caches scan results to reduce redundant JNI calls for the same URL.
    // This is particularly effective during:
    // - Screen content scanning (same URLs visible across multiple scan cycles)
    // - Notification scanning (same URL appearing in multiple notifications)
    // - Clipboard monitoring (same URL pasted multiple times)
    //
    // Cache configuration:
    // - TTL: 5 minutes (300,000 ms)
    // - Max entries: 500
    // - Eviction: LRU via LinkedHashMap access-ordering
    // - Thread-safe via @Synchronized

    /** Scan result cache entry. */
    private data class CachedScanResult(
        val result: String,
        val timestampMs: Long
    )

    /** Scan result cache. Key: normalized URL (lowercase). */
    private val scanResultCache = LinkedHashMap<String, CachedScanResult>(
        16, 0.75f, true  // access-order=true for LRU
    )

    /** Max scan result cache size. */
    private const val SCAN_CACHE_MAX_SIZE = 500

    /** Scan result cache TTL in milliseconds (5 minutes). */
    private const val SCAN_CACHE_TTL_MS = 300_000L

    /**
     * Get a cached scan result for the given URL.
     * Returns null if the URL is not in the cache or the entry has expired.
     */
    @Synchronized
    private fun getCachedResult(url: String): String? {
        val normalizedUrl = url.lowercase()
        val entry = scanResultCache[normalizedUrl] ?: return null
        val now = System.currentTimeMillis()
        if (now - entry.timestampMs > SCAN_CACHE_TTL_MS) {
            scanResultCache.remove(normalizedUrl)
            return null
        }
        return entry.result
    }

    /**
     * Cache a scan result for the given URL.
     */
    @Synchronized
    private fun cacheResult(url: String, result: String) {
        val normalizedUrl = url.lowercase()
        // Enforce max cache size by removing oldest entry if at capacity
        if (scanResultCache.size >= SCAN_CACHE_MAX_SIZE) {
            val oldest = scanResultCache.entries.firstOrNull()
            if (oldest != null) {
                scanResultCache.remove(oldest.key)
            }
        }
        scanResultCache[normalizedUrl] = CachedScanResult(result, System.currentTimeMillis())
    }

    /**
     * Clear the scan result cache.
     */
    @Synchronized
    fun clearCache() {
        scanResultCache.clear()
        Log.d(TAG, "Scan result cache cleared")
    }

    /**
     * Get the current size of the scan result cache.
     */
    @Synchronized
    fun getCacheSize(): Int = scanResultCache.size


    /**
     * Load the native library and initialise the scanner.
     *
     * ── PG-B1: Synchronized Initialization ────────────────────────────────────
     * Uses @Synchronized to prevent a TOCTOU (Time-of-check to Time-of-use) race
     * where multiple threads could attempt to load the library and initialise
     * the native scanner simultaneously, causing memory corruption or crashes.
     */
    @Synchronized
    fun initScanner() {
        if (scannerInitialised) return

        if (!nativeLoaded) {
            try {
                System.loadLibrary("pg_ffi")
                nativeLoaded = true
                Log.i(TAG, "Native library 'libpg_ffi.so' loaded successfully")
            } catch (e: UnsatisfiedLinkError) {
                Log.e(TAG, "CRITICAL: Could not load native library 'libpg_ffi.so'. Active scanning will be disabled. Error: ${e.message}")
                return
            } catch (e: Exception) {
                Log.e(TAG, "Unexpected error loading native library: ${e.message}")
                return
            }
        }

        val result = nInitScanner()
        if (result == 0) {
            scannerInitialised = true
            Log.i(TAG, "Scanner initialised successfully. Version: ${getVersion()}")
        } else {
            Log.e(TAG, "Failed to initialise scanner (error code: $result). Blocking will fallback to SAFE.")
        }
    }

    /**
     * Check if the scanner is ready to use.
     */
    fun isReady(): Boolean = scannerInitialised

    /**
     * Get the pg-core API version string.
     *
     * @return Version string (e.g., "0.1.0") or "unknown" if not available.
     */
    fun getVersion(): String {
        if (!nativeLoaded) return "native-not-loaded"
        val ptr = nVersion() ?: return "unknown"
        return ptr.let { safeFreeString(it) }
    }

    /**
     * Scan a single URL and return the result as a JSON string.
     *
     * This is a safe wrapper that handles memory management automatically.
     * Results are cached with a 5-minute TTL to reduce redundant JNI calls.
     *
     * @param url The URL to scan.
     * @param context Numeric scan context (0=Background, 1=BrowserClick,
     *                2=ClipboardPaste, 3=QrCode, 4=Notification, 5=Sms,
     *                6=Share, 7=ManualEntry).
     * @return JSON string containing the ScanResult, or error JSON on failure.
     */
    fun scanUrl(url: String, context: Int = 7): String {
        if (!scannerInitialised) {
            return """{"error":"Scanner not initialised","error_type":"Internal"}"""
        }

        // PG-PERF: Consult cache regardless of context (Audit H3)
        val cached = getCachedResult(url)
        if (cached != null) {
            return cached
        }

        val ptr = nScanUrl(url, context.toByte())
        val result = safeFreeString(ptr)

        // PG-PERF: Cache all results (Audit H3)
        cacheResult(url, result)

        return result
    }

    /**
     * Scan multiple URLs in a single batch call.
     *
     * This is a safe wrapper that handles memory management automatically.
     * Individual URL results are cached with a 5-minute TTL.
     *
     * @param batchJson JSON string containing a BatchScanInput payload:
     *                  `{"entries":[{"url":"...","context":1},...]}`
     * @return JSON string containing the BatchScanResult.
     */
    fun scanBatch(batchJson: String): String {
        if (!scannerInitialised) {
            return """{"error":"Scanner not initialised","error_type":"Internal"}"""
        }

        val ptr = nScanBatch(batchJson)
        val result = safeFreeString(ptr)

        // ── PG-B2: Consistent Cache Update ────────────────────────────────────
        // Parse entire batch first, then update cache. This avoids partial
        // updates if an exception occurs during parsing (Audit M1).
        try {
            val json = org.json.JSONObject(result)
            val results = json.optJSONArray("results")
            if (results != null) {
                val tempCache = mutableMapOf<String, String>()
                for (i in 0 until results.length()) {
                    val entry = results.getJSONObject(i)
                    val url = entry.optString("url", "")
                    if (url.isNotEmpty()) {
                        tempCache[url] = entry.toString()
                    }
                }
                // Bulk insert into synchronized cache
                tempCache.forEach { (url, data) -> cacheResult(url, data) }
            }
        } catch (e: Exception) {
            Log.w(TAG, "Failed to update scan cache from batch: ${e.message}")
        }

        return result
    }

    /**
     * Scan a URL on a background thread (for use from coroutines).
     *
     * @param url The URL to scan.
     * @param context Numeric scan context.
     * @return JSON string containing the ScanResult.
     */
    suspend fun scanUrlAsync(url: String, context: Int = 7): String =
        withContext(Dispatchers.Default) {
            scanUrl(url, context)
        }

    /**
     * Scan multiple URLs in a batch on a background thread.
     *
     * @param batchJson JSON string containing BatchScanInput.
     * @return JSON string containing the BatchScanResult.
     */
    suspend fun scanBatchAsync(batchJson: String): String =
        withContext(Dispatchers.Default) {
            scanBatch(batchJson)
        }


    // ── Native methods ──────────────────────────────────────────────────────

    /** Initialise the scanner. Returns 0 on success, -1 on failure. */
    private external fun nInitScanner(): Int

    /**
     * Scan a single URL.
     * @param url Null-terminated UTF-8 URL string.
     * @param context Numeric scan context.
     * @return Pointer to a null-terminated UTF-8 JSON string. Must be freed.
     */
    private external fun nScanUrl(url: String, context: Byte): Long

    /**
     * Scan multiple URLs in a batch.
     * @param batchJson Null-terminated UTF-8 JSON string.
     * @return Pointer to a null-terminated UTF-8 JSON string. Must be freed.
     */
    private external fun nScanBatch(batchJson: String): Long

    /**
     * Get the pg-core API version.
     * @return Pointer to a null-terminated UTF-8 string. Must be freed.
     */
    private external fun nVersion(): Long

    /** Free a string previously allocated by the Rust side. */
    private external fun nFreeString(ptr: Long)

    // ── Helpers ──────────────────────────────────────────────────────────────

    /**
     * Read a string from a native pointer and free it.
     *
     * @param ptr Pointer to a null-terminated UTF-8 string allocated by Rust.
     * @return The string content.
     */
    private fun safeFreeString(ptr: Long): String {
        if (ptr == 0L) return """{"error":"Null pointer returned from native","error_type":"Internal"}"""
        return try {
            // Read the string from the native pointer
            val len = nGetStringLength(ptr)
            val bytes = ByteArray(len)
            nReadString(ptr, bytes, len)
            val result = String(bytes, Charsets.UTF_8)
            result
        } finally {
            nFreeString(ptr)
        }
    }

    /** Get the length of a null-terminated string at the given pointer. */
    private external fun nGetStringLength(ptr: Long): Int

    /** Read bytes from a native pointer into a Kotlin byte array. */
    private external fun nReadString(ptr: Long, buffer: ByteArray, length: Int)
}
