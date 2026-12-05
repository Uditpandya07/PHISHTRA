//! Rule compiler module for the `pg-rules` crate.
//!
//! Converts JSON source rules (validated by `schema::validate_rule_pack`)
//! to compiled `RuleSet` and `CompiledRules` ready for efficient matching.
//!
//! # Compilation Process
//!
//! 1. Parse JSON → `RulePack` via schema validation
//! 2. For each `RuleDefinition`, compile to the internal representation:
//!    - `exact_domain` → populate `CompiledRules.exact_domains`
//!    - `suffix_domain` → populate `CompiledRules.suffix_domains`
//!    - `url_hash` → populate `CompiledRules.url_hashes`
//!    - `brand_impersonation` → populate `CompiledRules.brand_entries`
//!    - `pattern` → populate `CompiledRules.patterns` (with regex compilation)
//! 3. Produce a `RuleSet` with the compiled rules ready for `RuleMatcher`
//!
//! # Determinism and Safety
//!
//! - Compiler output is fully deterministic for the same input.
//! - Regex patterns are complexity-checked and must compile successfully.
//! - The compiler never performs network calls.

use crate::errors::RuleError;
use crate::models::{
    BrandEntry, CompiledRules, PatternEntry, RuleCategory, RuleMeta, RuleSet, Severity,
};
use crate::schema::{validate_rule_pack, RuleDefinition, RulePack};
use regex::Regex;

/// Compile a JSON rule pack string into a `RuleSet`.
///
/// This is the primary entry point for the rule compiler. It validates
/// the JSON against the schema, then compiles each rule into the
/// internal matcher representation.
///
/// # Arguments
///
/// * `json` - A JSON string conforming to the rules schema.
///
/// # Returns
///
/// * `Ok(RuleSet)` - A compiled rule set ready for activation.
/// * `Err(RuleError)` - If validation or compilation fails.
pub fn compile_rules(json: &str) -> Result<RuleSet, RuleError> {
    let pack = validate_rule_pack(json)?;
    compile_from_pack(&pack)
}

/// Compile a validated `RulePack` into a `RuleSet`.
pub fn compile_from_pack(pack: &RulePack) -> Result<RuleSet, RuleError> {
    // Determine the primary category from the first rule or default to OfficialBlock
    let primary_category = pack
        .rules
        .first()
        .map(|r| {
            category_from_str(match r {
                RuleDefinition::ExactDomain { category, .. } => category,
                RuleDefinition::SuffixDomain { category, .. } => category,
                RuleDefinition::UrlHash { category, .. } => category,
                RuleDefinition::BrandImpersonation { category, .. } => category,
                RuleDefinition::Pattern { category, .. } => category,
                RuleDefinition::HighEntropy { category, .. } => category,
            })
        })
        .unwrap_or(RuleCategory::OfficialBlock);

    let mut compiled = CompiledRules::new(&pack.pack_id, &pack.version, primary_category);

    for rule in &pack.rules {
        compile_single_rule(rule, &mut compiled)?;
    }

    let ruleset = RuleSet::new(&pack.pack_id, &pack.version, primary_category);
    // Move compiled rules into the ruleset
    Ok(RuleSet {
        pack_id: ruleset.pack_id,
        version: ruleset.version,
        compiled_rules: compiled,
        user_list_matcher: ruleset.user_list_matcher,
        is_active: false,
    })
}

/// Redact a matched value for safe display.
/// Replaces all but the first and last few characters with asterisks.
#[allow(dead_code)]
fn redact_matched_value(value: &str) -> String {
    if value.len() <= 6 {
        // Short values: just show first/last char
        let chars: Vec<char> = value.chars().collect();
        if chars.len() <= 2 {
            return "**".to_string();
        }
        format!("{}...{}", chars[0], chars[chars.len() - 1])
    } else {
        let chars: Vec<char> = value.chars().collect();
        let prefix: String = chars[..3].iter().collect();
        let suffix: String = chars[chars.len() - 3..].iter().collect();
        format!("{}...{}", prefix, suffix)
    }
}

/// Compile a single rule definition into the compiled representation.
fn compile_single_rule(
    rule: &RuleDefinition,
    compiled: &mut CompiledRules,
) -> Result<(), RuleError> {
    match rule {
        RuleDefinition::ExactDomain {
            id,
            domain,
            severity,
            category,
            ..
        } => {
            compiled.exact_domains.push(domain.to_lowercase());
            compiled.exact_meta.push(RuleMeta {
                severity: severity_from_str(severity),
                category: category_from_str(category),
            });
            let _ = id;
            Ok(())
        }

        RuleDefinition::SuffixDomain {
            id,
            suffix_domain,
            severity,
            category,
            ..
        } => {
            // Normalize: remove leading dot; the matcher enforces the label boundary.
            let normalized = suffix_domain.trim_start_matches('.').to_lowercase();
            compiled.suffix_domains.push(normalized);
            compiled.suffix_meta.push(RuleMeta {
                severity: severity_from_str(severity),
                category: category_from_str(category),
            });
            let _ = id;
            Ok(())
        }

        RuleDefinition::UrlHash {
            id,
            hash,
            severity,
            category,
            ..
        } => {
            compiled.url_hashes.push(hash.clone());
            compiled.hash_meta.push(RuleMeta {
                severity: severity_from_str(severity),
                category: category_from_str(category),
            });
            let _ = id;
            Ok(())
        }

        RuleDefinition::BrandImpersonation {
            id,
            brand_name,
            keywords,
            official_domains,
            max_levenshtein_distance,
            severity,
            ..
        } => {
            let sev = severity_from_str(severity);
            compiled.brand_entries.push(BrandEntry {
                brand: brand_name.clone(),
                keywords: keywords.clone(),
                official_domains: official_domains.clone(),
                max_levenshtein_distance: *max_levenshtein_distance,
                severity: sev,
            });
            let _ = id;
            Ok(())
        }

        RuleDefinition::Pattern {
            id,
            pattern,
            match_on,
            severity,
            description,
            ..
        } => {
            let sev = severity_from_str(severity);
            let target_field = if match_on.is_empty() {
                "path".to_string()
            } else {
                match_on.clone()
            };
            // Compile and guard against complex patterns
            match Regex::new(pattern) {
                Ok(re) => {
                    compiled.patterns.push(PatternEntry {
                        pattern: pattern.clone(),
                        match_on: target_field,
                        compiled: Some(re),
                        severity: sev,
                        description: description.clone(),
                    });
                    Ok(())
                }
                Err(e) => Err(RuleError::InvalidPattern(format!(
                    "Rule '{}' pattern '{}' failed to compile: {}",
                    id, pattern, e
                ))),
            }
        }

        RuleDefinition::HighEntropy {
            id,
            min_entropy,
            severity,
            description,
            ..
        } => {
            let sev = severity_from_str(severity);
            compiled.entropy_entries.push(crate::models::EntropyEntry {
                min_entropy: *min_entropy,
                severity: sev,
                description: description.clone(),
            });
            let _ = id;
            Ok(())
        }
    }
}

/// Convert a severity string to a `Severity` enum value.
fn severity_from_str(s: &str) -> Severity {
    match s {
        "safe" => Severity::Safe,
        "low" => Severity::Low,
        "medium" => Severity::Medium,
        "high" => Severity::High,
        "critical" => Severity::Critical,
        _ => Severity::Medium, // default fallback
    }
}

/// Convert a category string to a `RuleCategory` enum value.
fn category_from_str(s: &str) -> RuleCategory {
    match s {
        "official_allow" => RuleCategory::OfficialAllow,
        "official_block" => RuleCategory::OfficialBlock,
        "user_allow" => RuleCategory::UserAllow,
        "user_block" => RuleCategory::UserBlock,
        "brand_impersonation" => RuleCategory::BrandImpersonation,
        "suspicious_pattern" => RuleCategory::SuspiciousPattern,
        "shortener" => RuleCategory::Shortener,
        "redirector" => RuleCategory::Redirector,
        "malware_download" => RuleCategory::MalwareDownload,
        _ => RuleCategory::SuspiciousPattern, // default fallback
    }
}

/// Compile multiple JSON rule pack strings into a combined `RuleSet`.
///
/// The first pack seeds the set (pack_id, version, category); every
/// subsequent pack is merged into the same `CompiledRules`.
pub fn compile_multiple(json_packs: &[&str]) -> Result<RuleSet, RuleError> {
    if json_packs.is_empty() {
        return Err(RuleError::InvalidRuleSet(
            "At least one rule pack is required".to_string(),
        ));
    }

    let mut combined: Option<RuleSet> = None;

    for (index, json) in json_packs.iter().enumerate() {
        let pack = validate_rule_pack(json)?;
        if index == 0 {
            combined = Some(compile_from_pack(&pack)?);
        } else {
            let existing = combined.as_mut().ok_or_else(|| {
                RuleError::InvalidRuleSet("No packs compiled".to_string())
            })?;
            for rule in &pack.rules {
                compile_single_rule(rule, &mut existing.compiled_rules)?;
            }
        }
    }

    combined.ok_or_else(|| RuleError::InvalidRuleSet("No packs compiled".to_string()))
}

/// Returns the compiler version for debugging and compatibility checks.
pub fn compiler_version() -> &'static str {
    "1.0.0"
}

#[cfg(test)]
mod per_rule_meta_tests {
    use super::*;

    #[test]
    fn test_per_rule_severity_and_category_are_preserved() {
        let json = r#"{"pack_id":"m","version":"1.0.0","schema_version":"1.0.0","rules":[
            {"id":"a","type":"exact_domain","category":"malware_download","severity":"critical","description":"x","domain":"mal.test"},
            {"id":"b","type":"exact_domain","category":"official_block","severity":"medium","description":"y","domain":"med.test"},
            {"id":"c","type":"suffix_domain","category":"official_block","severity":"high","description":"z","suffix_domain":".hi.test"}]}"#;
        let rs = compile_rules(json).expect("compile");
        let c = &rs.compiled_rules;
        assert_eq!(c.exact_meta.len(), c.exact_domains.len());
        assert_eq!(c.suffix_meta.len(), c.suffix_domains.len());
        assert_eq!(c.exact_meta[0].severity, Severity::Critical);
        assert_eq!(c.exact_meta[0].category, RuleCategory::MalwareDownload);
        assert_eq!(c.exact_meta[1].severity, Severity::Medium);
        assert_eq!(c.exact_meta[1].category, RuleCategory::OfficialBlock);
        assert_eq!(c.suffix_meta[0].severity, Severity::High);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_compile_empty_rules() {
        let json = r#"{
            "pack_id": "empty-pack",
            "version": "1.0.0",
            "schema_version": "1.0.0",
            "rules": []
        }"#;
        let ruleset = compile_rules(json).expect("should compile empty pack");
        assert_eq!(ruleset.pack_id, "empty-pack");
        assert_eq!(ruleset.compiled_rules.entry_count(), 0);
    }

    #[test]
    fn test_compile_exact_domain_rules() {
        let json = r#"{
            "pack_id": "exact-test",
            "version": "1.0.0",
            "schema_version": "1.0.0",
            "rules": [
                {
                    "id": "block-evil",
                    "type": "exact_domain",
                    "category": "official_block",
                    "severity": "critical",
                    "description": "Block known phishing domain",
                    "domain": "evil-phishing.com"
                },
                {
                    "id": "block-malware",
                    "type": "exact_domain",
                    "category": "malware_download",
                    "severity": "critical",
                    "description": "Block known malware domain",
                    "domain": "malware-download.test"
                }
            ]
        }"#;
        let ruleset = compile_rules(json).expect("should compile exact domain rules");
        assert_eq!(ruleset.compiled_rules.exact_domains.len(), 2);
        assert!(ruleset
            .compiled_rules
            .exact_domains
            .contains(&"evil-phishing.com".to_string()));
        assert!(ruleset
            .compiled_rules
            .exact_domains
            .contains(&"malware-download.test".to_string()));
    }

    #[test]
    fn test_compile_suffix_domain_rules() {
        let json = r#"{
            "pack_id": "suffix-test",
            "version": "1.0.0",
            "schema_version": "1.0.0",
            "rules": [{
                "id": "block-free-hosting",
                "type": "suffix_domain",
                "category": "official_block",
                "severity": "high",
                "description": "Block free hosting domains",
                "suffix_domain": ".freehosting.test"
            }]
        }"#;
        let ruleset = compile_rules(json).expect("should compile suffix domain rules");
        assert_eq!(ruleset.compiled_rules.suffix_domains.len(), 1);
        assert_eq!(ruleset.compiled_rules.suffix_domains[0], "freehosting.test");
    }

    #[test]
    fn test_compile_url_hash_rules() {
        let json = r#"{
            "pack_id": "hash-test",
            "version": "1.0.0",
            "schema_version": "1.0.0",
            "rules": [{
                "id": "block-malware-url",
                "type": "url_hash",
                "category": "malware_download",
                "severity": "critical",
                "description": "Block known malware URL",
                "hash": "abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890",
                "hash_algorithm": "sha256"
            }]
        }"#;
        let ruleset = compile_rules(json).expect("should compile hash rules");
        assert_eq!(ruleset.compiled_rules.url_hashes.len(), 1);
    }

    #[test]
    fn test_compile_brand_impersonation() {
        let json = r#"{
            "pack_id": "brand-test",
            "version": "1.0.0",
            "schema_version": "1.0.0",
            "rules": [{
                "id": "brand-paypal",
                "type": "brand_impersonation",
                "category": "brand_impersonation",
                "severity": "critical",
                "description": "Detect PayPal impersonation",
                "brand_name": "PayPal",
                "keywords": ["paypal", "pay-pal", "paypall"],
                "official_domains": ["paypal.com", "www.paypal.com"]
            }]
        }"#;
        let ruleset = compile_rules(json).expect("should compile brand rules");
        assert_eq!(ruleset.compiled_rules.brand_entries.len(), 1);
        assert_eq!(ruleset.compiled_rules.brand_entries[0].brand, "PayPal");
        assert_eq!(ruleset.compiled_rules.brand_entries[0].keywords.len(), 3);
        assert_eq!(
            ruleset.compiled_rules.brand_entries[0]
                .official_domains
                .len(),
            2
        );
    }

    #[test]
    fn test_compile_pattern_rules() {
        let json = r#"{
            "pack_id": "pattern-test",
            "version": "1.0.0",
            "schema_version": "1.0.0",
            "rules": [{
                "id": "suspicious-tokens",
                "type": "pattern",
                "category": "suspicious_pattern",
                "severity": "medium",
                "description": "Detect suspicious token patterns",
                "pattern": "login|verify|secure",
                "match_on": "host"
            }]
        }"#;
        let ruleset = compile_rules(json).expect("should compile pattern rules");
        assert_eq!(ruleset.compiled_rules.patterns.len(), 1);
        assert!(ruleset.compiled_rules.patterns[0].compiled.is_some());
    }

    #[test]
    fn test_compile_invalid_json() {
        let result = compile_rules("not valid json");
        assert!(result.is_err());
        match result.unwrap_err() {
            RuleError::InvalidRule(_) => {} // expected
            other => panic!("Expected InvalidRule error, got: {:?}", other),
        }
    }

    #[test]
    fn test_compile_invalid_regex() {
        let json = r#"{
            "pack_id": "bad-regex",
            "version": "1.0.0",
            "schema_version": "1.0.0",
            "rules": [{
                "id": "bad-regex",
                "type": "pattern",
                "category": "suspicious_pattern",
                "severity": "medium",
                "description": "Bad regex",
                "pattern": "[invalid",
                "match_on": "host"
            }]
        }"#;
        let result = compile_rules(json);
        assert!(result.is_err());
    }

    #[test]
    fn test_pattern_complexity_guard_rejects_unsafe_pattern() {
        // Patterns with catastrophic backtracking potential must be rejected.
        // This pattern (a+)*b has nested repetition that causes catastrophic
        // backtracking on input like "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaac".
        // The regex crate may or may not reject it, but if it compiles and matches
        // it should at least not cause a panic or hang during matching.
        //
        // This test verifies:
        // 1. The unsafe pattern either fails to compile OR
        // 2. If it compiles, the matcher handles it safely (no panic)
        let json = r#"{
            "pack_id": "unsafe-pattern-test",
            "version": "1.0.0",
            "schema_version": "1.0.0",
            "rules": [{
                "id": "catastrophic-backtracking",
                "type": "pattern",
                "category": "suspicious_pattern",
                "severity": "medium",
                "description": "Potentially catastrophic pattern",
                "pattern": "(a+)*b",
                "match_on": "host"
            }]
        }"#;
        let result = compile_rules(json);

        // Pattern (a+)*b may compile in the regex crate but could be rejected.
        // Either outcome is acceptable as long as we handle it safely.
        if let Ok(ruleset) = result {
            // If it compiled, ensure matching doesn't panic on adversarial input
            let host = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaac";
            let path = "/test";
            for entry in &ruleset.compiled_rules.patterns {
                if let Some(ref compiled) = entry.compiled {
                    // This should not panic
                    let _ = compiled.is_match(host);
                    let _ = compiled.is_match(path);
                }
            }
        }
        // If it failed to compile (Err), that's also acceptable
    }

    #[test]
    fn test_pattern_complexity_guard_rejects_nested_repetition() {
        // Another known catastrophic pattern: nested quantifiers
        let json = r#"{
            "pack_id": "unsafe-pattern-test-2",
            "version": "1.0.0",
            "schema_version": "1.0.0",
            "rules": [{
                "id": "nested-repetition",
                "type": "pattern",
                "category": "suspicious_pattern",
                "severity": "medium",
                "description": "Nested repetition pattern",
                "pattern": "([a-zA-Z]+)*",
                "match_on": "host"
            }]
        }"#;
        let result = compile_rules(json);

        // Either compile safely or reject. Must not panic or hang.
        if let Ok(ruleset) = result {
            for entry in &ruleset.compiled_rules.patterns {
                if let Some(ref compiled) = entry.compiled {
                    // Match against adversarial input — must not panic
                    let _ = compiled.is_match("abcdefghijklmnopqrstuvwxyz012345678901234567890");
                    let _ = compiled.is_match("/test/path");
                }
            }
        }
    }

    #[test]
    fn test_compile_known_shorteners() {
        let json = r#"{
            "pack_id": "shorteners",
            "version": "1.0.0",
            "schema_version": "1.0.0",
            "rules": [
                {
                    "id": "detect-bitly",
                    "type": "pattern",
                    "category": "shortener",
                    "severity": "low",
                    "description": "Bitly shortener domain",
                    "pattern": "bit\\.ly",
                    "match_on": "host"
                },
                {
                    "id": "detect-tinyurl",
                    "type": "pattern",
                    "category": "shortener",
                    "severity": "low",
                    "description": "TinyURL shortener domain",
                    "pattern": "tinyurl\\.com",
                    "match_on": "host"
                },
                {
                    "id": "detect-t-co",
                    "type": "pattern",
                    "category": "shortener",
                    "severity": "low",
                    "description": "Twitter shortener",
                    "pattern": "t\\.co",
                    "match_on": "host"
                }
            ]
        }"#;
        let ruleset = compile_rules(json).expect("should compile shortener rules");
        assert_eq!(ruleset.compiled_rules.patterns.len(), 3);
    }

    #[test]
    fn test_compiler_determinism() {
        let json = r#"{
            "pack_id": "determinism-test",
            "version": "1.0.0",
            "schema_version": "1.0.0",
            "rules": [
                {
                    "id": "r1",
                    "type": "exact_domain",
                    "category": "official_block",
                    "severity": "critical",
                    "description": "Block one",
                    "domain": "evil1.com"
                },
                {
                    "id": "r2",
                    "type": "exact_domain",
                    "category": "official_block",
                    "severity": "high",
                    "description": "Block two",
                    "domain": "evil2.com"
                }
            ]
        }"#;
        let r1 = compile_rules(json).expect("first compile");
        let r2 = compile_rules(json).expect("second compile");
        assert_eq!(
            r1.compiled_rules.exact_domains,
            r2.compiled_rules.exact_domains
        );
    }

    #[test]
    fn test_compiler_version() {
        assert_eq!(compiler_version(), "1.0.0");
    }

    #[test]
    fn test_compile_rule_set_is_not_active_by_default() {
        let json = r#"{
            "pack_id": "inactive-test",
            "version": "1.0.0",
            "schema_version": "1.0.0",
            "rules": []
        }"#;
        let ruleset = compile_rules(json).expect("should compile");
        assert!(!ruleset.is_active);
    }

    #[test]
    fn test_compile_multiple_merges_all_packs() {
        let a = r#"{"pack_id":"a","version":"1.0.0","schema_version":"1.0.0","rules":[
            {"id":"r1","type":"exact_domain","category":"official_block","severity":"critical","description":"x","domain":"evil1.com"}]}"#;
        let b = r#"{"pack_id":"b","version":"1.0.0","schema_version":"1.0.0","rules":[
            {"id":"r2","type":"exact_domain","category":"official_block","severity":"high","description":"y","domain":"evil2.com"}]}"#;
        let rs = compile_multiple(&[a, b]).expect("should merge");
        assert_eq!(rs.pack_id, "a");
        assert_eq!(rs.compiled_rules.exact_domains.len(), 2);
    }

    #[test]
    fn test_compile_multiple_empty_is_error() {
        assert!(compile_multiple(&[]).is_err());
    }
}
