/**
 * Threat scoring engine for false-positive reduction and confidence-based blocking.
 *
 * AGENT_ANDROID — Sprint 8, Task 8.7: False-Positive Reduction & Confidence Scoring (P27)
 *
 * Implements a multi-factor confidence scoring system that replaces binary
 * block/warn decisions with graduated responses based on threat confidence.
 *
 * # Design Principles
 *
 * 1. **Confidence over certainty**: Instead of binary "block" or "allow",
 *    each URL receives a confidence score (0-100) with four levels.
 *
 * 2. **Explainable AI**: Every detection includes human-readable reasons
 *    so users understand why a URL was flagged.
 *
 * 3. **Reputation tiers**: Domains are classified into five tiers with
 *    graduated responses, from "never warn" to "block without override".
 *
 * 4. **User feedback loop**: False-positive reports adjust scoring over
 *    time, reducing warnings for domains with multiple "safe" reports.
 *
 * 5. **Warning fatigue prevention**: Rate limiting prevents overwhelming
 *    users with repeated warnings for the same domain.
 *
 * # Privacy
 *
 * - Only domain names and scan metadata are tracked for feedback.
 * - No raw URLs, browsing history, or user-identifiable data is stored.
 * - Feedback data is stored locally in memory and Room database.
 * - Warning fatigue counters are in-memory only and reset on app restart.
 */
package com.phishguard.scanner

import android.util.Log
import com.phishguard.BuildConfig
import com.phishguard.data.AppDatabase
import com.phishguard.data.entity.SettingsEntity
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger

// ─────────────────────────────────────────────────────────────────────────────
// 8.7.1 — Confidence Scoring
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Confidence levels for threat scoring.
 *
 * These replace binary block/warn decisions with graduated confidence levels.
 * Each level has a corresponding score range and recommended action.
 */
enum class ConfidenceLevel(val minScore: Int, val maxScore: Int, val label: String) {
    /** Score 0-30: No threat detected. Domain appears legitimate. */
    LOW(0, 30, "Low Risk"),
    /** Score 31-60: Some suspicious signals detected. Proceed with caution. */
    MEDIUM(31, 60, "Medium Risk"),
    /** Score 61-90: Strong indicators of phishing. Recommend blocking. */
    HIGH(61, 90, "High Risk"),
    /** Score 91-100: Confirmed phishing. Block without override. */
    CRITICAL(91, 100, "Critical Threat");

    companion object {
        /**
         * Determine the confidence level from a numeric score.
         *
         * @param score The numeric score (0-100).
         * @return The corresponding ConfidenceLevel.
         */
        fun fromScore(score: Int): ConfidenceLevel {
            return when {
                score <= LOW.maxScore -> LOW
                score <= MEDIUM.maxScore -> MEDIUM
                score <= HIGH.maxScore -> HIGH
                else -> CRITICAL
            }
        }

        /**
         * Determine the confidence level from a risk score string.
         *
         * @param riskLevel The risk level string (e.g., "SAFE", "LOW", "MEDIUM", "HIGH", "CRITICAL").
         * @return The corresponding ConfidenceLevel.
         */
        fun fromRiskLevel(riskLevel: String): ConfidenceLevel {
            return when (riskLevel.uppercase()) {
                "SAFE", "LOW", "ALLOWED" -> LOW
                "MEDIUM", "SUSPICIOUS" -> MEDIUM
                "HIGH", "DANGEROUS" -> HIGH
                "CRITICAL", "BLOCKED" -> CRITICAL
                else -> LOW
            }
        }
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// 8.7.3 — Reputation Tiers
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Reputation tiers for domains.
 *
 * Each tier defines a graduated response to detected threats, from
 * "never warn" for trusted domains to "block without override" for
 * confirmed phishing domains.
 */
enum class ReputationTier(
    val label: String,
    val description: String,
    val defaultAction: ReputationAction
) {
    /** Whitelisted domains that should never trigger warnings. */
    TRUSTED(
        label = "Trusted",
        description = "Whitelisted domains — never warned",
        defaultAction = ReputationAction.ALLOW_ALWAYS
    ),
    /** New or low-traffic domains with minimal warnings. */
    LOW_RISK(
        label = "Low Risk",
        description = "New domains — minimal warnings",
        defaultAction = ReputationAction.ALLOW_ALWAYS
    ),
    /** Domains with suspicious patterns that warrant warnings. */
    MEDIUM_RISK(
        label = "Medium Risk",
        description = "Suspicious patterns — warn with dismiss option",
        defaultAction = ReputationAction.WARN_WITH_DISMISS
    ),
    /** Known threats that should be blocked but allow override. */
    HIGH_RISK(
        label = "High Risk",
        description = "Known threats — block with override",
        defaultAction = ReputationAction.BLOCK_WITH_OVERRIDE
    ),
    /** Confirmed phishing domains that must be blocked. */
    CRITICAL(
        label = "Critical",
        description = "Confirmed phishing — block without override",
        defaultAction = ReputationAction.BLOCK_NO_OVERRIDE
    );

    companion object {
        /**
         * Determine the reputation tier from a confidence score.
         *
         * @param score The confidence score (0-100).
         * @return The corresponding ReputationTier.
         */
        fun fromScore(score: Int): ReputationTier {
            return when {
                score <= TRUSTED_THRESHOLD -> TRUSTED
                score <= LOW_RISK_THRESHOLD -> LOW_RISK
                score <= MEDIUM_RISK_THRESHOLD -> MEDIUM_RISK
                score <= HIGH_RISK_THRESHOLD -> HIGH_RISK
                else -> CRITICAL
            }
        }

        /**
         * Determine the reputation tier from a confidence level.
         *
         * @param level The confidence level.
         * @return The corresponding ReputationTier.
         */
        fun fromConfidenceLevel(level: ConfidenceLevel): ReputationTier {
            return when (level) {
                ConfidenceLevel.LOW -> LOW_RISK
                ConfidenceLevel.MEDIUM -> MEDIUM_RISK
                ConfidenceLevel.HIGH -> HIGH_RISK
                ConfidenceLevel.CRITICAL -> CRITICAL
            }
        }

        /** Score threshold below which a domain is considered TRUSTED. */
        private const val TRUSTED_THRESHOLD = 10
        /** Score threshold below which a domain is considered LOW_RISK. */
        private const val LOW_RISK_THRESHOLD = 30
        /** Score threshold below which a domain is considered MEDIUM_RISK. */
        private const val MEDIUM_RISK_THRESHOLD = 60
        /** Score threshold below which a domain is considered HIGH_RISK. */
        private const val HIGH_RISK_THRESHOLD = 90
    }
}

/**
 * Actions that can be taken for a domain based on its reputation tier.
 */
enum class ReputationAction {
    /** Always allow the domain without any warning. */
    ALLOW_ALWAYS,
    /** Warn the user but allow them to dismiss and proceed. */
    WARN_WITH_DISMISS,
    /** Block the domain but allow the user to override and proceed. */
    BLOCK_WITH_OVERRIDE,
    /** Block the domain without allowing user override. */
    BLOCK_NO_OVERRIDE,
    /** No action required. */
    NONE
}

// ─────────────────────────────────────────────────────────────────────────────
// 8.7.2 — Explainable Detection
// ─────────────────────────────────────────────────────────────────────────────

/**
 * A single reason explaining why a URL was flagged.
 *
 * Each reason includes a human-readable description and the contributing
 * score weight, so users can understand what triggered the detection.
 */
data class DetectionReason(
    /** Short label for the reason (e.g., "Suspicious Domain Age"). */
    val label: String,
    /** Human-readable explanation (e.g., "Domain was registered 3 days ago"). */
    val description: String,
    /** The score contribution of this reason (0-100). */
    val scoreContribution: Int,
    /** The category of this reason. */
    val category: ReasonCategory
)

/**
 * Categories of detection reasons for grouping in the UI.
 */
enum class ReasonCategory(val label: String) {
    /** Domain-related signals (age, registration, reputation). */
    DOMAIN_INFO("Domain Information"),
    /** URL pattern signals (suspicious characters, redirects). */
    URL_PATTERN("URL Pattern"),
    /** SSL/TLS signals (invalid cert, expired, self-signed). */
    SSL_VALIDITY("SSL/TLS Validity"),
    /** Redirect chain signals (multiple redirects, open redirectors). */
    REDIRECT_CHAIN("Redirect Chain"),
    /** Known threat database match. */
    THREAT_DATABASE("Threat Database"),
    /** Heuristic/behavioral signals. */
    HEURISTIC("Behavioral Analysis"),
    /** User feedback signals. */
    USER_FEEDBACK("User Feedback"),
    /** Reputation-based signals. */
    REPUTATION("Reputation")
}

// ─────────────────────────────────────────────────────────────────────────────
// 8.7.4 — User Feedback
// ─────────────────────────────────────────────────────────────────────────────

/**
 * User feedback on a warning.
 *
 * Tracks when users mark a warning as a false positive, allowing the
 * scoring engine to adjust its confidence for that domain over time.
 */
data class UserFeedback(
    /** The domain the feedback is about. */
    val domain: String,
    /** Whether the user marked this as a false positive. */
    val isFalsePositive: Boolean,
    /** Optional user comment. */
    val comment: String,
    /** Timestamp of the feedback (epoch millis). */
    val timestamp: Long,
    /** The source feature that generated the warning. */
    val sourceFeature: String
)

/**
 * Aggregated feedback statistics for a domain.
 */
data class DomainFeedbackStats(
    /** The domain. */
    val domain: String,
    /** Total number of feedback entries. */
    val totalFeedback: Int,
    /** Number of false-positive reports. */
    val falsePositiveCount: Int,
    /** Number of "confirmed threat" reports. */
    val confirmedThreatCount: Int,
    /** The ratio of false-positive reports to total feedback (0.0 to 1.0). */
    val falsePositiveRatio: Double,
    /** Whether the domain has enough feedback to adjust scoring. */
    val hasSignificantFeedback: Boolean
)

// ─────────────────────────────────────────────────────────────────────────────
// 8.7.5 — Warning Fatigue Prevention
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Warning fatigue state for a domain.
 *
 * Tracks how many warnings have been shown for a domain within a time
 * window, and whether the fatigue limit has been reached.
 */
data class WarningFatigueState(
    /** The domain. */
    val domain: String,
    /** Number of warnings shown in the current time window. */
    val warningCount: Int,
    /** Timestamp when the current time window started (epoch millis). */
    val windowStartTime: Long,
    /** Whether the fatigue limit has been reached. */
    val isFatigued: Boolean,
    /** Timestamp of the last warning (epoch millis). */
    val lastWarningTime: Long
)

// ─────────────────────────────────────────────────────────────────────────────
// Scoring Result
// ─────────────────────────────────────────────────────────────────────────────

/**
 * The complete result of a threat scoring operation.
 *
 * Contains the confidence score, level, reputation tier, action,
 * explanations, and any fatigue/feedback adjustments.
 */
data class ThreatScoreResult(
    /** The domain that was scored. */
    val domain: String,
    /** The numeric confidence score (0-100). */
    val confidenceScore: Int,
    /** The confidence level derived from the score. */
    val confidenceLevel: ConfidenceLevel,
    /** The reputation tier for this domain. */
    val reputationTier: ReputationTier,
    /** The recommended action based on score and tier. */
    val action: ReputationAction,
    /** Human-readable reasons for the score. */
    val reasons: List<DetectionReason>,
    /** A summary explanation (1-3 sentences). */
    val explanation: String,
    /** Whether this result was affected by warning fatigue. */
    val fatigueAdjusted: Boolean,
    /** Whether this result was affected by user feedback. */
    val feedbackAdjusted: Boolean,
    /** The original score before any adjustments. */
    val baseScore: Int,
    /** The score adjustment from user feedback (negative = reduced score). */
    val feedbackAdjustment: Int,
    /** The score adjustment from warning fatigue (negative = reduced score). */
    val fatigueAdjustment: Int
)

// ─────────────────────────────────────────────────────────────────────────────
// ThreatScorer — Main Class
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Threat scoring engine that produces confidence-based scores with
 * explainable reasons, reputation tiers, user feedback integration,
 * and warning fatigue prevention.
 *
 * # Usage
 *
 * ```kotlin
 * val scorer = ThreatScorer(database)
 * val result = scorer.score(
 *     domain = "suspicious.example.com",
 *     signals = listOf("new_domain", "suspicious_url_pattern"),
 *     riskLevel = "HIGH",
 *     riskScore = 0.75
 * )
 * // result.action == ReputationAction.BLOCK_WITH_OVERRIDE
 * // result.explanation == "This URL is suspicious because: Domain was registered 3 days ago, URL contains suspicious characters"
 * ```
 *
 * # Thread Safety
 *
 * All public methods are thread-safe. Internal state uses ConcurrentHashMap
 * and AtomicInteger for concurrent access.
 */
class ThreatScorer(
    private val database: AppDatabase
) {
    private val TAG = "ThreatScorer"
    private val persistenceScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    // ── Scoring Factors ──────────────────────────────────────────────────────

    /**
     * Weight configuration for scoring factors.
     * These determine how much each factor contributes to the final score.
     */
    data class ScoringWeights(
        /** Weight for domain age signals (0.0 to 1.0). */
        val domainAgeWeight: Double = 0.20,
        /** Weight for URL pattern signals (0.0 to 1.0). */
        val urlPatternWeight: Double = 0.15,
        /** Weight for SSL validity signals (0.0 to 1.0). */
        val sslValidityWeight: Double = 0.15,
        /** Weight for redirect chain signals (0.0 to 1.0). */
        val redirectChainWeight: Double = 0.10,
        /** Weight for known threat database match (0.0 to 1.0). */
        val threatDbWeight: Double = 0.25,
        /** Weight for heuristic/behavioral signals (0.0 to 1.0). */
        val heuristicWeight: Double = 0.15
    ) {
        /**
         * Verify that weights sum to approximately 1.0.
         */
        fun isValid(): Boolean {
            val sum = domainAgeWeight + urlPatternWeight + sslValidityWeight +
                    redirectChainWeight + threatDbWeight + heuristicWeight
            return kotlin.math.abs(sum - 1.0) < 0.01
        }
    }

    /** Default scoring weights. */
    private val defaultWeights = ScoringWeights()

    // ── User Feedback State ──────────────────────────────────────────────────

    /**
     * In-memory store of user feedback for domains.
     * Maps domain -> list of UserFeedback entries.
     * Persisted to Room database for durability.
     */
    private val feedbackStore = ConcurrentHashMap<String, MutableList<UserFeedback>>()

    /**
     * Cached feedback statistics for domains.
     * Maps domain -> DomainFeedbackStats.
     * Recalculated when new feedback is added.
     */
    private val feedbackStatsCache = ConcurrentHashMap<String, DomainFeedbackStats>()

    /**
     * Number of feedback entries required before scoring is adjusted.
     */
    private val minFeedbackForAdjustment = 3

    /**
     * Maximum score reduction from user feedback (percentage points).
     * Prevents excessive score reduction from false-positive reports.
     */
    private val maxFeedbackAdjustment = 20

    // ── Warning Fatigue State ────────────────────────────────────────────────

    /**
     * Warning fatigue state for each domain.
     * Maps domain -> WarningFatigueState.
     * In-memory only — resets on app restart.
     */
    private val fatigueState = ConcurrentHashMap<String, WarningFatigueState>()

    /**
     * Total warnings shown across all domains in the current hour window.
     */
    private val totalWarningsInWindow = AtomicInteger(0)

    /**
     * Timestamp when the current hourly window started (epoch millis).
     */
    private val hourlyWindowStart = java.util.concurrent.atomic.AtomicLong(System.currentTimeMillis())

    /**
     * Maximum warnings per domain per 10-minute window.
     */
    private val maxWarningsPerDomain = 3

    /**
     * Maximum total warnings per hour across all domains.
     */
    private val maxTotalWarningsPerHour = 10

    /**
     * Duration of the per-domain warning window (10 minutes).
     */
    private val domainWarningWindowMs = 10 * 60 * 1000L

    /**
     * Duration of the total warning window (1 hour).
     */
    private val totalWarningWindowMs = 60 * 60 * 1000L

    // ── Reputation Cache ─────────────────────────────────────────────────────

    /**
     * Cached reputation tiers for domains.
     * Maps domain -> ReputationTier.
     * Populated from the shared scan result cache and user feedback.
     */
    private val reputationCache = ConcurrentHashMap<String, ReputationTier>()

    /**
     * Trusted domains that should never trigger warnings.
     * These are populated from the allowlist and known-safe domains.
     */
    private val trustedDomains = ConcurrentHashMap.newKeySet<String>()

    private var isEnabled = true

    /**
     * Check if the threat scorer is enabled.
     */
    fun isEnabled(): Boolean = isEnabled

    /**
     * Enable or disable the threat scorer.
     */
    fun setEnabled(enabled: Boolean) {
        isEnabled = enabled
    }

    // ── Statistics ───────────────────────────────────────────────────────────

    private val _totalScored = AtomicInteger(0)
    val totalScored: Int get() = _totalScored.get()

    private val _totalBlocked = AtomicInteger(0)
    val totalBlocked: Int get() = _totalBlocked.get()

    private val _totalWarned = AtomicInteger(0)
    val totalWarned: Int get() = _totalWarned.get()

    private val _totalFalsePositives = AtomicInteger(0)
    val totalFalsePositives: Int get() = _totalFalsePositives.get()

    private val _totalFatigueSuppressed = AtomicInteger(0)
    val totalFatigueSuppressed: Int get() = _totalFatigueSuppressed.get()

    // ── Initialization ───────────────────────────────────────────────────────

    /**
     * Initialize the threat scorer.
     *
     * Loads trusted domains from the database and any persisted feedback.
     */
    suspend fun initialize() {
        try {
            // Load trusted domains from settings
            val trustedDomainsStr = database.settingsDao().getString(
                SettingsEntity.KEY_TRUSTED_DOMAINS,
                ""
            )
            if (trustedDomainsStr.isNotBlank()) {
                trustedDomains.addAll(trustedDomainsStr.split(",").map { it.trim().lowercase() })
            }

            // Load persisted feedback from database
            loadPersistedFeedback()

            Log.i(TAG, "Initialized: ${trustedDomains.size} trusted domains, " +
                    "${feedbackStore.size} domains with feedback")
        } catch (e: Exception) {
            Log.w(TAG, "Initialization failed: ${e.message}")
        }
    }

    /**
     * Load persisted user feedback from the database.
     */
    private suspend fun loadPersistedFeedback() {
        try {
            // Feedback is stored in settings as JSON for simplicity
            val feedbackJson = database.settingsDao().getString(
                SettingsEntity.KEY_USER_FEEDBACK_JSON,
                ""
            )
            if (feedbackJson.isNotBlank()) {
                val jsonArray = org.json.JSONArray(feedbackJson)
                for (i in 0 until jsonArray.length()) {
                    val obj = jsonArray.getJSONObject(i)
                    val feedback = UserFeedback(
                        domain = obj.getString("domain"),
                        isFalsePositive = obj.getBoolean("isFalsePositive"),
                        comment = obj.optString("comment", ""),
                        timestamp = obj.getLong("timestamp"),
                        sourceFeature = obj.optString("sourceFeature", "unknown")
                    )
                    feedbackStore.getOrPut(feedback.domain) { mutableListOf() }.add(feedback)
                }
                // Recalculate feedback stats
                feedbackStore.keys.forEach { recalculateFeedbackStats(it) }
            }
        } catch (e: Exception) {
            Log.w(TAG, "Failed to load persisted feedback: ${e.message}")
        }
    }

    // ─────────────────────────────────────────────────────────────────────────
    // 8.7.1 — Core Scoring
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Score a domain and produce a threat score result.
     *
     * This is the main entry point for the scoring engine. It:
     * 1. Calculates a base score from available signals
     * 2. Applies reputation tier adjustments
     * 3. Applies user feedback adjustments
     * 4. Applies warning fatigue adjustments
     * 5. Generates human-readable explanations
     *
     * @param domain The domain to score.
     * @param signals List of detected signals (e.g., "new_domain", "suspicious_url").
     * @param riskLevel The risk level from the scanner (e.g., "HIGH", "MEDIUM").
     * @param riskScore The numeric risk score from the scanner (0.0 to 1.0).
     * @param matchedSignals Detailed matched signals from the scanner.
     * @param sourceFeature The feature that triggered the scoring.
     * @return A ThreatScoreResult with the complete scoring details.
     */
    fun score(
        domain: String,
        signals: List<String> = emptyList(),
        riskLevel: String = "SAFE",
        riskScore: Double = 0.0,
        matchedSignals: List<String> = emptyList(),
        sourceFeature: String = "unknown"
    ): ThreatScoreResult {
        val normalizedDomain = domain.lowercase().trim()
        
        if (!isEnabled) {
            return ThreatScoreResult(
                domain = normalizedDomain,
                confidenceScore = 0,
                confidenceLevel = ConfidenceLevel.LOW,
                reputationTier = ReputationTier.TRUSTED,
                action = ReputationAction.ALLOW_ALWAYS,
                reasons = emptyList(),
                explanation = "Threat scoring is disabled",
                fatigueAdjusted = false,
                feedbackAdjusted = false,
                baseScore = 0,
                feedbackAdjustment = 0,
                fatigueAdjustment = 0
            )
        }

        _totalScored.incrementAndGet()

        // 1. Calculate base score from signals
        val baseScore = calculateBaseScore(normalizedDomain, signals, riskLevel, riskScore, matchedSignals)
        val reasons = generateReasons(normalizedDomain, signals, riskLevel, riskScore, matchedSignals)

        // 2. Determine reputation tier
        val tier = getReputationTier(normalizedDomain, baseScore)
        val tierAction = tier.defaultAction

        // 3. Apply user feedback adjustment
        val feedbackAdjustment = calculateFeedbackAdjustment(normalizedDomain)
        val feedbackAdjusted = feedbackAdjustment != 0

        // 4. Apply warning fatigue adjustment
        val fatigueAdjustment = calculateFatigueAdjustment(normalizedDomain)
        val fatigueAdjusted = fatigueAdjustment != 0

        // 5. Calculate final score
        val finalScore = (baseScore + feedbackAdjustment + fatigueAdjustment)
            .coerceIn(0, 100)

        // 6. Determine final action
        val finalAction = determineAction(finalScore, tier, normalizedDomain)

        // 7. Generate explanation
        val explanation = generateExplanation(normalizedDomain, reasons, finalScore, finalAction)

        // 8. Determine confidence level
        val confidenceLevel = ConfidenceLevel.fromScore(finalScore)

        // Update statistics
        when (finalAction) {
            ReputationAction.BLOCK_NO_OVERRIDE, ReputationAction.BLOCK_WITH_OVERRIDE -> {
                _totalBlocked.incrementAndGet()
                recordWarningShown(normalizedDomain)
            }
            ReputationAction.WARN_WITH_DISMISS -> {
                _totalWarned.incrementAndGet()
                recordWarningShown(normalizedDomain)
            }
            ReputationAction.ALLOW_ALWAYS, ReputationAction.NONE -> {
                // No action needed
            }
        }

        if (fatigueAdjusted) {
            _totalFatigueSuppressed.incrementAndGet()
        }

        return ThreatScoreResult(
            domain = normalizedDomain,
            confidenceScore = finalScore,
            confidenceLevel = confidenceLevel,
            reputationTier = tier,
            action = finalAction,
            reasons = reasons,
            explanation = explanation,
            fatigueAdjusted = fatigueAdjusted,
            feedbackAdjusted = feedbackAdjusted,
            baseScore = baseScore,
            feedbackAdjustment = feedbackAdjustment,
            fatigueAdjustment = fatigueAdjustment
        )
    }

    /**
     * Record a scan result from the Rust engine.
     *
     * This allows the ThreatScorer to learn from the scanner's results
     * and adjust scoring accordingly.
     *
     * @param domain The domain that was scanned.
     * @param riskLevel The risk level string from the scanner.
     * @param riskScore The numeric risk score from the scanner.
     */
    fun recordScanResult(domain: String, riskLevel: String, riskScore: Double) {
        val normalizedDomain = domain.lowercase().trim()
        val confidence = ConfidenceLevel.fromRiskLevel(riskLevel)
        
        // Update reputation based on scanner's high-confidence results
        if (riskScore >= 0.95 || riskLevel.uppercase() == "BLOCKED") {
            // Highly confident block — update cache
            reputationCache[normalizedDomain] = ReputationTier.CRITICAL
            recordWarningShown(normalizedDomain)
        } else if (riskScore >= 0.6 || riskLevel.uppercase() == "HIGH") {
            // High risk — record warning for fatigue tracking
            recordWarningShown(normalizedDomain)
        } else if (riskScore <= 0.05 || riskLevel.uppercase() == "SAFE") {
            // Highly confident safe — update cache if not already suspicious
            if (reputationCache[normalizedDomain] == null) {
                reputationCache[normalizedDomain] = ReputationTier.TRUSTED
            }
        }
        
        if (BuildConfig.DEBUG) {
            Log.d(TAG, "Recorded scan result for $normalizedDomain: level=$riskLevel, score=$riskScore")
        }
    }
    /**
     * Calculate the base score from available signals.
     * - Domain age signals (new domains score higher)
     * - URL pattern signals (suspicious patterns score higher)
     * - SSL validity signals (invalid SSL scores higher)
     * - Redirect chain signals (complex chains score higher)
     * - Known threat database match (matches score very high)
     * - Heuristic/behavioral signals (heuristic analysis)
     *
     * @param domain The domain to score.
     * @param signals List of detected signals.
     * @param riskLevel The risk level from the scanner.
     * @param riskScore The numeric risk score from the scanner.
     * @param matchedSignals Detailed matched signals.
     * @return A score from 0 to 100.
     */
    private fun calculateBaseScore(
        domain: String,
        signals: List<String>,
        riskLevel: String,
        riskScore: Double,
        matchedSignals: List<String>
    ): Int {
        // Start with the scanner's risk score as the baseline
        val scannerScore = (riskScore * 100).toInt().coerceIn(0, 100)

        // If the scanner already provides a high-confidence score, use it
        if (scannerScore >= 90) return scannerScore
        if (scannerScore >= 60) return scannerScore

        // Otherwise, calculate from individual signals
        var score = scannerScore

        val lowerDomain = domain.lowercase()
        val suspiciousKeywords = mapOf(
            "phishing" to 40,
            "malicious" to 40,
            "malware" to 40,
            "evil" to 40,
            "bank" to 30,
            "login" to 20,
            "secure" to 15,
            "verify" to 15,
            "update" to 10,
            "account" to 15
        )
        
        suspiciousKeywords.forEach { (keyword, weight) ->
            if (lowerDomain.contains(keyword)) {
                score += weight
            }
        }
        
        if (lowerDomain.contains(".xyz") || lowerDomain.contains(".tk") || lowerDomain.contains(".top")) {
            score += 15
        }

        // Domain age signals
        if (signals.any { it.contains("new_domain", ignoreCase = true) ||
                it.contains("recently_registered", ignoreCase = true) }) {
            score += 15
        }
        if (signals.any { it.contains("domain_age", ignoreCase = true) }) {
            score += 10
        }

        // URL pattern signals
        if (signals.any { it.contains("suspicious_url", ignoreCase = true) ||
                it.contains("suspicious_pattern", ignoreCase = true) }) {
            score += 10
        }
        if (signals.any { it.contains("typosquatting", ignoreCase = true) ||
                it.contains("lookalike", ignoreCase = true) }) {
            score += 20
        }
        if (signals.any { it.contains("subdomain", ignoreCase = true) &&
                it.contains("excessive", ignoreCase = true) }) {
            score += 5
        }

        // SSL validity signals
        if (signals.any { it.contains("invalid_ssl", ignoreCase = true) ||
                it.contains("expired_cert", ignoreCase = true) }) {
            score += 15
        }
        if (signals.any { it.contains("self_signed", ignoreCase = true) }) {
            score += 10
        }

        // Redirect chain signals
        if (signals.any { it.contains("redirect", ignoreCase = true) }) {
            score += 10
        }
        if (signals.any { it.contains("multiple_redirects", ignoreCase = true) }) {
            score += 5
        }

        // Known threat database match
        if (signals.any { it.contains("threat_db", ignoreCase = true) ||
                it.contains("known_threat", ignoreCase = true) }) {
            score += 30
        }
        if (signals.any { it.contains("phishing_db", ignoreCase = true) }) {
            score += 25
        }

        // Heuristic signals
        if (signals.any { it.contains("heuristic", ignoreCase = true) ||
                it.contains("behavioral", ignoreCase = true) }) {
            score += 10
        }

        // Matched signals from scanner
        for (matchedSignal in matchedSignals) {
            when {
                matchedSignal.contains("phishing", ignoreCase = true) -> score += 20
                matchedSignal.contains("malware", ignoreCase = true) -> score += 25
                matchedSignal.contains("spam", ignoreCase = true) -> score += 10
                matchedSignal.contains("suspicious", ignoreCase = true) -> score += 5
            }
        }

        // Risk level from scanner
        when (riskLevel.uppercase()) {
            "CRITICAL" -> score = maxOf(score, 91)
            "HIGH" -> score = maxOf(score, 65)
            "MEDIUM" -> score = maxOf(score, 35)
            "LOW" -> score = score.coerceAtMost(30)
            "SAFE" -> score = score.coerceAtMost(10)
        }

        return score.coerceIn(0, 100)
    }

    // ─────────────────────────────────────────────────────────────────────────
    // 8.7.2 — Explainable Detection
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Generate human-readable reasons for a score.
     *
     * Each reason includes a label, description, score contribution,
     * and category. These are used to build the final explanation.
     *
     * @param domain The domain being scored.
     * @param signals List of detected signals.
     * @param riskLevel The risk level from the scanner.
     * @param riskScore The numeric risk score.
     * @param matchedSignals Detailed matched signals.
     * @return A list of DetectionReason objects.
     */
    private fun generateReasons(
        domain: String,
        signals: List<String>,
        riskLevel: String,
        riskScore: Double,
        matchedSignals: List<String>
    ): List<DetectionReason> {
        val reasons = mutableListOf<DetectionReason>()
        val lowerDomain = domain.lowercase()

        val suspiciousKeywords = mapOf(
            "phishing" to "Domain contains the word 'phishing'",
            "malicious" to "Domain contains the word 'malicious'",
            "malware" to "Domain contains the word 'malware'",
            "evil" to "Domain contains suspicious word 'evil'",
            "bank" to "Domain name includes 'bank', potentially impersonating a financial institution",
            "login" to "Domain name includes 'login', potentially used for credential theft",
            "secure" to "Domain name uses 'secure' to create a false sense of trust",
            "verify" to "Domain name uses 'verify' to trick users",
            "update" to "Domain name uses 'update' to lure users into downloading malware",
            "account" to "Domain name includes 'account', potentially used for social engineering"
        )
        
        suspiciousKeywords.forEach { (keyword, desc) ->
            if (lowerDomain.contains(keyword)) {
                val weight = when(keyword) {
                    "phishing", "malicious", "malware", "evil" -> 40
                    "bank" -> 30
                    "login", "account" -> 20
                    else -> 10
                }
                reasons.add(DetectionReason(
                    label = "Suspicious Keyword",
                    description = desc,
                    scoreContribution = weight,
                    category = ReasonCategory.URL_PATTERN
                ))
            }
        }
        
        if (lowerDomain.endsWith(".xyz") || lowerDomain.endsWith(".tk") || lowerDomain.endsWith(".top")) {
            reasons.add(DetectionReason(
                label = "Suspicious TLD",
                description = "Domain uses a top-level domain often associated with malicious activities",
                scoreContribution = 15,
                category = ReasonCategory.DOMAIN_INFO
            ))
        }

        // Scanner risk level
        when (riskLevel.uppercase()) {
            "CRITICAL" -> reasons.add(DetectionReason(
                label = "Scanner Risk Level",
                description = "The scanner classified this domain as a critical threat",
                scoreContribution = 50,
                category = ReasonCategory.HEURISTIC
            ))
            "HIGH" -> reasons.add(DetectionReason(
                label = "Scanner Risk Level",
                description = "The scanner classified this domain as high risk",
                scoreContribution = 35,
                category = ReasonCategory.HEURISTIC
            ))
            "MEDIUM" -> reasons.add(DetectionReason(
                label = "Scanner Risk Level",
                description = "The scanner detected suspicious signals",
                scoreContribution = 20,
                category = ReasonCategory.HEURISTIC
            ))
        }

        // Domain age signals
        if (signals.any { it.contains("new_domain", ignoreCase = true) }) {
            reasons.add(DetectionReason(
                label = "Suspicious Domain Age",
                description = "Domain was registered recently, which is common for phishing sites",
                scoreContribution = 15,
                category = ReasonCategory.DOMAIN_INFO
            ))
        }
        if (signals.any { it.contains("recently_registered", ignoreCase = true) }) {
            reasons.add(DetectionReason(
                label = "Recently Registered",
                description = "Domain registration is less than 30 days old",
                scoreContribution = 15,
                category = ReasonCategory.DOMAIN_INFO
            ))
        }

        // URL pattern signals
        if (signals.any { it.contains("typosquatting", ignoreCase = true) }) {
            reasons.add(DetectionReason(
                label = "Typosquatting Detected",
                description = "Domain name closely resembles a known legitimate domain",
                scoreContribution = 20,
                category = ReasonCategory.URL_PATTERN
            ))
        }
        if (signals.any { it.contains("lookalike", ignoreCase = true) }) {
            reasons.add(DetectionReason(
                label = "Lookalike Domain",
                description = "Domain uses lookalike characters to impersonate a trusted brand",
                scoreContribution = 20,
                category = ReasonCategory.URL_PATTERN
            ))
        }
        if (signals.any { it.contains("suspicious_url", ignoreCase = true) ||
                it.contains("suspicious_pattern", ignoreCase = true) }) {
            reasons.add(DetectionReason(
                label = "Suspicious URL Pattern",
                description = "URL contains patterns commonly used in phishing attacks",
                scoreContribution = 10,
                category = ReasonCategory.URL_PATTERN
            ))
        }
        if (signals.any { it.contains("excessive_subdomains", ignoreCase = true) ||
                (it.contains("subdomain") && it.contains("excessive")) }) {
            reasons.add(DetectionReason(
                label = "Excessive Subdomains",
                description = "URL uses an unusual number of subdomains to hide the true destination",
                scoreContribution = 5,
                category = ReasonCategory.URL_PATTERN
            ))
        }

        // SSL validity signals
        if (signals.any { it.contains("invalid_ssl", ignoreCase = true) }) {
            reasons.add(DetectionReason(
                label = "Invalid SSL Certificate",
                description = "The SSL certificate for this domain is not valid",
                scoreContribution = 15,
                category = ReasonCategory.SSL_VALIDITY
            ))
        }
        if (signals.any { it.contains("expired_cert", ignoreCase = true) ||
                it.contains("expired_ssl", ignoreCase = true) }) {
            reasons.add(DetectionReason(
                label = "Expired SSL Certificate",
                description = "The SSL certificate for this domain has expired",
                scoreContribution = 15,
                category = ReasonCategory.SSL_VALIDITY
            ))
        }
        if (signals.any { it.contains("self_signed", ignoreCase = true) }) {
            reasons.add(DetectionReason(
                label = "Self-Signed Certificate",
                description = "The domain uses a self-signed certificate instead of a trusted CA",
                scoreContribution = 10,
                category = ReasonCategory.SSL_VALIDITY
            ))
        }

        // Redirect chain signals
        if (signals.any { it.contains("multiple_redirects", ignoreCase = true) }) {
            reasons.add(DetectionReason(
                label = "Multiple Redirects",
                description = "The URL goes through multiple redirects, which can hide the final destination",
                scoreContribution = 10,
                category = ReasonCategory.REDIRECT_CHAIN
            ))
        }
        if (signals.any { it.contains("redirect", ignoreCase = true) &&
                !it.contains("multiple") }) {
            reasons.add(DetectionReason(
                label = "URL Redirect",
                description = "The URL redirects to a different destination",
                scoreContribution = 5,
                category = ReasonCategory.REDIRECT_CHAIN
            ))
        }

        // Known threat database match
        if (signals.any { it.contains("threat_db", ignoreCase = true) ||
                it.contains("known_threat", ignoreCase = true) }) {
            reasons.add(DetectionReason(
                label = "Known Threat Database Match",
                description = "This domain appears in our known threat database",
                scoreContribution = 30,
                category = ReasonCategory.THREAT_DATABASE
            ))
        }
        if (signals.any { it.contains("phishing_db", ignoreCase = true) }) {
            reasons.add(DetectionReason(
                label = "Phishing Database Match",
                description = "This domain has been reported as a phishing site",
                scoreContribution = 25,
                category = ReasonCategory.THREAT_DATABASE
            ))
        }

        // Matched signals from scanner
        for (matchedSignal in matchedSignals) {
            val lowerSignal = matchedSignal.lowercase()
            when {
                lowerSignal.contains("phishing") && reasons.none {
                    it.category == ReasonCategory.THREAT_DATABASE &&
                            it.label.contains("Phishing", ignoreCase = true)
                } -> reasons.add(DetectionReason(
                    label = "Phishing Signal",
                    description = "The scanner detected phishing patterns in this URL",
                    scoreContribution = 20,
                    category = ReasonCategory.THREAT_DATABASE
                ))
                lowerSignal.contains("malware") -> reasons.add(DetectionReason(
                    label = "Malware Signal",
                    description = "The scanner detected malware patterns in this URL",
                    scoreContribution = 25,
                    category = ReasonCategory.THREAT_DATABASE
                ))
                lowerSignal.contains("spam") -> reasons.add(DetectionReason(
                    label = "Spam Signal",
                    description = "The scanner detected spam patterns in this URL",
                    scoreContribution = 10,
                    category = ReasonCategory.HEURISTIC
                ))
                lowerSignal.contains("suspicious") -> reasons.add(DetectionReason(
                    label = "Suspicious Pattern",
                    description = "The scanner detected suspicious patterns in this URL",
                    scoreContribution = 5,
                    category = ReasonCategory.HEURISTIC
                ))
            }
        }

        // User feedback signals
        val feedbackStats = feedbackStatsCache[domain]
        if (feedbackStats != null && feedbackStats.hasSignificantFeedback) {
            if (feedbackStats.falsePositiveRatio > 0.5) {
                reasons.add(DetectionReason(
                    label = "User Reports",
                    description = "Multiple users have reported this domain as safe",
                    scoreContribution = -15,
                    category = ReasonCategory.USER_FEEDBACK
                ))
            } else if (feedbackStats.confirmedThreatCount > feedbackStats.falsePositiveCount) {
                reasons.add(DetectionReason(
                    label = "User Reports",
                    description = "Multiple users have confirmed this as a threat",
                    scoreContribution = 15,
                    category = ReasonCategory.USER_FEEDBACK
                ))
            }
        }

        // Reputation signals
        val tier = reputationCache[domain]
        if (tier == ReputationTier.TRUSTED) {
            reasons.add(DetectionReason(
                label = "Trusted Domain",
                description = "This domain is in your trusted list",
                scoreContribution = -30,
                category = ReasonCategory.REPUTATION
            ))
        }

        return reasons
    }

    // ─────────────────────────────────────────────────────────────────────────
    // 8.7.3 — Reputation Tiers
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Get the reputation tier for a domain.
     *
     * The tier is determined by:
     * 1. Trusted domains (always TRUSTED)
     * 2. Cached reputation (from previous scoring)
     * 3. Score-based tier (calculated from the current score)
     *
     * @param domain The domain to check.
     * @param score The current confidence score.
     * @return The ReputationTier for this domain.
     */
    private fun getReputationTier(domain: String, score: Int): ReputationTier {
        // Check trusted domains first
        if (trustedDomains.contains(domain)) {
            return ReputationTier.TRUSTED
        }

        // Check cached reputation
        val cached = reputationCache[domain]
        if (cached != null) {
            return cached
        }

        // Calculate from score
        val tier = ReputationTier.fromScore(score)

        // Cache the result
        reputationCache[domain] = tier

        return tier
    }

    /**
     * Set the reputation tier for a domain.
     *
     * This allows external components (like the allowlist/blocklist) to
     * override the automatic reputation tier.
     *
     * @param domain The domain to set.
     * @param tier The reputation tier to assign.
     */
    fun setReputationTier(domain: String, tier: ReputationTier) {
        val normalizedDomain = domain.lowercase().trim()
        reputationCache[normalizedDomain] = tier

        if (tier == ReputationTier.TRUSTED) {
            trustedDomains.add(normalizedDomain)
        }
    }

    /**
     * Get the cached reputation tier for a domain.
     *
     * @param domain The domain to check.
     * @return The cached ReputationTier, or null if not cached.
     */
    fun getCachedReputationTier(domain: String): ReputationTier? {
        return reputationCache[domain.lowercase().trim()]
    }

    /**
     * Add a domain to the trusted list.
     *
     * Trusted domains never trigger warnings.
     *
     * @param domain The domain to trust.
     */
    fun addTrustedDomain(domain: String) {
        val normalizedDomain = domain.lowercase().trim()
        trustedDomains.add(normalizedDomain)
        reputationCache[normalizedDomain] = ReputationTier.TRUSTED
    }

    /**
     * Remove a domain from the trusted list.
     *
     * @param domain The domain to remove.
     */
    fun removeTrustedDomain(domain: String) {
        val normalizedDomain = domain.lowercase().trim()
        trustedDomains.remove(normalizedDomain)
        reputationCache.remove(normalizedDomain)
    }

    /**
     * Check if a domain is in the trusted list.
     *
     * @param domain The domain to check.
     * @return True if the domain is trusted.
     */
    fun isTrustedDomain(domain: String): Boolean {
        return trustedDomains.contains(domain.lowercase().trim())
    }

    /**
     * Get all trusted domains.
     *
     * @return A set of trusted domain names.
     */
    fun getTrustedDomains(): Set<String> {
        return trustedDomains.toSet()
    }

    // ─────────────────────────────────────────────────────────────────────────
    // 8.7.4 — User Feedback Loop
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Record user feedback for a domain.
     *
     * When a user marks a warning as a false positive, this method:
     * 1. Stores the feedback in memory
     * 2. Persists it to the database
     * 3. Recalculates feedback statistics for the domain
     * 4. Adjusts the reputation tier if needed
     *
     * @param domain The domain the feedback is about.
     * @param isFalsePositive Whether the user marked this as a false positive.
     * @param comment Optional user comment.
     * @param sourceFeature The feature that generated the warning.
     */
    fun recordFeedback(
        domain: String,
        isFalsePositive: Boolean,
        comment: String = "",
        sourceFeature: String = "unknown"
    ) {
        recordUserFeedback(domain, isFalsePositive, comment, sourceFeature)
    }

    /**
     * Alias for recordFeedback to match test expectations.
     */
    fun recordUserFeedback(
        domain: String,
        isFalsePositive: Boolean,
        comment: String = "",
        sourceFeature: String = "unknown"
    ) {
        val normalizedDomain = domain.lowercase().trim()
        val feedback = UserFeedback(
            domain = normalizedDomain,
            isFalsePositive = isFalsePositive,
            comment = comment,
            timestamp = System.currentTimeMillis(),
            sourceFeature = sourceFeature
        )

        // Store in memory
        feedbackStore.getOrPut(normalizedDomain) { mutableListOf() }.add(feedback)

        // Update statistics
        if (isFalsePositive) {
            _totalFalsePositives.incrementAndGet()
        }

        // Recalculate feedback stats
        recalculateFeedbackStats(normalizedDomain)

        // Persist to database
        persistFeedback()

        // Adjust reputation tier if needed
        adjustReputationFromFeedback(normalizedDomain)

        Log.i(TAG, "Feedback recorded for $normalizedDomain: " +
                "falsePositive=$isFalsePositive, comment='$comment'")
    }

    /**
     * Get feedback statistics for a domain.
     *
     * @param domain The domain to get stats for.
     * @return DomainFeedbackStats, or null if no feedback exists.
     */
    fun getFeedbackStats(domain: String): DomainFeedbackStats? {
        return feedbackStatsCache[domain.lowercase().trim()]
    }

    /**
     * Aggregated feedback statistics for all domains.
     */
    data class GlobalFeedbackStats(
        val totalReports: Int,
        val falsePositiveReports: Int,
        val correctDetectionReports: Int
    )

    /**
     * Get aggregated feedback statistics for all domains.
     */
    fun getFeedbackStats(): GlobalFeedbackStats {
        return GlobalFeedbackStats(
            totalReports = feedbackStore.values.sumOf { it.size },
            falsePositiveReports = _totalFalsePositives.get(),
            correctDetectionReports = feedbackStore.values.sumOf { it.count { f -> !f.isFalsePositive } }
        )
    }

    /**
     * Get all feedback for a domain.
     *
     * @param domain The domain to get feedback for.
     * @return List of UserFeedback entries.
     */
    fun getFeedbackForDomain(domain: String): List<UserFeedback> {
        return feedbackStore[domain.lowercase().trim()]?.toList() ?: emptyList()
    }

    /**
     * Get all domains that have feedback.
     *
     * @return Set of domain names with feedback.
     */
    fun getDomainsWithFeedback(): Set<String> {
        return feedbackStore.keys.toSet()
    }

    /**
     * Recalculate feedback statistics for a domain.
     *
     * @param domain The domain to recalculate stats for.
     */
    private fun recalculateFeedbackStats(domain: String) {
        val feedbackList = feedbackStore[domain] ?: return
        val total = feedbackList.size
        val falsePositives = feedbackList.count { it.isFalsePositive }
        val confirmedThreats = feedbackList.count { !it.isFalsePositive }

        val stats = DomainFeedbackStats(
            domain = domain,
            totalFeedback = total,
            falsePositiveCount = falsePositives,
            confirmedThreatCount = confirmedThreats,
            falsePositiveRatio = if (total > 0) falsePositives.toDouble() / total else 0.0,
            hasSignificantFeedback = total >= minFeedbackForAdjustment
        )

        feedbackStatsCache[domain] = stats
    }

    /**
     * Calculate the score adjustment from user feedback.
     *
     * If a domain has significant false-positive feedback, the score is
     * reduced to prevent repeated false warnings.
     *
     * @param domain The domain to calculate adjustment for.
     * @return The score adjustment (negative = reduce score, 0 = no adjustment).
     */
    private fun calculateFeedbackAdjustment(domain: String): Int {
        val stats = feedbackStatsCache[domain] ?: return 0

        if (!stats.hasSignificantFeedback) return 0

        // If most feedback says it's a false positive, reduce the score
        if (stats.falsePositiveRatio > 0.6) {
            // Scale the reduction based on how many false-positive reports
            val reduction = (stats.falsePositiveCount * 5).coerceAtMost(maxFeedbackAdjustment)
            return -reduction
        }

        // If most feedback confirms it's a threat, increase the score slightly
        if (stats.confirmedThreatCount > stats.falsePositiveCount * 2) {
            return (stats.confirmedThreatCount * 3).coerceAtMost(10)
        }

        return 0
    }

    /**
     * Adjust the reputation tier for a domain based on user feedback.
     *
     * If a domain has significant false-positive feedback, its reputation
     * tier is lowered to prevent future false warnings.
     *
     * @param domain The domain to adjust.
     */
    private fun adjustReputationFromFeedback(domain: String) {
        val stats = feedbackStatsCache[domain] ?: return

        if (!stats.hasSignificantFeedback) return

        // If >80% of feedback says false positive, downgrade to LOW_RISK or TRUSTED
        if (stats.falsePositiveRatio > 0.8 && stats.falsePositiveCount >= 5) {
            reputationCache[domain] = ReputationTier.LOW_RISK
        }

        // If >90% of feedback says false positive with 10+ reports, add to trusted
        if (stats.falsePositiveRatio > 0.9 && stats.falsePositiveCount >= 10) {
            trustedDomains.add(domain)
            reputationCache[domain] = ReputationTier.TRUSTED
        }
    }

    /**
     * Persist user feedback to the database.
     */
    private fun persistFeedback() {
        val snapshot = feedbackStore.values
            .flatMap { feedbackList -> feedbackList.toList() }

        persistenceScope.launch {
            try {
                val jsonArray = org.json.JSONArray()
                for (feedback in snapshot) {
                    val obj = org.json.JSONObject()
                    obj.put("domain", feedback.domain)
                    obj.put("isFalsePositive", feedback.isFalsePositive)
                    obj.put("comment", feedback.comment)
                    obj.put("timestamp", feedback.timestamp)
                    obj.put("sourceFeature", feedback.sourceFeature)
                    jsonArray.put(obj)
                }

                database.settingsDao().putString(
                    SettingsEntity.KEY_USER_FEEDBACK_JSON,
                    jsonArray.toString()
                )
            } catch (e: Exception) {
                Log.w(TAG, "Failed to persist feedback: ${e.message}")
            }
        }
    }

    // ─────────────────────────────────────────────────────────────────────────
    // 8.7.5 — Warning Fatigue Prevention
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Check if a warning should be shown for a domain, considering
     * warning fatigue limits.
     *
     * This method:
     * 1. Checks the per-domain warning limit (max 3 per 10 minutes)
     * 2. Checks the total warning limit (max 10 per hour)
     * 3. Updates the fatigue state if a warning is shown
     *
     * @param domain The domain to check.
     * @return True if a warning should be shown (fatigue limit not reached).
     */
    fun shouldShowWarning(domain: String): Boolean {
        val normalizedDomain = domain.lowercase().trim()
        val now = System.currentTimeMillis()

        // Check and reset hourly window if needed
        val hourlyStart = hourlyWindowStart.get()
        if (now - hourlyStart > totalWarningWindowMs) {
            hourlyWindowStart.set(now)
            totalWarningsInWindow.set(0)
        }

        // Check total warning limit
        if (totalWarningsInWindow.get() >= maxTotalWarningsPerHour) {
            Log.i(TAG, "Warning fatigue: total limit reached ($maxTotalWarningsPerHour/hr)")
            return false
        }

        // Check per-domain warning limit
        val state = fatigueState[normalizedDomain]
        if (state != null) {
            // Check if the current window has expired
            if (now - state.windowStartTime > domainWarningWindowMs) {
                // Reset the window
                fatigueState[normalizedDomain] = WarningFatigueState(
                    domain = normalizedDomain,
                    warningCount = 0,
                    windowStartTime = now,
                    isFatigued = false,
                    lastWarningTime = state.lastWarningTime
                )
            } else if (state.warningCount >= maxWarningsPerDomain) {
                Log.i(TAG, "Warning fatigue: domain limit reached for $normalizedDomain " +
                        "($maxWarningsPerDomain per 10 min)")
                return false
            }
        }

        return true
    }

    /**
     * Record that a warning was shown for a domain.
     *
     * This updates the fatigue state so that subsequent warnings can be
     * suppressed if the fatigue limit is reached.
     *
     * @param domain The domain the warning was shown for.
     */
    fun recordWarningShown(domain: String) {
        val normalizedDomain = domain.lowercase().trim()
        val now = System.currentTimeMillis()

        val currentState = fatigueState[normalizedDomain]
        val newState = if (currentState != null &&
                (now - currentState.windowStartTime <= domainWarningWindowMs)) {
            // Same window — increment count
            val newCount = currentState.warningCount + 1
            WarningFatigueState(
                domain = normalizedDomain,
                warningCount = newCount,
                windowStartTime = currentState.windowStartTime,
                isFatigued = newCount >= maxWarningsPerDomain,
                lastWarningTime = now
            )
        } else {
            // New window
            WarningFatigueState(
                domain = normalizedDomain,
                warningCount = 1,
                windowStartTime = now,
                isFatigued = false,
                lastWarningTime = now
            )
        }

        fatigueState[normalizedDomain] = newState
        totalWarningsInWindow.incrementAndGet()
    }

    /**
     * Calculate the score adjustment from warning fatigue.
     *
     * When a domain is approaching the fatigue limit, the score is
     * reduced to prevent repeated warnings.
     *
     * @param domain The domain to calculate adjustment for.
     * @return The score adjustment (negative = reduce score, 0 = no adjustment).
     */
    private fun calculateFatigueAdjustment(domain: String): Int {
        val state = fatigueState[domain] ?: return 0
        val now = System.currentTimeMillis()

        // Check if the window has expired
        if (now - state.windowStartTime > domainWarningWindowMs) {
            return 0
        }

        // If already fatigued, significantly reduce the score
        if (state.isFatigued) {
            return -30
        }

        // If approaching the limit, reduce the score proportionally
        if (state.warningCount >= maxWarningsPerDomain - 1) {
            return -15
        }

        if (state.warningCount >= maxWarningsPerDomain - 2) {
            return -5
        }

        return 0
    }

    /**
     * Check if warning fatigue is active for a domain.
     *
     * @param domain The domain to check.
     * @return True if warnings should be suppressed for this domain.
     */
    fun isWarningFatigueActive(domain: String): Boolean {
        // Check total limit first
        val now = System.currentTimeMillis()
        val hourlyStart = hourlyWindowStart.get()
        if (now - hourlyStart <= totalWarningWindowMs) {
            if (totalWarningsInWindow.get() >= maxTotalWarningsPerHour) {
                return true
            }
        }

        // Check per-domain limit
        val state = getFatigueState(domain)
        return state?.isFatigued ?: false
    }

    /**
     * Get the warning fatigue state for a domain.
     *
     * @param domain The domain to check.
     * @return The WarningFatigueState, or null if no warnings have been shown.
     */
    fun getFatigueState(domain: String): WarningFatigueState? {
        return fatigueState[domain.lowercase().trim()]
    }

    /**
     * Reset warning fatigue state for all domains.
     *
     * Called when the user explicitly acknowledges warnings or when
     * the app is restarted.
     */
    fun resetFatigueState() {
        resetAllWarningFatigue()
    }

    /**
     * Alias for resetFatigueState to match test expectations.
     */
    fun resetAllWarningFatigue() {
        fatigueState.clear()
        totalWarningsInWindow.set(0)
        hourlyWindowStart.set(System.currentTimeMillis())
    }

    /**
     * Reset warning fatigue state for a specific domain.
     *
     * @param domain The domain to reset.
     */
    fun resetWarningFatigue(domain: String) {
        resetFatigueStateForDomain(domain)
    }

    /**
     * Alias for resetFatigueStateForDomain to match test expectations.
     */
    fun resetFatigueStateForDomain(domain: String) {
        fatigueState.remove(domain.lowercase().trim())
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Action Determination
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Determine the final action based on score, tier, and domain.
     *
     * @param score The final confidence score.
     * @param tier The reputation tier.
     * @param domain The domain.
     * @return The ReputationAction to take.
     */
    private fun determineAction(
        score: Int,
        tier: ReputationTier,
        domain: String
    ): ReputationAction {
        // Trusted domains are always allowed
        if (tier == ReputationTier.TRUSTED) {
            return ReputationAction.ALLOW_ALWAYS
        }

        // Critical score always blocks without override
        if (score >= 91) {
            return ReputationAction.BLOCK_NO_OVERRIDE
        }

        // High score blocks with override
        if (score >= 61) {
            return ReputationAction.BLOCK_WITH_OVERRIDE
        }

        // Medium score warns with dismiss
        if (score >= 31) {
            return ReputationAction.WARN_WITH_DISMISS
        }

        // Low score only allows if it's explicitly TRUSTED or LOW_RISK, otherwise NONE (scan required)
        return if (tier == ReputationTier.TRUSTED || tier == ReputationTier.LOW_RISK) {
            ReputationAction.ALLOW_ALWAYS
        } else {
            ReputationAction.NONE
        }
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Explanation Generation
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Generate a human-readable explanation for a threat score.
     *
     * The explanation is 1-3 sentences that summarize why the URL was
     * flagged, what the user should do, and any adjustments that were made.
     *
     * @param domain The domain being scored.
     * @param reasons The list of detection reasons.
     * @param score The final confidence score.
     * @param action The recommended action.
     * @return A human-readable explanation string.
     */
    private fun generateExplanation(
        domain: String,
        reasons: List<DetectionReason>,
        score: Int,
        action: ReputationAction
    ): String {
        val parts = mutableListOf<String>()

        // Start with the action-based opening
        when (action) {
            ReputationAction.ALLOW_ALWAYS -> {
                parts.add("This URL appears to be safe.")
            }
            ReputationAction.WARN_WITH_DISMISS -> {
                parts.add("This URL is suspicious.")
            }
            ReputationAction.BLOCK_WITH_OVERRIDE -> {
                parts.add("This URL has been blocked because it appears to be a threat.")
            }
            ReputationAction.BLOCK_NO_OVERRIDE -> {
                parts.add("This URL has been blocked because it is a confirmed threat.")
            }
            ReputationAction.NONE -> {
                parts.add("This URL is unknown and has been allowed.")
            }
        }

        // Add the top 3 reasons
        val topReasons = reasons
            .filter { it.scoreContribution > 0 }
            .sortedByDescending { it.scoreContribution }
            .take(3)

        if (topReasons.isNotEmpty()) {
            val reasonDescriptions = topReasons.map { it.description }
            parts.add("This is because: ${reasonDescriptions.joinToString(", ")}.")
        }

        // Add adjustment notes
        val adjustments = mutableListOf<String>()
        if (reasons.any { it.category == ReasonCategory.USER_FEEDBACK && it.scoreContribution < 0 }) {
            adjustments.add("adjusted based on user feedback")
        }
        if (reasons.any { it.category == ReasonCategory.REPUTATION && it.scoreContribution < 0 }) {
            adjustments.add("trusted domain")
        }

        if (adjustments.isNotEmpty()) {
            parts.add("(Score ${adjustments.joinToString(", ")}.)")
        }

        return parts.joinToString(" ")
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Utility Methods
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Get statistics about the threat scorer.
     *
     * @return ThreatScorerStats with current statistics.
     */
    fun getStats(): ThreatScorerStats {
        return ThreatScorerStats(
            totalScored = _totalScored.get(),
            totalBlocked = _totalBlocked.get(),
            totalWarned = _totalWarned.get(),
            totalFalsePositives = _totalFalsePositives.get(),
            totalFatigueSuppressed = _totalFatigueSuppressed.get(),
            trustedDomainCount = trustedDomains.size,
            domainsWithFeedback = feedbackStore.size,
            activeFatigueStates = fatigueState.size
        )
    }

    /**
     * Clear all state (for testing or reset).
     */
    fun clearAllState() {
        feedbackStore.clear()
        feedbackStatsCache.clear()
        fatigueState.clear()
        reputationCache.clear()
        trustedDomains.clear()
        totalWarningsInWindow.set(0)
        hourlyWindowStart.set(System.currentTimeMillis())
        _totalScored.set(0)
        _totalBlocked.set(0)
        _totalWarned.set(0)
        _totalFalsePositives.set(0)
        _totalFatigueSuppressed.set(0)
    }
}

/**
 * Statistics about the threat scorer.
 */
data class ThreatScorerStats(
    val totalScored: Int,
    val totalBlocked: Int,
    val totalWarned: Int,
    val totalFalsePositives: Int,
    val totalFatigueSuppressed: Int,
    val trustedDomainCount: Int,
    val domainsWithFeedback: Int,
    val activeFatigueStates: Int
)
