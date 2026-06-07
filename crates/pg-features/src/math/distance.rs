//! Damerau-Levenshtein distance calculation.

/// Computes the Damerau-Levenshtein distance between a target string and a brand string.
///
/// This implementation calls the `strsim` crate's `damerau_levenshtein` function.
pub fn compute_damerau_levenshtein(target: &str, brand: &str) -> usize {
    strsim::damerau_levenshtein(target, brand)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_distance_exact_match() {
        assert_eq!(compute_damerau_levenshtein("paypal", "paypal"), 0);
    }

    #[test]
    fn test_distance_transposition() {
        // transposition: paypla vs paypal -> 1 transposition (cost 1 in Damerau-Levenshtein)
        assert_eq!(compute_damerau_levenshtein("paypla", "paypal"), 1);
    }

    #[test]
    fn test_distance_substitution() {
        assert_eq!(compute_damerau_levenshtein("paypal", "paybal"), 1);
    }
}
