//! Data models for the `pg-rules` crate.
//!
//! Defines the core types used throughout the rule engine:
//! `RuleSet`, `MatchResult`, `RuleCategory`, `Severity`, `CompiledRules`,
//! and related enums and structs.

use serde::{Deserialize, Serialize};

/// The category of a rule, used for precedence and display.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum RuleCategory {
    /// Official allowlist rule shipped with the product.
    OfficialAllow,
    /// Official blocklist rule shipped with the product.
    OfficialBlock,
    /// User-created allowlist entry.
    UserAllow,
    /// User-created blocklist entry.
    UserBlock,
    /// Brand impersonation detection rule.
    BrandImpersonation,
    /// Suspicious pattern rule (regex or token-based).
    SuspiciousPattern,
    /// URL shortener detection rule.
    Shortener,
    /// Redirector detection rule.
    Redirector,
    /// Malware download detection rule.
    MalwareDownload,
}

impl RuleCategory {
    /// Returns a human-readable label for this category.
    pub fn label(&self) -> &'static str {
        match self {
            RuleCategory::OfficialAllow => "Official Allowlist",
            RuleCategory::OfficialBlock => "Official Blocklist",
            RuleCategory::UserAllow => "User Allowlist",
            RuleCategory::UserBlock => "User Blocklist",
            RuleCategory::BrandImpersonation => "Brand Impersonation",
            RuleCategory::SuspiciousPattern => "Suspicious Pattern",
            RuleCategory::Shortener => "URL Shortener",
            RuleCategory::Redirector => "Redirector",
            RuleCategory::MalwareDownload => "Malware Download",
        }
    }
}

/// Risk severity level assigned to a rule.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
pub enum Severity {
    /// No risk detected.
    Safe,
    /// Low-severity signal (informational only).
    Low,
    /// Medium-severity signal (may warrant a passive notice).
    Medium,
    /// High-severity signal (likely malicious, warn with override).
    High,
    /// Critical-severity signal (definitely malicious, block with override).
    Critical,
}

impl Severity {
    /// Returns a human-readable label.
    pub fn label(&self) -> &'static str {
        match self {
            Severity::Safe => "Safe",
            Severity::Low => "Low",
            Severity::Medium => "Medium",
            Severity::High => "High",
            Severity::Critical => "Critical",
        }
    }

    /// Returns a numeric score (0.0–1.0) representing this severity.
    pub fn score(&self) -> f64 {
        match self {
            Severity::Safe => 0.0,
            Severity::Low => 0.2,
            Severity::Medium => 0.5,
            Severity::High => 0.8,
            Severity::Critical => 1.0,
        }
    }
}

/// Per-rule metadata kept alongside compiled domain/hash entries.
///
/// Parallel to `exact_domains` / `suffix_domains` / `url_hashes` (same index),
/// so each rule keeps the severity and category it was authored with instead of
/// inheriting one pack-wide category and a fixed severity.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct RuleMeta {
    /// Severity authored on the rule.
    pub severity: Severity,
    /// Category authored on the rule.
    pub category: RuleCategory,
}

/// A compiled, immutable representation of a loaded rule pack.
///
/// `CompiledRules` is the internal representation produced by the rule
/// compiler (S3-T9) from JSON source rules. It holds pre-compiled
/// domain matchers, hash matchers, brand tables, and pattern matchers
/// ready for efficient matching.
///
/// For Sprint 3, this is a container that will hold the compiled
/// representations produced by future tasks (S3-T4 through S3-T7).
/// It provides a stable public API shape so that `RuleMatcher` and
/// `RuleSet` can be built against it.
#[derive(Debug, Clone)]
pub struct CompiledRules {
    /// The pack ID these rules were compiled from.
    pub pack_id: String,
    /// The pack version.
    pub version: String,
    /// Compiled exact-domain matcher entries (populated by S3-T4).
    pub exact_domains: Vec<String>,
    /// Compiled suffix-domain matcher entries (populated by S3-T4).
    pub suffix_domains: Vec<String>,
    /// Compiled URL hash entries (populated by S3-T5).
    pub url_hashes: Vec<String>,
    /// Per-rule metadata for `exact_domains` (same index).
    pub exact_meta: Vec<RuleMeta>,
    /// Per-rule metadata for `suffix_domains` (same index).
    pub suffix_meta: Vec<RuleMeta>,
    /// Per-rule metadata for `url_hashes` (same index).
    pub hash_meta: Vec<RuleMeta>,
    /// Compiled brand entries with their official domains (populated by S3-T6).
    pub brand_entries: Vec<BrandEntry>,
    /// Compiled regex patterns with their severity (populated by S3-T7).
    pub patterns: Vec<PatternEntry>,
    /// High entropy threshold entries (populated by S3-T8).
    pub entropy_entries: Vec<EntropyEntry>,
    /// The category assigned to all rules in this compilation unit.
    pub category: RuleCategory,
}

impl CompiledRules {
    /// Creates a new empty `CompiledRules` for the given pack.
    pub fn new(pack_id: &str, version: &str, category: RuleCategory) -> Self {
        Self {
            pack_id: pack_id.to_string(),
            version: version.to_string(),
            exact_domains: Vec::new(),
            suffix_domains: Vec::new(),
            url_hashes: Vec::new(),
            exact_meta: Vec::new(),
            suffix_meta: Vec::new(),
            hash_meta: Vec::new(),
            brand_entries: Vec::new(),
            patterns: Vec::new(),
            entropy_entries: Vec::new(),
            category,
        }
    }

    /// Returns the number of compiled entries across all matcher types.
    pub fn entry_count(&self) -> usize {
        self.exact_domains.len()
            + self.suffix_domains.len()
            + self.url_hashes.len()
            + self.brand_entries.len()
            + self.patterns.len()
            + self.entropy_entries.len()
    }
}

/// A brand entry used for impersonation detection (populated by S3-T6).
#[derive(Debug, Clone)]
pub struct BrandEntry {
    /// The brand name (e.g., "ExampleBank").
    pub brand: String,
    /// Keywords that indicate this brand (e.g., ["examplebank", "example-bank"]).
    pub keywords: Vec<String>,
    /// Official domains owned by this brand.
    pub official_domains: Vec<String>,
    /// Optional maximum Levenshtein distance for typosquatting.
    pub max_levenshtein_distance: Option<usize>,
    /// Severity when impersonation is detected.
    pub severity: Severity,
}

/// An entry for high entropy DGA detection.
#[derive(Debug, Clone)]
pub struct EntropyEntry {
    pub min_entropy: f64,
    pub severity: Severity,
    pub description: String,
}

/// A pattern entry with a compiled regex (populated by S3-T7).
#[derive(Debug, Clone)]
pub struct PatternEntry {
    /// The original pattern string (for display/debug).
    pub pattern: String,
    /// Which field to match on ("host", "path", "query", etc.)
    pub match_on: String,
    /// The compiled regex, if it passed complexity checks.
    pub compiled: Option<regex::Regex>,
    /// Severity when this pattern matches.
    pub severity: Severity,
    /// Description of what this pattern detects.
    pub description: String,
}

/// A loaded rule set containing compiled rules and a user list matcher.
///
/// `RuleSet` is the top-level loaded representation of a rule pack.
/// It combines `CompiledRules` (from official packs) with a
/// `UserListMatcher` (for user allowlist/blocklist entries).
#[derive(Debug, Clone)]
pub struct RuleSet {
    /// Unique identifier for this rule pack.
    pub pack_id: String,
    /// Semantic version of the rule pack.
    pub version: String,
    /// The compiled rules for matching.
    pub compiled_rules: CompiledRules,
    /// The user allowlist/blocklist matcher (empty if no user lists loaded).
    pub user_list_matcher: UserListMatcher,
    /// Whether this pack is the currently active pack.
    pub is_active: bool,
}

impl RuleSet {
    /// Creates a new `RuleSet` for the given pack.
    ///
    /// The user list matcher starts empty; entries can be added later
    /// via `user_list_matcher.add_allowlist_entry()` etc.
    pub fn new(pack_id: &str, version: &str, category: RuleCategory) -> Self {
        Self {
            pack_id: pack_id.to_string(),
            version: version.to_string(),
            compiled_rules: CompiledRules::new(pack_id, version, category),
            user_list_matcher: UserListMatcher::new(),
            is_active: false,
        }
    }

    /// Returns the number of compiled rules in this set.
    pub fn rule_count(&self) -> usize {
        self.compiled_rules.entry_count() + self.user_list_matcher.entry_count()
    }
}

/// A rich match result produced by the rule engine.
///
/// Unlike the legacy `RuleMatch` (which uses `&'static str` for rule names),
/// `MatchResult` uses owned strings and carries full metadata for policy
/// evaluation, explanation generation, and logging.
#[derive(Debug, Clone, PartialEq)]
pub struct MatchResult {
    /// Unique match identifier within this scan.
    pub match_id: String,
    /// Name of the rule that matched.
    pub rule_name: String,
    /// Severity of the matched rule.
    pub severity: Severity,
    /// Confidence score 0.0–1.0.
    pub confidence: f64,
    /// Machine-readable reason code (e.g., "brand_impersonation", "suspicious_pattern").
    pub reason_code: String,
    /// The pack ID that this rule came from.
    pub source_pack_id: String,
    /// The category of the rule that matched.
    pub rule_category: RuleCategory,
    /// Which field of the URL triggered the match (e.g., "host", "path", "query").
    pub matched_field: Option<String>,
    /// Human-readable description of why the rule matched.
    pub description: String,
}

impl MatchResult {
    /// Creates a new `MatchResult`.
    pub fn new(
        rule_name: &str,
        severity: Severity,
        confidence: f64,
        reason_code: &str,
        source_pack_id: &str,
        rule_category: RuleCategory,
        description: &str,
    ) -> Self {
        Self {
            match_id: format!("{}-{}", source_pack_id, rule_name),
            rule_name: rule_name.to_string(),
            severity,
            confidence,
            reason_code: reason_code.to_string(),
            source_pack_id: source_pack_id.to_string(),
            rule_category,
            matched_field: None,
            description: description.to_string(),
        }
    }

    /// Sets the field that triggered this match.
    pub fn with_matched_field(mut self, field: &str) -> Self {
        self.matched_field = Some(field.to_string());
        self
    }

    /// Sets a custom match ID.
    pub fn with_match_id(mut self, match_id: &str) -> Self {
        self.match_id = match_id.to_string();
        self
    }
}

/// Separate matcher for user allowlist/blocklist entries.
///
/// User allowlist/blocklist entries are stored separately from official
/// `CompiledRules` so that precedence can be enforced correctly:
/// - User blocklist has highest precedence (overrides all other rules).
/// - User allowlist has second-highest precedence (but can be overridden
///   by critical OfficialBlock/MalwareDownload rules).
#[derive(Debug, Clone)]
pub struct UserListMatcher {
    /// User-defined allowlist entries (exact domains).
    allowlist_exact: Vec<String>,
    /// User-defined allowlist entries (suffix domains).
    allowlist_suffix: Vec<String>,
    /// User-defined blocklist entries (exact domains).
    blocklist_exact: Vec<String>,
    /// User-defined blocklist entries (suffix domains).
    blocklist_suffix: Vec<String>,
    /// User-defined blocklist entries (URL hashes).
    blocklist_hashes: Vec<String>,
}

/// Normalise a domain entry: trim, lowercase, strip trailing dots and a
/// leading "." or "*." wildcard marker.
pub fn normalize_domain_entry(raw: &str) -> String {
    let mut s = raw.trim().to_lowercase();
    while s.ends_with('.') {
        s.pop();
    }
    if let Some(rest) = s.strip_prefix("*.") {
        s = rest.to_string();
    }
    s.trim_start_matches('.').to_string()
}

/// True if `domain` equals `suffix` or is a subdomain of it.
/// Enforces a label boundary: "evilpaypal.com" is NOT under "paypal.com".
pub fn is_domain_or_subdomain(domain: &str, suffix: &str) -> bool {
    if suffix.is_empty() {
        return false;
    }
    if domain == suffix {
        return true;
    }
    domain.len() > suffix.len()
        && domain.ends_with(suffix)
        && domain.as_bytes()[domain.len() - suffix.len() - 1] == b'.'
}

impl UserListMatcher {
    /// Creates a new empty `UserListMatcher`.
    pub fn new() -> Self {
        Self {
            allowlist_exact: Vec::new(),
            allowlist_suffix: Vec::new(),
            blocklist_exact: Vec::new(),
            blocklist_suffix: Vec::new(),
            blocklist_hashes: Vec::new(),
        }
    }

    /// Add an exact domain to the user allowlist.
    pub fn add_allowlist_exact(&mut self, domain: String) {
        let d = normalize_domain_entry(&domain);
        if !d.is_empty() {
            self.allowlist_exact.push(d);
        }
    }

    /// Add a domain and all of its subdomains to the user allowlist.
    pub fn add_allowlist_suffix(&mut self, domain: String) {
        let d = normalize_domain_entry(&domain);
        if !d.is_empty() {
            self.allowlist_suffix.push(d);
        }
    }

    /// Add an exact domain to the user blocklist.
    pub fn add_blocklist_exact(&mut self, domain: String) {
        let d = normalize_domain_entry(&domain);
        if !d.is_empty() {
            self.blocklist_exact.push(d);
        }
    }

    /// Add a domain and all of its subdomains to the user blocklist.
    pub fn add_blocklist_suffix(&mut self, domain: String) {
        let d = normalize_domain_entry(&domain);
        if !d.is_empty() {
            self.blocklist_suffix.push(d);
        }
    }

    /// Add a URL hash to the user blocklist.
    pub fn add_blocklist_hash(&mut self, hash: String) {
        self.blocklist_hashes.push(hash);
    }

    /// Check if a domain matches any allowlist entry (label-boundary safe).
    pub fn matches_allowlist(&self, domain: &str) -> bool {
        let host = normalize_domain_entry(domain);
        if host.is_empty() {
            return false;
        }
        self.allowlist_exact.iter().any(|d| *d == host)
            || self
                .allowlist_suffix
                .iter()
                .any(|d| is_domain_or_subdomain(&host, d))
    }

    /// Check if a domain or URL hash matches any blocklist entry.
    pub fn matches_blocklist(&self, domain: &str, url_hash: Option<&str>) -> bool {
        let host = normalize_domain_entry(domain);
        if !host.is_empty()
            && (self.blocklist_exact.iter().any(|d| *d == host)
                || self
                    .blocklist_suffix
                    .iter()
                    .any(|d| is_domain_or_subdomain(&host, d)))
        {
            return true;
        }
        if let Some(hash) = url_hash {
            if self.blocklist_hashes.iter().any(|h| h == hash) {
                return true;
            }
        }
        false
    }

    /// Remove all allowlist entries for the given domain.
    pub fn remove_allowlist(&mut self, domain: &str) {
        let d = normalize_domain_entry(domain);
        self.allowlist_exact.retain(|x| *x != d);
        self.allowlist_suffix.retain(|x| *x != d);
    }

    /// Remove all blocklist entries for the given domain.
    pub fn remove_blocklist(&mut self, domain: &str) {
        let d = normalize_domain_entry(domain);
        self.blocklist_exact.retain(|x| *x != d);
        self.blocklist_suffix.retain(|x| *x != d);
    }

    /// Clear all allowlist entries.
    pub fn clear_allowlist(&mut self) {
        self.allowlist_exact.clear();
        self.allowlist_suffix.clear();
    }

    /// Clear all blocklist entries.
    pub fn clear_blocklist(&mut self) {
        self.blocklist_exact.clear();
        self.blocklist_suffix.clear();
    }

    /// Returns the total number of user list entries.
    pub fn entry_count(&self) -> usize {
        self.allowlist_exact.len()
            + self.allowlist_suffix.len()
            + self.blocklist_exact.len()
            + self.blocklist_suffix.len()
            + self.blocklist_hashes.len()
    }

    /// Returns all allowlist exact domains.
    pub fn get_allowlist_exact(&self) -> &[String] {
        &self.allowlist_exact
    }

    /// Returns all blocklist exact domains.
    pub fn get_blocklist_exact(&self) -> &[String] {
        &self.blocklist_exact
    }
}

impl Default for UserListMatcher {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod user_list_boundary_tests {
    use super::*;

    #[test]
    fn test_suffix_requires_label_boundary() {
        let mut m = UserListMatcher::new();
        m.add_allowlist_suffix("paypal.com".to_string());
        assert!(m.matches_allowlist("paypal.com"));
        assert!(m.matches_allowlist("www.paypal.com"));
        assert!(!m.matches_allowlist("evilpaypal.com"));
        assert!(!m.matches_allowlist("paypal.com.evil.test"));
    }

    #[test]
    fn test_blocklist_suffix_requires_label_boundary() {
        let mut m = UserListMatcher::new();
        m.add_blocklist_suffix(".evil.test".to_string());
        assert!(m.matches_blocklist("a.evil.test", None));
        assert!(m.matches_blocklist("evil.test", None));
        assert!(!m.matches_blocklist("notevil.test", None));
    }

    #[test]
    fn test_entries_are_normalised_and_empty_never_matches() {
        let mut m = UserListMatcher::new();
        m.add_allowlist_exact("  *.Example.COM. ".to_string());
        assert!(m.matches_allowlist("EXAMPLE.com."));
        m.add_allowlist_suffix("".to_string());
        m.add_blocklist_suffix(".".to_string());
        assert_eq!(m.entry_count(), 1);
        assert!(!m.matches_blocklist("anything.test", None));
    }
}
