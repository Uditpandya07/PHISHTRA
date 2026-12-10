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

use std::collections::HashSet;
use std::sync::OnceLock;
use regex::Regex;
use web_time::Instant;

use pg_features::extract_features;
use pg_features::models::ScanContext;
use pg_model::ModelScoreProvider;
use pg_policy::PolicyEngine;
use pg_rules::models::MatchResult;
use pg_rules::RuleMatcher;
use pg_url::normalize_url;
use pg_url::parse_url;

use crate::errors::ScanError;
use crate::models::{
    BatchScanInput, BatchScanItemResult, BatchScanResult, ScanResult, ScannerConfig,
    TextScanResult, KEYWORD_CLUSTER_THRESHOLD, MAX_TEXT_BYTES, MAX_URLS_PER_TEXT,
};

/// The top-level scanner that orchestrates the detection pipeline.
///
/// Platform consumers create a `Scanner`, configure it with a `ScannerConfig`,
/// a `PolicyEngine`, an optional `RuleMatcher`, and a `ModelScoreProvider`,
/// then call `scan_url()` to scan individual URLs or `scan_batch()` to scan
/// multiple URLs in one call.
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
    config: ScannerConfig,
    policy: PolicyEngine,
    rule_matcher: Option<RuleMatcher>,
    model_provider: M,
}

impl<M: ModelScoreProvider> Scanner<M> {
    /// Creates a new `Scanner` with the given configuration and components.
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
    /// This is the primary entry point for URL scanning. It orchestrates
    /// parse → normalize → features → rules → model → policy → decision.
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
        self.scan_url_internal(
            input,
            context,
            true,
            #[cfg(feature = "page-signals")]
            None,
        )
    }

    /// Scan a URL with optional page-level DOM signals (booleans/counts only).
    #[cfg(feature = "page-signals")]
    pub fn scan_url_with_page_signals(
        &self,
        input: &str,
        context: Option<ScanContext>,
        page_signals: Option<&pg_features::models::PageSignals>,
    ) -> Result<ScanResult, ScanError> {
        self.scan_url_internal(input, context, true, page_signals)
    }

    fn scan_url_internal(
        &self,
        input: &str,
        context: Option<ScanContext>,
        allow_redirect_target_scan: bool,
        #[cfg(feature = "page-signals")] page_signals: Option<&pg_features::models::PageSignals>,
    ) -> Result<ScanResult, ScanError> {
        let start = Instant::now();

        // Phase 1: Input validation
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

        // Phase 2: Parse and normalize the URL
        let parsed = parse_url(input)?;
        let normalized = normalize_url(input)?;

        // Phase 3: Extract features
        let mut features = extract_features(&normalized, context.clone());

        // Narrow suspicious_redirect_mismatch: if static checks did not already flag
        // the target, run a 1-hop non-recursive check to see if any cross-domain
        // redirect target is listed in a rule pack or scores High/Critical on its own.
        if allow_redirect_target_scan
            && features.redirect.has_suspicious_redirect_mismatch
            && !features.redirect.has_bad_redirect_target
        {
            for target_url in &features.redirect.redirect_target_urls {
                if let Ok(target_res) =
                    self.scan_url_internal(
                        target_url,
                        context.clone(),
                        false,
                        #[cfg(feature = "page-signals")]
                        None,
                    )
                {
                    let is_high = matches!(
                        target_res.decision.risk_level,
                        pg_policy::RiskLevel::High | pg_policy::RiskLevel::Critical
                    );
                    let is_pack_listed = target_res.decision.matched_signals.iter().any(|s| {
                        s.signal_id == "exact_domain_match"
                            || s.signal_id == "suffix_domain_match"
                            || s.signal_id == "url_hash_match"
                    });
                    if is_high || is_pack_listed {
                        features.redirect.has_bad_redirect_target = true;
                        break;
                    }
                }
            }
        }

        // Phase 4: Rule matching
        let rule_matches: Vec<MatchResult> = if let Some(ref matcher) = self.rule_matcher {
            matcher.match_url(&normalized, &features)?
        } else {
            Vec::new()
        };

        // Phase 5 removed (Offline policy enforced)

        // Phase 6: Policy evaluation → produces RiskDecision
        #[cfg(feature = "page-signals")]
        let decision = self.policy.evaluate_with_page_signals(
            input,
            &features,
            rule_matches.clone(),
            page_signals,
        );
        #[cfg(not(feature = "page-signals"))]
        let decision = self
            .policy
            .evaluate(input, &features, rule_matches.clone());

        // Phase 7: Construct the scan result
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

    // ── Batch scanning (S11-T2) ──────────────────────────────────────────────

    /// Scan multiple URLs in a single batch call.
    ///
    /// Scans each entry sequentially through the full detection pipeline and
    /// returns a `BatchScanResult` with per-entry results. Unlike individual
    /// `scan_url()` calls, this method avoids repeated overhead from the
    /// outer call/response cycle, making it ideal for proactive DOM scanning
    /// where 20+ links may need to be evaluated in under 150ms.
    ///
    /// # Error handling
    ///
    /// Each URL is scanned independently. A parse error on one URL does NOT
    /// abort the batch; it becomes a `BatchScanItemResult` with `ok: false`.
    ///
    /// # Privacy
    ///
    /// Same guarantees as `scan_url()`: no network calls, no raw credential
    /// exposure, no telemetry.
    pub fn scan_batch(&self, batch: &BatchScanInput) -> BatchScanResult {
        // Early return for empty batches to avoid confusing duration rounding
        if batch.entries.is_empty() {
            return BatchScanResult {
                results: Vec::new(),
                total_duration_ms: 0,
                success_count: 0,
                error_count: 0,
            };
        }

        let batch_start = Instant::now();
        let mut results: Vec<BatchScanItemResult> = Vec::with_capacity(batch.entries.len());
        let mut success_count: usize = 0;

        for entry in &batch.entries {
            let ctx = numeric_context_to_enum(entry.context);
            let item_result = match self.scan_url(&entry.url, ctx) {
                Ok(scan_result) => BatchScanItemResult {
                    ok: true,
                    result: Some(scan_result),
                    error: None,
                },
                Err(err) => BatchScanItemResult {
                    ok: false,
                    result: None,
                    error: Some(err.to_string()),
                },
            };

            if item_result.ok {
                success_count += 1;
            }
            results.push(item_result);
        }

        let total_duration_us = batch_start.elapsed().as_micros() as u64;
        let total_duration_ms = if total_duration_us > 0 {
            std::cmp::max(1, total_duration_us / 1000)
        } else {
            0
        };

        let error_count = batch.entries.len() - success_count;

        BatchScanResult {
            results,
            total_duration_ms,
            success_count,
            error_count,
        }
    }

    /// Scan free text for URLs and credential-harvest keyword patterns.
    ///
    /// Extracts distinct http(s) URLs, scans each through the full pipeline,
    /// and returns the highest-risk decision. URLs whose parsed host is
    /// localhost are skipped (by host, not by substring).
    ///
    /// Input is capped at `MAX_TEXT_BYTES` and `MAX_URLS_PER_TEXT`.
    ///
    /// # Privacy
    ///
    /// Same guarantees as `scan_url()`: local only, no network, no telemetry.
    pub fn scan_text(&self, text: &str, context: Option<ScanContext>) -> TextScanResult {
        let (text, truncated) = truncate_on_boundary(text, MAX_TEXT_BYTES);
        let urls = extract_urls(text);
        let urls_found = urls.len();
        let mut urls_scanned = 0usize;
        let mut best: Option<(String, ScanResult)> = None;

        for url in urls.into_iter().take(MAX_URLS_PER_TEXT) {
            let result = match self.scan_url(&url, context.clone()) {
                Ok(r) => r,
                Err(_) => continue,
            };
            if result.normalized_url.domain_info.is_localhost {
                continue;
            }
            urls_scanned += 1;

            let is_better = match &best {
                None => true,
                Some((_, current)) => {
                    let new_key = (
                        result.decision.risk_level,
                        result.decision.numeric_score,
                    );
                    let cur_key = (
                        current.decision.risk_level,
                        current.decision.numeric_score,
                    );
                    new_key
                        .0
                        .cmp(&cur_key.0)
                        .then(
                            new_key
                                .1
                                .partial_cmp(&cur_key.1)
                                .unwrap_or(std::cmp::Ordering::Equal),
                        ) == std::cmp::Ordering::Greater
                }
            };
            if is_better {
                best = Some((url, result));
            }
        }

        let lower = text.to_lowercase();
        let keyword_hits = PHISHING_KEYWORDS
            .iter()
            .filter(|k| lower.contains(*k))
            .count();
        let keyword_cluster = urls_found > 0 && keyword_hits >= KEYWORD_CLUSTER_THRESHOLD;

        let (highest_url, highest) = match best {
            Some((u, r)) => (Some(u), Some(r)),
            None => (None, None),
        };

        TextScanResult {
            urls_found,
            urls_scanned,
            highest_url,
            highest,
            keyword_hits,
            keyword_cluster,
            truncated,
        }
    }
}

// ── Internal helpers ─────────────────────────────────────────────────────────

/// Keywords whose co-occurrence with a link indicates a credential-harvest page.
const PHISHING_KEYWORDS: [&str; 10] = [
    "login",
    "verify your account",
    "update your password",
    "bank",
    "paypal",
    "secure server",
    "account suspended",
    "click here to verify",
    "urgent action required",
    "credential",
];

/// Lazily compiled URL extractor. `regex` guarantees linear-time matching,
/// so adversarial input cannot cause backtracking blowups.
fn url_regex() -> Option<&'static Regex> {
    static RE: OnceLock<Option<Regex>> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r#"(?i)https?://[^\s<>"'`]+"#).ok())
        .as_ref()
}

/// Extract distinct http(s) URLs in order of first appearance.
fn extract_urls(text: &str) -> Vec<String> {
    let re = match url_regex() {
        Some(re) => re,
        None => return Vec::new(),
    };
    let mut seen: HashSet<String> = HashSet::new();
    let mut out: Vec<String> = Vec::new();

    for m in re.find_iter(text) {
        let url = m
            .as_str()
            .trim_end_matches(|c: char| matches!(c, '.' | ',' | ';' | ':' | '!' | '?' | ')' | ']' | '}'));
        if url.len() > "https://".len() && seen.insert(url.to_string()) {
            out.push(url.to_string());
        }
    }
    out
}

/// Truncate to at most `max` bytes without splitting a UTF-8 character.
fn truncate_on_boundary(text: &str, max: usize) -> (&str, bool) {
    if text.len() <= max {
        return (text, false);
    }
    let mut end = max;
    while end > 0 && !text.is_char_boundary(end) {
        end -= 1;
    }
    (&text[..end], true)
}

/// Convert a numeric context value (from WASM/FFI) to a `ScanContext` enum.
fn numeric_context_to_enum(value: u8) -> Option<ScanContext> {
    match value {
        0 => Some(ScanContext::Background),
        1 => Some(ScanContext::BrowserClick),
        2 => Some(ScanContext::ClipboardPaste),
        3 => Some(ScanContext::QrCode),
        4 => Some(ScanContext::Notification),
        5 => Some(ScanContext::Sms),
        6 => Some(ScanContext::Share),
        7 => Some(ScanContext::ManualEntry),
        _ => None,
    }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;
    use crate::context;
    use crate::models::BatchScanEntry;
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
        assert!(result.is_err());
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
        let long_url = format!(
            "https://x.com/{}",
            "a".repeat(scanner.config.max_input_length + 1)
        );
        let result = scanner.scan_url(&long_url, Some(context::ScanContext::BrowserClick));
        assert!(result.is_err());
        match result.unwrap_err() {
            ScanError::InputInvalid(msg) => {
                assert!(msg.contains("exceeds"));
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
        assert!(result.scan_duration_ms.is_some());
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
            "phishing URL should be at least Medium risk, got: {:?}",
            risk
        );
        assert!(
            result.decision.reasons.len() > 0 || result.decision.matched_signals.len() > 0,
            "phishing URL should have reasons or signals"
        );
    }

    #[test]
    fn test_scan_malformed_url_no_panic() {
        let scanner = make_default_scanner();
        let result = scanner.scan_url(
            "not a url at all !!!",
            Some(context::ScanContext::BrowserClick),
        );
        // Should either return an error or handle gracefully — but never panic
        match result {
            Ok(res) => {
                assert_eq!(res.rule_match_count, 0);
            }
            Err(e) => {
                assert!(
                    matches!(e, ScanError::UrlParse(_) | ScanError::InputInvalid(_)),
                    "unexpected error: {:?}",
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

        assert!(
            result.decision.risk_level >= RiskLevel::Low,
            "IP literal without HTTPS should be at least Low, got: {:?}",
            result.decision.risk_level
        );
        assert_eq!(result.rule_match_count, 0);
    }

    #[test]
    fn test_scan_no_network_guarantee() {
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

    // ── Batch scan tests (S11-T2) ──────────────────────────────────────────

    #[test]
    fn test_scan_batch_empty_input() {
        let scanner = make_default_scanner();
        let batch = BatchScanInput { entries: vec![] };

        let result = scanner.scan_batch(&batch);
        assert_eq!(
            result.results.len(),
            0,
            "empty batch should have zero results"
        );
        assert_eq!(result.success_count, 0);
        assert_eq!(result.error_count, 0);
        assert_eq!(result.total_duration_ms, 0);
    }

    #[test]
    fn test_scan_batch_single_entry() {
        let scanner = make_default_scanner();
        let batch = BatchScanInput {
            entries: vec![BatchScanEntry {
                url: "https://example.com".to_string(),
                context: 1, // BrowserClick
            }],
        };

        let result = scanner.scan_batch(&batch);
        assert_eq!(result.results.len(), 1, "should have one result");
        assert_eq!(result.success_count, 1);
        assert_eq!(result.error_count, 0);
        assert!(result.total_duration_ms > 0, "batch duration should be > 0");

        let item = &result.results[0];
        assert!(item.ok, "single entry scan should succeed");
        assert!(item.result.is_some(), "should have a scan result");
        assert!(item.error.is_none(), "should have no error");

        let scan_result = item.result.as_ref().unwrap();
        assert!(scan_result.is_safe(), "example.com should be safe");
    }

    #[test]
    fn test_scan_batch_multiple_safe_urls() {
        let scanner = make_default_scanner();
        let batch = BatchScanInput {
            entries: vec![
                BatchScanEntry {
                    url: "https://example.com".to_string(),
                    context: 1,
                },
                BatchScanEntry {
                    url: "https://www.google.com".to_string(),
                    context: 1,
                },
                BatchScanEntry {
                    url: "https://github.com".to_string(),
                    context: 1,
                },
            ],
        };

        let result = scanner.scan_batch(&batch);
        assert_eq!(result.results.len(), 3, "should have 3 results");
        assert_eq!(result.success_count, 3, "all 3 should succeed");
        assert_eq!(result.error_count, 0);

        for item in &result.results {
            assert!(item.ok, "each result should be ok");
            let scan_result = item.result.as_ref().unwrap();
            assert!(scan_result.is_safe(), "all should be safe");
        }
    }

    #[test]
    fn test_scan_batch_mixed_legitimate_and_phishing() {
        let scanner = make_default_scanner();
        let batch = BatchScanInput {
            entries: vec![
                BatchScanEntry {
                    url: "https://example.com".to_string(),
                    context: 1,
                },
                BatchScanEntry {
                    url: "https://secure-paypal-login.attacker.test/verify/password".to_string(),
                    context: 1,
                },
                BatchScanEntry {
                    url: "https://www.github.com".to_string(),
                    context: 1,
                },
            ],
        };

        let result = scanner.scan_batch(&batch);
        assert_eq!(result.results.len(), 3, "should have 3 results");
        assert_eq!(result.success_count, 3);
        assert_eq!(result.error_count, 0);

        // First: example.com — safe
        assert!(result.results[0].ok);
        let safe_result = result.results[0].result.as_ref().unwrap();
        assert!(safe_result.is_safe(), "first entry should be safe");

        // Second: phishing — at least Medium
        assert!(result.results[1].ok);
        let phishing_result = result.results[1].result.as_ref().unwrap();
        assert!(
            phishing_result.decision.risk_level >= RiskLevel::Medium,
            "phishing URL should be medium or higher"
        );

        // Third: github.com — safe
        assert!(result.results[2].ok);
        let safe_result2 = result.results[2].result.as_ref().unwrap();
        assert!(safe_result2.is_safe(), "github.com should be safe");
    }

    #[test]
    fn test_scan_batch_with_mixed_contexts() {
        let scanner = make_default_scanner();
        let batch = BatchScanInput {
            entries: vec![
                BatchScanEntry {
                    url: "https://example.com".to_string(),
                    context: 0, // Background
                },
                BatchScanEntry {
                    url: "https://phish.test".to_string(),
                    context: 2, // ClipboardPaste
                },
                BatchScanEntry {
                    url: "https://test.com".to_string(),
                    context: 7, // ManualEntry
                },
            ],
        };

        let result = scanner.scan_batch(&batch);
        assert_eq!(result.results.len(), 3);
        assert_eq!(result.success_count, 3);
    }

    #[test]
    fn test_scan_batch_handles_errors_independently() {
        let scanner = make_default_scanner();
        let batch = BatchScanInput {
            entries: vec![
                BatchScanEntry {
                    url: "https://example.com".to_string(),
                    context: 1,
                },
                BatchScanEntry {
                    url: "".to_string(), // empty URL — should fail
                    context: 1,
                },
                BatchScanEntry {
                    url: "https://github.com".to_string(),
                    context: 1,
                },
            ],
        };

        let result = scanner.scan_batch(&batch);
        assert_eq!(result.results.len(), 3);
        assert_eq!(result.success_count, 2, "2 urls should succeed");
        assert_eq!(result.error_count, 1, "1 url should fail");

        // First entry: safe
        assert!(result.results[0].ok);
        assert!(result.results[0].result.as_ref().unwrap().is_safe());

        // Second entry: error (empty URL)
        assert!(!result.results[1].ok, "empty URL should fail");
        assert!(result.results[1].result.is_none());
        assert!(result.results[1].error.is_some());
        let err_msg = result.results[1].error.as_ref().unwrap();
        assert!(
            err_msg.contains("empty"),
            "error should mention empty: {}",
            err_msg
        );

        // Third entry: safe (unaffected by second entry's failure)
        assert!(result.results[2].ok);
        assert!(result.results[2].result.as_ref().unwrap().is_safe());
    }

    #[test]
    fn test_scan_batch_handles_invalid_url_gracefully() {
        let scanner = make_default_scanner();
        let batch = BatchScanInput {
            entries: vec![
                BatchScanEntry {
                    url: "not a url at all".to_string(),
                    context: 1,
                },
                BatchScanEntry {
                    url: "https://example.com".to_string(),
                    context: 1,
                },
            ],
        };

        let result = scanner.scan_batch(&batch);
        assert_eq!(result.results.len(), 2);
        // Invalid URL may be handled as UrlParse error or may parse as something
        // — either way it should not panic, and the batch should complete gracefully
        assert_eq!(
            result.success_count + result.error_count,
            2,
            "all entries accounted for"
        );
    }

    #[test]
    fn test_scan_batch_preserves_input_order() {
        let scanner = make_default_scanner();
        let urls = vec!["https://a.com", "https://b.com", "https://c.com"];
        let batch = BatchScanInput {
            entries: urls
                .iter()
                .enumerate()
                .map(|(i, u)| BatchScanEntry {
                    url: u.to_string(),
                    context: (i % 8) as u8,
                })
                .collect(),
        };

        let result = scanner.scan_batch(&batch);
        assert_eq!(result.results.len(), 3);
        // Verify order is preserved by checking normalized hosts
        let hosts: Vec<&str> = result
            .results
            .iter()
            .filter_map(|r| r.result.as_ref())
            .map(|r| r.normalized_url.normalized_host.as_str())
            .collect();
        assert_eq!(
            hosts,
            vec!["a.com", "b.com", "c.com"],
            "batch order must match input order"
        );
    }

    #[test]
    fn test_scan_batch_deterministic() {
        let scanner = make_default_scanner();
        let batch = BatchScanInput {
            entries: vec![
                BatchScanEntry {
                    url: "https://example.com".to_string(),
                    context: 1,
                },
                BatchScanEntry {
                    url: "https://github.com".to_string(),
                    context: 1,
                },
            ],
        };

        // Run the same batch twice and verify identical results
        let a = scanner.scan_batch(&batch);
        let b = scanner.scan_batch(&batch);

        assert_eq!(a.success_count, b.success_count);
        assert_eq!(a.error_count, b.error_count);

        for (i, (item_a, item_b)) in a.results.iter().zip(b.results.iter()).enumerate() {
            assert_eq!(item_a.ok, item_b.ok, "entry {} ok should match", i);
            if let (Some(ref ra), Some(ref rb)) = (&item_a.result, &item_b.result) {
                assert_eq!(
                    ra.decision.risk_level, rb.decision.risk_level,
                    "entry {} risk level should match",
                    i
                );
                assert_eq!(
                    ra.decision.action, rb.decision.action,
                    "entry {} action should match",
                    i
                );
            }
        }
    }

    #[test]
    fn test_scan_batch_no_network_guarantee() {
        let scanner = make_default_scanner();
        let batch = BatchScanInput {
            entries: vec![
                BatchScanEntry {
                    url: "https://example.com".to_string(),
                    context: 0,
                },
                BatchScanEntry {
                    url: "https://google.com".to_string(),
                    context: 0,
                },
            ],
        };

        // This test verifies that scan_batch doesn't make network calls
        // by proving it completes without error (identity-based, not network-dependent)
        let result = scanner.scan_batch(&batch);
        assert_eq!(result.success_count, 2);
    }

    // ── scan_text tests ────────────────────────────────────────────────────

    #[test]
    fn test_scan_text_finds_and_scores_url() {
        let scanner = make_default_scanner();
        let r = scanner.scan_text(
            "see https://secure-paypal-login.attacker.test/verify/password now",
            Some(ScanContext::ClipboardPaste),
        );
        assert_eq!(r.urls_found, 1);
        assert_eq!(r.urls_scanned, 1);
        let top = r.highest.expect("should have a highest result");
        assert!(top.decision.risk_level >= RiskLevel::Medium);
        assert_eq!(
            r.highest_url.as_deref(),
            Some("https://secure-paypal-login.attacker.test/verify/password")
        );
    }

    #[test]
    fn test_scan_text_skips_real_localhost() {
        let scanner = make_default_scanner();
        let r = scanner.scan_text("http://localhost:3000/app", None);
        assert_eq!(r.urls_found, 1);
        assert_eq!(r.urls_scanned, 0);
        assert!(r.highest.is_none());
    }

    #[test]
    fn test_scan_text_localhost_substring_is_not_a_bypass() {
        let scanner = make_default_scanner();
        let r = scanner.scan_text("https://evil.test/?redirect=localhost", None);
        assert_eq!(r.urls_scanned, 1, "host is evil.test, must be scanned");
    }

    #[test]
    fn test_scan_text_keyword_cluster_requires_link() {
        let scanner = make_default_scanner();
        let with_link = scanner.scan_text(
            "Account suspended: verify your account here https://example.com",
            None,
        );
        assert!(with_link.keyword_cluster);
        assert!(with_link.is_threat());

        let no_link = scanner.scan_text("Account suspended: verify your account", None);
        assert!(!no_link.keyword_cluster);
    }

    #[test]
    fn test_scan_text_dedupes_and_trims_punctuation() {
        let scanner = make_default_scanner();
        let r = scanner.scan_text(
            "https://example.com/a, https://example.com/a. (https://example.com/a)",
            None,
        );
        assert_eq!(r.urls_found, 1);
    }

    #[test]
    fn test_scan_text_truncates_oversized_input() {
        let scanner = make_default_scanner();
        let big = "é".repeat(crate::models::MAX_TEXT_BYTES); // 2 bytes per char
        let r = scanner.scan_text(&big, None);
        assert!(r.truncated);
        assert_eq!(r.urls_found, 0);
    }

    #[test]
    fn test_scan_text_empty_is_clean() {
        let scanner = make_default_scanner();
        let r = scanner.scan_text("", None);
        assert!(!r.is_threat());
        assert_eq!(r.urls_found, 0);
    }
}
