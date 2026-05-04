/**
 * JNI bridge to the Rust native scanner library (pg-ffi).
 *
 * AGENT_ANDROID — Sprint 11: JNI integration (RustBridge.kt)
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
 */
package com.phishguard.scanner

import android.util.Log
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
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

    /**
     * Load the native library and initialise the scanner.
     *
     * Safe to call multiple times — subsequent calls are no-ops.
     */
    fun initScanner() {
        if (scannerInitialised) return

        if (!nativeLoaded) {
            try {
                System.loadLibrary("pg_ffi")
                nativeLoaded = true
                Log.i(TAG, "Native library libpg_ffi.so loaded successfully")
            } catch (e: UnsatisfiedLinkError) {
                Log.w(TAG, "Native library not available: ${e.message}. " +
                        "Run './gradlew buildRustLibraries' to build it.")
                return
            }
        }

        val result = nInitScanner()
        if (result == 0) {
            scannerInitialised = true
            Log.i(TAG, "Scanner initialised successfully. Version: ${getVersion()}")
        } else {
            Log.e(TAG, "Failed to initialise scanner (error code: $result)")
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

        val ptr = nScanUrl(url, context.toByte())
        return safeFreeString(ptr)
    }

    /**
     * Scan multiple URLs in a single batch call.
     *
     * This is a safe wrapper that handles memory management automatically.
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
        return safeFreeString(ptr)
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
