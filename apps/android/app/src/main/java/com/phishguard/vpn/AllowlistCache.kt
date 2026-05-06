/**
 * In-memory allowlist cache for PhishGuard VPN service.
 *
 * AGENT_ANDROID — Sprint 17: Local VPN/DNS URL Blocker (S17-T2)
 *
 * Maintains an in-memory cache of allowed domains that bypass URL blocking.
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
 * A cached allowlist entry.
 */
data class AllowlistEntry(
    /** The allowed domain (e.g., "example.com"). */
    val domain: String,
    /** When this entry was added (epoch millis). */
    val addedAt: Long,
    /** Optional reason for allowing (e.g., "user", "scan_result"). */
    val reason: String = "user"
)

/**
 * In-memory cache for the allowlist.
 *
 * Domains in the allowlist bypass URL blocking.
 * The cache is loaded from the Room database on initialization
 * and updated in real-time as users add domains.
 */
class AllowlistCache(
    private val database: AppDatabase
) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    // Domain -> AllowlistEntry mapping
    private val cache = mutableMapOf<String, AllowlistEntry>()

    private val _size = MutableStateFlow(0)
    val size: StateFlow<Int> = _size.asStateFlow()

    /**
     * Initialize the cache from the database.
     */
    suspend fun initialize() {
        try {
            val entries = database.allowBlockDao().getAll()
            for (entry in entries) {
                if (!entry.isBlocked) {
                    cache[entry.domain] = AllowlistEntry(
                        domain = entry.domain,
                        addedAt = entry.addedAt,
                        reason = entry.reason ?: "user"
                    )
                }
            }
            _size.value = cache.size
        } catch (e: Exception) {
            // Database error — start with empty cache
        }
    }

    /**
     * Check if a domain is in the allowlist.
     * Also checks parent domains (allowing example.com also allows sub.example.com).
     *
     * @param domain The domain to check.
     * @return True if the domain or any parent domain is allowed.
     */
    fun contains(domain: String): Boolean {
        // Check exact match
        if (cache.containsKey(domain)) {
            return true
        }

        // Check parent domains
        val labels = domain.split(".")
        for (i in 1 until labels.size - 1) {
            val parentDomain = labels.drop(i).joinToString(".")
            if (cache.containsKey(parentDomain)) {
                return true
            }
        }

        return false
    }

    /**
     * Add a domain to the allowlist.
     *
     * @param domain The domain to allow.
     * @param reason The reason for allowing.
     */
    fun add(domain: String, reason: String = "user") {
        val normalizedDomain = domain.lowercase()
        val now = System.currentTimeMillis()
        val entry = AllowlistEntry(
            domain = normalizedDomain,
            addedAt = now,
            reason = reason
        )

        cache[normalizedDomain] = entry
        _size.value = cache.size

        // Persist to database using AllowBlockEntity
        scope.launch {
            try {
                database.allowBlockDao().insert(
                    AllowBlockEntity(
                        domain = normalizedDomain,
                        isBlocked = false,
                        reason = reason,
                        addedAt = now
                    )
                )
            } catch (e: Exception) {
                // Ignore database errors
            }
        }
    }

    /**
     * Remove a domain from the allowlist.
     */
    fun remove(domain: String) {
        val normalizedDomain = domain.lowercase()
        cache.remove(normalizedDomain)
        _size.value = cache.size

        // Remove from database
        scope.launch {
            try {
                val existing = database.allowBlockDao().getByDomain(normalizedDomain)
                if (existing != null && !existing.isBlocked) {
                    database.allowBlockDao().delete(existing)
                }
            } catch (e: Exception) {
                // Ignore database errors
            }
        }
    }

    /**
     * Clear all entries from the allowlist.
     */
    fun clear() {
        cache.clear()
        _size.value = 0

        scope.launch {
            try {
                database.allowBlockDao().deleteAllAllowed()
            } catch (e: Exception) {
                // Ignore database errors
            }
        }
    }

    /**
     * Get all entries in the allowlist.
     */
    fun getAllEntries(): List<AllowlistEntry> {
        return cache.values.toList()
    }

    /**
     * Get the number of active entries.
     */
    fun getActiveCount(): Int {
        return cache.size
    }
}
