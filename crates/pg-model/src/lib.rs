//! Offline ML model scoring abstraction crate.
//!
//! This crate defines the `ModelScoreProvider` trait that decouples the
//! policy engine from any specific ML model implementation. In V1, the
//! `NoModelScoreProvider` placeholder is used — the product ships in
//! rules-only mode. Future classical or ONNX model implementations can
//! plug in by implementing `ModelScoreProvider` without changing the
//! policy engine API.
//!
//! # Design Principles
//!
//! - **Offline-only**: The trait operates purely on pre-extracted features.
//!   No raw URLs are passed to the model provider.
//! - **No network calls**: Model inference is entirely local.
//! - **Optional scoring**: The trait returns `Option<ModelScore>`, allowing
//!   the provider to abstain (e.g., when no model is available).
//! - **Deterministic**: Same `UrlFeatures` input must produce the same score.
//! - **Privacy-preserving**: Only extracted features are provided — no raw
//!   credential values, query parameter values, or full URL strings.

use std::fmt;

use pg_features::models::UrlFeatures;

/// The error type for model scoring operations.
///
/// Currently minimal — will be extended when real model loading and
/// inference are implemented in a later sprint.
#[derive(Debug, Clone, PartialEq)]
pub enum ModelError {
    /// The model is not loaded or available.
    ModelNotAvailable(String),
    /// The score produced by the model is invalid (e.g., out of range).
    InvalidScore(String),
}

impl fmt::Display for ModelError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            ModelError::ModelNotAvailable(detail) => {
                write!(f, "model not available: {}", detail)
            }
            ModelError::InvalidScore(detail) => {
                write!(f, "invalid model score: {}", detail)
            }
        }
    }
}

/// A score produced by an ML model for a set of URL features.
///
/// The `score` field represents the raw risk estimate in the range [0.0, 1.0].
/// The `confidence` field represents the model's confidence in its prediction,
/// also in the range [0.0, 1.0].
#[derive(Debug, Clone, PartialEq)]
pub struct ModelScore {
    /// The raw risk score from the model (0.0 = safe, 1.0 = malicious).
    pub score: f64,
    /// The model's confidence in this prediction (0.0 = uncertain, 1.0 = certain).
    pub confidence: f64,
}

impl ModelScore {
    /// Create a new model score with the given score and confidence.
    ///
    /// Both values are clamped to [0.0, 1.0].
    pub fn new(score: f64, confidence: f64) -> Self {
        Self {
            score: score.clamp(0.0, 1.0),
            confidence: confidence.clamp(0.0, 1.0),
        }
    }
}

/// The trait that decouples the policy engine from ML model implementations.
///
/// Any ML model (ONNX, classical, etc.) can be integrated by implementing
/// this trait. The policy engine calls `score_url_features()` during
/// evaluation and incorporates the returned score into the final risk decision.
///
/// # V1 Behavior
///
/// In V1, `NoModelScoreProvider` is used as the default implementation.
/// It always returns `Ok(None)`, meaning no model score is available.
/// This keeps the scanner in rules-only mode, which is the V1 scope.
///
/// # Future Implementations
///
/// - `OnnxModelScoreProvider`: Loads an ONNX model from a signed pack and
///   performs inference using ONNX Runtime.
/// - Classical ML providers (e.g., logistic regression coefficients loaded
///   from a pack) for lightweight on-device scoring.
pub trait ModelScoreProvider: std::fmt::Debug {
    /// Score a set of URL features.
    ///
    /// Returns `Ok(Some(ModelScore))` if a score was computed,
    /// `Ok(None)` if no score is available (model not loaded, etc.),
    /// or `Err(ModelError)` on failure.
    ///
    /// # Arguments
    ///
    /// * `features` - The pre-extracted URL features from `pg-features`.
    ///   Only extracted features are provided — no raw URLs, credentials,
    ///   or query values.
    ///
    /// # Returns
    ///
    /// * `Ok(Some(ModelScore))` — A valid model score.
    /// * `Ok(None)` — No model score available (rules-only fallback).
    /// * `Err(ModelError)` — An error occurred during scoring.
    fn score_url_features(
        &self,
        features: &UrlFeatures,
    ) -> Result<Option<ModelScore>, ModelError>;
}

/// The V1 default model provider that returns no score.
///
/// This is the rules-only placeholder. It always returns `Ok(None)`,
/// which tells the policy engine to rely entirely on feature-based
/// signals and rule matches — no model scoring.
///
/// When a real ML model is added in a later sprint, the platform
/// will construct a different `ModelScoreProvider` implementation
/// and pass it to the policy engine instead.
#[derive(Debug, Clone, Copy)]
pub struct NoModelScoreProvider;

impl ModelScoreProvider for NoModelScoreProvider {
    /// Always returns `Ok(None)` — no model score available.
    fn score_url_features(
        &self,
        _features: &UrlFeatures,
    ) -> Result<Option<ModelScore>, ModelError> {
        Ok(None)
    }
}

/// Returns the crate name for Sprint 0 smoke tests.
pub fn crate_name() -> &'static str {
    "pg-model"
}

#[cfg(test)]
mod tests {
    use super::*;
    use pg_features::extract_from_raw;
    use pg_features::models::ScanContext;

    #[test]
    fn smoke() {
        assert_eq!(crate::crate_name(), "pg-model");
    }

    #[test]
    fn test_no_model_score_provider_returns_none() {
        let provider = NoModelScoreProvider;
        let features = extract_from_raw(
            "https://example.com",
            Some(ScanContext::BrowserClick),
        )
        .expect("should parse valid URL");

        let result = provider.score_url_features(&features);
        assert!(result.is_ok(), "NoModelScoreProvider should not error");
        assert_eq!(
            result.unwrap(),
            None,
            "NoModelScoreProvider should return None"
        );
    }

    #[test]
    fn test_no_model_score_provider_works_with_malicious_url() {
        let provider = NoModelScoreProvider;
        let features = extract_from_raw(
            "https://secure-paypal-login.attacker.test/verify/password?token=abc123",
            Some(ScanContext::BrowserClick),
        )
        .expect("should parse valid URL");

        let result = provider.score_url_features(&features);
        assert!(
            result.is_ok(),
            "NoModelScoreProvider should not error on malicious URLs"
        );
        assert_eq!(
            result.unwrap(),
            None,
            "NoModelScoreProvider should always return None"
        );
    }

    #[test]
    fn test_model_score_new_clamps_values() {
        let score = ModelScore::new(1.5, -0.5);
        assert!(
            (score.score - 1.0).abs() < f64::EPSILON,
            "Score should be clamped to 1.0"
        );
        assert!(
            (score.confidence - 0.0).abs() < f64::EPSILON,
            "Confidence should be clamped to 0.0"
        );
    }

    #[test]
    fn test_model_score_new_valid_range() {
        let score = ModelScore::new(0.75, 0.85);
        assert!((score.score - 0.75).abs() < f64::EPSILON);
        assert!((score.confidence - 0.85).abs() < f64::EPSILON);
    }

    #[test]
    fn test_model_score_display() {
        let score = ModelScore::new(0.5, 0.9);
        assert!((score.score - 0.5).abs() < f64::EPSILON);
        assert!((score.confidence - 0.9).abs() < f64::EPSILON);
    }
}
