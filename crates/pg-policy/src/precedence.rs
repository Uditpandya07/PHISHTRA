//! Decision precedence engine for the `pg-policy` crate.
//!
//! Determines the ordering of rule matches and signals by precedence.
//! This ensures that high-priority signals (e.g., user blocklist) are
//! weighted more heavily than low-priority signals (e.g., safe allowlist).

use crate::config::PolicyConfig;
use crate::decision::{DecisionReason, ReasonCategory, RiskLevel};
use crate::errors::PolicyError;

use pg_rules::models::{MatchResult, RuleCategory, Severity};

/// A combined precedence entry that holds both the source match and its
/// computed precedence value.
#[derive(Debug, Clone, PartialEq)]
pub struct PrecedenceEntry {
    /// The match result from the rule engine.
    pub match_result: MatchResult,
    /// The computed precedence value (higher = more important).
    pub precedence: u32,
    /// Whether this entry represents a blocking decision.
    pub is_blocking: bool,
}

/// The precedence engine that orders rule matches by priority.
///
/// Precedence ordering (highest to lowest):
/// 1. User blocklist (highest precedence — user explicitly blocked)
/// 2. User allowlist (user explicitly allowed, but can be overridden by critical blocks)
/// 3. Critical official block (malware, ransomware)
/// 4. Brand impersonation (high-confidence phishing)
/// 5. Model score placeholder
/// 6. Suspicious patterns
/// 7. Medium/low warnings
/// 8. Safe/allow signals (lowest precedence)
pub struct PrecedenceEngine {
    config: PolicyConfig,
}

impl PrecedenceEngine {
    /// Creates a new precedence engine with the given policy configuration.
    pub fn new(config: PolicyConfig) -> Self {
        Self { config }
    }

    /// Evaluate precedence ordering for a list of match results.
    ///
    /// Returns the matches sorted by precedence (highest first), along with
    /// the highest-severity match and the combined blocking decision.
    ///
    /// # Arguments
    ///
    /// * `matches` - The raw match results from the rule engine.
    ///
    /// # Returns
    ///
    /// A tuple of (sorted_precedence_entries, highest_severity, is_blocking).
    pub fn evaluate(
        &self,
        matches: Vec<MatchResult>,
    ) -> Result<(Vec<PrecedenceEntry>, Option<RiskLevel>, bool), PolicyError> {
        let mut entries: Vec<PrecedenceEntry> = matches
            .into_iter()
            .map(|m| {
                let precedence = self.compute_precedence(&m);
                let is_blocking = self.is_match_blocking(&m);
                PrecedenceEntry {
                    match_result: m,
                    precedence,
                    is_blocking,
                }
            })
            .collect();

        // Sort by precedence (highest first), then by severity (highest first), then by confidence
        entries.sort_by(|a, b| {
            b.precedence
                .cmp(&a.precedence)
                .then_with(|| b.match_result.severity.cmp(&a.match_result.severity))
                .then_with(|| {
                    a.match_result
                        .confidence
                        .partial_cmp(&b.match_result.confidence)
                        .unwrap_or(std::cmp::Ordering::Equal)
                })
        });

        // Determine the highest severity among all entries,
        // but only from rule categories that represent actual blocking threats.
        // Pattern/suspicious/shortener/redirector/allow rules contribute as
        // signals through the scoring engine, not as severity overrides.
        // This prevents false positives where a legitimate domain's login page
        // (e.g., facebook.com/login) triggers a pattern rule but should not
        // elevate the risk level above what the scoring engine determines.
        let mut highest_severity = entries
            .iter()
            .filter(|e| {
                matches!(
                    e.match_result.rule_category,
                    RuleCategory::UserBlock
                        | RuleCategory::OfficialBlock
                        | RuleCategory::BrandImpersonation
                        | RuleCategory::MalwareDownload
                )
            })
            .map(|e| match e.match_result.severity {
                Severity::Safe => RiskLevel::Safe,
                Severity::Low => RiskLevel::Low,
                Severity::Medium => RiskLevel::Medium,
                Severity::High => RiskLevel::High,
                Severity::Critical => RiskLevel::Critical,
            })
            .max();

        let mut is_blocking = self.is_any_blocking(&entries);

        // Spec ladder: a user allow suppresses every block except Critical
        // official/malware rules and an explicit user block.
        if self.user_allow_overrides(&entries) {
            highest_severity = None;
            is_blocking = false;
        }

        Ok((entries, highest_severity, is_blocking))
    }

    /// Compute the precedence value for a given match result.
    ///
    /// The precedence is determined by the rule category, with user lists
    /// having the highest priority and safe/allow signals the lowest.
    fn compute_precedence(&self, m: &MatchResult) -> u32 {
        match m.rule_category {
            RuleCategory::UserBlock => self.config.precedence.user_blocklist_priority,
            RuleCategory::UserAllow => self.config.precedence.user_allowlist_priority,
            RuleCategory::OfficialBlock => {
                // Critical official block rules get extra precedence
                if m.severity >= Severity::High {
                    self.config.precedence.critical_block_priority
                } else {
                    self.config.precedence.suspicious_pattern_priority
                }
            }
            RuleCategory::BrandImpersonation => self.config.precedence.brand_impersonation_priority,
            RuleCategory::MalwareDownload => {
                // Malware download gets the same priority as critical block
                self.config.precedence.critical_block_priority
            }
            RuleCategory::SuspiciousPattern => self.config.precedence.suspicious_pattern_priority,
            RuleCategory::Shortener | RuleCategory::Redirector => {
                self.config.precedence.medium_warning_priority
            }
            RuleCategory::OfficialAllow => self.config.precedence.safe_allow_priority,
        }
    }

    /// Determines if a match result represents a blocking decision.
    fn is_match_blocking(&self, m: &MatchResult) -> bool {
        match m.severity {
            Severity::Critical => true,
            Severity::High => matches!(
                m.rule_category,
                RuleCategory::UserBlock
                    | RuleCategory::OfficialBlock
                    | RuleCategory::BrandImpersonation
                    | RuleCategory::MalwareDownload
            ),
            Severity::Medium | Severity::Low | Severity::Safe => false,
        }
    }

    /// Determines if any entry in the precedence list represents a blocking decision.
    ///
    /// Critical block rules and user blocklist rules block even if the user
    /// has also allowed the domain. This implements the invariant that
    /// "critical blocklist can override user allowlist."
    fn is_any_blocking(&self, entries: &[PrecedenceEntry]) -> bool {
        // First check for critical/official blocking entries
        let has_critical_block = entries.iter().any(|e| {
            e.is_blocking
                && matches!(
                    e.match_result.rule_category,
                    RuleCategory::OfficialBlock | RuleCategory::MalwareDownload
                )
        });

        if has_critical_block {
            return true;
        }

        // Check for user blocklist entries (highest precedence)
        let has_user_block = entries
            .iter()
            .any(|e| e.match_result.rule_category == RuleCategory::UserBlock);

        if has_user_block {
            return true;
        }

        // Check for brand impersonation or suspicious pattern blocks
        entries.iter().any(|e| e.is_blocking)
    }

    /// Converts a precedence entry into a `DecisionReason` for the final decision.
    pub fn entry_to_reason(&self, entry: &PrecedenceEntry) -> DecisionReason {
        let m = &entry.match_result;

        let category = match m.rule_category {
            RuleCategory::UserAllow => ReasonCategory::UserAllowlist,
            RuleCategory::UserBlock => ReasonCategory::UserBlocklist,
            RuleCategory::OfficialAllow => ReasonCategory::RuleMatch,
            RuleCategory::OfficialBlock => ReasonCategory::RuleMatch,
            RuleCategory::BrandImpersonation => ReasonCategory::RuleMatch,
            RuleCategory::SuspiciousPattern => ReasonCategory::RuleMatch,
            RuleCategory::Shortener | RuleCategory::Redirector => ReasonCategory::RuleMatch,
            RuleCategory::MalwareDownload => ReasonCategory::RuleMatch,
        };

        let mut reason = DecisionReason::new(
            &m.reason_code,
            &m.description,
            match m.severity {
                Severity::Safe => RiskLevel::Safe,
                Severity::Low => RiskLevel::Low,
                Severity::Medium => RiskLevel::Medium,
                Severity::High => RiskLevel::High,
                Severity::Critical => RiskLevel::Critical,
            },
            category,
        );

        if let Some(ref field) = m.matched_field {
            reason = reason.with_matched_field(field);
        }

        reason
    }

    /// True when a user allowlist match should suppress block decisions.
    ///
    /// Not suppressed by: a user blocklist match, or a *Critical*
    /// OfficialBlock / MalwareDownload match.
    pub fn user_allow_overrides(&self, entries: &[PrecedenceEntry]) -> bool {
        let has_user_allow = entries
            .iter()
            .any(|e| e.match_result.rule_category == RuleCategory::UserAllow);
        if !has_user_allow {
            return false;
        }

        let has_user_block = entries
            .iter()
            .any(|e| e.match_result.rule_category == RuleCategory::UserBlock);

        let has_critical_block = entries.iter().any(|e| {
            matches!(
                e.match_result.rule_category,
                RuleCategory::OfficialBlock | RuleCategory::MalwareDownload
            ) && e.match_result.severity == Severity::Critical
        });

        !has_user_block && !has_critical_block
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use pg_rules::models::{MatchResult, RuleCategory, Severity};

    fn make_match(
        name: &str,
        severity: Severity,
        confidence: f64,
        category: RuleCategory,
        reason_code: &str,
    ) -> MatchResult {
        MatchResult::new(
            name,
            severity,
            confidence,
            reason_code,
            "test-pack",
            category,
            name,
        )
    }

    #[test]
    fn test_user_blocklist_highest_precedence() {
        let engine = PrecedenceEngine::new(PolicyConfig::default());
        let matches = vec![
            make_match(
                "user_allow",
                Severity::Safe,
                1.0,
                RuleCategory::UserAllow,
                "user_allowlist_match",
            ),
            make_match(
                "user_block",
                Severity::High,
                1.0,
                RuleCategory::UserBlock,
                "exact_domain_block",
            ),
        ];

        let (entries, highest, blocking) = engine.evaluate(matches).expect("should evaluate");
        assert_eq!(entries.len(), 2);
        assert!(blocking);
        assert_eq!(highest, Some(RiskLevel::High));
        // User block must come first
        assert_eq!(entries[0].match_result.rule_name, "user_block");
    }

    #[test]
    fn test_critical_block_overrides_user_allow() {
        let engine = PrecedenceEngine::new(PolicyConfig::default());
        let matches = vec![
            make_match(
                "user_allow",
                Severity::Safe,
                1.0,
                RuleCategory::UserAllow,
                "user_allowlist_match",
            ),
            make_match(
                "critical_block",
                Severity::Critical,
                1.0,
                RuleCategory::OfficialBlock,
                "exact_domain_block",
            ),
        ];

        let (entries, highest, blocking) = engine.evaluate(matches).expect("should evaluate");
        // Critical block should make the overall decision blocking
        assert!(blocking, "Critical block should cause blocking decision");
        // Highest severity should be Critical (from the critical_block match)
        assert_eq!(highest, Some(RiskLevel::Critical));
        // User allowlist has higher numeric precedence (90) than critical block (85)
        // so user_allow sorts first. The critical block still affects blocking and severity.
        assert_eq!(entries[0].match_result.rule_name, "user_allow");
        assert_eq!(entries[1].match_result.rule_name, "critical_block");
    }

    #[test]
    fn test_brand_impersonation_precedence() {
        let engine = PrecedenceEngine::new(PolicyConfig::default());
        let matches = vec![
            make_match(
                "suspicious_pattern",
                Severity::Medium,
                0.6,
                RuleCategory::SuspiciousPattern,
                "suspicious_pattern",
            ),
            make_match(
                "brand_imp",
                Severity::High,
                0.85,
                RuleCategory::BrandImpersonation,
                "brand_impersonation",
            ),
        ];

        let (entries, highest, blocking) = engine.evaluate(matches).expect("should evaluate");
        assert!(blocking);
        assert_eq!(highest, Some(RiskLevel::High));
        // Brand impersonation must come first
        assert_eq!(entries[0].match_result.rule_name, "brand_imp");
    }

    #[test]
    fn test_shortener_lowest_blocking() {
        let engine = PrecedenceEngine::new(PolicyConfig::default());
        let matches = vec![make_match(
            "shortener",
            Severity::Medium,
            0.5,
            RuleCategory::Shortener,
            "shortener",
        )];

        let (_entries, highest, blocking) = engine.evaluate(matches).expect("should evaluate");
        assert!(!blocking, "Shortener alone should not be blocking");
        // Shortener is excluded from highest_severity — it contributes as a signal only
        assert_eq!(highest, None);
    }

    #[test]
    fn test_malware_download_high_precedence() {
        let engine = PrecedenceEngine::new(PolicyConfig::default());
        let matches = vec![
            make_match(
                "shortener",
                Severity::Medium,
                0.5,
                RuleCategory::Shortener,
                "shortener",
            ),
            make_match(
                "malware",
                Severity::Critical,
                0.95,
                RuleCategory::MalwareDownload,
                "malware_download",
            ),
        ];

        let (entries, highest, blocking) = engine.evaluate(matches).expect("should evaluate");
        assert!(blocking);
        assert_eq!(highest, Some(RiskLevel::Critical));
        assert_eq!(entries[0].match_result.rule_name, "malware");
    }

    #[test]
    fn test_no_matches_returns_empty() {
        let engine = PrecedenceEngine::new(PolicyConfig::default());
        let (entries, highest, blocking) = engine.evaluate(vec![]).expect("should succeed");
        assert!(entries.is_empty());
        assert_eq!(highest, None);
        assert!(!blocking);
    }

    #[test]
    fn test_entry_to_reason() {
        let engine = PrecedenceEngine::new(PolicyConfig::default());
        let m = make_match(
            "test_rule",
            Severity::High,
            0.85,
            RuleCategory::BrandImpersonation,
            "brand_impersonation",
        );
        let entry = PrecedenceEntry {
            match_result: m,
            precedence: 100,
            is_blocking: true,
        };

        let reason = engine.entry_to_reason(&entry);
        assert_eq!(reason.reason_code, "brand_impersonation");
        assert_eq!(reason.severity, RiskLevel::High);
        assert_eq!(reason.category, ReasonCategory::RuleMatch);
    }

    #[test]
    fn test_precedence_sorting_by_severity_tiebreaker() {
        let engine = PrecedenceEngine::new(PolicyConfig::default());
        let matches = vec![
            make_match(
                "medium_rule",
                Severity::Medium,
                0.5,
                RuleCategory::SuspiciousPattern,
                "suspicious",
            ),
            make_match(
                "high_rule",
                Severity::High,
                0.8,
                RuleCategory::SuspiciousPattern,
                "suspicious_high",
            ),
        ];

        let (entries, _highest, _blocking) = engine.evaluate(matches).expect("should evaluate");
        // Same precedence category, so severity should sort high > medium
        assert_eq!(entries[0].match_result.rule_name, "high_rule");
        assert_eq!(entries[1].match_result.rule_name, "medium_rule");
    }

    #[test]
    fn test_user_allow_overrides_high_official_block() {
        let engine = PrecedenceEngine::new(PolicyConfig::default());
        let matches = vec![
            make_match(
                "user_allow",
                Severity::Safe,
                1.0,
                RuleCategory::UserAllow,
                "user_allowlist_match",
            ),
            make_match(
                "high_block",
                Severity::High,
                0.9,
                RuleCategory::OfficialBlock,
                "exact_domain_block",
            ),
        ];

        let (_entries, highest, blocking) = engine.evaluate(matches).expect("should evaluate");
        assert!(!blocking, "user allow must beat a non-critical official block");
        assert_eq!(highest, None);
    }

    #[test]
    fn test_user_allow_overrides_brand_impersonation() {
        let engine = PrecedenceEngine::new(PolicyConfig::default());
        let matches = vec![
            make_match(
                "user_allow",
                Severity::Safe,
                1.0,
                RuleCategory::UserAllow,
                "user_allowlist_match",
            ),
            make_match(
                "brand",
                Severity::High,
                0.85,
                RuleCategory::BrandImpersonation,
                "brand_impersonation",
            ),
        ];

        let (_e, highest, blocking) = engine.evaluate(matches).expect("should evaluate");
        assert!(!blocking);
        assert_eq!(highest, None);
    }

    #[test]
    fn test_user_allow_does_not_override_critical_malware() {
        let engine = PrecedenceEngine::new(PolicyConfig::default());
        let matches = vec![
            make_match(
                "user_allow",
                Severity::Safe,
                1.0,
                RuleCategory::UserAllow,
                "user_allowlist_match",
            ),
            make_match(
                "malware",
                Severity::Critical,
                1.0,
                RuleCategory::MalwareDownload,
                "malware_download",
            ),
        ];

        let (_e, highest, blocking) = engine.evaluate(matches).expect("should evaluate");
        assert!(blocking);
        assert_eq!(highest, Some(RiskLevel::Critical));
    }

    #[test]
    fn test_user_block_beats_user_allow() {
        let engine = PrecedenceEngine::new(PolicyConfig::default());
        let matches = vec![
            make_match(
                "user_allow",
                Severity::Safe,
                1.0,
                RuleCategory::UserAllow,
                "user_allowlist_match",
            ),
            make_match(
                "user_block",
                Severity::High,
                1.0,
                RuleCategory::UserBlock,
                "exact_domain_block",
            ),
        ];

        let (_e, _h, blocking) = engine.evaluate(matches).expect("should evaluate");
        assert!(blocking);
    }
}
