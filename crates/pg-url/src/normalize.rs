//! URL normalization for the `pg-url` crate.
//!
//! This module provides canonical URL normalization that converts URLs
//! into a deterministic, security-relevant form. Normalization includes:
//!
//! - Lowercasing the scheme and host
//! - Removing default ports
//! - Sorting query parameters by key
//! - Safe percent-decoding for canonical matching
//! - Stripping fragments from security evaluation
//! - Trailing-dot removal from domains

use crate::domain::extract_domain_info;
use crate::errors::UrlParseError;
use crate::models::{NormalizedUrl, ParsedUrl};
use crate::parser::parse_url;
use std::collections::BTreeMap;

/// Normalize a raw URL string into a `NormalizedUrl`.
///
/// This is the primary normalization entry point. It parses the input URL
/// then applies all normalization rules for deterministic output.
///
/// # Errors
///
/// Delegates to `parse_url` for parsing errors.
pub fn normalize_url(input: &str) -> Result<NormalizedUrl, UrlParseError> {
    let parsed = parse_url(input)?;
    normalize_parsed(&parsed)
}

/// Normalize an already-parsed URL into a `NormalizedUrl`.
///
/// Applies normalization rules to an existing `ParsedUrl`, avoiding a
/// redundant parse step when the caller already has a `ParsedUrl`.
pub fn normalize_parsed(parsed: &ParsedUrl) -> Result<NormalizedUrl, UrlParseError> {
    let scheme = parsed.scheme.to_lowercase();

    // Normalize host to lowercase and handle IDN
    let (normalized_host, unicode_host) = normalize_host(&parsed.host);

    // Normalize port: remove default ports
    let port = normalize_port(&scheme, parsed.port);

    // Percent-decode path for canonical matching while preserving original
    let normalized_path = safe_percent_decode_path(&parsed.path);

    // Normalize query: sort query pairs by key
    let (normalized_query, query_pairs) = normalize_query(&parsed.query_pairs);

    // Extract domain information
    let domain_info = extract_domain_info(&normalized_host);

    Ok(NormalizedUrl {
        original: parsed.original.clone(),
        scheme: scheme.clone(),
        normalized_host: normalized_host.clone(),
        display_host: unicode_host.clone().unwrap_or_else(|| normalized_host.clone()),
        port,
        normalized_path: normalized_path.clone(),
        original_path: parsed.path.clone(),
        normalized_query,
        original_query: parsed.query.clone(),
        query_pairs,
        fragment: parsed.fragment.clone(),
        domain_info,
        is_https: scheme == "https",
        has_credentials: parsed.has_password || parsed.username.is_some(),
        unicode_host,
    })
}

/// Normalize a host string: lowercase, trailing-dot removal.
fn normalize_host(host: &str) -> (String, Option<String>) {
    let host = host.trim_end_matches('.');

    // Try IDN decoding for display purposes
    let unicode_form = try_decode_idn(host);

    // Normalize to lowercase ASCII form
    let ascii_form = if host.starts_with('[') && host.ends_with(']') {
        // IP literal - preserve as-is
        host.to_lowercase()
    } else {
        host.to_lowercase()
    };

    (ascii_form, unicode_form)
}

/// Attempt to decode an IDN host to its Unicode form for display.
fn try_decode_idn(host: &str) -> Option<String> {
    if !host.contains("xn--") {
        return None;
    }

    idna::domain_to_unicode(host).1.ok().map(|_| idna::domain_to_unicode(host).0)
}

/// Normalize port: return `None` for default ports (80, 443).
fn normalize_port(scheme: &str, port: Option<u16>) -> Option<u16> {
    match (scheme, port) {
        ("http", Some(80)) | ("https", Some(443)) => None,
        _ => port,
    }
}

/// Safe percent-decoding for canonical path matching.
///
/// Decodes percent-encoded characters that are safe to decode
/// (reserved characters). Preserves percent-encoding for characters
/// that would change semantics (e.g., '/' as %2F).
fn safe_percent_decode_path(path: &str) -> String {
    let mut result = String::with_capacity(path.len());
    let bytes = path.as_bytes();
    let mut i = 0;

    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            let hi = hex_val(bytes[i + 1]);
            let lo = hex_val(bytes[i + 2]);

            if let (Some(hi), Some(lo)) = (hi, lo) {
                let decoded = (hi << 4) | lo;

                // Only decode safe characters that are not URL delimiters
                // Safe: unreserved characters (RFC 3986)
                // Unsafe to decode: reserved gen-delims like /, ?, #, [, ], @
                //   and sub-delims like !, $, &, ', (, ), *, +, ,, ;, =
                match decoded {
                    b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' |
                    b'-' | b'.' | b'_' | b'~' | b' ' => {
                        result.push(decoded as char);
                        i += 3;
                        continue;
                    }
                    _ => {
                        // Keep percent-encoding for everything else
                        result.push('%');
                        result.push(bytes[i + 1] as char);
                        result.push(bytes[i + 2] as char);
                        i += 3;
                        continue;
                    }
                }
            }
        }
        result.push(bytes[i] as char);
        i += 1;
    }

    result
}

/// Normalize query: sort query parameter key-value pairs by key (stable).
fn normalize_query(
    pairs: &[(String, Option<String>)],
) -> (Option<String>, Vec<(String, Option<String>)>) {
    if pairs.is_empty() {
        return (None, vec![]);
    }

    // Use BTreeMap for deterministic key ordering
    let mut sorted: BTreeMap<String, Vec<Option<String>>> = BTreeMap::new();
    for (key, value) in pairs {
        sorted
            .entry(key.clone())
            .or_default()
            .push(value.clone());
    }

    let normalized_pairs: Vec<(String, Option<String>)> = sorted
        .into_iter()
        .flat_map(|(key, values)| {
            values.into_iter().map(move |v| (key.clone(), v))
        })
        .collect();

    let query_string = normalized_pairs
        .iter()
        .map(|(k, v)| match v {
            Some(val) => format!("{}={}", k, val),
            None => k.clone(),
        })
        .collect::<Vec<_>>()
        .join("&");

    (Some(query_string), normalized_pairs)
}

fn hex_val(c: u8) -> Option<u8> {
    match c {
        b'0'..=b'9' => Some(c - b'0'),
        b'A'..=b'F' => Some(c - b'A' + 10),
        b'a'..=b'f' => Some(c - b'a' + 10),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_normalize_simple_https() {
        let result = normalize_url("https://Example.COM/Path").unwrap();
        assert_eq!(result.scheme, "https");
        assert_eq!(result.normalized_host, "example.com");
        assert_eq!(result.normalized_path, "/Path"); // Case-sensitive path
    }

    #[test]
    fn test_normalize_default_port_https() {
        let result = normalize_url("https://example.test:443/path").unwrap();
        assert_eq!(result.scheme, "https");
        assert_eq!(result.normalized_host, "example.test");
        assert_eq!(result.port, None); // Default port stripped
    }

    #[test]
    fn test_normalize_default_port_http() {
        let result = normalize_url("http://example.test:80/path").unwrap();
        assert_eq!(result.scheme, "http");
        assert_eq!(result.port, None); // Default port stripped
    }

    #[test]
    fn test_normalize_non_default_port() {
        let result = normalize_url("http://example.test:8080/path").unwrap();
        assert_eq!(result.port, Some(8080)); // Non-default port retained
    }

    #[test]
    fn test_normalize_query_sorted() {
        let result = normalize_url("https://example.test/page?b=2&a=1&c=3").unwrap();
        let sorted = result.normalized_query.unwrap();
        // Keys should be sorted: a, b, c
        assert_eq!(sorted, "a=1&b=2&c=3");
    }

    #[test]
    fn test_normalize_trailing_dot() {
        let result = normalize_url("https://example.com./path").unwrap();
        assert_eq!(result.normalized_host, "example.com"); // Trailing dot removed
    }

    #[test]
    fn test_normalize_fragment_stripped_from_security() {
        let result = normalize_url("https://example.test/page#fragment").unwrap();
        assert_eq!(result.fragment, Some("fragment".to_string()));
    }

    #[test]
    fn test_normalize_credentials() {
        let result = normalize_url("https://user:pass@example.test/login").unwrap();
        assert!(result.has_credentials);
    }

    #[test]
    fn test_normalize_https_flag() {
        let https = normalize_url("https://example.test/").unwrap();
        assert!(https.is_https);

        let http = normalize_url("http://example.test/").unwrap();
        assert!(!http.is_https);
    }

    #[test]
    fn test_normalize_host_lowercase() {
        let result = normalize_url("HTTP://EXAMPLE.TEST/Path").unwrap();
        assert_eq!(result.scheme, "http");
        assert_eq!(result.normalized_host, "example.test");
    }

    #[test]
    fn test_safe_percent_decode() {
        let decoded = safe_percent_decode_path("/path%20with%20spaces");
        assert_eq!(decoded, "/path with spaces"); // %20 decodes to space

        let preserved = safe_percent_decode_path("/path%2Fsubpath");
        assert_eq!(preserved, "/path%2Fsubpath"); // %2F is '/' which is NOT decoded

        let mixed = safe_percent_decode_path("/%68ello");
        assert_eq!(mixed, "/hello"); // %68 decodes to 'h'
    }

    #[test]
    fn test_normalize_empty_query() {
        let result = normalize_url("https://example.test/page").unwrap();
        assert!(result.normalized_query.is_none());
        assert!(result.original_query.is_none());
    }
}
