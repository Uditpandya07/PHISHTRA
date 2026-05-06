/**
 * Shared scan result cache for proactive features.
 *
 * AGENT_ANDROID — Sprint 18: Cross-feature integration and conflict resolution (S18-T1)
 *
 * Provides a shared in-memory cache of scan results that all proactive features
 * (Accessibility Service, notification listener, VPN blocker, clipboard monitor)
 * use to avoid duplicate scanning of the same URL.
 *
 * # Design
 *
 * - Single source of truth for scan results across all proactive features.
 * - URLs are deduplicated: same URL scanned only once regardless of which
 *   feature detected it first.
 * - Results are cached with a configurable TTL (default: 5 minutes).
 * - Cache is in-memory only — no persistence to disk.
 * - Thread-safe using ConcurrentHashMap.
 *
 * # Privacy
 *
 * - Only scan result metadata (risk level, domain, explanation) is cached.
 * - Raw URLs are stored temporarily for deduplication and cleared on expiry.
 * - No notification content, screen content, or clipboard content is cached.
 */
package com.phishguard.scanner

import com.phishguard.data.AppDatabase
import com.phishguard.data.entity.SettingsEntity
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.util.concurrent.ConcurrentHashMap

/**
 * A cached scan result entry.
 */
data class CachedScanResult(
    /** The normalized URL that was scanned. */
    val url: String,
    /** The domain extracted from the URL. */
    val domain: String,
    /** The risk level (SAFE, LOW, MEDIUM, HIGH, CRITICAL). */
    val riskLevel: String,
    /** The risk score (0.0 to 1.0). */
    val riskScore: Double,
    /** The action taken (Allow, Block, Warn). */
    val action: String,
    /** Explanation summary (1-2 lines). */
    val explanationSummary: String,
    /** Matched signals list. */
    val matchedSignals: List<String>,
    /** The feature that first detected this URL. */
    val sourceFeature: String,
    /** Timestamp when the scan was performed (epoch millis). */
    val scannedAt: Long,
    /** When this cache entry expires (epoch millis). */
    val expiresAt: Long,
    /** The raw JSON result from the scanner. */
    val rawJson: String
)

/**
 * Source feature identifiers for tracking which feature detected a URL.
 */
object FeatureSource {
    const val ACCESSIBILITY_SERVICE = "accessibility_service"
    const val NOTIFICATION_LISTENER = "notification_listener"
    const val VPN_BLOCKER = "vpn_blocker"
    const val CLIPBOARD_MONITOR = "clipboard_monitor"
    const val SHARE_TARGET = "share_target"
    const val QR_SCANNER = "qr_scanner"
    const val MANUAL_SCANNER = "manual_scanner"

    fun label(source: String): String = when (source) {
        ACCESSIBILITY_SERVICE -> "Screen Monitoring"
        NOTIFICATION_LISTENER -> "Notification Protection"
        VPN_BLOCKER -> "URL Blocker"
        CLIPBOARD_MONITOR -> "Clipboard Monitoring"
        SHARE_TARGET -> "Share Target"
        QR_SCANNER -> "QR Scanner"
        MANUAL_SCANNER -> "Manual Scanner"
        else -> "Unknown"
    }
}

/**
 * Shared in-memory cache of scan results for proactive features.
 *
 * All proactive features use this cache to share scan results and avoid
 * duplicate scanning of the same URL.
 */
class SharedScanResultCache(
    private val database: AppDatabase
) {
    private val TAG = "SharedScanResultCache"
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    // URL (normalized) -> CachedScanResult
    private val cache = ConcurrentHashMap<String, CachedScanResult>()

    // Domain -> Set of URLs for quick domain lookup
    private val domainIndex = ConcurrentHashMap<String, MutableSet<String>>()

    // Feature source -> Set of URLs tracked by that feature
    private val featureIndex = ConcurrentHashMap<String, MutableSet<String>>()

    private val _size = MutableStateFlow(0)
    val size: StateFlow<Int> = _size.asStateFlow()

    // Cache hit/miss statistics
    private val _cacheHits = MutableStateFlow(0)
    val cacheHits: StateFlow<Int> = _cacheHits.asStateFlow()

    private val _cacheMisses = MutableStateFlow(0)
    val cacheMisses: StateFlow<Int> = _cacheMisses.asStateFlow()

    // Default TTL: 5 minutes
    private var defaultTtlMs: Long = 5 * 60 * 1000L

    /**
     * Initialize the cache with settings from the database.
     */
    suspend fun initialize() {
        try {
            val ttlMinutes = database.settingsDao().getInt(
                SettingsEntity.KEY_SHARED_CACHE_TTL_MINUTES,
                5
            )
            defaultTtlMs = ttlMinutes * 60 * 1000L
        } catch (e: Exception) {
            // Use default
        }
    }

    /**
     * Get a cached scan result for a URL.
     *
     * @param url The normalized URL to look up.
     * @return The cached result, or null if not found or expired.
     */
    fun get(url: String): CachedScanResult? {
        val normalizedUrl = url.lowercase().trim()
        val entry = cache[normalizedUrl]

        if (entry != null) {
            if (entry.expiresAt > System.currentTimeMillis()) {
                _cacheHits.value += 1
                return entry
            }
            // Expired — remove
            remove(normalizedUrl)
        }

        _cacheMisses.value += 1
        return null
    }

    /**
     * Get a cached scan result by domain.
     *
     * @param domain The domain to look up.
     * @return The cached result for the first matching URL, or null.
     */
    fun getByDomain(domain: String): CachedScanResult? {
        val normalizedDomain = domain.lowercase().trim()
        val urls = domainIndex[normalizedDomain] ?: return null

        for (url in urls) {
            val entry = cache[url]
            if (entry != null && entry.expiresAt > System.currentTimeMillis()) {
                _cacheHits.value += 1
                return entry
            }
        }

        _cacheMisses.value += 1
        return null
    }

    /**
     * Store a scan result in the cache.
     *
     * @param url The normalized URL that was scanned.
     * @param domain The domain extracted from the URL.
     * @param riskLevel The risk level.
     * @param riskScore The risk score.
     * @param action The action taken.
     * @param explanationSummary Explanation summary.
     * @param matchedSignals Matched signals list.
     * @param sourceFeature The feature that detected this URL.
     * @param rawJson The raw JSON result.
     * @param ttlMs Optional custom TTL.
     */
    fun put(
        url: String,
        domain: String,
        riskLevel: String,
        riskScore: Double,
        action: String,
        explanationSummary: String,
        matchedSignals: List<String>,
        sourceFeature: String,
        rawJson: String,
        ttlMs: Long = defaultTtlMs
    ) {
        val normalizedUrl = url.lowercase().trim()
        val normalizedDomain = domain.lowercase().trim()
        val now = System.currentTimeMillis()

        val entry = CachedScanResult(
            url = normalizedUrl,
            domain = normalizedDomain,
            riskLevel = riskLevel,
            riskScore = riskScore,
            action = action,
            explanationSummary = explanationSummary,
            matchedSignals = matchedSignals,
            sourceFeature = sourceFeature,
            scannedAt = now,
            expiresAt = now + ttlMs,
            rawJson = rawJson
        )

        cache[normalizedUrl] = entry

        // Update domain index
        domainIndex.getOrPut(normalizedDomain) { mutableSetOf() }.add(normalizedUrl)

        // Update feature index
        featureIndex.getOrPut(sourceFeature) { mutableSetOf() }.add(normalizedUrl)

        _size.value = cache.size
    }

    /**
     * Store a scan result from a ScannerService.ScanResult.
     *
     * @param url The URL that was scanned.
     * @param result The scan result from ScannerService.
     * @param sourceFeature The feature that detected this URL.
     */
    fun putFromScanResult(
        url: String,
        result: ScannerService.ScanResult,
        sourceFeature: String
    ) {
        put(
            url = url,
            domain = result.domain,
            riskLevel = result.riskLevel,
            riskScore = result.riskScore,
            action = result.action,
            explanationSummary = result.explanationSummary,
            matchedSignals = result.matchedSignals,
            sourceFeature = sourceFeature,
            rawJson = result.rawJson
        )
    }

    /**
     * Check if a URL is in the cache and not expired.
     *
     * @param url The URL to check.
     * @return True if the URL is cached and valid.
     */
    fun contains(url: String): Boolean {
        val normalizedUrl = url.lowercase().trim()
        val entry = cache[normalizedUrl]
        return entry != null && entry.expiresAt > System.currentTimeMillis()
    }

    /**
     * Check if a domain has any cached results.
     *
     * @param domain The domain to check.
     * @return True if the domain has cached results.
     */
    fun containsDomain(domain: String): Boolean {
        val normalizedDomain = domain.lowercase().trim()
        return domainIndex.containsKey(normalizedDomain)
    }

    /**
     * Remove a URL from the cache.
     */
    fun remove(url: String) {
        val normalizedUrl = url.lowercase().trim()
        val entry = cache.remove(normalizedUrl)

        if (entry != null) {
            // Remove from domain index
            val domainUrls = domainIndex[entry.domain]
            domainUrls?.remove(normalizedUrl)
            if (domainUrls?.isEmpty() == true) {
                domainIndex.remove(entry.domain)
            }

            // Remove from feature index
            val featureUrls = featureIndex[entry.sourceFeature]
            featureUrls?.remove(normalizedUrl)
            if (featureUrls?.isEmpty() == true) {
                featureIndex.remove(entry.sourceFeature)
            }

            _size.value = cache.size
        }
    }

    /**
     * Clear all entries from the cache.
     */
    fun clear() {
        cache.clear()
        domainIndex.clear()
        featureIndex.clear()
        _size.value = 0
        _cacheHits.value = 0
        _cacheMisses.value = 0
    }

    /**
     * Clean up expired entries.
     */
    fun cleanup() {
        val now = System.currentTimeMillis()
        val expired = cache.filter { it.value.expiresAt <= now }
        for ((url, _) in expired) {
            remove(url)
        }
    }

    /**
     * Get all cached results for a specific feature source.
     *
     * @param sourceFeature The feature source to filter by.
     * @return List of cached results from that feature.
     */
    fun getByFeature(sourceFeature: String): List<CachedScanResult> {
        val urls = featureIndex[sourceFeature] ?: return emptyList()
        val now = System.currentTimeMillis()
        return urls.mapNotNull { url ->
            val entry = cache[url]
            if (entry != null && entry.expiresAt > now) entry else null
        }
    }

    /**
     * Get all valid (non-expired) entries in the cache.
     */
    fun getAllEntries(): List<CachedScanResult> {
        val now = System.currentTimeMillis()
        return cache.values.filter { it.expiresAt > now }
    }

    /**
     * Get the number of valid entries.
     */
    fun getActiveCount(): Int {
        val now = System.currentTimeMillis()
        return cache.values.count { it.expiresAt > now }
    }

    /**
     * Get cache statistics.
     */
    fun getStats(): CacheStats {
        return CacheStats(
            activeEntries = getActiveCount(),
            totalEntries = cache.size,
            cacheHits = _cacheHits.value,
            cacheMisses = _cacheMisses.value,
            hitRate = if (_cacheHits.value + _cacheMisses.value > 0) {
                _cacheHits.value.toDouble() / (_cacheHits.value + _cacheMisses.value).toDouble()
            } else {
                0.0
            },
            featuresTracked = featureIndex.size,
            domainsTracked = domainIndex.size
        )
    }

    /**
     * Update the default TTL.
     */
    fun setDefaultTtlMs(ttlMs: Long) {
        defaultTtlMs = ttlMs
    }
}

/**
 * Statistics about the shared cache.
 */
data class CacheStats(
    val activeEntries: Int,
    val totalEntries: Int,
    val cacheHits: Int,
    val cacheMisses: Int,
    val hitRate: Double,
    val featuresTracked: Int,
    val domainsTracked: Int
)
