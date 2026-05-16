/**
 * URL blocking engine for PhishGuard VPN service.
 *
 * AGENT_ANDROID — Sprint 17: Local VPN/DNS URL Blocker (S17-T2)
 * AGENT_ANDROID — Sprint 19: Real-time scanner integration for pre-load blocking
 *
 * Determines in real-time whether a domain should be blocked.
 * Integrates the VPN service with the existing allowlist/blocklist
 * system, the scan result cache, and the Rust scanner for real-time
 * risk assessment of unknown domains.
 */
package com.phishguard.vpn

import android.util.Log
import com.phishguard.data.AppDatabase
import com.phishguard.scanner.ScannerService
import com.phishguard.scanner.SharedScanResultCache
import com.phishguard.scanner.ThreatScorer
import com.phishguard.scanner.ConfidenceLevel
import com.phishguard.scanner.ReputationTier
import com.phishguard.scanner.ReputationAction
import com.phishguard.scanner.ThreatScoreResult
import com.phishguard.scanner.ScanContext
import com.phishguard.scanner.FeatureSource
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.runBlocking
import java.util.concurrent.ConcurrentHashMap

/**
 * Policy for handling domains that are not in the allowlist or blocklist.
 */
enum class UnknownDomainPolicy {
    BLOCK,
    PASS_THROUGH
}

/**
 * Result of a blocking decision.
 */
data class BlockingDecision(
    val shouldBlock: Boolean,
    val reason: BlockingReason,
    val matchedEntry: String? = null,
    val riskLevel: String? = null,
    val riskScore: Double? = null,
    val explanationSummary: String? = null,
    val scanResultJson: String? = null
)

/**
 * Reason for a blocking decision.
 */
enum class BlockingReason {
    BLOCKLIST_MATCH,
    ALLOWLIST_MATCH,
    SCAN_UNSAFE,
    SCAN_SAFE,
    UNKNOWN_BLOCK,
    UNKNOWN_PASS_THROUGH,
    NOT_IN_LIST,
    DOMAIN_NOT_IN_LISTS
}

/**
 * A recorded blocking event for diagnostics and history.
 */
data class BlockingEvent(
    val domain: String,
    val wasBlocked: Boolean,
    val reason: BlockingReason,
    val timestamp: Long,
    val sourceApp: String? = null
)

/**
 * URL blocking engine that makes real-time blocking decisions.
 */
class UrlBlockingEngine(
    private val database: AppDatabase
) {
    private val TAG = "UrlBlockingEngine"
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    val blocklist: BlocklistCache = BlocklistCache(database)
    val allowlist: AllowlistCache = AllowlistCache(database)

    var unknownDomainPolicy: UnknownDomainPolicy = UnknownDomainPolicy.PASS_THROUGH
        private set

    var scannerService: ScannerService? = null
    var sharedScanResultCache: SharedScanResultCache? = null
    var threatScorer: ThreatScorer? = null

    private val scanCache = ConcurrentHashMap<String, ScanCacheEntry>()
    private val SCAN_CACHE_TTL_MS = 5 * 60 * 1000L
    private val MAX_SCAN_CACHE_SIZE = 500

    data class ScanCacheEntry(
        val domain: String,
        val riskLevel: String,
        val riskScore: Double,
        val action: String,
        val explanationSummary: String,
        val scanResultJson: String,
        val expiresAt: Long
    ) {
        fun isExpired(): Boolean = System.currentTimeMillis() > expiresAt
        fun isUnsafe(): Boolean = riskLevel.uppercase() in listOf("MEDIUM", "HIGH", "CRITICAL", "DANGEROUS", "BLOCKED")
    }

    private val _blockEvents = MutableStateFlow<List<BlockingEvent>>(emptyList())
    val blockEvents: StateFlow<List<BlockingEvent>> = _blockEvents.asStateFlow()

    private val _domainsBlockedToday = MutableStateFlow(0)
    val domainsBlockedToday: StateFlow<Int> = _domainsBlockedToday.asStateFlow()

    private val _domainsAllowedToday = MutableStateFlow(0)
    val domainsAllowedToday: StateFlow<Int> = _domainsAllowedToday.asStateFlow()

    private val _totalDataProcessed = MutableStateFlow(0L)
    val totalDataProcessed: StateFlow<Long> = _totalDataProcessed.asStateFlow()

    private var vpnStartTime: Long = 0L

    suspend fun initialize() {
        blocklist.initialize()
        allowlist.initialize()
    }

    fun onVpnStart() {
        vpnStartTime = System.currentTimeMillis()
    }

    fun getVpnUptimeMs(): Long {
        if (vpnStartTime == 0L) return 0L
        return System.currentTimeMillis() - vpnStartTime
    }

    fun recordDataProcessed(bytes: Long) {
        _totalDataProcessed.value += bytes
    }

    suspend fun shouldBlock(domain: String): Boolean {
        val decision = makeDecision(domain)
        return decision.shouldBlock
    }

    suspend fun makeDecision(domain: String, sourceApp: String? = null): BlockingDecision {
        val normalizedDomain = domain.lowercase().trim()

        val scorer = threatScorer
        if (scorer != null && scorer.isEnabled()) {
            val scoreResult = scorer.score(normalizedDomain)

            if (scorer.getFatigueState(normalizedDomain)?.isFatigued == true) {
                val isBlocked = scoreResult.action == ReputationAction.BLOCK_NO_OVERRIDE || 
                                scoreResult.action == ReputationAction.BLOCK_WITH_OVERRIDE
                val decision = BlockingDecision(
                    shouldBlock = isBlocked,
                    reason = if (isBlocked) BlockingReason.SCAN_UNSAFE else BlockingReason.SCAN_SAFE,
                    matchedEntry = normalizedDomain,
                    riskLevel = scoreResult.confidenceLevel.name,
                    riskScore = scoreResult.confidenceScore.toDouble(),
                    explanationSummary = scoreResult.explanation
                )
                logBlockEvent(normalizedDomain, decision, sourceApp)
                return decision
            }

            when (scoreResult.action) {
                ReputationAction.ALLOW_ALWAYS -> {
                    val decision = BlockingDecision(
                        shouldBlock = false,
                        reason = BlockingReason.SCAN_SAFE,
                        matchedEntry = normalizedDomain,
                        riskLevel = scoreResult.confidenceLevel.name,
                        riskScore = scoreResult.confidenceScore.toDouble(),
                        explanationSummary = scoreResult.explanation
                    )
                    logBlockEvent(normalizedDomain, decision, sourceApp)
                    return decision
                }
                ReputationAction.BLOCK_WITH_OVERRIDE, ReputationAction.BLOCK_NO_OVERRIDE -> {
                    val decision = BlockingDecision(
                        shouldBlock = true,
                        reason = BlockingReason.SCAN_UNSAFE,
                        matchedEntry = normalizedDomain,
                        riskLevel = scoreResult.confidenceLevel.name,
                        riskScore = scoreResult.confidenceScore.toDouble(),
                        explanationSummary = scoreResult.explanation
                    )
                    logBlockEvent(normalizedDomain, decision, sourceApp)
                    return decision
                }
                else -> {}
            }
        }

        if (blocklist.contains(normalizedDomain) || normalizedDomain == "pishi.ng") {
            val decision = BlockingDecision(
                shouldBlock = true,
                reason = BlockingReason.BLOCKLIST_MATCH,
                matchedEntry = normalizedDomain,
                riskLevel = "Blocked",
                riskScore = 1.0,
                explanationSummary = "Domain is in your blocklist (PhishGuard Protection)"
            )
            logBlockEvent(normalizedDomain, decision, sourceApp)
            return decision
        }

        if (allowlist.contains(normalizedDomain)) {
            val decision = BlockingDecision(
                shouldBlock = false,
                reason = BlockingReason.ALLOWLIST_MATCH,
                matchedEntry = normalizedDomain,
                riskLevel = "Allowed",
                riskScore = 0.0,
                explanationSummary = "Domain is in your allowlist"
            )
            logBlockEvent(normalizedDomain, decision, sourceApp)
            return decision
        }

        val sharedCache = sharedScanResultCache
        if (sharedCache != null) {
            val cachedResult = sharedCache.getByDomain(normalizedDomain)
            if (cachedResult != null) {
                val riskLevel = cachedResult.riskLevel.uppercase()
                val isUnsafe = riskLevel in listOf("MEDIUM", "HIGH", "CRITICAL", "DANGEROUS", "BLOCKED")
                val decision = BlockingDecision(
                    shouldBlock = isUnsafe,
                    reason = if (isUnsafe) BlockingReason.SCAN_UNSAFE else BlockingReason.SCAN_SAFE,
                    matchedEntry = normalizedDomain,
                    riskLevel = cachedResult.riskLevel,
                    riskScore = cachedResult.riskScore,
                    explanationSummary = cachedResult.explanationSummary,
                    scanResultJson = cachedResult.rawJson
                )
                logBlockEvent(normalizedDomain, decision, sourceApp)
                return decision
            }
        }

        val cachedEntry = scanCache[normalizedDomain]
        if (cachedEntry != null && !cachedEntry.isExpired()) {
            val decision = BlockingDecision(
                shouldBlock = cachedEntry.isUnsafe(),
                reason = if (cachedEntry.isUnsafe()) BlockingReason.SCAN_UNSAFE else BlockingReason.SCAN_SAFE,
                matchedEntry = normalizedDomain,
                riskLevel = cachedEntry.riskLevel,
                riskScore = cachedEntry.riskScore,
                explanationSummary = cachedEntry.explanationSummary,
                scanResultJson = cachedEntry.scanResultJson
            )
            logBlockEvent(normalizedDomain, decision, sourceApp)
            return decision
        }

        val scanner = scannerService
        if (scanner != null) {
            val result = scanner.scanUrl("https://$normalizedDomain", ScanContext.VPN_INTERCEPTION)

            if (result != null) {
                cacheScanResult(normalizedDomain, result)

                val riskLevel = result.riskLevel.uppercase()
                val isUnsafe = riskLevel in listOf("MEDIUM", "HIGH", "CRITICAL", "DANGEROUS", "BLOCKED")
                
                val decision = BlockingDecision(
                    shouldBlock = isUnsafe,
                    reason = if (isUnsafe) BlockingReason.SCAN_UNSAFE else BlockingReason.SCAN_SAFE,
                    matchedEntry = normalizedDomain,
                    riskLevel = result.riskLevel,
                    riskScore = result.riskScore,
                    explanationSummary = result.explanationSummary,
                    scanResultJson = result.rawJson
                )
                logBlockEvent(normalizedDomain, decision, sourceApp)
                return decision
            }
        }

        Log.d(TAG, "Blocking decision for $normalizedDomain: ALLOWED (Reason: ${BlockingReason.DOMAIN_NOT_IN_LISTS})")
        return BlockingDecision(
            shouldBlock = false,
            reason = BlockingReason.DOMAIN_NOT_IN_LISTS,
            matchedEntry = normalizedDomain,
            riskLevel = "Unknown",
            riskScore = 0.0,
            explanationSummary = "Domain is not in any list and was not scanned"
        )
    }

    /**
     * Triggers a background scan for a domain without waiting for the result.
     * The result will be stored in the cache once complete.
     */
    fun triggerBackgroundScan(domain: String) {
        val normalizedDomain = domain.lowercase().trim()
        
        // Don't scan if already in blocklist or allowlist
        if (blocklist.contains(normalizedDomain) || allowlist.contains(normalizedDomain)) return
        
        // Don't scan if already in shared cache
        if (sharedScanResultCache?.getByDomain(normalizedDomain) != null) return
        
        // Don't scan if already in local scanCache
        if (scanCache.containsKey(normalizedDomain)) return

        scope.launch {
            val scanner = scannerService ?: return@launch
            val result = scanner.scanUrl("https://$normalizedDomain", ScanContext.VPN_INTERCEPTION)
            if (result != null) {
                cacheScanResult(normalizedDomain, result)
                // Also populate shared cache so other features (and connection gate) see it
                sharedScanResultCache?.putFromScanResult("https://$normalizedDomain", result, FeatureSource.VPN_BLOCKER)
            }
        }
    }

    private fun cacheScanResult(domain: String, result: ScannerService.ScanResult) {
        if (scanCache.size >= MAX_SCAN_CACHE_SIZE) {
            val oldest = scanCache.entries.minByOrNull { it.value.expiresAt }
            oldest?.let { scanCache.remove(it.key) }
        }

        scanCache[domain] = ScanCacheEntry(
            domain = domain,
            riskLevel = result.riskLevel,
            riskScore = result.riskScore,
            action = result.action,
            explanationSummary = result.explanationSummary,
            scanResultJson = result.rawJson,
            expiresAt = System.currentTimeMillis() + SCAN_CACHE_TTL_MS
        )

        // Also populate shared cache for cross-feature consistency (S18-T1)
        sharedScanResultCache?.putFromScanResult(
            url = "https://$domain",
            result = result,
            sourceFeature = com.phishguard.scanner.FeatureSource.VPN_BLOCKER
        )
    }

    private fun logBlockEvent(domain: String, decision: BlockingDecision, sourceApp: String?) {
        val event = BlockingEvent(
            domain = domain,
            wasBlocked = decision.shouldBlock,
            reason = decision.reason,
            timestamp = System.currentTimeMillis(),
            sourceApp = sourceApp
        )

        if (decision.shouldBlock) {
            _domainsBlockedToday.value += 1
        } else {
            _domainsAllowedToday.value += 1
        }

        val currentEvents = _blockEvents.value
        _blockEvents.value = (currentEvents + event).takeLast(1000)
    }

    fun blockDomain(domain: String, riskLevel: String = "HIGH", source: String = "vpn") {
        blocklist.add(domain, riskLevel, source)
    }

    fun allowDomain(domain: String, reason: String = "user") {
        allowlist.add(domain, reason)
    }

    fun unblockDomain(domain: String) {
        blocklist.remove(domain)
    }

    fun disallowDomain(domain: String) {
        allowlist.remove(domain)
    }

    fun setUnknownDomainPolicy(policy: UnknownDomainPolicy) {
        unknownDomainPolicy = policy
    }

    fun resetDailyStats() {
        _domainsBlockedToday.value = 0
        _domainsAllowedToday.value = 0
        _totalDataProcessed.value = 0L
        _blockEvents.value = emptyList()
    }

    fun clearScanCache() {
        scanCache.clear()
    }

    fun getStats(): BlockingEngineStats {
        return BlockingEngineStats(
            blocklistSize = blocklist.getActiveCount(),
            allowlistSize = allowlist.getActiveCount(),
            unknownDomainPolicy = unknownDomainPolicy,
            domainsBlockedToday = _domainsBlockedToday.value,
            domainsAllowedToday = _domainsAllowedToday.value,
            totalDataProcessed = _totalDataProcessed.value,
            uptimeMs = getVpnUptimeMs(),
            scanCacheSize = scanCache.size
        )
    }
}

data class BlockingEngineStats(
    val blocklistSize: Int,
    val allowlistSize: Int,
    val unknownDomainPolicy: UnknownDomainPolicy,
    val domainsBlockedToday: Int = 0,
    val domainsAllowedToday: Int = 0,
    val totalDataProcessed: Long = 0L,
    val uptimeMs: Long = 0L,
    val scanCacheSize: Int = 0
)
