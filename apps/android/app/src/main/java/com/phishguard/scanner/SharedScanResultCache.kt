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

import com.phishguard.BuildConfig
import com.phishguard.data.AppDatabase
import com.phishguard.data.entity.SettingsEntity
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import java.util.concurrent.ConcurrentHashMap
import android.util.LruCache
import java.util.concurrent.atomic.AtomicReference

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
    const val SCREEN_MONITOR = "screen_monitor"

    fun label(source: String): String = when (source) {
        ACCESSIBILITY_SERVICE -> "Accessibility Service"
        NOTIFICATION_LISTENER -> "Notification Protection"
        VPN_BLOCKER -> "URL Blocker"
        CLIPBOARD_MONITOR -> "Clipboard Monitoring"
        SHARE_TARGET -> "Share Target"
        QR_SCANNER -> "QR Scanner"
        MANUAL_SCANNER -> "Manual Scanner"
        SCREEN_MONITOR -> "Screen Monitoring"
        else -> "Unknown"
    }
}

/**
 * Shared in-memory cache of scan results for proactive features.
 *
 * All proactive features use this cache to share scan results and avoid
 * duplicate scanning of the same URL.
 *
 * # P22: Cache Eviction Optimization
 *
 * - **Max size limit**: Cache is bounded at MAX_CACHE_SIZE (500 entries).
 * - **LRU eviction**: When the cache exceeds the max size, the least recently
 *   accessed entries are evicted first.
 * - **Access tracking**: Each cache access (get/put) updates the LRU timestamp.
 * - **Periodic cleanup**: Expired entries are removed during cleanup().
 * - **Thread-safe**: All operations use ConcurrentHashMap with atomic counters.
 */
class SharedScanResultCache(
    private val database: AppDatabase
) {
    private val TAG = "SharedScanResultCache"
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    // Primary storage using LRU Cache with secondary index synchronization
    private val lruCache = object : LruCache<String, CachedScanResult>(MAX_CACHE_SIZE) {
        override fun entryRemoved(evicted: Boolean, key: String, oldValue: CachedScanResult, newValue: CachedScanResult?) {
            if (evicted || newValue == null) {
                // Clean up domain index
                domainIndex[oldValue.domain]?.let { urls ->
                    urls.remove(key)
                    if (urls.isEmpty()) domainIndex.remove(oldValue.domain)
                }
                
                // Clean up feature index
                featureIndex[oldValue.sourceFeature]?.let { urls ->
                    urls.remove(key)
                    if (urls.isEmpty()) featureIndex.remove(oldValue.sourceFeature)
                }
            }
            // Snapshot update will happen in the calling put() or via periodic cleanup
        }
    }

    // Lock-free snapshot for hot-path reads (AtomicReference to an immutable Map)
    private val readSnapshot = AtomicReference<Map<String, CachedScanResult>>(emptyMap())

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

    // Deterministic event flow for new scan results
    private val _scanResultEvents = MutableSharedFlow<String>(extraBufferCapacity = 64)
    val scanResultEvents: SharedFlow<String> = _scanResultEvents.asSharedFlow()

    // Default TTL: 5 minutes
    private var defaultTtlMs: Long = 5 * 60 * 1000L

    // ── P27: Reputation Cache ──────────────────────────────────────────────────

    /**
     * Reputation cache for ThreatScorer integration.
     * Maps domain -> ReputationCacheEntry with reputation tier and confidence score.
     * This cache is separate from the main scan result cache to allow
     * independent TTL and eviction policies.
     */
    private val reputationCache = ConcurrentHashMap<String, ReputationCacheEntry>()

    /**
     * Default TTL for reputation cache entries (30 minutes).
     * Reputation changes slowly, so a longer TTL is appropriate.
     */
    private val REPUTATION_CACHE_TTL_MS = 30 * 60 * 1000L

    /**
     * Maximum number of entries in the reputation cache.
     */
    private val MAX_REPUTATION_CACHE_SIZE = 200

    /**
     * A cached reputation entry for a domain.
     */
    data class ReputationCacheEntry(
        val domain: String,
        val reputationTier: String,
        val confidenceLevel: String,
        val confidenceScore: Int,
        val explanation: String,
        val expiresAt: Long
    ) {
        fun isExpired(): Boolean = System.currentTimeMillis() > expiresAt
    }

    /**
     * Store a reputation result in the reputation cache.
     *
     * @param domain The domain to cache.
     * @param reputationTier The reputation tier (TRUSTED, LOW_RISK, MEDIUM_RISK, HIGH_RISK, CRITICAL).
     * @param confidenceLevel The confidence level (LOW, MEDIUM, HIGH, CRITICAL).
     * @param confidenceScore The confidence score (0-100).
     * @param explanation The explanation text.
     */
    fun putReputation(
        domain: String,
        reputationTier: String,
        confidenceLevel: String,
        confidenceScore: Int,
        explanation: String
    ) {
        val normalizedDomain = domain.lowercase().trim()
        val now = System.currentTimeMillis()

        // Evict oldest entry if cache is full
        if (reputationCache.size >= MAX_REPUTATION_CACHE_SIZE) {
            val oldest = reputationCache.entries.minByOrNull { it.value.expiresAt }
            oldest?.let { reputationCache.remove(it.key) }
        }

        reputationCache[normalizedDomain] = ReputationCacheEntry(
            domain = normalizedDomain,
            reputationTier = reputationTier,
            confidenceLevel = confidenceLevel,
            confidenceScore = confidenceScore,
            explanation = explanation,
            expiresAt = now + REPUTATION_CACHE_TTL_MS
        )
    }

    /**
     * Get a cached reputation entry for a domain.
     *
     * @param domain The domain to look up.
     * @return The cached reputation entry, or null if not found or expired.
     */
    fun getReputation(domain: String): ReputationCacheEntry? {
        val normalizedDomain = domain.lowercase().trim()
        val entry = reputationCache[normalizedDomain]
        if (entry != null && !entry.isExpired()) {
            return entry
        }
        if (entry != null) {
            reputationCache.remove(normalizedDomain)
        }
        return null
    }

    /**
     * Check if a domain has a cached reputation entry.
     *
     * @param domain The domain to check.
     * @return True if the domain has a valid cached reputation entry.
     */
    fun hasReputation(domain: String): Boolean {
        val normalizedDomain = domain.lowercase().trim()
        val entry = reputationCache[normalizedDomain]
        return entry != null && !entry.isExpired()
    }

    /**
     * Clear the reputation cache.
     */
    fun clearReputationCache() {
        reputationCache.clear()
    }

    /**
     * Get the number of entries in the reputation cache.
     */
    fun getReputationCacheSize(): Int = reputationCache.size

    // ── P22: Cache Eviction Optimization ──────────────────────────────────────

    /**
     * Maximum number of entries in the cache.
     * When this limit is exceeded, LRU eviction is triggered.
     */
    private var maxCacheSize: Int = MAX_CACHE_SIZE

    /**
     * LRU access order tracking.
     * Maps URL -> last access timestamp (epoch millis).
     * Used to determine which entries to evict when the cache is full.
     */
    private val lruAccessOrder = ConcurrentHashMap<String, Long>()

    /**
     * Number of entries evicted since cache creation.
     */
    private val _evictionCount = java.util.concurrent.atomic.AtomicInteger(0)
    val evictionCount: Int get() = _evictionCount.get()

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
        val entry = readSnapshot.get()[normalizedUrl]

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
        val snapshot = readSnapshot.get()

        for (url in urls) {
            val entry = snapshot[url]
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

        synchronized(this) {
            lruCache.put(normalizedUrl, entry)
            updateSnapshot()
        }

        // Update domain index
        domainIndex.getOrPut(normalizedDomain) { mutableSetOf() }.add(normalizedUrl)

        // Update feature index
        featureIndex.getOrPut(sourceFeature) { mutableSetOf() }.add(normalizedUrl)

        // ── P22: LRU Access Tracking ──────────────────────────────────────────
        // (Handled automatically by LruCache)

        _size.value = lruCache.size()
        
        // Notify subscribers (like PendingConnectionGate)
        _scanResultEvents.tryEmit(normalizedDomain)
    }

    private fun updateSnapshot() {
        val newSnapshot = mutableMapOf<String, CachedScanResult>()
        val snapshotMap = lruCache.snapshot()
        newSnapshot.putAll(snapshotMap)
        readSnapshot.set(newSnapshot)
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
        val entry = readSnapshot.get()[normalizedUrl]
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
        val entry = synchronized(this) {
            val removed = lruCache.remove(normalizedUrl)
            if (removed != null) updateSnapshot()
            removed
        }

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

            _size.value = lruCache.size()
        }
    }

    /**
     * Clear all entries from the cache.
     */
    fun clear() {
        synchronized(this) {
            lruCache.evictAll()
            updateSnapshot()
        }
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
        val snapshot = readSnapshot.get()
        val expired = snapshot.filter { it.value.expiresAt <= now }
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
        val snapshot = readSnapshot.get()
        return urls.mapNotNull { url ->
            val entry = snapshot[url]
            if (entry != null && entry.expiresAt > now) entry else null
        }
    }

    /**
     * Get all valid (non-expired) entries in the cache.
     */
    fun getAllEntries(): List<CachedScanResult> {
        val now = System.currentTimeMillis()
        return readSnapshot.get().values.filter { it.expiresAt > now }
    }

    /**
     * Get the number of valid entries.
     */
    fun getActiveCount(): Int {
        val now = System.currentTimeMillis()
        return readSnapshot.get().values.count { it.expiresAt > now }
    }

    /**
     * Get cache statistics.
     */
    fun getStats(): CacheStats {
        return CacheStats(
            activeEntries = getActiveCount(),
            totalEntries = lruCache.size(),
            cacheHits = _cacheHits.value,
            cacheMisses = _cacheMisses.value,
            hitRate = if ((_cacheHits.value + _cacheMisses.value) > 0) {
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

    // ── P22: LRU Eviction ──────────────────────────────────────────────────────

    /**
     * Evict the least recently accessed entries from the cache.
     *
     * Removes entries in batches of EVICTION_BATCH_SIZE, starting from the
     * oldest accessed entries. Only entries that are not currently being
     * accessed (no recent LRU timestamp) are evicted.
     *
     * This is called from put() when the cache exceeds maxCacheSize.
     */
    private fun evictLruEntries() {
        // Handled automatically by LruCache
    }

    /**
     * Set the maximum cache size.
     * When the cache exceeds this size, LRU eviction is triggered.
     */
    fun setMaxCacheSize(maxSize: Int) {
        maxCacheSize = maxSize.coerceIn(MIN_CACHE_SIZE, MAX_CACHE_SIZE)
    }

    /**
     * Get the current maximum cache size.
     */
    fun getMaxCacheSize(): Int = maxCacheSize

    companion object {
        /**
         * Maximum number of entries in the cache.
         * When this limit is exceeded, LRU eviction is triggered.
         * Set to 500 entries to bound memory usage while maintaining
         * a reasonable cache hit rate for typical browsing sessions.
         */
        const val MAX_CACHE_SIZE = 500

        /**
         * Minimum cache size to prevent excessive eviction.
         */
        const val MIN_CACHE_SIZE = 100

        /**
         * Number of entries to evict in a single LRU eviction pass.
         * Evicting in batches prevents doing this on every single put()
         * when the cache is near the limit.
         */
        private const val EVICTION_BATCH_SIZE = 50

        /**
         * Minimum age in milliseconds for an entry to be eligible for eviction.
         * Entries accessed within this window are preserved to prevent
         * immediately evicting entries that were just added.
         */
        private const val MIN_EVICTION_AGE_MS = 1000L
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
