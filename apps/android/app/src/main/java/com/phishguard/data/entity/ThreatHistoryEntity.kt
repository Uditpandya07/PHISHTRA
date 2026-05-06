/**
 * Room entity for unified threat history records.
 *
 * AGENT_ANDROID — Sprint 18: Unified threat dashboard (S18-T2)
 *
 * Stores threat data aggregated from all proactive features:
 * - Screen monitoring (Accessibility Service)
 * - Notification listener (encrypted chat apps)
 * - VPN blocker
 * - Clipboard monitor
 *
 * Privacy: raw URLs are stored only for threat history display.
 * Raw notification content, screen content, and clipboard content
 * are NEVER stored here — only the URL and scan result metadata.
 */
package com.phishguard.data.entity

import androidx.room.ColumnInfo
import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey

/**
 * Room entity representing a single unified threat record.
 *
 * Each record stores the detected threat from any proactive source,
 * the scan result, and metadata about the detection.
 */
@Entity(
    tableName = "threat_history",
    indices = [
        Index(value = ["detected_at"]),
        Index(value = ["risk_level"]),
        Index(value = ["source"]),
        Index(value = ["domain"]),
        Index(value = ["source_app_package"])
    ]
)
data class ThreatHistoryEntity(
    @PrimaryKey(autoGenerate = true)
    val id: Long = 0,

    /** The URL that was detected and scanned. */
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

    /** The source of the detection: "Screen", "Notification", "Clipboard", "VPN". */
    @ColumnInfo(name = "source")
    val source: String,

    /** The action taken: "Blocked", "Warned", "Allowed", "Pending". */
    @ColumnInfo(name = "action_taken")
    val actionTaken: String,

    /** The package name of the app where the URL was detected (if applicable). */
    @ColumnInfo(name = "source_app_package")
    val sourceAppPackage: String? = null,

    /** The display name of the app where the URL was detected (if applicable). */
    @ColumnInfo(name = "source_app_name")
    val sourceAppName: String? = null,

    /** The conversation/sender identifier for notification-sourced threats (if applicable). */
    @ColumnInfo(name = "conversation_id")
    val conversationId: String? = null,

    /** The sender display name for notification-sourced threats (if applicable). */
    @ColumnInfo(name = "sender_name")
    val senderName: String? = null,

    /** JSON string containing the full scan result for detail display. */
    @ColumnInfo(name = "result_json")
    val resultJson: String,

    /** Number of rule matches during scanning. */
    @ColumnInfo(name = "rule_match_count")
    val ruleMatchCount: Int,

    /** Scan duration in milliseconds. */
    @ColumnInfo(name = "scan_duration_ms")
    val scanDurationMs: Long,

    /** Timestamp when the threat was detected (epoch millis). */
    @ColumnInfo(name = "detected_at")
    val detectedAt: Long = System.currentTimeMillis(),

    /** Whether the user has viewed the detail for this threat. */
    @ColumnInfo(name = "is_viewed")
    val isViewed: Boolean = false,

    /** Whether the user allowed this domain after detection. */
    @ColumnInfo(name = "is_allowed")
    val isAllowed: Boolean = false,

    /** Whether the user blocked this domain after detection. */
    @ColumnInfo(name = "is_blocked")
    val isBlocked: Boolean = false
)
