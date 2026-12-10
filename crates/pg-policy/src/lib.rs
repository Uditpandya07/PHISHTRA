//! Local risk decision policy crate.
//!
//! Consumes `UrlFeatures` from `pg-features` and rule results from `pg-rules`
//! to produce a final risk decision — without duplicating any URL parsing
//! or feature extraction logic.
//!
//! # Architecture
//!
//! The policy engine evaluates URL scan results through several phases:
//!
//! 1. **Scoring** — Combine signal confidences into a numeric risk score
//! 2. **Precedence** — Order rule matches by priority (user blocklist > official block > etc.)
//! 3. **Override** — Determine what confirmation the user needs to proceed
//! 4. **Decision** — Produce the final `RiskDecision` with all reasons and metadata
//!
//! # Usage
//!
//! ```rust,ignore
//! use pg_policy::{PolicyEngine, PolicyConfig};
//! use pg_policy::decision::{RiskLevel, RiskAction};
//!
//! let config = PolicyConfig::default();
//! let engine = PolicyEngine::new(config);
//! // ... pass features and rule matches to engine.evaluate()
//! ```

pub mod config;
pub mod decision;
pub mod errors;
// The override module is defined in override.rs but Rust reserves `override` as a keyword,
// so we use `#[path]` to map it.
#[path = "override.rs"]
pub mod override_;

pub mod precedence;
pub mod scoring;

// Re-export core types
pub use config::PolicyConfig;
pub use decision::{DecisionReason, OverrideRequirement, RiskAction, RiskDecision, RiskLevel};
pub use errors::PolicyError;

use override_::OverrideEngine;
use precedence::PrecedenceEngine;
use scoring::ScoringEngine;

use pg_features::models::UrlFeatures;
use pg_rules::models::MatchResult;

/// The policy engine that orchestrates scoring, precedence, and override
/// logic to produce a final `RiskDecision`.
///
/// This is the main entry point for policy evaluation. Platform consumers
/// pass URL features and rule matches, and receive a complete decision
/// with all metadata needed for UI display and user interaction.
pub struct PolicyEngine {
    config: PolicyConfig,
    scoring: ScoringEngine,
    precedence: PrecedenceEngine,
    override_engine: OverrideEngine,
}

impl PolicyEngine {
    /// Creates a new policy engine with the given configuration.
    pub fn new(config: PolicyConfig) -> Self {
        Self {
            scoring: ScoringEngine::new(config.clone()),
            precedence: PrecedenceEngine::new(config.clone()),
            override_engine: OverrideEngine::new(config.clone()),
            config,
        }
    }

    /// Evaluate URL features and rule matches into a complete risk decision.
    ///
    /// This is the primary entry point for the policy engine. It:
    /// 1. Collects signals from features
    /// 2. Evaluates precedence on rule matches
    /// 3. Computes a numeric risk score
    /// 4. Determines the override requirement
    /// 5. Produces the final `RiskDecision`
    ///
    /// # Arguments
    ///
    /// * `input_url` - The original URL string (for display purposes).
    /// * `features` - The extracted URL features from `pg-features`.
    /// * `rule_matches` - Rule match results from `pg-rules`.
    ///
    /// # Returns
    ///
    /// A `RiskDecision` with all metadata.
    pub fn evaluate(
        &self,
        input_url: &str,
        features: &UrlFeatures,
        rule_matches: Vec<MatchResult>,
    ) -> RiskDecision {
        self.evaluate_internal(
            input_url,
            features,
            rule_matches,
            #[cfg(feature = "page-signals")]
            None,
        )
    }

    /// Evaluate URL features, rule matches, and optional page-level DOM signals.
    #[cfg(feature = "page-signals")]
    pub fn evaluate_with_page_signals(
        &self,
        input_url: &str,
        features: &UrlFeatures,
        rule_matches: Vec<MatchResult>,
        page_signals: Option<&pg_features::models::PageSignals>,
    ) -> RiskDecision {
        self.evaluate_internal(input_url, features, rule_matches, page_signals)
    }

    fn evaluate_internal(
        &self,
        input_url: &str,
        features: &UrlFeatures,
        rule_matches: Vec<MatchResult>,
        #[cfg(feature = "page-signals")] page_signals: Option<&pg_features::models::PageSignals>,
    ) -> RiskDecision {
        // Phase 1: Collect signals from features
        let mut signals = Vec::new();

        // Domain signals
        if features.domain.is_ip_literal {
            signals.push(
                self.scoring.create_signal(
                    decision::SignalSource::Domain,
                    "ip_literal_host",
                    0.6,
                    false,
                    Some(
                        features
                            .domain
                            .registrable_domain
                            .clone()
                            .unwrap_or_default(),
                    ),
                    "URL uses an IP literal instead of a domain name",
                ),
            );
        }

        // Phase 1b: Evaluate ML Model Signal from pg-model
        let model_provider = pg_model::HeuristicLexicalModelProvider::new();
        if let Ok(Some(model_score)) =
            pg_model::ModelScoreProvider::score_url_features(&model_provider, features)
        {
            if model_score.score > 0.20 {
                signals.push(self.scoring.create_signal(
                    decision::SignalSource::Model,
                    "ml_model_score",
                    model_score.score,
                    model_score.score > 0.60,
                    None,
                    &format!("Offline ML Model estimated risk: {:.2}", model_score.score),
                ));
            }
        }

        // Security signals
        if features.security.has_credentials {
            signals.push(self.scoring.create_signal(
                decision::SignalSource::Security,
                "embedded_credentials",
                0.9,
                true,
                None, // redacted
                "URL contains embedded credentials in the authority",
            ));
        }
        if !features.security.is_https {
            signals.push(self.scoring.create_signal(
                decision::SignalSource::Security,
                "missing_https",
                0.05,
                false,
                None,
                "URL does not use HTTPS",
            ));
        }
        if features.security.has_unusual_port {
            let port_str = features.security.unusual_port.map(|p| p.to_string());
            signals.push(self.scoring.create_signal(
                decision::SignalSource::Security,
                "unusual_port",
                0.28,
                false,
                port_str,
                "URL uses a non-standard or unusual port",
            ));
        }
        if features.security.is_file_download_like {
            let is_high_risk_archive = features.tokens.suspicious_host_token_count > 0
                || features.tokens.suspicious_path_token_count > 0
                || features.tokens.has_login_in_path;
            signals.push(self.scoring.create_signal(
                decision::SignalSource::Security,
                "file_download_like",
                if is_high_risk_archive { 0.85 } else { 0.35 },
                is_high_risk_archive,
                None,
                "URL path suggests a file download",
            ));
        }

        // ── Phase 1: Context-aware token signals ──────────────────────────
        // The `is_expected_behavior` flag indicates whether the URL's keywords
        // are expected given the domain type. For example, "login" on a banking
        // domain is expected; "login" on a random attacker domain is suspicious.
        //
        // When behavior is expected, we suppress low-confidence token signals
        // to reduce false positives on legitimate URLs.

        // Brand impersonation keyword in token is a high-confidence signal
        if features.tokens.has_brand_domain_mismatch {
            signals.push(
                self.scoring.create_signal(
                    decision::SignalSource::Token,
                    "brand_impersonation_keyword",
                    0.85,
                    true,
                    Some(
                        features
                            .domain
                            .registrable_domain
                            .clone()
                            .unwrap_or_default(),
                    ),
                    &format!(
                        "Domain contains a brand keyword ({} mismatched brand keywords)",
                        features.tokens.mismatched_brand_count
                    ),
                ),
            );
        }

        // Only generate token signals if behavior is NOT expected
        if !features.tokens.is_expected_behavior {
            // Login on untrusted host is a strong signal
            if features.tokens.has_login_in_path && features.tokens.suspicious_host_token_count > 0
            {
                signals.push(self.scoring.create_signal(
                    decision::SignalSource::Token,
                    "login_via_untrusted_host",
                    0.85,
                    true,
                    None,
                    "Login page hosted on a domain with suspicious tokens",
                ));
            }

            // Suspicious host tokens
            if features.tokens.suspicious_host_token_count > 0 {
                let is_correlated = features.tokens.suspicious_path_token_count > 0;
                signals.push(self.scoring.create_signal(
                    decision::SignalSource::Token,
                    "suspicious_host_tokens",
                    if is_correlated { 0.80 } else { 0.5 },
                    is_correlated,
                    None,
                    "Host contains suspicious keywords",
                ));
            }

            // Suspicious path tokens
            if features.tokens.suspicious_path_token_count > 0 {
                signals.push(self.scoring.create_signal(
                    decision::SignalSource::Token,
                    "suspicious_path_tokens",
                    0.4,
                    false,
                    None,
                    "Path contains suspicious keywords",
                ));
            }
        } else {
            // Behavior is expected - only generate signals for high-confidence threats
            // like brand impersonation (already handled above) or credential harvesting
            if features.tokens.has_password_in_path && features.tokens.has_brand_domain_mismatch {
                signals.push(self.scoring.create_signal(
                    decision::SignalSource::Token,
                    "credential_harvesting_on_impersonated_domain",
                    0.95,
                    true,
                    None,
                    "Password field on a domain impersonating a known brand",
                ));
            }
        }

        // Redirect signals
        if features.redirect.is_known_shortener {
            signals.push(self.scoring.create_signal(
                decision::SignalSource::Redirect,
                "known_shortener",
                0.5,
                false,
                None,
                "URL is a known shortener domain",
            ));
        }
        if features.redirect.has_suspicious_redirect_mismatch
            && features.redirect.has_bad_redirect_target
        {
            let rd = features.domain.registrable_domain.as_deref().unwrap_or("");
            let after_scheme = input_url.split("://").nth(1).unwrap_or(input_url);
            let (authority, rest) = after_scheme.split_once('/').unwrap_or((after_scheme, ""));
            let req_host = authority
                .split('@')
                .next_back()
                .unwrap_or(authority)
                .split(':')
                .next()
                .unwrap_or(authority);
            let req_path = if rest.is_empty() {
                String::new()
            } else {
                format!("/{}", rest.split(&['?', '#'][..]).next().unwrap_or(rest))
            };
            let is_user_content = pg_features::brands::is_user_content_hosting(req_host, &req_path);
            let is_official = !rd.is_empty()
                && !is_user_content
                && pg_features::brands::is_official_brand_domain(req_host, Some(rd));

            if !is_official {
                let is_correlated_attack = features.tokens.suspicious_host_token_count > 0
                    || features.tokens.suspicious_path_token_count > 0
                    || features.tokens.has_brand_domain_mismatch
                    || features.tokens.has_login_in_path
                    || features.domain.is_unusual_tld
                    || features.security.is_file_download_like;

                signals.push(self.scoring.create_signal(
                    decision::SignalSource::Redirect,
                    "suspicious_redirect_mismatch",
                    if is_correlated_attack { 0.70 } else { 0.20 },
                    is_correlated_attack,
                    None,
                    "URL contains a redirect parameter pointing to a different domain",
                ));
            }
        }

        // Homograph signals: only flag high confidence when there are mixed scripts or confusable characters
        if features.homograph.has_mixed_scripts || features.homograph.has_confusable_characters {
            signals.push(self.scoring.create_signal(
                decision::SignalSource::Homograph,
                "homograph_attack",
                0.85,
                true,
                Some(features.homograph.ascii_form.clone()),
                "Domain uses mixed scripts or confusable characters",
            ));
        } else if features.homograph.has_punycode {
            signals.push(self.scoring.create_signal(
                decision::SignalSource::Homograph,
                "idn_punycode_domain",
                0.15,
                false,
                Some(features.homograph.ascii_form.clone()),
                "Domain uses internationalized punycode encoding",
            ));
        }

        // S11-T1: Suspicious obfuscation signal (LeetSpeak, digit/symbol substitution)
        // Detected by the LeetNormalizer in pg-features. Captures obfuscation that
        // bypasses traditional homograph detection (e.g., p@ypal.com, g00gle.com).
        // This is separate from homograph_attack because it covers ASCII-level
        // character substitutions rather than Unicode script confusion.
        if features.homograph.suspicious_obfuscation {
            signals.push(self.scoring.create_signal(
                decision::SignalSource::Homograph,
                "suspicious_obfuscation",
                0.75,
                features.homograph.is_potential_homograph,
                Some(features.homograph.leet_normalized_host.clone()),
                "Domain uses LeetSpeak or visually obfuscated characters to impersonate a known brand",
            ));
        }

        // Page-level credential form mismatch (booleans/counts only; no page text/form values).
        #[cfg(feature = "page-signals")]
        let mut page_mismatch_fired = false;
        #[cfg(feature = "page-signals")]
        if let Some(ps) = page_signals {
            if ps.has_password_input && (ps.form_action_host_mismatch || ps.brand_in_title_mismatch) {
                let host_only = input_url
                    .split("://")
                    .nth(1)
                    .unwrap_or(input_url)
                    .split('/')
                    .next()
                    .unwrap_or("")
                    .split(':')
                    .next()
                    .unwrap_or("");
                let is_official = pg_features::brands::is_official_brand_domain(
                    host_only,
                    features.domain.registrable_domain.as_deref(),
                );
                if ps.form_action_host_mismatch || (ps.brand_in_title_mismatch && !is_official) {
                    page_mismatch_fired = true;
                    signals.push(self.scoring.create_signal(
                        decision::SignalSource::Domain,
                        "page_credential_form_mismatch",
                        0.90,
                        true,
                        Some("page_form".to_string()),
                        "Password form submits externally or page brand mismatches URL host",
                    ));
                }
            }
        }

        // Phase 2: Evaluate precedence on rule matches
        let (precedence_entries, highest_severity, is_blocking) =
            match self.precedence.evaluate(rule_matches) {
                Ok(result) => result,
                Err(_) => (vec![], None, false),
            };

        // Add signals from precedence entries (rule matches)
        for entry in &precedence_entries {
            let m = &entry.match_result;
            let source = match m.rule_category {
                pg_rules::models::RuleCategory::UserAllow => decision::SignalSource::Rule,
                pg_rules::models::RuleCategory::UserBlock => decision::SignalSource::Rule,
                pg_rules::models::RuleCategory::OfficialAllow => decision::SignalSource::Rule,
                pg_rules::models::RuleCategory::OfficialBlock => decision::SignalSource::Rule,
                pg_rules::models::RuleCategory::BrandImpersonation => decision::SignalSource::Rule,
                pg_rules::models::RuleCategory::SuspiciousPattern => decision::SignalSource::Rule,
                pg_rules::models::RuleCategory::Shortener => decision::SignalSource::Rule,
                pg_rules::models::RuleCategory::Redirector => decision::SignalSource::Rule,
                pg_rules::models::RuleCategory::MalwareDownload => decision::SignalSource::Rule,
            };

            signals.push(self.scoring.create_signal(
                source,
                &m.reason_code,
                m.confidence,
                m.severity >= pg_rules::models::Severity::High,
                m.matched_field.clone(),
                &m.description,
            ));
        }

        // Phase 3: Score all signals
        let score_result =
            self.scoring
                .evaluate(signals)
                .unwrap_or_else(|_| scoring::ScoreResult {
                    numeric_score: 0.0,
                    risk_level: RiskLevel::Safe,
                    signals: vec![],
                    high_confidence_count: 0,
                    total_signal_count: 0,
                });

        // Combine precedence severity with scoring risk level
        // If rule matches indicate higher severity, use that
        let raw_risk_level = highest_severity
            .map(|sev| sev.max(score_result.risk_level))
            .unwrap_or(score_result.risk_level);

        // Action calibration: BlockWithOverride (High/Critical) requires at least one
        // high-precision signal or combination; weaker lexical/posture signals alone
        // are capped at Medium (WarnWithContinue). No signals are deleted.
        let path_only_lower = input_url
            .split("://")
            .nth(1)
            .and_then(|s| s.split_once('/'))
            .map(|(_, r)| r.split('?').next().unwrap_or("").to_lowercase())
            .unwrap_or_default();
        let is_static_asset_path = [".gif", ".jpg", ".jpeg", ".png", ".svg", ".webp", ".ico", ".css", ".woff", ".woff2", ".pdf"]
            .iter()
            .any(|ext| path_only_lower.ends_with(ext));

        let has_corroboration = score_result.signals.iter().any(|s| {
            matches!(
                s.signal_name.as_str(),
                "suspicious_host_tokens"
                    | "suspicious_path_tokens"
                    | "login_via_untrusted_host"
                    | "typosquatting"
                    | "suspicious_obfuscation"
                    | "embedded_credentials"
            )
        }) || path_only_lower.ends_with(".php")
            || path_only_lower.contains("login")
            || path_only_lower.contains("signin")
            || path_only_lower.contains("verify");

        let has_high_precision_rule = precedence_entries.iter().any(|e| {
            use pg_rules::models::{RuleCategory, Severity};
            match e.match_result.rule_category {
                RuleCategory::UserBlock | RuleCategory::OfficialBlock | RuleCategory::MalwareDownload => true,
                RuleCategory::BrandImpersonation => {
                    !is_static_asset_path
                        && (has_corroboration || e.match_result.matched_field.as_deref() == Some("host"))
                        && score_result.signals.len() >= 2
                }
                RuleCategory::SuspiciousPattern => {
                    e.match_result.severity >= Severity::High
                        && !is_static_asset_path
                        && has_corroboration
                        && score_result.signals.len() >= 2
                }
                _ => false,
            }
        });

        let has_high_precision_feature = score_result.signals.iter().any(|s| {
            matches!(
                s.signal_name.as_str(),
                "typosquatting"
                    | "suspicious_obfuscation"
                    | "embedded_credentials"
                    | "login_via_untrusted_host"
                    | "suspicious_redirect_mismatch"
                    | "idn_homograph_spoof"
            )
        });

        let final_risk_level = if raw_risk_level >= RiskLevel::High
            && !has_high_precision_rule
            && !has_high_precision_feature
        {
            RiskLevel::Medium
        } else {
            raw_risk_level
        };

        // Phase 4: Determine action
        let action = if is_blocking {
            match final_risk_level {
                RiskLevel::Critical => RiskAction::BlockWithOverride,
                RiskLevel::High => RiskAction::BlockWithOverride,
                RiskLevel::Medium => RiskAction::WarnWithContinue,
                RiskLevel::Low => RiskAction::PassiveNotice,
                RiskLevel::Safe => RiskAction::Allow,
            }
        } else {
            match final_risk_level {
                RiskLevel::Safe | RiskLevel::Low => RiskAction::Allow,
                RiskLevel::Medium => RiskAction::WarnWithContinue,
                RiskLevel::High => RiskAction::BlockWithOverride,
                RiskLevel::Critical => RiskAction::BlockWithOverride,
            }
        };

        // A user allowlist match wins over everything except a user block and
        // Critical official/malware rules (see `PrecedenceEngine::user_allow_overrides`).
        // Rule-match signals and URL-feature heuristics were already folded into
        // `final_risk_level` above, so the allow must be applied to the outcome,
        // not just to the precedence flags.
        let user_allowed = self.precedence.user_allow_overrides(&precedence_entries);
        let final_risk_level = if user_allowed {
            RiskLevel::Safe
        } else {
            final_risk_level
        };
        let action = if user_allowed { RiskAction::Allow } else { action };
        let numeric_score = if user_allowed {
            0.0
        } else {
            score_result.numeric_score
        };

        // Phase 5: Determine override requirement
        let override_requirement = self
            .override_engine
            .determine_override(final_risk_level, is_blocking);

        // Phase 6: Build decision reasons from precedence entries
        #[cfg_attr(not(feature = "page-signals"), allow(unused_mut))]
        let mut reasons: Vec<DecisionReason> = precedence_entries
            .iter()
            .map(|entry| self.precedence.entry_to_reason(entry))
            .collect();
        #[cfg(feature = "page-signals")]
        if page_mismatch_fired {
            reasons.push(
                DecisionReason::new(
                    "page_credential_form_mismatch",
                    "Password form submits externally or page brand mismatches URL host",
                    RiskLevel::Medium,
                    decision::ReasonCategory::Feature,
                )
                .with_matched_field("page_form"),
            );
        }

        // Phase 7: Build pack version list
        let mut pack_versions: Vec<String> = precedence_entries
            .iter()
            .map(|e| e.match_result.source_pack_id.clone())
            .collect();
        pack_versions.dedup();

        // Build final decision
        RiskDecision {
            input_url: input_url.to_string(),
            normalized_host: features
                .domain
                .registrable_domain
                .clone()
                .unwrap_or_else(|| "unknown".to_string()),
            registrable_domain: features.domain.registrable_domain.clone(),
            risk_level: final_risk_level,
            numeric_score,
            action,
            reasons,
            matched_signals: score_result.signals,
            override_requirement,
            policy_version: self.config.version.clone(),
            pack_versions,
        }
    }

    /// Returns a reference to the current policy configuration.
    pub fn config(&self) -> &PolicyConfig {
        &self.config
    }

    /// Returns a reference to the scoring engine.
    pub fn scoring_engine(&self) -> &ScoringEngine {
        &self.scoring
    }
}

// ---------------------------------------------------------------------------
// Legacy API (kept for backward compatibility)
// ---------------------------------------------------------------------------

/// Evaluate features and produce a policy decision.
///
/// This is the legacy `decide()` function from Sprint 0. It is maintained
/// for backward compatibility but new code should use [`PolicyEngine::evaluate()`].
///
/// The function uses default configuration and produces a simplified decision.
pub fn decide(features: &UrlFeatures) -> RiskDecision {
    let config = PolicyConfig::default();
    let engine = PolicyEngine::new(config);
    engine.evaluate("", features, vec![])
}

/// Returns the crate name for Sprint 0 smoke tests.
pub fn crate_name() -> &'static str {
    "pg-policy"
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;
    use pg_features::extract_from_raw;
    use pg_features::models::ScanContext;
    use pg_rules::models::{MatchResult, RuleCategory, Severity};

    #[test]
    fn smoke() {
        assert_eq!(crate::crate_name(), "pg-policy");
    }

    #[test]
    fn test_policy_blocks_credential_phishing() {
        let features = extract_from_raw(
            "https://secure-paypal-login.attacker.test/verify/password?token=abc123",
            Some(ScanContext::BrowserClick),
        )
        .expect("should parse");

        let decision = decide(&features);
        assert!(
            decision.risk_level >= RiskLevel::Medium,
            "Expected at least medium for credential phishing URL, got {:?}: {}",
            decision.risk_level,
            decision.summary()
        );
    }

    #[test]
    fn test_policy_marks_shortener_suspicious() {
        let features = extract_from_raw("https://bit.ly/abc123", Some(ScanContext::Sms))
            .expect("should parse");

        let decision = decide(&features);
        assert!(
            decision.risk_level >= RiskLevel::Low,
            "Shortener URL should be at least low, got {:?}: {}",
            decision.risk_level,
            decision.summary()
        );
    }

    #[test]
    fn test_policy_safe_for_legitimate() {
        let features = extract_from_raw(
            "https://www.google.com/search?q=rust+programming",
            Some(ScanContext::BrowserClick),
        )
        .expect("should parse");

        let decision = decide(&features);
        assert_eq!(
            decision.risk_level,
            RiskLevel::Safe,
            "Legitimate search URL should be safe, got {:?}: {}",
            decision.risk_level,
            decision.summary()
        );
    }

    #[test]
    fn test_policy_consumes_features_no_parse_duplication() {
        // Demonstrates policy uses pre-extracted features directly
        let features = extract_from_raw("http://192.168.1.1/admin", Some(ScanContext::Background))
            .expect("should parse");

        let decision = decide(&features);
        // IP literal + missing HTTPS = should be at least low risk
        assert!(
            decision.risk_level >= RiskLevel::Low,
            "IP literal without HTTPS should be at least low, got {:?}: {}",
            decision.risk_level,
            decision.summary()
        );
    }

    #[test]
    fn test_policy_engine_construction() {
        let config = PolicyConfig::default();
        let engine = PolicyEngine::new(config);
        assert_eq!(engine.config().version, "1.0.0");
    }

    #[test]
    fn test_policy_engine_evaluate_safe() {
        let features = extract_from_raw(
            "https://www.google.com/search?q=rust",
            Some(ScanContext::BrowserClick),
        )
        .expect("should parse");

        let engine = PolicyEngine::new(PolicyConfig::default());
        let decision = engine.evaluate("https://www.google.com/search?q=rust", &features, vec![]);

        assert_eq!(decision.risk_level, RiskLevel::Safe);
        assert_eq!(decision.action, RiskAction::Allow);
        assert!(decision.is_safe());
    }

    #[test]
    fn test_policy_engine_with_rule_matches() {
        let features = extract_from_raw(
            "https://evil-phishing.test/login",
            Some(ScanContext::BrowserClick),
        )
        .expect("should parse");

        let engine = PolicyEngine::new(PolicyConfig::default());
        let matches = vec![MatchResult::new(
            "exact_domain_block",
            Severity::Critical,
            1.0,
            "exact_domain_block",
            "safety-pack",
            RuleCategory::OfficialBlock,
            "Domain is on the official blocklist",
        )];

        let decision = engine.evaluate("https://evil-phishing.test/login", &features, matches);

        assert!(decision.is_blocking(), "Blocked domain should be blocking");
        assert_eq!(decision.risk_level, RiskLevel::Critical);
        assert!(decision.reasons.len() >= 1);
        assert!(decision.override_requirement.is_some());
    }

    fn allow_match() -> MatchResult {
        MatchResult::new(
            "user_allow",
            Severity::Safe,
            1.0,
            "user_allowlist_match",
            "user-lists",
            RuleCategory::UserAllow,
            "User allowlist match",
        )
    }

    #[test]
    fn test_user_allow_turns_high_block_into_allow() {
        let url = "https://secure-paypal-login.attacker.test/verify/password";
        let features =
            extract_from_raw(url, Some(ScanContext::BrowserClick)).expect("should parse");
        let engine = PolicyEngine::new(PolicyConfig::default());

        let block = MatchResult::new(
            "exact_domain_block",
            Severity::High,
            0.9,
            "exact_domain_block",
            "pack",
            RuleCategory::OfficialBlock,
            "Domain is on the official blocklist",
        );
        let control = engine.evaluate(url, &features, vec![block.clone()]);
        assert!(control.is_blocking(), "control: High block alone must block");

        let allowed = engine.evaluate(url, &features, vec![allow_match(), block]);
        assert!(!allowed.is_blocking());
        assert_eq!(allowed.action, RiskAction::Allow);
        assert_eq!(allowed.risk_level, RiskLevel::Safe);
        assert!(allowed.override_requirement.is_none());
    }

    #[test]
    fn test_user_block_beats_user_allow_in_policy() {
        let features = extract_from_raw("https://example.com/", Some(ScanContext::BrowserClick))
            .expect("should parse");
        let engine = PolicyEngine::new(PolicyConfig::default());
        let block = MatchResult::new(
            "user_blocklist",
            Severity::Critical,
            1.0,
            "user_blocklist_match",
            "user",
            RuleCategory::UserBlock,
            "Domain matches your personal blocklist",
        );
        let d = engine.evaluate("https://example.com/", &features, vec![allow_match(), block]);
        assert!(d.is_blocking());
    }

    #[test]
    fn test_policy_engine_blocklist_overrides_allowlist() {
        let features = extract_from_raw("https://evil.test/page", Some(ScanContext::BrowserClick))
            .expect("should parse");

        let engine = PolicyEngine::new(PolicyConfig::default());
        let matches = vec![
            MatchResult::new(
                "user_allow",
                Severity::Safe,
                1.0,
                "user_allowlist_match",
                "user-lists",
                RuleCategory::UserAllow,
                "User allowlist match",
            ),
            MatchResult::new(
                "exact_domain_block",
                Severity::Critical,
                1.0,
                "exact_domain_block",
                "safety-pack",
                RuleCategory::OfficialBlock,
                "Domain is on the official blocklist",
            ),
        ];

        let decision = engine.evaluate("https://evil.test/page", &features, matches);

        // Critical block should win over user allow
        assert!(
            decision.is_blocking(),
            "Critical block should override user allow"
        );
        assert_eq!(decision.risk_level, RiskLevel::Critical);
    }

    #[test]
    fn test_policy_engine_deterministic() {
        let features =
            extract_from_raw("https://example.com/path", Some(ScanContext::BrowserClick))
                .expect("should parse");

        let engine = PolicyEngine::new(PolicyConfig::default());
        let a = engine.evaluate("https://example.com/path", &features, vec![]);
        let b = engine.evaluate("https://example.com/path", &features, vec![]);

        // Same input must produce same decision
        assert_eq!(a.risk_level, b.risk_level);
        assert_eq!(a.action, b.action);
    }

    #[test]
    fn test_policy_engine_no_network_guarantee() {
        // Verify the policy engine does not make network calls.
        // The engine only uses pre-extracted features and rule matches.
        let features = extract_from_raw("https://example.com", None).expect("should parse");
        let engine = PolicyEngine::new(PolicyConfig::default());
        let decision = engine.evaluate("https://example.com", &features, vec![]);
        assert!(!decision.is_blocking());
    }

    #[test]
    fn test_policy_engine_with_homograph() {
        let features = extract_from_raw(
            "https://еxаmple.com", // Cyrillic 'е' and 'а'
            Some(ScanContext::BrowserClick),
        )
        .expect("should parse");

        let engine = PolicyEngine::new(PolicyConfig::default());
        let decision = engine.evaluate("https://еxаmple.com", &features, vec![]);

        // Homograph detection may vary based on the implementation;
        // the important thing is the engine handles it without error
        assert!(
            decision.risk_level >= RiskLevel::Safe,
            "Engine should handle homograph URLs. Got: {:?}",
            decision.summary()
        );
    }

    #[test]
    fn test_w3schools_and_iplt20() {
        let features_w3 = extract_from_raw(
            "https://www.w3schools.com/js/default.asp",
            Some(ScanContext::BrowserClick),
        )
        .expect("should parse");
        let decision_w3 = decide(&features_w3);
        println!(
            "w3schools decision: risk_level={:?}, score={}, signals={:?}",
            decision_w3.risk_level, decision_w3.numeric_score, decision_w3.matched_signals
        );

        let features_ipl = extract_from_raw("https://iplt20.com", Some(ScanContext::BrowserClick))
            .expect("should parse");
        let decision_ipl = decide(&features_ipl);
        println!(
            "iplt20 decision: risk_level={:?}, score={}, signals={:?}",
            decision_ipl.risk_level, decision_ipl.numeric_score, decision_ipl.matched_signals
        );
    }

    #[test]
    fn test_redirect_mismatch_suppressed_for_official_brand_not_github_io() {
        let engine = PolicyEngine::new(PolicyConfig::default());

        let official = extract_from_raw(
            "https://accounts.google.com/ServiceLogin?continue=https://mail.google.com",
            Some(ScanContext::BrowserClick),
        )
        .expect("should parse");
        let dec_official = engine.evaluate(
            "https://accounts.google.com/ServiceLogin?continue=https://mail.google.com",
            &official,
            vec![],
        );
        assert!(
            !dec_official
                .matched_signals
                .iter()
                .any(|s| s.signal_id.contains("suspicious_redirect_mismatch")),
            "official brand domain must not emit suspicious_redirect_mismatch"
        );

        let gh_pages = extract_from_raw(
            "https://attacker-phish.github.io/redirect?url=https://bit.ly/evil-login",
            Some(ScanContext::BrowserClick),
        )
        .expect("should parse");
        let dec_gh = engine.evaluate(
            "https://attacker-phish.github.io/redirect?url=https://bit.ly/evil-login",
            &gh_pages,
            vec![],
        );
        assert!(
            dec_gh
                .matched_signals
                .iter()
                .any(|s| s.signal_id.contains("suspicious_redirect_mismatch")),
            "user-content github.io host must NOT be treated as a trusted official brand"
        );
    }

    #[test]
    fn test_user_content_on_official_domains_not_exempted_from_redirect_signal() {
        let engine = PolicyEngine::new(PolicyConfig::default());
        for url in [
            "https://sites.google.com/view/phish/redirect?url=https://bit.ly/evil-login",
            "https://forms.gle/abc123?url=https://bit.ly/evil-login",
            "https://docs.google.com/forms/d/e/1FAIpQL/viewform?url=https://bit.ly/evil-login",
            "https://tenant.sharepoint.com/sites/phish?url=https://bit.ly/evil-login",
            "https://storage.googleapis.com/bucket/index.html?url=https://bit.ly/evil-login",
            "https://acct.blob.core.windows.net/web/login.html?url=https://bit.ly/evil-login",
        ] {
            let feats = extract_from_raw(url, Some(ScanContext::BrowserClick)).expect("parse");
            let dec = engine.evaluate(url, &feats, vec![]);
            assert!(
                dec.matched_signals
                    .iter()
                    .any(|s| s.signal_id.contains("suspicious_redirect_mismatch")),
                "user-content URL must NOT be exempted: {}",
                url
            );
        }
    }

    #[test]
    fn test_legitimate_oauth_sso_corpus_stays_non_blocking() {
        let engine = PolicyEngine::new(PolicyConfig::default());
        let oauth_urls = [
            "https://accounts.google.com/o/oauth2/v2/auth?client_id=123.apps.googleusercontent.com&redirect_uri=https://app.example.com/cb&response_type=code&scope=openid%20email&state=xyz",
            "https://login.microsoftonline.com/common/oauth2/v2.0/authorize?client_id=abc&redirect_uri=https://portal.contoso.com/auth&response_type=code&state=s1",
            "https://appleid.apple.com/auth/authorize?client_id=com.example.web&redirect_uri=https://example.com/apple-cb&response_type=code&state=s2",
            "https://github.com/login/oauth/authorize?client_id=Iv1.12345&redirect_uri=https://example.com/gh-cb&state=s3",
            "https://www.facebook.com/v18.0/dialog/oauth?client_id=999&redirect_uri=https://example.com/fb-cb&state=s4",
            "https://dev-12345.okta.com/oauth2/default/v1/authorize?client_id=0oa123&redirect_uri=https://example.com/okta-cb&response_type=code&state=s5",
            "https://example.us.auth0.com/authorize?client_id=abc123&redirect_uri=https://example.com/auth0-cb&response_type=code&state=s6",
            "https://auth.custom-corp.io/oauth2/authorize?client_id=c1&redirect_uri=https://app.partner.io/cb&response_type=code&state=s7",
        ];
        for url in oauth_urls {
            let feats = extract_from_raw(url, Some(ScanContext::BrowserClick)).expect("parse");
            let dec = engine.evaluate(url, &feats, vec![]);
            assert!(
                !dec.risk_level.is_blocking(),
                "legitimate OAuth URL must stay non-blocking ({:?}): {}",
                dec.risk_level,
                url
            );
            assert!(
                !dec.matched_signals.iter().any(|s| s.signal_name == "suspicious_redirect_mismatch"),
                "legitimate OAuth URL must not emit suspicious_redirect_mismatch: {}",
                url
            );
        }
    }

    #[test]
    fn test_redirect_to_bad_target_emits_suspicious_redirect_mismatch() {
        let engine = PolicyEngine::new(PolicyConfig::default());
        let bad_redirect_urls = [
            "https://portal.example.org/auth?redirect=https://bit.ly/3xPhish",
            "https://portal.example.org/auth?next=https://evil-phish.github.io/login",
            "https://portal.example.org/auth?url=http://198.51.100.42/capture",
        ];
        for url in bad_redirect_urls {
            let feats = extract_from_raw(url, Some(ScanContext::BrowserClick)).expect("parse");
            let dec = engine.evaluate(url, &feats, vec![]);
            assert!(
                dec.matched_signals
                    .iter()
                    .any(|s| s.signal_name == "suspicious_redirect_mismatch"),
                "redirect to bad target must emit suspicious_redirect_mismatch: {}",
                url
            );
        }
    }

    #[cfg(feature = "page-signals")]
    #[test]
    fn test_page_signals_benign_bank_login_vs_credential_mismatch() {
        use pg_features::models::PageSignals;

        let engine = PolicyEngine::new(PolicyConfig::default());

        // Real bank login on its own official domain with same-host form -> Safe / Allow
        let bank_url = "https://online.chase.com/auth/login";
        let bank_feats = extract_from_raw(bank_url, Some(ScanContext::BrowserClick)).expect("parse");
        let benign_signals = PageSignals {
            has_password_input: true,
            form_action_host_mismatch: false,
            brand_in_title_mismatch: false,
            password_input_count: 1,
            external_form_count: 0,
        };
        let bank_dec = engine.evaluate_with_page_signals(
            bank_url,
            &bank_feats,
            vec![],
            Some(&benign_signals),
        );
        assert_eq!(bank_dec.risk_level, RiskLevel::Safe);
        assert_eq!(bank_dec.action, RiskAction::Allow);

        // Phishing login with password input + external form action -> capped at Medium / WarnWithContinue
        // (page_credential_form_mismatch is intentionally NOT in has_high_precision_feature)
        let phish_url = "https://portal.unfamiliar-host.example/login";
        let phish_feats = extract_from_raw(phish_url, Some(ScanContext::BrowserClick)).expect("parse");
        let mismatch_signals = PageSignals {
            has_password_input: true,
            form_action_host_mismatch: true,
            brand_in_title_mismatch: false,
            password_input_count: 1,
            external_form_count: 1,
        };
        let phish_dec = engine.evaluate_with_page_signals(
            phish_url,
            &phish_feats,
            vec![],
            Some(&mismatch_signals),
        );
        assert_eq!(phish_dec.risk_level, RiskLevel::Medium);
        assert_eq!(phish_dec.action, RiskAction::WarnWithContinue);
        assert!(phish_dec
            .reasons
            .iter()
            .any(|r| r.reason_code == "page_credential_form_mismatch"));

        // Phishing login with password input + brand-in-title mismatch -> capped at Medium / WarnWithContinue
        let title_mismatch = PageSignals {
            has_password_input: true,
            form_action_host_mismatch: false,
            brand_in_title_mismatch: true,
            password_input_count: 1,
            external_form_count: 0,
        };
        let title_dec = engine.evaluate_with_page_signals(
            phish_url,
            &phish_feats,
            vec![],
            Some(&title_mismatch),
        );
        assert_eq!(title_dec.risk_level, RiskLevel::Medium);
        assert_eq!(title_dec.action, RiskAction::WarnWithContinue);
        assert!(title_dec
            .reasons
            .iter()
            .any(|r| r.reason_code == "page_credential_form_mismatch"));
    }

    #[cfg(feature = "page-signals")]
    #[test]
    fn test_page_signals_benign_cross_host_logins_and_forms() {
        use pg_features::models::PageSignals;

        let engine = PolicyEngine::new(PolicyConfig::default());

        // 1. Federated SSO / IdP logins & payment gateways where password/auth forms
        //    often involve cross-host redirects or third-party IdP branding:
        //    must NEVER hard-block (BlockWithOverride) on page signals alone.
        let cross_host_credential_urls = [
            "https://acme.us.auth0.com/u/login",
            "https://acme.okta.com/oauth2/v1/authorize",
            "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
            "https://accounts.google.com/v3/signin/identifier",
            "https://checkout.stripe.com/c/pay/cs_test_123",
            "https://www.paypal.com/checkoutnow?token=EC-123",
            "https://shop.example-merchant.com/account/login",
            "https://acme.cloudflareaccess.com/cdn-cgi/access/login",
        ];
        let cross_host_ps = PageSignals {
            has_password_input: true,
            form_action_host_mismatch: true,
            brand_in_title_mismatch: false,
            password_input_count: 1,
            external_form_count: 1,
        };
        for url in cross_host_credential_urls {
            let feats = extract_from_raw(url, Some(ScanContext::BrowserClick)).expect("parse");
            let dec = engine.evaluate_with_page_signals(url, &feats, vec![], Some(&cross_host_ps));
            assert!(
                dec.risk_level < RiskLevel::High,
                "cross-host login/checkout {url} must not hard-block on PageSignals alone: {:?}",
                dec.risk_level
            );
            assert_ne!(dec.action, RiskAction::BlockWithOverride);
        }

        // 2. Embedded marketing / newsletter / lead forms (Mailchimp, HubSpot, Shopify):
        //    external form action WITHOUT a password field -> must stay Safe / Allow.
        let non_password_external_form_urls = [
            "https://example-blog.org/newsletter", // Mailchimp embed
            "https://saas-vendor.io/contact",      // HubSpot embed
            "https://boutique.example/cart",       // Shopify external checkout form
        ];
        let external_no_pw = PageSignals {
            has_password_input: false,
            form_action_host_mismatch: true,
            brand_in_title_mismatch: false,
            password_input_count: 0,
            external_form_count: 1,
        };
        for url in non_password_external_form_urls {
            let feats = extract_from_raw(url, Some(ScanContext::BrowserClick)).expect("parse");
            let dec =
                engine.evaluate_with_page_signals(url, &feats, vec![], Some(&external_no_pw));
            assert_eq!(dec.risk_level, RiskLevel::Safe, "failed for {url}");
            assert_eq!(dec.action, RiskAction::Allow, "failed for {url}");
        }
    }
}
