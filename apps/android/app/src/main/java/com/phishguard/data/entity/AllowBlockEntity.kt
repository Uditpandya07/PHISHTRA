/**
 * Room entity for allowlist and blocklist entries.
 *
 * AGENT_ANDROID — Sprint 11: Room database setup
 * AGENT_ANDROID — Sprint 13: Allowlist/blocklist UI (S13-T7)
 *
 * Stores user-managed domain allowlist and blocklist entries.
 * Blocklist entries have higher precedence than allowlist entries.
 */
package com.phishguard.data.entity

import androidx.room.ColumnInfo
import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey

/**
 * Room entity representing a single allowlist or blocklist entry.
 *
 * Each entry stores a domain name and whether it is allowed or blocked.
 * The `isBlocked` flag determines the list membership:
 * - `isBlocked = false` → allowlist entry
 * - `isBlocked = true`  → blocklist entry
 */
@Entity(
    tableName = "allow_block_list",
    indices = [
        Index(value = ["domain"], unique = true),
        Index(value = ["is_blocked"])
    ]
)
data class AllowBlockEntity(
    @PrimaryKey(autoGenerate = true)
    val id: Long = 0,

    /** The domain name (eTLD+1, e.g., "example.com"). */
    @ColumnInfo(name = "domain")
    val domain: String,

    /** Whether this is a blocklist entry (true) or allowlist entry (false). */
    @ColumnInfo(name = "is_blocked")
    val isBlocked: Boolean,

    /** Optional reason for adding this entry (user-provided). */
    @ColumnInfo(name = "reason")
    val reason: String? = null,

    /** Timestamp when the entry was added (epoch millis). */
    @ColumnInfo(name = "added_at")
    val addedAt: Long = System.currentTimeMillis()
)
