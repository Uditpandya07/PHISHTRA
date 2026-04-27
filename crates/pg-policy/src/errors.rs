//! Error types for the `pg-policy` crate.
//!
//! Defines all error conditions that can arise during policy evaluation,
//! configuration loading, and decision processing.

use std::fmt;

/// Errors that can occur during policy evaluation.
#[derive(Debug, Clone, PartialEq)]
pub enum PolicyError {
    /// A required input (features, rules, or context) was missing.
    MissingInput(String),
    /// The policy configuration is invalid.
    InvalidConfig(String),
    /// The scoring engine encountered an unexpected value.
    ScoringError(String),
    /// The precedence engine could not resolve an ordering conflict.
    PrecedenceConflict(String),
    /// The override engine encountered an invalid state.
    OverrideError(String),
    /// An internal error occurred in the policy engine.
    Internal(String),
}

impl fmt::Display for PolicyError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            PolicyError::MissingInput(detail) => write!(f, "missing input: {}", detail),
            PolicyError::InvalidConfig(detail) => write!(f, "invalid configuration: {}", detail),
            PolicyError::ScoringError(detail) => write!(f, "scoring error: {}", detail),
            PolicyError::PrecedenceConflict(detail) => write!(f, "precedence conflict: {}", detail),
            PolicyError::OverrideError(detail) => write!(f, "override error: {}", detail),
            PolicyError::Internal(detail) => write!(f, "internal error: {}", detail),
        }
    }
}

impl std::error::Error for PolicyError {}
