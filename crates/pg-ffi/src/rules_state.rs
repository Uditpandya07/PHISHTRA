//! Shared rules + user-list state for the C-ABI and WASM surfaces.
//!
//! The scanner is rebuilt from this state whenever a rule pack or the user
//! lists change, so:
//! - loading a pack never drops user rules (and vice versa);
//! - loading several packs keeps all of them (same `pack_id` replaces).
//!
//! # Privacy
//!
//! Validation errors never contain domain values, only the rule index.

use std::collections::HashMap;
use std::net::IpAddr;

use serde::{Deserialize, Serialize};

use pg_core::models::ScannerConfig;
use pg_core::scanner::Scanner;
use pg_model::NoModelScoreProvider;
use pg_policy::{PolicyConfig, PolicyEngine};
use pg_rules::models::{normalize_domain_entry, RuleCategory, RuleSet, UserListMatcher};
use pg_rules::RuleMatcher;

/// Maximum user rules accepted in one `set_user_rules` call.
pub const MAX_USER_RULES: usize = 10_000;

const MAX_DOMAIN_LEN: usize = 253;
const MAX_LABEL_LEN: usize = 63;

#[derive(Debug, Deserialize)]
struct UserRuleInput {
    domain: String,
    action: String,
    #[serde(default, rename = "match")]
    match_kind: Option<String>,
}

/// Loaded rule packs plus user lists; produces a ready scanner.
#[derive(Clone, Default)]
pub struct RulesState {
    packs: Vec<RuleSet>,
    user_lists: UserListMatcher,
    highest_pack_versions: HashMap<String, String>,
}

impl RulesState {
    /// Validate `min_app_version` / `min_core_version` compatibility and
    /// reject rollbacks (an incoming pack whose `pack_id` matches an active
    /// pack or persisted floor with a strictly higher SemVer).
    pub fn check_pack_update(
        &self,
        manifest: &pg_update::SignedManifest,
        incoming: &RuleSet,
        app_version: &str,
        core_version: &str,
    ) -> Result<(), String> {
        pg_update::compatibility::check_range_compatibility(
            &manifest.compatibility,
            app_version,
            core_version,
            manifest.pack_type.clone(),
        )
        .map_err(|e| e.to_string())?;

        if let Some(inc_v) = parse_semver_tuple(&incoming.version) {
            let mut floor_ver: Option<(&str, (u64, u64, u64))> = None;

            if let Some(active) = self.packs.iter().find(|p| p.pack_id == incoming.pack_id) {
                if let Some(act_v) = parse_semver_tuple(&active.version) {
                    floor_ver = Some((active.version.as_str(), act_v));
                }
            }
            if let Some(persisted) = self.highest_pack_versions.get(&incoming.pack_id) {
                if let Some(per_v) = parse_semver_tuple(persisted) {
                    if floor_ver.map_or(true, |(_, v)| per_v > v) {
                        floor_ver = Some((persisted.as_str(), per_v));
                    }
                }
            }

            if let Some((floor_str, floor_v)) = floor_ver {
                if inc_v < floor_v {
                    return Err(format!(
                        "rollback rejected for pack '{}': {} < active {}",
                        incoming.pack_id, incoming.version, floor_str
                    ));
                }
            }
        }
        Ok(())
    }

    /// Add or replace a pack (matched by `pack_id`) and advance its persisted version floor.
    pub fn upsert_pack(&mut self, rules: RuleSet) {
        if let Some(inc_v) = parse_semver_tuple(&rules.version) {
            let should_update = self
                .highest_pack_versions
                .get(&rules.pack_id)
                .and_then(|v| parse_semver_tuple(v))
                .map_or(true, |cur_v| inc_v > cur_v);
            if should_update {
                self.highest_pack_versions
                    .insert(rules.pack_id.clone(), rules.version.clone());
            }
        }
        match self.packs.iter_mut().find(|p| p.pack_id == rules.pack_id) {
            Some(slot) => *slot = rules,
            None => self.packs.push(rules),
        }
    }

    /// Restore persisted highest accepted versions per `pack_id` (JSON object `{pack_id: version}`).
    pub fn seed_pack_versions_json(&mut self, json: &str) -> Result<usize, String> {
        let trimmed = json.trim();
        if trimmed.is_empty() {
            return Ok(0);
        }
        let map: HashMap<String, String> =
            serde_json::from_str(trimmed).map_err(|e| format!("invalid pack versions JSON: {}", e))?;
        let mut applied = 0usize;
        for (pack_id, ver) in map {
            if let Some(new_v) = parse_semver_tuple(&ver) {
                let should_update = self
                    .highest_pack_versions
                    .get(&pack_id)
                    .and_then(|v| parse_semver_tuple(v))
                    .map_or(true, |cur_v| new_v > cur_v);
                if should_update {
                    self.highest_pack_versions.insert(pack_id, ver);
                    applied += 1;
                }
            }
        }
        Ok(applied)
    }

    /// Export highest accepted versions per `pack_id` as a JSON object `{pack_id: version}`.
    pub fn get_pack_versions_json(&self) -> String {
        serde_json::to_string(&self.highest_pack_versions).unwrap_or_else(|_| "{}".to_string())
    }

    pub fn set_user_lists(&mut self, lists: UserListMatcher) {
        self.user_lists = lists;
    }

    pub fn pack_count(&self) -> usize {
        self.packs.len()
    }

    /// Merge all packs into one `RuleSet`, attach user lists.
    fn merged(&self) -> RuleSet {
        let mut merged = match self.packs.first() {
            Some(first) => first.clone(),
            None => RuleSet::new("user-rules", "0.0.0", RuleCategory::OfficialBlock),
        };
        for pack in self.packs.iter().skip(1) {
            let src = &pack.compiled_rules;
            let dst = &mut merged.compiled_rules;
            dst.exact_domains.extend(src.exact_domains.iter().cloned());
            dst.exact_meta.extend(src.exact_meta.iter().copied());
            dst.suffix_domains.extend(src.suffix_domains.iter().cloned());
            dst.suffix_meta.extend(src.suffix_meta.iter().copied());
            dst.url_hashes.extend(src.url_hashes.iter().cloned());
            dst.hash_meta.extend(src.hash_meta.iter().copied());
            dst.brand_entries.extend(src.brand_entries.iter().cloned());
            dst.patterns.extend(src.patterns.iter().cloned());
            dst.entropy_entries.extend(src.entropy_entries.iter().cloned());
        }
        merged.user_list_matcher = self.user_lists.clone();
        merged
    }

    /// Build a scanner from the current state.
    pub fn build_scanner(&self) -> Scanner<NoModelScoreProvider> {
        let mut matcher = RuleMatcher::new();
        matcher.activate(self.merged());
        Scanner::new(
            ScannerConfig::default(),
            PolicyEngine::new(PolicyConfig::default()),
            Some(matcher),
            NoModelScoreProvider,
        )
    }
}

fn parse_semver_tuple(v: &str) -> Option<(u64, u64, u64)> {
    let clean = v.trim().split('-').next()?.split('+').next()?;
    let mut parts = clean.split('.');
    let maj = parts.next()?.parse::<u64>().ok()?;
    let min = parts.next()?.parse::<u64>().ok()?;
    let pat = parts.next()?.parse::<u64>().ok()?;
    Some((maj, min, pat))
}

fn is_valid_domain(domain: &str) -> bool {
    !domain.is_empty()
        && domain.len() <= MAX_DOMAIN_LEN
        && domain.split('.').all(|label| {
            !label.is_empty()
                && label.len() <= MAX_LABEL_LEN
                && label
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
        })
}

/// True if the entry is a bare public suffix (`com`, `co.uk`, `github.io`):
/// a rule on one would cover unrelated sites.
fn is_public_suffix(domain: &str) -> bool {
    domain.parse::<IpAddr>().is_err() && psl::domain_str(domain).is_none()
}

/// Report returned by `set_user_rules`: how many rules were applied and
/// which 0-based input indexes were skipped (never contains domain values).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct UserRulesReport {
    pub applied: usize,
    pub skipped: Vec<usize>,
}

/// Parse and validate a user-rules JSON array into a `UserListMatcher`.
///
/// Wire format: `[{"domain","action":"allow"|"block","match":"subdomains"|"exact"}]`.
/// `match` defaults to `"subdomains"`, matching the extension's existing
/// behaviour (a rule on `example.com` covers `www.example.com`).
///
/// Invalid individual entries (bad domain, public suffix such as `com` /
/// `co.uk` / `github.io`, invalid `action` or `match`) are skipped and their
/// 0-based indexes are returned in `UserRulesReport.skipped`. Malformed
/// top-level JSON or exceeding `MAX_USER_RULES` still returns `Err`.
pub fn parse_user_rules(json: &str) -> Result<(UserListMatcher, UserRulesReport), String> {
    let inputs: Vec<UserRuleInput> =
        serde_json::from_str(json).map_err(|e| format!("invalid user rules JSON: {}", e))?;

    if inputs.len() > MAX_USER_RULES {
        return Err(format!(
            "too many user rules ({} > {})",
            inputs.len(),
            MAX_USER_RULES
        ));
    }

    let mut matcher = UserListMatcher::new();
    let mut seen = std::collections::HashSet::new();
    let mut applied = 0usize;
    let mut skipped = Vec::new();

    for (i, input) in inputs.into_iter().enumerate() {
        let domain = normalize_domain_entry(&input.domain);
        if !is_valid_domain(&domain) || is_public_suffix(&domain) {
            skipped.push(i);
            continue;
        }

        let is_block = match input.action.as_str() {
            "allow" => false,
            "block" => true,
            _ => {
                skipped.push(i);
                continue;
            }
        };

        let include_subdomains = match input.match_kind.as_deref() {
            None | Some("subdomains") => true,
            Some("exact") => false,
            Some(_) => {
                skipped.push(i);
                continue;
            }
        };

        if !seen.insert((domain.clone(), is_block, include_subdomains)) {
            continue;
        }

        match (is_block, include_subdomains) {
            (false, false) => matcher.add_allowlist_exact(domain),
            (false, true) => matcher.add_allowlist_suffix(domain),
            (true, false) => matcher.add_blocklist_exact(domain),
            (true, true) => matcher.add_blocklist_suffix(domain),
        }
        applied += 1;
    }

    Ok((matcher, UserRulesReport { applied, skipped }))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pack(id: &str, severity: &str, domain: &str) -> RuleSet {
        let json = format!(
            r#"{{"pack_id":"{}","version":"1.0.0","schema_version":"1.0.0","rules":[{{"id":"b","type":"exact_domain","category":"official_block","severity":"{}","description":"t","domain":"{}"}}]}}"#,
            id, severity, domain
        );
        pg_rules::compile_rules(&json).expect("pack should compile")
    }

    fn scanner(packs: Vec<RuleSet>, user_json: &str) -> Scanner<NoModelScoreProvider> {
        let mut state = RulesState::default();
        for p in packs {
            state.upsert_pack(p);
        }
        let (lists, _) = parse_user_rules(user_json).expect("rules should parse");
        state.set_user_lists(lists);
        state.build_scanner()
    }

    fn blocks(s: &Scanner<NoModelScoreProvider>, url: &str) -> bool {
        s.scan_url(url, None).unwrap().is_blocking()
    }

    // ── parsing ───────────────────────────────────────────────────────────

    #[test]
    fn test_parse_defaults_to_subdomains_and_normalises() {
        let (m, report) = parse_user_rules(
            r#"[{"domain":"*.Example.COM.","action":"allow"},
                {"domain":"evil.test","action":"block","match":"exact"}]"#,
        )
        .unwrap();
        assert_eq!(report, UserRulesReport { applied: 2, skipped: vec![] });
        assert!(m.matches_allowlist("www.example.com"));
        assert!(m.matches_blocklist("evil.test", None));
        assert!(!m.matches_blocklist("a.evil.test", None));
    }

    #[test]
    fn test_parse_skips_public_suffixes_and_bad_entries_without_leaking() {
        assert!(parse_user_rules("not json").is_err());

        let (m, report) = parse_user_rules(
            r#"[
                {"domain":"com","action":"allow"},
                {"domain":"co.uk","action":"allow"},
                {"domain":"github.io","action":"allow"},
                {"domain":"a.test","action":"maybe"},
                {"domain":"a.test","action":"allow","match":"glob"},
                {"domain":"","action":"allow"},
                {"domain":"bad domain.test","action":"allow"},
                {"domain":"a..test","action":"allow"},
                {"domain":"bücher.test","action":"allow"}
            ]"#,
        )
        .expect("all-invalid array still parses and reports skipped indexes");
        assert_eq!(report.applied, 0);
        assert_eq!(report.skipped, vec![0, 1, 2, 3, 4, 5, 6, 7, 8]);
        assert!(!m.matches_allowlist("a.test"));
    }

    #[test]
    fn test_parse_mixed_valid_and_invalid_applies_valid_rules() {
        let (m, report) = parse_user_rules(
            r#"[
                {"domain":"github.io","action":"allow"},
                {"domain":"good.test","action":"allow"},
                {"domain":"co.uk","action":"block"},
                {"domain":"evil.test","action":"block"}
            ]"#,
        )
        .unwrap();
        assert_eq!(report, UserRulesReport { applied: 2, skipped: vec![0, 2] });
        assert!(m.matches_allowlist("good.test"));
        assert!(m.matches_blocklist("evil.test", None));
        assert!(!m.matches_allowlist("other.github.io"));
        assert!(!m.matches_blocklist("example.co.uk", None));
    }

    #[test]
    fn test_parse_empty_list_returns_zero_applied_and_empty_skipped() {
        let (_, report) = parse_user_rules("[]").unwrap();
        assert_eq!(report, UserRulesReport { applied: 0, skipped: vec![] });
    }

    #[test]
    fn test_parse_accepts_registrable_and_private_suffix_children() {
        assert_eq!(parse_user_rules(r#"[{"domain":"example.com","action":"allow"}]"#).unwrap().1.applied, 1);
        assert_eq!(parse_user_rules(r#"[{"domain":"alice.github.io","action":"allow"}]"#).unwrap().1.applied, 1);
        assert_eq!(parse_user_rules(r#"[{"domain":"10.0.0.5","action":"block"}]"#).unwrap().1.applied, 1);
        assert_eq!(parse_user_rules("[]").unwrap().1.applied, 0);
    }

    #[test]
    fn test_parse_rejects_too_many_rules() {
        let rules: Vec<String> = (0..=MAX_USER_RULES)
            .map(|i| format!(r#"{{"domain":"d{}.test","action":"block"}}"#, i))
            .collect();
        assert!(parse_user_rules(&format!("[{}]", rules.join(","))).is_err());
    }

    // ── packs ─────────────────────────────────────────────────────────────

    #[test]
    fn test_multiple_packs_all_stay_active_and_same_id_replaces() {
        let mut state = RulesState::default();
        state.upsert_pack(pack("a", "critical", "evil-a.test"));
        state.upsert_pack(pack("b", "critical", "evil-b.test"));
        assert_eq!(state.pack_count(), 2);
        let s = state.build_scanner();
        assert!(blocks(&s, "https://evil-a.test/"));
        assert!(blocks(&s, "https://evil-b.test/"));

        state.upsert_pack(pack("a", "critical", "evil-a2.test"));
        assert_eq!(state.pack_count(), 2);
        let s = state.build_scanner();
        assert!(!blocks(&s, "https://evil-a.test/"), "same pack_id must replace");
        assert!(blocks(&s, "https://evil-a2.test/"));
        assert!(blocks(&s, "https://evil-b.test/"));
    }

    // ── precedence, end to end through the real scanner ───────────────────

    #[test]
    fn test_user_allow_overrides_high_official_block() {
        assert!(blocks(&scanner(vec![pack("p", "high", "evil-phish.test")], "[]"), "https://evil-phish.test/"));
        let s = scanner(
            vec![pack("p", "high", "evil-phish.test")],
            r#"[{"domain":"evil-phish.test","action":"allow"}]"#,
        );
        assert!(!blocks(&s, "https://evil-phish.test/"), "user allow must beat a High block");
    }

    #[test]
    fn test_user_allow_does_not_override_critical_block() {
        let s = scanner(
            vec![pack("p", "critical", "evil-phish.test")],
            r#"[{"domain":"evil-phish.test","action":"allow"}]"#,
        );
        assert!(blocks(&s, "https://evil-phish.test/"), "Critical must survive a user allow");
    }

    #[test]
    fn test_user_block_blocks_unknown_domain_and_exact_mode_is_exact() {
        assert!(!blocks(&scanner(vec![], "[]"), "https://example.com/"));
        let s = scanner(vec![], r#"[{"domain":"example.com","action":"block"}]"#);
        assert!(blocks(&s, "https://example.com/"));
        assert!(blocks(&s, "https://www.example.com/"));
        let s = scanner(vec![], r#"[{"domain":"example.com","action":"block","match":"exact"}]"#);
        assert!(blocks(&s, "https://example.com/"));
        assert!(!blocks(&s, "https://www.example.com/"));
    }

    #[test]
    fn test_allow_subdomains_does_not_cover_lookalike() {
        let s = scanner(
            vec![pack("p", "high", "evilpaypal.com")],
            r#"[{"domain":"paypal.com","action":"allow"}]"#,
        );
        assert!(blocks(&s, "https://evilpaypal.com/"));
    }
}
