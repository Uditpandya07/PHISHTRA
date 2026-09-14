//! Local storage data models for the `pg-storage` crate.
//!
//! Defines all data models used by the storage layer, including:
//! - User-defined allow/block rules (`UserRule`, `UserRuleAction`)
//! - Scanner configuration (`StorageScannerConfig`)
//! - General key–value settings (`SettingsEntry`)
//! - Scan history entries with privacy redaction (`ScanHistoryEntry`)
//! - Override audit log entries (`OverrideLogEntry`)
//!
//! This module also re-exports `PackMetadata` from `pg-update` so that
//! platform consumers can work with a single `pg-storage` dependency.

use serde::{Deserialize, Serialize};

// ────────────────────────────────────────────────────────────────────────────
// Re-exports
// ────────────────────────────────────────────────────────────────────────────

pub use pg_update::models::PackMetadata;

use pg_core::models::ScanResult;
use pg_policy::decision::{RiskAction, RiskLevel};

// ────────────────────────────────────────────────────────────────────────────
// UserRule / UserRuleAction (existing)
// ────────────────────────────────────────────────────────────────────────────

/// The action to take when a URL matches a user-defined rule.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum UserRuleAction {
    /// Allow the URL or domain (user allowlist).
    Allow,
    /// Block the URL or domain (user blocklist).
    Block,
}

impl UserRuleAction {
    /// Returns a human-readable label for this action.
    pub fn label(&self) -> &'static str {
        match self {
            UserRuleAction::Allow => "Allow",
            UserRuleAction::Block => "Block",
        }
    }

    /// Returns `true` if this action blocks the URL or domain.
    pub fn is_blocking(&self) -> bool {
        matches!(self, UserRuleAction::Block)
    }
}

/// A single user-defined allow or block rule.
///
/// User rules are stored locally and consulted by the rule engine during
/// scanning. They have the highest precedence: a user blocklist entry
/// overrides all official rules, while a user allowlist entry can be
/// overridden only by a critical official block (e.g., malware).
///
/// # Fields
///
/// * `domain` — The domain or pattern to match (e.g., `"example.com"`).
///   For simplicity, V1 supports exact domain matching. Future versions
///   may support glob or suffix patterns.
/// * `action` — Whether this is an allow or block rule.
/// * `created_at` — ISO-8601 timestamp of when the rule was created.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct UserRule {
    /// The domain or pattern to match (e.g., `"example.com"`).
    pub domain: String,

    /// Whether this rule allows or blocks the domain.
    pub action: UserRuleAction,

    /// ISO-8601 timestamp (UTC) of when this rule was created.
    /// Example: `"2026-04-27T10:30:00Z"`.
    pub created_at: String,
}

impl UserRule {
    /// Creates a new user rule with the current timestamp.
    ///
    /// The `created_at` field is set to an ISO-8601 UTC timestamp string.
    pub fn new(domain: impl Into<String>, action: UserRuleAction) -> Self {
        // Use a stable ISO-8601 UTC timestamp for predictable test behaviour.
        // In production, the platform layer should provide the actual timestamp.
        let created_at = chrono_now_iso();
        Self {
            domain: domain.into(),
            action,
            created_at,
        }
    }

    /// Creates a new user rule with an explicit timestamp (useful for tests).
    pub fn new_with_timestamp(
        domain: impl Into<String>,
        action: UserRuleAction,
        created_at: impl Into<String>,
    ) -> Self {
        Self {
            domain: domain.into(),
            action,
            created_at: created_at.into(),
        }
    }

    /// Returns `true` if this rule allows the domain.
    pub fn is_allow(&self) -> bool {
        self.action == UserRuleAction::Allow
    }

    /// Returns `true` if this rule blocks the domain.
    pub fn is_block(&self) -> bool {
        self.action == UserRuleAction::Block
    }

    /// Returns a summary string for logging or diagnostics.
    pub fn summary(&self) -> String {
        format!(
            "UserRule[{}] domain={} action={}",
            self.action.label(),
            self.domain,
            self.created_at,
        )
    }
}

// ────────────────────────────────────────────────────────────────────────────
// StorageScannerConfig
// ────────────────────────────────────────────────────────────────────────────

/// Persistent scanner configuration stored by platform adapters.
///
/// This struct extends [`pg_core::models::ScannerConfig`] with retention,
/// feature-toggling, and user-preference fields that are persisted across
/// application restarts.
///
/// # Design
///
/// Fields mirror the user-visible settings toggles:
/// - `max_input_length` — maximum URL length accepted by the scanner.
/// - `record_duration` — whether to measure and record scan duration.
/// - `enable_rule_matching` — whether rule-based detection is active.
/// - `enable_model_scoring` — whether ML model scoring is active.
/// - `history_retention_days` — number of days to keep scan history (1–90).
/// - `max_history_entries` — maximum number of history entries to retain.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct StorageScannerConfig {
    /// Maximum URL length accepted by the scanner (in characters).
    /// Defaults to 8192.
    pub max_input_length: usize,

    /// Whether to record per-scan wall-clock duration.
    pub record_duration: bool,

    /// Whether rule-based detection is enabled.
    pub enable_rule_matching: bool,

    /// Whether ML model scoring is enabled.
    pub enable_model_scoring: bool,

    /// Number of days to retain scan history (1–90).
    pub history_retention_days: u32,

    /// Maximum number of history entries to keep.
    pub max_history_entries: u32,
}

impl Default for StorageScannerConfig {
    fn default() -> Self {
        Self {
            max_input_length: 8192,
            record_duration: true,
            enable_rule_matching: true,
            enable_model_scoring: false,
            history_retention_days: 30,
            max_history_entries: 1000,
        }
    }
}

impl StorageScannerConfig {
    /// Returns `true` if the scanner should record per-scan duration.
    pub fn should_record_duration(&self) -> bool {
        self.record_duration
    }

    /// Returns `true` if rule matching should be applied during scans.
    pub fn is_rule_matching_enabled(&self) -> bool {
        self.enable_rule_matching
    }

    /// Returns the retention period in days, clamped to [1, 90].
    pub fn clamped_retention_days(&self) -> u32 {
        self.history_retention_days.clamp(1, 90)
    }

    /// Returns the maximum history entry count, clamped to [10, 1_000_000].
    pub fn clamped_max_entries(&self) -> u32 {
        self.max_history_entries.clamp(10, 1_000_000)
    }
}

// ────────────────────────────────────────────────────────────────────────────
// SettingsEntry
// ────────────────────────────────────────────────────────────────────────────

/// A generic key–value settings entry for platform-specific preferences.
///
/// Platform storage adapters may use this model to persist arbitrary
/// key–value pairs that do not have a dedicated structured model.
/// Examples include theme preference, onboarding state, or last-seen
/// version.
///
/// # Design
///
/// Both `key` and `value` are stored as strings to support a wide range
/// of platform settings without schema changes. Consumers are responsible
/// for serialisation and deserialisation of their own value types.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SettingsEntry {
    /// The setting key (e.g., `"theme_mode"`, `"onboarding_completed"`).
    pub key: String,

    /// The setting value (e.g., `"dark"`, `"true"`).
    pub value: String,
}

impl SettingsEntry {
    /// Creates a new settings entry.
    pub fn new(key: impl Into<String>, value: impl Into<String>) -> Self {
        Self {
            key: key.into(),
            value: value.into(),
        }
    }
}

// ────────────────────────────────────────────────────────────────────────────
// ScanHistoryEntry
// ────────────────────────────────────────────────────────────────────────────

/// A single entry in the local scan history.
///
/// Wraps the full [`pg_core::models::ScanResult`] with a privacy-redacted
/// copy of the input URL and the timestamp at which the scan was performed.
///
/// # Privacy
///
/// The `input_url_redacted` field MUST contain a redacted version of the
/// scanned URL (e.g., with query parameters, fragments, and credentials
/// removed). The raw URL is always accessible through
/// `scan_result.decision.input_url` but should not be exposed in the
/// history list UI unless the user explicitly requests details.
///
/// # Retention
///
/// Platform consumers should respect the retention settings in
/// [`StorageScannerConfig`] when persisting or displaying history.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScanHistoryEntry {
    /// The full scan result produced by the detection core.
    pub scan_result: ScanResult,

    /// ISO-8601 UTC timestamp of when the scan was performed.
    pub scanned_at: String,

    /// Privacy-redacted copy of the scanned URL.
    ///
    /// Suitable for display in history lists. The full URL is always
    /// available in `scan_result.decision.input_url`.
    pub input_url_redacted: String,
}

impl ScanHistoryEntry {
    /// Creates a new scan history entry with the current timestamp.
    ///
    /// The `scanned_at` field is set to an ISO-8601 UTC timestamp string.
    /// The `input_url_redacted` defaults to a basic redaction of the
    /// input URL (truncated to 120 characters with sensitive segments
    /// removed). Consumers may replace it with a more sophisticated
    /// platform-specific redaction.
    pub fn new(scan_result: ScanResult) -> Self {
        let scanned_at = chrono_now_iso();
        let input_url_redacted = redact_url_for_history(&scan_result.decision.input_url);
        Self {
            scan_result,
            scanned_at,
            input_url_redacted,
        }
    }

    /// Creates a new scan history entry with an explicit timestamp and
    /// redacted URL (useful for tests).
    pub fn new_with_details(
        scan_result: ScanResult,
        scanned_at: impl Into<String>,
        input_url_redacted: impl Into<String>,
    ) -> Self {
        Self {
            scan_result,
            scanned_at: scanned_at.into(),
            input_url_redacted: input_url_redacted.into(),
        }
    }

    /// Returns the risk level label for this history entry.
    pub fn risk_label(&self) -> &'static str {
        self.scan_result.decision.risk_level.label()
    }

    /// Returns the registrable domain for this entry, if available.
    pub fn registrable_domain(&self) -> Option<&str> {
        self.scan_result.decision.registrable_domain.as_deref()
    }

    /// Returns a one-line summary for list display.
    pub fn summary(&self) -> String {
        format!(
            "[{}] {} — {}",
            self.scanned_at,
            self.input_url_redacted,
            self.risk_label(),
        )
    }
}

// ────────────────────────────────────────────────────────────────────────────
// OverrideLogEntry
// ────────────────────────────────────────────────────────────────────────────

/// A single entry in the local override audit log.
///
/// Recorded whenever a user deliberately overrides a blocked or warning
/// decision to proceed to a flagged URL.
///
/// # Privacy
///
/// The `input_url_redacted` field MUST be redacted to avoid persisting
/// sensitive URLs in plain sight. The original URL is intentionally not
/// stored in full to minimise privacy risk in case the log is exposed.
///
/// # Fields
///
/// * `timestamp` — When the override occurred.
/// * `original_risk_level` — The risk level assigned by the scanner before override.
/// * `original_action` — The action recommended before override.
/// * `override_reason` — Optional user-provided reason for the override.
/// * `expiry` — Optional ISO-8601 timestamp when a time-limited override token expired.
/// * `input_url_redacted` — Privacy-redacted version of the overridden URL.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct OverrideLogEntry {
    /// ISO-8601 UTC timestamp of when the override occurred.
    pub timestamp: String,

    /// The risk level determined by the scanner before override.
    pub original_risk_level: RiskLevel,

    /// The action recommended by the scanner before override.
    pub original_action: RiskAction,

    /// Optional user-provided reason for overriding the decision.
    pub override_reason: Option<String>,

    /// Optional ISO-8601 timestamp when a time-limited override token
    /// expired (if applicable).
    pub expiry: Option<String>,

    /// Privacy-redacted version of the overridden URL.
    pub input_url_redacted: String,
}

impl OverrideLogEntry {
    /// Creates a new override log entry with the current timestamp.
    pub fn new(
        original_risk_level: RiskLevel,
        original_action: RiskAction,
        override_reason: Option<String>,
        expiry: Option<String>,
        input_url_redacted: String,
    ) -> Self {
        Self {
            timestamp: chrono_now_iso(),
            original_risk_level,
            original_action,
            override_reason,
            expiry,
            input_url_redacted,
        }
    }

    /// Creates a new override log entry with an explicit timestamp
    /// (useful for tests).
    pub fn new_with_timestamp(
        timestamp: impl Into<String>,
        original_risk_level: RiskLevel,
        original_action: RiskAction,
        override_reason: Option<String>,
        expiry: Option<String>,
        input_url_redacted: String,
    ) -> Self {
        Self {
            timestamp: timestamp.into(),
            original_risk_level,
            original_action,
            override_reason,
            expiry,
            input_url_redacted,
        }
    }

    /// Returns a one-line summary for diagnostic display.
    pub fn summary(&self) -> String {
        format!(
            "Override[{}] risk={} action={:?} url={}",
            self.timestamp,
            self.original_risk_level.label(),
            self.original_action,
            self.input_url_redacted,
        )
    }

    /// Returns `true` if this override had an expiry and it has a value.
    pub fn has_expiry(&self) -> bool {
        self.expiry.is_some()
    }
}

// ────────────────────────────────────────────────────────────────────────────
// DiagnosticsReport
// ────────────────────────────────────────────────────────────────────────────

/// A privacy-redacted diagnostics report for debugging and support purposes.
///
/// Produced by [`StorageAdapter::export_diagnostics()`]. Contains metadata
/// about the scanner configuration, active pack versions, and storage usage
/// — but **never** includes raw URLs, user domains, or other sensitive data.
///
/// # Privacy Design
///
/// - Raw URLs are replaced with `[REDACTED]` in all output.
/// - User rules are exported as counts only (allow count, block count), not
///   as actual domain names. This prevents reverse-engineering the user's
///   blocklist or discovering which sites they visit.
/// - Error log entries have their messages preserved (they are structured
///   error types, not user data) but any embedded URL-like strings within
///   error messages are also redacted.
///
/// # Fields
///
/// * `scanner_config` — Current scanner configuration (sensitive fields
///   like `max_input_length` are safe to include as they contain no user data).
/// * `rule_pack_versions` — List of `(pack_id, version)` tuples for active
///   rule packs. No raw pack bytes or checksums are included.
/// * `scan_count` — Total number of scans performed (numeric only).
/// * `last_scan_timestamp` — ISO-8601 timestamp of the most recent scan,
///   or `None` if no scans have been performed.
/// * `error_log` — List of redacted error log entries (up to a max of 50).
/// * `storage_usage_bytes` — Estimated storage usage in bytes.
/// * `user_rule_counts` — Counts of allow and block rules (without exposing
///   the actual domain values).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DiagnosticsReport {
    /// Current scanner configuration.
    pub scanner_config: StorageScannerConfig,

    /// List of active pack identifiers and versions.
    /// Each entry is a `(pack_id, version)` tuple.
    pub rule_pack_versions: Vec<(String, String)>,

    /// Total number of scans performed (numeric only).
    pub scan_count: u64,

    /// ISO-8601 timestamp of the most recent scan, or `None`.
    pub last_scan_timestamp: Option<String>,

    /// Redacted error log entries (up to 50 most recent).
    pub error_log: Vec<ErrorLogEntry>,

    /// Estimated storage usage in bytes.
    pub storage_usage_bytes: u64,

    /// Counts of user-defined allow and block rules.
    /// Actual domain values are **never** included in diagnostics.
    pub user_rule_counts: UserRuleCounts,
}

/// Counts of user-defined allow and block rules.
///
/// Used in [`DiagnosticsReport`] to summarise user rule state without
/// exposing the actual domain names.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct UserRuleCounts {
    /// Number of allow rules (user allowlist).
    pub allow_count: usize,
    /// Number of block rules (user blocklist).
    pub block_count: usize,
}

impl UserRuleCounts {
    /// Returns the total number of user rules.
    pub fn total(&self) -> usize {
        self.allow_count + self.block_count
    }
}

/// A single redacted error log entry for diagnostics export.
///
/// # Privacy
///
/// The `message` field contains the structured error description (e.g.,
/// "parse error: invalid port"). Any embedded user data (URLs, domains)
/// is expected to be redacted before being recorded. The diagnostic export
/// also applies a final redaction pass to ensure no raw URLs leak.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ErrorLogEntry {
    /// ISO-8601 UTC timestamp of when the error occurred.
    pub timestamp: String,

    /// The error category (e.g., "UrlParse", "RuleEngine", "Storage").
    pub category: String,

    /// A redacted error message. Any URL or domain-like content should
    /// already be replaced with `[REDACTED]` before storage.
    pub message: String,
}

impl ErrorLogEntry {
    /// Creates a new error log entry with the current timestamp.
    pub fn new(category: impl Into<String>, message: impl Into<String>) -> Self {
        Self {
            timestamp: chrono_now_iso(),
            category: category.into(),
            message: message.into(),
        }
    }

    /// Creates a new error log entry with an explicit timestamp (useful for tests).
    pub fn new_with_timestamp(
        timestamp: impl Into<String>,
        category: impl Into<String>,
        message: impl Into<String>,
    ) -> Self {
        Self {
            timestamp: timestamp.into(),
            category: category.into(),
            message: message.into(),
        }
    }

    /// Returns a one-line summary for diagnostics display.
    pub fn summary(&self) -> String {
        format!(
            "ErrorLog[{}] {}: {}",
            self.timestamp, self.category, self.message
        )
    }
}

// ────────────────────────────────────────────────────────────────────────────
// Helper: URL redaction for storage
// ────────────────────────────────────────────────────────────────────────────

/// Produce a privacy-redacted copy of a URL suitable for history and log
/// display.
///
/// Redaction rules:
/// 1. Truncate to 120 characters.
/// 2. Strip fragment (`#...`).
/// 3. Replace credentials (`user:pass@`) with `[REDACTED]`.
/// 4. Truncate query parameters longer than 80 characters.
///
/// These rules ensure that sensitive details (password tokens, one-time
/// codes, personal identifiers) are not persisted in plain text.
fn redact_url_for_history(url: &str) -> String {
    // 1. Remove fragment
    let without_fragment = if let Some(hash_pos) = url.find('#') {
        &url[..hash_pos]
    } else {
        url
    };

    // 2. Redact credentials (user:pass@pattern)
    let without_credentials = if let Some(at_pos) = without_fragment.find('@') {
        // Check that '@' is preceded by something that looks like credentials
        // (scheme://user:pass@)
        if let Some(colon_slash_slash) = without_fragment.find("://") {
            let after_scheme = &without_fragment[colon_slash_slash + 3..];
            if after_scheme.starts_with(|c: char| c.is_alphanumeric() || c == '_' || c == '-')
                && after_scheme[..at_pos - colon_slash_slash - 3].contains(':')
            {
                let before_at = &without_fragment[..colon_slash_slash + 3];
                let after_at = &without_fragment[at_pos + 1..];
                format!("{}[REDACTED]@{}", before_at, after_at)
            } else {
                without_fragment.to_string()
            }
        } else {
            without_fragment.to_string()
        }
    } else {
        without_fragment.to_string()
    };

    // 3. Truncate query parameters if too long
    let truncated_query = if let Some(q_pos) = without_credentials.find('?') {
        let query = &without_credentials[q_pos + 1..];
        if query.len() > 80 {
            format!("{}?{}", &without_credentials[..q_pos], &query[..80])
        } else {
            without_credentials.clone()
        }
    } else {
        without_credentials
    };

    // 4. Final truncation to 120 characters
    let mut result = truncated_query;
    if result.len() > 120 {
        result.truncate(120);
    }

    result
}

// ────────────────────────────────────────────────────────────────────────────
// Timestamp helpers (shared with existing UserRule code)
// ────────────────────────────────────────────────────────────────────────────

/// Returns an ISO-8601 UTC timestamp string.
///
/// Uses `std::time::SystemTime` to avoid pulling in `chrono` as a dependency.
fn chrono_now_iso() -> String {
    use web_time::{Duration, SystemTime, UNIX_EPOCH};

    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or(Duration::ZERO);

    // Compute seconds and sub-second nanos
    let total_secs = now.as_secs();
    let nanos = now.subsec_nanos();

    // Convert to ISO-8601: YYYY-MM-DDTHH:MM:SS[.fraction]Z
    // Use a simple calculation without timezone offsets (UTC)
    let days = total_secs / 86400;
    let time_secs = total_secs % 86400;

    let hours = time_secs / 3600;
    let minutes = (time_secs % 3600) / 60;
    let seconds = time_secs % 60;

    // Calculate year/month/day from days since epoch (1970-01-01)
    let (year, month, day) = days_to_date(days);

    if nanos > 0 {
        format!(
            "{:04}-{:02}-{:02}T{:02}:{:02}:{:02}.{:06}Z",
            year,
            month,
            day,
            hours,
            minutes,
            seconds,
            nanos / 1000
        )
    } else {
        format!(
            "{:04}-{:02}-{:02}T{:02}:{:02}:{:02}Z",
            year, month, day, hours, minutes, seconds
        )
    }
}

/// Convert a number of days since 1970-01-01 to a (year, month, day) tuple.
///
/// Uses a simple linear-search algorithm that is efficient enough for
/// the low call volume in this crate (one call per new `UserRule`).
fn days_to_date(mut days: u64) -> (u64, u64, u64) {
    // Days in each month for common and leap years
    const MONTH_DAYS_COMMON: [u64; 12] = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    const MONTH_DAYS_LEAP: [u64; 12] = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

    let mut year: u64 = 1970;
    loop {
        let days_in_year = if is_leap(year) { 366 } else { 365 };
        if days < days_in_year {
            break;
        }
        days -= days_in_year;
        year += 1;
    }

    let month_days = if is_leap(year) {
        MONTH_DAYS_LEAP
    } else {
        MONTH_DAYS_COMMON
    };
    let mut month: u64 = 1;
    for &md in month_days.iter() {
        if days < md {
            break;
        }
        days -= md;
        month += 1;
    }
    let day = days + 1; // days are 0-indexed, calendar days are 1-indexed

    (year, month, day)
}

fn is_leap(year: u64) -> bool {
    (year % 4 == 0 && year % 100 != 0) || year % 400 == 0
}

// ────────────────────────────────────────────────────────────────────────────
// Tests
// ────────────────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;
    use pg_core::models::ScanResult;
    use pg_policy::decision::{RiskAction, RiskDecision, RiskLevel};
    use pg_url::models::{DomainInfo, NormalizedUrl, ParsedUrl};

    // ── Helper factories ──────────────────────────────────────────────────

    fn make_placeholder_domain() -> DomainInfo {
        DomainInfo {
            registrable_domain: Some("example.com".to_string()),
            tld: Some("com".to_string()),
            public_suffix: Some("com".to_string()),
            subdomain: None,
            labels: vec!["example".to_string(), "com".to_string()],
            subdomain_count: 0,
            is_ip_literal: false,
            is_localhost: false,
        }
    }

    fn make_placeholder_normalized() -> NormalizedUrl {
        NormalizedUrl {
            original: "https://example.com".to_string(),
            scheme: "https".to_string(),
            normalized_host: "example.com".to_string(),
            display_host: "example.com".to_string(),
            port: None,
            normalized_path: "/".to_string(),
            original_path: "/".to_string(),
            normalized_query: None,
            original_query: None,
            query_pairs: vec![],
            fragment: None,
            domain_info: make_placeholder_domain(),
            is_https: true,
            has_credentials: false,
            unicode_host: None,
        }
    }

    fn make_placeholder_parsed() -> ParsedUrl {
        ParsedUrl {
            original: "https://example.com".to_string(),
            scheme: "https".to_string(),
            username: None,
            has_password: false,
            host: "example.com".to_string(),
            port: None,
            path: "/".to_string(),
            query: None,
            query_pairs: vec![],
            fragment: None,
        }
    }

    fn make_safe_decision() -> RiskDecision {
        RiskDecision {
            input_url: "https://example.com".to_string(),
            normalized_host: "example.com".to_string(),
            registrable_domain: Some("example.com".to_string()),
            risk_level: RiskLevel::Safe,
            numeric_score: 0.0,
            action: RiskAction::Allow,
            reasons: vec![],
            matched_signals: vec![],
            override_requirement: None,
            policy_version: "1.0.0".to_string(),
            pack_versions: vec![],
        }
    }

    #[allow(dead_code)]
    fn make_high_risk_decision() -> RiskDecision {
        RiskDecision {
            input_url: "https://phishing.test/evil?token=abc123&secret=xyz".to_string(),
            normalized_host: "phishing.test".to_string(),
            registrable_domain: Some("phishing.test".to_string()),
            risk_level: RiskLevel::High,
            numeric_score: 0.75,
            action: RiskAction::BlockWithOverride,
            reasons: vec![],
            matched_signals: vec![],
            override_requirement: None,
            policy_version: "1.0.0".to_string(),
            pack_versions: vec!["phish-rules-1.0".to_string()],
        }
    }

    fn make_safe_result() -> ScanResult {
        ScanResult {
            decision: make_safe_decision(),
            normalized_url: make_placeholder_normalized(),
            parsed_url: make_placeholder_parsed(),
            rule_match_count: 0,
            scan_duration_ms: Some(5),
        }
    }

    // ── Existing UserRule tests ──────────────────────────────────────────

    #[test]
    fn test_user_rule_action_labels() {
        assert_eq!(UserRuleAction::Allow.label(), "Allow");
        assert_eq!(UserRuleAction::Block.label(), "Block");
    }

    #[test]
    fn test_user_rule_action_is_blocking() {
        assert!(!UserRuleAction::Allow.is_blocking());
        assert!(UserRuleAction::Block.is_blocking());
    }

    #[test]
    fn test_user_rule_new() {
        let rule = UserRule::new("example.com", UserRuleAction::Allow);
        assert_eq!(rule.domain, "example.com");
        assert_eq!(rule.action, UserRuleAction::Allow);
        assert!(!rule.created_at.is_empty(), "created_at should be set");
        assert!(rule.created_at.ends_with('Z'), "timestamp should be UTC");
        assert!(rule.is_allow());
        assert!(!rule.is_block());
    }

    #[test]
    fn test_user_rule_new_block() {
        let rule = UserRule::new("evil.test", UserRuleAction::Block);
        assert_eq!(rule.domain, "evil.test");
        assert_eq!(rule.action, UserRuleAction::Block);
        assert!(rule.is_block());
        assert!(!rule.is_allow());
    }

    #[test]
    fn test_user_rule_new_with_timestamp() {
        let rule =
            UserRule::new_with_timestamp("test.com", UserRuleAction::Allow, "2026-04-27T12:00:00Z");
        assert_eq!(rule.domain, "test.com");
        assert_eq!(rule.created_at, "2026-04-27T12:00:00Z");
    }

    #[test]
    fn test_user_rule_serialization_roundtrip() {
        let rule = UserRule::new_with_timestamp(
            "example.com",
            UserRuleAction::Allow,
            "2026-04-27T12:00:00Z",
        );
        let json = serde_json::to_string(&rule).expect("should serialize");
        let deserialized: UserRule = serde_json::from_str(&json).expect("should deserialize");
        assert_eq!(rule, deserialized);
    }

    #[test]
    fn test_user_rule_serialization_block() {
        let rule = UserRule::new_with_timestamp(
            "evil.test",
            UserRuleAction::Block,
            "2026-04-27T12:00:00Z",
        );
        let json = serde_json::to_string(&rule).expect("should serialize");
        assert!(json.contains("Block"), "JSON should contain Block action");
        let deserialized: UserRule = serde_json::from_str(&json).expect("should deserialize");
        assert_eq!(rule, deserialized);
    }

    #[test]
    fn test_user_rule_summary() {
        let rule = UserRule::new_with_timestamp(
            "example.com",
            UserRuleAction::Allow,
            "2026-04-27T12:00:00Z",
        );
        let summary = rule.summary();
        assert!(summary.contains("Allow"));
        assert!(summary.contains("example.com"));
        assert!(summary.contains("2026-04-27"));
    }

    // ── StorageScannerConfig tests ───────────────────────────────────────

    #[test]
    fn test_storage_scanner_config_default() {
        let config = StorageScannerConfig::default();
        assert_eq!(config.max_input_length, 8192);
        assert!(config.record_duration);
        assert!(config.enable_rule_matching);
        assert!(!config.enable_model_scoring);
        assert_eq!(config.history_retention_days, 30);
        assert_eq!(config.max_history_entries, 1000);
    }

    #[test]
    fn test_storage_scanner_config_methods() {
        let config = StorageScannerConfig::default();
        assert!(config.should_record_duration());
        assert!(config.is_rule_matching_enabled());
        assert_eq!(config.clamped_retention_days(), 30);
        assert_eq!(config.clamped_max_entries(), 1000);
    }

    #[test]
    fn test_storage_scanner_config_clamping() {
        let config = StorageScannerConfig {
            history_retention_days: 0,
            max_history_entries: 5,
            ..Default::default()
        };
        assert_eq!(config.clamped_retention_days(), 1);
        assert_eq!(config.clamped_max_entries(), 10);

        let config = StorageScannerConfig {
            history_retention_days: 999,
            max_history_entries: 2_000_000,
            ..Default::default()
        };
        assert_eq!(config.clamped_retention_days(), 90);
        assert_eq!(config.clamped_max_entries(), 1_000_000);
    }

    #[test]
    fn test_storage_scanner_config_serialization() {
        let config = StorageScannerConfig::default();
        let json = serde_json::to_string(&config).expect("should serialize");
        let deserialized: StorageScannerConfig =
            serde_json::from_str(&json).expect("should deserialize");
        assert_eq!(config, deserialized);
    }

    // ── SettingsEntry tests ──────────────────────────────────────────────

    #[test]
    fn test_settings_entry_new() {
        let entry = SettingsEntry::new("theme_mode", "dark");
        assert_eq!(entry.key, "theme_mode");
        assert_eq!(entry.value, "dark");
    }

    #[test]
    fn test_settings_entry_serialization() {
        let entry = SettingsEntry::new("onboarding_completed", "true");
        let json = serde_json::to_string(&entry).expect("should serialize");
        let deserialized: SettingsEntry = serde_json::from_str(&json).expect("should deserialize");
        assert_eq!(entry, deserialized);
    }

    // ── ScanHistoryEntry tests ───────────────────────────────────────────

    #[test]
    fn test_scan_history_entry_new() {
        let entry = ScanHistoryEntry::new(make_safe_result());
        assert!(entry.scanned_at.ends_with('Z'), "timestamp should be UTC");
        assert_eq!(entry.risk_label(), "Safe");
        assert!(!entry.input_url_redacted.is_empty());
    }

    #[test]
    fn test_scan_history_entry_new_with_details() {
        let result = make_safe_result();
        let entry = ScanHistoryEntry::new_with_details(
            result.clone(),
            "2026-04-27T12:00:00Z",
            "example.com [Safe]",
        );
        assert_eq!(entry.scanned_at, "2026-04-27T12:00:00Z");
        assert_eq!(entry.input_url_redacted, "example.com [Safe]");
        assert!(entry.summary().contains("Safe"));
    }

    #[test]
    fn test_scan_history_entry_registrable_domain() {
        let entry = ScanHistoryEntry::new(make_safe_result());
        assert_eq!(entry.registrable_domain(), Some("example.com"));
    }

    #[test]
    fn test_scan_history_entry_summary() {
        let result = make_safe_result();
        let entry = ScanHistoryEntry::new_with_details(
            result,
            "2026-04-27T12:00:00Z",
            "https://example.com",
        );
        let summary = entry.summary();
        assert!(summary.contains("2026-04-27T12:00:00Z"));
        assert!(summary.contains("example.com"));
        assert!(summary.contains("Safe"));
    }

    #[test]
    fn test_scan_history_entry_serialization() {
        let entry = ScanHistoryEntry::new_with_details(
            make_safe_result(),
            "2026-04-27T12:00:00Z",
            "https://example.com",
        );
        let json = serde_json::to_string(&entry).expect("should serialize");
        let deserialized: ScanHistoryEntry =
            serde_json::from_str(&json).expect("should deserialize");
        assert_eq!(entry.scanned_at, deserialized.scanned_at);
        assert_eq!(entry.input_url_redacted, deserialized.input_url_redacted);
        assert_eq!(
            entry.scan_result.decision.input_url,
            deserialized.scan_result.decision.input_url,
        );
    }

    // ── OverrideLogEntry tests ───────────────────────────────────────────

    #[test]
    fn test_override_log_entry_new() {
        let entry = OverrideLogEntry::new(
            RiskLevel::High,
            RiskAction::BlockWithOverride,
            Some("I trust this site".to_string()),
            None,
            "phishing.test [REDACTED]".to_string(),
        );
        assert!(entry.timestamp.ends_with('Z'));
        assert_eq!(entry.original_risk_level, RiskLevel::High);
        assert_eq!(entry.override_reason, Some("I trust this site".to_string()));
        assert!(entry.expiry.is_none());
        assert!(!entry.has_expiry());
    }

    #[test]
    fn test_override_log_entry_new_with_timestamp() {
        let entry = OverrideLogEntry::new_with_timestamp(
            "2026-04-27T12:00:00Z",
            RiskLevel::Critical,
            RiskAction::BlockWithOverride,
            None,
            Some("2026-04-27T12:00:30Z".to_string()),
            "phishing.test".to_string(),
        );
        assert_eq!(entry.timestamp, "2026-04-27T12:00:00Z");
        assert_eq!(entry.expiry, Some("2026-04-27T12:00:30Z".to_string()));
        assert!(entry.has_expiry());
    }

    #[test]
    fn test_override_log_entry_summary() {
        let entry = OverrideLogEntry::new_with_timestamp(
            "2026-04-27T12:00:00Z",
            RiskLevel::High,
            RiskAction::BlockWithOverride,
            Some("I know what I'm doing".to_string()),
            None,
            "phishing.test".to_string(),
        );
        let summary = entry.summary();
        assert!(summary.contains("High"));
        assert!(summary.contains("phishing.test"));
    }

    #[test]
    fn test_override_log_entry_serialization() {
        let entry = OverrideLogEntry::new_with_timestamp(
            "2026-04-27T12:00:00Z",
            RiskLevel::High,
            RiskAction::BlockWithOverride,
            Some("Trusted domain".to_string()),
            None,
            "phishing.test".to_string(),
        );
        let json = serde_json::to_string(&entry).expect("should serialize");
        let deserialized: OverrideLogEntry =
            serde_json::from_str(&json).expect("should deserialize");
        assert_eq!(entry, deserialized);
    }

    #[test]
    fn test_override_log_entry_no_reason() {
        let entry = OverrideLogEntry::new_with_timestamp(
            "2026-04-27T12:00:00Z",
            RiskLevel::Medium,
            RiskAction::WarnWithContinue,
            None,
            None,
            "suspicious-link.test".to_string(),
        );
        assert!(entry.override_reason.is_none());
    }

    // ── URL redaction tests ──────────────────────────────────────────────

    #[test]
    fn test_redact_url_simple() {
        let redacted = redact_url_for_history("https://example.com/page");
        assert_eq!(redacted, "https://example.com/page");
    }

    #[test]
    fn test_redact_url_strips_fragment() {
        let redacted = redact_url_for_history("https://example.com/page#section1");
        assert_eq!(redacted, "https://example.com/page");
    }

    #[test]
    fn test_redact_url_truncates_long() {
        let long = format!("https://example.com/{}", "a".repeat(200));
        let redacted = redact_url_for_history(&long);
        assert!(redacted.len() <= 120);
        assert!(redacted.starts_with("https://example.com/"));
    }

    #[test]
    fn test_redact_url_truncates_long_query() {
        let long_query = format!("https://example.com/path?param={}", "x".repeat(100));
        let redacted = redact_url_for_history(&long_query);
        assert!(redacted.contains('?'));
        let query_part = redacted.split('?').nth(1).unwrap_or("");
        assert!(
            query_part.len() <= 80,
            "query should be truncated to 80 chars, got {}",
            query_part.len()
        );
    }

    #[test]
    fn test_redact_url_credentials() {
        let redacted = redact_url_for_history("https://user:pass@evil.test/login");
        assert!(
            redacted.contains("[REDACTED]"),
            "credentials should be redacted"
        );
        assert!(redacted.contains("@"), "at sign should remain");
    }

    // ── Existing timestamp/date helper tests ──────────────────────────────

    #[test]
    fn test_days_to_date_epoch() {
        let (y, m, d) = days_to_date(0);
        assert_eq!(y, 1970);
        assert_eq!(m, 1);
        assert_eq!(d, 1);
    }

    #[test]
    fn test_days_to_date_known() {
        let (y, m, d) = days_to_date(20573);
        assert_eq!(y, 2026);
        assert!(m >= 1 && m <= 12, "month should be valid, got {}", m);
        assert!(d >= 1 && d <= 31, "day should be valid, got {}", d);
    }

    #[test]
    fn test_is_leap() {
        assert!(is_leap(2000));
        assert!(is_leap(2024));
        assert!(!is_leap(2023));
        assert!(!is_leap(1900));
    }

    #[test]
    fn test_chrono_now_iso_format() {
        let ts = chrono_now_iso();
        assert!(
            ts.len() >= 20,
            "ISO-8601 timestamp should be at least 20 chars, got: {}",
            ts
        );
        assert!(ts.ends_with('Z'), "should end with Z, got: {}", ts);
        assert!(ts.contains('T'), "should contain T separator");
        assert!(ts.contains(':'), "should contain time colons");
    }

    // ── PackMetadata re-export smoke test ────────────────────────────────

    #[test]
    fn test_pack_metadata_re_export() {
        let metadata = PackMetadata {
            pack_id: "re-export-test".to_string(),
            pack_type: pg_update::PackType::RulePack,
            version: "1.0.0".to_string(),
            activation_date: "2026-04-27T12:00:00Z".to_string(),
            rollback_available: false,
            author: None,
            description: None,
            active_path: None,
        };
        assert_eq!(metadata.pack_id, "re-export-test");
    }
}
