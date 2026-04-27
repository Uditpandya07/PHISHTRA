//! Domain information extraction for the `pg-url` crate.
//!
//! This module implements eTLD+1 extraction, public suffix matching,
//! and related domain analysis. It uses the Public Suffix List (PSL)
//! for determining the registrable domain of a given host.

use crate::models::DomainInfo;
use std::net::IpAddr;

/// Extract structured domain information from a host string.
///
/// This function analyzes a host component and returns domain metadata
/// including the registrable domain (eTLD+1), subdomain portions,
/// TLD, public suffix, and structural properties.
///
/// # Arguments
///
/// * `host` - The normalized host string (lowercase, no trailing dot).
pub fn extract_domain_info(host: &str) -> DomainInfo {
    // Handle empty host
    if host.is_empty() {
        return DomainInfo {
            registrable_domain: None,
            tld: None,
            public_suffix: None,
            subdomain: None,
            labels: vec![],
            subdomain_count: 0,
            is_ip_literal: false,
            is_localhost: false,
        };
    }

    // Handle localhost
    if host == "localhost" || host == "127.0.0.1" || host == "::1" || host.starts_with("127.") {
        let is_localhost = host == "localhost" || host == "127.0.0.1" || host == "::1";
        return DomainInfo {
            registrable_domain: None,
            tld: None,
            public_suffix: None,
            subdomain: None,
            labels: vec![host.to_string()],
            subdomain_count: 0,
            is_ip_literal: is_ip_address(host),
            is_localhost,
        };
    }

    // Check if this is an IP literal
    let stripped_host = host
        .strip_prefix('[')
        .and_then(|h| h.strip_suffix(']'))
        .unwrap_or(host);

    if is_ip_address(stripped_host) {
        return DomainInfo {
            registrable_domain: None,
            tld: None,
            public_suffix: None,
            subdomain: None,
            labels: vec![host.to_string()],
            subdomain_count: 0,
            is_ip_literal: true,
            is_localhost: is_localhost_address(stripped_host),
        };
    }

    // Split host into labels
    let labels: Vec<String> = host.split('.').map(|l| l.to_string()).collect();
    let label_count = labels.len();

    if label_count == 0 {
        return DomainInfo {
            registrable_domain: None,
            tld: None,
            public_suffix: None,
            subdomain: None,
            labels: vec![],
            subdomain_count: 0,
            is_ip_literal: false,
            is_localhost: false,
        };
    }

    // Single label (e.g., "localhost", intranet names)
    if label_count == 1 {
        return DomainInfo {
            registrable_domain: Some(format!("{}.local", host)),
            tld: Some("local".to_string()),
            public_suffix: Some("local".to_string()),
            subdomain: None,
            labels,
            subdomain_count: 0,
            is_ip_literal: false,
            is_localhost: host == "localhost",
        };
    }

    // Determine public suffix using the psl crate
    let public_suffix = psl::domain_str(host).map(|d| {
        let d_str = d.to_string();
        // The registrable domain from psl is the eTLD+1
        let _registrable_domain = Some(d_str.clone());

        // Split to get suffix
        let labels_from_reg: Vec<&str> = d_str.split('.').collect();
        let suffix: Option<String> = if labels_from_reg.len() >= 2 {
            // Everything after the first label is the suffix for eTLD+1
            Some(labels_from_reg[1..].join("."))
        } else {
            None
        };

        (d_str, suffix)
    });

    match public_suffix {
        Some((registrable, suffix)) => {
            let reg_labels: Vec<&str> = registrable.split('.').collect();
            let subdomain = if label_count > reg_labels.len() {
                Some(labels[..label_count - reg_labels.len()].join("."))
            } else {
                None
            };

            let tld = labels.last().cloned();

            DomainInfo {
                registrable_domain: Some(registrable),
                tld,
                public_suffix: suffix,
                subdomain: subdomain.clone(),
                labels,
                subdomain_count: subdomain.clone()
                    .as_ref()
                    .map(|s| s.split('.').count())
                    .unwrap_or(0),
                is_ip_literal: false,
                is_localhost: false,
            }
        }
        None => {
            // Fallback: guess the registrable domain using a simple heuristic
            // For multi-label hosts, use the last two labels as registrable domain
            // (this is a fallback for unknown TLDs)
            let registrable_domain = if label_count >= 2 {
                Some(labels[label_count - 2..].join("."))
            } else {
                Some(host.to_string())
            };

            let tld = labels.last().cloned();
            let public_suffix_val = if label_count >= 2 {
                Some(labels[label_count - 1].clone())
            } else {
                None
            };

            let subdomain = if label_count > 2 {
                Some(labels[..label_count - 2].join("."))
            } else {
                None
            };

            DomainInfo {
                registrable_domain,
                tld,
                public_suffix: public_suffix_val,
                subdomain: subdomain.clone(),
                labels,
                subdomain_count: subdomain
                    .as_ref()
                    .map(|s| s.split('.').count())
                    .unwrap_or(0),
                is_ip_literal: false,
                is_localhost: false,
            }
        }
    }
}

/// Check if a string is an IP address.
fn is_ip_address(s: &str) -> bool {
    s.parse::<IpAddr>().is_ok()
}

/// Check if an IP address is a localhost address.
fn is_localhost_address(s: &str) -> bool {
    s == "127.0.0.1" || s == "::1"
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_simple_domain() {
        let info = extract_domain_info("example.com");
        assert_eq!(
            info.registrable_domain,
            Some("example.com".to_string())
        );
        assert_eq!(info.tld, Some("com".to_string()));
        assert_eq!(info.subdomain, None);
        assert_eq!(info.subdomain_count, 0);
        assert!(!info.is_ip_literal);
    }

    #[test]
    fn test_subdomain() {
        let info = extract_domain_info("sub.example.com");
        // psl::domain_str("sub.example.com") returns "example.com" (eTLD+1)
        assert_eq!(
            info.registrable_domain,
            Some("example.com".to_string())
        );
        assert!(info.subdomain.is_some());
    }

    #[test]
    fn test_ipv4_address() {
        let info = extract_domain_info("192.168.1.1");
        assert!(info.is_ip_literal);
        assert_eq!(info.registrable_domain, None);
    }

    #[test]
    fn test_ipv6_address() {
        let info = extract_domain_info("[::1]");
        assert!(info.is_ip_literal);
        assert_eq!(info.registrable_domain, None);
    }

    #[test]
    fn test_localhost() {
        let info = extract_domain_info("localhost");
        assert!(info.is_localhost);
        assert_eq!(info.registrable_domain, None);
    }

    #[test]
    fn test_empty_host() {
        let info = extract_domain_info("");
        assert_eq!(info.registrable_domain, None);
        assert_eq!(info.labels.len(), 0);
    }

    #[test]
    fn test_multi_level_tld() {
        let info = extract_domain_info("example.co.uk");
        // Should correctly identify co.uk as the TLD/public suffix
        assert!(info.registrable_domain.is_some());
    }

    #[test]
    fn test_deeply_nested_subdomain() {
        let info = extract_domain_info("a.b.c.example.com");
        assert!(info.registrable_domain.is_some());
        assert!(info.subdomain.is_some());
        assert!(info.subdomain_count > 0);
    }

    #[test]
    fn test_no_ip_v4_address() {
        let info = extract_domain_info("10.0.0.1");
        assert!(info.is_ip_literal);
    }
}
