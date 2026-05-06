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
 *
 * Blocking precedence:
 * 1. Blocklist check (highest priority)
 * 2. Allowlist check (bypass blocking)
 * 3. Shared scan result cache check (previously scanned domains)
 * 4. Real-time scanner check (unknown domains — scan on demand)
 * 5. Unknown domain policy (fallback)
 *
 * Privacy: Only domain names are checked. No user data, URLs, or
 * browsing history is stored beyond the blocklist/allowlist entries.
 * Scan results are cached temporarily in memory for performance.
 */
package com.phishguard.vpn

import android.util.Log
import com.phishguard.data.AppDatabase
import com.phishguard.scanner.ScannerService
import com.phishguard.scanner.SharedScanResultCache
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.runBlocking
import java.util.concurrent.ConcurrentHashMap

/**
 * Policy for handling domains that are not in the allowlist or blocklist.
 */
enum class UnknownDomainPolicy {
    /** Block domains that haven't been scanned yet (conservative). */
    BLOCK,
    /** Allow domains that haven't been scanned yet (permissive, default). */
    PASS_THROUGH
}

/**
 * Result of a blocking decision.
 */
data class BlockingDecision(
    /** Whether the domain should be blocked. */
    val shouldBlock: Boolean,
    /** The reason for the decision. */
    val reason: BlockingReason,
    /** The matched entry (if applicable). */
    val matchedEntry: String? = null,
    /** The risk level from scan result (if scanned). */
    val riskLevel: String? = null,
    /** The risk score from scan result (if scanned). */
    val riskScore: Double? = null,
    /** The explanation summary from scan result (if scanned). */
    val explanationSummary: String? = null,
    /** The raw scan result JSON (if scanned). */
    val scanResultJson: String? = null
)

/**
 * Reason for a blocking decision.
 */
enum class BlockingReason {
    /** Domain is in the blocklist. */
    BLOCKLIST_MATCH,
    /** Domain is in the allowlist (bypass). */
    ALLOWLIST_MATCH,
    /** Domain was scanned and found to be unsafe. */
    SCAN_UNSAFE,
    /** Domain was scanned and found to be safe. */
    SCAN_SAFE,
    /** Domain is unknown and policy is to block. */
    UNKNOWN_BLOCK,
    /** Domain is unknown and policy is to pass through. */
    UNKNOWN_PASS_THROUGH,
    /** Domain is not in any list and policy is to pass through. */
    NOT_IN_LIST
}

/**
 * A recorded blocking event for diagnostics and history.
 */
data class BlockingEvent(
    /** The domain that was checked. */
    val domain: String,
    /** Whether the domain was blocked. */
    val wasBlocked: Boolean,
    /** The reason for the decision. */
    val reason: BlockingReason,
    /** Timestamp of the event (epoch millis). */
    val timestamp: Long,
    /** The source app package name (if available). */
    val sourceApp: String? = null
)

/**
 * URL blocking engine that makes real-time blocking decisions.
 *
 * The engine maintains in-memory caches of the blocklist and allowlist,
 * and checks domains against these caches for each DNS query or TLS
 * connection. For unknown domains, it performs a real-time scan via
 * the Rust scanner to determine if the domain is unsafe.
 *
 * The engine caches scan results in-memory to avoid repeated scanning
 * of the same domain within a short time window (default: 5 minutes).
 */
class UrlBlockingEngine(
    private val database: AppDatabase
) {
    private val TAG = "UrlBlockingEngine"
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    /** The blocklist cache. */
    val blocklist: BlocklistCache = BlocklistCache(database)

    /** The allowlist cache. */
    val allowlist: AllowlistCache = AllowlistCache(database)

    /** Policy for unknown domains. */
    var unknownDomainPolicy: UnknownDomainPolicy = UnknownDomainPolicy.PASS_THROUGH
        private set

    /**
     * Scanner service for real-time URL scanning.
     * Set by PhishGuardApp after initialization.
     */
    var scannerService: ScannerService? = null

    /**
     * Shared scan result cache for cross-feature result sharing.
     * Set by PhishGuardApp after initialization.
     */
    var sharedScanResultCache: SharedScanResultCache? = null

    /**
     * In-memory cache of scan results for domains that have been
     * scanned by the engine. Maps domain -> ScanCacheEntry.
     * This prevents repeated scanning of the same domain within
     * the TTL window.
     */
    private val scanCache = ConcurrentHashMap<String, ScanCacheEntry>()

    /**
     * Default TTL for scan cache entries (5 minutes).
     */
    private val SCAN_CACHE_TTL_MS = 5 * 60 * 1000L

    /**
     * Maximum number of entries in the scan cache.
     */
    private val MAX_SCAN_CACHE_SIZE = 500

    /**
     * A cached scan result for a domain.
     */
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

    // Block event log for diagnostics (in-memory only, max 1000 entries)
    private val _blockEvents = MutableStateFlow<List<BlockingEvent>>(emptyList())
    val blockEvents: StateFlow<List<BlockingEvent>> = _blockEvents.asStateFlow()

    // Blocked domains count for statistics
    private val _domainsBlockedToday = MutableStateFlow(0)
    val domainsBlockedToday: StateFlow<Int> = _domainsBlockedToday.asStateFlow()

    // Allowed domains count for statistics
    private val _domainsAllowedToday = MutableStateFlow(0)
    val domainsAllowedToday: StateFlow<Int> = _domainsAllowedToday.asStateFlow()

    // Total data processed (bytes)
    private val _totalDataProcessed = MutableStateFlow(0L)
    val totalDataProcessed: StateFlow<Long> = _totalDataProcessed.asStateFlow()

    // VPN uptime start (epoch millis)
    private var vpnStartTime: Long = 0L

    /**
     * Initialize the engine by loading caches from the database.
     */
    suspend fun initialize() {
        blocklist.initialize()
        allowlist.initialize()
    }

    /**
     * Record VPN start time for uptime tracking.
     */
    fun onVpnStart() {
        vpnStartTime = System.currentTimeMillis()
    }

    /**
     * Get VPN uptime in milliseconds.
     */
    fun getVpnUptimeMs(): Long {
        if (vpnStartTime == 0L) return 0L
        return System.currentTimeMillis() - vpnStartTime
    }

    /**
     * Record data processed (bytes).
     */
    fun recordDataProcessed(bytes: Long) {
        _totalDataProcessed.value += bytes
    }

    /**
     * Determine whether a domain should be blocked.
     *
     * Blocking precedence:
     * 1. Blocklist check (highest priority — blocklist overrides allowlist)
     * 2. Allowlist check (bypass blocking)
     * 3. Shared scan result cache check (previously scanned by other features)
     * 4. In-memory scan cache check (previously scanned by this engine)
     * 5. Real-time scanner check (scan unknown domains on demand)
     * 6. Unknown domain policy (fallback)
     *
     * @param domain The domain to check (e.g., "evil.example.com").
     * @return True if the domain should be blocked.
     */
    fun shouldBlock(domain: String): Boolean {
        val decision = makeDecision(domain)
        return decision.shouldBlock
    }

    /**
     * Make a blocking decision with full details.
     *
     * This method performs real-time scanning of unknown domains via the
     * Rust scanner. The scan is performed synchronously using runBlocking
     * to ensure the DNS response is generated before the browser times out.
     *
     * @param domain The domain to check.
     * @param sourceApp Optional source app package name.
     * @return A BlockingDecision with the result and reason.
     */
    fun makeDecision(domain: String, sourceApp: String? = null): BlockingDecision {
        val normalizedDomain = domain.lowercase().trim()

        // 1. Check blocklist first (highest priority)
        if (blocklist.contains(normalizedDomain)) {
            val decision = BlockingDecision(
                shouldBlock = true,
                reason = BlockingReason.BLOCKLIST_MATCH,
                matchedEntry = normalizedDomain,
                riskLevel = "Blocked",
                riskScore = 1.0,
                explanationSummary = "Domain is in your blocklist"
            )
            logBlockEvent(normalizedDomain, decision, sourceApp)
            return decision
        }

        // 2. Check allowlist (bypass blocking)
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

        // 3. Check shared scan result cache (cross-feature)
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

        // 4. Check in-memory scan cache (previously scanned by this engine)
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

        // 5. Real-time scanner check — scan unknown domains on demand
        val scanner = scannerService
        if (scanner != null) {
            try {
                // Perform the scan synchronously to ensure fast DNS response.
                // The scan is typically < 50ms for the Rust scanner.
                val scanResult = runBlocking {
                    scanner.scanUrl("https://$normalizedDomain", com.phishguard.scanner.ScanContext.BROWSER_CLICK)
                }

                if (scanResult != null) {
                    val riskLevel = scanResult.riskLevel.uppercase()
                    val isUnsafe = riskLevel in listOf("MEDIUM", "HIGH", "CRITICAL", "DANGEROUS", "BLOCKED")

                    // Cache the scan result
                    cacheScanResult(normalizedDomain, scanResult)

                    // Also share with the shared cache for cross-feature use
                    try {
                        sharedCache?.putFromScanResult(
                            url = "https://$normalizedDomain",
                            result = scanResult,
                            sourceFeature = com.phishguard.scanner.FeatureSource.VPN_BLOCKER
                        )
                    } catch (e: Exception) {
                        // Non-critical
                    }

                    // If unsafe, automatically add to blocklist for future queries
                    if (isUnsafe) {
                        blocklist.add(normalizedDomain, riskLevel, "vpn_scanner")
                        Log.i(TAG, "Auto-blocked unsafe domain: $normalizedDomain (risk: $riskLevel)")
                    }

                    val decision = BlockingDecision(
                        shouldBlock = isUnsafe,
                        reason = if (isUnsafe) BlockingReason.SCAN_UNSAFE else BlockingReason.SCAN_SAFE,
                        matchedEntry = normalizedDomain,
                        riskLevel = scanResult.riskLevel,
                        riskScore = scanResult.riskScore,
                        explanationSummary = scanResult.explanationSummary,
                        scanResultJson = scanResult.rawJson
                    )
                    logBlockEvent(normalizedDomain, decision, sourceApp)
                    return decision
                }
            } catch (e: Exception) {
                Log.w(TAG, "Real-time scan failed for $normalizedDomain: ${e.message}")
                // Fall through to unknown domain policy
            }
        }

        // 6. Unknown domain policy (fallback)
        val decision = when (unknownDomainPolicy) {
            UnknownDomainPolicy.BLOCK -> BlockingDecision(
                shouldBlock = true,
                reason = BlockingReason.UNKNOWN_BLOCK
            )
            UnknownDomainPolicy.PASS_THROUGH -> BlockingDecision(
                shouldBlock = false,
                reason = BlockingReason.UNKNOWN_PASS_THROUGH
            )
        }
        logBlockEvent(normalizedDomain, decision, sourceApp)
        return decision
    }

    /**
     * Cache a scan result in the in-memory scan cache.
     */
    private fun cacheScanResult(domain: String, result: ScannerService.ScanResult) {
        // Evict oldest entries if cache is full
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
    }

    /**
     * Log a blocking event for diagnostics.
     */
    private fun logBlockEvent(domain: String, decision: BlockingDecision, sourceApp: String?) {
        val event = BlockingEvent(
            domain = domain,
            wasBlocked = decision.shouldBlock,
            reason = decision.reason,
            timestamp = System.currentTimeMillis(),
            sourceApp = sourceApp
        )

        // Update statistics
        if (decision.shouldBlock) {
            _domainsBlockedToday.value += 1
        } else {
            _domainsAllowedToday.value += 1
        }

        // Add to event log (keep max 1000 entries)
        val currentEvents = _blockEvents.value
        _blockEvents.value = (currentEvents + event).takeLast(1000)
    }

    /**
     * Block a domain immediately.
     *
     * @param domain The domain to block.
     * @param riskLevel The risk level that caused the block.
     * @param source The source of the block.
     */
    fun blockDomain(
        domain: String,
        riskLevel: String = "HIGH",
        source: String = "vpn"
    ) {
        blocklist.add(domain, riskLevel, source)
    }

    /**
     * Allow a domain immediately (add to allowlist).
     *
     * @param domain The domain to allow.
     * @param reason The reason for allowing.
     */
    fun allowDomain(domain: String, reason: String = "user") {
        allowlist.add(domain, reason)
    }

    /**
     * Remove a domain from the blocklist.
     *
     * @param domain The domain to unblock.
     */
    fun unblockDomain(domain: String) {
        blocklist.remove(domain)
    }

    /**
     * Remove a domain from the allowlist.
     *
     * @param domain The domain to remove from allowlist.
     */
    fun disallowDomain(domain: String) {
        allowlist.remove(domain)
    }

    /**
     * Set the policy for unknown domains.
     *
     * @param policy The policy to use.
     */
    fun setUnknownDomainPolicy(policy: UnknownDomainPolicy) {
        unknownDomainPolicy = policy
    }

    /**
     * Reset daily statistics (called on VPN start).
     */
    fun resetDailyStats() {
        _domainsBlockedToday.value = 0
        _domainsAllowedToday.value = 0
        _totalDataProcessed.value = 0L
        _blockEvents.value = emptyList()
    }

    /**
     * Clear the in-memory scan cache.
     */
    fun clearScanCache() {
        scanCache.clear()
    }

    /**
     * Get statistics about the blocking engine state.
     */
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

/**
 * Statistics about the blocking engine.
 */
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
