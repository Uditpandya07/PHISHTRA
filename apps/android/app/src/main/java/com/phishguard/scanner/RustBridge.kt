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

    /** Cache key includes scan context: context influences policy decisions. */
    private fun cacheKey(url: String, context: Int): String = "$context|${url.lowercase()}"

    /**
     * Get a cached scan result for the given cache key.
     * Returns null if not in cache or if expired.
     */
    @Synchronized
    private fun getCachedResult(key: String): String? {
        val entry = scanResultCache[key] ?: return null
        val now = System.currentTimeMillis()
        if (now - entry.timestampMs > SCAN_CACHE_TTL_MS) {
            scanResultCache.remove(key)
            return null
        }
        return entry.result
    }

    /**
     * Cache a scan result.
     */
    @Synchronized
    private fun cacheResult(key: String, result: String) {
        if (scanResultCache.size >= SCAN_CACHE_MAX_SIZE) {
            val oldest = scanResultCache.entries.firstOrNull()
            if (oldest != null) {
                scanResultCache.remove(oldest.key)
            }
        }
        scanResultCache[key] = CachedScanResult(result, System.currentTimeMillis())
    }

    private const val PREF_NAME = "phishtra_scanner_prefs"
    private const val PREF_PACK_VERSIONS = "pack_version_floors"

    @Volatile
    private var appContext: android.content.Context? = null

    /**
     * Attach an Android Context so highest accepted pack versions are persisted
     * across process restarts in SharedPreferences (rollback protection).
     */
    fun initPackVersionStore(context: android.content.Context) {
        appContext = context.applicationContext
        if (scannerInitialised) {
            restorePackVersionFloors()
        }
    }

    private fun restorePackVersionFloors() {
        val ctx = appContext ?: return
        val json = ctx.getSharedPreferences(PREF_NAME, android.content.Context.MODE_PRIVATE)
            .getString(PREF_PACK_VERSIONS, null) ?: return
        if (json.isNotBlank()) {
            nSeedPackVersions(json)
        }
    }

    private fun persistPackVersionFloors() {
        val ctx = appContext ?: return
        val ptr = nGetPackVersions()
        if (ptr == 0L) return
        val json = safeFreeString(ptr) ?: return
        ctx.getSharedPreferences(PREF_NAME, android.content.Context.MODE_PRIVATE)
            .edit()
            .putString(PREF_PACK_VERSIONS, json)
            .apply()
    }

    /** True if the native layer returned an error payload (never cached). */
    private fun isErrorJson(json: String): Boolean = try {
        org.json.JSONObject(json).has("error")
    } catch (e: Exception) {
        true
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
            restorePackVersionFloors()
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
        val ptr = nVersion()
        if (ptr == 0L) return "unknown"
        return safeFreeString(ptr)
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

        val key = cacheKey(url, context)
        getCachedResult(key)?.let { return it }

        val ptr = nScanUrl(url, context.toByte())
        val result = safeFreeString(ptr)

        if (!isErrorJson(result)) {
            cacheResult(key, result)
        }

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

        // Rust preserves input order and does not echo URLs, so pair each
        // result with its input entry by index. Cache the bare ScanResult
        // (same shape scanUrl returns), only for successful items.
        try {
            val entries = org.json.JSONObject(batchJson).optJSONArray("entries")
            val items = org.json.JSONObject(result).optJSONArray("results")
            if (entries != null && items != null && entries.length() == items.length()) {
                val staged = LinkedHashMap<String, String>()
                for (i in 0 until items.length()) {
                    val item = items.getJSONObject(i)
                    if (!item.optBoolean("ok", false)) continue
                    val scan = item.optJSONObject("result") ?: continue
                    val entry = entries.getJSONObject(i)
                    val url = entry.optString("url", "")
                    if (url.isEmpty()) continue
                    staged[cacheKey(url, entry.optInt("context", 1))] = scan.toString()
                }
                staged.forEach { (k, v) -> cacheResult(k, v) }
            }
        } catch (e: Exception) {
            Log.w(TAG, "Failed to update scan cache from batch: ${e.message}")
        }

        return result
    }

    /**
     * Load a RulePack JSON document into the native scanner.
     * Must be called after [initScanner]. Clears the result cache.
     */
    fun loadRules(rulesJson: String): Boolean {
        if (!scannerInitialised) return false
        val code = nLoadRulesJson(rulesJson)
        if (code != 0) {
            Log.e(TAG, "nLoadRulesJson failed (code $code)")
            return false
        }
        clearCache()
        return true
    }

    /**
     * Replace the native user allow/block lists. JSON array of
     * `{"domain","action":"allow"|"block","match":"subdomains"|"exact"}`
     * (`match` defaults to "subdomains"). Precedence (user block > user allow >
     * Critical official block) is decided inside the Rust core.
     *
     * Lists survive rule-pack updates but are cleared by [initScanner], so call
     * this after every init. Clears the result cache.
     */
    data class UserRulesReport(
        val applied: Int,
        val skipped: List<Int>,
    )

    /**
     * Replace the native user allow/block lists. JSON array of
     * {"domain","action":"allow"|"block","match":"subdomains"|"exact"}.
     * Invalid individual entries (e.g. public suffixes) are skipped rather
     * than rejecting the call. Lists survive rule-pack updates but are cleared
     * by [initScanner]. Clears the result cache.
     *
     * @return [UserRulesReport] on success, or null on hard failure.
     */
    internal fun parseUserRulesReport(json: String): UserRulesReport? {
        if (isErrorJson(json)) {
            Log.e(TAG, "nSetUserRules failed")
            return null
        }
        return try {
            val obj = JSONObject(json)
            val applied = obj.getInt("applied")
            val skippedArr = obj.optJSONArray("skipped")
            val skipped = buildList {
                if (skippedArr != null) {
                    for (i in 0 until skippedArr.length()) {
                        add(skippedArr.getInt(i))
                    }
                }
            }
            if (skipped.isNotEmpty()) {
                Log.w(TAG, "setUserRules applied=$applied, skipped indexes=$skipped")
            }
            UserRulesReport(applied, skipped)
        } catch (e: Exception) {
            Log.e(TAG, "Failed to parse setUserRules report: ${e.message}")
            null
        }
    }

    fun setUserRulesWithReport(rulesJson: String): UserRulesReport? {
        if (!scannerInitialised) return null
        val ptr = nSetUserRules(rulesJson)
        if (ptr == 0L) {
            Log.e(TAG, "nSetUserRules returned null pointer")
            return null
        }
        val json = safeFreeString(ptr)
        val report = parseUserRulesReport(json) ?: return null
        clearCache()
        return report
    }

    /**
     * Non-breaking wrapper for [setUserRulesWithReport].
     */
    fun setUserRules(rulesJson: String): Boolean = setUserRulesWithReport(rulesJson) != null

    /**
     * Apply a cryptographically signed rule pack update (`.pack` format bytes).
     * Must be called after [initScanner]. Clears the result cache.
     */
    fun applySignedPack(packBytes: ByteArray, pubkeyHex: String): Boolean {
        if (!scannerInitialised) return false
        val code = nApplySignedPack(packBytes, pubkeyHex)
        if (code != 0) {
            Log.e(TAG, "nApplySignedPack failed (code $code)")
            return false
        }
        persistPackVersionFloors()
        clearCache()
        return true
    }

    /**
     * Apply signed rules provided as separate manifest and rules JSON strings.
     * Must be called after [initScanner]. Clears the result cache.
     */
    fun applySignedRules(manifestJson: String, rulesJson: String, pubkeyHex: String): Boolean {
        if (!scannerInitialised) return false
        val code = nApplySignedRules(manifestJson, rulesJson, pubkeyHex)
        if (code != 0) {
            Log.e(TAG, "nApplySignedRules failed (code $code)")
            return false
        }
        persistPackVersionFloors()
        clearCache()
        return true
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

    /** Load a RulePack JSON. Returns 0 on success, negative on failure. */
    private external fun nLoadRulesJson(rulesJson: String): Int

    /** Replace the user allow/block lists. Returns 0 on success, negative on failure. */
    private external fun nSetUserRules(rulesJson: String): Long

    /** Apply signed .pack bytes. Returns 0 on success, negative on failure. */
    private external fun nApplySignedPack(packBytes: ByteArray, pubkeyHex: String): Int

    /** Apply signed rules. Returns 0 on success, negative on failure. */
    private external fun nApplySignedRules(manifestJson: String, rulesJson: String, pubkeyHex: String): Int

    /** Restore persisted highest accepted pack versions ({pack_id: version}). */
    private external fun nSeedPackVersions(versionsJson: String): Int

    /** Export highest accepted pack versions as JSON pointer. Must be freed. */
    private external fun nGetPackVersions(): Long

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
