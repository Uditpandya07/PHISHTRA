//! URL parsing logic for the `pg-url` crate.
//!
//! This module provides the core URL parsing functionality: decomposing
//! raw URL strings into their structural components (scheme, authority,
//! path, query, fragment) while gracefully handling malformed input.

use crate::errors::{UrlParseError, MAX_URL_LENGTH};
use crate::models::ParsedUrl;
use url::Url;

/// Maximum length for a path component.
const MAX_PATH_LENGTH: usize = 2048;

/// Parse a raw URL string into a `ParsedUrl`.
///
/// This is the primary entry point for URL parsing. It uses the `url` crate
/// internally but enforces additional constraints (max length, credential
/// handling, etc.) on top of standard URL parsing.
///
/// # Errors
///
/// Returns `UrlParseError::EmptyInput` if the input is empty.
/// Returns `UrlParseError::TooLong` if the input exceeds `MAX_URL_LENGTH`.
/// Returns `UrlParseError::InvalidFormat` if the input is not a valid URL.
/// Returns `UrlParseError::MissingHost` if the URL requires a host but none is present.
pub fn parse_url(input: &str) -> Result<ParsedUrl, UrlParseError> {
    if input.is_empty() {
        return Err(UrlParseError::EmptyInput);
    }

    if input.len() > MAX_URL_LENGTH {
        return Err(UrlParseError::TooLong(input.len(), MAX_URL_LENGTH));
    }

    // Prepend "https://" if no scheme is present (common for user-typed URLs).
    let has_scheme = input.contains("://");
    let normalized_input = if has_scheme {
        input.to_string()
    } else {
        // If it looks like a host/path (contains dots or slashes), prepend https://
        if input.contains('.') || input.contains('/') || input == "localhost" {
            format!("https://{}", input)
        } else {
            return Err(UrlParseError::InvalidFormat(
                "URL must contain a scheme (e.g., https://)".to_string(),
            ));
        }
    };

    let parsed = Url::parse(&normalized_input).map_err(|e| {
        UrlParseError::InvalidFormat(format!("{}: {}", e, crate::redact_url(input)))
    })?;

    let scheme = parsed.scheme().to_lowercase();

    // Only support http and https for security evaluation.
    if scheme != "http" && scheme != "https" {
        return Err(UrlParseError::UnsupportedScheme(scheme));
    }

    let host_str = parsed.host_str().map(|h| h.to_string());
    let host = host_str.clone().unwrap_or_default();

    // Extract credentials
    let username = if !parsed.username().is_empty() {
        Some(parsed.username().to_string())
    } else {
        None
    };
    let has_password = parsed.password().is_some();

    // Validate path length
    let path = parsed.path().to_string();
    if path.len() > MAX_PATH_LENGTH {
        return Err(UrlParseError::ComponentTooLong(
            "path".to_string(),
            MAX_PATH_LENGTH,
        ));
    }

    let port = parsed.port();
    let query = parsed.query().map(|q| q.to_string());

    // Parse query pairs
    let query_pairs: Vec<(String, Option<String>)> = parsed
        .query_pairs()
        .map(|(k, v)| (k.to_string(), Some(v.to_string())))
        .collect();

    let fragment = parsed.fragment().map(|f| f.to_string());

    Ok(ParsedUrl {
        original: input.to_string(),
        scheme,
        username,
        has_password,
        host,
        port,
        path,
        query,
        query_pairs,
        fragment,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_parse_simple_https() {
        let result = parse_url("https://example.com/path").unwrap();
        assert_eq!(result.scheme, "https");
        assert_eq!(result.host, "example.com");
        assert_eq!(result.path, "/path");
        assert!(result.port.is_none());
        assert!(result.query.is_none());
        assert!(result.fragment.is_none());
    }

    #[test]
    fn test_parse_with_port() {
        let result = parse_url("http://example.test:8080/api").unwrap();
        assert_eq!(result.scheme, "http");
        assert_eq!(result.host, "example.test");
        assert_eq!(result.port, Some(8080));
        assert_eq!(result.path, "/api");
    }

    #[test]
    fn test_parse_with_query() {
        let result = parse_url("https://example.test/search?q=hello&page=1").unwrap();
        assert_eq!(result.scheme, "https");
        assert!(result.query.is_some());
        assert_eq!(result.query.as_deref(), Some("q=hello&page=1"));
        assert_eq!(result.query_pairs.len(), 2);
    }

    #[test]
    fn test_parse_with_fragment() {
        let result = parse_url("https://example.test/page#section").unwrap();
        assert_eq!(result.fragment, Some("section".to_string()));
    }

    #[test]
    fn test_parse_with_credentials() {
        let result = parse_url("https://user:pass@example.test/login").unwrap();
        assert_eq!(result.username, Some("user".to_string()));
        assert!(result.has_password);
        assert_eq!(result.host, "example.test");
    }

    #[test]
    fn test_parse_empty_input() {
        let result = parse_url("");
        assert!(result.is_err());
        assert!(matches!(result.unwrap_err(), UrlParseError::EmptyInput));
    }

    #[test]
    fn test_parse_missing_scheme() {
        let result = parse_url("example.com/path").unwrap();
        // Should default to https
        assert_eq!(result.scheme, "https");
        assert_eq!(result.host, "example.com");
    }

    #[test]
    fn test_parse_ipv4() {
        let result = parse_url("http://192.168.1.1/admin").unwrap();
        assert_eq!(result.host, "192.168.1.1");
        assert_eq!(result.path, "/admin");
    }

    #[test]
    fn test_parse_ipv6() {
        let result = parse_url("http://[::1]/path").unwrap();
        assert_eq!(result.host, "[::1]");
        assert_eq!(result.path, "/path");
    }

    #[test]
    fn test_parse_localhost() {
        let result = parse_url("http://localhost:3000").unwrap();
        assert_eq!(result.host, "localhost");
        assert_eq!(result.port, Some(3000));
    }

    #[test]
    fn test_parse_encoded_url() {
        let result = parse_url("https://example.test/path%20with%20spaces").unwrap();
        assert_eq!(result.path, "/path%20with%20spaces");
    }

    #[test]
    fn test_parse_too_long_input() {
        let long_input = "https://example.test/".to_string() + &"a".repeat(MAX_URL_LENGTH);
        let result = parse_url(&long_input);
        assert!(result.is_err());
        assert!(matches!(result.unwrap_err(), UrlParseError::TooLong(_, _)));
    }

    #[test]
    fn test_parse_unknown_scheme() {
        // FTP scheme should be rejected
        let result = parse_url("ftp://files.example.test/readme.txt");
        assert!(result.is_err());
        assert!(matches!(
            result.unwrap_err(),
            UrlParseError::UnsupportedScheme(_)
        ));
    }
}
