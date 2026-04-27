//! Lexical feature extraction.
//!
//! This module extracts features from the textual properties of a normalized URL,
//! including length metrics, path segment analysis, character counts, entropy
//! approximations, and repeated character patterns.

use crate::models::LexicalFeatures;
use pg_url::models::NormalizedUrl;

/// The maximum path segment count before a path is considered excessive.
const EXCESSIVE_PATH_SEGMENT_THRESHOLD: usize = 10;

/// The maximum query string length before it is considered excessive.
const EXCESSIVE_QUERY_LENGTH: usize = 200;

/// Extract lexical features from a normalized URL.
///
/// Analyzes the length, structure, and character composition of the URL.
/// These features help identify unusual or machine-generated URLs that
/// often appear in phishing campaigns.
pub fn extract_lexical_features(url: &NormalizedUrl) -> LexicalFeatures {
    let original = &url.original;
    let host = &url.normalized_host;
    let path = &url.normalized_path;
    let query = url.normalized_query.as_deref().unwrap_or("");

    // Length metrics
    let url_length = original.len();
    let host_length = host.len();
    let path_length = path.len();
    let query_length = if query.is_empty() {
        None
    } else {
        Some(query.len())
    };

    // Path segment analysis
    let path_segments: Vec<&str> = path
        .split('/')
        .filter(|s| !s.is_empty())
        .collect();
    let path_segment_count = path_segments.len();
    let max_path_segment_length = path_segments
        .iter()
        .map(|s| s.len())
        .max()
        .unwrap_or(0);

    // Query parameter count
    let query_param_count = if query.is_empty() {
        0
    } else {
        query.split('&').filter(|s| !s.is_empty()).count()
    };

    // Character counts across the full URL
    let digit_count = original.chars().filter(|c| c.is_ascii_digit()).count();
    let symbol_count = original
        .chars()
        .filter(|c| !c.is_alphanumeric() && !c.is_whitespace() && *c != '/' && *c != ':' && *c != '.')
        .count();

    // Approximate entropy of the path component
    // Uses a simple character frequency-based entropy approximation
    let path_entropy = round_f64(compute_approximate_entropy(path), 6);

    // Repeated character patterns (3+ consecutive same characters)
    let repeated_char_count_host = count_repeated_chars(host);
    let repeated_char_count_path = count_repeated_chars(path);

    // Threshold checks
    let has_excessive_path_segments = path_segment_count > EXCESSIVE_PATH_SEGMENT_THRESHOLD;
    let has_excessive_query = query_length.map_or(false, |l| l > EXCESSIVE_QUERY_LENGTH);

    LexicalFeatures {
        url_length,
        host_length,
        path_length,
        query_length,
        path_segment_count,
        max_path_segment_length,
        query_param_count,
        digit_count,
        symbol_count,
        path_entropy,
        repeated_char_count_host,
        repeated_char_count_path,
        has_excessive_path_segments,
        has_excessive_query,
    }
}

/// Compute an approximate entropy value for a string based on character
/// frequency distribution.
///
/// Uses Shannon entropy formula: H = -Σ(p_i * log2(p_i))
/// where p_i is the probability of character i appearing in the string.
/// This is a simplified deterministic approximation — not cryptographic entropy.
fn compute_approximate_entropy(s: &str) -> f64 {
    if s.is_empty() {
        return 0.0;
    }

    let len = s.len() as f64;
    let mut freq: std::collections::HashMap<char, usize> = std::collections::HashMap::new();

    for c in s.chars() {
        *freq.entry(c).or_insert(0) += 1;
    }

    let entropy: f64 = freq
        .values()
        .map(|&count| {
            let p = count as f64 / len;
            -p * p.log2()
        })
        .sum();

    // Normalize to [0.0, 1.0] range by dividing by log2(alphabet_size)
    let alphabet_size = freq.len() as f64;
    if alphabet_size > 1.0 {
        entropy / alphabet_size.log2()
    } else {
        entropy
    }
}

/// Count occurrences of repeated characters (3+ consecutive same characters).
fn count_repeated_chars(s: &str) -> usize {
    let chars: Vec<char> = s.chars().collect();
    let mut count = 0;
    let mut run_length = 1;

    for i in 1..chars.len() {
        if chars[i] == chars[i - 1] {
            run_length += 1;
            if run_length == 3 {
                count += 1;
            } else if run_length > 3 {
                // For runs longer than 3, each additional char adds one
                count += 1;
            }
        } else {
            run_length = 1;
        }
    }

    count
}

/// Round an f64 to the specified number of decimal places.
/// This ensures deterministic serialization across different compilation targets.
fn round_f64(value: f64, decimals: u32) -> f64 {
    let factor = 10f64.powi(decimals as i32);
    (value * factor).round() / factor
}

#[cfg(test)]
mod tests {
    use super::*;
    use pg_url::normalize_url;

    fn normalize(url: &str) -> NormalizedUrl {
        normalize_url(url).expect("test URL should parse")
    }

    #[test]
    fn test_simple_url_lexical_features() {
        let url = normalize("https://example.com/path/to/page");
        let features = extract_lexical_features(&url);
        // https://example.com/path/to/page = 32 chars (original)
        assert_eq!(features.url_length, 32);
        assert_eq!(features.host_length, 11);
        assert_eq!(features.path_length, 13); // "/path/to/page"
        assert_eq!(features.path_segment_count, 3);
        assert!(features.query_length.is_none());
        assert_eq!(features.query_param_count, 0);
    }

    #[test]
    fn test_url_with_query() {
        let url = normalize("https://example.com/search?q=test&page=1");
        let features = extract_lexical_features(&url);
        assert!(features.query_length.is_some());
        assert!(features.query_param_count >= 2);
        assert!(features.query_length.unwrap() > 0);
    }

    #[test]
    fn test_deep_path() {
        let url = normalize("https://example.com/a/b/c/d/e/f/g/h/i/j/k/l/m/n/o/p");
        let features = extract_lexical_features(&url);
        assert!(features.path_segment_count > 10);
        assert!(features.has_excessive_path_segments);
    }

    #[test]
    fn test_digit_count() {
        let url = normalize("https://ex4mpl3.c0m/path123");
        let features = extract_lexical_features(&url);
        assert!(features.digit_count > 0);
    }

    #[test]
    fn test_repeated_chars() {
        let url = normalize("https://exxxample.com/path///segment");
        let features = extract_lexical_features(&url);
        assert!(features.repeated_char_count_host > 0 || features.repeated_char_count_path > 0);
    }

    #[test]
    fn test_entropy_non_zero() {
        let url = normalize("https://example.com/a7g3k2m9x4");
        let features = extract_lexical_features(&url);
        assert!(features.path_entropy > 0.0);
    }

    #[test]
    fn test_empty_path_entropy() {
        let url = normalize("https://example.com");
        let features = extract_lexical_features(&url);
        // Path might be "/" so entropy could be 0 or very low
        assert!(features.path_entropy >= 0.0);
    }

    #[test]
    fn test_symbol_count() {
        let url = normalize("https://example.com/search?q=hello!world&special=@test");
        let features = extract_lexical_features(&url);
        assert!(features.symbol_count > 0);
    }

    #[test]
    fn test_excessive_query() {
        let long_query = "q=".to_string() + &"a".repeat(250);
        let url_str = format!("https://example.com/search?{}", long_query);
        let url = normalize(&url_str);
        let features = extract_lexical_features(&url);
        assert!(features.has_excessive_query);
    }

    #[test]
    fn test_max_path_segment_length() {
        let url = normalize("https://example.com/short/longsegmentname/path");
        let features = extract_lexical_features(&url);
        assert_eq!(features.max_path_segment_length, "longsegmentname".len());
    }

    #[test]
    fn test_count_repeated_chars_basic() {
        assert_eq!(count_repeated_chars("aaa"), 1);
        assert_eq!(count_repeated_chars("aaaa"), 2);
        assert_eq!(count_repeated_chars("aaabbb"), 2);
        assert_eq!(count_repeated_chars("abc"), 0);
    }
}
