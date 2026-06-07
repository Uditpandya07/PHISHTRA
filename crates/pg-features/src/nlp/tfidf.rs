//! Offline TF-IDF based NLP Delivery Context.
//!
//! Evaluates the presence and frequency of urgency/financial keywords in text
//! (e.g. URL paths or query params) against pre-compiled static term weights.

use std::collections::HashMap;
use std::sync::LazyLock;

/// Pre-compiled static weights for financial and urgency terms.
/// These weights act as the Inverse Document Frequency (IDF) equivalent or domain-specific weights.
pub static URGENCY_WEIGHTS: LazyLock<HashMap<&'static str, f64>> = LazyLock::new(|| {
    let mut m = HashMap::new();
    m.insert("login", 1.5);
    m.insert("signin", 1.5);
    m.insert("verify", 2.0);
    m.insert("verification", 2.0);
    m.insert("confirm", 1.8);
    m.insert("update", 1.2);
    m.insert("upgrade", 1.2);
    m.insert("password", 2.5);
    m.insert("credential", 2.5);
    m.insert("credentials", 2.5);
    m.insert("bank", 2.0);
    m.insert("paypal", 2.5);
    m.insert("secure", 1.1);
    m.insert("security", 1.2);
    m.insert("token", 1.8);
    m.insert("session", 1.5);
    m.insert("transfer", 2.2);
    m.insert("alert", 1.6);
    m.insert("support", 1.0);
    m.insert("billing", 1.7);
    m.insert("invoice", 1.8);
    m.insert("account", 1.4);
    m.insert("wallet", 2.2);
    m.insert("crypto", 2.0);
    m.insert("urgent", 2.5);
    m.insert("immediate", 2.5);
    m.insert("action", 1.3);
    m.insert("required", 1.3);
    m.insert("suspended", 2.4);
    m.insert("locked", 2.4);
    m.insert("unusual", 1.8);
    m.insert("activity", 1.4);
    m
});

/// Computes an offline TF-IDF style urgency score for the given text.
///
/// Steps:
/// 1. Tokenizes the input text by splitting on non-alphanumeric characters.
/// 2. Calculates the Term Frequency (TF) for each token: `count / total_tokens`.
/// 3. Multiplies TF by the static term weight (acting as IDF).
/// 4. Sums the scores for all matched tokens.
pub fn calculate_urgency_score(text: &str) -> f64 {
    if text.is_empty() {
        return 0.0;
    }

    let tokens: Vec<String> = text
        .split(|c: char| !c.is_alphanumeric())
        .map(|s| s.to_lowercase())
        .filter(|s| !s.is_empty())
        .collect();

    let total_tokens = tokens.len();
    if total_tokens == 0 {
        return 0.0;
    }

    // Term Frequency (TF) counts
    let mut tf_counts: HashMap<String, usize> = HashMap::new();
    for token in &tokens {
        *tf_counts.entry(token.clone()).or_insert(0) += 1;
    }

    let mut score = 0.0;
    for (token, count) in tf_counts {
        if let Some(&weight) = URGENCY_WEIGHTS.get(token.as_str()) {
            let tf = count as f64 / total_tokens as f64;
            score += tf * weight;
        }
    }

    score
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_empty_text() {
        assert_eq!(calculate_urgency_score(""), 0.0);
    }

    #[test]
    fn test_no_urgency_words() {
        assert_eq!(calculate_urgency_score("hello world random site"), 0.0);
    }

    #[test]
    fn test_single_urgency_word() {
        // "login" weight is 1.5. Text has 1 token, so TF is 1.0. Score = 1.0 * 1.5 = 1.5
        assert_eq!(calculate_urgency_score("login"), 1.5);
    }

    #[test]
    fn test_mixed_text() {
        // "verify" weight is 2.0. "account" weight is 1.4. "now" weight is 0.
        // Tokens: ["verify", "your", "account", "now"] (4 tokens)
        // TF for verify = 0.25, account = 0.25
        // Score = (0.25 * 2.0) + (0.25 * 1.4) = 0.5 + 0.35 = 0.85
        let score = calculate_urgency_score("verify your account now");
        assert!((score - 0.85).abs() < 1e-9);
    }
}
