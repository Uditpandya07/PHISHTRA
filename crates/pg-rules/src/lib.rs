//! Local rule loading, compiling, and matching crate.
//!
//! Consumes `UrlFeatures` from `pg-features` for rule evaluation,
//! without duplicating URL parsing or feature extraction logic.
//!
//! # Public API (Sprint 3+)
//!
//! # Core types (Sprint 3)
//!
//! - [`RuleSet`] — a loaded rule pack with compiled rules and user lists
//! - [`RuleMatcher`] — the primary matching engine
//! - [`CompiledRules`] — compiled representation of source rules
//! - [`UserListMatcher`] — user allowlist/blocklist with precedence
//! - [`MatchResult`] — rich match result with full metadata
//! - [`RuleCategory`] — enum of rule categories
//! - [`Severity`] — risk severity level
//!
//! # Rule Compilation (Sprint 3)
//!
//! - [`compile_rules()`] — compile a JSON rule pack into a `RuleSet`
//! - [`compile_from_pack()`] — compile a validated `RulePack` into a `RuleSet`
//! - [`compiler_version()`] — compiler version string
//!
//! # Schema Validation (Sprint 3)
//!
//! - [`validate_rule_pack()`] — validate a JSON rule pack against the schema
//! - [`is_valid_rule_type()`] — check if a rule type string is valid
//! - [`valid_categories()`] — list of valid rule categories
//! - [`valid_severities()`] — list of valid severity levels
//!
//! # Data Types (Sprint 3)
//!
//! - [`RulePack`] — a parsed rule pack from JSON source
//! - [`RuleDefinition`] — a single rule definition (enum over all types)
//! - [`PackMetadata`] — optional metadata about a rule pack
//!
//! # Legacy API (Sprint 0)
//!
//! - [`RuleMatch`] — legacy lightweight match result
//! - [`evaluate()`] — legacy inline rule evaluation
//!
//! # Error types
//!
//! - [`RuleError`] — rule loading, compilation, and matching errors

use pg_features::models::UrlFeatures;

// Public modules
pub mod brand;
pub mod compiler;
pub mod domain_matcher;
pub mod errors;
pub mod hash_matcher;
pub mod matcher;
pub mod models;
pub mod patterns;
pub mod schema;
pub mod user_lists;

// Re-export core types
pub use compiler::{compile_from_pack, compile_rules, compiler_version};
pub use errors::RuleError;
pub use matcher::RuleMatcher;
pub use models::{
    BrandEntry, CompiledRules, MatchResult, PatternEntry, RuleCategory, RuleSet, Severity,
    UserListMatcher,
};
pub use schema::{
    is_valid_rule_type, valid_categories, valid_severities, validate_rule_pack, PackMetadata,
    RuleDefinition, RulePack,
};

/// A single rule outcome indicating whether a rule was triggered.
///
/// This is the legacy lightweight match result from Sprint 0.
/// For new code, prefer [`MatchResult`] which carries full metadata.
#[derive(Debug, Clone, PartialEq)]
pub struct RuleMatch {
    /// Name of the rule that matched.
    pub rule_name: &'static str,
    /// Confidence score 0.0–1.0.
    pub confidence: f64,
    /// Human-readable description of why the rule matched.
    pub description: String,
}

/// Evaluate all active rules against the given features.
///
/// This function demonstrates that the rule engine consumes
/// pre-extracted `UrlFeatures` rather than performing its own
/// URL parsing — satisfying the exit criterion that rules
/// avoid duplicating feature extraction logic.
///
/// This is the legacy evaluate function from Sprint 0. For new
/// code, use [`RuleMatcher`] with a [`RuleSet`].
pub fn evaluate(features: &UrlFeatures) -> Vec<RuleMatch> {
    let mut matches = Vec::new();

    // Rule: IP literal host is suspicious
    if features.domain.is_ip_literal {
        matches.push(RuleMatch {
            rule_name: "ip_literal_host",
            confidence: 0.6,
            description: "URL uses an IP literal instead of a domain name".to_string(),
        });
    }

    // Rule: URL has embedded credentials
    if features.security.has_credentials {
        matches.push(RuleMatch {
            rule_name: "embedded_credentials",
            confidence: 0.9,
            description: "URL contains embedded credentials in the authority".to_string(),
        });
    }

    // Rule: No HTTPS is a negative signal
    if !features.security.is_https {
        matches.push(RuleMatch {
            rule_name: "missing_https",
            confidence: 0.3,
            description: "URL does not use HTTPS".to_string(),
        });
    }

    // Rule: Login path combined with suspicious host
    if features.tokens.has_login_in_path && features.tokens.suspicious_host_token_count > 0 {
        matches.push(RuleMatch {
            rule_name: "login_via_untrusted_host",
            confidence: 0.85,
            description: "Login page hosted on a domain with suspicious tokens".to_string(),
        });
    }

    // Rule: Known URL shortener
    if features.redirect.is_known_shortener {
        matches.push(RuleMatch {
            rule_name: "known_shortener",
            confidence: 0.5,
            description: "URL is a known shortener domain".to_string(),
        });
    }

    // Rule: Homograph attack detected
    if features.homograph.is_potential_homograph {
        matches.push(RuleMatch {
            rule_name: "homograph_attack",
            confidence: 0.8,
            description: "Domain uses mixed scripts or confusable characters".to_string(),
        });
    }

    // Rule: Suspicious redirect mismatch
    if features.redirect.has_suspicious_redirect_mismatch {
        matches.push(RuleMatch {
            rule_name: "suspicious_redirect",
            confidence: 0.75,
            description: "URL contains a redirect parameter pointing to a different domain"
                .to_string(),
        });
    }

    matches
}

/// Returns the crate name for Sprint 0 smoke tests.
pub fn crate_name() -> &'static str {
    "pg-rules"
}

#[cfg(test)]
mod tests {
    use super::*;
    use pg_features::extract_from_raw;
    use pg_features::models::ScanContext;

    // ===== Legacy Sprint 0 tests (must remain passing) =====

    #[test]
    fn smoke() {
        assert_eq!(crate::crate_name(), "pg-rules");
    }

    #[test]
    fn test_rules_consume_url_features_phishing() {
        let features = extract_from_raw(
            "https://secure-paypal-login.attacker.test/login/verify?token=abc123",
            Some(ScanContext::BrowserClick),
        )
        .expect("should parse");

        let matches = evaluate(&features);

        // Should detect login via untrusted host
        assert!(
            matches
                .iter()
                .any(|m| m.rule_name == "login_via_untrusted_host"),
            "phishing URL should trigger login_via_untrusted_host rule. Matches: {:?}",
            matches
        );
    }

    #[test]
    fn test_rules_consume_url_features_legitimate() {
        let features = extract_from_raw(
            "https://www.google.com/search?q=rust",
            Some(ScanContext::BrowserClick),
        )
        .expect("should parse");

        let matches = evaluate(&features);

        // Legitimate URL should have minimal rule matches
        let phishy_rules: Vec<&str> = matches
            .iter()
            .filter(|m| m.confidence > 0.5)
            .map(|m| m.rule_name)
            .collect();
        assert!(
            phishy_rules.is_empty(),
            "legitimate search URL triggered high-confidence rules: {:?}",
            phishy_rules
        );
    }

    #[test]
    fn test_rules_consume_url_features_no_parse_duplication() {
        // Verify we use the features directly, not NormalizedUrl
        let features = extract_from_raw("http://192.168.1.1/admin", Some(ScanContext::Background))
            .expect("should parse");

        // This should only trigger ip_literal_host and missing_https
        let matches = evaluate(&features);
        let rule_names: Vec<&str> = matches.iter().map(|m| m.rule_name).collect();
        assert!(
            rule_names.contains(&"ip_literal_host"),
            "should detect IP literal"
        );
        assert!(
            rule_names.contains(&"missing_https"),
            "should detect missing HTTPS"
        );
    }

    // ===== S3-T1 New API Tests =====

    #[test]
    fn test_rule_category_labels() {
        assert_eq!(RuleCategory::OfficialAllow.label(), "Official Allowlist");
        assert_eq!(RuleCategory::OfficialBlock.label(), "Official Blocklist");
        assert_eq!(RuleCategory::UserAllow.label(), "User Allowlist");
        assert_eq!(RuleCategory::UserBlock.label(), "User Blocklist");
        assert_eq!(
            RuleCategory::BrandImpersonation.label(),
            "Brand Impersonation"
        );
        assert_eq!(
            RuleCategory::SuspiciousPattern.label(),
            "Suspicious Pattern"
        );
        assert_eq!(RuleCategory::Shortener.label(), "URL Shortener");
        assert_eq!(RuleCategory::Redirector.label(), "Redirector");
        assert_eq!(RuleCategory::MalwareDownload.label(), "Malware Download");
    }

    #[test]
    fn test_severity_ordering() {
        assert!(Severity::Safe < Severity::Low);
        assert!(Severity::Low < Severity::Medium);
        assert!(Severity::Medium < Severity::High);
        assert!(Severity::High < Severity::Critical);
    }

    #[test]
    fn test_severity_scores() {
        assert_eq!(Severity::Safe.score(), 0.0);
        assert_eq!(Severity::Low.score(), 0.2);
        assert_eq!(Severity::Medium.score(), 0.5);
        assert_eq!(Severity::High.score(), 0.8);
        assert_eq!(Severity::Critical.score(), 1.0);
    }

    #[test]
    fn test_match_result_construction() {
        let result = MatchResult::new(
            "test_rule",
            Severity::High,
            0.85,
            "test_reason",
            "test-pack",
            RuleCategory::SuspiciousPattern,
            "Test description",
        );

        assert_eq!(result.rule_name, "test_rule");
        assert_eq!(result.severity, Severity::High);
        assert_eq!(result.confidence, 0.85);
        assert_eq!(result.reason_code, "test_reason");
        assert_eq!(result.source_pack_id, "test-pack");
        assert_eq!(result.rule_category, RuleCategory::SuspiciousPattern);
        assert_eq!(result.description, "Test description");
        assert!(result.matched_field.is_none());
    }

    #[test]
    fn test_match_result_with_matched_field() {
        let result = MatchResult::new(
            "brand_test",
            Severity::Critical,
            0.95,
            "brand_impersonation",
            "sample-pack",
            RuleCategory::BrandImpersonation,
            "Brand impersonation detected",
        )
        .with_matched_field("host");

        assert_eq!(result.matched_field, Some("host".to_string()));
    }

    #[test]
    fn test_compiled_rules_empty() {
        let compiled = CompiledRules::new("test-pack", "1.0.0", RuleCategory::OfficialBlock);
        assert_eq!(compiled.entry_count(), 0);
        assert_eq!(compiled.pack_id, "test-pack");
        assert_eq!(compiled.version, "1.0.0");
    }

    #[test]
    fn test_rule_set_creation() {
        let ruleset = RuleSet::new("test-pack", "1.0.0", RuleCategory::OfficialBlock);
        assert_eq!(ruleset.pack_id, "test-pack");
        assert_eq!(ruleset.version, "1.0.0");
        assert!(!ruleset.is_active);
        assert_eq!(ruleset.rule_count(), 0);
    }

    #[test]
    fn test_user_list_matcher_allowlist() {
        let mut ulm = UserListMatcher::new();
        ulm.add_allowlist_exact("safe.example.com".to_string());
        ulm.add_allowlist_suffix(".trusted.com".to_string());

        assert!(ulm.matches_allowlist("safe.example.com"));
        assert!(ulm.matches_allowlist("sub.trusted.com"));
        assert!(!ulm.matches_allowlist("evil.com"));
    }

    #[test]
    fn test_user_list_matcher_blocklist() {
        let mut ulm = UserListMatcher::new();
        ulm.add_blocklist_exact("evil.com".to_string());
        ulm.add_blocklist_suffix(".malware.test".to_string());
        ulm.add_blocklist_hash("abc123hash".to_string());

        assert!(ulm.matches_blocklist("evil.com", None));
        assert!(ulm.matches_blocklist("sub.malware.test", None));
        assert!(ulm.matches_blocklist("good.com", Some("abc123hash")));
        assert!(!ulm.matches_blocklist("good.com", None));
    }

    #[test]
    fn test_user_list_matcher_clear() {
        let mut ulm = UserListMatcher::new();
        ulm.add_allowlist_exact("good.com".to_string());
        ulm.add_blocklist_exact("bad.com".to_string());

        assert!(ulm.matches_allowlist("good.com"));
        assert!(ulm.matches_blocklist("bad.com", None));

        ulm.clear_allowlist();
        ulm.clear_blocklist();

        assert!(!ulm.matches_allowlist("good.com"));
        assert!(!ulm.matches_blocklist("bad.com", None));
    }

    #[test]
    fn test_rule_matcher_empty_when_no_ruleset() {
        let matcher = RuleMatcher::new();
        // Without an active ruleset, match_url should return empty
        // We can't construct NormalizedUrl easily from test, so we
        // test the happy path: no active set = no results.
        assert!(matcher.active_set().is_none());
    }

    #[test]
    fn test_rule_matcher_with_ruleset() {
        let ruleset = RuleSet::new("test-pack", "1.0.0", RuleCategory::OfficialBlock);
        let matcher = RuleMatcher::with_ruleset(ruleset);
        assert!(matcher.active_set().is_some());
    }

    #[test]
    fn test_rule_matcher_activate_deactivate() {
        let mut matcher = RuleMatcher::new();
        assert!(matcher.active_set().is_none());

        let ruleset = RuleSet::new("test-pack", "1.0.0", RuleCategory::OfficialBlock);
        matcher.activate(ruleset);
        assert!(matcher.active_set().is_some());

        matcher.deactivate();
        assert!(matcher.active_set().is_none());
    }

    #[test]
    fn test_user_list_remove() {
        let mut ulm = UserListMatcher::new();
        ulm.add_allowlist_exact("good.com".to_string());
        ulm.add_blocklist_exact("bad.com".to_string());

        assert!(ulm.matches_allowlist("good.com"));
        ulm.remove_allowlist("good.com");
        assert!(!ulm.matches_allowlist("good.com"));

        assert!(ulm.matches_blocklist("bad.com", None));
        ulm.remove_blocklist("bad.com");
        assert!(!ulm.matches_blocklist("bad.com", None));
    }

    #[test]
    fn test_compiled_rules_entry_count() {
        let mut compiled =
            CompiledRules::new("test-pack", "1.0.0", RuleCategory::SuspiciousPattern);
        compiled.exact_domains.push("evil.com".to_string());
        compiled.suffix_domains.push(".evil.com".to_string());
        compiled.url_hashes.push("deadbeef".to_string());

        assert_eq!(compiled.entry_count(), 3);
    }

    #[test]
    fn test_severity_labels() {
        assert_eq!(Severity::Safe.label(), "Safe");
        assert_eq!(Severity::Low.label(), "Low");
        assert_eq!(Severity::Medium.label(), "Medium");
        assert_eq!(Severity::High.label(), "High");
        assert_eq!(Severity::Critical.label(), "Critical");
    }

    #[test]
    fn test_user_list_matcher_default() {
        let ulm = UserListMatcher::default();
        assert_eq!(ulm.entry_count(), 0);
    }

    #[test]
    fn test_user_list_getters() {
        let mut ulm = UserListMatcher::new();
        ulm.add_allowlist_exact("good.com".to_string());
        ulm.add_blocklist_exact("bad.com".to_string());

        assert_eq!(ulm.get_allowlist_exact(), &["good.com"]);
        assert_eq!(ulm.get_blocklist_exact(), &["bad.com"]);
    }

    // ===== Sprint 3 Test Gate: Precedence and Override =====

    #[test]
    fn test_critical_blocklist_overrides_user_allowlist_precedence() {
        // When both user allowlist and blocklist match, the blocklist
        // result (severity: High) must come first (outrank) the user
        // allowlist (severity: Safe) in sorted results.
        let url = pg_url::normalize_url("https://evil-phishing.test/login").expect("should parse");
        let features = extract_from_raw(
            "https://evil-phishing.test/login",
            Some(ScanContext::BrowserClick),
        )
        .expect("should extract features");

        let mut ulm = UserListMatcher::new();
        // User explicitly allowlists the domain
        ulm.add_allowlist_exact("evil-phishing.test".to_string());

        // An official block rule (High severity) also blocks this domain
        let mut compiled = CompiledRules::new("safety-pack", "1.0.0", RuleCategory::OfficialBlock);
        compiled
            .exact_domains
            .push("evil-phishing.test".to_string());

        let ruleset = RuleSet {
            pack_id: "safety-pack".to_string(),
            version: "1.0.0".to_string(),
            compiled_rules: compiled,
            user_list_matcher: ulm,
            is_active: true,
        };

        let matcher = RuleMatcher::with_ruleset(ruleset);
        let results = matcher.match_url(&url, &features).expect("should match");

        // The blocklist result must come FIRST (higher severity than allowlist)
        assert!(!results.is_empty(), "should produce at least one match");
        let allowlist_pos = results
            .iter()
            .position(|r| r.reason_code == "user_allowlist_match")
            .expect("user allowlist match must be present");
        assert!(
            results[0].severity > results[allowlist_pos].severity,
            "blocklist (severity {:?}) must outrank user allowlist (severity {:?}) in sorted order. \nResults: {:?}",
            results[0].severity,
            results[allowlist_pos].severity,
            results
        );

        // Verify the first result is the exact_domain_block
        assert_eq!(
            results[0].reason_code, "exact_domain_block",
            "blocklist match should come first. Results: {:?}",
            results
        );

        // We should have both the user allowlist and blocklist matches
        let has_user_allow = results
            .iter()
            .any(|r| r.reason_code == "user_allowlist_match");
        let has_block = results
            .iter()
            .any(|r| r.reason_code == "exact_domain_block");
        assert!(
            has_user_allow,
            "user allowlist match should still be present"
        );
        assert!(has_block, "blocklist match should be present");
    }

    #[test]
    fn test_official_brand_domain_does_not_trigger_impersonation() {
        // When a brand keyword appears on an official brand domain,
        // no brand_impersonation signal should be generated.
        // Test: "paypal.com" contains keyword "paypal" but IS an official domain.
        let url = pg_url::normalize_url("https://www.paypal.com/login").expect("should parse");
        let features = extract_from_raw(
            "https://www.paypal.com/login",
            Some(ScanContext::BrowserClick),
        )
        .expect("should extract features");

        // Create a compiled ruleset with a PayPal brand entry
        let mut compiled =
            CompiledRules::new("brand-pack", "1.0.0", RuleCategory::BrandImpersonation);
        compiled.brand_entries.push(BrandEntry {
            brand: "PayPal".to_string(),
            keywords: vec!["paypal".to_string()],
            official_domains: vec!["paypal.com".to_string(), "www.paypal.com".to_string()],
            severity: Severity::High,
            max_levenshtein_distance: None,
        });

        let ruleset = RuleSet {
            pack_id: "brand-pack".to_string(),
            version: "1.0.0".to_string(),
            compiled_rules: compiled,
            user_list_matcher: UserListMatcher::new(),
            is_active: true,
        };

        let matcher = RuleMatcher::with_ruleset(ruleset);
        let results = matcher.match_url(&url, &features).expect("should match");

        // No brand impersonation should be triggered
        let impersonation_matches: Vec<&MatchResult> = results
            .iter()
            .filter(|r| r.reason_code == "brand_impersonation")
            .collect();
        assert!(
            impersonation_matches.is_empty(),
            "official paypal.com domain should NOT trigger brand impersonation. Got: {:?}",
            impersonation_matches
        );
    }

    #[test]
    fn test_brand_impersonation_on_non_official_domain() {
        // When a brand keyword appears on a NON-official domain,
        // a brand_impersonation signal MUST be generated.
        let url = pg_url::normalize_url("https://secure-paypal.attacker.test/login")
            .expect("should parse");
        let features = extract_from_raw(
            "https://secure-paypal.attacker.test/login",
            Some(ScanContext::BrowserClick),
        )
        .expect("should extract features");

        let mut compiled =
            CompiledRules::new("brand-pack", "1.0.0", RuleCategory::BrandImpersonation);
        compiled.brand_entries.push(BrandEntry {
            brand: "PayPal".to_string(),
            keywords: vec!["paypal".to_string()],
            official_domains: vec!["paypal.com".to_string(), "www.paypal.com".to_string()],
            severity: Severity::High,
            max_levenshtein_distance: None,
        });

        let ruleset = RuleSet {
            pack_id: "brand-pack".to_string(),
            version: "1.0.0".to_string(),
            compiled_rules: compiled,
            user_list_matcher: UserListMatcher::new(),
            is_active: true,
        };

        let matcher = RuleMatcher::with_ruleset(ruleset);
        let results = matcher.match_url(&url, &features).expect("should match");

        // Brand impersonation should be triggered (paypal keyword on attacker.test)
        let impersonation_matches: Vec<&MatchResult> = results
            .iter()
            .filter(|r| r.reason_code == "brand_impersonation")
            .collect();
        assert!(
            !impersonation_matches.is_empty(),
            "non-official domain with brand keyword MUST trigger brand impersonation"
        );
    }

    #[test]
    fn test_matcher_w3schools_iplt20() {
        let rules_json =
            std::fs::read_to_string("../../apps/browser-extension/assets/packs/sample-rules.json")
                .expect("should read sample-rules.json");
        let ruleset = compile_rules(&rules_json).expect("should compile rules");
        let matcher = RuleMatcher::with_ruleset(ruleset);

        // Test w3schools
        let url_w3 = pg_url::normalize_url("https://www.w3schools.com/js/default.asp")
            .expect("should parse");
        let features_w3 = pg_features::extract_from_raw(
            "https://www.w3schools.com/js/default.asp",
            Some(pg_features::models::ScanContext::BrowserClick),
        )
        .expect("should extract features");
        let matches_w3 = matcher
            .match_url(&url_w3, &features_w3)
            .expect("should match");
        println!("w3schools matches: {:?}", matches_w3);

        // Test iplt20
        let url_ipl = pg_url::normalize_url("https://iplt20.com").expect("should parse");
        let features_ipl = pg_features::extract_from_raw(
            "https://iplt20.com",
            Some(pg_features::models::ScanContext::BrowserClick),
        )
        .expect("should extract features");
        let matches_ipl = matcher
            .match_url(&url_ipl, &features_ipl)
            .expect("should match");
        println!("iplt20 matches: {:?}", matches_ipl);
    }
}
