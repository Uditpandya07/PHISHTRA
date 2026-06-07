//! DOM Visual Intent Hash similarity analysis.
//!
//! Evaluates the structural similarity of the DOM tree layout (e.g. `<form><input><button>`)
//! against known phishing page layouts, ignoring all innerText to remain content-agnostic.

/// Computes the structural similarity score between an incoming DOM layout hash
/// and a target/reference DOM layout hash.
///
/// Under the hood, this computes the Damerau-Levenshtein distance between the two strings
/// and normalizes it to a similarity score between 0.0 (completely different) and 1.0 (identical).
pub fn compute_dom_similarity(incoming: &str, target: &str) -> f64 {
    if incoming.is_empty() && target.is_empty() {
        return 1.0;
    }

    let max_len = std::cmp::max(incoming.len(), target.len());
    if max_len == 0 {
        return 0.0;
    }

    let distance = strsim::damerau_levenshtein(incoming, target);
    
    // Calculate normalized similarity: 1.0 - (distance / max_len)
    let similarity = 1.0 - (distance as f64 / max_len as f64);
    similarity.max(0.0)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_identical_dom() {
        let incoming = "<form><input><input><button>";
        let target = "<form><input><input><button>";
        assert_eq!(compute_dom_similarity(incoming, target), 1.0);
    }

    #[test]
    fn test_empty_doms() {
        assert_eq!(compute_dom_similarity("", ""), 1.0);
        assert_eq!(compute_dom_similarity("<form>", ""), 0.0);
    }

    #[test]
    fn test_slight_difference() {
        // One input tag removed.
        // incoming: 21 chars, target: 28 chars. Max len = 28.
        // edit distance = 7 (deletion of "<input>")
        // similarity = 1.0 - 7/28 = 0.75
        let incoming = "<form><input><button>";
        let target = "<form><input><input><button>";
        let score = compute_dom_similarity(incoming, target);
        assert!((score - 0.75).abs() < 1e-9);
    }

    #[test]
    fn test_completely_different() {
        let incoming = "<div><span><p></p></span></div>";
        let target = "<form><input><button></form>";
        let score = compute_dom_similarity(incoming, target);
        assert!(score < 0.3);
    }
}
