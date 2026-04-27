//! Rule matching orchestrator for the `pg-rules` crate.
//!
//! `RuleMatcher` is the primary matching engine that evaluates compiled rules
//! against normalized URLs and their extracted features. It coordinates
//! across all rule types (domain, hash, brand, pattern) and enforces
//! user-list precedence.

use crate::errors::RuleError;
use crate::models::{
    CompiledRules, MatchResult, RuleCategory, RuleSet, Severity, UserListMatcher,
};
use pg_features::models::UrlFeatures;
use pg_url::models::NormalizedUrl;

/// The primary rule matching engine.
///
/// `RuleMatcher` takes a `NormalizedUrl` and its `UrlFeatures`, evaluates
/// all loaded rules across the active `RuleSet`, and returns a sorted
/// `Vec<MatchResult>` with user-list precedence applied.
///
/// # Precedence
///
/// 1. User blocklist (highest)
/// 2. User allowlist
/// 3. Critical official block / malware download
/// 4. Brand impersonation
/// 5. Suspicious rules (suffix domain, pattern)
/// 6. Medium warning rules
/// 7. Safe allow (lowest)
///
/// # Determinism
///
/// `RuleMatcher` is fully deterministic: the same URL + features + rules
/// always produce the same match results in the same order.
#[derive(Debug, Clone)]
pub struct RuleMatcher {
    /// The active rule set to match against.
    active_set: Option<RuleSet>,
}

impl RuleMatcher {
    /// Creates a new `RuleMatcher` with no active rule set.
    pub fn new() -> Self {
        Self { active_set: None }
    }

    /// Creates a new `RuleMatcher` with the given active rule set.
    pub fn with_ruleset(ruleset: RuleSet) -> Self {
        Self {
            active_set: Some(ruleset),
        }
    }

    /// Returns a reference to the active rule set, if any.
    pub fn active_set(&self) -> Option<&RuleSet> {
        self.active_set.as_ref()
    }

    /// Activates a new rule set, replacing any previously active set.
    pub fn activate(&mut self, ruleset: RuleSet) {
        self.active_set = Some(ruleset);
    }

    /// Deactivates the current rule set (sets to `None`).
    pub fn deactivate(&mut self) {
        self.active_set = None;
    }

    /// Match a normalized URL and its features against the active rules.
    ///
    /// Returns a `Vec<MatchResult>` sorted by precedence (highest priority
    /// first). Returns an empty vec if no rules match or if no rule set is active.
    ///
    /// This function never performs network calls.
    pub fn match_url(
        &self,
        url: &NormalizedUrl,
        features: &UrlFeatures,
    ) -> Result<Vec<MatchResult>, RuleError> {
        let active_set = match &self.active_set {
            Some(set) => set,
            None => return Ok(Vec::new()),
        };

        let mut results = Vec::new();

        // --- Precedence 1: User blocklist ---
        self.match_user_blocklist(&active_set.user_list_matcher, url, &mut results);

        // --- Precedence 2: User allowlist ---
        // If user blocklist already matched, we still check allowlist
        // (precedence is resolved by the policy engine in Sprint 4)
        self.match_user_allowlist(&active_set.user_list_matcher, url, &mut results);

        // --- Precedence 3-7: Compiled rules ---
        let compiled = &active_set.compiled_rules;
        self.match_compiled_rules(compiled, url, features, &mut results)?;

        // Sort by severity descending (highest severity first)
        results.sort_by(|a, b| b.severity.partial_cmp(&a.severity).unwrap_or(std::cmp::Ordering::Equal));

        Ok(results)
    }

    /// Match against the user blocklist.
    fn match_user_blocklist(
        &self,
        user_lists: &UserListMatcher,
        url: &NormalizedUrl,
        results: &mut Vec<MatchResult>,
    ) {
        let host = &url.normalized_host;
        let hash = compute_url_hash(url);

        if user_lists.matches_blocklist(host, Some(&hash)) {
            results.push(MatchResult::new(
                "user_blocklist",
                Severity::Critical,
                1.0,
                "user_blocklist_match",
                "user",
                RuleCategory::UserBlock,
                "Domain matches your personal blocklist",
            ));
        }
    }

    /// Match against the user allowlist.
    fn match_user_allowlist(
        &self,
        user_lists: &UserListMatcher,
        url: &NormalizedUrl,
        results: &mut Vec<MatchResult>,
    ) {
        let host = &url.normalized_host;

        if user_lists.matches_allowlist(host) {
            results.push(MatchResult::new(
                "user_allowlist",
                Severity::Safe,
                0.0,
                "user_allowlist_match",
                "user",
                RuleCategory::UserAllow,
                "Domain matches your personal allowlist",
            ));
        }
    }

    /// Match against compiled rules.
    fn match_compiled_rules(
        &self,
        compiled: &CompiledRules,
        url: &NormalizedUrl,
        features: &UrlFeatures,
        results: &mut Vec<MatchResult>,
    ) -> Result<(), RuleError> {
        // Exact domain matching (S3-T4 will populate exact_domains)
        Self::match_exact_domains(compiled, url, results);

        // Suffix domain matching (S3-T4 will populate suffix_domains)
        Self::match_suffix_domains(compiled, url, results);

        // URL hash matching (S3-T5 will populate url_hashes)
        Self::match_url_hashes(compiled, url, results);

        // Brand impersonation matching (S3-T6 will populate brand_entries)
        Self::match_brand_impersonation(compiled, url, features, results);

        // Pattern matching (S3-T7 will populate patterns)
        Self::match_patterns(compiled, url, features, results)?;

        Ok(())
    }

    /// Match exact domain entries against the URL host.
    fn match_exact_domains(
        compiled: &CompiledRules,
        url: &NormalizedUrl,
        results: &mut Vec<MatchResult>,
    ) {
        let host = &url.normalized_host;
        for domain in &compiled.exact_domains {
            if host == domain {
                results.push(MatchResult::new(
                    "exact_domain_match",
                    Severity::High,
                    0.9,
                    "exact_domain_block",
                    &compiled.pack_id,
                    compiled.category,
                    &format!("Exact domain match: {}", domain),
                ).with_matched_field("host"));
            }
        }
    }

    /// Match suffix domain entries against the URL host.
    fn match_suffix_domains(
        compiled: &CompiledRules,
        url: &NormalizedUrl,
        results: &mut Vec<MatchResult>,
    ) {
        let host = &url.normalized_host;
        for suffix in &compiled.suffix_domains {
            if host == suffix || host.ends_with(&format!(".{}", suffix)) {
                results.push(MatchResult::new(
                    "suffix_domain_match",
                    Severity::High,
                    0.85,
                    "suffix_domain_block",
                    &compiled.pack_id,
                    compiled.category,
                    &format!("Suffix domain match: {}", suffix),
                ).with_matched_field("host"));
            }
        }
    }

    /// Match URL hashes against the computed canonical hash.
    fn match_url_hashes(
        compiled: &CompiledRules,
        url: &NormalizedUrl,
        results: &mut Vec<MatchResult>,
    ) {
        let hash = compute_url_hash(url);
        for entry in &compiled.url_hashes {
            if &hash == entry {
                results.push(MatchResult::new(
                    "url_hash_match",
                    Severity::Critical,
                    1.0,
                    "url_hash_block",
                    &compiled.pack_id,
                    compiled.category,
                    "URL matches blocked hash",
                ));
            }
        }
    }

    /// Match brand impersonation signals.
    fn match_brand_impersonation(
        compiled: &CompiledRules,
        url: &NormalizedUrl,
        _features: &UrlFeatures,
        results: &mut Vec<MatchResult>,
    ) {
        // Suppress unused warning: features will be used by S3-T6 enhancement
        // (e.g., incorporating homograph features into brand impersonation scoring).
        let _ = _features;
        let host = &url.normalized_host;
        let registrable = &url.domain_info.registrable_domain;
        let host_lower = host.to_lowercase();

        for brand in &compiled.brand_entries {
            // Check if any brand keyword appears in the host
            let keyword_found = brand.keywords.iter().any(|kw| {
                host_lower.contains(&kw.to_lowercase())
            });

            if !keyword_found {
                continue;
            }

            // Check if the URL is on an official domain for this brand
            let is_official = brand.official_domains.iter().any(|official| {
                host_lower == official.to_lowercase()
                    || host_lower.ends_with(&format!(".{}", official.to_lowercase()))
            });

            // Also check registrable domain
            let is_official_rd = if let Some(rd) = registrable {
                brand.official_domains.iter().any(|official| {
                    rd == &official.to_lowercase()
                })
            } else {
                false
            };

            // Impersonation signal: keyword found but NOT on official domain
            if keyword_found && !is_official && !is_official_rd {
                results.push(MatchResult::new(
                    &format!("brand_impersonation_{}", brand.brand.to_lowercase()),
                    brand.severity,
                    0.9,
                    "brand_impersonation",
                    &compiled.pack_id,
                    RuleCategory::BrandImpersonation,
                    &format!("'{}' keyword found on non-official domain", brand.brand),
                ).with_matched_field("host"));
            }
        }
    }

    /// Match regex patterns against URL components.
    fn match_patterns(
        compiled: &CompiledRules,
        url: &NormalizedUrl,
        _features: &UrlFeatures,
        results: &mut Vec<MatchResult>,
    ) -> Result<(), RuleError> {
        // Suppress unused warning: features will be used when pattern matching
        // incorporates feature-based signals (S3-T7 enhancement).
        let _ = _features;
        let host = &url.normalized_host;
        let path = &url.normalized_path;

        for entry in &compiled.patterns {
            if let Some(ref regex) = entry.compiled {
                let matched_host = regex.is_match(host);
                let matched_path = regex.is_match(path);

                if matched_host || matched_path {
                    let field = if matched_host { "host" } else { "path" };
                    results.push(MatchResult::new(
                        "pattern_match",
                        entry.severity,
                        0.8,
                        "suspicious_pattern",
                        &compiled.pack_id,
                        RuleCategory::SuspiciousPattern,
                        &entry.description,
                    ).with_matched_field(field));
                }
            }
        }

        Ok(())
    }
}

impl Default for RuleMatcher {
    fn default() -> Self {
        Self::new()
    }
}

/// Compute a canonical SHA-256 hash of the normalized URL for blocklist matching.
///
/// Hashes are computed from the normalized form so that equivalent URLs
/// (e.g., with default ports removed) produce the same hash.
fn compute_url_hash(url: &NormalizedUrl) -> String {
    use sha2::Digest;
    let canonical = format!(
        "{}://{}{}{}",
        url.scheme,
        url.normalized_host,
        if let Some(port) = url.port {
            format!(":{}", port)
        } else {
            String::new()
        },
        url.normalized_path,
    );
    let mut hasher = sha2::Sha256::new();
    hasher.update(canonical.as_bytes());
    hex::encode(hasher.finalize())
}
