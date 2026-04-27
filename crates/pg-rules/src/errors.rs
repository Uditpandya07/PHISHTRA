//! Error types for the `pg-rules` crate.
//!
//! Defines all error variants that can occur during rule loading,
//! compilation, and matching operations.

use std::fmt;

/// Errors that can occur in the rule engine.
#[derive(Debug, Clone, PartialEq)]
pub enum RuleError {
    /// The rule JSON is invalid or missing required fields.
    InvalidRule(String),
    /// The rule pack has an unsupported version.
    UnsupportedVersion(String),
    /// A regex pattern failed to compile (unsafe or malformed).
    InvalidPattern(String),
    /// A pattern exceeded the complexity limit.
    PatternTooComplex(String),
    /// The rule references a brand without required fields.
    InvalidBrandRule(String),
    /// A domain rule has an invalid domain format.
    InvalidDomain(String),
    /// The rule set is too large or malformed.
    InvalidRuleSet(String),
    /// An unknown rule type was encountered.
    UnknownRuleType(String),
}

impl fmt::Display for RuleError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            RuleError::InvalidRule(msg) => write!(f, "Invalid rule: {}", msg),
            RuleError::UnsupportedVersion(v) => write!(f, "Unsupported rule pack version: {}", v),
            RuleError::InvalidPattern(p) => write!(f, "Invalid regex pattern: {}", p),
            RuleError::PatternTooComplex(p) => write!(f, "Pattern exceeds complexity limit: {}", p),
            RuleError::InvalidBrandRule(msg) => write!(f, "Invalid brand rule: {}", msg),
            RuleError::InvalidDomain(d) => write!(f, "Invalid domain: {}", d),
            RuleError::InvalidRuleSet(msg) => write!(f, "Invalid rule set: {}", msg),
            RuleError::UnknownRuleType(t) => write!(f, "Unknown rule type: {}", t),
        }
    }
}

impl std::error::Error for RuleError {}
