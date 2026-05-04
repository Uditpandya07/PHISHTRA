/**
 * Room entity for scan history records.
 *
 * AGENT_ANDROID — Sprint 11: Room database setup
 * AGENT_ANDROID — Sprint 13: History screen (S13-T6)
 *
 * Stores the result of each URL scan for display in the history screen.
 * Privacy: raw notification content is NEVER stored here — only the URL
 * and the scan result metadata.
 */
package com.phishguard.data.entity

import androidx.room.ColumnInfo
import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey

/**
 * Room entity representing a single scan history record.
 *
 * Each record stores the scanned URL, the scan result JSON, and metadata
 * about when and how the scan was triggered.
 */
@Entity(
    tableName = "scan_history",
    indices = [
        Index(value = ["scanned_at"]),
        Index(value = ["risk_level"]),
        Index(value = ["domain"])
    ]
)
data class ScanHistoryEntity(
    @PrimaryKey(autoGenerate = true)
    val id: Long = 0,

    /** The URL that was scanned. */
    @ColumnInfo(name = "url")
    val url: String,

    /** The registrable domain extracted from the URL (e.g., "example.com"). */
    @ColumnInfo(name = "domain")
    val domain: String,

    /** The risk level string: "Safe", "Low", "Medium", "High", "Critical". */
    @ColumnInfo(name = "risk_level")
    val riskLevel: String,

    /** Numeric risk score (0.0 – 1.0). */
    @ColumnInfo(name = "risk_score")
    val riskScore: Double,

    /** The scan action: "Allow", "Warn", "Block". */
    @ColumnInfo(name = "action")
    val action: String,

    /** JSON string containing the full scan result for detail display. */
    @ColumnInfo(name = "result_json")
    val resultJson: String,

    /** Number of rule matches during scanning. */
    @ColumnInfo(name = "rule_match_count")
    val ruleMatchCount: Int,

    /** Scan duration in milliseconds. */
    @ColumnInfo(name = "scan_duration_ms")
    val scanDurationMs: Long,

    /** Numeric scan context (see RustBridge context values). */
    @ColumnInfo(name = "scan_context")
    val scanContext: Int,

    /** Human-readable label for the scan context. */
    @ColumnInfo(name = "scan_context_label")
    val scanContextLabel: String,

    /** Timestamp when the scan was performed (epoch millis). */
    @ColumnInfo(name = "scanned_at")
    val scannedAt: Long = System.currentTimeMillis(),

    /** Whether the user has viewed the detail for this result. */
    @ColumnInfo(name = "is_viewed")
    val isViewed: Boolean = false,

    /** Whether the user allowed this domain after scanning. */
    @ColumnInfo(name = "is_allowed")
    val isAllowed: Boolean = false,

    /** Whether the user blocked this domain after scanning. */
    @ColumnInfo(name = "is_blocked")
    val isBlocked: Boolean = false
)
