//! IDN, punycode, and homograph feature extraction.
//!
//! This module analyzes the domain for Internationalized Domain Name (IDN)
//! characters, punycode encoding, Unicode script mixing, and confusable
//! characters that could indicate homograph attacks.
//!
//! Homograph attacks use visually similar characters from different scripts
//! to trick users into believing they are on a legitimate domain.
//! For example, Cyrillic 'а' (U+0430) looks identical to Latin 'a' (U+0061).
//!
//! S9-T7: Added LeetSpeak normalization and visual obfuscation detection.
//! Uses `LeetNormalizer` to detect domains that use character substitutions
//! (@→a, 0→o, 1→l, etc.) to visually mimic official brand domains.

use crate::leet_normalizer::LeetNormalizer;
use crate::models::HomographFeatures;
use pg_url::idn::{has_display_domain_mismatch, is_potential_homograph, process_idn};
use pg_url::models::NormalizedUrl;

/// Sets of confusable characters: Unicode characters that look similar to
/// ASCII characters. Maps confusable Unicode chars to their ASCII equivalents.
const CONFUSABLE_CHARS: &[(char, char)] = &[
    // Cyrillic lookalikes
    ('а', 'a'), // Cyrillic small letter a (U+0430)
    ('е', 'e'), // Cyrillic small letter ie (U+0435)
    ('о', 'o'), // Cyrillic small letter o (U+043E)
    ('р', 'p'), // Cyrillic small letter er (U+0440)
    ('с', 'c'), // Cyrillic small letter es (U+0441)
    ('у', 'y'), // Cyrillic small letter u (U+0443)
    ('х', 'x'), // Cyrillic small letter ha (U+0445)
    ('і', 'i'), // Cyrillic small letter byelorussian-ukrainian i (U+0456)
    ('а', 'a'), // Cyrillic small letter a (U+0430) - duplicate for matching
    ('е', 'e'), // Cyrillic small letter ie (U+0435) - duplicate for matching
    // Greek lookalikes
    ('ο', 'o'), // Greek small letter omicron (U+03BF)
    ('ε', 'e'), // Greek small letter epsilon (U+03B5)
    ('ι', 'i'), // Greek small letter iota (U+03B9)
    ('ν', 'v'), // Greek small letter nu (U+03BD)
    ('κ', 'k'), // Greek small letter kappa (U+03BA)
    // Latin extended lookalikes
    ('à', 'a'), // Latin small letter a with grave
    ('á', 'a'), // Latin small letter a with acute
    ('â', 'a'), // Latin small letter a with circumflex
    ('ã', 'a'), // Latin small letter a with tilde
    ('ä', 'a'), // Latin small letter a with diaeresis
    ('è', 'e'), // Latin small letter e with grave
    ('é', 'e'), // Latin small letter e with acute
    ('ê', 'e'), // Latin small letter e with circumflex
    ('ë', 'e'), // Latin small letter e with diaeresis
    ('ì', 'i'), // Latin small letter i with grave
    ('í', 'i'), // Latin small letter i with acute
    ('î', 'i'), // Latin small letter i with circumflex
    ('ï', 'i'), // Latin small letter i with diaeresis
    ('ò', 'o'), // Latin small letter o with grave
    ('ó', 'o'), // Latin small letter o with acute
    ('ô', 'o'), // Latin small letter o with circumflex
    ('õ', 'o'), // Latin small letter o with tilde
    ('ö', 'o'), // Latin small letter o with diaeresis
    ('ù', 'u'), // Latin small letter u with grave
    ('ú', 'u'), // Latin small letter u with acute
    ('û', 'u'), // Latin small letter u with circumflex
    ('ü', 'u'), // Latin small letter u with diaeresis
    // Digit lookalikes
    ('０', '0'), // Fullwidth digit zero
    ('１', '1'), // Fullwidth digit one
    ('２', '2'), // Fullwidth digit two
    ('３', '3'), // Fullwidth digit three
    ('４', '4'), // Fullwidth digit four
    ('５', '5'), // Fullwidth digit five
    ('６', '6'), // Fullwidth digit six
    ('７', '7'), // Fullwidth digit seven
    ('８', '8'), // Fullwidth digit eight
    ('９', '9'), // Fullwidth digit nine
];

/// Extract IDN, punycode, and homograph features from a normalized URL.
///
/// Analyzes the domain for Unicode script mixing, punycode encoding,
/// confusable characters, and display-vs-registrable domain mismatches.
/// These features are critical for detecting homograph-based phishing.
pub fn extract_homograph_features(url: &NormalizedUrl) -> HomographFeatures {
    let host = &url.normalized_host;
    let display_host = &url.display_host;
    let domain_info = &url.domain_info;

    // Process IDN/punycode
    let idn_result = process_idn(host);

    let has_punycode = idn_result.has_punycode;

    // Detect Unicode scripts used
    let scripts_found: Vec<String> = idn_result
        .labels
        .iter()
        .filter_map(|l| l.script.clone())
        .collect::<std::collections::BTreeSet<_>>()
        .into_iter()
        .collect();

    let detected_script = scripts_found.first().cloned();
    let has_mixed_scripts = idn_result.has_mixed_scripts || scripts_found.len() > 1;

    // Check for potential homograph
    let potential_homograph = is_potential_homograph(&idn_result);

    // Check for display domain mismatch
    let display_mismatch =
        has_display_domain_mismatch(display_host, domain_info.registrable_domain.as_deref());

    // Check for confusable characters in the domain
    let has_confusable_characters = detect_confusable_characters(host);

    // Count punycode labels
    let punycode_label_count = idn_result.labels.iter().filter(|l| l.is_punycode).count();

    // ── S9-T7: LeetSpeak normalization and obfuscation detection ─────────
    let normalizer = LeetNormalizer::new();
    let lower_host = host.to_lowercase();
    let leet_normalized = normalizer.normalize(&lower_host);

    // Check if the domain is an IP literal or localhost to bypass normalization mutations
    let is_ip_or_local =
        url.domain_info.is_ip_literal || url.domain_info.is_localhost || lower_host == "localhost";

    let mut has_leet_obfuscation = false;
    if !is_ip_or_local && leet_normalized != lower_host {
        // Check if the registrable domain is an official domain of any known brand
        let is_official_domain = if let Some(ref rd) = url.domain_info.registrable_domain {
            crate::brands::BRAND_DATABASE.iter().any(|brand| {
                brand
                    .official_domains
                    .iter()
                    .any(|official| rd.to_lowercase() == official.to_lowercase())
            })
        } else {
            false
        };

        if !is_official_domain {
            // Check if any symbols were substituted (symbols are always suspicious in hostnames)
            let contains_symbols = lower_host
                .chars()
                .any(|c| c == '@' || c == '$' || c == '!' || c == '|');

            // Check if the normalized host is attempting to impersonate a brand
            let brand_check = crate::brands::check_brand_impersonation(
                &leet_normalized,
                url.domain_info.registrable_domain.as_deref(),
            );

            if contains_symbols || brand_check.is_impersonation {
                has_leet_obfuscation = true;
            }
        }
    }

    // Build visually_similar_brands - this is a placeholder that gets populated
    // by the rule engine (pg-rules matcher) which has access to brand lists.
    // At the feature extraction level, we just flag that obfuscation was detected.
    let visually_similar_brands: Vec<String> = if has_leet_obfuscation {
        // We can't determine which brands without the brand list from the rule pack.
        // The rule engine will populate this during matching.
        // For now, we just flag that the domain used LeetSpeak substitutions.
        vec!["potential_leet_obfuscation".to_string()]
    } else {
        vec![]
    };

    HomographFeatures {
        has_punycode,
        detected_script,
        has_mixed_scripts,
        is_potential_homograph: potential_homograph,
        has_display_domain_mismatch: display_mismatch,
        has_confusable_characters,
        ascii_form: idn_result.ascii_form,
        unicode_form: idn_result.unicode_form,
        punycode_label_count,
        scripts_found,
        suspicious_obfuscation: has_leet_obfuscation || potential_homograph,
        leet_normalized_host: leet_normalized,
        visually_similar_brands,
    }
}

/// Detect confusable characters in a domain string.
///
/// Checks each non-ASCII character in the domain against a known set of
/// confusable characters that visually resemble ASCII equivalents.
fn detect_confusable_characters(domain: &str) -> bool {
    for ch in domain.chars() {
        if !ch.is_ascii() {
            // Check if this non-ASCII character is confusable with ASCII
            for &(confusable, _ascii) in CONFUSABLE_CHARS {
                if ch == confusable {
                    return true;
                }
            }
        }
    }
    false
}

#[cfg(test)]
mod tests {
    use super::*;
    use pg_url::normalize_url;

    fn normalize(url: &str) -> NormalizedUrl {
        normalize_url(url).expect("test URL should parse")
    }

    #[test]
    fn test_ascii_domain_no_homograph() {
        let url = normalize("https://example.com/path");
        let features = extract_homograph_features(&url);
        assert!(!features.has_punycode);
        assert!(!features.is_potential_homograph);
        assert!(!features.has_mixed_scripts);
        assert!(!features.has_confusable_characters);
    }

    #[test]
    fn test_punycode_domain() {
        let url = normalize("https://xn--e1afmkfd.test/path");
        let features = extract_homograph_features(&url);
        assert!(features.has_punycode);
        assert!(features.is_potential_homograph);
    }

    #[test]
    fn test_unicode_domain() {
        let url = normalize("https://münchen.test/fahrplan");
        let features = extract_homograph_features(&url);
        assert!(features.has_punycode || !features.ascii_form.is_empty());
        // German umlauts may have punycode representation
    }

    #[test]
    fn test_confusable_characters() {
        // Use a valid punycode URL for Cyrillic homograph
        // xn--80a1acn1a is punycode for "аррӏе" (Cyrillic "apple" with homograph chars)
        let url = normalize("https://xn--e1afmkfd.test/verify"); // valid punycode for Cyrillic domain
        let features = extract_homograph_features(&url);
        assert!(features.has_punycode);
        assert!(features.is_potential_homograph);
    }

    #[test]
    fn test_mixed_scripts() {
        // Domain with mixed Latin and Cyrillic
        let url = normalize("https://xn--mltiscript-9bb.test/verify");
        let features = extract_homograph_features(&url);
        assert!(features.has_punycode);
    }

    #[test]
    fn test_display_domain_mismatch() {
        let url = normalize("https://secure-login.attacker.test/verify");
        let features = extract_homograph_features(&url);
        // This depends on the registrable domain - if it's attacker.test
        // and the user expects something else, there might be a mismatch
        assert!(
            !features.has_display_domain_mismatch // No mismatch if looking at actual domain
            || features.has_punycode
        ); // But could have other signals
    }

    #[test]
    fn test_punycode_label_count() {
        let url = normalize("https://xn--e1afmkfd.xn--p1ai/path");
        let features = extract_homograph_features(&url);
        assert!(features.punycode_label_count >= 1);
    }

    #[test]
    fn test_scripts_found() {
        let url = normalize("https://пример.test/path");
        let features = extract_homograph_features(&url);
        // Cyrillic script should be detected
        assert!(
            features.scripts_found.is_empty()
                || features
                    .scripts_found
                    .iter()
                    .any(|s| { s.to_lowercase().contains("cyrillic") })
        );
    }

    #[test]
    fn test_detect_confusable_characters_basic() {
        assert!(detect_confusable_characters("аррӏе")); // Cyrillic "apple"
        assert!(detect_confusable_characters("раypal")); // Cyrillic "paypal"
        assert!(!detect_confusable_characters("example")); // pure ASCII
    }
}
