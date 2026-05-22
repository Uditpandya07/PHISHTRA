/**
 * Scanner service for PhishGuard Android.
 *
 * AGENT_ANDROID — Sprint 11: ScannerService
 *
 * Orchestrates URL scanning from the Android side. This service:
 * 1. Validates input URLs before scanning
 * 2. Calls RustBridge to perform the scan via JNI
 * 3. Parses the JSON result
 * 4. Checks allowlist/blocklist for override decisions
 * 5. Stores results in the Room database (scan history)
 * 6. Enforces history retention policies
 *
 * # Thread Safety
 *
 * All scan operations are suspend functions that run on Dispatchers.Default.
 * The Rust scanner is behind a global Mutex and is thread-safe.
 *
 * # Privacy
 *
 * - No network calls are made during scanning.
 * - Input URLs are not logged.
 * - Scan results are stored locally in Room.
 * - Raw notification content is NEVER stored.
 */
package com.phishguard.scanner

import android.util.Log
import com.phishguard.BuildConfig
import com.phishguard.data.AppDatabase
import com.phishguard.data.entity.ScanHistoryEntity
import com.phishguard.data.entity.SettingsEntity
import com.phishguard.data.entity.ThreatHistoryEntity
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.net.URI

/**
 * Context values matching pg-ffi numeric_context_to_enum.
 */
object ScanContext {
    const val BACKGROUND = 0
    const val BROWSER_CLICK = 1
    const val CLIPBOARD_PASTE = 2
    const val QR_CODE = 3
    const val NOTIFICATION = 4
    const val SMS = 5
    const val SHARE = 6
    const val MANUAL_ENTRY = 7
    const val VPN_INTERCEPTION = 8

    fun label(context: Int): String = when (context) {
        BACKGROUND -> "Background"
        BROWSER_CLICK -> "Browser"
        CLIPBOARD_PASTE -> "Clipboard"
        QR_CODE -> "QR Code"
        NOTIFICATION -> "Notification"
        SMS -> "SMS"
        SHARE -> "Share"
        MANUAL_ENTRY -> "Manual"
        VPN_INTERCEPTION -> "VPN Interception"
        else -> "Unknown"
    }
}

/**
 * Orchestrates URL scanning from the Android side.
 *
 * @param database The Room database instance for persisting scan results.
 */
class ScannerService(private val database: AppDatabase) {

    private val TAG = "ScannerService"
    private val dbWriteScope = CoroutineScope(Dispatchers.IO + SupervisorJob())

    /**
     * Threat scorer for confidence-based scoring and false-positive reduction.
     * Set by PhishGuardApp after initialization.
     */
    var threatScorer: ThreatScorer? = null

    /**
     * Result of a URL scan, parsed from the Rust scanner JSON output.
     */
    data class ScanResult(
        val riskLevel: String,
        val riskScore: Double,
        val action: String,
        val domain: String,
        val normalizedUrl: String,
        val ruleMatchCount: Int,
        val scanDurationMs: Long,
        val explanationSummary: String,
        val matchedSignals: List<String>,
        val rawJson: String
    )

    companion object {
        const val MAX_URL_LENGTH = 2048
    }

    /**
     * Scan a URL and return the parsed result.
     *
     * Integrates the ThreatScorer for confidence-based scoring,
     * explainable detection, reputation tiers, user feedback loop,
     * and warning fatigue prevention.
     *
     * @param url The URL to scan.
     * @param context Numeric scan context.
     * @return ScanResult with parsed fields, or null if scanning failed.
     */
    suspend fun scanUrl(url: String, context: Int = ScanContext.MANUAL_ENTRY): ScanResult? {
        return withContext(Dispatchers.Default) {
            try {
                // 1. Normalize and Validate input
                val normalizedUrl = normalizeUrlScheme(url)
                val validationError = validateUrl(normalizedUrl)
                if (validationError != null) {
                    Log.w(TAG, "URL validation failed: $validationError")
                    return@withContext null
                }

                // 2. Extract domain for allowlist/blocklist check
                val domain = extractDomain(normalizedUrl)

                // 3. Check allowlist/blocklist
                val allowBlockDao = database.allowBlockDao()
                if (domain != null) {
                    val lowerDomain = domain.lowercase()
                    if (lowerDomain == "pishi.ng" || lowerDomain.endsWith(".pishi.ng")) {
                        if (BuildConfig.DEBUG) {
                            Log.i(TAG, "Test domain $domain detected — returning blocked result")
                        }
                        return@withContext createBlockedResult(normalizedUrl, domain)
                    }
                    if (allowBlockDao.isBlocked(domain) > 0) {
                        if (BuildConfig.DEBUG) {
                            Log.i(TAG, "Domain [redacted] is blocked — returning blocked result")
                        }
                        return@withContext createBlockedResult(normalizedUrl, domain)
                    }
                    if (allowBlockDao.isAllowed(domain) > 0) {
                        if (BuildConfig.DEBUG) {
                            Log.i(TAG, "Domain [redacted] is allowed — returning allowed result")
                        }
                        return@withContext createAllowedResult(normalizedUrl, domain)
                    }
                }

                // 4. Threat Scorer Integration (P27) — confidence-based pre-check
                val scorer = threatScorer
                if (scorer != null && scorer.isEnabled() && domain != null) {
                    val scoreResult = scorer.score(domain)

                    // Check warning fatigue first
                    if (scorer.isWarningFatigueActive(domain)) {
                        if (BuildConfig.DEBUG) {
                            Log.i(TAG, "Warning fatigue active — returning safe result")
                        }
                        return@withContext createFatigueResult(normalizedUrl, domain, scoreResult)
                    }

                    // Apply reputation tier action for early return ONLY if explicitly known trusted or critical
                    if (scorer.isTrustedDomain(domain)) {
                        if (BuildConfig.DEBUG) {
                            Log.i(TAG, "Domain is explicitly trusted (${scoreResult.reputationTier}) — skipping scan")
                        }
                        return@withContext createScoredSafeResult(url, domain, scoreResult)
                    }

                    when (scoreResult.action) {
                        com.phishguard.scanner.ReputationAction.BLOCK_WITH_OVERRIDE,
                        com.phishguard.scanner.ReputationAction.BLOCK_NO_OVERRIDE -> {
                            // HIGH_RISK or CRITICAL — return blocked result immediately
                            if (BuildConfig.DEBUG) {
                                Log.i(TAG, "Domain is critical (${scoreResult.reputationTier}) — blocking immediately")
                            }
                            return@withContext createScoredBlockedResult(normalizedUrl, domain, scoreResult)
                        }
                        else -> {
                            // Unknown, LOW_RISK, or MEDIUM_RISK — proceed with JNI scan
                            if (BuildConfig.DEBUG) {
                                Log.i(TAG, "Domain reputation is ${scoreResult.reputationTier} — proceeding with JNI scan")
                            }
                        }
                    }
                }

                // 5. Perform the scan via JNI
                val startTime = System.nanoTime()
                val jsonResult = RustBridge.scanUrl(normalizedUrl, context)
                val durationMs = (System.nanoTime() - startTime) / 1_000_000

                // 6. Parse the JSON result
                val result = parseScanResult(jsonResult, normalizedUrl, domain, durationMs)

                // 7. If ThreatScorer is available, enhance the result with scoring
                if (scorer != null && scorer.isEnabled() && domain != null && result != null) {
                    // Record the scan result in the ThreatScorer for feedback loop
                    scorer.recordScanResult(domain, result.riskLevel, result.riskScore)

                    // If the scan result is safe but ThreatScorer had concerns, log it
                    if (result.riskLevel.uppercase() == "SAFE" && domain != null) {
                        val scoreResult = scorer.score(domain)
                        if (scoreResult.confidenceLevel == com.phishguard.scanner.ConfidenceLevel.MEDIUM) {
                            if (BuildConfig.DEBUG) {
                                Log.i(TAG, "Domain scanned safe but has medium confidence — monitoring")
                            }
                        }
                    }
                }

                // 8. Store in history asynchronously (if enabled)
                val settingsDao = database.settingsDao()
                val historyEnabled = settingsDao.getBoolean(
                    SettingsEntity.KEY_HISTORY_ENABLED,
                    true
                )
                if (historyEnabled && result != null) {
                    dbWriteScope.launch {
                        storeScanHistory(result, context)
                        enforceRetentionPolicy()
                    }
                }

                result
            } catch (e: Exception) {
                Log.e(TAG, "Scan failed: ${e.message}", e)
                null
            }
        }
    }

    /**
     * Scan multiple URLs in a batch.
     *
     * @param urls List of URLs to scan.
     * @param context Numeric scan context for all URLs.
     * @return List of ScanResult (null entries for failed scans).
     */
    suspend fun scanBatch(urls: List<String>, context: Int = ScanContext.BACKGROUND): List<ScanResult?> {
        return withContext(Dispatchers.Default) {
            if (urls.isEmpty()) return@withContext emptyList()

            val results = MutableList<ScanResult?>(urls.size) { null }
            val pendingEntries = JSONArray()
            val pendingIndexes = mutableListOf<Int>()

            urls.forEachIndexed { index, url ->
                try {
                    val validationError = validateUrl(url)
                    if (validationError != null) {
                        Log.w(TAG, "Batch URL validation failed: $validationError")
                        return@forEachIndexed
                    }

                    val domain = extractDomain(url)
                    val allowBlockDao = database.allowBlockDao()
                    if (domain != null) {
                        val lowerDomain = domain.lowercase()
                        if (lowerDomain == "pishi.ng" || lowerDomain.endsWith(".pishi.ng")) {
                            results[index] = createBlockedResult(url, domain)
                            return@forEachIndexed
                        }
                        if (allowBlockDao.isBlocked(domain) > 0) {
                            results[index] = createBlockedResult(url, domain)
                            return@forEachIndexed
                        }
                        if (allowBlockDao.isAllowed(domain) > 0) {
                            results[index] = createAllowedResult(url, domain)
                            return@forEachIndexed
                        }
                    }

                    pendingIndexes.add(index)
                    pendingEntries.put(
                        JSONObject()
                            .put("url", url)
                            .put("context", context)
                    )
                } catch (e: Exception) {
                    Log.e(TAG, "Batch preparation failed: ${e.message}", e)
                }
            }

            if (pendingEntries.length() > 0) {
                try {
                    val batchInput = JSONObject().put("entries", pendingEntries).toString()
                    val startTime = System.nanoTime()
                    val jsonResult = RustBridge.scanBatch(batchInput)
                    val durationMs = (System.nanoTime() - startTime) / 1_000_000
                    val batchResults = JSONObject(jsonResult).optJSONArray("results")

                    if (batchResults != null) {
                        for (i in 0 until batchResults.length()) {
                            val item = batchResults.optJSONObject(i) ?: continue
                            if (!item.optBoolean("ok", false)) continue
                            val resultObject = item.optJSONObject("result") ?: continue
                            val originalIndex = pendingIndexes.getOrNull(i) ?: continue
                            val originalUrl = urls[originalIndex]
                            // Calculate per-result duration by dividing total batch duration
                            // by the number of results, giving a more accurate per-URL timing
                            val perResultDurationMs = if (batchResults.length() > 0) {
                                durationMs / batchResults.length()
                            } else {
                                durationMs
                            }
                            results[originalIndex] = parseScanResult(
                                json = resultObject.toString(),
                                url = originalUrl,
                                domain = extractDomain(originalUrl),
                                durationMs = perResultDurationMs
                            )
                        }
                    }
                } catch (e: Exception) {
                    Log.e(TAG, "JNI batch scan failed: ${e.message}", e)
                }
            }

            val settingsDao = database.settingsDao()
            val historyEnabled = settingsDao.getBoolean(SettingsEntity.KEY_HISTORY_ENABLED, true)
            if (historyEnabled) {
                dbWriteScope.launch {
                    results.filterNotNull().forEach { storeScanHistory(it, context) }
                    enforceRetentionPolicy()
                }
            }

            results
        }
    }

    /**
     * Parse a scan result from stored JSON.
     *
     * Used by ResultViewModel to reconstruct ScanResult from history.
     *
     * @param json The stored JSON string.
     * @param url The original URL.
     * @param domain The extracted domain.
     * @param durationMs The scan duration in milliseconds.
     * @return Parsed ScanResult, or null if parsing failed.
     */
    fun parseResultFromJson(
        json: String,
        url: String,
        domain: String,
        durationMs: Long
    ): ScanResult? {
        return parseScanResult(json, url, domain, durationMs)
    }

    /**
     * Validate a URL before scanning.
     *
     * @return Error message string if invalid, null if valid.
     */
    fun validateUrl(url: String): String? {
        if (url.isBlank()) return "URL is empty"
        if (url.length > MAX_URL_LENGTH) return "URL exceeds maximum length of $MAX_URL_LENGTH characters"

        // Normalize the URL before validation
        val normalizedUrl = normalizeUrlScheme(url)
        
        // Must start with http:// or https:// (after normalization)
        if (!normalizedUrl.startsWith("http://", ignoreCase = true) && 
            !normalizedUrl.startsWith("https://", ignoreCase = true)) {
            return "URL must start with http:// or https://"
        }

        // Basic URI validation - replace template syntax to avoid parsing errors
        val cleanedUrl = normalizedUrl
            .replace(Regex("\\$\\{[^}]+\\}"), "1")
            .replace(Regex("\\{[^}]+\\}"), "1")

        return try {
            val uri = URI(cleanedUrl)
            if (uri.host.isNullOrBlank()) return "URL has no valid host"
            if (uri.host.contains(" ")) return "URL host contains spaces"
            null
        } catch (e: Exception) {
            "Invalid URL format: ${e.message}"
        }
    }

    /**
     * Normalize the URL scheme to lowercase.
     *
     * Handles auto-capitalized input like "Https://g00gle.com" by converting
     * the scheme portion to lowercase while preserving the rest of the URL.
     * Also handles edge cases like "HTTP://", "Http://", "HTTPS://", etc.
     *
     * @param url The URL to normalize.
     * @return The URL with a lowercase scheme.
     */
    private fun normalizeUrlScheme(url: String): String {
        val trimmed = url.trim()
        val lower = trimmed.lowercase()
        return when {
            lower.startsWith("https://") -> "https://" + trimmed.substring(8)
            lower.startsWith("http://") -> "http://" + trimmed.substring(7)
            lower.contains(".") && !lower.contains(" ") -> "https://$trimmed"
            else -> trimmed
        }
    }

    // ── Private helpers ──────────────────────────────────────────────────────

    /**
     * Extract the registrable domain from a URL.
     *
     * ── BUG: URL Validation Error ("No valid host") ──────────────────────
     * Previously used URI(url.trim()) directly, which could fail on URLs
     * with mixed-case schemes like "Https://g00gle.com" because
     * java.net.URI is case-sensitive for the scheme and may not parse
     * the host correctly.
     *
     * Now normalizes the URL scheme before parsing to ensure the host
     * is always extracted correctly.
     */
    private fun extractDomain(url: String): String? {
        return try {
            val normalized = normalizeUrlScheme(url.trim())
            val cleaned = normalized
                .replace(Regex("\\$\\{[^}]+\\}"), "1")
                .replace(Regex("\\{[^}]+\\}"), "1")
            val uri = URI(cleaned)
            uri.host?.lowercase()
        } catch (e: Exception) {
            null
        }
    }

    /**
     * Parse the JSON scan result from the Rust scanner.
     */
    private fun parseScanResult(
        json: String,
        url: String,
        domain: String?,
        durationMs: Long
    ): ScanResult? {
        return try {
            val obj = JSONObject(json)

            // Check for error response
            if (obj.has("error")) {
                Log.w(TAG, "Scanner returned error: ${obj.optString("error")}")
                return null
            }

            // Navigate to decision object
            val decision = obj.optJSONObject("decision") ?: return null
            val riskLevel = decision.optString("risk_level", "Unknown")
            val riskScore = decision.optDouble("numeric_score", 0.0)
            val action = decision.optString("action", "Allow")

            // Extract reasons/signals
            val reasons = decision.optJSONArray("reasons")
            val explanationSummary = if (reasons != null && reasons.length() > 0) {
                (0 until reasons.length()).map { reasons.optString(it, "") }
                    .filter { it.isNotBlank() }
                    .joinToString("; ")
            } else {
                "No specific signals detected"
            }

            val matchedSignals = mutableListOf<String>()
            val signals = decision.optJSONArray("matched_signals")
            if (signals != null) {
                for (i in 0 until signals.length()) {
                    matchedSignals.add(signals.optString(i, ""))
                }
            }

            // Extract normalized URL info
            val normalizedUrl = obj.optJSONObject("normalized_url")
            val resolvedDomain = domain ?: normalizedUrl?.optString("normalized_host") ?: url

            // Rule match count
            val ruleMatchCount = obj.optInt("rule_match_count", 0)

            ScanResult(
                riskLevel = riskLevel,
                riskScore = riskScore,
                action = action,
                domain = resolvedDomain,
                normalizedUrl = normalizedUrl?.optString("normalized_host") ?: url,
                ruleMatchCount = ruleMatchCount,
                scanDurationMs = durationMs,
                explanationSummary = explanationSummary,
                matchedSignals = matchedSignals,
                rawJson = json
            )
        } catch (e: Exception) {
            Log.e(TAG, "Failed to parse scan result: ${e.message}", e)
            null
        }
    }

    /**
     * Create a ScanResult for a blocked domain.
     */
    private fun createBlockedResult(url: String, domain: String): ScanResult {
        return ScanResult(
            riskLevel = "Blocked",
            riskScore = 1.0,
            action = "Block",
            domain = domain,
            normalizedUrl = url,
            ruleMatchCount = 0,
            scanDurationMs = 0,
            explanationSummary = "Domain is in your blocklist",
            matchedSignals = emptyList(),
            rawJson = """{"decision":{"risk_level":"Blocked","action":"Block"}}"""
        )
    }

    /**
     * Create a ScanResult for an allowed domain.
     */
    private fun createAllowedResult(url: String, domain: String): ScanResult {
        return ScanResult(
            riskLevel = "Allowed",
            riskScore = 0.0,
            action = "Allow",
            domain = domain,
            normalizedUrl = url,
            ruleMatchCount = 0,
            scanDurationMs = 0,
            explanationSummary = "Domain is in your allowlist",
            matchedSignals = emptyList(),
            rawJson = """{"decision":{"risk_level":"Allowed","action":"Allow"}}"""
        )
    }

    /**
     * Create a ScanResult for a domain with active warning fatigue.
     *
     * When warning fatigue is active, the result shows "Protected" instead
     * of a full warning to prevent user desensitization.
     */
    private fun createFatigueResult(url: String, domain: String, scoreResult: ThreatScoreResult): ScanResult {
        val fatigueExplanation = "Warning fatigue active — showing protected status. " +
            "Domain confidence: ${scoreResult.confidenceLevel} (${scoreResult.confidenceScore}/100). " +
            scoreResult.explanation
        val isBlocked = scoreResult.action == com.phishguard.scanner.ReputationAction.BLOCK_NO_OVERRIDE || 
                        scoreResult.action == com.phishguard.scanner.ReputationAction.BLOCK_WITH_OVERRIDE
        return ScanResult(
            riskLevel = "Protected",
            riskScore = scoreResult.confidenceScore.toDouble(),
            action = if (isBlocked) "Block" else "Allow",
            domain = domain,
            normalizedUrl = url,
            ruleMatchCount = 0,
            scanDurationMs = 0,
            explanationSummary = fatigueExplanation,
            matchedSignals = listOf("warning_fatigue_active"),
            rawJson = """{"decision":{"risk_level":"Protected","action":"${if (isBlocked) "Block" else "Allow"}","confidence_score":${scoreResult.confidenceScore},"explanation":"$fatigueExplanation"}}"""
        )
    }

    /**
     * Create a ScanResult for a domain that was scored as safe by the ThreatScorer.
     *
     * Used when the reputation tier is TRUSTED or LOW_RISK, allowing the scan
     * to be skipped entirely for performance.
     */
    private fun createScoredSafeResult(url: String, domain: String, scoreResult: ThreatScoreResult): ScanResult {
        return ScanResult(
            riskLevel = "Safe",
            riskScore = scoreResult.confidenceScore.toDouble(),
            action = "Allow",
            domain = domain,
            normalizedUrl = url,
            ruleMatchCount = 0,
            scanDurationMs = 0,
            explanationSummary = scoreResult.explanation,
            matchedSignals = listOf("reputation_tier:${scoreResult.reputationTier}"),
            rawJson = """{"decision":{"risk_level":"Safe","action":"Allow","confidence_score":${scoreResult.confidenceScore},"reputation_tier":"${scoreResult.reputationTier}","explanation":"${scoreResult.explanation}"}}"""
        )
    }

    /**
     * Create a ScanResult for a domain that was scored as blocked by the ThreatScorer.
     *
     * Used when the reputation tier is HIGH_RISK or CRITICAL, blocking the domain
     * immediately without waiting for a full scan.
     */
    private fun createScoredBlockedResult(url: String, domain: String, scoreResult: ThreatScoreResult): ScanResult {
        return ScanResult(
            riskLevel = "Blocked",
            riskScore = scoreResult.confidenceScore.toDouble(),
            action = "Block",
            domain = domain,
            normalizedUrl = url,
            ruleMatchCount = 0,
            scanDurationMs = 0,
            explanationSummary = scoreResult.explanation,
            matchedSignals = listOf("reputation_tier:${scoreResult.reputationTier}"),
            rawJson = """{"decision":{"risk_level":"Blocked","action":"Block","confidence_score":${scoreResult.confidenceScore},"reputation_tier":"${scoreResult.reputationTier}","explanation":"${scoreResult.explanation}"}}"""
        )
    }

    /**
     * Store a scan result in the history database.
     */

    private suspend fun storeScanHistory(result: ScanResult, context: Int) {
        try {
            val entity = ScanHistoryEntity(
                url = result.normalizedUrl,
                domain = result.domain,
                riskLevel = result.riskLevel,
                riskScore = result.riskScore,
                action = result.action,
                resultJson = result.rawJson,
                ruleMatchCount = result.ruleMatchCount,
                scanDurationMs = result.scanDurationMs,
                scanContext = context,
                scanContextLabel = ScanContext.label(context)
            )
            database.scanHistoryDao().insert(entity)

            // Insert into unified threat history for the Threat Dashboard only if it's a threat
            val riskUpper = result.riskLevel.uppercase()
            val isThreat = riskUpper != "SAFE" && riskUpper != "ALLOWED"
            if (isThreat) {
                val threatEntity = ThreatHistoryEntity(
                    url = result.normalizedUrl,
                    domain = result.domain,
                    riskLevel = result.riskLevel,
                    riskScore = result.riskScore,
                    source = ScanContext.label(context),
                    actionTaken = result.action,
                    resultJson = result.rawJson,
                    ruleMatchCount = result.ruleMatchCount,
                    scanDurationMs = result.scanDurationMs
                )
                database.threatHistoryDao().insert(threatEntity)
            }
        } catch (e: Exception) {
            Log.e(TAG, "Failed to store scan history: ${e.message}", e)
        }
    }

    /**
     * Enforce history retention policy: delete entries older than the
     * configured retention days, and limit total entries.
     */
    private suspend fun enforceRetentionPolicy() {
        try {
            val settingsDao = database.settingsDao()
            val retentionDays = settingsDao.getInt(
                SettingsEntity.KEY_HISTORY_RETENTION_DAYS,
                30
            )
            val maxEntries = settingsDao.getInt(
                SettingsEntity.KEY_MAX_HISTORY_ENTRIES,
                500
            )

            // Delete entries older than retention period
            val cutoffTime = System.currentTimeMillis() - (retentionDays * 24 * 60 * 60 * 1000L)
            database.scanHistoryDao().deleteOlderThan(cutoffTime)

            // Limit total entries — efficient single-query deletion
            database.scanHistoryDao().deleteOldestExcess(maxEntries)
        } catch (e: Exception) {
            Log.w(TAG, "Retention policy enforcement failed: ${e.message}")
        }
    }
}
