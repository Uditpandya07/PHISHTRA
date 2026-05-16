package com.phishguard.vpn

import com.phishguard.scanner.SharedScanResultCache
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withTimeoutOrNull

/**
 * Authoritative SYN-stage connection gate for PhishGuard VPN.
 * Holds TCP SYN packets or DNS resolutions until a local cache verdict
 * or async lookup completes.
 */
class PendingConnectionGate(
    private val scanResultCache: SharedScanResultCache,
    private val urlBlockingEngine: UrlBlockingEngine? = null
) {

    /**
     * Suspending function that holds a domain until a verdict is reached.
     * Returns true if the domain should be blocked, false if it should be allowed.
     */
    suspend fun waitForVerdict(domain: String, timeoutMs: Long = 3000L): Boolean {
        val normalizedDomain = domain.lowercase().trim()
        
        // 1. Immediate local cache lookup (authoritative)
        val cached = scanResultCache.getByDomain(normalizedDomain)
        if (cached != null) {
            return isThreat(cached.riskLevel)
        }

        // 2. Trigger scan if engine is available
        urlBlockingEngine?.triggerBackgroundScan(normalizedDomain)

        // 3. If not in cache, we wait (hold queue) up to timeoutMs
        val result = withTimeoutOrNull(timeoutMs) {
            var currentCache = scanResultCache.getByDomain(normalizedDomain)
            if (currentCache != null) return@withTimeoutOrNull isThreat(currentCache.riskLevel)
            
            // Collect events and check if our domain was updated
            scanResultCache.scanResultEvents.first { updatedDomain ->
                updatedDomain == normalizedDomain || updatedDomain.endsWith(".$normalizedDomain")
            }
            
            // Re-fetch now that we know it was updated
            currentCache = scanResultCache.getByDomain(normalizedDomain)
            currentCache?.let { isThreat(it.riskLevel) } ?: false
        }
        
        return result ?: true // Fail-Closed Policy
    }

    /**
     * Non-suspending check for immediate decision.
     * Triggers a scan if missing.
     */
    fun checkVerdictImmediately(domain: String): Boolean? {
        val normalizedDomain = domain.lowercase().trim()
        val cached = scanResultCache.getByDomain(normalizedDomain)
        if (cached != null) {
            return isThreat(cached.riskLevel)
        }
        urlBlockingEngine?.triggerBackgroundScan(normalizedDomain)
        return null
    }

    private fun isThreat(riskLevel: String): Boolean {
        return riskLevel.uppercase() in listOf("MEDIUM", "HIGH", "CRITICAL", "DANGEROUS", "BLOCKED")
    }
}
