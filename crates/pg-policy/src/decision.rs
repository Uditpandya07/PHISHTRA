//! Core decision types for the `pg-policy` crate.
//!
//! Defines the risk levels, actions, decisions, and signals that form
//! the output of the policy engine. These types are the public contract
//! that platform consumers (browser, mobile, desktop) receive after
//! scanning a URL.

use serde::{Deserialize, Serialize};
use std::fmt;

// ---------------------------------------------------------------------------
// RiskLevel
// ---------------------------------------------------------------------------

/// The risk level assigned by the policy engine after evaluating all signals.
///
/// Levels are ordered from safest to most dangerous. This ordering is used
/// by precedence and threshold comparisons.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
pub enum RiskLevel {
    /// No suspicious signals detected. Normal operation.
    Safe = 0,
    /// Minor informational signals; no action needed.
    Low = 1,
    /// Some low- or medium-confidence signals detected; may warrant review.
    Medium = 2,
    /// High-confidence phishing or impersonation signals detected.
    High = 3,
    /// Critical malicious signals detected (credentials, malware, etc.).
    Critical = 4,
}

impl RiskLevel {
    /// Returns a human-readable label for this risk level.
    pub fn label(&self) -> &'static str {
        match self {
            RiskLevel::Safe => "Safe",
            RiskLevel::Low => "Low",
            RiskLevel::Medium => "Medium",
            RiskLevel::High => "High",
            RiskLevel::Critical => "Critical",
        }
    }

    /// Returns a numeric score (0.0–1.0) representing this risk level ceiling.
    ///
    /// These are the upper bounds each level represents:
    /// - Safe: 0.0–0.1
    /// - Low: 0.1–0.3
    /// - Medium: 0.3–0.6
    /// - High: 0.6–0.85
    /// - Critical: 0.85–1.0
    pub fn score_ceiling(&self) -> f64 {
        match self {
            RiskLevel::Safe => 0.1,
            RiskLevel::Low => 0.3,
            RiskLevel::Medium => 0.6,
            RiskLevel::High => 0.85,
            RiskLevel::Critical => 1.0,
        }
    }

    /// Returns the minimum numeric score required to reach this level.
    pub fn score_floor(&self) -> f64 {
        match self {
            RiskLevel::Safe => 0.0,
            RiskLevel::Low => 0.1,
            RiskLevel::Medium => 0.3,
            RiskLevel::High => 0.6,
            RiskLevel::Critical => 0.85,
        }
    }

    /// Returns true if this level warrants a blocking action.
    pub fn is_blocking(&self) -> bool {
        matches!(self, RiskLevel::High | RiskLevel::Critical)
    }

    /// Returns true if this level should produce a warning to the user.
    pub fn is_warning(&self) -> bool {
        matches!(
            self,
            RiskLevel::Medium | RiskLevel::High | RiskLevel::Critical
        )
    }
}

// ---------------------------------------------------------------------------
// RiskAction
// ---------------------------------------------------------------------------

/// The recommended action to take based on the risk decision.
///
/// These actions determine how the platform UI should behave:
/// - Allow: proceed normally, no interruption.
/// - PassiveNotice: show a subtle indicator without blocking.
/// - WarnWithContinue: show a warning but allow the user to proceed.
/// - BlockWithOverride: block navigation unless the user deliberately overrides.
/// - BlockNoOverride: block navigation; override not permitted (for policy testing).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum RiskAction {
    /// Allow navigation/access without any interruption.
    Allow,
    /// Show a passive notice (e.g., icon badge) without blocking.
    PassiveNotice,
    /// Show a warning page but allow the user to continue with a click.
    WarnWithContinue,
    /// Block navigation; user must deliberately override through a confirmation flow.
    BlockWithOverride,
    /// Block navigation; override is not permitted (used for policy testing).
    BlockNoOverride,
}

impl RiskAction {
    /// Returns a human-readable label for this action.
    pub fn label(&self) -> &'static str {
        match self {
            RiskAction::Allow => "Allow",
            RiskAction::PassiveNotice => "Passive Notice",
            RiskAction::WarnWithContinue => "Warn with Continue",
            RiskAction::BlockWithOverride => "Block with Override",
            RiskAction::BlockNoOverride => "Block (No Override)",
        }
    }

    /// Returns true if this action blocks the navigation/task.
    pub fn is_blocking(&self) -> bool {
        matches!(
            self,
            RiskAction::BlockWithOverride | RiskAction::BlockNoOverride
        )
    }

    /// Returns true if this action shows a warning to the user.
    pub fn shows_warning(&self) -> bool {
        matches!(
            self,
            RiskAction::PassiveNotice
                | RiskAction::WarnWithContinue
                | RiskAction::BlockWithOverride
        )
    }
}

// ---------------------------------------------------------------------------
// OverrideRequirement
// ---------------------------------------------------------------------------

/// The type of confirmation required for a user to override a blocked decision.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum ConfirmationType {
    /// A simple acknowledgment (one click).
    Simple,
    /// A deliberate confirmation requiring explicit user action
    /// (e.g., typing "continue", checkbox + confirm).
    Deliberate,
    /// A time-gated confirmation requiring the user to wait before proceeding.
    Timeout,
}

impl ConfirmationType {
    /// Returns a human-readable label.
    pub fn label(&self) -> &'static str {
        match self {
            ConfirmationType::Simple => "Simple",
            ConfirmationType::Deliberate => "Deliberate",
            ConfirmationType::Timeout => "Timeout",
        }
    }
}

/// Describes what a user must do to override a blocked/warning decision.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct OverrideRequirement {
    /// The type of confirmation required.
    pub confirmation_type: ConfirmationType,
    /// Optional timeout in seconds the user must wait before overriding.
    pub timeout_seconds: Option<u32>,
    /// Whether the override must be logged locally.
    pub require_local_log: bool,
    /// A human-readable explanation of why override requires this level of confirmation.
    pub explanation: String,
}

impl OverrideRequirement {
    /// Creates a new override requirement for a simple confirmation.
    pub fn simple(explanation: &str) -> Self {
        Self {
            confirmation_type: ConfirmationType::Simple,
            timeout_seconds: None,
            require_local_log: true,
            explanation: explanation.to_string(),
        }
    }

    /// Creates a new override requirement for a deliberate confirmation.
    pub fn deliberate(explanation: &str) -> Self {
        Self {
            confirmation_type: ConfirmationType::Deliberate,
            timeout_seconds: None,
            require_local_log: true,
            explanation: explanation.to_string(),
        }
    }

    /// Creates a new override requirement with a timeout.
    pub fn timeout(seconds: u32, explanation: &str) -> Self {
        Self {
            confirmation_type: ConfirmationType::Timeout,
            timeout_seconds: Some(seconds),
            require_local_log: true,
            explanation: explanation.to_string(),
        }
    }
}

// ---------------------------------------------------------------------------
// ReasonCategory
// ---------------------------------------------------------------------------

/// The category of a decision reason, used for grouping and UI display.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum ReasonCategory {
    /// Reason from the URL parser (e.g., malformed input).
    Parser,
    /// Reason from domain analysis.
    Domain,
    /// Reason from URL feature analysis.
    Feature,
    /// Reason from rule matching (official pack).
    RuleMatch,
    /// Reason from user allowlist.
    UserAllowlist,
    /// Reason from user blocklist.
    UserBlocklist,
    /// Reason from model scoring (placeholder).
    ModelScore,
    /// Reason from policy engine (e.g., precedence conflict).
    PolicyEngine,
}

impl ReasonCategory {
    /// Returns a human-readable label.
    pub fn label(&self) -> &'static str {
        match self {
            ReasonCategory::Parser => "Parser",
            ReasonCategory::Domain => "Domain",
            ReasonCategory::Feature => "Feature",
            ReasonCategory::RuleMatch => "Rule Match",
            ReasonCategory::UserAllowlist => "User Allowlist",
            ReasonCategory::UserBlocklist => "User Blocklist",
            ReasonCategory::ModelScore => "Model Score",
            ReasonCategory::PolicyEngine => "Policy Engine",
        }
    }
}

// ---------------------------------------------------------------------------
// DecisionReason
// ---------------------------------------------------------------------------

/// A single reason contributing to the overall risk decision.
///
/// Multiple reasons can be combined to explain why a URL was classified
/// at a particular risk level.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct DecisionReason {
    /// Machine-readable reason code (e.g., "brand_impersonation", "suspicious_pattern").
    pub reason_code: String,
    /// Human-readable explanation.
    pub description: String,
    /// The severity contribution of this reason.
    pub severity: RiskLevel,
    /// The category of this reason.
    pub category: ReasonCategory,
    /// Optional matched field (e.g., "host", "path", "query").
    pub matched_field: Option<String>,
}

impl DecisionReason {
    /// Creates a new decision reason.
    pub fn new(
        reason_code: &str,
        description: &str,
        severity: RiskLevel,
        category: ReasonCategory,
    ) -> Self {
        Self {
            reason_code: reason_code.to_string(),
            description: description.to_string(),
            severity,
            category,
            matched_field: None,
        }
    }

    /// Sets the matched field for this reason.
    pub fn with_matched_field(mut self, field: &str) -> Self {
        self.matched_field = Some(field.to_string());
        self
    }
}

// ---------------------------------------------------------------------------
// RiskSignal
// ---------------------------------------------------------------------------

/// A detected signal that contributed to the risk decision.
///
/// Signals provide structured metadata about what was detected, which
/// is useful for the explanation engine, debugging, and diagnostics.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RiskSignal {
    /// Unique signal identifier.
    pub signal_id: String,
    /// The source of the signal (e.g., "parser", "features", "rules", "model").
    pub source: SignalSource,
    /// The name of the signal (e.g., "ip_literal_host", "credentials_detected").
    pub signal_name: String,
    /// The confidence or strength of this signal (0.0–1.0).
    pub confidence: f64,
    /// Whether this signal is considered high-confidence.
    pub is_high_confidence: bool,
    /// The matched value (redacted if sensitive).
    pub matched_value: Option<String>,
    /// Human-readable description.
    pub description: String,
}

/// The origin of a risk signal.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum SignalSource {
    /// Signal from the URL parser (e.g., malformed input).
    Parser,
    /// Signal from domain analysis.
    Domain,
    /// Signal from lexical features.
    Lexical,
    /// Signal from token/pattern features.
    Token,
    /// Signal from security posture analysis.
    Security,
    /// Signal from redirect analysis.
    Redirect,
    /// Signal from homograph/punycode analysis.
    Homograph,
    /// Signal from context features.
    Context,
    /// Signal from a rule match.
    Rule,
    /// Signal from the model scorer.
    Model,
    /// Signal from the policy engine itself.
    Policy,
}

impl SignalSource {
    /// Returns a human-readable label.
    pub fn label(&self) -> &'static str {
        match self {
            SignalSource::Parser => "Parser",
            SignalSource::Domain => "Domain",
            SignalSource::Lexical => "Lexical",
            SignalSource::Token => "Token",
            SignalSource::Security => "Security",
            SignalSource::Redirect => "Redirect",
            SignalSource::Homograph => "Homograph",
            SignalSource::Context => "Context",
            SignalSource::Rule => "Rule",
            SignalSource::Model => "Model",
            SignalSource::Policy => "Policy",
        }
    }
}

// ---------------------------------------------------------------------------
// RiskDecision
// ---------------------------------------------------------------------------

/// The complete result of scanning and evaluating a URL through the policy engine.
///
/// This is the top-level output returned by [`crate::PolicyEngine::evaluate()`].
/// Platform consumers use this to decide how to present the result to the user.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RiskDecision {
    /// The original input URL (for display purposes only).
    pub input_url: String,

    /// The normalized host (lowercase ASCII/punycode form).
    pub normalized_host: String,

    /// The registrable domain (eTLD+1), if determinable.
    pub registrable_domain: Option<String>,

    /// The overall risk level.
    pub risk_level: RiskLevel,

    /// A numeric score from 0.0 (safe) to 1.0 (critical) representing the
    /// combined risk assessment from all signals.
    pub numeric_score: f64,

    /// The recommended action for the platform to take.
    pub action: RiskAction,

    /// All reasons contributing to this decision, ordered by severity (highest first).
    pub reasons: Vec<DecisionReason>,

    /// All signals that contributed to the decision.
    pub matched_signals: Vec<RiskSignal>,

    /// If the decision requires user override, this describes the requirements.
    pub override_requirement: Option<OverrideRequirement>,

    /// The version of the policy engine that produced this decision.
    pub policy_version: String,

    /// The versions of all rule/model packs consulted during evaluation.
    pub pack_versions: Vec<String>,
}

impl RiskDecision {
    /// Returns true if this decision blocks the navigation or action.
    pub fn is_blocking(&self) -> bool {
        self.action.is_blocking()
    }

    /// Returns true if this decision should show a warning to the user.
    pub fn shows_warning(&self) -> bool {
        self.action.shows_warning()
    }

    /// Returns true if the decision is safe and requires no action.
    pub fn is_safe(&self) -> bool {
        self.action == RiskAction::Allow && self.risk_level <= RiskLevel::Low
    }

    /// Returns a summary string for logging or diagnostics.
    pub fn summary(&self) -> String {
        format!(
            "RiskDecision[{}] score={:.2} action={:?} reasons={}",
            self.risk_level.label(),
            self.numeric_score,
            self.action,
            self.reasons.len(),
        )
    }
}

// ---------------------------------------------------------------------------
// Display impls
// ---------------------------------------------------------------------------

impl fmt::Display for RiskLevel {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}", self.label())
    }
}

impl fmt::Display for RiskAction {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}", self.label())
    }
}

impl fmt::Display for ConfirmationType {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}", self.label())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_risk_level_ordering() {
        assert!(RiskLevel::Safe < RiskLevel::Low);
        assert!(RiskLevel::Low < RiskLevel::Medium);
        assert!(RiskLevel::Medium < RiskLevel::High);
        assert!(RiskLevel::High < RiskLevel::Critical);
    }

    #[test]
    fn test_risk_level_labels() {
        assert_eq!(RiskLevel::Safe.label(), "Safe");
        assert_eq!(RiskLevel::Low.label(), "Low");
        assert_eq!(RiskLevel::Medium.label(), "Medium");
        assert_eq!(RiskLevel::High.label(), "High");
        assert_eq!(RiskLevel::Critical.label(), "Critical");
    }

    #[test]
    fn test_risk_level_scores() {
        assert_eq!(RiskLevel::Safe.score_ceiling(), 0.1);
        assert_eq!(RiskLevel::Low.score_floor(), 0.1);
        assert_eq!(RiskLevel::Medium.score_ceiling(), 0.6);
        assert_eq!(RiskLevel::High.score_floor(), 0.6);
        assert_eq!(RiskLevel::Critical.score_ceiling(), 1.0);
    }

    #[test]
    fn test_risk_level_is_blocking() {
        assert!(!RiskLevel::Safe.is_blocking());
        assert!(!RiskLevel::Low.is_blocking());
        assert!(!RiskLevel::Medium.is_blocking());
        assert!(RiskLevel::High.is_blocking());
        assert!(RiskLevel::Critical.is_blocking());
    }

    #[test]
    fn test_risk_level_is_warning() {
        assert!(!RiskLevel::Safe.is_warning());
        assert!(!RiskLevel::Low.is_warning());
        assert!(RiskLevel::Medium.is_warning());
        assert!(RiskLevel::High.is_warning());
        assert!(RiskLevel::Critical.is_warning());
    }

    #[test]
    fn test_risk_action_labels() {
        assert_eq!(RiskAction::Allow.label(), "Allow");
        assert_eq!(RiskAction::PassiveNotice.label(), "Passive Notice");
        assert_eq!(RiskAction::WarnWithContinue.label(), "Warn with Continue");
        assert_eq!(RiskAction::BlockWithOverride.label(), "Block with Override");
        assert_eq!(RiskAction::BlockNoOverride.label(), "Block (No Override)");
    }

    #[test]
    fn test_risk_action_is_blocking() {
        assert!(!RiskAction::Allow.is_blocking());
        assert!(!RiskAction::PassiveNotice.is_blocking());
        assert!(!RiskAction::WarnWithContinue.is_blocking());
        assert!(RiskAction::BlockWithOverride.is_blocking());
        assert!(RiskAction::BlockNoOverride.is_blocking());
    }

    #[test]
    fn test_risk_action_shows_warning() {
        assert!(!RiskAction::Allow.shows_warning());
        assert!(RiskAction::PassiveNotice.shows_warning());
        assert!(RiskAction::WarnWithContinue.shows_warning());
        assert!(RiskAction::BlockWithOverride.shows_warning());
        assert!(!RiskAction::BlockNoOverride.shows_warning());
    }

    #[test]
    fn test_confirmation_type_labels() {
        assert_eq!(ConfirmationType::Simple.label(), "Simple");
        assert_eq!(ConfirmationType::Deliberate.label(), "Deliberate");
        assert_eq!(ConfirmationType::Timeout.label(), "Timeout");
    }

    #[test]
    fn test_override_requirement_simple() {
        let req = OverrideRequirement::simple("Simple confirmation");
        assert_eq!(req.confirmation_type, ConfirmationType::Simple);
        assert!(req.require_local_log);
        assert_eq!(req.explanation, "Simple confirmation");
    }

    #[test]
    fn test_override_requirement_deliberate() {
        let req = OverrideRequirement::deliberate("Deliberate confirmation required");
        assert_eq!(req.confirmation_type, ConfirmationType::Deliberate);
        assert_eq!(req.explanation, "Deliberate confirmation required");
    }

    #[test]
    fn test_override_requirement_timeout() {
        let req = OverrideRequirement::timeout(10, "Please wait before proceeding");
        assert_eq!(req.confirmation_type, ConfirmationType::Timeout);
        assert_eq!(req.timeout_seconds, Some(10));
        assert_eq!(req.explanation, "Please wait before proceeding");
    }

    #[test]
    fn test_decision_reason_construction() {
        let reason = DecisionReason::new(
            "brand_impersonation",
            "Domain impersonates a known brand",
            RiskLevel::High,
            ReasonCategory::RuleMatch,
        );

        assert_eq!(reason.reason_code, "brand_impersonation");
        assert_eq!(reason.description, "Domain impersonates a known brand");
        assert_eq!(reason.severity, RiskLevel::High);
        assert_eq!(reason.category, ReasonCategory::RuleMatch);
        assert!(reason.matched_field.is_none());
    }

    #[test]
    fn test_decision_reason_with_matched_field() {
        let reason = DecisionReason::new(
            "exact_domain_block",
            "Domain is on the blocklist",
            RiskLevel::Critical,
            ReasonCategory::UserBlocklist,
        )
        .with_matched_field("host");

        assert_eq!(reason.matched_field, Some("host".to_string()));
    }

    #[test]
    fn test_risk_signal_construction() {
        let signal = RiskSignal {
            signal_id: "sig-001".to_string(),
            source: SignalSource::Parser,
            signal_name: "ip_literal_host".to_string(),
            confidence: 0.6,
            is_high_confidence: false,
            matched_value: Some("192.168.1.1".to_string()),
            description: "URL uses an IP literal host".to_string(),
        };

        assert_eq!(signal.source, SignalSource::Parser);
        assert_eq!(signal.signal_name, "ip_literal_host");
        assert_eq!(signal.confidence, 0.6);
    }

    #[test]
    fn test_signal_source_labels() {
        assert_eq!(SignalSource::Parser.label(), "Parser");
        assert_eq!(SignalSource::Domain.label(), "Domain");
        assert_eq!(SignalSource::Rule.label(), "Rule");
        assert_eq!(SignalSource::Model.label(), "Model");
        assert_eq!(SignalSource::Policy.label(), "Policy");
    }

    #[test]
    fn test_reason_category_labels() {
        assert_eq!(ReasonCategory::Parser.label(), "Parser");
        assert_eq!(ReasonCategory::RuleMatch.label(), "Rule Match");
        assert_eq!(ReasonCategory::UserBlocklist.label(), "User Blocklist");
        assert_eq!(ReasonCategory::ModelScore.label(), "Model Score");
        assert_eq!(ReasonCategory::PolicyEngine.label(), "Policy Engine");
    }

    #[test]
    fn test_risk_decision_safe() {
        let decision = RiskDecision {
            input_url: "https://example.com".to_string(),
            normalized_host: "example.com".to_string(),
            registrable_domain: Some("example.com".to_string()),
            risk_level: RiskLevel::Safe,
            numeric_score: 0.0,
            action: RiskAction::Allow,
            reasons: vec![],
            matched_signals: vec![],
            override_requirement: None,
            policy_version: "1.0.0".to_string(),
            pack_versions: vec![],
        };

        assert!(decision.is_safe());
        assert!(!decision.is_blocking());
        assert!(!decision.shows_warning());
        assert_eq!(
            decision.summary(),
            "RiskDecision[Safe] score=0.00 action=Allow reasons=0"
        );
    }

    #[test]
    fn test_risk_decision_blocking() {
        let decision = RiskDecision {
            input_url: "https://phishing.test".to_string(),
            normalized_host: "phishing.test".to_string(),
            registrable_domain: Some("phishing.test".to_string()),
            risk_level: RiskLevel::Critical,
            numeric_score: 0.95,
            action: RiskAction::BlockWithOverride,
            reasons: vec![
                DecisionReason::new(
                    "credentials_phishing",
                    "URL contains credential harvesting indicators",
                    RiskLevel::Critical,
                    ReasonCategory::RuleMatch,
                ),
            ],
            matched_signals: vec![],
            override_requirement: Some(OverrideRequirement::deliberate(
                "This URL has been identified as a phishing attempt. Proceed only if you are certain it is safe.",
            )),
            policy_version: "1.0.0".to_string(),
            pack_versions: vec!["base-rules-1.0".to_string()],
        };

        assert!(decision.is_blocking());
        assert!(!decision.is_safe());
        assert!(decision.shows_warning());
        assert!(decision.override_requirement.is_some());
    }

    #[test]
    fn test_risk_decision_serialization() {
        let decision = RiskDecision {
            input_url: "https://example.com".to_string(),
            normalized_host: "example.com".to_string(),
            registrable_domain: Some("example.com".to_string()),
            risk_level: RiskLevel::Safe,
            numeric_score: 0.0,
            action: RiskAction::Allow,
            reasons: vec![],
            matched_signals: vec![],
            override_requirement: None,
            policy_version: "1.0.0".to_string(),
            pack_versions: vec![],
        };

        let json = serde_json::to_string(&decision).expect("should serialize");
        let deserialized: RiskDecision = serde_json::from_str(&json).expect("should deserialize");
        assert_eq!(decision, deserialized);
    }
}
