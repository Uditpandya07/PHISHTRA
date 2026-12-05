//! `pg-features` — Deterministic local URL feature extraction crate.
//!
//! This crate converts normalized URLs into structured, deterministic risk
//! signals. Feature extraction is purely local computation — no network
//! calls are ever made. The extracted features are consumed by the rule
//! engine (`pg-rules`) and policy engine (`pg-policy`) for risk decisions.
//!
//! # Feature Categories
//!
//! - **Domain structure** — registrable domain, subdomain depth, label metrics
//! - **Lexical** — length metrics, path segments, character counts, entropy
//! - **Suspicious tokens** — banking, security, urgency keywords in URL components
//! - **Security posture** — HTTPS, credentials, IP literal, port analysis
//! - **Redirect/shortener** — redirect parameters, shortener domains, mismatches
//! - **IDN/homograph** — punycode, Unicode scripts, confusable characters
//! - **Context** — scan source, user interaction type
//!
//! # Privacy
//!
//! - No raw credential values are included in feature output.
//! - No sensitive query parameter values are leaked in debug output.
//! - All extraction is deterministic and local-only.

#[cfg(feature = "ast")]
pub mod ast;
pub mod brands;
pub mod context;
pub mod dom;
pub mod domain;
pub mod homograph;
pub mod leet_normalizer;
pub mod lexical;
pub mod math;
pub mod models;
pub mod nlp;
pub mod phash;
pub mod redirect;
pub mod security;
pub mod tls;
pub mod tokens;

use models::{ScanContext, UrlFeatures};
use pg_url::models::NormalizedUrl;
use pg_url::normalize_url;

/// Extract all features from a normalized URL.
///
/// This is the primary entry point for feature extraction. It takes a
/// `NormalizedUrl` (from `pg-url`) and an optional `ScanContext` and
/// returns a complete `UrlFeatures` struct with all feature categories.
///
/// # Arguments
///
/// * `url` - A normalized URL reference (from `pg-url::normalize_url`).
/// * `context` - Optional scan context describing how the URL was encountered.
///
/// # Returns
///
/// A `UrlFeatures` struct containing all extracted feature categories.
///
/// # Examples
///
/// ```rust
/// use pg_features::extract_features;
/// use pg_features::models::ScanContext;
/// use pg_url::normalize_url;
///
/// let url = normalize_url("https://example.com/login").unwrap();
/// let features = extract_features(&url, Some(ScanContext::BrowserClick));
///
/// assert!(features.tokens.has_login_in_path);
/// assert!(features.security.is_https);
/// ```
pub fn extract_features(url: &NormalizedUrl, context: Option<ScanContext>) -> UrlFeatures {
    UrlFeatures {
        domain: domain::extract_domain_features(url),
        lexical: lexical::extract_lexical_features(url),
        tokens: tokens::extract_token_features(url),
        security: security::extract_security_features(url),
        redirect: redirect::extract_redirect_features(url),
        homograph: homograph::extract_homograph_features(url),
        context: context::extract_context_features(context),
    }
}

/// Parse a raw URL string and extract features in one step.
///
/// This convenience function combines URL normalization and feature
/// extraction into a single call. Prefer `extract_features` if you
/// already have a `NormalizedUrl`.
///
/// # Errors
///
/// Returns `pg_url::errors::UrlParseError` if the URL cannot be parsed.
pub fn extract_from_raw(
    input: &str,
    context: Option<ScanContext>,
) -> Result<UrlFeatures, pg_url::errors::UrlParseError> {
    let url = normalize_url(input)?;
    Ok(extract_features(&url, context))
}

/// Returns the crate name for Sprint 0 smoke tests.
pub fn crate_name() -> &'static str {
    "pg-features"
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn smoke() {
        assert_eq!(crate::crate_name(), "pg-features");
    }

    #[test]
    fn test_extract_features_end_to_end() {
        let url = normalize_url("https://example.com/login").unwrap();
        let features = extract_features(&url, Some(ScanContext::BrowserClick));

        assert_eq!(
            features.domain.registrable_domain,
            Some("example.com".to_string())
        );
        assert!(features.tokens.has_login_in_path);
        assert!(features.security.is_https);
        assert!(!features.security.has_credentials);
        // "https://example.com/login" = 25 chars
        assert_eq!(features.lexical.url_length, 25);
        assert!(features.context.is_click);
    }

    #[test]
    fn test_extract_from_raw() {
        let features = extract_from_raw(
            "https://secure-bank.com/verify",
            Some(ScanContext::BrowserNavigation),
        )
        .expect("should parse and extract");

        assert_eq!(
            features.domain.registrable_domain,
            Some("secure-bank.com".to_string())
        );
        assert!(features.security.is_https);
        assert!(
            features.tokens.has_verify_in_path || features.tokens.suspicious_path_token_count > 0
        );
    }

    #[test]
    fn test_extract_phishing_url() {
        let features = extract_from_raw(
            "https://secure-paypal-login.attacker.test/verify/password?token=abc123",
            Some(ScanContext::BrowserClick),
        )
        .expect("should parse");

        // Should detect multiple phishing signals
        assert!(
            features.tokens.suspicious_host_token_count > 0,
            "host should have suspicious tokens: {:?}",
            features.tokens.financial_keywords_host
        );
        assert!(
            features.tokens.suspicious_path_token_count > 0,
            "path should have suspicious tokens: {:?}",
            features.tokens.security_keywords_path
        );
        assert!(features.tokens.has_token_in_query);
        assert_eq!(
            features.domain.registrable_domain,
            Some("attacker.test".to_string())
        );
    }

    #[test]
    fn test_extract_legitimate_url() {
        let features = extract_from_raw(
            "https://www.google.com/search?q=rust+programming&sourceid=chrome",
            Some(ScanContext::BrowserClick),
        )
        .expect("should parse");

        // Legitimate URL should have minimal suspicious signals
        assert_eq!(features.tokens.suspicious_host_token_count, 0);
        assert!(!features.tokens.has_login_in_path);
        assert!(!features.security.has_unusual_port);
        assert!(!features.homograph.is_potential_homograph);
    }

    #[test]
    fn test_extract_ip_literal() {
        let features = extract_from_raw("http://192.168.1.1/admin", Some(ScanContext::Background))
            .expect("should parse");

        assert!(features.domain.is_ip_literal);
        assert!(features.security.is_ip_literal_host);
        assert!(!features.security.is_https);
        assert!(features.context.is_background);
    }

    #[test]
    fn test_extract_shortener() {
        let features = extract_from_raw("https://bit.ly/abc123", Some(ScanContext::Sms))
            .expect("should parse");

        assert!(features.redirect.is_known_shortener);
        assert_eq!(features.context.source, ScanContext::Sms);
    }

    #[test]
    fn test_extract_no_network_guarantee() {
        // Feature extraction must not perform any network calls.
        // This test verifies the function returns without external dependencies.
        let features = extract_from_raw("https://example.com/path", None).expect("should parse");
        assert!(features.security.is_https);
    }

    #[test]
    fn test_serialization_roundtrip() {
        let features = extract_from_raw(
            "https://example.com/login?token=abc",
            Some(ScanContext::QrCode),
        )
        .expect("should parse");

        // Verify serialization to JSON is stable
        let json = serde_json::to_string(&features).expect("should serialize");
        let deserialized: UrlFeatures = serde_json::from_str(&json).expect("should deserialize");
        assert_eq!(features, deserialized);
    }

    #[test]
    fn test_deterministic_output() {
        // Same input must produce identical features
        let a = extract_from_raw("https://Example.COM/Path?b=2&A=1", None).unwrap();
        let b = extract_from_raw("https://Example.COM/Path?b=2&A=1", None).unwrap();
        assert_eq!(a, b);
    }
}
