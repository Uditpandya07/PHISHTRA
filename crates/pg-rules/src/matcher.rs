//! Rule matching orchestrator for the `pg-rules` crate.
//!
//! `RuleMatcher` is the primary matching engine that evaluates compiled rules
//! against normalized URLs and their extracted features. It coordinates
//! across all rule types (domain, hash, brand, pattern) and enforces
//! user-list precedence.

use crate::errors::RuleError;
use crate::models::{CompiledRules, MatchResult, RuleCategory, RuleSet, Severity, UserListMatcher};
use pg_features::models::UrlFeatures;
use pg_url::models::NormalizedUrl;
use std::collections::HashMap;

/// Pre-built O(1) lookup index for `exact_domains` and `suffix_domains`.
#[derive(Debug, Clone)]
struct DomainIndex {
    exact: HashMap<String, Vec<usize>>,
    suffix: HashMap<String, Vec<usize>>,
    url_hashes: HashMap<String, Vec<usize>>,
}

impl DomainIndex {
    fn from_compiled(compiled: &CompiledRules) -> Self {
        let mut exact: HashMap<String, Vec<usize>> =
            HashMap::with_capacity(compiled.exact_domains.len());
        for (i, domain) in compiled.exact_domains.iter().enumerate() {
            exact.entry(domain.clone()).or_default().push(i);
        }

        let mut suffix: HashMap<String, Vec<usize>> =
            HashMap::with_capacity(compiled.suffix_domains.len());
        for (i, dom) in compiled.suffix_domains.iter().enumerate() {
            suffix.entry(dom.clone()).or_default().push(i);
        }

        let mut url_hashes: HashMap<String, Vec<usize>> =
            HashMap::with_capacity(compiled.url_hashes.len());
        for (i, h) in compiled.url_hashes.iter().enumerate() {
            url_hashes.entry(h.clone()).or_default().push(i);
        }

        Self {
            exact,
            suffix,
            url_hashes,
        }
    }
}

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
    /// Pre-built domain lookup index for the active rule set.
    domain_index: Option<DomainIndex>,
}

impl RuleMatcher {
    /// Creates a new `RuleMatcher` with no active rule set.
    pub fn new() -> Self {
        Self {
            active_set: None,
            domain_index: None,
        }
    }

    /// Creates a new `RuleMatcher` with the given active rule set.
    pub fn with_ruleset(ruleset: RuleSet) -> Self {
        let domain_index = Some(DomainIndex::from_compiled(&ruleset.compiled_rules));
        Self {
            active_set: Some(ruleset),
            domain_index,
        }
    }

    /// Returns a reference to the active rule set, if any.
    pub fn active_set(&self) -> Option<&RuleSet> {
        self.active_set.as_ref()
    }

    /// Activates a new rule set, replacing any previously active set.
    pub fn activate(&mut self, ruleset: RuleSet) {
        self.domain_index = Some(DomainIndex::from_compiled(&ruleset.compiled_rules));
        self.active_set = Some(ruleset);
    }

    /// Deactivates the current rule set (sets to `None`).
    pub fn deactivate(&mut self) {
        self.active_set = None;
        self.domain_index = None;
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
        results.sort_by(|a, b| {
            b.severity
                .partial_cmp(&a.severity)
                .unwrap_or(std::cmp::Ordering::Equal)
        });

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
        self.match_exact_domains(compiled, url, results);

        // Suffix domain matching (S3-T4 will populate suffix_domains)
        self.match_suffix_domains(compiled, url, results);

        // URL hash matching (S3-T5 will populate url_hashes)
        self.match_url_hashes(compiled, url, results);

        // Brand impersonation matching (S3-T6 will populate brand_entries)
        Self::match_brand_impersonation(compiled, url, features, results);

        // High entropy DGA matching
        Self::match_high_entropy(compiled, url, results);

        // Pattern matching (S3-T7 will populate patterns)
        Self::match_patterns(compiled, url, features, results)?;

        // Algorithmic Phishing Heuristics (untrusted hosts, IP literals, free hosting)
        Self::match_heuristics(compiled, url, features, results);

        Ok(())
    }

    /// Match exact domain entries against the URL host.
    fn match_exact_domains(
        &self,
        compiled: &CompiledRules,
        url: &NormalizedUrl,
        results: &mut Vec<MatchResult>,
    ) {
        let host = &url.normalized_host;
        if let Some(idx) = &self.domain_index {
            if let Some(indices) = idx.exact.get(host.as_str()) {
                for &i in indices {
                    let domain = &compiled.exact_domains[i];
                    let (severity, category) = match compiled.exact_meta.get(i) {
                        Some(m) => (m.severity, m.category),
                        None => (Severity::High, compiled.category),
                    };
                    results.push(
                        MatchResult::new(
                            "exact_domain_match",
                            severity,
                            0.9,
                            "exact_domain_block",
                            &compiled.pack_id,
                            category,
                            &format!("Exact domain match: {}", domain),
                        )
                        .with_matched_field("host"),
                    );
                }
            }
            return;
        }

        for (i, domain) in compiled.exact_domains.iter().enumerate() {
            if host == domain {
                let (severity, category) = match compiled.exact_meta.get(i) {
                    Some(m) => (m.severity, m.category),
                    None => (Severity::High, compiled.category),
                };
                results.push(
                    MatchResult::new(
                        "exact_domain_match",
                        severity,
                        0.9,
                        "exact_domain_block",
                        &compiled.pack_id,
                        category,
                        &format!("Exact domain match: {}", domain),
                    )
                    .with_matched_field("host"),
                );
            }
        }
    }

    /// Match suffix domain entries against the URL host.
    fn match_suffix_domains(
        &self,
        compiled: &CompiledRules,
        url: &NormalizedUrl,
        results: &mut Vec<MatchResult>,
    ) {
        let host = &url.normalized_host;
        if let Some(idx) = &self.domain_index {
            let mut matched_indices: Vec<usize> = Vec::new();
            let mut candidate = host.as_str();
            loop {
                if let Some(indices) = idx.suffix.get(candidate) {
                    matched_indices.extend_from_slice(indices);
                }
                match candidate.find('.') {
                    Some(dot) => candidate = &candidate[dot + 1..],
                    None => break,
                }
            }
            if matched_indices.len() > 1 {
                matched_indices.sort_unstable();
            }
            for i in matched_indices {
                let suffix = &compiled.suffix_domains[i];
                let (severity, category) = match compiled.suffix_meta.get(i) {
                    Some(m) => (m.severity, m.category),
                    None => (Severity::High, compiled.category),
                };
                results.push(
                    MatchResult::new(
                        "suffix_domain_match",
                        severity,
                        0.85,
                        "suffix_domain_block",
                        &compiled.pack_id,
                        category,
                        &format!("Suffix domain match: {}", suffix),
                    )
                    .with_matched_field("host"),
                );
            }
            return;
        }

        for (i, suffix) in compiled.suffix_domains.iter().enumerate() {
            if host == suffix || host.ends_with(&format!(".{}", suffix)) {
                let (severity, category) = match compiled.suffix_meta.get(i) {
                    Some(m) => (m.severity, m.category),
                    None => (Severity::High, compiled.category),
                };
                results.push(
                    MatchResult::new(
                        "suffix_domain_match",
                        severity,
                        0.85,
                        "suffix_domain_block",
                        &compiled.pack_id,
                        category,
                        &format!("Suffix domain match: {}", suffix),
                    )
                    .with_matched_field("host"),
                );
            }
        }
    }

    /// Match URL hashes against the computed canonical hash.
    fn match_url_hashes(
        &self,
        compiled: &CompiledRules,
        url: &NormalizedUrl,
        results: &mut Vec<MatchResult>,
    ) {
        if compiled.url_hashes.is_empty() {
            return;
        }
        let hash = compute_url_hash(url);
        if let Some(idx) = &self.domain_index {
            if let Some(indices) = idx.url_hashes.get(hash.as_str()) {
                for &i in indices {
                    let (severity, category) = match compiled.hash_meta.get(i) {
                        Some(m) => (m.severity, m.category),
                        None => (Severity::Critical, compiled.category),
                    };
                    results.push(MatchResult::new(
                        "url_hash_match",
                        severity,
                        1.0,
                        "url_hash_block",
                        &compiled.pack_id,
                        category,
                        "URL matches blocked hash",
                    ));
                }
            }
            return;
        }
        for (i, entry) in compiled.url_hashes.iter().enumerate() {
            if &hash == entry {
                let (severity, category) = match compiled.hash_meta.get(i) {
                    Some(m) => (m.severity, m.category),
                    None => (Severity::Critical, compiled.category),
                };
                results.push(MatchResult::new(
                    "url_hash_match",
                    severity,
                    1.0,
                    "url_hash_block",
                    &compiled.pack_id,
                    category,
                    "URL matches blocked hash",
                ));
            }
        }
    }

    /// Match brand impersonation signals (God-Level Typosquatting/Subdomain checks).
    fn match_brand_impersonation(
        compiled: &CompiledRules,
        url: &NormalizedUrl,
        _features: &UrlFeatures,
        results: &mut Vec<MatchResult>,
    ) {
        let host = &url.normalized_host;
        let registrable = &url.domain_info.registrable_domain;
        let host_lower = host.to_lowercase();
        let rd_lower = registrable.as_deref().unwrap_or("").to_lowercase();
        let rd_first_label = rd_lower.split('.').next().unwrap_or("");

        // 0. Check against unified official brand database (instantly whitelist genuine brand infrastructure)
        if pg_features::brands::is_official_brand_domain(host, registrable.as_deref()) {
            return; // 100% safe, official brand domain or verified CDN infrastructure
        }

        for brand in &compiled.brand_entries {
            let brand_lower = brand.brand.to_lowercase();

            // 1. Check if it's an official domain or legitimate country TLD
            let is_country_tld = (rd_first_label == brand_lower)
                && (brand_lower == "google" || brand_lower == "amazon" || brand_lower == "ebay" || brand_lower == "apple" || brand_lower == "microsoft" || brand_lower == "visa" || brand_lower == "walmart" || brand_lower == "shopee" || brand_lower == "alibaba" || brand_lower == "aliexpress" || brand_lower == "airbnb" || brand_lower == "telegram" || brand_lower == "yahoo");

            let is_official = is_country_tld || brand.official_domains.iter().any(|official| {
                let off_lower = official.to_lowercase();
                host_lower == off_lower
                    || host_lower.ends_with(&format!(".{}", off_lower))
                    || rd_lower == off_lower
            }) || host_lower.ends_with(".microsoft")
                || host_lower.ends_with(".apple")
                || host_lower.ends_with(".amazon")
                || host_lower.ends_with(".aws")
                || host_lower.ends_with(".google")
                || host_lower.ends_with(".goog");

            if is_official {
                continue; // 100% safe, skip impersonation checks
            }

            if pg_features::brands::is_official_brand_domain(host, registrable.as_deref()) {
                continue;
            }

            // 2. Subdomain Hijack Check: Keyword in host but not on official domain
            let mut hijacked = false;
            let mut matched_keyword = String::new();
            for kw in &brand.keywords {
                let kw_lower = kw.to_lowercase();
                if kw_lower.len() < 3 {
                    continue;
                }
                let is_exact_boundary = host_lower == kw_lower
                    || host_lower.starts_with(&format!("{}.", kw_lower))
                    || host_lower.starts_with(&format!("{}-", kw_lower))
                    || host_lower.ends_with(&format!(".{}", kw_lower))
                    || host_lower.ends_with(&format!("-{}", kw_lower))
                    || host_lower.contains(&format!(".{}.", kw_lower))
                    || host_lower.contains(&format!("-{}-", kw_lower))
                    || host_lower.contains(&format!(".{}-", kw_lower))
                    || host_lower.contains(&format!("-{}.", kw_lower));

                if is_exact_boundary {
                    let is_official_for_brand = brand.official_domains.iter().any(|off| {
                        let off_lower = off.to_lowercase();
                        rd_lower == off_lower
                            || host_lower == off_lower
                            || host_lower.ends_with(&format!(".{}", off_lower))
                    });

                    if !is_official_for_brand {
                        hijacked = true;
                        matched_keyword = kw_lower;
                        break;
                    }
                }
            }

            if hijacked {
                results.push(
                    MatchResult::new(
                        &format!("brand_impersonation_subdomain_{}", brand_lower),
                        brand.severity,
                        0.90,
                        "brand_impersonation",
                        &compiled.pack_id,
                        RuleCategory::BrandImpersonation,
                        &format!(
                            "Brand keyword '{}' found in non-official domain",
                            matched_keyword
                        ),
                    )
                    .with_matched_field("host"),
                );
                continue;
            }

            // 3. Typosquatting & Visual Confusable Check on SLD (Registrable Domain)
            // Short brands (<= 5 chars like "apple") must strictly use max distance 1 to avoid English word collisions ("maple", "ample")
            let default_max_dist = if brand_lower.len() <= 5 { 1 } else { 2 };
            let max_dist = brand
                .max_levenshtein_distance
                .map(|d| if brand_lower.len() <= 5 { d.min(1) } else { d })
                .unwrap_or(default_max_dist);

            // Identify SLD (Second-Level Domain) of the registrable domain
            let sld = registrable
                .as_deref()
                .and_then(|rd| rd.split('.').next())
                .unwrap_or("");

            let labels: Vec<&str> = host_lower.split('.').collect();
            let label_count = labels.len();
            for (idx, label) in labels.iter().enumerate() {
                // Skip TLD (last label) and common multi-part TLD second-to-last label (e.g. co.uk, com.mx)
                if idx == label_count - 1 {
                    continue;
                }
                if idx == label_count - 2 && (*label == "com" || *label == "co" || *label == "net" || *label == "org" || *label == "gov" || *label == "edu") {
                    continue;
                }
                if *label == "www" || *label == "test" || *label == "example" || label.len() <= 3 {
                    continue;
                }

                // Whitelist known legitimate dictionary/tech words that are distance 1-2 from brands
                let is_known_benign = *label == "moodle"
                    || *label == "doodle"
                    || *label == "zedge"
                    || *label == "ficbook"
                    || *label == "jooble"
                    || *label == "gofile"
                    || *label == "lever"
                    || *label == "appier"
                    || *label == "appiersig"
                    || *label == "paheal"
                    || *label == "larazon"
                    || *label == "tranche"
                    || *label == "ayhal"
                    || *label == "applvn"
                    || *label == "goldapple"
                    || *label == "avple"
                    || *label == "behance"
                    || *label == "apply"
                    || *label == "maple"
                    || *label == "apps"
                    || *label == "ample"
                    || *label == "applet"
                    || *label == "appleton"
                    || *label == "table"
                    || *label == "cable";
                if is_known_benign {
                    continue;
                }

                // Only check typosquatting/confusable on SLD or user subdomains if label is NOT a generic functional subdomain
                let is_sld = !sld.is_empty() && *label == sld;
                let is_generic_sub = !is_sld && matches!(
                    *label,
                    "apps" | "apply" | "mail" | "docs" | "blog" | "shop" | "store" | "cloud" | "dev" | "api" | "auth" | "help" | "info"
                );
                if is_generic_sub {
                    continue;
                }

                // A. Direct confusable substitution check
                let normalized = label
                    .replace("rn", "m")
                    .replace("vv", "w")
                    .replace('0', "o")
                    .replace('1', "l")
                    .replace("cl", "d")
                    .replace("ii", "fl");

                // Only trigger if an actual substitution occurred and exactly matches brand
                if normalized != *label && normalized == brand_lower {
                    results.push(
                        MatchResult::new(
                            &format!("visual_confusable_{}", brand_lower),
                            brand.severity,
                            0.98,
                            "visual_confusable",
                            &compiled.pack_id,
                            RuleCategory::BrandImpersonation,
                            &format!(
                                "Visual confusable substitution detected: '{}' mimics '{}'",
                                label, brand.brand
                            ),
                        )
                        .with_matched_field("host"),
                    );
                    break;
                }

                // B. Damerau-Levenshtein edit-distance check strictly on the registered domain SLD
                // Subdomains of arbitrary domains (e.g. apps.example.com, apply.university.edu) do not typosquat via edit distance
                if is_sld {
                    let dist = pg_features::math::distance::compute_damerau_levenshtein(
                        label,
                        &brand_lower,
                    );
                    let is_suspicious_structure = label.contains('-') || label.chars().any(|c| c.is_ascii_digit());
                    if dist > 0 && dist <= max_dist && (dist == 1 || is_suspicious_structure) {
                        results.push(
                            MatchResult::new(
                                &format!("typosquatting_{}", brand_lower),
                                brand.severity,
                                0.95,
                                "typosquatting",
                                &compiled.pack_id,
                                RuleCategory::BrandImpersonation,
                                &format!(
                                    "Typosquatting detected: '{}' resembles '{}' (dist {})",
                                    label, brand.brand, dist
                                ),
                            )
                            .with_matched_field("host"),
                        );
                        break;
                    }
                }
            }
        }

        // 4. Integrated 50+ Brand Database Check from pg-features (covering host, path, query)
        let feature_brand_check = pg_features::brands::check_url_brand_impersonation(
            host,
            registrable.as_deref(),
            &url.normalized_path,
            url.normalized_query.as_deref(),
        );
        if feature_brand_check.is_impersonation {
            let brand_name = feature_brand_check
                .impersonated_brand
                .unwrap_or_else(|| "brand".to_string());
            results.push(
                MatchResult::new(
                    &format!("brand_impersonation_{}", brand_name.to_lowercase()),
                    Severity::High,
                    0.90,
                    "brand_impersonation",
                    &compiled.pack_id,
                    RuleCategory::BrandImpersonation,
                    &format!("Domain/path impersonates known brand '{}'", brand_name),
                )
                .with_matched_field("host"),
            );
        }
    }

    /// Match heuristic signals (free hosting, cheap TLDs, IP literals with login paths).
    fn match_heuristics(
        compiled: &CompiledRules,
        url: &NormalizedUrl,
        features: &UrlFeatures,
        results: &mut Vec<MatchResult>,
    ) {
        let host = &url.normalized_host;
        let path = &url.normalized_path;
        let host_lower = host.to_lowercase();
        let path_lower = path.to_lowercase();

        // 1. IP Address Host with Path Check
        if features.domain.is_ip_literal {
            results.push(
                MatchResult::new(
                    "ip_literal_phish_heuristic",
                    Severity::High,
                    0.85,
                    "suspicious_pattern",
                    &compiled.pack_id,
                    RuleCategory::SuspiciousPattern,
                    "URL uses an IP literal host instead of a domain name",
                )
                .with_matched_field("host"),
            );
            return;
        }

        let registrable = url.domain_info.registrable_domain.as_deref();

        // 2. Free Hosting / SaaS Platform Abuse Detection
        if pg_features::brands::check_free_hosting_abuse(
            host,
            registrable,
            path,
            url.normalized_query.as_deref(),
        ) {
            results.push(
                MatchResult::new(
                    "free_hosting_abuse_heuristic",
                    Severity::High,
                    0.92,
                    "suspicious_pattern",
                    &compiled.pack_id,
                    RuleCategory::SuspiciousPattern,
                    "Phishing Heuristic: Suspicious credential harvesting or brand misuse hosted on free SaaS provider",
                )
                .with_matched_field("host"),
            );
        }

        // 3. Compromised CMS Phishing Path Detection (/wp-admin/, /wp-content/ with html phishing payloads)
        let is_cms_path = path_lower.contains("/wp-admin/")
            || path_lower.contains("/wp-content/")
            || path_lower.contains("/wp-includes/");
        if is_cms_path {
            let has_html_payload = path_lower.ends_with(".html") || path_lower.ends_with(".htm");
            let has_cms_auth_phish = (path_lower.contains("/login")
                || path_lower.contains("/signin")
                || path_lower.contains("/verify")
                || path_lower.contains("googledrive")
                || path_lower.contains("onedrive"))
                && (has_html_payload || path_lower.ends_with(".php"));
            if has_cms_auth_phish
                || (has_html_payload
                    && (path_lower.contains("/wp-content/uploads/")
                        || path_lower.contains("/wp-includes/")))
            {
                results.push(
                    MatchResult::new(
                        "compromised_cms_phishing",
                        Severity::High,
                        0.92,
                        "suspicious_pattern",
                        &compiled.pack_id,
                        RuleCategory::SuspiciousPattern,
                        "Phishing Heuristic: Phishing payload or credential harvester hosted inside compromised CMS directory",
                    )
                    .with_matched_field("path"),
                );
            }
        }

        // 4. Double Domain / ccTLD Subdomain Hijacking (e.g. roblox.com.ss, paypal.com.attacker.com)
        // Skip official brand / known enterprise CDN CNAME infrastructure (e.g. apple.com.akamaized.net)
        if url.domain_info.subdomain_count > 0
            && !pg_features::brands::is_official_brand_domain(host, registrable)
        {
            if let Some(ref rd) = url.domain_info.registrable_domain {
                let sub = host_lower
                    .strip_suffix(rd)
                    .unwrap_or(&host_lower)
                    .trim_end_matches('.');
                if sub.ends_with(".com")
                    || sub.ends_with(".net")
                    || sub.ends_with(".org")
                    || sub.contains(".com.")
                    || sub.contains(".net.")
                {
                    results.push(
                        MatchResult::new(
                            "double_domain_spoofing",
                            Severity::High,
                            0.95,
                            "suspicious_pattern",
                            &compiled.pack_id,
                            RuleCategory::SuspiciousPattern,
                            "Phishing Heuristic: Subdomain embeds a fake top-level domain (.com) to deceive users",
                        )
                        .with_matched_field("host"),
                    );
                }
            }
        }

        // 5. Sensitive Credential / Phishing Path Detection
        let has_sensitive_path = path_lower.contains("login")
            || path_lower.contains("signin")
            || path_lower.contains("verify")
            || path_lower.contains("account")
            || path_lower.contains("secure")
            || path_lower.contains("update")
            || path_lower.contains("auth")
            || path_lower.contains("confirm")
            || path_lower.contains("password")
            || path_lower.contains("webmail")
            || path_lower.contains("banking");

        // Suspicious phishing-heavy TLDs
        let is_suspicious_tld = host_lower.ends_with(".top")
            || host_lower.ends_with(".xyz")
            || host_lower.ends_with(".surf")
            || host_lower.ends_with(".click")
            || host_lower.ends_with(".monster")
            || host_lower.ends_with(".cfd")
            || host_lower.ends_with(".buzz")
            || host_lower.ends_with(".cam")
            || host_lower.ends_with(".sbs")
            || host_lower.ends_with(".rest")
            || host_lower.ends_with(".tk")
            || host_lower.ends_with(".ml")
            || host_lower.ends_with(".ga")
            || host_lower.ends_with(".cf")
            || host_lower.ends_with(".gq")
            || host_lower.ends_with(".rw")
            || host_lower.ends_with(".cc")
            || host_lower.ends_with(".ly")
            || host_lower.ends_with(".kg");

        if is_suspicious_tld && (has_sensitive_path || features.tokens.has_brand_domain_mismatch) {
            results.push(
                MatchResult::new(
                    "high_abuse_tld_phishing",
                    Severity::High,
                    0.92,
                    "suspicious_pattern",
                    &compiled.pack_id,
                    RuleCategory::SuspiciousPattern,
                    "Phishing Heuristic: High-abuse TLD coupled with credential or brand mismatch",
                )
                .with_matched_field("host"),
            );
        }

        if has_sensitive_path {
            let has_query_credentials = url.normalized_query.as_ref().map_or(false, |q| {
                q.contains("email=")
                    || q.contains("user=")
                    || q.contains("token=")
                    || q.contains("id=")
                    || q.contains("redirect=")
            });

            // Ephemeral tunnels and high-abuse dynamic DNS (production SaaS like Vercel/Pages are handled accurately by check_free_hosting_abuse)
            let is_disposable_or_tunnel = host_lower.ends_with(".duckdns.org")
                || host_lower.ends_with(".ngrok-free.app")
                || host_lower.ends_with(".ngrok.io")
                || host_lower.ends_with(".000webhostapp.com")
                || host_lower.ends_with(".loca.lt")
                || host_lower.ends_with(".serveo.net")
                || host_lower.ends_with(".wcomhost.com");

            let is_known_cdn = host_lower.ends_with(".fbcdn.net")
                || host_lower.ends_with(".akadns.net")
                || host_lower.ends_with(".azureedge.net")
                || host_lower.ends_with(".cloudfront.net")
                || host_lower.ends_with(".windows.net")
                || host_lower.ends_with(".azurewebsites.net")
                || host_lower.ends_with(".onmicrosoft.com")
                || host_lower.ends_with(".in-addr.arpa")
                || host_lower.ends_with(".ip6.arpa")
                || pg_features::brands::is_official_brand_domain(host, registrable);

            if !is_known_cdn
                && (is_disposable_or_tunnel
                    || (is_suspicious_tld && (has_query_credentials || features.domain.has_excessive_hyphens))
                    || (features.domain.subdomain_count >= 2 && features.domain.has_excessive_hyphens)
                    || (has_query_credentials && features.domain.has_excessive_hyphens))
            {
                results.push(MatchResult::new(
                    "untrusted_host_phishing_heuristic",
                    Severity::High,
                    0.88,
                    "suspicious_pattern",
                    &compiled.pack_id,
                    RuleCategory::SuspiciousPattern,
                    "Phishing Heuristic: Sensitive credential harvesting path on unverified disposable/tunnel host or deceptive subdomain",
                ).with_matched_field("host"));
            }
        }

        // 6. Embedded External Domain in Path or Query (e.g. /www.santanderbanco.es/, /mb/pg_www.wellsfargo.com, www-roblox-com)
        let is_non_archive = !host_lower.ends_with("archive.org")
            && !host_lower.ends_with("googleusercontent.com")
            && !host_lower.ends_with("google.com");
        let valid_host = host_lower.contains('.');
        if valid_host
            && is_non_archive
            && !pg_features::brands::is_official_brand_domain(host, registrable)
        {
            let query_lower = url.normalized_query.as_deref().unwrap_or("").to_lowercase();
            let full_path_query = format!("{}?{}", path_lower, query_lower);

            let self_rd = registrable.unwrap_or(host_lower.as_str()).to_lowercase();
            let extract_embedded_external = |haystack: &str| -> bool {
                for prefix in ["www.", "www1.", "secure.", "www-"] {
                    let mut rest = haystack;
                    while let Some(pos) = rest.find(prefix) {
                        let after = &rest[pos..];
                        let token: String = after
                            .chars()
                            .take_while(|c| c.is_ascii_alphanumeric() || *c == '.' || *c == '-')
                            .collect();
                        let normalized_tok = if prefix == "www-" {
                            token
                                .replace("-com", ".com")
                                .replace("-net", ".net")
                                .replace("-org", ".org")
                        } else {
                            token.clone()
                        };
                        let has_tld = [".com", ".net", ".org", ".es", ".ca", ".co.uk"]
                            .iter()
                            .any(|tld| normalized_tok.ends_with(tld) || normalized_tok.contains(&format!("{}.", tld)));
                        if has_tld {
                            let is_same_domain = normalized_tok == host_lower
                                || normalized_tok == self_rd
                                || normalized_tok.ends_with(&format!(".{}", self_rd));
                            if !is_same_domain {
                                return true;
                            }
                        }
                        rest = &rest[pos + prefix.len()..];
                    }
                }
                haystack.contains("/directing/")
                    && (haystack.contains(".com")
                        || haystack.contains(".net")
                        || haystack.contains(".org"))
            };

            let has_embedded_domain = extract_embedded_external(&full_path_query);

            if has_embedded_domain {
                results.push(
                    MatchResult::new(
                        "embedded_domain_in_path",
                        Severity::High,
                        0.92,
                        "suspicious_pattern",
                        &compiled.pack_id,
                        RuleCategory::SuspiciousPattern,
                        "Phishing Heuristic: Path/query embeds an external target website domain to disguise phishing pages",
                    )
                    .with_matched_field("path"),
                );
            }
        }

        // 7. Numeric/Digit-Heavy Registrable Domain with Banking or PHP Phishing Kit Paths (e.g. 000025123.com/banks/cibc, 01etr7ns-f3r.me)
        if let Some(rd) = registrable {
            let sld = rd.split('.').next().unwrap_or("");
            let digit_count = sld.chars().filter(|c| c.is_ascii_digit()).count();
            let is_numeric_or_disposable = (sld.starts_with('0') && sld.chars().nth(1).map_or(false, |c| c.is_ascii_digit()))
                || (sld.len() >= 5 && digit_count == sld.len())
                || (sld.len() >= 5 && digit_count >= 2 && (digit_count as f64 / sld.len() as f64) >= 0.25)
                || url.normalized_host.split('.').any(|lbl| lbl.len() >= 8 && lbl.chars().all(|c| c.is_ascii_digit()));

            if is_numeric_or_disposable {
                let has_kit_path = path_lower.contains("/banks/")
                    || path_lower.contains("/finance/")
                    || path_lower.contains("/directing/")
                    || path_lower.contains("/moncompte/")
                    || path_lower.contains("moncompte")
                    || path_lower.ends_with(".php")
                    || path_lower.contains("customer_center")
                    || path_lower.contains("myaccount")
                    || path_lower.contains("servizio_assistenza")
                    || path_lower.contains("/w/")
                    || path_lower.contains("clientsignin")
                    || path_lower.contains("cra/")
                    || path_lower.contains("/details.php")
                    || has_sensitive_path;
                if has_kit_path {
                    results.push(
                        MatchResult::new(
                            "numeric_domain_phishing_kit",
                            Severity::High,
                            0.90,
                            "suspicious_pattern",
                            &compiled.pack_id,
                            RuleCategory::SuspiciousPattern,
                            "Phishing Heuristic: Numeric or zero-prefixed disposable domain serving financial or credential kit paths",
                        )
                        .with_matched_field("host"),
                    );
                }
            }
        }

        // 8. Obfuscated 32-char Hex MD5 / 40-char SHA1 Directory with Phishing Script
        let has_hex_session_dir = path_lower
            .split('/')
            .any(|seg| (seg.len() == 32 || seg.len() == 40) && seg.chars().all(|c| c.is_ascii_hexdigit()));

        if has_hex_session_dir {
            let has_phish_file = path_lower.ends_with(".php")
                || path_lower.contains("firma")
                || path_lower.contains("codigo")
                || path_lower.contains("sms")
                || path_lower.contains("cuenta")
                || path_lower.contains("login")
                || path_lower.contains("signin")
                || path_lower.contains("verify")
                || path_lower.contains("account")
                || path_lower.contains("webmail")
                || path_lower.contains("inner_pag")
                || path_lower.contains("moncompte")
                || path_lower.contains("/mobilefree/");

            if has_phish_file {
                results.push(
                    MatchResult::new(
                        "hex_dir_php_phish_kit",
                        Severity::High,
                        0.90,
                        "suspicious_pattern",
                        &compiled.pack_id,
                        RuleCategory::SuspiciousPattern,
                        "Phishing Heuristic: Obfuscated 32/40-char hex session directory serving credential handler",
                    )
                    .with_matched_field("path"),
                );
            }
        }

        // 9. Public Cloud Object Storage Bucket Phishing Kit (e.g. AWS S3, Tencent COS, Azure Blob with onedrive.html)
        let is_cloud_storage = host_lower.contains(".s3.")
            || host_lower.contains(".s3-")
            || host_lower.contains(".myqcloud.com")
            || host_lower.contains(".blob.core.windows.net")
            || host_lower.contains(".storage.googleapis.com");

        if is_cloud_storage {
            let has_storage_phish = path_lower.contains("onedrive")
                || path_lower.contains("office365")
                || path_lower.contains("sharepoint")
                || path_lower.contains("login.html")
                || path_lower.contains("signin.html")
                || path_lower.contains("document.html")
                || path_lower.contains("docusign");

            if has_storage_phish {
                results.push(
                    MatchResult::new(
                        "cloud_storage_phish_kit",
                        Severity::High,
                        0.92,
                        "suspicious_pattern",
                        &compiled.pack_id,
                        RuleCategory::SuspiciousPattern,
                        "Phishing Heuristic: Public cloud storage bucket hosting credential harvesting landing page",
                    )
                    .with_matched_field("path"),
                );
            }
        }

        // 10. Multi-digit Subdomain Bulk Tracking Campaign (e.g. 02402300601394318587048.jamb2022.co/?0263...=base64)
        if url.normalized_host.split('.').any(|lbl| lbl.len() >= 12 && lbl.chars().all(|c| c.is_ascii_digit()))
            && url.normalized_query.as_ref().map_or(false, |q| q.len() >= 15 && q.contains('='))
        {
            results.push(
                MatchResult::new(
                    "numeric_tracking_phish_campaign",
                    Severity::High,
                    0.90,
                    "suspicious_pattern",
                    &compiled.pack_id,
                    RuleCategory::SuspiciousPattern,
                    "Phishing Heuristic: Automated bulk campaign link with serialized numeric tracking identifier",
                )
                .with_matched_field("host"),
            );
        }
    }

    /// Match High Entropy DGA domains.
    fn match_high_entropy(
        compiled: &CompiledRules,
        url: &NormalizedUrl,
        results: &mut Vec<MatchResult>,
    ) {
        if compiled.entropy_entries.is_empty() {
            return;
        }

        // Calculate entropy on the SLD (Second-Level Domain) rather than long CDN subdomains
        let host_to_check = if let Some(rd) = &url.domain_info.registrable_domain {
            rd.split('.').next().unwrap_or(&url.normalized_host)
        } else {
            &url.normalized_host
        };

        // Ignore short SLDs (< 10 chars) as entropy on short strings is noisy
        if host_to_check.len() < 10 {
            return;
        }

        let entropy = pg_features::math::entropy::calculate_entropy(host_to_check);

        for entry in &compiled.entropy_entries {
            // Require higher threshold for SLD entropy (>= 4.60)
            if entropy >= entry.min_entropy.max(4.60) {
                results.push(
                    MatchResult::new(
                        "high_entropy_dga",
                        Severity::Medium, // Medium severity so multi-factor verification is required
                        0.80,
                        "dga_detected",
                        &compiled.pack_id,
                        RuleCategory::SuspiciousPattern,
                        &format!(
                            "DGA Detected: Entropy {:.2} >= {:.2}",
                            entropy, entry.min_entropy
                        ),
                    )
                    .with_matched_field("host"),
                );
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
        let _ = _features;
        let host = &url.normalized_host;
        let path = &url.normalized_path;
        let query = url.normalized_query.as_deref().unwrap_or("");

        for entry in &compiled.patterns {
            if let Some(ref regex) = entry.compiled {
                let (target_str, field_name) = match entry.match_on.as_str() {
                    "host" => (host.as_str(), "host"),
                    "query" => (query, "query"),
                    _ => (path.as_str(), "path"), // default to path
                };

                if regex.is_match(target_str) {
                    results.push(
                        MatchResult::new(
                            "pattern_match",
                            entry.severity,
                            0.7, // Set confidence to 0.7 for pattern match
                            "suspicious_pattern",
                            &compiled.pack_id,
                            RuleCategory::SuspiciousPattern,
                            &entry.description,
                        )
                        .with_matched_field(field_name),
                    );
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

#[cfg(test)]
mod domain_index_tests {
    use super::*;
    use crate::models::RuleMeta;

    fn linear_exact_and_suffix(
        compiled: &CompiledRules,
        url: &NormalizedUrl,
    ) -> Vec<MatchResult> {
        let host = &url.normalized_host;
        let mut out = Vec::new();
        for (i, domain) in compiled.exact_domains.iter().enumerate() {
            if host == domain {
                let (severity, category) = match compiled.exact_meta.get(i) {
                    Some(m) => (m.severity, m.category),
                    None => (Severity::High, compiled.category),
                };
                out.push(
                    MatchResult::new(
                        "exact_domain_match",
                        severity,
                        0.9,
                        "exact_domain_block",
                        &compiled.pack_id,
                        category,
                        &format!("Exact domain match: {}", domain),
                    )
                    .with_matched_field("host"),
                );
            }
        }
        for (i, suffix) in compiled.suffix_domains.iter().enumerate() {
            if host == suffix || host.ends_with(&format!(".{}", suffix)) {
                let (severity, category) = match compiled.suffix_meta.get(i) {
                    Some(m) => (m.severity, m.category),
                    None => (Severity::High, compiled.category),
                };
                out.push(
                    MatchResult::new(
                        "suffix_domain_match",
                        severity,
                        0.85,
                        "suffix_domain_block",
                        &compiled.pack_id,
                        category,
                        &format!("Suffix domain match: {}", suffix),
                    )
                    .with_matched_field("host"),
                );
            }
        }
        out.sort_by(|a, b| {
            b.severity
                .partial_cmp(&a.severity)
                .unwrap_or(std::cmp::Ordering::Equal)
        });
        out
    }

    #[test]
    fn test_indexed_domain_matching_identical_to_linear_scan() {
        let mut ruleset = RuleSet::new("diff-pack", "1.0.0", RuleCategory::OfficialBlock);
        ruleset.compiled_rules.exact_domains = vec![
            "exact.example.com".into(),
            "exact.example.com".into(),
            "login.evil.org".into(),
        ];
        ruleset.compiled_rules.exact_meta = vec![
            RuleMeta {
                severity: Severity::Medium,
                category: RuleCategory::SuspiciousPattern,
            },
            RuleMeta {
                severity: Severity::Critical,
                category: RuleCategory::OfficialBlock,
            },
            RuleMeta {
                severity: Severity::High,
                category: RuleCategory::OfficialBlock,
            },
        ];
        ruleset.compiled_rules.suffix_domains = vec![
            "evil.org".into(),
            "sub.evil.org".into(),
            "allow-suffix.example.net".into(),
        ];
        ruleset.compiled_rules.suffix_meta = vec![
            RuleMeta {
                severity: Severity::High,
                category: RuleCategory::OfficialBlock,
            },
            RuleMeta {
                severity: Severity::Critical,
                category: RuleCategory::MalwareDownload,
            },
            RuleMeta {
                severity: Severity::Safe,
                category: RuleCategory::OfficialAllow,
            },
        ];

        let compiled_copy = ruleset.compiled_rules.clone();
        let matcher = RuleMatcher::with_ruleset(ruleset);

        let test_urls = [
            "https://exact.example.com/a",
            "https://sub.exact.example.com/a",
            "https://login.evil.org/auth",
            "https://deep.sub.evil.org/pay",
            "https://evil.org/",
            "https://not-evil.org/",
            "https://cdn.allow-suffix.example.net/app.js",
            "https://wikipedia.org/wiki/Main_Page",
        ];

        for u in test_urls {
            let norm = pg_url::normalize_url(u).unwrap();
            let feats = pg_features::extract_features(&norm, None);
            let indexed = matcher.match_url(&norm, &feats).unwrap();
            let linear = linear_exact_and_suffix(&compiled_copy, &norm);
            assert_eq!(indexed, linear, "Mismatch for URL: {}", u);
        }
    }

    #[test]
    fn test_indexed_url_hash_matching_identical_to_linear_scan() {
        let mut ruleset = RuleSet::new("hash-diff", "1.0.0", RuleCategory::OfficialBlock);
        let hit_url = pg_url::normalize_url("https://phish.example.net/steal/login.php").unwrap();
        let hit_hash = compute_url_hash(&hit_url);
        ruleset.compiled_rules.url_hashes = vec![
            hit_hash.clone(),
            "0000000000000000000000000000000000000000000000000000000000000000".into(),
            hit_hash,
        ];
        ruleset.compiled_rules.hash_meta = vec![
            RuleMeta {
                severity: Severity::High,
                category: RuleCategory::OfficialBlock,
            },
            RuleMeta {
                severity: Severity::Critical,
                category: RuleCategory::MalwareDownload,
            },
            RuleMeta {
                severity: Severity::Critical,
                category: RuleCategory::MalwareDownload,
            },
        ];

        let matcher = RuleMatcher::with_ruleset(ruleset);
        for u in [
            "https://phish.example.net/steal/login.php",
            "https://benign.example.org/home",
        ] {
            let norm = pg_url::normalize_url(u).unwrap();
            let feats = pg_features::extract_features(&norm, None);
            let indexed = matcher.match_url(&norm, &feats).unwrap();
            let compiled = &matcher.active_set().unwrap().compiled_rules;
            let mut linear = Vec::new();
            let h = compute_url_hash(&norm);
            for (i, entry) in compiled.url_hashes.iter().enumerate() {
                if &h == entry {
                    let m = compiled.hash_meta[i];
                    linear.push(MatchResult::new(
                        "url_hash_match",
                        m.severity,
                        1.0,
                        "url_hash_block",
                        &compiled.pack_id,
                        m.category,
                        "URL matches blocked hash",
                    ));
                }
            }
            linear.sort_by(|a, b| {
                b.severity
                    .partial_cmp(&a.severity)
                    .unwrap_or(std::cmp::Ordering::Equal)
            });
            assert_eq!(indexed, linear, "Hash match mismatch for {}", u);
        }
    }
}
