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
        Self::match_exact_domains(compiled, url, results);

        // Suffix domain matching (S3-T4 will populate suffix_domains)
        Self::match_suffix_domains(compiled, url, results);

        // URL hash matching (S3-T5 will populate url_hashes)
        Self::match_url_hashes(compiled, url, results);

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
        compiled: &CompiledRules,
        url: &NormalizedUrl,
        results: &mut Vec<MatchResult>,
    ) {
        let host = &url.normalized_host;
        for domain in &compiled.exact_domains {
            if host == domain {
                results.push(
                    MatchResult::new(
                        "exact_domain_match",
                        Severity::High,
                        0.9,
                        "exact_domain_block",
                        &compiled.pack_id,
                        compiled.category,
                        &format!("Exact domain match: {}", domain),
                    )
                    .with_matched_field("host"),
                );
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
                results.push(
                    MatchResult::new(
                        "suffix_domain_match",
                        Severity::High,
                        0.85,
                        "suffix_domain_block",
                        &compiled.pack_id,
                        compiled.category,
                        &format!("Suffix domain match: {}", suffix),
                    )
                    .with_matched_field("host"),
                );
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
                && (brand_lower == "google" || brand_lower == "amazon" || brand_lower == "ebay" || brand_lower == "apple" || brand_lower == "microsoft" || brand_lower == "visa" || brand_lower == "walmart" || brand_lower == "shopee" || brand_lower == "alibaba" || brand_lower == "aliexpress" || brand_lower == "airbnb" || brand_lower == "telegram");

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

            // 3. Typosquatting & Visual Confusable Check across all host labels
            let max_dist = brand.max_levenshtein_distance.unwrap_or(2);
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

                // Whitelist known legitimate dictionary/tech apex domains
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
                    || *label == "behance";
                if is_known_benign {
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

                // B. Damerau-Levenshtein edit-distance check
                let dist = pg_features::math::distance::compute_damerau_levenshtein(
                    label,
                    &brand_lower,
                );
                // On apex domains, require dist == 1 or presence of hyphens/digits/subdomains
                let is_suspicious_structure = label.contains('-') || label.chars().any(|c| c.is_ascii_digit()) || url.domain_info.subdomain_count > 0;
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

        // 3. Compromised CMS Phishing Path Detection (/wp-admin/, /wp-content/ with html/drive/login)
        let is_cms_path = path_lower.contains("/wp-admin/")
            || path_lower.contains("/wp-content/")
            || path_lower.contains("/wp-includes/");
        if is_cms_path {
            let has_cms_payload = path_lower.ends_with(".html")
                || path_lower.ends_with(".htm")
                || path_lower.contains("drive")
                || path_lower.contains("login")
                || path_lower.contains("account")
                || path_lower.contains("doc")
                || path_lower.contains("view")
                || path_lower.contains("index");
            if has_cms_payload {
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
        if url.domain_info.subdomain_count > 0 {
            if let Some(ref rd) = url.domain_info.registrable_domain {
                let sub = host_lower.trim_end_matches(rd).trim_end_matches('.');
                if sub.ends_with(".com") || sub.ends_with(".net") || sub.ends_with(".org") || sub.contains(".com.") || sub.contains(".net.") {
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

            // Known free hosting, disposable tunnels, and dynamic DNS frequently abused for phishing
            let is_disposable_or_tunnel = host_lower.ends_with(".duckdns.org")
                || host_lower.ends_with(".ngrok-free.app")
                || host_lower.ends_with(".ngrok.io")
                || host_lower.ends_with(".000webhostapp.com")
                || host_lower.ends_with(".loca.lt")
                || host_lower.ends_with(".serveo.net")
                || host_lower.ends_with(".firebaseapp.com")
                || host_lower.ends_with(".web.app")
                || host_lower.ends_with(".glitch.me")
                || host_lower.ends_with(".surge.sh")
                || host_lower.ends_with(".pages.dev")
                || host_lower.ends_with(".workers.dev")
                || host_lower.ends_with(".vercel.app")
                || host_lower.ends_with(".weebly.com")
                || host_lower.ends_with(".wixsite.com");

            let is_known_cdn = host_lower.ends_with(".fbcdn.net")
                || host_lower.ends_with(".akadns.net")
                || host_lower.ends_with(".azureedge.net")
                || host_lower.ends_with(".cloudfront.net")
                || host_lower.ends_with(".windows.net")
                || host_lower.ends_with(".azurewebsites.net")
                || host_lower.ends_with(".onmicrosoft.com")
                || host_lower.ends_with(".in-addr.arpa")
                || host_lower.ends_with(".ip6.arpa");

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
