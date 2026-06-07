//! Shannon Entropy calculation for input strings.

/// Calculates the Shannon entropy of a given string.
///
/// Shannon entropy measures the amount of information or uncertainty in a message.
/// Formula: H = -Σ(p_i * log2(p_i))
/// where p_i is the probability of a character appearing in the string.
pub fn calculate_entropy(url: &str) -> f64 {
    if url.is_empty() {
        return 0.0;
    }

    let len = url.len() as f64;
    let mut freq = std::collections::HashMap::new();

    for c in url.chars() {
        *freq.entry(c).or_insert(0) += 1;
    }

    let mut entropy = 0.0;
    for &count in freq.values() {
        let p = count as f64 / len;
        entropy -= p * p.log2();
    }

    entropy
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_empty_string() {
        assert_eq!(calculate_entropy(""), 0.0);
    }

    #[test]
    fn test_single_character() {
        assert_eq!(calculate_entropy("aaaaa"), 0.0);
    }

    #[test]
    fn test_uniform_distribution() {
        // "abcd" has 4 unique characters, each probability is 0.25
        // H = -4 * (0.25 * log2(0.25)) = -4 * (0.25 * -2) = 2.0
        assert_eq!(calculate_entropy("abcd"), 2.0);
    }
}
