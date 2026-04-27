//! Error types for the `pg-core` crate.
//!
//! Wraps errors from all downstream crates (pg-url, pg-features, pg-rules,
//! pg-policy, pg-model) into a unified `ScanError` type.

use std::fmt;

/// Errors that can occur during a URL scan.
///
/// Wraps errors from all downstream crates into a single unified error type,
/// preserving the original error context for diagnostic purposes.
#[derive(Debug, Clone, PartialEq)]
pub enum ScanError {
    /// The input URL is empty or too long (exceeds MAX_URL_LENGTH).
    InputInvalid(String),
    /// Error from the URL parser/normalizer (pg-url).
    UrlParse(String),
    /// Error from the rule engine (pg-rules).
    RuleEngine(String),
    /// Error from the model scorer (pg-model).
    ModelScore(String),
    /// Error from the policy engine (pg-policy).
    Policy(String),
    /// Error from the explanation engine (pg-explain).
    Explanation(String),
    /// An internal error in the scan orchestrator itself.
    Internal(String),
}

impl fmt::Display for ScanError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            ScanError::InputInvalid(msg) => write!(f, "invalid input: {}", msg),
            ScanError::UrlParse(msg) => write!(f, "URL parse error: {}", msg),
            ScanError::RuleEngine(msg) => write!(f, "rule engine error: {}", msg),
            ScanError::ModelScore(msg) => write!(f, "model scoring error: {}", msg),
            ScanError::Policy(msg) => write!(f, "policy error: {}", msg),
            ScanError::Explanation(msg) => write!(f, "explanation error: {}", msg),
            ScanError::Internal(msg) => write!(f, "internal error: {}", msg),
        }
    }
}

impl std::error::Error for ScanError {}

// Conversions from downstream crate errors

impl From<pg_url::errors::UrlParseError> for ScanError {
    fn from(e: pg_url::errors::UrlParseError) -> Self {
        ScanError::UrlParse(e.to_string())
    }
}

impl From<pg_rules::errors::RuleError> for ScanError {
    fn from(e: pg_rules::errors::RuleError) -> Self {
        ScanError::RuleEngine(e.to_string())
    }
}

impl From<pg_model::ModelError> for ScanError {
    fn from(e: pg_model::ModelError) -> Self {
        ScanError::ModelScore(e.to_string())
    }
}

impl From<pg_policy::errors::PolicyError> for ScanError {
    fn from(e: pg_policy::errors::PolicyError) -> Self {
        ScanError::Policy(e.to_string())
    }
}
