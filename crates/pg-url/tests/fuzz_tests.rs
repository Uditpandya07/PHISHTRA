//! Property-based fuzz tests for the `pg-url` crate.
//!
//! These tests use `proptest` to generate arbitrary input strings and verify
//! that the parser never panics, always returns a `Result` (not a crash),
//! and handles edge cases gracefully.
//!
//! Run with:
//!   cargo test -p pg-url --test fuzz_tests

use pg_url::{normalize_url, parse_url};
use proptest::prelude::*;

/// Strategy that generates arbitrary URL-like strings.
fn arbitrary_url_input() -> impl Strategy<Value = String> {
    // Generate components that can appear in various URL positions
    let scheme = prop_oneof![
        Just("https://"),
        Just("http://"),
        Just("ftp://"),
        Just("file://"),
        Just(""),
    ];

    let host = prop::option::of(prop::string::string_regex("[a-zA-Z0-9\\-._~%]{0,30}").unwrap());

    let port = prop::option::of(prop_oneof![
        Just(":80"),
        Just(":443"),
        Just(":8080"),
        Just(":99999"), // invalid port
        Just(":abc"),   // non-numeric port
        Just(":"),
    ]);

    let path = prop::option::of(
        prop::string::string_regex("[/a-zA-Z0-9\\-._~%!$&'()*+,;=:@]{0,50}").unwrap(),
    );

    let query =
        prop::option::of(prop::string::string_regex("[?&a-zA-Z0-9\\-._~%={}]{0,30}").unwrap());

    let fragment =
        prop::option::of(prop::string::string_regex("[#a-zA-Z0-9\\-._~%]{0,20}").unwrap());

    // Combine into a URL-like string
    (scheme, host, port, path, query, fragment).prop_map(
        |(scheme, host, port, path, query, fragment)| {
            let mut url = String::new();
            url.push_str(&scheme);
            if let Some(h) = host {
                url.push_str(&h);
            }
            if let Some(p) = port {
                url.push_str(&p);
            }
            if let Some(p) = path {
                url.push_str(&p);
            }
            if let Some(q) = query {
                url.push_str(&q);
            }
            if let Some(f) = fragment {
                url.push_str(&f);
            }
            url
        },
    )
}

/// Strategy that generates completely arbitrary byte strings (the worst case).
fn arbitrary_random_string() -> impl Strategy<Value = String> {
    prop::collection::vec(proptest::char::any(), 0..256)
        .prop_map(|chars| chars.into_iter().collect())
}

proptest! {
    /// Fuzz test: `parse_url` must never panic on arbitrary input.
    /// It should always return a `Result` (either Ok or Err).
    #[test]
    fn fuzz_parse_url_never_panics(ref input in arbitrary_random_string()) {
        let result = parse_url(input);
        // We don't care about success or failure, only that we don't panic
        let _ = result;
    }

    /// Fuzz test: `normalize_url` must never panic on arbitrary input.
    #[test]
    fn fuzz_normalize_url_never_panics(ref input in arbitrary_random_string()) {
        let result = normalize_url(input);
        let _ = result;
    }

    /// Property test: URL structure consistency.
    /// For parsable URLs, the scheme must be preserved.
    #[test]
    fn property_parse_url_structural_consistency(
        ref input in arbitrary_url_input()
    ) {
        if let Ok(parsed) = parse_url(input) {
            // If we successfully parsed, scheme must be non-empty
            prop_assert!(!parsed.scheme.is_empty(), "Scheme should not be empty for a successful parse");

            // Path should never be None in a ParsedUrl (defaults to "/" or empty)
            // Just verify it's a string
            prop_assert!(parsed.path.len() <= 2048, "Path should not exceed MAX_PATH_LENGTH");
        }
    }

    /// Property test: normalization determinism.
    /// Normalizing the same URL twice must produce identical results.
    #[test]
    fn property_normalize_deterministic(
        ref input in arbitrary_url_input()
    ) {
        if let Ok(n1) = normalize_url(input) {
            if let Ok(n2) = normalize_url(input) {
                // Same input -> same normalized output
                prop_assert_eq!(n1.normalized_host, n2.normalized_host);
                prop_assert_eq!(n1.scheme, n2.scheme);
                prop_assert_eq!(n1.normalized_path, n2.normalized_path);
                prop_assert_eq!(n1.is_https, n2.is_https);
                prop_assert_eq!(n1.has_credentials, n2.has_credentials);
                prop_assert_eq!(n1.normalized_query, n2.normalized_query);
            }
        }
    }

    /// Property test: normalization never changes the original.
    /// The original input must be preserved in NormalizedUrl.original.
    #[test]
    fn property_normalize_preserves_original(
        ref input in arbitrary_url_input()
    ) {
        if let Ok(normalized) = normalize_url(input) {
            prop_assert_eq!(&normalized.original, input);
        }
    }

    /// Property test: parse and normalize consistency.
    /// For any input, parse_url and normalize_url should agree on the host
    /// (after accounting for trailing-dot stripping in normalization).
    #[test]
    fn property_parse_normalize_host_consistency(
        ref input in arbitrary_url_input()
    ) {
        if let Ok(parsed) = parse_url(input) {
            if let Ok(normalized) = normalize_url(input) {
                // The parsed host, when lowercased and with trailing dot stripped,
                // should match the normalized host (which always strips trailing dots)
                let parsed_host_lower = parsed.host.to_lowercase();
                let parsed_host_trimmed = parsed_host_lower.trim_end_matches('.');
                prop_assert_eq!(
                    parsed_host_trimmed,
                    normalized.normalized_host,
                    "Parsed host (trimmed) and normalized host should match for: {}",
                    input
                );
            }
        }
    }

    /// Fuzz test: input length guard.
    /// URLs over MAX_URL_LENGTH must return Err(TooLong), not panic.
    #[test]
    fn fuzz_long_input_does_not_panic(
        size in 8193..10000usize  // Just above MAX_URL_LENGTH
    ) {
        let input = "https://example.test/".to_string() + &"a".repeat(size);
        let result = parse_url(&input);
        // Should either be TooLong error or some other parse error, but never panic
        prop_assert!(result.is_err(), "Long input must return an error: got Ok for length {}", size);
    }
}
