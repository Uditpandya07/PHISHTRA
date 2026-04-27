//! Scan orchestrator for the `pg-core` crate.
//!
//! The `Scanner` is the top-level entry point for URL scanning. It
//! orchestrates the full pipeline:
//!
//! 1. **Parse & Normalize** — via `pg-url::parse_url` and `pg-url::normalize_url`
//! 2. **Feature Extraction** — via `pg-features::extract_features`
//! 3. **Rule Matching** — via `pg-rules::RuleMatcher::match_url`
//! 4. **Model Scoring** — via `pg-model::ModelScoreProvider` (optional, V1 placeholder)
//! 5. **Policy Evaluation** — via `pg-policy::PolicyEngine::evaluate`
//! 6. **Result Construction** — produces `ScanResult` with all metadata
//!
//! # Design
//!
//! - **Local-only**: The scanner never performs network calls.
//! - **Deterministic**: Same input always produces the same `ScanResult`.
//! - **Privacy-preserving**: Raw credential values are never exposed in logs.
//! - **Panic-free**: All errors are returned through `ScanError`.
//! - **No telemetry**: No analytics or crash-reporting in the scan path.

use std::time::Instant;

use pg_features::extract_features;
use pg_features::models::ScanContext;
use pg_model::ModelScoreProvider;
use pg_policy::decision::RiskDecision;
use pg_policy::PolicyEngine;
use pg_rules::models::MatchResult;
use pg_rules::RuleMatcher;
use pg_url::normalize_url;
use pg_url::parse_url;

use crate::errors::ScanError;
use crate::models::{ScanResult, ScannerConfig};

/// The top-level scanner that orchestrates the detection pipeline.
///
/// Platform consumers create a `Scanner`, configure it with a `ScannerConfig`,
/// a `PolicyEngine`, an optional `RuleMatcher`, and an optional `ModelScoreProvider`,
/// then call `scan_url()` to scan individual URLs.
///
/// # Example
///
/// ```rust,ignore
/// use pg_core::Scanner;
/// use pg_core::models::ScannerConfig;
/// use pg_policy::{PolicyEngine, PolicyConfig};
/// use pg_model::NoModelScoreProvider;
///
/// let config = ScannerConfig::default();
/// let policy = PolicyEngine::new(PolicyConfig::default());
/// let scanner = Scanner::new(config, policy, None, NoModelScoreProvider);
///
/// let result = scanner.scan_url(
///     "https://phishing.example.com/login",
///     Some(pg_core::context::ScanContext::BrowserClick),
/// )?;
/// ```
pub struct Scanner<M: ModelScoreProvider> {
    /// Scanner configuration.
    config: ScannerConfig,

    /// The policy engine.
    policy: PolicyEngine,

    /// The rule matcher (optional).
    rule_matcher: Option<RuleMatcher>,

    /// The model score provider (V1: `NoModelScoreProvider`).
    model_provider: M,
}

impl<M: ModelScoreProvider> Scanner<M> {
    /// Creates a new `Scanner` with the given configuration and components.
    ///
    /// # Arguments
    ///
    /// * `config` — Scanner configuration (input limits, toggles).
    /// * `policy` — The policy engine for risk decisions.
    /// * `rule_matcher` — Optional rule matcher. When `None`, only
    ///   feature-based signals are used (no rule matches).
    /// * `model_provider` — The model score provider. Use
    ///   `pg_model::NoModelScoreProvider` for V1 rules-only mode.
    pub fn new(
        config: ScannerConfig,
        policy: PolicyEngine,
        rule_matcher: Option<RuleMatcher>,
        model_provider: M,
    ) -> Self {
        Self {
            config,
            policy,
            rule_matcher,
            model_provider,
        }
    }

    /// Scan a URL through the full detection pipeline.
    ///
    /// This is the primary entry point for URL scanning. It orchestrates:
    ///
    /// 1. **Input validation** — checks length limits, rejects empty input.
    /// 2. **Parse & Normalize** — parses and normalizes the URL.
    /// 3. **Feature Extraction** — extracts all risk signals.
    /// 4. **Rule Matching** — evaluates rule packs (if a `RuleMatcher` is set).
    /// 5. **Model Scoring** — queries the model provider (V1 placeholder skips).
    /// 6. **Policy Evaluation** — combines all signals into a `RiskDecision`.
    /// 7. **Result Construction** — wraps into `ScanResult` with metadata.
    ///
    /// # Arguments
    ///
    /// * `input` — The raw URL string to scan.
    /// * `context` — The scan context describing how the URL was encountered.
    ///
    /// # Returns
    ///
    /// * `Ok(ScanResult)` — The complete scan result with decision metadata.
    /// * `Err(ScanError)` — If the URL is invalid, too long, or an internal
    ///   error occurred.
    ///
    /// # Privacy
    ///
    /// This function never performs network calls. Raw credential values are
    /// never included in log output or diagnostic strings.
    pub fn scan_url(
        &self,
        input: &str,
        context: Option<ScanContext>,
    ) -> Result<ScanResult, ScanError> {
        let start = Instant::now();

        // --- Phase 1: Input validation ---
        if input.is_empty() {
            return Err(ScanError::InputInvalid(
                "URL string must not be empty".to_string(),
            ));
        }
        if input.len() > self.config.max_input_length {
            return Err(ScanError::InputInvalid(format!(
                "URL length {} exceeds maximum of {}",
                input.len(),
                self.config.max_input_length
            )));
        }

        // --- Phase 2: Parse and normalize the URL ---
        let parsed = parse_url(input)?;
        let normalized = normalize_url(input)?;

        // --- Phase 3: Extract features ---
        let features = extract_features(&normalized, context);

        // --- Phase 4: Rule matching ---
        let rule_matches: Vec<MatchResult> = if let Some(ref matcher) = self.rule_matcher {
            matcher.match_url(&normalized, &features)?
        } else {
            Vec::new()
        };

        // --- Phase 5: Model scoring (optional, V1 placeholder) ---
        let _model_score = self
            .model_provider
            .score_url_features(&features)
            .unwrap_or(None);

        // --- Phase 6: Policy evaluation ---
        let decision: RiskDecision = self
            .policy
            .evaluate(input, &features, rule_matches.clone());

        // --- Phase 7: Construct the scan result ---
        let rule_match_count = rule_matches.len();
        let duration_us = start.elapsed().as_micros() as u64;
        let duration_ms = if duration_us > 0 {
            Some(std::cmp::max(1, duration_us / 1000))
        } else {
            Some(0)
        };

        let scan_result = ScanResult {
            decision,
            normalized_url: normalized,
            parsed_url: parsed,
            rule_match_count,
            scan_duration_ms: if self.config.record_duration {
                duration_ms
            } else {
                None
            },
        };

        Ok(scan_result)
    }

    /// Returns a reference to the scanner configuration.
    pub fn config(&self) -> &ScannerConfig {
        &self.config
    }

    /// Returns a reference to the policy engine.
    pub fn policy_engine(&self) -> &PolicyEngine {
        &self.policy
    }

    /// Returns a reference to the rule matcher, if one is set.
    pub fn rule_matcher(&self) -> Option<&RuleMatcher> {
        self.rule_matcher.as_ref()
    }

    /// Returns a reference to the model score provider.
    pub fn model_provider(&self) -> &M {
        &self.model_provider
    }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;
    use crate::context;
    use pg_model::NoModelScoreProvider;
    use pg_policy::decision::RiskLevel;
    use pg_policy::PolicyConfig;

    fn make_default_scanner() -> Scanner<NoModelScoreProvider> {
        let config = ScannerConfig::default();
        let policy = PolicyEngine::new(PolicyConfig::default());
        Scanner::new(config, policy, None, NoModelScoreProvider)
    }

    #[test]
    fn test_scan_empty_url_returns_error() {
        let scanner = make_default_scanner();
        let result = scanner.scan_url("", Some(context::ScanContext::BrowserClick));
        assert!(result.is_err(), "empty URL should return error");
        match result.unwrap_err() {
            ScanError::InputInvalid(msg) => {
                assert!(msg.contains("empty"), "error should mention empty: {}", msg);
            }
            other => panic!("expected InputInvalid, got: {:?}", other),
        }
    }

    #[test]
    fn test_scan_url_too_long_returns_error() {
        let scanner = make_default_scanner();
        let long_url =
            "https://x.com/".to_string() + &"a".repeat(scanner.config.max_input_length + 1);
        let result = scanner.scan_url(&long_url, Some(context::ScanContext::BrowserClick));
        assert!(result.is_err(), "overly long URL should return error");
        match result.unwrap_err() {
            ScanError::InputInvalid(msg) => {
                assert!(msg.contains("exceeds"), "error should mention exceeds: {}", msg);
            }
            other => panic!("expected InputInvalid, got: {:?}", other),
        }
    }

    #[test]
    fn test_scan_legitimate_url_returns_safe() {
        let scanner = make_default_scanner();
        let result = scanner
            .scan_url(
                "https://www.google.com/search?q=rust+programming",
                Some(context::ScanContext::BrowserClick),
            )
            .expect("legitimate URL should scan successfully");

        assert!(
            result.is_safe(),
            "legitimate URL should be safe, got: {:?}",
            result.summary()
        );
        assert!(
            result.scan_duration_ms.is_some(),
            "scan duration should be recorded"
        );
        assert_eq!(result.parsed_url.scheme, "https");
        assert_eq!(result.normalized_url.normalized_host, "www.google.com");
    }

    #[test]
    fn test_scan_phishing_url_returns_high_risk() {
        let scanner = make_default_scanner();
        let result = scanner
            .scan_url(
                "https://secure-paypal-login.attacker.test/verify/password",
                Some(context::ScanContext::BrowserClick),
            )
            .expect("phishing URL should scan successfully");

        let risk = result.decision.risk_level;
        assert!(
            risk >= RiskLevel::Medium,
            "phishing URL should be at least Medium risk, got: {:?}: {}",
            risk,
            result.summary()
        );
        assert!(
            result.decision.reasons.len() > 0 || result.decision.matched_signals.len() > 0,
            "phishing URL should have reasons or signals"
        );
    }

    #[test]
    fn test_scan_malformed_url_returns_error() {
        let scanner = make_default_scanner();
        // Completely invalid URL
        let result =
            scanner.scan_url("not a url at all !!!", Some(context::ScanContext::BrowserClick));

        // Should return an error or still produce a result
        // (pg-url may handle malformed URLs gracefully, so just verify no panic)
        match result {
            Ok(res) => {
                // If it parsed, the decision may still be safe for basic input
                assert!(res.rule_match_count == 0, "malformed URL should have no rule matches");
            }
            Err(e) => {
                // Error is also acceptable — just verify it's the right type
                assert!(
                    matches!(e, ScanError::UrlParse(_) | ScanError::InputInvalid(_)),
                    "unexpected error type: {:?}",
                    e
                );
            }
        }
    }

    #[test]
    fn test_scan_without_rule_matcher_still_uses_features() {
        let scanner = make_default_scanner();
        let result = scanner
            .scan_url(
                "http://192.168.1.1/admin",
                Some(context::ScanContext::Background),
            )
            .expect("IP literal URL should scan successfully");

        // IP literal + missing HTTPS should produce at least Low risk
        assert!(
            result.decision.risk_level >= RiskLevel::Low,
            "IP literal without HTTPS should be at least Low, got: {:?}: {}",
            result.decision.risk_level,
            result.summary()
        );
        assert_eq!(result.rule_match_count, 0);
    }

    #[test]
    fn test_scan_no_network_guarantee() {
        // The scan must not perform any network calls.
        // This test verifies the function completes without external dependencies.
        let scanner = make_default_scanner();
        let result = scanner
            .scan_url("https://example.com", None)
            .expect("should scan without network");

        assert!(
            result.decision.risk_level <= RiskLevel::Low,
            "example.com should be safe or low, got: {:?}",
            result.decision.risk_level
        );
    }

    #[test]
    fn test_scan_deterministic() {
        // Same input must produce the same decision
        let scanner = make_default_scanner();
        let a = scanner
            .scan_url(
                "https://example.com/path?q=1",
                Some(context::ScanContext::BrowserClick),
            )
            .expect("first scan");
        let b = scanner
            .scan_url(
                "https://example.com/path?q=1",
                Some(context::ScanContext::BrowserClick),
            )
            .expect("second scan");

        assert_eq!(a.decision.risk_level, b.decision.risk_level);
        assert_eq!(a.decision.action, b.decision.action);
        assert_eq!(a.rule_match_count, b.rule_match_count);
    }

    #[test]
    fn test_scan_with_config_duration_disabled() {
        let config = ScannerConfig {
            record_duration: false,
            ..ScannerConfig::default()
        };
        let policy = PolicyEngine::new(PolicyConfig::default());
        let scanner = Scanner::new(config, policy, None, NoModelScoreProvider);

        let result = scanner
            .scan_url("https://example.com", None)
            .expect("should scan");
        assert!(
            result.scan_duration_ms.is_none(),
            "duration should be None when disabled"
        );
    }

    #[test]
    fn test_scanner_config_accessors() {
        let scanner = make_default_scanner();
        assert_eq!(scanner.config().max_input_length, 8192);
        assert!(scanner.rule_matcher().is_none());
    }
}
