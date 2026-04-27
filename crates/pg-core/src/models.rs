//! Core scan data models for the `pg-core` crate.
//!
//! Defines the top-level scan result and scanner configuration that
//! platform consumers (browser, mobile, desktop) interact with after
//! scanning a URL through the shared detection core.

use serde::{Deserialize, Serialize};

use pg_policy::decision::RiskDecision;
use pg_url::models::{NormalizedUrl, ParsedUrl};

/// The maximum input length for URLs accepted by the scanner.
///
/// Matches pg-url's MAX_URL_LENGTH to avoid double-definition.
pub const MAX_URL_LENGTH: usize = pg_url::MAX_URL_LENGTH;

/// The complete result of scanning a URL through the shared detection core.
///
/// Wraps the `RiskDecision` from the policy engine with additional metadata
/// about the scan itself, such as the parsed/normalized URL representations.
///
/// Platform consumers use `decision` to determine UI behavior (allow, warn,
/// block) and can access `normalized_url` and `parsed_url` for display needs
/// (e.g., showing the registrable domain in a warning page).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScanResult {
    /// The risk decision produced by the policy engine.
    ///
    /// This is the primary output that determines UI behavior:
    /// - `action` tells the platform what to do (allow, warn, block).
    /// - `risk_level` indicates the severity.
    /// - `reasons` explain why the decision was reached.
    /// - `matched_signals` provide detailed signal metadata.
    pub decision: RiskDecision,

    /// The normalized URL representation.
    ///
    /// Contains the normalized host, domain info (eTLD+1), port, path,
    /// and other fields useful for display and further analysis.
    pub normalized_url: NormalizedUrl,

    /// The parsed URL representation.
    ///
    /// Preserves the original input for display purposes while providing
    /// structured access to all URL components.
    pub parsed_url: ParsedUrl,

    /// The number of rule matches found during scanning.
    pub rule_match_count: usize,

    /// Approximate wall-clock time for the full scan in milliseconds.
    ///
    /// This is a best-effort measurement. Platform consumers may use it
    /// for diagnostics or performance monitoring. Always `Some` for scans
    /// completed via `scan_url()`.
    pub scan_duration_ms: Option<u64>,
}

impl ScanResult {
    /// Returns `true` if the scan decision blocks the navigation or action.
    pub fn is_blocking(&self) -> bool {
        self.decision.is_blocking()
    }

    /// Returns `true` if the scan decision should show a warning to the user.
    pub fn shows_warning(&self) -> bool {
        self.decision.shows_warning()
    }

    /// Returns `true` if the scan decision is safe and requires no action.
    pub fn is_safe(&self) -> bool {
        self.decision.is_safe()
    }

    /// Returns a one-line summary string suitable for logging or diagnostics.
    pub fn summary(&self) -> String {
        format!(
            "ScanResult[{}] score={:.2} action={:?} rules={} duration={}ms",
            self.decision.risk_level.label(),
            self.decision.numeric_score,
            self.decision.action,
            self.rule_match_count,
            self.scan_duration_ms.unwrap_or(0),
        )
    }
}

/// Configuration for the scanner.
///
/// Controls input validation limits, feature toggles, and behaviour knobs
/// that affect how the shared detection core scans URLs. Platform consumers
/// may construct a `ScannerConfig` and pass it to the `Scanner` constructor.
///
/// # Default
///
/// `ScannerConfig::default()` returns a sensible V1 configuration:
/// - URLs up to 8192 characters are accepted.
/// - Explanations are included in the scan result.
/// - Feature extraction uses the standard default settings.
#[derive(Debug, Clone)]
pub struct ScannerConfig {
    /// The maximum URL length accepted by the scanner (in bytes/characters).
    ///
    /// URLs exceeding this length return `ScanError::InputInvalid`.
    /// Defaults to `MAX_URL_LENGTH` (8192).
    pub max_input_length: usize,

    /// Whether to include the normalized and parsed URL in the scan result.
    ///
    /// When `true` (default), `ScanResult` includes both `normalized_url`
    /// and `parsed_url`. Set to `false` to reduce memory if not needed.
    pub include_url_representations: bool,

    /// Whether to record approximate scan duration.
    ///
    /// When `true` (default), the scanner measures wall-clock time and
    /// includes it in `ScanResult::scan_duration_ms`.
    pub record_duration: bool,
}

impl Default for ScannerConfig {
    fn default() -> Self {
        Self {
            max_input_length: MAX_URL_LENGTH,
            include_url_representations: true,
            record_duration: true,
        }
    }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;
    use pg_policy::decision::{RiskAction, RiskDecision, RiskLevel};
    use pg_url::models::DomainInfo;

    fn make_placeholder_domain() -> DomainInfo {
        DomainInfo {
            registrable_domain: None,
            tld: None,
            public_suffix: None,
            subdomain: None,
            labels: vec![],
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

    #[test]
    fn test_default_config() {
        let config = ScannerConfig::default();
        assert_eq!(config.max_input_length, MAX_URL_LENGTH);
        assert!(config.include_url_representations);
        assert!(config.record_duration);
    }

    #[test]
    fn test_scan_result_safe() {
        let result = ScanResult {
            decision: make_safe_decision(),
            normalized_url: make_placeholder_normalized(),
            parsed_url: make_placeholder_parsed(),
            rule_match_count: 0,
            scan_duration_ms: Some(5),
        };

        assert!(result.is_safe());
        assert!(!result.is_blocking());
        assert!(!result.shows_warning());
        assert!(result.summary().contains("Safe"));
    }

    #[test]
    fn test_scan_result_summary_contains_duration() {
        let result = ScanResult {
            decision: make_safe_decision(),
            normalized_url: make_placeholder_normalized(),
            parsed_url: make_placeholder_parsed(),
            rule_match_count: 2,
            scan_duration_ms: Some(42),
        };

        let summary = result.summary();
        assert!(summary.contains("duration=42ms"), "summary should include duration: {}", summary);
        assert!(summary.contains("rules=2"), "summary should include rule count: {}", summary);
    }

    #[test]
    fn test_scan_result_default_duration() {
        let result = ScanResult {
            decision: make_safe_decision(),
            normalized_url: make_placeholder_normalized(),
            parsed_url: make_placeholder_parsed(),
            rule_match_count: 0,
            scan_duration_ms: None,
        };

        assert!(!result.is_blocking());
        let summary = result.summary();
        assert!(summary.contains("duration=0"), "should handle None duration: {}", summary);
    }

    #[test]
    fn test_max_url_length_constant() {
        assert_eq!(MAX_URL_LENGTH, 8192);
    }

    #[test]
    fn test_scan_result_serialization_roundtrip() {
        let result = ScanResult {
            decision: make_safe_decision(),
            normalized_url: make_placeholder_normalized(),
            parsed_url: make_placeholder_parsed(),
            rule_match_count: 0,
            scan_duration_ms: Some(5),
        };

        let json = serde_json::to_string(&result).expect("should serialize");
        let deserialized: ScanResult = serde_json::from_str(&json).expect("should deserialize");
        assert_eq!(result.decision.risk_level, deserialized.decision.risk_level);
        assert_eq!(result.rule_match_count, deserialized.rule_match_count);
    }
}
