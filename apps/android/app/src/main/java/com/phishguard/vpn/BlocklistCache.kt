/**
 * In-memory blocklist cache for PhishGuard VPN service.
 *
 * AGENT_ANDROID — Sprint 17: Local VPN/DNS URL Blocker (S17-T2)
 *
 * Maintains an in-memory cache of blocked domains with TTL-based expiry.
 * The cache is synchronized with the Room database for persistence.
 *
 * Privacy: Only domain names are cached. No user data, URLs, or
 * browsing history is stored.
 */
package com.phishguard.vpn

import com.phishguard.data.AppDatabase
import com.phishguard.data.entity.AllowBlockEntity
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/**
 * A cached blocklist entry.
 */
data class BlocklistEntry(
    /** The blocked domain (e.g., "evil.example.com"). */
    val domain: String,
    /** When this entry was added (epoch millis). */
    val addedAt: Long,
    /** When this entry expires (epoch millis). */
    val expiresAt: Long,
    /** The risk level that caused the block. */
    val riskLevel: String,
    /** Optional source (e.g., "scan", "user", "sync"). */
    val source: String = "scan"
)

/**
 * In-memory cache for the blocklist with TTL-based expiry.
 *
 * The cache is loaded from the Room database on initialization
 * and updated in real-time as new scan results arrive.
 */
class BlocklistCache(
    private val database: AppDatabase,
    private val defaultTtlMs: Long = 30 * 24 * 60 * 60 * 1000L // 30 days
) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    // Domain -> BlocklistEntry mapping
    private val cache = mutableMapOf<String, BlocklistEntry>()

    // Subdomain index: parent domain -> set of subdomains
    private val subdomainIndex = mutableMapOf<String, MutableSet<String>>()

    private val _size = MutableStateFlow(0)
    val size: StateFlow<Int> = _size.asStateFlow()

    /**
     * Initialize the cache from the database.
     */
    suspend fun initialize() {
        try {
            val entries = database.allowBlockDao().getAll()
            val now = System.currentTimeMillis()

            for (entry in entries) {
                if (entry.isBlocked) {
                    // Blocklist entries use default TTL from addedAt
                    val expiresAt = entry.addedAt + defaultTtlMs
                    if (expiresAt > now) {
                        cache[entry.domain] = BlocklistEntry(
                            domain = entry.domain,
                            addedAt = entry.addedAt,
                            expiresAt = expiresAt,
                            riskLevel = entry.reason ?: "HIGH",
                            source = "database"
                        )
                        indexSubdomain(entry.domain)
                    } else {
                        // Remove expired entries
                        database.allowBlockDao().delete(entry)
                    }
                }
            }

            _size.value = cache.size
        } catch (e: Exception) {
            // Database error — start with empty cache
        }
    }

    /**
     * Check if a domain is in the blocklist.
     * Also checks parent domains (blocking example.com also blocks sub.example.com).
     *
     * @param domain The domain to check (e.g., "sub.evil.example.com").
     * @return True if the domain or any parent domain is blocked.
     */
    fun contains(domain: String): Boolean {
        val now = System.currentTimeMillis()

        // Check exact match
        val exact = cache[domain]
        if (exact != null) {
            if (exact.expiresAt > now) {
                return true
            }
            // Expired — remove
            remove(domain)
            return false
        }

        // Check parent domains
        val labels = domain.split(".")
        for (i in 1 until labels.size - 1) {
            val parentDomain = labels.drop(i).joinToString(".")
            val parent = cache[parentDomain]
            if (parent != null) {
                if (parent.expiresAt > now) {
                    return true
                }
                // Expired — remove
                remove(parentDomain)
            }
        }

        return false
    }

    /**
     * Add a domain to the blocklist.
     *
     * @param domain The domain to block.
     * @param riskLevel The risk level that caused the block.
     * @param source The source of the block entry.
     * @param ttlMs Optional custom TTL.
     */
    fun add(
        domain: String,
        riskLevel: String = "HIGH",
        source: String = "scan",
        ttlMs: Long = defaultTtlMs
    ) {
        val now = System.currentTimeMillis()
        val normalizedDomain = domain.lowercase()
        val entry = BlocklistEntry(
            domain = normalizedDomain,
            addedAt = now,
            expiresAt = now + ttlMs,
            riskLevel = riskLevel,
            source = source
        )

        cache[normalizedDomain] = entry
        indexSubdomain(normalizedDomain)
        _size.value = cache.size

        // Persist to database using AllowBlockEntity
        scope.launch {
            try {
                database.allowBlockDao().insert(
                    AllowBlockEntity(
                        domain = normalizedDomain,
                        isBlocked = true,
                        reason = riskLevel,
                        addedAt = now
                    )
                )
            } catch (e: Exception) {
                // Ignore database errors
            }
        }
    }

    /**
     * Remove a domain from the blocklist.
     */
    fun remove(domain: String) {
        val normalizedDomain = domain.lowercase()
        cache.remove(normalizedDomain)

        // Remove from subdomain index
        val labels = normalizedDomain.split(".")
        for (i in 1 until labels.size) {
            val parentDomain = labels.drop(i).joinToString(".")
            subdomainIndex[parentDomain]?.remove(normalizedDomain)
            if (subdomainIndex[parentDomain]?.isEmpty() == true) {
                subdomainIndex.remove(parentDomain)
            }
        }

        _size.value = cache.size

        // Remove from database
        scope.launch {
            try {
                val existing = database.allowBlockDao().getByDomain(normalizedDomain)
                if (existing != null && existing.isBlocked) {
                    database.allowBlockDao().delete(existing)
                }
            } catch (e: Exception) {
                // Ignore database errors
            }
        }
    }

    /**
     * Clear all entries from the blocklist.
     */
    fun clear() {
        cache.clear()
        subdomainIndex.clear()
        _size.value = 0

        scope.launch {
            try {
                database.allowBlockDao().deleteAllBlocked()
            } catch (e: Exception) {
                // Ignore database errors
            }
        }
    }

    /**
     * Get all entries in the blocklist.
     */
    fun getAllEntries(): List<BlocklistEntry> {
        val now = System.currentTimeMillis()
        return cache.values.filter { it.expiresAt > now }
    }

    /**
     * Get the number of active entries.
     */
    fun getActiveCount(): Int {
        val now = System.currentTimeMillis()
        return cache.values.count { it.expiresAt > now }
    }

    /**
     * Clean up expired entries.
     */
    fun cleanup() {
        val now = System.currentTimeMillis()
        val expired = cache.filter { it.value.expiresAt <= now }
        for ((domain, _) in expired) {
            remove(domain)
        }
    }

    /**
     * Index a domain in the subdomain index.
     */
    private fun indexSubdomain(domain: String) {
        val labels = domain.split(".")
        for (i in 1 until labels.size) {
            val parentDomain = labels.drop(i).joinToString(".")
            subdomainIndex.getOrPut(parentDomain) { mutableSetOf() }.add(domain)
        }
    }
}
