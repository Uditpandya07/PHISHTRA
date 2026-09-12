//! Override metadata and requirements for the `pg-policy` crate.
//!
//! Defines the override requirements for different risk levels and
//! provides logic for determining what confirmation the user must
//! provide to proceed past a blocked or warned decision.

use crate::config::PolicyConfig;
use crate::decision::{ConfirmationType, OverrideRequirement, RiskLevel};

/// The override engine that determines what confirmation is needed
/// for a user to proceed past a blocked or warned decision.
///
/// Override requirements vary by risk level:
/// - Safe/Low: No override needed.
/// - Medium: Simple acknowledgment or continue button.
/// - High: Deliberate confirmation (with optional timeout).
/// - Critical: Deliberate confirmation with timeout and mandatory local log.
pub struct OverrideEngine {
    config: PolicyConfig,
}

impl OverrideEngine {
    /// Creates a new override engine with the given policy configuration.
    pub fn new(config: PolicyConfig) -> Self {
        Self { config }
    }

    /// Determines the override requirement for a given risk level and block status.
    ///
    /// # Arguments
    ///
    /// * `risk_level` - The final risk level assigned by the policy engine.
    /// * `is_blocking` - Whether the decision is a blocking action.
    ///
    /// # Returns
    ///
    /// `Some(OverrideRequirement)` if the user needs to override, `None` if no override is needed.
    pub fn determine_override(
        &self,
        risk_level: RiskLevel,
        is_blocking: bool,
    ) -> Option<OverrideRequirement> {
        if !is_blocking && !risk_level.is_warning() {
            return None;
        }

        match risk_level {
            RiskLevel::Safe | RiskLevel::Low => None,

            RiskLevel::Medium => {
                // Medium level: simple acknowledgment
                Some(OverrideRequirement {
                    confirmation_type: ConfirmationType::Simple,
                    timeout_seconds: None,
                    require_local_log: self.config.override_config.log_overrides,
                    explanation: String::from(
                        "This URL has some suspicious signals. Proceed only if you are sure it is safe.",
                    ),
                })
            }

            RiskLevel::High => {
                if self.config.override_config.high_requires_deliberate {
                    let timeout = if self.config.override_config.high_override_timeout_seconds > 0 {
                        Some(self.config.override_config.high_override_timeout_seconds)
                    } else {
                        None
                    };

                    Some(OverrideRequirement {
                        confirmation_type: if timeout.is_some() {
                            ConfirmationType::Timeout
                        } else {
                            ConfirmationType::Deliberate
                        },
                        timeout_seconds: timeout,
                        require_local_log: self.config.override_config.log_overrides,
                        explanation: String::from(
                            "This URL has been identified as a potential phishing attack. \
                             Proceeding may compromise your personal or financial information.",
                        ),
                    })
                } else {
                    Some(OverrideRequirement::simple(
                        "This URL has been flagged as suspicious.",
                    ))
                }
            }

            RiskLevel::Critical => {
                let timeout = if self
                    .config
                    .override_config
                    .critical_override_timeout_seconds
                    > 0
                {
                    Some(
                        self.config
                            .override_config
                            .critical_override_timeout_seconds,
                    )
                } else {
                    None
                };

                Some(OverrideRequirement {
                    confirmation_type: if timeout.is_some() {
                        ConfirmationType::Timeout
                    } else {
                        ConfirmationType::Deliberate
                    },
                    timeout_seconds: timeout,
                    require_local_log: self.config.override_config.log_overrides,
                    explanation: String::from(
                        "This URL has been identified as a critical security threat. \
                         Proceeding may result in credential theft, malware infection, \
                         or financial loss. Override is strongly discouraged.",
                    ),
                })
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_safe_no_override() {
        let engine = OverrideEngine::new(PolicyConfig::default());
        assert!(engine.determine_override(RiskLevel::Safe, false).is_none());
        assert!(engine.determine_override(RiskLevel::Safe, true).is_none());
    }

    #[test]
    fn test_low_no_override() {
        let engine = OverrideEngine::new(PolicyConfig::default());
        assert!(engine.determine_override(RiskLevel::Low, false).is_none());
        assert!(engine.determine_override(RiskLevel::Low, true).is_none());
    }

    #[test]
    fn test_medium_simple_override() {
        let engine = OverrideEngine::new(PolicyConfig::default());
        let req = engine.determine_override(RiskLevel::Medium, false);
        assert!(req.is_some());
        assert_eq!(
            req.as_ref().unwrap().confirmation_type,
            ConfirmationType::Simple
        );
    }

    #[test]
    fn test_medium_blocking_override() {
        let engine = OverrideEngine::new(PolicyConfig::default());
        let req = engine.determine_override(RiskLevel::Medium, true);
        assert!(req.is_some());
        assert_eq!(
            req.as_ref().unwrap().confirmation_type,
            ConfirmationType::Simple
        );
    }

    #[test]
    fn test_high_deliberate_override() {
        let engine = OverrideEngine::new(PolicyConfig::default());
        let req = engine.determine_override(RiskLevel::High, true);
        assert!(req.is_some());
        assert!(req.as_ref().unwrap().require_local_log);
        // Default config requires deliberate for high
        assert!(
            req.as_ref().unwrap().confirmation_type == ConfirmationType::Deliberate
                || req.as_ref().unwrap().confirmation_type == ConfirmationType::Timeout
        );
    }

    #[test]
    fn test_high_timeout_config() {
        let config = PolicyConfig {
            override_config: crate::config::OverrideConfig {
                high_override_timeout_seconds: 3,
                high_requires_deliberate: true,
                ..Default::default()
            },
            ..Default::default()
        };
        let engine = OverrideEngine::new(config);
        let req = engine.determine_override(RiskLevel::High, true).unwrap();
        assert_eq!(req.confirmation_type, ConfirmationType::Timeout);
        assert_eq!(req.timeout_seconds, Some(3));
    }

    #[test]
    fn test_critical_timeout_override() {
        let engine = OverrideEngine::new(PolicyConfig::default());
        let req = engine.determine_override(RiskLevel::Critical, true);
        assert!(req.is_some());
        let req = req.unwrap();
        assert!(req.require_local_log);
        // Default config has critical timeout of 5 seconds
        assert_eq!(req.timeout_seconds, Some(5));
    }

    #[test]
    fn test_permissive_high_override() {
        let config = PolicyConfig::permissive();
        let engine = OverrideEngine::new(config);
        let req = engine.determine_override(RiskLevel::High, true);
        assert!(req.is_some());
        // In permissive mode, high does not require deliberate
        assert_eq!(req.unwrap().confirmation_type, ConfirmationType::Simple);
    }

    #[test]
    fn test_no_override_for_non_warning() {
        let engine = OverrideEngine::new(PolicyConfig::default());
        assert!(engine.determine_override(RiskLevel::Safe, false).is_none());
        assert!(engine.determine_override(RiskLevel::Safe, true).is_none());
        assert!(engine.determine_override(RiskLevel::Low, false).is_none());
        assert!(engine.determine_override(RiskLevel::Low, true).is_none());
    }
}
