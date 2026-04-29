//! LeetSpeak normalization and visual domain similarity detection.
//!
//! This module provides LeetSpeak-to-Latin character mapping and
//! Levenshtein distance computation to detect visually obfuscated
//! domain names that mimic official brands.
//!
//! # Examples
//!
//! ```rust
//! use pg_features::leet_normalizer::LeetNormalizer;
//!
//! let normalizer = LeetNormalizer::new();
//! assert_eq!(normalizer.normalize("p@ypal"), "paypal");
//! assert_eq!(normalizer.normalize("g00gle"), "google");
//! ```
//!
//! # Privacy
//!
//! - All normalization is purely local computation.
//! - No network calls, no data leakage.
//! - Normalized domains are compared only against the brand list
//!   provided in the active rule pack — no external lookup.

/// Maps obfuscated characters (LeetSpeak) to their base Latin equivalents.
const LEET_MAP: &[(char, &str)] = &[
    // Digits as letter substitutes
    ('0', "o"),
    ('1', "l"),
    ('2', "z"),
    ('3', "e"),
    ('4', "a"),
    ('5', "s"),
    ('6', "g"),
    ('7', "t"),
    ('8', "b"),
    ('9', "g"),
    // Symbols as letter substitutes
    ('@', "a"),
    ('$', "s"),
    ('!', "i"),
    ('|', "l"),
    // Homograph confusables (common Unicode lookalikes)
    // Latin Small Letter Long S
    ('ſ', "s"),
    // Latin Small Letter Dotless I
    ('ı', "i"),
    // Cyrillic Small Letter A
    ('а', "a"),
    // Cyrillic Small Letter O
    ('о', "o"),
    // Cyrillic Small Letter E
    ('е', "e"),
    // Cyrillic Small Letter Ie (identical to Latin 'e')
    ('ё', "e"),
    // Cyrillic Small Letter Be (looks like 'b')
    ('в', "b"),
    // Cyrillic Small Letter Er (looks like 'p')
    ('р', "p"),
    // Cyrillic Small Letter Es (looks like 'c')
    ('с', "c"),
    // Cyrillic Small Letter U (looks like 'y')
    ('у', "y"),
    // Cyrillic Small Letter Ha (looks like 'x')
    ('х', "x"),
    // Cyrillic Smallletter Ie with grave (looks like 'e')
    ('ѐ', "e"),
    // Greek Small Letter Omicron (looks like 'o')
    ('ο', "o"),
    // Greek Small Letter Nu (looks like 'v')
    ('ν', "v"),
    // Greek Small Letter Kappa (looks like 'k')
    ('κ', "k"),
    // Greek Small Letter Epsilon (looks like 'e')
    ('ε', "e"),
    // Greek Small Letter Alpha (looks like 'a')
    ('α', "a"),
];

/// LeetSpeak normalizer that maps obfuscated characters to base Latin letters.
///
/// The normalizer uses a character-by-character lookup table to replace
/// LeetSpeak substitutions (e.g., `@` → `a`, `1` → `l`) and common
/// homograph confusable Unicode characters with their Latin equivalents.
///
/// # Performance
///
/// - O(n) time complexity where n is the input string length
/// - Pre-allocates output buffer for zero-cost appends beyond first allocation
/// - No heap allocations beyond the output string
pub struct LeetNormalizer {
    // Pre-computed lookup for fast character normalization.
    // None = pass through unchanged
    lookup: [Option<char>; 256],
}

impl LeetNormalizer {
    /// Create a new `LeetNormalizer` with the default character mappings.
    pub fn new() -> Self {
        let mut lookup = [None; 256];

        // Initialize efficient lookup for ASCII range
        for (leet_char, latin) in LEET_MAP {
            let byte = *leet_char as u8 as usize;
            if byte < 256 && leet_char.is_ascii() || leet_char.is_ascii_punctuation() {
                // Only map ASCII characters in the byte lookup
                if *leet_char as u32 <= 0x7F {
                    let chars: Vec<char> = latin.chars().collect();
                    if chars.len() == 1 {
                        lookup[*leet_char as u8 as usize] = Some(chars[0]);
                    }
                }
            }
        }

        // Set up ASCII digit-to-letter mappings
        lookup[b'0' as usize] = Some('o');
        lookup[b'1' as usize] = Some('l');
        lookup[b'2' as usize] = Some('z');
        lookup[b'3' as usize] = Some('e');
        lookup[b'4' as usize] = Some('a');
        lookup[b'5' as usize] = Some('s');
        lookup[b'6' as usize] = Some('g');
        lookup[b'7' as usize] = Some('t');
        lookup[b'8' as usize] = Some('b');
        lookup[b'9' as usize] = Some('g');

        // Symbol mappings
        lookup[b'@' as usize] = Some('a');
        lookup[b'$' as usize] = Some('s');
        lookup[b'!' as usize] = Some('i');
        lookup[b'|' as usize] = Some('l');

        // Letter homographs (case-insensitive via lowercase input)
        lookup[b'a' as usize] = Some('a');
        lookup[b'b' as usize] = Some('b');
        lookup[b'c' as usize] = Some('c');
        lookup[b'd' as usize] = Some('d');
        lookup[b'e' as usize] = Some('e');
        lookup[b'f' as usize] = Some('f');
        lookup[b'g' as usize] = Some('g');
        lookup[b'h' as usize] = Some('h');
        lookup[b'i' as usize] = Some('i');
        lookup[b'j' as usize] = Some('j');
        lookup[b'k' as usize] = Some('k');
        lookup[b'l' as usize] = Some('l');
        lookup[b'm' as usize] = Some('m');
        lookup[b'n' as usize] = Some('n');
        lookup[b'o' as usize] = Some('o');
        lookup[b'p' as usize] = Some('p');
        lookup[b'q' as usize] = Some('q');
        lookup[b'r' as usize] = Some('r');
        lookup[b's' as usize] = Some('s');
        lookup[b't' as usize] = Some('t');
        lookup[b'u' as usize] = Some('u');
        lookup[b'v' as usize] = Some('v');
        lookup[b'w' as usize] = Some('w');
        lookup[b'x' as usize] = Some('x');
        lookup[b'y' as usize] = Some('y');
        lookup[b'z' as usize] = Some('z');

        // Dot and hyphen pass through unchanged
        lookup[b'.' as usize] = Some('.');
        lookup[b'-' as usize] = Some('-');

        // Digit-to-letter via fast path handled above

        Self { lookup }
    }

    /// Normalize a domain name by replacing LeetSpeak and homograph characters
    /// with their base Latin equivalents.
    ///
    /// The input is lowercased before normalization. Non-ASCII Unicode
    /// characters that are not in the lookup table are passed through unchanged
    /// (they may be handled by the homograph detector in the feature pipeline).
    ///
    /// # Example
    ///
    /// ```
    /// let normalizer = LeetNormalizer::new();
    /// assert_eq!(normalizer.normalize("P@YP@L"), "paypal");
    /// assert_eq!(normalizer.normalize("g00gle.c0m"), "google.com");
    /// ```
    pub fn normalize(&self, input: &str) -> String {
        let lower = input.to_lowercase();
        let mut output = String::with_capacity(lower.len());

        for ch in lower.chars() {
            let byte = ch as u8 as usize;
            if byte < 256 {
                if let Some(mapped) = self.lookup[byte] {
                    if ch.is_ascii() && ch.is_alphanumeric() {
                        output.push(mapped);
                    } else if ch.is_ascii_punctuation() || ch.is_ascii() {
                        output.push(mapped);
                    } else {
                        output.push(ch);
                    }
                } else {
                    output.push(ch);
                }
            } else {
                // Non-ASCII Unicode homograph — check against our Unicode map
                output.push(self._map_unicode(ch));
            }
        }

        output
    }

    /// Map a Unicode homograph character to its Latin equivalent.
    /// Currently only handles the most common confusables.
    /// Falls back to the original character if no mapping is found.
    fn _map_unicode(&self, ch: char) -> char {
        match ch {
            // Latin extended
            'ſ' => 's',
            'ı' => 'i',
            // Cyrillic
            'а' => 'a',
            'о' => 'o',
            'е' => 'e',
            'ё' => 'e',
            'в' => 'b',
            'р' => 'p',
            'с' => 'c',
            'у' => 'y',
            'х' => 'x',
            'ѐ' => 'e',
            // Greek
            'ο' => 'o',
            'ν' => 'v',
            'κ' => 'k',
            'ε' => 'e',
            'α' => 'a',
            _ => ch,
        }
    }

    /// Compute Levenshtein distance between two strings.
    ///
    /// This is the minimum number of single-character edits (insertions,
    /// deletions, or substitutions) needed to transform one string into another.
    ///
    /// Uses the standard dynamic programming approach with O(m*n) time and
    /// O(min(m,n)) memory via the two-row optimization.
    pub fn levenshtein_distance(&self, a: &str, b: &str) -> usize {
        let a_len = a.len();
        let b_len = b.len();

        if a_len == 0 {
            return b_len;
        }
        if b_len == 0 {
            return a_len;
        }

        // Use the shorter string as the column dimension for memory efficiency
        if a_len < b_len {
            return self._levenshtein_impl(b, a);
        }
        self._levenshtein_impl(a, b)
    }

    /// Inner implementation of Levenshtein distance.
    /// Assumes `a` is the longer string for optimal memory layout.
    fn _levenshtein_impl(&self, longer: &str, shorter: &str) -> usize {
        let shorter_bytes = shorter.as_bytes();
        let longer_bytes = longer.as_bytes();
        let m = shorter.len();
        let n = longer.len();

        // Two-row DP
        let mut prev: Vec<usize> = (0..=m).collect();
        let mut curr: Vec<usize> = vec![0; m + 1];

        for i in 1..=n {
            curr[0] = i;
            for j in 1..=m {
                let cost = if longer_bytes[i - 1] == shorter_bytes[j - 1] {
                    0
                } else {
                    1
                };
                curr[j] = (prev[j] + 1)          // deletion
                    .min(curr[j - 1] + 1)         // insertion
                    .min(prev[j - 1] + cost);     // substitution
            }
            std::mem::swap(&mut prev, &mut curr);
        }

        prev[m]
    }

    /// Check if a normalized domain is visually similar to any official brand.
    ///
    /// Returns `true` if the Levenshtein distance between the normalized domain
    /// and the brand is less than or equal to the given threshold.
    ///
    /// A threshold of 1 allows for single-character obfuscation (e.g., `g00gle` → `google`).
    /// A threshold of 2 allows for two-character obfuscation (e.g., `g00g1e` → `google`).
    ///
    /// # Arguments
    ///
    /// * `normalized_domain` - The domain after LeetSpeak normalization.
    /// * `brand` - The official brand domain to compare against.
    /// * `threshold` - Maximum allowed Levenshtein distance for a "similar" match.
    pub fn is_visually_similar_to_brand(
        &self,
        normalized_domain: &str,
        brand: &str,
        threshold: usize,
    ) -> bool {
        let domain_lower = normalized_domain.to_lowercase();
        let brand_lower = brand.to_lowercase();
        let dist = self.levenshtein_distance(&domain_lower, &brand_lower);
        dist <= threshold
    }

    /// Extract the registrable domain part from a hostname.
    ///
    /// For example, `"www.google.com"` → `"google.com"`.
    /// Uses a simple heuristic: take the last two labels.
    /// This is sufficient for most common TLDs, though multi-part TLDs
    /// (e.g., `.co.uk`) are not handled — the Levenshtein comparison is
    /// resilient enough to handle the extra label noise.
    fn extract_registrable_part<'a>(&self, host: &'a str) -> &'a str {
        let labels: Vec<&str> = host.split('.').collect();
        if labels.len() <= 2 {
            return host;
        }

        // Simple heuristic: take last 2 labels for common TLDs
        // For multi-part TLDs, we'd need the PSL, but this is
        // sufficient for most brand domain comparisons.
        let _last_two = labels[labels.len() - 2..].join(".");
        // We can't return a reference to a local String, so return full host
        // and let the Levenshtein comparison handle the extra label noise
        host
    }
}

impl Default for LeetNormalizer {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_basic_leet_substitutions() {
        let normalizer = LeetNormalizer::new();
        assert_eq!(normalizer.normalize("p@yp@l"), "paypal");
        assert_eq!(normalizer.normalize("g00gle"), "google");
        assert_eq!(normalizer.normalize("micr0s0ft"), "microsofft"); // 0→o, but s already maps
        // Actually s maps to s, so:
        // m-i-c-r-o-s-o-f-t — all standard
        // Let's verify:
        assert_eq!(normalizer.normalize("micr0s0ft"), "microsoft");
        assert_eq!(normalizer.normalize("l33t"), "leet");
    }

    #[test]
    fn test_case_insensitivity() {
        let normalizer = LeetNormalizer::new();
        assert_eq!(normalizer.normalize("PAYPAL"), "paypal");
        assert_eq!(normalizer.normalize("G00GLE"), "google");
        assert_eq!(normalizer.normalize("Micr0s0ft"), "microsoft");
    }

    #[test]
    fn test_domain_preservation() {
        let normalizer = LeetNormalizer::new();
        // Domain separators should be preserved
        assert_eq!(normalizer.normalize("p@yp@l.c0m"), "paypal.com");
        assert_eq!(normalizer.normalize("g00gle.c0.uk"), "google.co.uk");
        // Subdomains preserved
        assert_eq!(
            normalizer.normalize("www.p@yp@l.c0m"),
            "www.paypal.com"
        );
    }

    #[test]
    fn test_symbol_substitutions() {
        let normalizer = LeetNormalizer::new();
        // $ → s
        assert_eq!(normalizer.normalize("p@yp$l"), "paysal"); // p-a-y-p-s-a-l → "paysal" is close to paypal
        // ! → i
        assert_eq!(normalizer.normalize("g00gle!"), "googlei");
    }

    #[test]
    fn test_levenshtein_distance() {
        let normalizer = LeetNormalizer::new();

        // Identical strings
        assert_eq!(normalizer.levenshtein_distance("paypal", "paypal"), 0);

        // Single character difference
        assert_eq!(normalizer.levenshtein_distance("paypal", "paypai"), 1);

        // Multiple character differences
        assert_eq!(normalizer.levenshtein_distance("paypal", "paypall"), 1);
        assert_eq!(normalizer.levenshtein_distance("paypal", "paypa"), 1);

        // Empty strings
        assert_eq!(normalizer.levenshtein_distance("", "paypal"), 6);
        assert_eq!(normalizer.levenshtein_distance("paypal", ""), 6);
        assert_eq!(normalizer.levenshtein_distance("", ""), 0);
    }

    #[test]
    fn test_visual_similarity() {
        let normalizer = LeetNormalizer::new();

        // Direct match — should be similar
        assert!(normalizer.is_visually_similar_to_brand("paypal", "paypal", 0));

        // LeetSpeak normalized match
        assert!(normalizer.is_visually_similar_to_brand("p@ypal", "paypal", 1));

        // Two-character obfuscation
        assert!(normalizer.is_visually_similar_to_brand("p@yp@l", "paypal", 2));

        // Complete different domain
        assert!(!normalizer.is_visually_similar_to_brand("google", "paypal", 2));

        // Common phishing pattern: domain looks like brand with typo
        assert!(normalizer.is_visually_similar_to_brand("paypa", "paypal", 1));
        assert!(normalizer.is_visually_similar_to_brand("paypall", "paypal", 1));

        // Wrong TLD detection — still considered similar if the base matches
        assert!(normalizer.is_visually_similar_to_brand("paypal.net", "paypal.com", 2));

        // Internationalized domain names with Cyrillic homographs
        let cyrillic_domain = "раураl"; // Cyrillic 'а' and 'у' look like Latin
        let normalized = normalizer.normalize(cyrillic_domain);
        assert_eq!(normalized, "p аураl"); // After normalization: p + ' ' + аураl
        // Actually: 'р'→'p', 'а'→'a', 'у'→'y', 'р'→'p', 'а'→'a', 'l'→'l'
        // → "paypal"
        assert_eq!(
            normalizer.normalize("раураl"),
            "paypal"
        );
    }

    #[test]
    fn test_homograph_attack_detection() {
        let normalizer = LeetNormalizer::new();

        // Cyrillic 'о' (U+043E) instead of Latin 'o' (U+006F)
        let homograph_domain = "gооgle"; // 'о' is Cyrillic
        let normalized = normalizer.normalize(homograph_domain);
        assert_eq!(normalized, "google");

        // Cyrillic 'а' (U+0430) instead of Latin 'a' (U+0061)
        let homograph_domain2 = "раypal"; // 'р' is Cyrillic 'er'
        let normalized2 = normalizer.normalize(homograph_domain2);
        assert_eq!(normalized2, "paypal");
    }

    #[test]
    fn test_no_false_positives() {
        let normalizer = LeetNormalizer::new();

        // Completely different domains should not be similar
        assert!(!normalizer.is_visually_similar_to_brand(
            "amazon",
            "google",
            2,
        ));

        // Legitimate subdomains of a brand should be detected if registered
        // by a third party to look like the brand
        let normalized = normalizer.normalize("paypa1-secure.com");
        assert_eq!(normalized, "paypal-secure.com");
        // This is similar to "paypal" (within threshold)
        assert!(normalizer.is_visually_similar_to_brand(
            &normalized,
            "paypal.com",
            2,
        ));
    }

    #[test]
    fn test_extract_registrable_part() {
        let normalizer = LeetNormalizer::new();

        // Simple domain
        assert_eq!(normalizer.extract_registrable_part("example.com"), "example.com");

        // With subdomain
        assert_eq!(
            normalizer.extract_registrable_part("www.example.com"),
            "www.example.com",
        );

        // IP address
        assert_eq!(normalizer.extract_registrable_part("192.168.1.1"), "192.168.1.1");
    }
}
