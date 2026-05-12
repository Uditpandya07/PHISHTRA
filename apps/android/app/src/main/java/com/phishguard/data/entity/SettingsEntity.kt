/**
 * Room entity for app settings.
 *
 * AGENT_ANDROID — Sprint 11: Room database setup
 * AGENT_ANDROID — Sprint 13: Settings screen (S13-T6)
 * AGENT_ANDROID — Sprint 15: Performance optimization for real-time scanning (S15-T6)
 *
 * Stores all user-configurable settings as key-value pairs.
 * This provides type-safe access to settings while allowing
 * easy addition of new settings without schema migrations.
 */
package com.phishguard.data.entity

import androidx.room.ColumnInfo
import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey

/**
 * Room entity representing a single setting key-value pair.
 *
 * Settings are stored as key-value pairs for flexibility.
 * The `key` column is unique and serves as the primary identifier.
 */
@Entity(
    tableName = "settings",
    indices = [Index(value = ["key"], unique = true)]
)
data class SettingsEntity(
    @PrimaryKey(autoGenerate = true)
    val id: Long = 0,

    /** The setting key (e.g., "scanner_enabled", "history_enabled"). */
    @ColumnInfo(name = "key")
    val key: String,

    /** The setting value as a string. */
    @ColumnInfo(name = "value")
    val value: String
) {
    companion object {
        // ── Setting keys ────────────────────────────────────────────────────
        const val KEY_SCANNER_ENABLED = "scanner_enabled"
        const val KEY_HISTORY_ENABLED = "history_enabled"
        /**
         * @deprecated Use [KEY_NOTIFICATION_PROTECTION_ENABLED] instead.
         * This key is kept for backward compatibility with existing installations.
         * New code should use [KEY_NOTIFICATION_PROTECTION_ENABLED] as the single
         * source of truth for notification scanning. See BUG-9 (Sprint 16).
         */
        @Deprecated("Use KEY_NOTIFICATION_PROTECTION_ENABLED instead")
        const val KEY_NOTIFICATION_SCANNER_ENABLED = "notification_scanner_enabled"
        const val KEY_QR_SCANNER_DEFAULT = "qr_scanner_default"
        const val KEY_HISTORY_RETENTION_DAYS = "history_retention_days"
        const val KEY_MAX_HISTORY_ENTRIES = "max_history_entries"
        const val KEY_TELEMETRY_OPT_OUT = "telemetry_opt_out" // always true
        const val KEY_NOTIFICATION_OPT_OUT_PACKAGES = "notification_opt_out_packages"

        // ── Screen Monitoring (S15-T1) ──────────────────────────────────────
        const val KEY_SCREEN_MONITORING_ENABLED = "screen_monitoring_enabled"
        const val KEY_SCREEN_MONITORING_OPT_OUT_PACKAGES = "screen_monitoring_opt_out_packages"
        const val KEY_SCREEN_MONITORING_THREAT_ONLY_MODE = "screen_monitoring_threat_only_mode"

        // ── Screen Monitoring Performance (S15-T6) ──────────────────────────
        const val KEY_SCREEN_MONITORING_POWER_SAVE_MODE = "screen_monitoring_power_save_mode"
        const val KEY_SCREEN_MONITORING_ADAPTIVE_SCAN = "screen_monitoring_adaptive_scan"
        const val KEY_SCREEN_MONITORING_NODE_DIFFING = "screen_monitoring_node_diffing"
        const val KEY_SCREEN_MONITORING_TEXT_CHANGE_DETECTION = "screen_monitoring_text_change_detection"
        const val KEY_SCREEN_MONITORING_EVENT_FILTERING = "screen_monitoring_event_filtering"
        const val KEY_SCREEN_MONITORING_BATCH_COLLECTION = "screen_monitoring_batch_collection"
        const val KEY_SCREEN_MONITORING_DOZE_HANDLING = "screen_monitoring_doze_handling"

        // ── Default values ──────────────────────────────────────────────────
        const val DEFAULT_SCANNER_ENABLED = "true"
        const val DEFAULT_HISTORY_ENABLED = "true"
        const val DEFAULT_NOTIFICATION_SCANNER_ENABLED = "false"
        const val DEFAULT_QR_SCANNER_DEFAULT = "false"
        const val DEFAULT_HISTORY_RETENTION_DAYS = "30"
        const val DEFAULT_MAX_HISTORY_ENTRIES = "500"
        const val DEFAULT_TELEMETRY_OPT_OUT = "true"

        // ── Screen Monitoring defaults (S15-T1) ─────────────────────────────
        const val DEFAULT_SCREEN_MONITORING_ENABLED = "true"
        const val DEFAULT_SCREEN_MONITORING_THREAT_ONLY_MODE = "true"

        // ── Screen Monitoring Performance defaults (S15-T6) ─────────────────
        const val DEFAULT_SCREEN_MONITORING_POWER_SAVE_MODE = "true"
        const val DEFAULT_SCREEN_MONITORING_ADAPTIVE_SCAN = "true"
        const val DEFAULT_SCREEN_MONITORING_NODE_DIFFING = "true"
        const val DEFAULT_SCREEN_MONITORING_TEXT_CHANGE_DETECTION = "true"
        const val DEFAULT_SCREEN_MONITORING_EVENT_FILTERING = "true"
        const val DEFAULT_SCREEN_MONITORING_BATCH_COLLECTION = "true"
        const val DEFAULT_SCREEN_MONITORING_DOZE_HANDLING = "true"

        // ── Threat Badge Overlay (S15-T3) ────────────────────────────────────
        const val KEY_THREAT_BADGE_OVERLAY_ENABLED = "threat_badge_overlay_enabled"
        const val KEY_THREAT_BADGE_THREAT_ONLY_MODE = "threat_badge_threat_only_mode"

        // ── Threat Badge Overlay defaults (S15-T3) ───────────────────────────
        const val DEFAULT_THREAT_BADGE_OVERLAY_ENABLED = "false"
        const val DEFAULT_THREAT_BADGE_THREAT_ONLY_MODE = "true"

        // ── Accessibility Onboarding (S15-T5) ─────────────────────────────────
        const val KEY_ACCESSIBILITY_ONBOARDING_SHOWN = "accessibility_onboarding_shown"
        const val KEY_OVERLAY_ONBOARDING_SHOWN = "overlay_onboarding_shown"

        // ── Accessibility Onboarding defaults (S15-T5) ────────────────────────
        const val DEFAULT_ACCESSIBILITY_ONBOARDING_SHOWN = "false"
        const val DEFAULT_OVERLAY_ONBOARDING_SHOWN = "false"

        // ── Enhanced Notification Listener for Encrypted Chat Apps (S16-T1) ──
        const val KEY_ENCRYPTED_CHAT_SCANNING_ENABLED = "encrypted_chat_scanning_enabled"
        const val KEY_ENCRYPTED_CHAT_DEDUP_WINDOW_MINUTES = "encrypted_chat_dedup_window_minutes"
        const val KEY_ENCRYPTED_CHAT_MAX_SCANS_PER_MINUTE = "encrypted_chat_max_scans_per_minute"
        const val KEY_ENCRYPTED_CHAT_OPT_OUT_PACKAGES = "encrypted_chat_opt_out_packages"
        const val KEY_ENCRYPTED_CHAT_CONVERSATION_TRACKING = "encrypted_chat_conversation_tracking"

        // ── Enhanced Notification Listener defaults (S16-T1) ──────────────────
        const val DEFAULT_ENCRYPTED_CHAT_SCANNING_ENABLED = "true"
        const val DEFAULT_ENCRYPTED_CHAT_DEDUP_WINDOW_MINUTES = "5"
        const val DEFAULT_ENCRYPTED_CHAT_MAX_SCANS_PER_MINUTE = "10"
        const val DEFAULT_ENCRYPTED_CHAT_OPT_OUT_PACKAGES = ""
        const val DEFAULT_ENCRYPTED_CHAT_CONVERSATION_TRACKING = "true"

        // ── Notification Tap Interception (S16-T3) ────────────────────────────
        const val KEY_NOTIFICATION_TAP_INTERCEPTION_ENABLED = "notification_tap_interception_enabled"
        const val KEY_NOTIFICATION_TAP_INTERCEPTION_COOLDOWN_SECONDS = "notification_tap_interception_cooldown_seconds"
        const val KEY_NOTIFICATION_TAP_INTERCEPTION_TOKEN_EXPIRY_MS = "notification_tap_interception_token_expiry_ms"
        const val KEY_NOTIFICATION_TAP_INTERCEPTION_MAX_TRACKED = "notification_tap_interception_max_tracked"

        // ── Notification Tap Interception defaults (S16-T3) ────────────────────
        const val DEFAULT_NOTIFICATION_TAP_INTERCEPTION_ENABLED = "true"
        const val DEFAULT_NOTIFICATION_TAP_INTERCEPTION_COOLDOWN_SECONDS = "5"
        const val DEFAULT_NOTIFICATION_TAP_INTERCEPTION_TOKEN_EXPIRY_MS = "30000"
        const val DEFAULT_NOTIFICATION_TAP_INTERCEPTION_MAX_TRACKED = "100"

        // ── Notification Grouping and Priority Management (S16-T5) ──────────────
        const val KEY_NOTIFICATION_GROUPING_ENABLED = "notification_grouping_enabled"
        const val KEY_NOTIFICATION_GROUPING_BY_CONVERSATION = "notification_grouping_by_conversation"
        const val KEY_NOTIFICATION_PRIORITY_SORTING_ENABLED = "notification_priority_sorting_enabled"
        const val KEY_NOTIFICATION_SUMMARY_ENABLED = "notification_summary_enabled"
        const val KEY_NOTIFICATION_WARNING_EXPIRY_HOURS = "notification_warning_expiry_hours"
        const val KEY_NOTIFICATION_MAX_PER_GROUP = "notification_max_per_group"
        const val KEY_NOTIFICATION_CRITICAL_CHANNEL_ENABLED = "notification_critical_channel_enabled"
        const val KEY_NOTIFICATION_WARNING_CHANNEL_ENABLED = "notification_warning_channel_enabled"
        const val KEY_NOTIFICATION_INFO_CHANNEL_ENABLED = "notification_info_channel_enabled"

        // ── Notification Grouping and Priority defaults (S16-T5) ────────────────
        const val DEFAULT_NOTIFICATION_GROUPING_ENABLED = "true"
        const val DEFAULT_NOTIFICATION_GROUPING_BY_CONVERSATION = "true"
        const val DEFAULT_NOTIFICATION_PRIORITY_SORTING_ENABLED = "true"
        const val DEFAULT_NOTIFICATION_SUMMARY_ENABLED = "true"
        const val DEFAULT_NOTIFICATION_WARNING_EXPIRY_HOURS = "24"
        const val DEFAULT_NOTIFICATION_MAX_PER_GROUP = "25"
        const val DEFAULT_NOTIFICATION_CRITICAL_CHANNEL_ENABLED = "true"
        const val DEFAULT_NOTIFICATION_WARNING_CHANNEL_ENABLED = "true"
        const val DEFAULT_NOTIFICATION_INFO_CHANNEL_ENABLED = "true"

        // ── Clipboard URL Monitoring (S16-T6) ────────────────────────────────────
        const val KEY_CLIPBOARD_MONITORING_ENABLED = "clipboard_monitoring_enabled"
        const val KEY_CLIPBOARD_MONITORING_DEBOUNCE_MS = "clipboard_monitoring_debounce_ms"
        const val KEY_CLIPBOARD_MONITORING_DEDUP_TTL_MINUTES = "clipboard_monitoring_dedup_ttl_minutes"
        const val KEY_CLIPBOARD_MONITORING_MAX_URL_LENGTH = "clipboard_monitoring_max_url_length"
        const val KEY_CLIPBOARD_MONITORING_SHOW_SAFE_NOTIFICATIONS = "clipboard_monitoring_show_safe_notifications"

        // ── Clipboard URL Monitoring defaults (S16-T6) ────────────────────────────
        const val DEFAULT_CLIPBOARD_MONITORING_ENABLED = "false"
        const val DEFAULT_CLIPBOARD_MONITORING_DEBOUNCE_MS = "500"
        const val DEFAULT_CLIPBOARD_MONITORING_DEDUP_TTL_MINUTES = "5"
        const val DEFAULT_CLIPBOARD_MONITORING_MAX_URL_LENGTH = "2048"
        const val DEFAULT_CLIPBOARD_MONITORING_SHOW_SAFE_NOTIFICATIONS = "false"

        // ── Cross-Feature Integration (S18-T1) ──────────────────────────────────────
        const val KEY_NOTIFICATION_PROTECTION_ENABLED = "notification_protection_enabled"
        const val KEY_VPN_BLOCKER_ENABLED = "vpn_blocker_enabled"
        const val KEY_VPN_SPLIT_TUNNEL_MODE = "vpn_split_tunnel_mode"
        const val KEY_SHARED_CACHE_TTL_MINUTES = "shared_cache_ttl_minutes"
        const val KEY_FEATURE_COORDINATION_ENABLED = "feature_coordination_enabled"
        const val KEY_QUICK_ENABLE_ONBOARDING_SHOWN = "quick_enable_onboarding_shown"

        // ── QUIC Blocking (Sprint 1, Task 1.1 — P1) ────────────────────────────────
        const val KEY_QUIC_BLOCKING_ENABLED = "quic_blocking_enabled"

        // ── DoH/DoT Blocking (Sprint 1, Task 1.2 — P3) ──────────────────────────────
        const val KEY_DOH_BLOCKING_ENABLED = "doh_blocking_enabled"
        const val KEY_DOT_BLOCKING_ENABLED = "dot_blocking_enabled"

        // ── Cross-Feature Integration defaults (S18-T1) ──────────────────────────────

        const val DEFAULT_NOTIFICATION_PROTECTION_ENABLED = "true"
        const val DEFAULT_VPN_BLOCKER_ENABLED = "true"
        const val DEFAULT_SHARED_CACHE_TTL_MINUTES = "5"
        const val DEFAULT_FEATURE_COORDINATION_ENABLED = "true"
        const val DEFAULT_QUICK_ENABLE_ONBOARDING_SHOWN = "false"

        // ── QUIC Blocking defaults (Sprint 1, Task 1.1 — P1) ───────────────────────
        const val DEFAULT_QUIC_BLOCKING_ENABLED = "true"

        // ── DNS Sinkhole Configuration (Sprint 1, Task 1.3 — P13) ────────────────────
        const val KEY_SINKHOLE_IP = "sinkhole_ip"
        const val KEY_SINKHOLE_SERVER_ENABLED = "sinkhole_server_enabled"

        // ── DNS Sinkhole defaults (Sprint 1, Task 1.3 — P13) ─────────────────────────
        const val DEFAULT_SINKHOLE_IP = "0.0.0.0"
        const val DEFAULT_SINKHOLE_SERVER_ENABLED = "true"

        // ── Pre-Click Shield (Sprint 6, Task 6.1 — P11) ────────────────────────────────
        const val KEY_PRE_CLICK_SHIELD_ENABLED = "pre_click_shield_enabled"
        const val KEY_PRE_CLICK_SHIELD_DEBOUNCE_MS = "pre_click_shield_debounce_ms"
        const val KEY_PRE_CLICK_SHIELD_MAX_CONCURRENT = "pre_click_shield_max_concurrent"
        const val KEY_PRE_CLICK_SHIELD_CACHE_TTL_MS = "pre_click_shield_cache_ttl_ms"
        const val KEY_PRE_CLICK_SHIELD_THREAT_ONLY_MODE = "pre_click_shield_threat_only_mode"
        const val KEY_PRE_CLICK_SHIELD_PRE_CLICK_BLOCKING = "pre_click_shield_pre_click_blocking"
        const val KEY_PRE_CLICK_SHIELD_MAX_NODES_PER_SCAN = "pre_click_shield_max_nodes_per_scan"
        const val KEY_PRE_CLICK_SHIELD_SCAN_TIMEOUT_MS = "pre_click_shield_scan_timeout_ms"

        // ── Pre-Click Shield defaults (Sprint 6, Task 6.1 — P11) ───────────────────────
        const val DEFAULT_PRE_CLICK_SHIELD_ENABLED = "true"
        const val DEFAULT_PRE_CLICK_SHIELD_DEBOUNCE_MS = "300"
        const val DEFAULT_PRE_CLICK_SHIELD_MAX_CONCURRENT = "3"
        const val DEFAULT_PRE_CLICK_SHIELD_CACHE_TTL_MS = "300000"
        const val DEFAULT_PRE_CLICK_SHIELD_THREAT_ONLY_MODE = "false"
        const val DEFAULT_PRE_CLICK_SHIELD_PRE_CLICK_BLOCKING = "true"
        const val DEFAULT_PRE_CLICK_SHIELD_MAX_NODES_PER_SCAN = "500"
        const val DEFAULT_PRE_CLICK_SHIELD_SCAN_TIMEOUT_MS = "5000"

        // ── Threat Scorer / False-Positive Reduction (Sprint 8, Task 8.7 — P27) ─────────
        const val KEY_THREAT_SCORER_ENABLED = "threat_scorer_enabled"
        const val KEY_TRUSTED_DOMAINS = "trusted_domains"
        const val KEY_USER_FEEDBACK_JSON = "user_feedback_json"
        const val KEY_MIN_FEEDBACK_FOR_ADJUSTMENT = "min_feedback_for_adjustment"
        const val KEY_MAX_FEEDBACK_ADJUSTMENT = "max_feedback_adjustment"
        const val KEY_MAX_WARNINGS_PER_DOMAIN = "max_warnings_per_domain"
        const val KEY_MAX_TOTAL_WARNINGS_PER_HOUR = "max_total_warnings_per_hour"
        const val KEY_DOMAIN_WARNING_WINDOW_MINUTES = "domain_warning_window_minutes"
        const val KEY_WARNING_FATIGUE_ENABLED = "warning_fatigue_enabled"
        const val KEY_CONFIDENCE_SCORING_ENABLED = "confidence_scoring_enabled"
        const val KEY_REPUTATION_TIERS_ENABLED = "reputation_tiers_enabled"
        const val KEY_EXPLAINABLE_DETECTION_ENABLED = "explainable_detection_enabled"

        // ── Threat Scorer defaults (Sprint 8, Task 8.7 — P27) ───────────────────────────
        const val DEFAULT_THREAT_SCORER_ENABLED = "true"
        const val DEFAULT_TRUSTED_DOMAINS = ""
        const val DEFAULT_USER_FEEDBACK_JSON = ""
        const val DEFAULT_MIN_FEEDBACK_FOR_ADJUSTMENT = "3"
        const val DEFAULT_MAX_FEEDBACK_ADJUSTMENT = "20"
        const val DEFAULT_MAX_WARNINGS_PER_DOMAIN = "3"
        const val DEFAULT_MAX_TOTAL_WARNINGS_PER_HOUR = "10"
        const val DEFAULT_DOMAIN_WARNING_WINDOW_MINUTES = "10"
        const val DEFAULT_WARNING_FATIGUE_ENABLED = "true"
        const val DEFAULT_CONFIDENCE_SCORING_ENABLED = "true"
        const val DEFAULT_REPUTATION_TIERS_ENABLED = "true"
        const val DEFAULT_EXPLAINABLE_DETECTION_ENABLED = "true"
    }
}
