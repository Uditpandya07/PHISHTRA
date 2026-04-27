//! Policy configuration for the `pg-policy` crate.
//!
//! Defines the runtime configuration for the policy engine, including
//! risk thresholds, precedence weights, and feature toggles. The default
//! configuration represents the recommended V1 policy settings.

use crate::decision::RiskLevel;

// ---------------------------------------------------------------------------
// ScoredSignalConfig
// ---------------------------------------------------------------------------

/// Configuration for how a specific signal contributes to the overall score.
#[derive(Debug, Clone, PartialEq)]
pub struct ScoredSignalConfig {
    /// The name of the signal (e.g., "has_credentials", "is_ip_literal").
    pub signal_name: &'static str,
    /// The base weight of this signal in the scoring formula.
    pub weight: f64,
    /// Whether this signal is considered high-confidence.
    pub is_high_confidence: bool,
    /// If true, this signal alone can elevate the risk to at least Medium.
    pub can_elevate_to_medium: bool,
    /// If true, this signal alone can elevate the risk to at least High.
    pub can_elevate_to_high: bool,
}

// ---------------------------------------------------------------------------
// ThresholdConfig
// ---------------------------------------------------------------------------

/// Thresholds for mapping numeric scores to risk levels.
///
/// These thresholds determine the boundaries between risk levels during
/// the scoring phase. They should be tuned based on empirical evaluation
/// of the golden corpus.
#[derive(Debug, Clone, PartialEq)]
pub struct ThresholdConfig {
    /// Maximum score for Safe level (exclusive).
    pub safe_max: f64,
    /// Maximum score for Low level (exclusive).
    pub low_max: f64,
    /// Maximum score for Medium level (exclusive).
    pub medium_max: f64,
    /// Maximum score for High level (exclusive). Critical is anything above.
    pub high_max: f64,
}

impl Default for ThresholdConfig {
    fn default() -> Self {
        Self {
            safe_max: 0.1,
            low_max: 0.3,
            medium_max: 0.6,
            high_max: 0.85,
        }
    }
}

impl ThresholdConfig {
    /// Maps a numeric score to a risk level based on configured thresholds.
    pub fn score_to_risk_level(&self, score: f64) -> RiskLevel {
        if score <= self.safe_max {
            RiskLevel::Safe
        } else if score <= self.low_max {
            RiskLevel::Low
        } else if score <= self.medium_max {
            RiskLevel::Medium
        } else if score <= self.high_max {
            RiskLevel::High
        } else {
            RiskLevel::Critical
        }
    }
}

// ---------------------------------------------------------------------------
// PrecedenceConfig
// ---------------------------------------------------------------------------

/// Configuration for decision precedence ordering.
///
/// Defines the relative priority of rule categories. Higher values = higher
/// precedence (take priority over lower values).
#[derive(Debug, Clone, PartialEq)]
pub struct PrecedenceConfig {
    /// Precedence for user blocklist rules (highest by default).
    pub user_blocklist_priority: u32,
    /// Precedence for user allowlist rules (second highest by default).
    pub user_allowlist_priority: u32,
    /// Precedence for critical official block rules.
    pub critical_block_priority: u32,
    /// Precedence for brand impersonation rules.
    pub brand_impersonation_priority: u32,
    /// Precedence for model score (placeholder).
    pub model_score_priority: u32,
    /// Precedence for suspicious pattern rules.
    pub suspicious_pattern_priority: u32,
    /// Precedence for medium-level warning rules.
    pub medium_warning_priority: u32,
    /// Precedence for safe/allow rules (lowest by default).
    pub safe_allow_priority: u32,
}

impl Default for PrecedenceConfig {
    fn default() -> Self {
        Self {
            user_blocklist_priority: 100,
            user_allowlist_priority: 90,
            critical_block_priority: 85,
            brand_impersonation_priority: 70,
            model_score_priority: 60,
            suspicious_pattern_priority: 50,
            medium_warning_priority: 40,
            safe_allow_priority: 10,
        }
    }
}

// ---------------------------------------------------------------------------
// OverrideConfig
// ---------------------------------------------------------------------------

/// Configuration for override requirements for different risk levels.
#[derive(Debug, Clone, PartialEq)]
pub struct OverrideConfig {
    /// Whether to log all override actions locally.
    pub log_overrides: bool,
    /// Timeout in seconds for High-level overrides (0 = no timeout).
    pub high_override_timeout_seconds: u32,
    /// Timeout in seconds for Critical-level overrides (0 = no timeout).
    pub critical_override_timeout_seconds: u32,
    /// Whether High-level overrides require deliberate confirmation.
    pub high_requires_deliberate: bool,
    /// Whether Critical-level overrides require deliberate confirmation.
    pub critical_requires_deliberate: bool,
}

impl Default for OverrideConfig {
    fn default() -> Self {
        Self {
            log_overrides: true,
            high_override_timeout_seconds: 3,
            critical_override_timeout_seconds: 5,
            high_requires_deliberate: true,
            critical_requires_deliberate: true,
        }
    }
}

// ---------------------------------------------------------------------------
// PolicyConfig
// ---------------------------------------------------------------------------

/// The complete configuration for the policy engine.
///
/// This struct holds all tunable parameters for the V1 policy. Platform
/// consumers can serialize and persist this to allow user customization
/// (e.g., adjusting sensitivity).
#[derive(Debug, Clone, PartialEq)]
pub struct PolicyConfig {
    /// Version of this policy configuration.
    pub version: String,

    /// Risk thresholds for mapping scores to risk levels.
    pub thresholds: ThresholdConfig,

    /// Precedence configuration for rule categories.
    pub precedence: PrecedenceConfig,

    /// Override configuration for blocked decisions.
    pub override_config: OverrideConfig,

    /// Whether to consider model scores (V1 placeholder).
    pub use_model_scoring: bool,

    /// The maximum score that can be assigned without any model input.
    /// This ensures that without a model, the maximum possible risk is
    /// limited to High unless overridden by explicit blocklist rules.
    pub max_non_model_score: f64,
}

impl Default for PolicyConfig {
    /// Returns the default V1 policy configuration.
    ///
    /// This represents the recommended settings for the initial release.
    /// It uses conservative thresholds that prioritize safety over convenience,
    /// and requires deliberate confirmation for all block/override decisions.
    fn default() -> Self {
        Self {
            version: "1.0.0".to_string(),
            thresholds: ThresholdConfig::default(),
            precedence: PrecedenceConfig::default(),
            override_config: OverrideConfig::default(),
            use_model_scoring: false,
            max_non_model_score: 0.9,
        }
    }
}

impl PolicyConfig {
    /// Creates a new policy configuration with the specified version.
    pub fn new(version: &str) -> Self {
        Self {
            version: version.to_string(),
            ..Self::default()
        }
    }

    /// Creates a conservative policy configuration that prioritizes safety.
    ///
    /// This configuration uses stricter thresholds and requires more
    /// deliberate confirmation for warnings and blocks.
    pub fn conservative() -> Self {
        Self {
            version: "1.0.0-conservative".to_string(),
            thresholds: ThresholdConfig {
                safe_max: 0.05,
                low_max: 0.15,
                medium_max: 0.4,
                high_max: 0.7,
            },
            precedence: PrecedenceConfig {
                user_blocklist_priority: 100,
                user_allowlist_priority: 85,
                critical_block_priority: 90,
                brand_impersonation_priority: 75,
                model_score_priority: 60,
                suspicious_pattern_priority: 55,
                medium_warning_priority: 45,
                safe_allow_priority: 10,
            },
            override_config: OverrideConfig {
                log_overrides: true,
                high_override_timeout_seconds: 5,
                critical_override_timeout_seconds: 10,
                high_requires_deliberate: true,
                critical_requires_deliberate: true,
            },
            use_model_scoring: false,
            max_non_model_score: 0.85,
        }
    }

    /// Creates a permissive policy configuration that reduces false positives.
    ///
    /// This configuration uses relaxed thresholds and requires less
    /// deliberate confirmation for low-to-medium risk signals.
    pub fn permissive() -> Self {
        Self {
            version: "1.0.0-permissive".to_string(),
            thresholds: ThresholdConfig {
                safe_max: 0.2,
                low_max: 0.4,
                medium_max: 0.7,
                high_max: 0.9,
            },
            precedence: PrecedenceConfig {
                user_blocklist_priority: 100,
                user_allowlist_priority: 95,
                critical_block_priority: 85,
                brand_impersonation_priority: 65,
                model_score_priority: 60,
                suspicious_pattern_priority: 45,
                medium_warning_priority: 35,
                safe_allow_priority: 10,
            },
            override_config: OverrideConfig {
                log_overrides: true,
                high_override_timeout_seconds: 0,
                critical_override_timeout_seconds: 3,
                high_requires_deliberate: false,
                critical_requires_deliberate: true,
            },
            use_model_scoring: false,
            max_non_model_score: 0.95,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_default_config_version() {
        let config = PolicyConfig::default();
        assert_eq!(config.version, "1.0.0");
    }

    #[test]
    fn test_threshold_mapping() {
        let thresholds = ThresholdConfig::default();

        assert_eq!(thresholds.score_to_risk_level(0.0), RiskLevel::Safe);
        assert_eq!(thresholds.score_to_risk_level(0.05), RiskLevel::Safe);
        assert_eq!(thresholds.score_to_risk_level(0.15), RiskLevel::Low);
        assert_eq!(thresholds.score_to_risk_level(0.25), RiskLevel::Low);
        assert_eq!(thresholds.score_to_risk_level(0.35), RiskLevel::Medium);
        assert_eq!(thresholds.score_to_risk_level(0.5), RiskLevel::Medium);
        assert_eq!(thresholds.score_to_risk_level(0.65), RiskLevel::High);
        assert_eq!(thresholds.score_to_risk_level(0.8), RiskLevel::High);
        assert_eq!(thresholds.score_to_risk_level(0.9), RiskLevel::Critical);
        assert_eq!(thresholds.score_to_risk_level(1.0), RiskLevel::Critical);
    }

    #[test]
    fn test_default_config_priorities() {
        let config = PolicyConfig::default();
        assert_eq!(config.version, "1.0.0");
        assert_eq!(config.precedence.user_blocklist_priority, 100);
        assert!(config.override_config.high_requires_deliberate);
    }


    #[test]
    fn test_permissive_config() {
        let config = PolicyConfig::permissive();
        assert_eq!(config.version, "1.0.0-permissive");
        assert!(config.thresholds.safe_max > 0.1);
        assert!(!config.override_config.high_requires_deliberate);
    }


    #[test]
    fn test_default_override_config() {
        let config = OverrideConfig::default();
        assert!(config.log_overrides);
        assert!(config.high_requires_deliberate);
        assert!(config.critical_requires_deliberate);
        assert_eq!(config.high_override_timeout_seconds, 3);
        assert_eq!(config.critical_override_timeout_seconds, 5);
    }

    #[test]
    fn test_precedence_config_default() {
        let config = PrecedenceConfig::default();
        assert!(config.user_blocklist_priority > config.user_allowlist_priority);
        assert!(config.user_allowlist_priority > config.critical_block_priority);
        assert!(config.safe_allow_priority < config.medium_warning_priority);
    }
}
