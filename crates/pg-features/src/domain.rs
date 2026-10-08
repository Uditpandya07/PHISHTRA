//! Domain structure feature extraction.
//!
//! This module extracts features from the domain component of a normalized URL,
//! including registrable domain, subdomain structure, label properties,
//! digit/hyphen ratios, and TLD metadata.

use crate::models::DomainFeatures;
use pg_url::models::NormalizedUrl;

/// Extract domain structure features from a normalized URL.
///
/// Analyzes the host component to extract structural properties such as
/// subdomain depth, label metrics, digit/hyphen characteristics, and
/// TLD metadata. These features help identify suspicious domain patterns
/// commonly used in phishing URLs.
pub fn extract_domain_features(url: &NormalizedUrl) -> DomainFeatures {
    let host = &url.normalized_host;
    let domain_info = &url.domain_info;

    // Split host into labels
    let labels: Vec<&str> = if host.is_empty() {
        vec![]
    } else {
        host.split('.').collect()
    };

    let label_count = labels.len();
    let max_label_length = labels.iter().map(|l| l.len()).max().unwrap_or(0);

    // Calculate digit and hyphen ratios
    let total_chars: usize = labels.iter().map(|l| l.len()).sum();
    let digit_count: usize = labels
        .iter()
        .flat_map(|l| l.chars())
        .filter(|c| c.is_ascii_digit())
        .count();
    let hyphen_count: usize = labels
        .iter()
        .flat_map(|l| l.chars())
        .filter(|&c| c == '-')
        .count();

    let digit_ratio = if total_chars > 0 {
        digit_count as f64 / total_chars as f64
    } else {
        0.0
    };

    let hyphen_ratio = if total_chars > 0 {
        hyphen_count as f64 / total_chars as f64
    } else {
        0.0
    };

    // Check for labels starting with digits
    let has_label_starting_with_digit = labels
        .iter()
        .any(|l| l.chars().next().map_or(false, |c| c.is_ascii_digit()));

    // Check for purely numeric labels
    let has_numeric_label = labels
        .iter()
        .any(|l| !l.is_empty() && l.chars().all(|c| c.is_ascii_digit()));

    // Check for excessive hyphens (more than 2 in a single label, or
    // consecutive hyphens). For IDN punycode, exclude the standard "xn--" prefix.
    let has_excessive_hyphens = labels
        .iter()
        .any(|l| {
            let stripped = if l.starts_with("xn--") {
                &l[4..]
            } else {
                *l
            };
            stripped.matches('-').count() > 2 || stripped.contains("--")
        });

    // Detect brand-like labels (labels that contain known brand patterns or common phishing keywords)
    let brand_like_label_count = labels
        .iter()
        .filter(|l| {
            let lower = l.to_lowercase();
            let has_suspicious_keyword = lower.contains("secure")
                || lower.contains("login")
                || lower.contains("account")
                || lower.contains("verify")
                || lower.contains("update")
                || lower.contains("service")
                || lower.contains("support")
                || lower.contains("help")
                || lower.contains("bank")
                || lower.contains("pay")
                || lower.contains("sign")
                || lower.contains("auth")
                || lower.contains("valid")
                || lower.contains("confirm");

            // Check if it contains a known brand keyword from BRAND_DATABASE
            let has_brand_keyword = crate::brands::BRAND_DATABASE.iter().any(|brand| {
                brand
                    .brand_keywords
                    .iter()
                    .any(|kw| lower.contains(&kw.to_lowercase()))
            });

            has_suspicious_keyword || has_brand_keyword
        })
        .count();

    let tld = domain_info.tld.clone();

    // Determine if TLD is unusual (not in the common set)
    let is_unusual_tld = tld.as_deref().map_or(false, |t| {
        !matches!(
            t,
            "com"
                | "org"
                | "net"
                | "edu"
                | "gov"
                | "mil"
                | "io"
                | "co"
                | "uk"
                | "de"
                | "fr"
                | "jp"
                | "cn"
                | "au"
                | "ca"
                | "in"
                | "ru"
                | "br"
                | "kr"
                | "it"
                | "es"
                | "nl"
                | "se"
                | "no"
                | "pl"
                | "ch"
                | "at"
                | "be"
                | "dk"
                | "fi"
                | "ie"
                | "nz"
                | "us"
                | "mx"
                | "za"
                | "sg"
                | "hk"
                | "tw"
                | "my"
                | "ph"
                | "th"
                | "vn"
                | "ir"
                | "il"
                | "ae"
                | "sa"
                | "tr"
                | "eu"
                | "app"
                | "dev"
                | "tech"
                | "info"
                | "xyz"
                | "top"
                | "club"
                | "online"
                | "site"
                | "live"
                | "store"
                | "blog"
                | "me"
                | "pro"
                | "name"
                | "biz"
                | "cloud"
                | "ai"
                | "agency"
                | "world"
                | "email"
                | "link"
                | "click"
                | "work"
                | "today"
        )
    });

    DomainFeatures {
        registrable_domain: domain_info.registrable_domain.clone(),
        subdomain_count: domain_info.subdomain_count,
        label_count,
        max_label_length,
        digit_ratio,
        hyphen_ratio,
        has_label_starting_with_digit,
        has_numeric_label,
        is_ip_literal: domain_info.is_ip_literal,
        is_localhost: domain_info.is_localhost,
        tld,
        is_unusual_tld,
        has_excessive_hyphens,
        brand_like_label_count,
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
    fn test_simple_domain() {
        let url = normalize("https://example.com/path");
        let features = extract_domain_features(&url);
        assert_eq!(features.registrable_domain, Some("example.com".to_string()));
        assert_eq!(features.subdomain_count, 0);
        assert_eq!(features.label_count, 2);
        assert!(!features.is_ip_literal);
        assert!(!features.is_localhost);
        assert_eq!(features.tld, Some("com".to_string()));
    }

    #[test]
    fn test_subdomain_domain() {
        let url = normalize("https://sub.example.com/path");
        let features = extract_domain_features(&url);
        assert_eq!(features.registrable_domain, Some("example.com".to_string()));
        assert_eq!(features.subdomain_count, 1);
        assert_eq!(features.label_count, 3);
    }

    #[test]
    fn test_deeply_nested_subdomain() {
        let url = normalize("https://a.b.c.example.com/path");
        let features = extract_domain_features(&url);
        assert_eq!(features.subdomain_count, 3);
        assert!(features.label_count >= 4);
    }

    #[test]
    fn test_ip_literal() {
        let url = normalize("http://192.168.1.1/admin");
        let features = extract_domain_features(&url);
        assert!(features.is_ip_literal);
        assert!(features.has_numeric_label);
    }

    #[test]
    fn test_localhost() {
        let url = normalize("http://localhost:3000");
        let features = extract_domain_features(&url);
        assert!(features.is_localhost);
    }

    #[test]
    fn test_digit_ratio() {
        let url = normalize("https://ex4mpl3.c0m/path");
        let features = extract_domain_features(&url);
        assert!(features.digit_ratio > 0.0);
        // "ex4mpl3" has digits and "c0m" has digits
        assert!(
            features.digit_ratio > 0.0,
            "digit_ratio should be > 0.0, got {}",
            features.digit_ratio
        );
    }

    #[test]
    fn test_excessive_hyphens() {
        let url = normalize("https://secure-login--verify.example.com/path");
        let features = extract_domain_features(&url);
        assert!(features.has_excessive_hyphens);
    }

    #[test]
    fn test_brand_like_labels() {
        let url = normalize("https://secure-banking-login.example.com/verify");
        let features = extract_domain_features(&url);
        assert!(features.brand_like_label_count > 0);
    }

    #[test]
    fn test_empty_host() {
        // Use a URL with empty-ish host and verify graceful handling
        let url = normalize("http:///path");
        let features = extract_domain_features(&url);
        // Should handle gracefully (no panic)
        assert!(!features.is_ip_literal);
    }

    #[test]
    fn test_single_label_host() {
        // Use an intranet-like single-label host
        let url = normalize("https://intranet/login");
        let features = extract_domain_features(&url);
        // Should handle gracefully
        assert!(!features.is_ip_literal);
    }

    #[test]
    fn test_max_label_length() {
        let url = normalize("https://a-very-long-subdomain-label.example.com/path");
        let features = extract_domain_features(&url);
        // "a-very-long-subdomain-label" = 27 chars
        assert_eq!(features.max_label_length, 27);
    }
}
