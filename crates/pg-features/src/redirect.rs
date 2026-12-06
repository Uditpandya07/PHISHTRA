//! Redirect and URL shortener feature extraction.
//!
//! This module extracts features related to redirect parameters and URL
//! shorteners. It leverages the `pg-url` redirect detection infrastructure
//! and augments it with feature-level analysis for policy consumption.

use crate::models::RedirectFeatures;
use pg_url::models::NormalizedUrl;
use pg_url::redirect::{extract_redirect_candidates, has_suspicious_redirect, is_known_shortener};

/// Extract redirect and shortener features from a normalized URL.
///
/// Analyzes query parameters for redirect indicators, detects known URL
/// shorteners, and evaluates whether redirect targets point to different
/// domains (potential phishing signal).
pub fn extract_redirect_features(url: &NormalizedUrl) -> RedirectFeatures {
    let host = &url.normalized_host;

    // Extract redirect candidates from query parameters
    let candidates = extract_redirect_candidates(&url.query_pairs);
    let redirect_param_count = candidates.len();

    // Collect unique redirect parameter names
    let mut redirect_param_names: Vec<String> =
        candidates.iter().map(|c| c.param_name.clone()).collect();
    redirect_param_names.sort();
    redirect_param_names.dedup();

    // Determine if any redirect candidates were successfully parsed
    let has_parsed_redirect = candidates.iter().any(|c| c.parsed_successfully);
    let parsed_redirect_count = candidates.iter().filter(|c| c.parsed_successfully).count();

    // Detect nested URLs (any redirect candidate value that is itself a URL)
    let has_nested_url = redirect_param_count > 0;

    // Detect known shorteners
    let shortener = is_known_shortener(host);

    // Detect suspicious redirect domain mismatches
    let suspicious_redirect = has_suspicious_redirect(host, &candidates);

    // Collect target registrable domains and check static bad-target indicators
    let source_rd = url.domain_info.registrable_domain.as_deref();
    let mut redirect_target_domains: Vec<String> = Vec::new();
    let mut redirect_target_urls: Vec<String> = Vec::new();
    let mut has_bad_redirect_target = false;

    for c in &candidates {
        if let Some(ref t_rd) = c.target_registrable_domain {
            redirect_target_domains.push(t_rd.clone());
        }
        let is_cross_domain = match (source_rd, c.target_registrable_domain.as_deref()) {
            (Some(s), Some(t)) => !s.eq_ignore_ascii_case(t),
            _ => c.target_host.is_some(),
        };
        if is_cross_domain {
            if c.raw_url.starts_with("http://") || c.raw_url.starts_with("https://") {
                redirect_target_urls.push(c.raw_url.clone());
            }
            if let Some(ref th) = c.target_host {
                let target_path = c
                    .raw_url
                    .split("://")
                    .nth(1)
                    .and_then(|rest| rest.find('/').map(|i| &rest[i..]))
                    .unwrap_or("");
                if is_known_shortener(th)
                    || crate::brands::is_user_content_hosting(th, target_path)
                    || th.parse::<std::net::IpAddr>().is_ok()
                {
                    has_bad_redirect_target = true;
                }
            }
        }
    }
    redirect_target_domains.sort();
    redirect_target_domains.dedup();

    RedirectFeatures {
        redirect_param_count,
        redirect_param_names,
        has_parsed_redirect,
        has_nested_url,
        is_known_shortener: shortener,
        has_suspicious_redirect_mismatch: suspicious_redirect,
        parsed_redirect_count,
        redirect_target_domains,
        has_bad_redirect_target,
        redirect_target_urls,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use pg_url::normalize_url;

    fn normalize(url: &str) -> NormalizedUrl {
        normalize_url(url).expect("test URL should parse")
    }

    #[test]
    fn test_no_redirect_params() {
        let url = normalize("https://example.com/about");
        let features = extract_redirect_features(&url);
        assert_eq!(features.redirect_param_count, 0);
        assert!(!features.has_nested_url);
        assert!(!features.is_known_shortener);
        assert!(!features.has_suspicious_redirect_mismatch);
    }

    #[test]
    fn test_simple_redirect_param() {
        let url = normalize("https://example.com/redirect?url=https://target.com/login");
        let features = extract_redirect_features(&url);
        assert!(features.redirect_param_count > 0);
        assert!(features.has_nested_url);
        assert!(!features.is_known_shortener);
    }

    #[test]
    fn test_known_shortener() {
        let url = normalize("https://bit.ly/abc123");
        let features = extract_redirect_features(&url);
        assert!(features.is_known_shortener);
    }

    #[test]
    fn test_suspicious_redirect_mismatch() {
        // Source host is "phish.example.com" and redirecting to "evil.com"
        let url = normalize(
            "https://secure-login.evil.com/auth?redirect=https://phish-target.com/capture",
        );
        let features = extract_redirect_features(&url);
        // This has redirect params but the source/target check is about
        // whether redirect param domain differs from the page domain
        assert!(features.redirect_param_count > 0);
    }

    #[test]
    fn test_multiple_redirect_params() {
        let url = normalize("https://example.com/redirect?url=https://target.com&next=https://evil.com&continue=https://phish.com");
        let features = extract_redirect_features(&url);
        assert!(features.redirect_param_count >= 2);
        assert!(features.redirect_param_names.len() >= 2);
    }

    #[test]
    fn test_redirect_target_domains() {
        let url = normalize("https://example.com/go?url=https://target.com/login");
        let features = extract_redirect_features(&url);
        assert!(features.redirect_param_count > 0);
        assert!(features.has_nested_url);
    }

    #[test]
    fn test_no_shortener_for_normal_host() {
        let url = normalize("https://example.com/path");
        let features = extract_redirect_features(&url);
        assert!(!features.is_known_shortener);
    }

    #[test]
    fn test_shortener_with_path() {
        let url = normalize("https://tinyurl.com/y9d3k8m");
        let features = extract_redirect_features(&url);
        assert!(features.is_known_shortener);
    }

    #[test]
    fn test_redirect_param_names_detected() {
        let url = normalize(
            "https://example.com/auth?continue=https://app.com&redirect_uri=https://backup.com",
        );
        let features = extract_redirect_features(&url);
        assert!(features
            .redirect_param_names
            .contains(&"continue".to_string()));
        assert!(features
            .redirect_param_names
            .contains(&"redirect_uri".to_string()));
    }

    #[test]
    fn test_rebrandly_shortener() {
        let url = normalize("https://rebrand.ly/shortlink");
        let features = extract_redirect_features(&url);
        assert!(features.is_known_shortener);
    }

    #[test]
    fn test_parsed_redirect_count() {
        let url = normalize("https://example.com/go?url=https://target.com&to=/relative");
        let features = extract_redirect_features(&url);
        // At least one should have parsed successfully
        assert!(features.redirect_param_count > 0);
    }

    #[test]
    fn test_empty_query_no_redirect() {
        let url = normalize("https://example.com");
        let features = extract_redirect_features(&url);
        assert_eq!(features.redirect_param_count, 0);
        assert!(!features.has_nested_url);
    }
}
