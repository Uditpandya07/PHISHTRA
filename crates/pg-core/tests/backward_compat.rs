//! Backward compatibility tests for the `pg-core` public API.
//!
//! This integration test implements **S6-T8** — it validates that the full
//! scan pipeline produces stable output matching the expected schema.
//! Any breaking change to `ScanResult`, `RiskDecision`, `RiskLevel`,
//! `RiskAction`, `ScanContext`, or `ScannerConfig` must be reflected here
//! and approved via cross-agent acknowledgement.
//!
//! # What This Test Does
//!
//! 1. Creates a `Scanner` with default configuration.
//! 2. Scans a predefined corpus of URLs (safe, phishing, malformed).
//! 3. Verifies that the `ScanResult` JSON serialization contains all
//!    expected field names and types.
//! 4. Verifies that field presence and structure match the frozen schema.
//!
//! # When This Test Fails
//!
//! If this test fails, it means the public API has changed in a way that
//! would break platform consumers (browser extension, Android, iOS, desktop).
//! This requires:
//! - A major version bump of `PG_CORE_API_VERSION`.
//! - Cross-agent acknowledgement from all platform agents.
//! - Updating this test to match the new schema.
//! - Documenting the migration in `docs/core/API_CHANGELOG.md`.

use pg_core::context::ScanContext;
use pg_core::errors::ScanError;
use pg_core::models::ScannerConfig;
use pg_core::scanner::Scanner;
use pg_core::PG_CORE_API_VERSION;
use pg_model::NoModelScoreProvider;
use pg_policy::decision::{OverrideRequirement, RiskAction, RiskLevel};
use pg_policy::{PolicyConfig, PolicyEngine};

// ────────────────────────────────────────────────────────────────────────────
// Schema Verification — Field Name & Type Assertions
// ────────────────────────────────────────────────────────────────────────────

/// Verify that the `ScanResult` JSON structure contains all expected fields
/// with the correct types.
#[test]
fn test_scan_result_json_schema_stable() {
    let scanner = create_default_scanner();

    let result = scanner
        .scan_url("https://example.com", Some(ScanContext::BrowserClick))
        .expect("scan_url should succeed for valid URL");

    // Serialise to JSON for schema inspection
    let json = serde_json::to_value(&result).expect("ScanResult should serialise to JSON");

    // Top-level fields
    assert!(
        json.get("decision").is_some(),
        "ScanResult must have 'decision' field"
    );
    assert!(
        json.get("normalized_url").is_some(),
        "ScanResult must have 'normalized_url' field"
    );
    assert!(
        json.get("parsed_url").is_some(),
        "ScanResult must have 'parsed_url' field"
    );
    assert!(
        json.get("rule_match_count").is_some(),
        "ScanResult must have 'rule_match_count' field"
    );
    assert!(
        json.get("scan_duration_ms").is_some(),
        "ScanResult must have 'scan_duration_ms' field"
    );

    // Check types of top-level fields
    assert!(json["decision"].is_object(), "'decision' must be an object");
    assert!(
        json["normalized_url"].is_object(),
        "'normalized_url' must be an object"
    );
    assert!(
        json["parsed_url"].is_object(),
        "'parsed_url' must be an object"
    );
    assert!(
        json["rule_match_count"].is_number(),
        "'rule_match_count' must be a number"
    );
    assert!(
        json["scan_duration_ms"].is_number() || json["scan_duration_ms"].is_null(),
        "'scan_duration_ms' must be a number or null"
    );
}

/// Verify the `RiskDecision` JSON schema within `ScanResult`.
#[test]
fn test_risk_decision_json_schema_stable() {
    let scanner = create_default_scanner();

    let result = scanner
        .scan_url("https://example.com", Some(ScanContext::BrowserClick))
        .expect("scan_url should succeed");

    let json =
        serde_json::to_value(&result.decision).expect("RiskDecision should serialise to JSON");

    // Required fields (must always be present)
    let required_fields = [
        "input_url",
        "normalized_host",
        "risk_level",
        "numeric_score",
        "action",
        "reasons",
        "matched_signals",
        "policy_version",
        "pack_versions",
    ];
    for field in &required_fields {
        assert!(
            json.get(*field).is_some(),
            "RiskDecision must have '{}' field",
            field
        );
    }

    // Check field types
    assert!(
        json["risk_level"].is_string(),
        "'risk_level' must be a string"
    );
    assert!(json["action"].is_string(), "'action' must be a string");
    assert!(
        json["numeric_score"].is_number(),
        "'numeric_score' must be a number"
    );
    assert!(json["reasons"].is_array(), "'reasons' must be an array");
    assert!(
        json["matched_signals"].is_array(),
        "'matched_signals' must be an array"
    );
    assert!(
        json["policy_version"].is_string(),
        "'policy_version' must be a string"
    );

    // override_requirement is optional (may be null or absent)
    if let Some(ovr) = json.get("override_requirement") {
        assert!(
            ovr.is_object() || ovr.is_null(),
            "'override_requirement' must be an object or null"
        );
    }

    // Verify individual reason structure if present
    if let Some(reasons) = json["reasons"].as_array() {
        for reason in reasons {
            assert!(reason.is_object(), "Each reason must be an object");
            assert!(
                reason.get("reason_code").is_some(),
                "Each reason must have 'reason_code'"
            );
            assert!(
                reason.get("description").is_some(),
                "Each reason must have 'description'"
            );
            assert!(
                reason.get("severity").is_some(),
                "Each reason must have 'severity'"
            );
            assert!(
                reason.get("category").is_some(),
                "Each reason must have 'category'"
            );
        }
    }
}

/// Verify that `ScanResult` contains the expected decision for a known
/// safe URL — regression prevention.
#[test]
fn test_known_safe_url_produces_safe_decision() {
    let scanner = create_default_scanner();

    let result = scanner
        .scan_url("https://example.com", Some(ScanContext::BrowserClick))
        .expect("scan_url should succeed");

    // The default rules-only mode should produce a safe decision for example.com
    assert!(
        result.is_safe(),
        "Known safe URL (example.com) should be safe, got {:?} (score: {})",
        result.decision.risk_level,
        result.decision.numeric_score
    );
}

/// Verify that a malicious-looking URL produces a non-safe decision.
#[test]
fn test_suspicious_url_produces_warning() {
    let scanner = create_default_scanner();

    let result = scanner
        .scan_url(
            "https://secure-paypal-login.attacker.test/verify/password",
            Some(ScanContext::BrowserClick),
        )
        .expect("scan_url should succeed");

    // Should trigger a warning-level decision
    assert!(
        result.shows_warning(),
        "Suspicious URL should produce a warning decision, got {:?} (score: {})",
        result.decision.risk_level,
        result.decision.numeric_score
    );
}

/// Verify that `ScannerConfig` fields are stable and accessible.
#[test]
fn test_scanner_config_fields_stable() {
    let config = ScannerConfig::default();

    // Verify all V1 config fields compile
    let _ = config.max_input_length;
    let _ = config.include_url_representations;
    let _ = config.record_duration;

    // Verify sensible defaults
    assert!(
        config.max_input_length > 0,
        "max_input_length should be positive"
    );
    assert!(
        config.include_url_representations,
        "include_url_representations should default to true"
    );
}

/// Verify that `ScanContext` enum variants are stable.
#[test]
fn test_scan_context_variants_stable() {
    let _ = ScanContext::Unknown;
    let _ = ScanContext::Background;
    let _ = ScanContext::BrowserClick;
    let _ = ScanContext::BrowserNavigation;
    let _ = ScanContext::ClipboardPaste;
    let _ = ScanContext::QrCode;
    let _ = ScanContext::Notification;
    let _ = ScanContext::Sms;
    let _ = ScanContext::Share;
    let _ = ScanContext::ManualEntry;
}

/// Verify that `RiskLevel` enum variants are stable.
#[test]
fn test_risk_level_variants_stable() {
    let _ = RiskLevel::Safe;
    let _ = RiskLevel::Low;
    let _ = RiskLevel::Medium;
    let _ = RiskLevel::High;
    let _ = RiskLevel::Critical;
}

/// Verify that `RiskAction` enum variants are stable.
#[test]
fn test_risk_action_variants_stable() {
    let _ = RiskAction::Allow;
    let _ = RiskAction::PassiveNotice;
    let _ = RiskAction::WarnWithContinue;
    let _ = RiskAction::BlockWithOverride;
    let _ = RiskAction::BlockNoOverride;
}

/// Verify the API version constant is a valid semver string.
#[test]
fn test_api_version_is_valid_semver() {
    let version = PG_CORE_API_VERSION;
    assert!(!version.is_empty(), "PG_CORE_API_VERSION must not be empty");

    let parts: Vec<&str> = version.split('.').collect();
    assert_eq!(
        parts.len(),
        3,
        "PG_CORE_API_VERSION must be semver (x.y.z), got: {}",
        version
    );

    for part in &parts {
        let _value: u32 = part.parse().unwrap_or_else(|_| {
            panic!(
                "Each semver component must be a u32, got: '{}' in '{}'",
                part, version
            )
        });
    }
}

/// Run a full pipeline scan on multiple known-safe URLs and verify all
/// produce a safe decision — regression prevention for false positives.
#[test]
fn test_multiple_safe_urls_produce_safe_decisions() {
    let scanner = create_default_scanner();

    let safe_urls = [
        "https://www.google.com",
        "https://www.github.com",
        "https://www.wikipedia.org",
        "https://stackoverflow.com",
        "https://www.microsoft.com",
        "https://news.ycombinator.com",
        "https://docs.rs",
        "https://crates.io",
    ];

    for url in &safe_urls {
        let result = scanner
            .scan_url(url, Some(ScanContext::BrowserClick))
            .unwrap_or_else(|e| panic!("scan_url({}) should succeed: {}", url, e));

        assert!(
            result.is_safe(),
            "Known safe URL '{}' should be safe, got {:?} (score: {})",
            url,
            result.decision.risk_level,
            result.decision.numeric_score,
        );
    }
}

/// Verify that the `ScanError` types map correctly — all error variants exist.
#[test]
fn test_scan_error_variants_exist() {
    fn assert_error_variant(err: ScanError) -> String {
        match err {
            ScanError::InputInvalid(_) => "InputInvalid".to_string(),
            ScanError::UrlParse(_) => "UrlParse".to_string(),
            ScanError::RuleEngine(_) => "RuleEngine".to_string(),
            ScanError::ModelScore(_) => "ModelScore".to_string(),
            ScanError::Policy(_) => "Policy".to_string(),
            ScanError::Explanation(_) => "Explanation".to_string(),
            ScanError::Internal(_) => "Internal".to_string(),
        }
    }

    assert_eq!(
        assert_error_variant(ScanError::InputInvalid("test".into())),
        "InputInvalid"
    );
    assert_eq!(
        assert_error_variant(ScanError::Internal("test".into())),
        "Internal"
    );
}

/// Verify the full scan pipeline doesn't panic on any input type.
#[test]
fn test_scan_pipeline_no_panic() {
    let scanner = create_default_scanner();

    let test_inputs: Vec<String> = vec![
        "http://example.com".into(),
        "https://example.com".into(),
        "https://example.com/path/to/resource?query=value&foo=bar".into(),
        "https://user:pass@example.com".into(),
        "https://example.com:8080/path".into(),
        "https://xn--bcher-kva.example.com".into(),
        "https://192.168.1.1".into(),
        "".into(),
        "not-a-url".into(),
        "   ".into(),
        "https://".into(),
        "http://localhost".into(),
        "http://localhost:3000".into(),
        "http://intranet.local".into(),
        format!("https://example.com/{}", "a".repeat(5000)),
    ];

    for input in &test_inputs {
        let _ = scanner.scan_url(input, Some(ScanContext::Background));
    }
}

/// Verify that `OverrideRequirement` serializes correctly.
#[test]
fn test_override_requirement_serialization() {
    let req = OverrideRequirement::timeout(5, "You must wait 5 seconds before proceeding");
    let json = serde_json::to_value(&req).expect("should serialize");

    assert_eq!(json["confirmation_type"], "Timeout");
    assert_eq!(json["timeout_seconds"], 5);
    assert!(json["require_local_log"].as_bool().unwrap_or(false));
}

// ────────────────────────────────────────────────────────────────────────────
// Helpers
// ────────────────────────────────────────────────────────────────────────────

/// Create a default scanner for testing.
fn create_default_scanner() -> Scanner<NoModelScoreProvider> {
    let config = ScannerConfig::default();
    let policy = PolicyEngine::new(PolicyConfig::default());
    Scanner::new(config, policy, None, NoModelScoreProvider)
}
