//! Maps technical risk signals to plain-language local explanations.
//!
//! # Overview
//!
//! `pg-explain` converts the feature signals extracted by `pg-features` and the
//! rule matches from `pg-rules` into structured, human-readable explanations
//! that tell the user *why* a URL was flagged.
//!
//! # Design Principles
//!
//! - **Privacy-preserving**: No raw credentials, query values, or full URLs in output.
//! - **Deterministic**: Same input produces identical explanations.
//! - **Localizable**: Templates use plain strings replaceable with translations.
//! - **Layered**: Feature signals and rule matches are combined into a single
//!   ordered explanation, sorted by severity (most important first).
//!
//! # Entry Point
//!
//! The primary entry point is [`generate_explanation`], which takes extracted
//! `UrlFeatures` and optional rule matches, and returns a structured `Explanation`.

pub mod models;
pub mod reasons;
pub mod redact;
pub mod templates;

use models::{Explanation, ExplanationEntry};
use pg_features::models::UrlFeatures;
use pg_rules::RuleMatch;

use crate::reasons::{entries_from_features, entries_from_rule_matches};

/// Generate a complete explanation from URL features and optional rule matches.
///
/// Combines signal-based explanations (from feature flags) with rule-based
/// explanations, sorts them by severity (most dangerous first), and attaches
/// summary metadata.
///
/// # Arguments
///
/// * `features` - The extracted URL features from `pg-features`.
/// * `rule_matches` - Optional list of rule matches from `pg-rules::evaluate()`.
///
/// # Returns
///
/// An `Explanation` containing:
/// - Ordered list of `ExplanationEntry` values (highest severity first).
/// - A `verdict_label` summarizing the overall outcome.
/// - The `max_severity` level detected.
///
/// # Examples
///
/// ```rust
/// use pg_features::extract_from_raw;
/// use pg_features::models::ScanContext;
/// use pg_explain::generate_explanation;
///
/// let features = extract_from_raw(
///     "https://secure-paypal-login.attacker.test/verify/password?token=abc123",
///     Some(ScanContext::BrowserClick),
/// ).unwrap();
///
/// let explanation = generate_explanation(&features, None);
/// assert!(!explanation.entries.is_empty());
/// // Highest severity should be a blocking-level signal
/// let max = &explanation.max_severity;
/// assert!(max == "High" || max == "Critical");
/// ```
pub fn generate_explanation(
    features: &UrlFeatures,
    rule_matches: Option<&[RuleMatch]>,
) -> Explanation {
    let mut entries: Vec<ExplanationEntry> = Vec::new();

    // 1. Add explanations from feature signals
    entries.extend(entries_from_features(features));

    // 2. Add explanations from rule matches (if provided)
    if let Some(matches) = rule_matches {
        entries.extend(entries_from_rule_matches(matches));
    }

    // 3. Sort by severity: Critical > High > Medium > Low > Safe
    entries.sort_by(|a, b| severity_rank(&b.severity).cmp(&severity_rank(&a.severity)));

    // 4. Determine max severity and verdict
    let max_severity = entries
        .first()
        .map(|e| e.severity.clone())
        .unwrap_or_else(|| "Safe".to_string());

    let verdict_label = verdict_from_severity(&max_severity);

    Explanation {
        entries,
        verdict_label,
        max_severity,
    }
}

/// Compute a numeric rank for a severity label for sorting.
fn severity_rank(severity: &str) -> u8 {
    match severity {
        "Critical" => 5,
        "High" => 4,
        "Medium" => 3,
        "Low" => 2,
        "Safe" => 1,
        _ => 0,
    }
}

/// Map a severity label to a user-facing verdict.
fn verdict_from_severity(severity: &str) -> String {
    match severity {
        "Critical" | "High" => "Blocked \u{2014} Dangerous website detected".to_string(),
        "Medium" => "Warning \u{2014} Proceed with caution".to_string(),
        "Low" => "Low risk \u{2014} Exercise normal caution".to_string(),
        "Safe" => "Safe \u{2014} No issues detected".to_string(),
        _ => "Unknown".to_string(),
    }
}

/// Returns the crate name for Sprint 0 smoke tests.
pub fn crate_name() -> &'static str {
    "pg-explain"
}

#[cfg(test)]
mod tests {
    use super::*;
    use pg_features::extract_from_raw;
    use pg_features::models::ScanContext;
    use pg_rules::evaluate;

    #[test]
    fn smoke() {
        assert_eq!(crate::crate_name(), "pg-explain");
    }

    #[test]
    fn test_explain_phishing_url() {
        let features = extract_from_raw(
            "https://secure-paypal-login.attacker.test/verify/password?token=abc123",
            Some(ScanContext::BrowserClick),
        )
        .expect("should parse");

        let rule_matches = evaluate(&features);
        let explanation = generate_explanation(&features, Some(&rule_matches));

        // Should have multiple explanation entries
        assert!(!explanation.entries.is_empty(), "phishing URL should generate entries");

        // Max severity should be High or Critical
        assert!(
            explanation.max_severity == "High" || explanation.max_severity == "Critical",
            "expected High or Critical severity, got: {}",
            explanation.max_severity
        );

        // Verdict should indicate blocking
        assert!(
            explanation.verdict_label.contains("Blocked"),
            "verdict should indicate blocking: {}",
            explanation.verdict_label
        );
    }

    #[test]
    fn test_explain_legitimate_url() {
        let features = extract_from_raw(
            "https://www.google.com/search?q=rust+programming",
            Some(ScanContext::BrowserClick),
        )
        .expect("should parse");

        let explanation = generate_explanation(&features, None);

        // Legitimate URL should have no blocking entries
        for entry in &explanation.entries {
            assert!(
                entry.is_block == false,
                "legitimate URL should not have blocking entries. Got: {:?}",
                entry
            );
        }
    }

    #[test]
    fn test_explain_ip_literal() {
        let features = extract_from_raw(
            "http://192.168.1.1/admin",
            Some(ScanContext::Background),
        )
        .expect("should parse");

        let rule_matches = evaluate(&features);
        let explanation = generate_explanation(&features, Some(&rule_matches));

        // Should detect IP literal and missing HTTPS
        let reason_codes: Vec<&str> = explanation
            .entries
            .iter()
            .map(|e| e.reason_code.as_str())
            .collect();

        assert!(
            reason_codes.contains(&"ip_literal_host"),
            "should include ip_literal_host reason. Got: {:?}",
            reason_codes
        );
        assert!(
            reason_codes.contains(&"missing_https"),
            "should include missing_https reason. Got: {:?}",
            reason_codes
        );
    }

    #[test]
    fn test_explain_shortener() {
        let features = extract_from_raw(
            "https://bit.ly/abc123",
            Some(ScanContext::Sms),
        )
        .expect("should parse");

        let rule_matches = evaluate(&features);
        let explanation = generate_explanation(&features, Some(&rule_matches));

        let reason_codes: Vec<&str> = explanation
            .entries
            .iter()
            .map(|e| e.reason_code.as_str())
            .collect();

        assert!(
            reason_codes.contains(&"known_shortener"),
            "should include known_shortener reason. Got: {:?}",
            reason_codes
        );
    }

    #[test]
    fn test_explain_without_rule_matches() {
        let features = extract_from_raw(
            "http://192.168.1.1/admin",
            Some(ScanContext::Background),
        )
        .expect("should parse");

        // Generate explanation WITHOUT rule matches (only feature signals)
        let explanation = generate_explanation(&features, None);

        // Should still generate entries from features alone
        assert!(!explanation.entries.is_empty(), "features alone should generate entries");

        let reason_codes: Vec<&str> = explanation
            .entries
            .iter()
            .map(|e| e.reason_code.as_str())
            .collect();

        assert!(
            reason_codes.contains(&"ip_literal_host"),
            "should include ip_literal_host from features. Got: {:?}",
            reason_codes
        );
    }

    #[test]
    fn test_entries_sorted_by_severity() {
        let features = extract_from_raw(
            "http://secure-paypal-login.attacker.test/verify/password?token=abc123",
            Some(ScanContext::BrowserClick),
        )
        .expect("should parse");

        let explanation = generate_explanation(&features, None);

        // Entries should be sorted highest severity first
        for window in explanation.entries.windows(2) {
            let rank_a = severity_rank(&window[0].severity);
            let rank_b = severity_rank(&window[1].severity);
            assert!(
                rank_a >= rank_b,
                "entries should be sorted by severity descending. {:?} precedes {:?}",
                window[0].severity,
                window[1].severity
            );
        }
    }

    #[test]
    fn test_explain_safe_url_no_entries() {
        let features = extract_from_raw(
            "https://example.com",
            Some(ScanContext::BrowserNavigation),
        )
        .expect("should parse");

        let explanation = generate_explanation(&features, None);

        // A simple HTTPS URL with no suspicious features should have no entries
        assert!(
            explanation.entries.is_empty(),
            "safe URL should have no explanation entries. Got: {:?}",
            explanation.entries
        );

        assert_eq!(explanation.max_severity, "Safe");
        assert!(explanation.verdict_label.contains("Safe"));
    }

    #[test]
    fn test_explain_serialization() {
        let features = extract_from_raw(
            "https://secure-paypal-login.attacker.test/verify?token=abc123",
            Some(ScanContext::BrowserClick),
        )
        .expect("should parse");

        let explanation = generate_explanation(&features, None);

        // Explanation should be serializable to JSON
        let json = serde_json::to_string(&explanation).expect("should serialize");
        let deserialized: Explanation = serde_json::from_str(&json).expect("should deserialize");
        assert_eq!(explanation, deserialized);
    }

    #[test]
    fn test_explain_with_rules_and_features() {
        // Test that combining both rule matches and feature signals produces
        // a complete explanation
        let features = extract_from_raw(
            "https://secure-paypal-login.attacker.test/verify/password?token=abc123",
            Some(ScanContext::BrowserClick),
        )
        .expect("should parse");

        let rule_matches = evaluate(&features);
        let explanation = generate_explanation(&features, Some(&rule_matches));

        // Explanation should have entries from both sources
        assert!(
            explanation.entries.len() >= 3,
            "should have at least 3 entries (features + rules). Got: {}",
            explanation.entries.len()
        );
    }

    #[test]
    fn test_redact_module_accessible() {
        // Verify the redact module is accessible through the crate
        use crate::redact::redact_domain;
        assert_eq!(redact_domain("example.com"), "e***e.com");
    }

    #[test]
    fn test_explain_embedded_credentials() {
        let features = extract_from_raw(
            "https://user:pass@example.test/login",
            Some(ScanContext::BrowserClick),
        )
        .expect("should parse");

        let explanation = generate_explanation(&features, None);

        let reason_codes: Vec<&str> = explanation
            .entries
            .iter()
            .map(|e| e.reason_code.as_str())
            .collect();

        assert!(
            reason_codes.contains(&"embedded_credentials"),
            "should include embedded_credentials for URL with credentials. Got: {:?}",
            reason_codes
        );
    }

    #[test]
    fn test_explain_ip_with_subdomain_and_path() {
        let features = extract_from_raw(
            "http://192.168.1.1/admin/login",
            Some(ScanContext::Background),
        )
        .expect("should parse");

        let explanation = generate_explanation(&features, None);

        let reason_codes: Vec<&str> = explanation
            .entries
            .iter()
            .map(|e| e.reason_code.as_str())
            .collect();

        assert!(
            reason_codes.contains(&"ip_literal_host"),
            "should include ip_literal_host. Got: {:?}",
            reason_codes
        );
        assert!(
            reason_codes.contains(&"missing_https"),
            "should include missing_https. Got: {:?}",
            reason_codes
        );
    }

    #[test]
    fn test_verdict_mapping() {
        assert!(verdict_from_severity("Critical").contains("Blocked"));
        assert!(verdict_from_severity("High").contains("Blocked"));
        assert!(verdict_from_severity("Medium").contains("Warning"));
        assert!(verdict_from_severity("Low").contains("Low risk"));
        assert!(verdict_from_severity("Safe").contains("Safe"));
        assert_eq!(verdict_from_severity("Unknown"), "Unknown");
    }

    #[test]
    fn test_severity_rank_ordering() {
        assert!(severity_rank("Critical") > severity_rank("High"));
        assert!(severity_rank("High") > severity_rank("Medium"));
        assert!(severity_rank("Medium") > severity_rank("Low"));
        assert!(severity_rank("Low") > severity_rank("Safe"));
        assert_eq!(severity_rank("Unknown"), 0);
    }
}
