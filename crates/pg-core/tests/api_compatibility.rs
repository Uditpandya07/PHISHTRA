//! API versioning and backward compatibility tests (S6-T5, S6-T8).
//!
//! This integration test verifies the stable public API contract of `pg-core`.
//! It tests that:
//!
//! 1. All frozen platform-facing types exist and can be constructed.
//! 2. The full scan pipeline produces a `ScanResult` with the expected schema.
//! 3. The `PG_CORE_API_VERSION` constant is set and follows semver format.
//! 4. Re-exported types are accessible at the `pg_core::` top level.
//! 5. Serialization of `ScanResult` produces the expected field names.
//!
//! # Regression Policy
//!
//! - If any frozen type's fields or methods change, this test MUST fail.
//! - Ping all platform-consuming agents before bumping major version.

use pg_core::*;

// ---------------------------------------------------------------------------
// API version compliance
// ---------------------------------------------------------------------------

#[test]
fn api_version_is_valid_semver() {
    let version = PG_CORE_API_VERSION;
    assert!(!version.is_empty(), "API version must not be empty");
    assert!(
        version.contains('.'),
        "API version must be semver format (got: {})",
        version
    );

    let parts: Vec<&str> = version.split('.').collect();
    assert!(
        parts.len() == 3,
        "API version must have exactly 3 parts (got: {})",
        version
    );

    for (i, part) in parts.iter().enumerate() {
        let parsed = part.parse::<u32>();
        assert!(
            parsed.is_ok(),
            "API version part {} ('{}') must be a valid number in '{}'",
            i + 1,
            part,
            version
        );
    }
}

#[test]
fn api_version_is_exported_at_crate_root() {
    // PG_CORE_API_VERSION must be accessible at pg_core::
    let _version: &str = pg_core::PG_CORE_API_VERSION;
}

// ---------------------------------------------------------------------------
// Re-exported type accessibility
// ---------------------------------------------------------------------------

#[test]
fn re_export_scan_result() {
    let _: ScanResult;
}

#[test]
fn re_export_scanner_config() {
    let _: ScannerConfig;
}

#[test]
fn re_export_scan_error() {
    let _: ScanError;
}

#[test]
fn re_export_scan_context() {
    let _: ScanContext;
}

#[test]
fn re_export_context_features() {
    let _: ContextFeatures;
}

#[test]
fn re_export_risk_decision() {
    let _: RiskDecision;
}

#[test]
fn re_export_risk_level() {
    let _: RiskLevel;
}

#[test]
fn re_export_risk_action() {
    let _: RiskAction;
}

#[test]
fn re_export_override_requirement() {
    let _: OverrideRequirement;
}

#[test]
fn re_export_decision_reason() {
    let _: DecisionReason;
}

#[test]
fn re_export_risk_signal() {
    let _: RiskSignal;
}

#[test]
fn re_export_signal_source() {
    let _: SignalSource;
}

#[test]
fn re_export_reason_category() {
    let _: ReasonCategory;
}

#[test]
fn re_export_confirmation_type() {
    let _: ConfirmationType;
}

// ---------------------------------------------------------------------------
// ScanResult schema verification
// ---------------------------------------------------------------------------

#[test]
fn scan_result_has_expected_fields() {
    use pg_core::context::ScanContext;
    use pg_core::models::ScannerConfig;
    use pg_model::NoModelScoreProvider;
    use pg_policy::{PolicyConfig, PolicyEngine};

    let scanner = Scanner::new(
        ScannerConfig::default(),
        PolicyEngine::new(PolicyConfig::default()),
        None,
        NoModelScoreProvider,
    );

    let result = scanner
        .scan_url("https://example.com", Some(ScanContext::BrowserClick))
        .expect("scan_url should succeed for valid URL");

    // Verify all fields exist with expected types
    let _risk_level: &RiskLevel = &result.decision.risk_level;
    let _action: &RiskAction = &result.decision.action;
    let _reasons: &Vec<DecisionReason> = &result.decision.reasons;
    let _signals: &Vec<RiskSignal> = &result.decision.matched_signals;
    let _numeric_score: f64 = result.decision.numeric_score;
    let _input_url: &str = &result.decision.input_url;
    let _normalized_host: &str = &result.decision.normalized_host;
    let _registrable: Option<&String> = result.decision.registrable_domain.as_ref();
    let _override: Option<&OverrideRequirement> = result.decision.override_requirement.as_ref();
    let _policy_version: &str = &result.decision.policy_version;

    let _rule_match_count: usize = result.rule_match_count;
    let _duration: Option<u64> = result.scan_duration_ms;
}

// ---------------------------------------------------------------------------
// ScanResult serialization schema stability
// ---------------------------------------------------------------------------

#[test]
fn scan_result_serialization_field_names() {
    use pg_core::context::ScanContext;
    use pg_core::models::ScannerConfig;
    use pg_model::NoModelScoreProvider;
    use pg_policy::{PolicyConfig, PolicyEngine};

    let scanner = Scanner::new(
        ScannerConfig::default(),
        PolicyEngine::new(PolicyConfig::default()),
        None,
        NoModelScoreProvider,
    );

    let result = scanner
        .scan_url("https://example.com", Some(ScanContext::BrowserClick))
        .expect("scan_url should succeed");

    let json = serde_json::to_value(&result).expect("ScanResult must serialize to JSON");
    let obj = json
        .as_object()
        .expect("ScanResult must serialize as JSON object");

    // Verify expected top-level field names exist
    assert!(
        obj.contains_key("decision"),
        "ScanResult must have 'decision' field"
    );
    assert!(
        obj.contains_key("normalized_url"),
        "ScanResult must have 'normalized_url' field"
    );
    assert!(
        obj.contains_key("parsed_url"),
        "ScanResult must have 'parsed_url' field"
    );
    assert!(
        obj.contains_key("rule_match_count"),
        "ScanResult must have 'rule_match_count' field"
    );
    assert!(
        obj.contains_key("scan_duration_ms"),
        "ScanResult must have 'scan_duration_ms' field"
    );

    // Verify decision sub-fields
    let decision = &obj["decision"];
    let decision_obj = decision.as_object().expect("decision must be an object");
    assert!(
        decision_obj.contains_key("risk_level"),
        "decision must have 'risk_level' field"
    );
    assert!(
        decision_obj.contains_key("numeric_score"),
        "decision must have 'numeric_score' field"
    );
    assert!(
        decision_obj.contains_key("action"),
        "decision must have 'action' field"
    );
    assert!(
        decision_obj.contains_key("reasons"),
        "decision must have 'reasons' field"
    );
    assert!(
        decision_obj.contains_key("matched_signals"),
        "decision must have 'matched_signals' field"
    );
    assert!(
        decision_obj.contains_key("input_url"),
        "decision must have 'input_url' field"
    );
    assert!(
        decision_obj.contains_key("policy_version"),
        "decision must have 'policy_version' field"
    );
}

// ---------------------------------------------------------------------------
// Decision serialization roundtrip
// ---------------------------------------------------------------------------

#[test]
fn risk_decision_serialization_roundtrip() {
    use pg_core::context::ScanContext;
    use pg_core::models::ScannerConfig;
    use pg_model::NoModelScoreProvider;
    use pg_policy::{PolicyConfig, PolicyEngine};

    let scanner = Scanner::new(
        ScannerConfig::default(),
        PolicyEngine::new(PolicyConfig::default()),
        None,
        NoModelScoreProvider,
    );

    let result = scanner
        .scan_url("https://example.com", Some(ScanContext::BrowserClick))
        .expect("scan_url should succeed");

    let json = serde_json::to_string(&result).expect("should serialize");
    let deserialized: ScanResult = serde_json::from_str(&json).expect("should deserialize");

    assert_eq!(result.decision.risk_level, deserialized.decision.risk_level);
    assert_eq!(result.decision.action, deserialized.decision.action);
    assert_eq!(result.rule_match_count, deserialized.rule_match_count);
    assert_eq!(result.scan_duration_ms, deserialized.scan_duration_ms);
}

// ---------------------------------------------------------------------------
// API surface does not expose internal types at crate root
// ---------------------------------------------------------------------------

/// Verify that `Scanner` is accessible from the crate root.
#[test]
fn scanner_type_accessible_from_root() {
    use pg_core::models::ScannerConfig;
    use pg_core::Scanner;
    use pg_model::NoModelScoreProvider;
    use pg_policy::{PolicyConfig, PolicyEngine};

    let _scanner: Scanner<NoModelScoreProvider> = Scanner::new(
        ScannerConfig::default(),
        PolicyEngine::new(PolicyConfig::default()),
        None,
        NoModelScoreProvider,
    );
}
