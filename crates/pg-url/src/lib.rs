//! `pg-url` — URL parsing and canonicalization crate.
//!
//! This crate is the foundation of the PhishGuard AI detection engine.
//! It provides safe URL parsing, deterministic normalization, eTLD+1
//! extraction, IDN/punycode handling, and redirect candidate detection.
//!
//! # Public API
//!
//! The two primary entry points are:
//!
//! - `parse_url(input)` → `ParsedUrl` — parse a URL into its components
//! - `normalize_url(input)` → `NormalizedUrl` — parse + normalize for security evaluation
//!
//! # Design Principles
//!
//! - **No network calls**: This crate never contacts external services.
//! - **Deterministic**: Same input always produces same normalized output.
//! - **Privacy-preserving**: Credential values are never exposed in logs or debug output.
//! - **Panic-free**: All functions return `Result` types; no panics on malformed input.

// Public modules
pub mod domain;
pub mod errors;
pub mod idn;
pub mod models;
pub mod normalize;
pub mod parser;
pub mod redirect;

// Re-export core types for convenience
pub use errors::UrlParseError;
pub use models::{DomainInfo, NormalizedUrl, ParsedUrl, RedirectCandidate};
pub use normalize::normalize_url;
pub use parser::parse_url;
pub use idn::{process_idn, IdnResult, is_potential_homograph, display_safe_domain};

/// The current version of the pg-url crate API.
pub const API_VERSION: &str = "0.1.0";

/// Redact the password from a URL string if present.
///
/// # Safety
///
/// This function is guaranteed not to panic on any input, including
/// malformed strings where `@` appears before `://` or where slice
/// boundaries would otherwise be invalid.
pub fn redact_url(url: &str) -> String {
    // Find the protocol separator and the credentials separator.
    let proto_idx = url.find("://");
    let at_idx = url.find('@');

    match (proto_idx, at_idx) {
        (Some(p), Some(a)) if p < a => {
            // `://` appears before `@` — valid credential pattern.
            // Guard: ensure the slice between `://` + 3 and `@` is valid.
            let auth_start = p + 3;
            if auth_start >= a {
                // Edge case: nothing between `://` and `@`, e.g. "http://@host"
                return url.to_string();
            }
            let auth_part = &url[auth_start..a];
            if let Some(colon_idx) = auth_part.find(':') {
                // We have user:pass
                let user = &auth_part[..colon_idx];
                return format!(
                    "{}://{}:<redacted>@{}",
                    &url[..p],
                    user,
                    &url[a + 1..]
                );
            }
            url.to_string()
        }
        _ => {
            // Either no `://`, no `@`, or `@` before `://` — nothing to redact,
            // or the pattern is too malformed to safely interpret.
            url.to_string()
        }
    }
}

/// Maximum input length for URL parsing.
pub const MAX_URL_LENGTH: usize = errors::MAX_URL_LENGTH;

#[cfg(test)]
mod tests {
    use super::*;

    /// Smoke test: crate name and API version.
    #[test]
    fn smoke() {
        assert_eq!(env!("CARGO_PKG_NAME"), "pg-url");
        assert!(!API_VERSION.is_empty());
    }

    /// Test that parse_url and normalize_url work end-to-end.
    #[test]
    fn parse_and_normalize_basic() {
        let parsed = parse_url("https://example.com/path").unwrap();
        assert_eq!(parsed.scheme, "https");
        assert_eq!(parsed.host, "example.com");

        let normalized = normalize_url("https://example.com/path").unwrap();
        assert_eq!(normalized.normalized_host, "example.com");
        assert!(normalized.is_https);
        assert!(!normalized.has_credentials);
    }

    /// Test that the max input length guard is accessible.
    #[test]
    fn max_url_length_constant() {
        assert_eq!(MAX_URL_LENGTH, 8192);
    }

    /// Verify that all modules are accessible from the public API.
    #[test]
    fn public_types_accessible() {
        // DomainInfo
        let di = DomainInfo {
            registrable_domain: None,
            tld: None,
            public_suffix: None,
            subdomain: None,
            labels: vec![],
            subdomain_count: 0,
            is_ip_literal: false,
            is_localhost: false,
        };
        assert_eq!(di.subdomain_count, 0);

        // RedirectCandidate
        let rc = RedirectCandidate {
            param_name: String::new(),
            raw_url: String::new(),
            parsed_successfully: false,
            target_host: None,
            target_registrable_domain: None,
        };
        assert!(!rc.parsed_successfully);

        // IdnResult
        let ir = process_idn("example.com");
        assert_eq!(ir.ascii_form, "example.com");
    }
}
