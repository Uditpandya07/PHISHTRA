/**
 * Local crash capture for PhishGuard Android.
 *
 * AGENT_ANDROID — Sprint 14: Crash/local diagnostics flow (S14-T5)
 *
 * Captures uncaught Kotlin exceptions and stores them locally with
 * redacted context. No automatic crash reporting — crash data is only
 * accessible via user-initiated diagnostics export.
 *
 * # Privacy
 *
 * - Crash reports contain only: app version, Android OS version,
 *   device model, timestamp, and stack trace.
 * - No URLs, notification content, or user data are included.
 * - Reports are stored locally (max 10) and never sent to any server.
 * - User must explicitly trigger diagnostics export to access crash data.
 */
package com.phishguard.scanner

import android.os.Build
import android.util.Log
import com.phishguard.BuildConfig
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Captures uncaught Kotlin exceptions and stores them locally.
 *
 * Installs a default uncaught exception handler that:
 * 1. Captures the exception details
 * 2. Stores a redacted crash report locally (max 10 reports)
 * 3. Re-throws to the previous handler for default crash behavior
 *
 * Usage in PhishGuardApp.onCreate():
 *   CrashHandler.install(this)
 */
class CrashHandler private constructor(
    private val crashDir: File
) {

    private val TAG = "CrashHandler"

    companion object {
        private const val MAX_CRASH_REPORTS = 10
        private const val CRASH_DIR_NAME = "crash_reports"
        private const val CRASH_FILE_PREFIX = "crash_"
        private const val CRASH_FILE_SUFFIX = ".json"

        /** The singleton CrashHandler instance. */
        private var instance: CrashHandler? = null

        /**
         * Install the crash handler.
         *
         * Should be called once in Application.onCreate().
         *
         * @param app The Application instance.
         */
        fun install(app: android.app.Application) {
            if (instance != null) return

            val crashDir = File(app.filesDir, CRASH_DIR_NAME)
            if (!crashDir.exists()) {
                crashDir.mkdirs()
            }

            val handler = CrashHandler(crashDir)
            instance = handler

            // Install as the default uncaught exception handler
            val previousHandler = Thread.getDefaultUncaughtExceptionHandler()
            Thread.setDefaultUncaughtExceptionHandler { thread, throwable ->
                handler.captureCrash(thread, throwable)
                // Re-throw to the previous handler for default crash behavior
                previousHandler?.uncaughtException(thread, throwable)
            }

            Log.i(handler.TAG, "Crash handler installed. Reports dir: $crashDir")
        }

        /**
         * Get the list of stored crash reports.
         *
         * @return List of crash report JSON strings.
         */
        fun getCrashReports(): List<String> {
            val handler = instance ?: return emptyList()
            return handler.readCrashReports()
        }

        /**
         * Clear all stored crash reports.
         */
        fun clearCrashReports() {
            val handler = instance ?: return
            handler.deleteAllReports()
        }

        /**
         * Get the count of stored crash reports.
         */
        fun getCrashReportCount(): Int {
            val handler = instance ?: return 0
            return handler.getReportCount()
        }
    }

    /**
     * Capture an uncaught exception and store it locally.
     *
     * @param thread The thread where the exception occurred.
     * @param throwable The uncaught exception.
     */
    private fun captureCrash(thread: Thread, throwable: Throwable) {
        try {
            val report = buildCrashReport(thread, throwable)
            saveCrashReport(report)
            enforceMaxReports()
            Log.i(TAG, "Crash report saved")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to save crash report: ${e.message}", e)
        }
    }

    /**
     * Build a redacted crash report JSON object.
     *
     * Privacy: No URLs, notification content, or user data are included.
     * Only technical context needed for debugging.
     *
     * @param thread The thread where the exception occurred.
     * @param throwable The uncaught exception.
     * @return JSONObject with redacted crash details.
     */
    private fun buildCrashReport(thread: Thread, throwable: Throwable): JSONObject {
        val report = JSONObject()

        // App version
        report.put("app_version", BuildConfig.VERSION_NAME)
        report.put("app_version_code", BuildConfig.VERSION_CODE)
        report.put("build_type", if (BuildConfig.DEBUG) "debug" else "release")

        // Device info (no identifiers)
        report.put("os_version", Build.VERSION.RELEASE)
        report.put("api_level", Build.VERSION.SDK_INT)
        report.put("device_model", "${Build.MANUFACTURER} ${Build.MODEL}")
        report.put("device_brand", Build.BRAND)

        // Timestamp
        val dateFormat = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
        report.put("timestamp", dateFormat.format(Date()))

        // Thread info
        report.put("thread_name", thread.name)
        report.put("thread_id", thread.id)
        report.put("thread_priority", thread.priority)

        // Stack trace (redacted — no URLs or user data)
        report.put("exception_type", throwable.javaClass.name)
        report.put("exception_message", redactMessage(throwable.message ?: ""))

        val stackTrace = JSONArray()
        for (element in throwable.stackTrace) {
            val frame = JSONObject()
            frame.put("class", element.className)
            frame.put("method", element.methodName)
            frame.put("file", element.fileName)
            frame.put("line", element.lineNumber)
            stackTrace.put(frame)
        }
        report.put("stack_trace", stackTrace)

        // Caused by chain (redacted)
        var cause = throwable.cause
        var causeIndex = 0
        while (cause != null && causeIndex < 5) {
            val causeObj = JSONObject()
            causeObj.put("exception_type", cause.javaClass.name)
            causeObj.put("exception_message", redactMessage(cause.message ?: ""))
            report.put("cause_$causeIndex", causeObj)
            cause = cause.cause
            causeIndex++
        }

        return report
    }

    /**
     * Redact sensitive information from exception messages.
     *
     * Replaces URLs with [REDACTED] to prevent accidental exposure.
     *
     * @param message The exception message to redact.
     * @return Redacted message.
     */
    private fun redactMessage(message: String): String {
        // Replace URLs with [REDACTED]
        return message.replace(
            Regex("https?://[\\w\\-._~:/?#\\[\\]@!$&'()*+,;=%]+"),
            "[REDACTED]"
        )
    }

    /**
     * Save a crash report to the local file system.
     *
     * @param report The crash report JSON object.
     */
    private fun saveCrashReport(report: JSONObject) {
        val timestamp = report.optString("timestamp", System.currentTimeMillis().toString())
            .replace(":", "-")
            .replace("T", "_")
        val file = File(crashDir, "${CRASH_FILE_PREFIX}${timestamp}${CRASH_FILE_SUFFIX}")
        file.writeText(report.toString(2))
    }

    /**
     * Enforce the maximum number of stored crash reports.
     * Deletes oldest reports if the limit is exceeded.
     */
    private fun enforceMaxReports() {
        val files = crashDir.listFiles { file ->
            file.name.startsWith(CRASH_FILE_PREFIX) && file.name.endsWith(CRASH_FILE_SUFFIX)
        }?.sortedBy { it.lastModified() } ?: return

        if (files.size > MAX_CRASH_REPORTS) {
            val toDelete = files.size - MAX_CRASH_REPORTS
            files.take(toDelete).forEach { file ->
                file.delete()
                Log.d(TAG, "Deleted old crash report: ${file.name}")
            }
        }
    }

    /**
     * Read all stored crash reports.
     *
     * @return List of crash report JSON strings.
     */
    private fun readCrashReports(): List<String> {
        val files = crashDir.listFiles { file ->
            file.name.startsWith(CRASH_FILE_PREFIX) && file.name.endsWith(CRASH_FILE_SUFFIX)
        }?.sortedByDescending { it.lastModified() } ?: return emptyList()

        return files.mapNotNull { file ->
            try {
                file.readText()
            } catch (e: Exception) {
                Log.w(TAG, "Failed to read crash report: ${file.name}")
                null
            }
        }
    }

    /**
     * Delete all stored crash reports.
     */
    private fun deleteAllReports() {
        val files = crashDir.listFiles { file ->
            file.name.startsWith(CRASH_FILE_PREFIX) && file.name.endsWith(CRASH_FILE_SUFFIX)
        } ?: return

        files.forEach { file ->
            file.delete()
        }
        Log.i(TAG, "Deleted ${files.size} crash report(s)")
    }

    /**
     * Get the count of stored crash reports.
     */
    private fun getReportCount(): Int {
        return crashDir.listFiles { file ->
            file.name.startsWith(CRASH_FILE_PREFIX) && file.name.endsWith(CRASH_FILE_SUFFIX)
        }?.size ?: 0
    }
}
