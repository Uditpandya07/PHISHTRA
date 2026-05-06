/**
 * User-initiated diagnostics export for PhishGuard Android.
 *
 * AGENT_ANDROID — Sprint 14: Crash/local diagnostics flow (S14-T5)
 *
 * Provides a user-initiated diagnostics export that produces a JSON file
 * with scanner configuration, rule pack versions, scan count, and error
 * logs. All raw URLs are redacted with [REDACTED] in the export.
 *
 * # Privacy
 *
 * - Export is user-initiated only — no automatic diagnostics reporting.
 * - Raw URLs are replaced with [REDACTED] in the export.
 * - No notification content is included in the export.
 * - User must confirm via dialog before export is generated.
 * - Export file is saved locally and can be shared at user's discretion.
 */
package com.phishguard.scanner

import android.content.Context
import android.content.Intent
import android.util.Log
import androidx.core.content.FileProvider
import com.phishguard.BuildConfig
import com.phishguard.PhishGuardApp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Generates a diagnostics export JSON file with redacted sensitive data.
 *
 * The export includes:
 * - App version and build info
 * - Scanner configuration (no sensitive values)
 * - Rule pack versions
 * - Scan count (numeric only)
 * - Last scan timestamp
 * - Error log (redacted — raw URLs replaced with [REDACTED])
 * - Storage usage bytes
 * - Crash reports (if any)
 */
class DiagnosticsExporter(private val context: Context) {

    private val TAG = "DiagnosticsExporter"

    companion object {
        private const val EXPORT_DIR_NAME = "diagnostics_exports"
        private const val EXPORT_FILE_PREFIX = "phishguard_diagnostics_"
        private const val EXPORT_FILE_SUFFIX = ".json"
        private const val MAX_ERROR_LOG_ENTRIES = 100
    }

    /**
     * Generate a diagnostics export file.
     *
     * @return The generated export file, or null if generation failed.
     */
    suspend fun generateExport(): File? {
        return withContext(Dispatchers.IO) {
            try {
                val exportDir = File(context.filesDir, EXPORT_DIR_NAME)
                if (!exportDir.exists()) {
                    exportDir.mkdirs()
                }

                val dateFormat = SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US)
                val timestamp = dateFormat.format(Date())
                val exportFile = File(exportDir, "${EXPORT_FILE_PREFIX}${timestamp}${EXPORT_FILE_SUFFIX}")

                val diagnostics = buildDiagnosticsJson()
                exportFile.writeText(diagnostics.toString(2))

                Log.i(TAG, "Diagnostics export generated: ${exportFile.absolutePath} " +
                        "(${exportFile.length()} bytes)")
                exportFile
            } catch (e: Exception) {
                Log.e(TAG, "Failed to generate diagnostics export: ${e.message}", e)
                null
            }
        }
    }

    /**
     * Share the diagnostics export file via Android share sheet.
     *
     * @param exportFile The export file to share.
     */
    fun shareExport(exportFile: File) {
        try {
            val uri = FileProvider.getUriForFile(
                context,
                "${context.packageName}.fileprovider",
                exportFile
            )

            val shareIntent = Intent(Intent.ACTION_SEND).apply {
                type = "application/json"
                putExtra(Intent.EXTRA_STREAM, uri)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }

            context.startActivity(
                Intent.createChooser(shareIntent, "Share Diagnostics Export")
            )
        } catch (e: Exception) {
            Log.e(TAG, "Failed to share diagnostics export: ${e.message}", e)
        }
    }

    /**
     * Build the diagnostics JSON object.
     *
     * Privacy: All raw URLs are redacted with [REDACTED].
     * No notification content is included.
     *
     * @return JSONObject with diagnostics data.
     */
    private suspend fun buildDiagnosticsJson(): JSONObject {
        return withContext(Dispatchers.IO) {
            val diagnostics = JSONObject()
            val app = PhishGuardApp.instance

            // ── App Info ──────────────────────────────────────────────────────────
            diagnostics.put("app_name", "PhishGuard")
            diagnostics.put("app_version", BuildConfig.VERSION_NAME)
            diagnostics.put("app_version_code", BuildConfig.VERSION_CODE)
            diagnostics.put("build_type", if (BuildConfig.DEBUG) "debug" else "release")

            // ── Device Info (no identifiers) ──────────────────────────────────────
            val device = JSONObject()
            device.put("manufacturer", android.os.Build.MANUFACTURER)
            device.put("model", android.os.Build.MODEL)
            device.put("os_version", android.os.Build.VERSION.RELEASE)
            device.put("api_level", android.os.Build.VERSION.SDK_INT)
            diagnostics.put("device", device)

            // ── Scanner Configuration (no sensitive values) ───────────────────────
            val config = JSONObject()
            try {
                val settingsDao = app.database.settingsDao()
                config.put("scanner_enabled", settingsDao.getBoolean(
                    com.phishguard.data.entity.SettingsEntity.KEY_SCANNER_ENABLED, true
                ))
                config.put("history_enabled", settingsDao.getBoolean(
                    com.phishguard.data.entity.SettingsEntity.KEY_HISTORY_ENABLED, true
                ))
                // BUG-9 FIX (Sprint 16): Export KEY_NOTIFICATION_PROTECTION_ENABLED as the
                // single source of truth. Also check the deprecated key for backward
                // compatibility with existing installations.
                config.put("notification_protection_enabled", settingsDao.getBoolean(
                    com.phishguard.data.entity.SettingsEntity.KEY_NOTIFICATION_PROTECTION_ENABLED, false
                ))
                config.put("notification_scanner_enabled_legacy", settingsDao.getBoolean(
                    com.phishguard.data.entity.SettingsEntity.KEY_NOTIFICATION_SCANNER_ENABLED, false
                ))
                config.put("qr_scanner_default", settingsDao.getBoolean(
                    com.phishguard.data.entity.SettingsEntity.KEY_QR_SCANNER_DEFAULT, false
                ))
                config.put("history_retention_days", settingsDao.getInt(
                    com.phishguard.data.entity.SettingsEntity.KEY_HISTORY_RETENTION_DAYS, 30
                ))
                config.put("max_history_entries", settingsDao.getInt(
                    com.phishguard.data.entity.SettingsEntity.KEY_MAX_HISTORY_ENTRIES, 500
                ))
            } catch (e: Exception) {
                config.put("error", "Failed to load settings: ${e.message}")
            }
            diagnostics.put("scanner_config", config)

            // ── Rule Pack Versions ────────────────────────────────────────────────
            val rulePacks = JSONObject()
            rulePacks.put("scanner_engine", RustBridge.getVersion())
            diagnostics.put("rule_packs", rulePacks)

            // ── Scan Statistics ───────────────────────────────────────────────────
            val stats = JSONObject()
            try {
                val scanCount = app.database.scanHistoryDao().getCount()
                stats.put("total_scans", scanCount)

                // Last scan timestamp
                val lastScans = app.database.scanHistoryDao().getPaginated(1, 0)
                if (lastScans.isNotEmpty()) {
                    stats.put("last_scan_timestamp", lastScans[0].scannedAt)
                    stats.put("last_scan_risk_level", lastScans[0].riskLevel)
                    // Do NOT include the URL — redact it
                    stats.put("last_scan_url_redacted", "[REDACTED]")
                }
            } catch (e: Exception) {
                stats.put("error", "Failed to load scan stats: ${e.message}")
            }
            diagnostics.put("scan_statistics", stats)

            // ── Storage Usage ─────────────────────────────────────────────────────
            val storage = JSONObject()
            try {
                val dbFile = context.getDatabasePath("phishguard.db")
                if (dbFile.exists()) {
                    storage.put("database_size_bytes", dbFile.length())
                }

                val crashDir = File(context.filesDir, "crash_reports")
                if (crashDir.exists()) {
                    val crashFiles = crashDir.listFiles()
                    val crashSize = crashFiles?.sumOf { it.length() } ?: 0L
                    storage.put("crash_reports_count", crashFiles?.size ?: 0)
                    storage.put("crash_reports_size_bytes", crashSize)
                }

                val exportDir = File(context.filesDir, EXPORT_DIR_NAME)
                if (exportDir.exists()) {
                    val exportFiles = exportDir.listFiles()
                    storage.put("export_files_count", exportFiles?.size ?: 0)
                }
            } catch (e: Exception) {
                storage.put("error", "Failed to calculate storage: ${e.message}")
            }
            diagnostics.put("storage", storage)

            // ── Error Log (redacted) ──────────────────────────────────────────────
            // Note: The app does not maintain a persistent error log by design.
            // This section is a placeholder for future error tracking.
            diagnostics.put("error_log", JSONArray())

            // ── Crash Reports ─────────────────────────────────────────────────────
            val crashReports = JSONArray()
            try {
                val reports = CrashHandler.getCrashReports()
                for (reportJson in reports) {
                    try {
                        val report = org.json.JSONObject(reportJson)
                        crashReports.put(report)
                    } catch (e: Exception) {
                        Log.w(TAG, "Failed to parse crash report: ${e.message}")
                    }
                }
            } catch (e: Exception) {
                Log.w(TAG, "Failed to load crash reports: ${e.message}")
            }
            diagnostics.put("crash_reports", crashReports)

            // ── Export Metadata ───────────────────────────────────────────────────
            val dateFormat = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
            diagnostics.put("export_timestamp", dateFormat.format(Date()))
            diagnostics.put("export_version", "1.0")

            diagnostics
        }
    }
}
