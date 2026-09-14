//! JSON schema validation module for the `pg-rules` crate.
//!
//! Provides schema validation for source rule JSON files. This module
//! validates rule pack JSON against the schema defined in
//! `rulepacks/schemas/rules.schema.json`.
//!
//! # Schema Reference
//!
//! See `rulepacks/schemas/rules.schema.json` for the full schema definition.
//! Supported rule types:
//!
//! - `exact_domain` — match an exact domain
//! - `suffix_domain` — match a domain suffix (including subdomains)
//! - `url_hash` — match a canonical URL SHA-256 hash
//! - `brand_impersonation` — detect brand keyword on non-official domain
//! - `pattern` — match a safe regex pattern

use crate::errors::RuleError;
use serde::{Deserialize, Serialize};

/// A parsed rule pack from JSON source.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RulePack {
    /// Unique identifier for this rule pack.
    pub pack_id: String,
    /// Semantic version of this rule pack.
    pub version: String,
    /// Version of the schema used by this pack.
    pub schema_version: String,
    /// Optional human-readable description.
    #[serde(default)]
    pub description: Option<String>,
    /// Optional author information.
    #[serde(default)]
    pub author: Option<String>,
    /// The rules in this pack.
    pub rules: Vec<RuleDefinition>,
    /// Optional metadata.
    #[serde(default)]
    pub metadata: Option<PackMetadata>,
}

/// Optional metadata about a rule pack.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PackMetadata {
    /// Creation timestamp.
    #[serde(default)]
    pub created: Option<String>,
    /// Expiry timestamp.
    #[serde(default)]
    pub expires: Option<String>,
    /// Target platforms.
    #[serde(default)]
    pub target_platforms: Option<Vec<String>>,
    /// Reference URL for threat intel source.
    #[serde(default)]
    pub reference: Option<String>,
}

/// A single rule definition parsed from source JSON.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum RuleDefinition {
    /// Exact domain match rule.
    #[serde(rename = "exact_domain")]
    ExactDomain {
        /// Unique rule identifier.
        id: String,
        /// Rule category.
        #[serde(default = "default_official_block_category")]
        category: String,
        /// Risk severity.
        severity: String,
        /// Human-readable description.
        description: String,
        /// The exact domain to match.
        domain: String,
    },
    /// Suffix domain match rule.
    #[serde(rename = "suffix_domain")]
    SuffixDomain {
        /// Unique rule identifier.
        id: String,
        /// Rule category.
        #[serde(default = "default_official_block_category")]
        category: String,
        /// Risk severity.
        severity: String,
        /// Human-readable description.
        description: String,
        /// The domain suffix to match.
        suffix_domain: String,
    },
    /// URL hash match rule.
    #[serde(rename = "url_hash")]
    UrlHash {
        /// Unique rule identifier.
        id: String,
        /// Rule category.
        #[serde(default = "default_official_block_category")]
        category: String,
        /// Risk severity.
        severity: String,
        /// Human-readable description.
        description: String,
        /// Hex-encoded SHA-256 hash.
        hash: String,
        /// Hash algorithm used.
        hash_algorithm: String,
    },
    /// Brand impersonation rule.
    #[serde(rename = "brand_impersonation")]
    BrandImpersonation {
        /// Unique rule identifier.
        id: String,
        /// Rule category (always brand_impersonation).
        #[serde(default = "default_brand_category")]
        category: String,
        /// Risk severity.
        severity: String,
        /// Human-readable description.
        description: String,
        /// Official brand name.
        brand_name: String,
        /// Keywords that indicate this brand.
        keywords: Vec<String>,
        /// Official domains officially owned by this brand.
        official_domains: Vec<String>,
        /// Optional maximum Levenshtein distance for typosquatting detection on registrable domain.
        #[serde(default)]
        max_levenshtein_distance: Option<usize>,
    },
    /// Regex pattern rule.
    #[serde(rename = "pattern")]
    Pattern {
        /// Unique rule identifier.
        id: String,
        /// Rule category.
        #[serde(default = "default_suspicious_category")]
        category: String,
        /// Risk severity.
        severity: String,
        /// Human-readable description.
        description: String,
        /// The regex pattern.
        pattern: String,
        /// Which URL component to match against.
        #[serde(default = "default_match_on")]
        match_on: String,
    },
    /// High entropy DGA detection rule.
    #[serde(rename = "high_entropy")]
    HighEntropy {
        /// Unique rule identifier.
        id: String,
        /// Rule category.
        #[serde(default = "default_suspicious_category")]
        category: String,
        /// Risk severity.
        severity: String,
        /// Human-readable description.
        description: String,
        /// Minimum entropy threshold to trigger.
        min_entropy: f64,
    },
}

fn default_official_block_category() -> String {
    "official_block".to_string()
}

fn default_brand_category() -> String {
    "brand_impersonation".to_string()
}

fn default_suspicious_category() -> String {
    "suspicious_pattern".to_string()
}

fn default_match_on() -> String {
    "host".to_string()
}

/// Valid list of rule categories.
const VALID_CATEGORIES: &[&str] = &[
    "official_allow",
    "official_block",
    "brand_impersonation",
    "suspicious_pattern",
    "shortener",
    "redirector",
    "malware_download",
];

/// Valid list of severities.
const VALID_SEVERITIES: &[&str] = &["safe", "low", "medium", "high", "critical"];

/// Valid rule types.
const VALID_RULE_TYPES: &[&str] = &[
    "exact_domain",
    "suffix_domain",
    "url_hash",
    "brand_impersonation",
    "pattern",
];

/// Validate a rule pack JSON string against the schema.
///
/// Returns the parsed `RulePack` on success, or a `RuleError` describing
/// what failed validation.
pub fn validate_rule_pack(json: &str) -> Result<RulePack, RuleError> {
    let pack: RulePack = serde_json::from_str(json)
        .map_err(|e| RuleError::InvalidRule(format!("Failed to parse rule pack JSON: {}", e)))?;

    // Validate pack_id format
    if pack.pack_id.is_empty() {
        return Err(RuleError::InvalidRule(
            "pack_id must not be empty".to_string(),
        ));
    }
    if !pack
        .pack_id
        .chars()
        .all(|c| c.is_alphanumeric() || c == '-' || c == '_')
    {
        return Err(RuleError::InvalidRule(format!(
            "pack_id '{}' contains invalid characters (only alphanumeric, hyphens, underscores)",
            pack.pack_id
        )));
    }

    // Validate version format (semver)
    let version_parts: Vec<&str> = pack.version.split('.').collect();
    if version_parts.len() != 3 || version_parts.iter().any(|p| p.parse::<u64>().is_err()) {
        return Err(RuleError::InvalidRule(format!(
            "version '{}' is not a valid semver (e.g., '1.0.0')",
            pack.version
        )));
    }

    // Validate schema_version
    if pack.schema_version != "1.0.0" {
        return Err(RuleError::UnsupportedVersion(pack.schema_version));
    }

    // Validate each rule
    for rule in &pack.rules {
        validate_rule(rule)?;
    }

    Ok(pack)
}

/// Validate a single rule definition.
fn validate_rule(rule: &RuleDefinition) -> Result<(), RuleError> {
    match rule {
        RuleDefinition::ExactDomain {
            id,
            category,
            severity,
            domain,
            ..
        } => {
            validate_common(id, category, severity)?;
            if domain.is_empty() {
                return Err(RuleError::InvalidDomain(format!(
                    "Rule '{}' has empty domain",
                    id
                )));
            }
            Ok(())
        }
        RuleDefinition::SuffixDomain {
            id,
            category,
            severity,
            suffix_domain,
            ..
        } => {
            validate_common(id, category, severity)?;
            if suffix_domain.is_empty() {
                return Err(RuleError::InvalidDomain(format!(
                    "Rule '{}' has empty suffix_domain",
                    id
                )));
            }
            Ok(())
        }
        RuleDefinition::UrlHash {
            id,
            category,
            severity,
            hash,
            hash_algorithm,
            ..
        } => {
            validate_common(id, category, severity)?;
            if hash.is_empty() {
                return Err(RuleError::InvalidRule(format!(
                    "Rule '{}' has empty hash",
                    id
                )));
            }
            if hash_algorithm != "sha256" {
                return Err(RuleError::InvalidRule(format!(
                    "Rule '{}' uses unsupported hash algorithm '{}'",
                    id, hash_algorithm
                )));
            }
            // Validate hex format
            if !hash.chars().all(|c| c.is_ascii_hexdigit()) {
                return Err(RuleError::InvalidRule(format!(
                    "Rule '{}' hash '{}' is not valid hex",
                    id, hash
                )));
            }
            Ok(())
        }
        RuleDefinition::BrandImpersonation {
            id,
            category,
            severity,
            keywords,
            official_domains,
            ..
        } => {
            validate_common(id, category, severity)?;
            if keywords.is_empty() {
                return Err(RuleError::InvalidBrandRule(format!(
                    "Rule '{}' must have at least one keyword",
                    id
                )));
            }
            if official_domains.is_empty() {
                return Err(RuleError::InvalidBrandRule(format!(
                    "Rule '{}' must have at least one official domain",
                    id
                )));
            }
            Ok(())
        }
        RuleDefinition::Pattern {
            id,
            category,
            severity,
            pattern,
            ..
        } => {
            validate_common(id, category, severity)?;
            if pattern.is_empty() {
                return Err(RuleError::InvalidPattern(format!(
                    "Rule '{}' has empty pattern",
                    id
                )));
            }
            // Validate that the regex compiles
            regex::Regex::new(pattern).map_err(|e| {
                RuleError::InvalidPattern(format!(
                    "Rule '{}' pattern '{}' failed to compile: {}",
                    id, pattern, e
                ))
            })?;
            Ok(())
        }
        RuleDefinition::HighEntropy {
            id,
            category,
            severity,
            min_entropy,
            ..
        } => {
            validate_common(id, category, severity)?;
            if *min_entropy < 0.0 {
                return Err(RuleError::InvalidPattern(format!(
                    "Rule '{}' has negative entropy",
                    id
                )));
            }
            Ok(())
        }
    }
}

/// Validate common fields shared by all rule types.
fn validate_common(id: &str, category: &str, severity: &str) -> Result<(), RuleError> {
    if id.is_empty() {
        return Err(RuleError::InvalidRule(
            "Rule ID must not be empty".to_string(),
        ));
    }
    if !VALID_CATEGORIES.contains(&category) {
        return Err(RuleError::UnknownRuleType(format!(
            "Rule '{}' has unknown category '{}'. Valid: {:?}",
            id, category, VALID_CATEGORIES
        )));
    }
    if !VALID_SEVERITIES.contains(&severity) {
        return Err(RuleError::InvalidRule(format!(
            "Rule '{}' has invalid severity '{}'. Valid: {:?}",
            id, severity, VALID_SEVERITIES
        )));
    }
    Ok(())
}

/// Check if a given string is a valid rule type.
pub fn is_valid_rule_type(rule_type: &str) -> bool {
    VALID_RULE_TYPES.contains(&rule_type)
}

/// Return the list of valid rule categories.
pub fn valid_categories() -> &'static [&'static str] {
    VALID_CATEGORIES
}

/// Return the list of valid severities.
pub fn valid_severities() -> &'static [&'static str] {
    VALID_SEVERITIES
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_validate_valid_exact_domain_pack() {
        let json = r#"{
            "pack_id": "test-pack",
            "version": "1.0.0",
            "schema_version": "1.0.0",
            "rules": [{
                "id": "block-evil",
                "type": "exact_domain",
                "category": "official_block",
                "severity": "high",
                "description": "Block known phishing domain",
                "domain": "evil-phishing.com"
            }]
        }"#;
        let pack = validate_rule_pack(json).expect("should validate");
        assert_eq!(pack.pack_id, "test-pack");
        assert_eq!(pack.rules.len(), 1);
    }

    #[test]
    fn test_validate_empty_pack_id() {
        let json = r#"{
            "pack_id": "",
            "version": "1.0.0",
            "schema_version": "1.0.0",
            "rules": []
        }"#;
        let result = validate_rule_pack(json);
        assert!(result.is_err());
        assert!(result
            .unwrap_err()
            .to_string()
            .contains("pack_id must not be empty"));
    }

    #[test]
    fn test_validate_invalid_version() {
        let json = r#"{
            "pack_id": "test",
            "version": "invalid",
            "schema_version": "1.0.0",
            "rules": []
        }"#;
        let result = validate_rule_pack(json);
        assert!(result.is_err());
    }

    #[test]
    fn test_validate_unsupported_schema_version() {
        let json = r#"{
            "pack_id": "test",
            "version": "1.0.0",
            "schema_version": "2.0.0",
            "rules": []
        }"#;
        let result = validate_rule_pack(json);
        assert!(result.is_err());
        assert!(result.unwrap_err().to_string().contains("Unsupported"));
    }

    #[test]
    fn test_validate_brand_rule() {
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
        let pack = validate_rule_pack(json).expect("should validate brand rule");
        assert_eq!(pack.rules.len(), 1);
    }

    #[test]
    fn test_validate_brand_rule_no_keywords() {
        let json = r#"{
            "pack_id": "brand-test",
            "version": "1.0.0",
            "schema_version": "1.0.0",
            "rules": [{
                "id": "brand-empty",
                "type": "brand_impersonation",
                "category": "brand_impersonation",
                "severity": "high",
                "description": "Empty keyword list",
                "brand_name": "TestBrand",
                "keywords": [],
                "official_domains": ["testbrand.com"]
            }]
        }"#;
        let result = validate_rule_pack(json);
        assert!(result.is_err());
    }

    #[test]
    fn test_validate_pattern_rule() {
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
        let pack = validate_rule_pack(json).expect("should validate pattern rule");
        assert_eq!(pack.rules.len(), 1);
    }

    #[test]
    fn test_validate_invalid_regex_pattern() {
        let json = r#"{
            "pack_id": "pattern-test",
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
        let result = validate_rule_pack(json);
        assert!(result.is_err());
    }

    #[test]
    fn test_validate_invalid_category() {
        let json = r#"{
            "pack_id": "test",
            "version": "1.0.0",
            "schema_version": "1.0.0",
            "rules": [{
                "id": "unknown",
                "type": "exact_domain",
                "category": "unknown_category",
                "severity": "high",
                "description": "Test",
                "domain": "evil.com"
            }]
        }"#;
        let result = validate_rule_pack(json);
        assert!(result.is_err());
    }

    #[test]
    fn test_validate_suffix_domain_rule() {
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
                "suffix_domain": "freewebhosting.test"
            }]
        }"#;
        let pack = validate_rule_pack(json).expect("should validate suffix domain rule");
        assert_eq!(pack.rules.len(), 1);
    }

    #[test]
    fn test_validate_url_hash_rule() {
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
        let pack = validate_rule_pack(json).expect("should validate hash rule");
        assert_eq!(pack.rules.len(), 1);
    }

    #[test]
    fn test_valid_rule_type() {
        assert!(is_valid_rule_type("exact_domain"));
        assert!(is_valid_rule_type("pattern"));
        assert!(!is_valid_rule_type("unknown_type"));
    }

    #[test]
    fn test_valid_categories() {
        let cats = valid_categories();
        assert!(cats.contains(&"official_block"));
        assert!(cats.contains(&"brand_impersonation"));
    }

    #[test]
    fn test_valid_severities() {
        let sevs = valid_severities();
        assert!(sevs.contains(&"high"));
        assert!(sevs.contains(&"critical"));
    }

    #[test]
    fn test_validate_pack_with_multiple_rule_types() {
        let json = r#"{
            "pack_id": "multi-type",
            "version": "1.0.0",
            "schema_version": "1.0.0",
            "description": "Multi-type test pack",
            "author": "Phishtra",
            "rules": [
                {
                    "id": "exact-1",
                    "type": "exact_domain",
                    "category": "official_block",
                    "severity": "critical",
                    "description": "Critical block",
                    "domain": "evil.com"
                },
                {
                    "id": "brand-google",
                    "type": "brand_impersonation",
                    "category": "brand_impersonation",
                    "severity": "high",
                    "description": "Google impersonation",
                    "brand_name": "Google",
                    "keywords": ["google", "g00gle"],
                    "official_domains": ["google.com"]
                },
                {
                    "id": "pat-1",
                    "type": "pattern",
                    "category": "shortener",
                    "severity": "medium",
                    "description": "Shortener pattern",
                    "pattern": "bit\\.ly|tinyurl\\.com",
                    "match_on": "host"
                }
            ]
        }"#;
        let pack = validate_rule_pack(json).expect("should validate multi-type pack");
        assert_eq!(pack.rules.len(), 3);
        assert_eq!(pack.description.unwrap(), "Multi-type test pack");
    }
}
