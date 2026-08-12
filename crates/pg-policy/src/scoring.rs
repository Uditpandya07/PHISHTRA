//! Scoring engine for the `pg-policy` crate.
//!
//! Provides deterministic signal scoring that combines signals from
//! URL features and rule matches into a numeric risk score.
//! This is a purely local computation — no network calls are ever made.

use crate::config::PolicyConfig;
use crate::decision::{RiskLevel, RiskSignal, SignalSource};
use crate::errors::PolicyError;

/// The result of the scoring phase, combining a numeric score with
/// detailed signal metadata.
#[derive(Debug, Clone, PartialEq)]
pub struct ScoreResult {
    /// The combined numeric risk score (0.0–1.0).
    pub numeric_score: f64,
    /// The risk level derived from the score.
    pub risk_level: RiskLevel,
    /// All signals that contributed to this score.
    pub signals: Vec<RiskSignal>,
    /// High-confidence signal count.
    pub high_confidence_count: usize,
    /// Total signal count.
    pub total_signal_count: usize,
}

/// The scoring engine that evaluates signals from features and rules.
///
/// The scoring engine is responsible for:
/// 1. Collecting signals from the URL features (parser, domain, lexical, etc.)
/// 2. Collecting signals from rule matches
/// 3. Computing a combined numeric score
/// 4. Mapping the score to a risk level
/// 5. Producing structured signal metadata for downstream consumers
pub struct ScoringEngine {
    config: PolicyConfig,
}

impl ScoringEngine {
    /// Creates a new scoring engine with the given policy configuration.
    pub fn new(config: PolicyConfig) -> Self {
        Self { config }
    }

    /// Returns a reference to the current configuration.
    pub fn config(&self) -> &PolicyConfig {
        &self.config
    }

    /// Evaluate all signals and produce a score result.
    ///
    /// This is the main entry point for scoring. It aggregates signals
    /// from all sources and computes a combined score using a weighted
    /// sum formula with high-confidence signal amplification.
    ///
    /// # Arguments
    ///
    /// * `signals` - All risk signals collected from features, rules, and model.
    ///
    /// # Returns
    ///
    /// A `ScoreResult` containing the combined score, risk level, and signal metadata.
    pub fn evaluate(&self, signals: Vec<RiskSignal>) -> Result<ScoreResult, PolicyError> {
        if signals.is_empty() {
            // No signals → no risk
            return Ok(ScoreResult {
                numeric_score: 0.0,
                risk_level: RiskLevel::Safe,
                signals: vec![],
                high_confidence_count: 0,
                total_signal_count: 0,
            });
        }

        let high_confidence_signals: Vec<&RiskSignal> = signals.iter()
            .filter(|s| s.is_high_confidence)
            .collect();

        let high_confidence_count = high_confidence_signals.len();
        let total_signal_count = signals.len();

        // Compute base score from all signals
        let mut score = self.compute_base_score(&signals);

        // Apply high-confidence amplification
        score = self.apply_high_confidence_boost(score, high_confidence_count as f64, total_signal_count as f64);

        // Cap the score
        let score = score.clamp(0.0, self.config.max_non_model_score);

        let risk_level = self.config.thresholds.score_to_risk_level(score);

        Ok(ScoreResult {
            numeric_score: score,
            risk_level,
            signals,
            high_confidence_count,
            total_signal_count,
        })
    }

    /// Computes the base score using a probabilistic Noisy-OR accumulation.
    ///
    /// Single weak or medium signals contribute proportionally to their confidence
    /// and weight, but cannot reach High/Critical risk alone. Multiple correlated
    /// signals accumulate risk toward 1.0.
    fn compute_base_score(&self, signals: &[RiskSignal]) -> f64 {
        if signals.is_empty() {
            return 0.0;
        }

        // Complement product for Noisy-OR: Risk = 1 - PRODUCT(1 - (confidence * weight))
        let mut non_risk_prob = 1.0_f64;

        for signal in signals {
            let weight = if signal.is_high_confidence {
                0.85 // High confidence signal weight (Typosquatting, Homoglyph, IP Host)
            } else {
                0.40 // Low/Medium confidence signal weight (Entropy, Hyphens)
            };

            let signal_risk = (signal.confidence * weight).clamp(0.0, 0.90);
            non_risk_prob *= 1.0 - signal_risk;
        }

        1.0 - non_risk_prob
    }

    /// Applies a boost when high-confidence signals are present.
    ///
    /// The boost increases the score proportionally to the fraction of
    /// signals that are high-confidence. If all signals are high-confidence,
    /// the score gets the maximum boost.
    fn apply_high_confidence_boost(&self, score: f64, high_count: f64, total_count: f64) -> f64 {
        if total_count == 0.0 || high_count == 0.0 {
            return score;
        }

        let fraction = high_count / total_count;

        // Boost formula: score * (1.0 + fraction * 0.3)
        // At most a 30% boost when all signals are high-confidence
        score * (1.0 + fraction * 0.3)
    }

    /// Creates a risk signal from feature signals.
    pub fn create_signal(
        &self,
        source: SignalSource,
        signal_name: &str,
        confidence: f64,
        is_high_confidence: bool,
        matched_value: Option<String>,
        description: &str,
    ) -> RiskSignal {
        RiskSignal {
            signal_id: format!("sig-{}-{}", source.label().to_lowercase(), signal_name),
            source,
            signal_name: signal_name.to_string(),
            confidence,
            is_high_confidence,
            matched_value,
            description: description.to_string(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config::PolicyConfig;
    use crate::decision::SignalSource;

    fn create_signal(name: &str, confidence: f64, high: bool) -> RiskSignal {
        RiskSignal {
            signal_id: format!("sig-{}", name),
            source: SignalSource::Rule,
            signal_name: name.to_string(),
            confidence,
            is_high_confidence: high,
            matched_value: None,
            description: format!("Signal: {}", name),
        }
    }

    #[test]
    fn test_no_signals_returns_safe() {
        let engine = ScoringEngine::new(PolicyConfig::default());
        let result = engine.evaluate(vec![]).expect("should succeed");
        assert_eq!(result.risk_level, RiskLevel::Safe);
        assert_eq!(result.numeric_score, 0.0);
        assert_eq!(result.total_signal_count, 0);
    }

    #[test]
    fn test_single_low_confidence_signal() {
        let engine = ScoringEngine::new(PolicyConfig::default());
        let signals = vec![create_signal("missing_https", 0.3, false)];
        let result = engine.evaluate(signals).expect("should succeed");
        assert_eq!(result.total_signal_count, 1);
        assert_eq!(result.high_confidence_count, 0);
        // Low confidence signal: risk = 0.3 * 0.25 = 0.075 -> score = 0.075
        assert!((result.numeric_score - 0.075).abs() < 0.01);
        assert_eq!(result.risk_level, RiskLevel::Safe);
    }

    #[test]
    fn test_single_high_confidence_signal() {
        let engine = ScoringEngine::new(PolicyConfig::default());
        let signals = vec![create_signal("has_credentials", 0.9, true)];
        let result = engine.evaluate(signals).expect("should succeed");
        assert_eq!(result.total_signal_count, 1);
        assert_eq!(result.high_confidence_count, 1);
        // High confidence signal: risk = 0.9 * 0.6 = 0.54, boosted * 1.3 = 0.702 -> score = 0.702
        assert!((result.numeric_score - 0.702).abs() < 0.01);
        assert_eq!(result.risk_level, RiskLevel::High);
    }

    #[test]
    fn test_multiple_signals() {
        let engine = ScoringEngine::new(PolicyConfig::default());
        let signals = vec![
            create_signal("missing_https", 0.3, false),
            create_signal("ip_literal", 0.5, false),
            create_signal("suspicious_path", 0.4, false),
        ];
        let result = engine.evaluate(signals).expect("should succeed");
        assert_eq!(result.total_signal_count, 3);
        assert_eq!(result.high_confidence_count, 0);
        // Acc: 1 - (1-0.075)*(1-0.125)*(1-0.1) = 1 - (0.925 * 0.875 * 0.9) = 1 - 0.728 = 0.271
        assert!((result.numeric_score - 0.271).abs() < 0.02);
    }

    #[test]
    fn test_high_confidence_boost() {
        let engine = ScoringEngine::new(PolicyConfig::default());
        let signals = vec![
            create_signal("brand_impersonation", 0.8, true),
            create_signal("missing_https", 0.3, false),
        ];
        let result = engine.evaluate(signals).expect("should succeed");
        assert_eq!(result.total_signal_count, 2);
        assert_eq!(result.high_confidence_count, 1);
        // Acc = 1 - (1-0.48)*(1-0.075) = 1 - 0.52*0.925 = 1 - 0.481 = 0.519, boosted * 1.15 = 0.596
        assert!((result.numeric_score - 0.596).abs() < 0.02);
        assert_eq!(result.risk_level, RiskLevel::Medium);
    }

    #[test]
    fn test_score_capped_at_max_non_model() {
        let engine = ScoringEngine::new(PolicyConfig::default());
        let signals = vec![
            create_signal("critical_threat_1", 1.0, true),
            create_signal("critical_threat_2", 1.0, true),
            create_signal("critical_threat_3", 1.0, true),
        ];
        let result = engine.evaluate(signals).expect("should succeed");
        // Score would be > 1.0 with boost, but capped at 0.9
        assert!((result.numeric_score - 0.9).abs() < 0.01);
        assert_eq!(result.risk_level, RiskLevel::Critical);
    }

    #[test]
    fn test_create_signal() {
        let engine = ScoringEngine::new(PolicyConfig::default());
        let signal = engine.create_signal(
            SignalSource::Rule,
            "brand_impersonation",
            0.85,
            true,
            Some("host".to_string()),
            "Domain impersonates a known brand",
        );
        assert_eq!(signal.signal_name, "brand_impersonation");
        assert_eq!(signal.confidence, 0.85);
        assert!(signal.is_high_confidence);
        assert_eq!(signal.matched_value, Some("host".to_string()));
    }

    #[test]
    fn test_threshold_boundaries() {
        let config = PolicyConfig::default();
        let thresholds = &config.thresholds;

        assert_eq!(thresholds.score_to_risk_level(0.09), RiskLevel::Safe);
        assert_eq!(thresholds.score_to_risk_level(0.11), RiskLevel::Low);
        assert_eq!(thresholds.score_to_risk_level(0.29), RiskLevel::Low);
        assert_eq!(thresholds.score_to_risk_level(0.31), RiskLevel::Medium);
        assert_eq!(thresholds.score_to_risk_level(0.59), RiskLevel::Medium);
        assert_eq!(thresholds.score_to_risk_level(0.61), RiskLevel::High);
        assert_eq!(thresholds.score_to_risk_level(0.84), RiskLevel::High);
        assert_eq!(thresholds.score_to_risk_level(0.86), RiskLevel::Critical);
    }
}
