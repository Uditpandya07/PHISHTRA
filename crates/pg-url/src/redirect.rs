//! Redirect URL candidate extraction for the `pg-url` crate.
//!
//! This module detects common redirect/forwarding URL parameters in query
//! strings and extracts the nested URL candidates for additional scanning.
//! Redirect candidates are NEVER automatically trusted — downstream policy
//! decides what to do with them.

use crate::domain::extract_domain_info;
use crate::models::RedirectCandidate;
use crate::parser::parse_url;

/// Common redirect parameter names observed across phishing campaigns.
const REDIRECT_PARAMS: &[&str] = &[
    "url",
    "u",
    "redirect",
    "redirect_uri",
    "redirect_url",
    "redirect_to",
    "target",
    "to",
    "next",
    "continue",
    "continue_url",
    "return",
    "return_to",
    "return_url",
    "return_uri",
    "dest",
    "destination",
    "goto",
    "go",
    "link",
    "next_url",
    "forward",
    "forward_url",
    "out",
    "view",
    "ref",
    "referer",
    "referrer",
    "done",
    "service",
    "callback",
    "callback_url",
    "post_login_url",
    "redirectUrl",
    "redirectURL",
];

/// Extract obvious redirect candidates from query parameters.
///
/// Scans all query parameter values and identifies those that look like
/// URLs. Each candidate is parsed and returned as a `RedirectCandidate`.
///
/// # Arguments
///
/// * `query_pairs` - A slice of (key, value) tuples from the URL query.
///
/// # Returns
///
/// A vector of `RedirectCandidate` structs. Returns an empty vector if
/// no redirect parameters are found.
pub fn extract_redirect_candidates(
    query_pairs: &[(String, Option<String>)],
) -> Vec<RedirectCandidate> {
    let mut candidates = Vec::new();

    for (key, value) in query_pairs {
        // Check if this key matches a known redirect parameter name
        let is_redirect_param = REDIRECT_PARAMS.iter().any(|&p| p.eq_ignore_ascii_case(key));

        if !is_redirect_param {
            continue;
        }

        // Get the value, skip if empty
        let val = match value {
            Some(v) if !v.is_empty() => v.clone(),
            _ => continue,
        };

        // Try to parse the value as a URL
        match parse_url(&val) {
            Ok(parsed) => {
                let domain_info = extract_domain_info(&parsed.host);
                candidates.push(RedirectCandidate {
                    param_name: key.clone(),
                    raw_url: val.clone(),
                    parsed_successfully: true,
                    target_host: Some(parsed.host),
                    target_registrable_domain: domain_info.registrable_domain,
                });
            }
            Err(_) => {
                // Could not parse as URL, but still record it as a candidate
                candidates.push(RedirectCandidate {
                    param_name: key.clone(),
                    raw_url: val,
                    parsed_successfully: false,
                    target_host: None,
                    target_registrable_domain: None,
                });
            }
        }
    }

    candidates
}

/// Detect common URL shortener domains.
///
/// This is a static list that will be expanded over time. The definitive
/// list should come from rule packs in production.
const SHORTENER_DOMAINS: &[&str] = &[
    "bit.ly",
    "tinyurl.com",
    "goo.gl",
    "ow.ly",
    "t.co",
    "buff.ly",
    "is.gd",
    "cli.gs",
    "shorturl.at",
    "rb.gy",
    "tiny.cc",
    "tr.im",
    "v.gd",
    "snipurl.com",
    "shortener",
    "shorte.st",
    "adf.ly",
    "cutt.ly",
    "rebrand.ly",
    "bl.ink",
    "short.link",
];

/// Check if a host is a known URL shortener.
///
/// # Arguments
///
/// * `host` - The host name to check.
///
/// # Returns
///
/// `true` if the host matches a known shortener domain.
pub fn is_known_shortener(host: &str) -> bool {
    let host_lower = host.to_lowercase();
    SHORTENER_DOMAINS
        .iter()
        .any(|d| host_lower == *d || host_lower.ends_with(&format!(".{}", d)))
}

/// Known authoritative platforms that routinely use outbound redirect wrappers or link tracking.
const OUTBOUND_REDIRECTOR_DOMAINS: &[&str] = &[
    "linkedin.com",
    "lnkd.in",
    "google.com",
    "youtube.com",
    "youtu.be",
    "facebook.com",
    "fb.me",
    "instagram.com",
    "twitter.com",
    "x.com",
    "t.co",
    "slack.com",
    "slack-redir.net",
    "zoom.us",
    "zoom.com",
    "microsoft.com",
    "live.com",
    "office.com",
    "apple.com",
    "github.com",
    "reddit.com",
    "steamcommunity.com",
    "vk.com",
    "pinterest.com",
    "yahoo.com",
    "bing.com",
];

/// Check if a host is a known outbound link redirector or platform interstitial.
pub fn is_known_outbound_redirector(host: &str) -> bool {
    let host_lower = host.to_lowercase();
    if host_lower == "sites.google.com"
        || host_lower == "docs.google.com"
        || host_lower == "forms.gle"
        || host_lower == "storage.googleapis.com"
        || host_lower == "sharepoint.com"
        || host_lower.ends_with(".sharepoint.com")
        || host_lower == "blob.core.windows.net"
        || host_lower.ends_with(".blob.core.windows.net")
    {
        return false;
    }
    OUTBOUND_REDIRECTOR_DOMAINS
        .iter()
        .any(|d| host_lower == *d || host_lower.ends_with(&format!(".{}", d)))
}

/// Check if a URL has redirect parameters that point to a different domain.
///
/// This is a signal for potential phishing where a redirect parameter
/// leads to an unexpected external site.
///
/// # Arguments
///
/// * `source_host` - The host of the URL containing the redirect parameter.
/// * `candidates` - The redirect candidates extracted from the URL.
pub fn has_suspicious_redirect(source_host: &str, candidates: &[RedirectCandidate]) -> bool {
    let source_lower = source_host.to_lowercase();
    if is_known_outbound_redirector(&source_lower) || is_known_shortener(&source_lower) {
        return false;
    }

    let source_domain = extract_domain_info(&source_lower);

    for candidate in candidates {
        if let Some(target_host) = &candidate.target_host {
            let target_lower = target_host.to_lowercase();
            if target_lower == source_lower || target_lower.ends_with(&format!(".{}", source_lower)) {
                continue;
            }

            // If both share the same registrable domain (e.g. accounts.example.com -> app.example.com), it is a safe internal redirect
            if let Some(ref s_rd) = source_domain.registrable_domain {
                if let Some(ref t_rd) = candidate.target_registrable_domain {
                    if s_rd.eq_ignore_ascii_case(t_rd) {
                        continue;
                    }
                    // Check known domain aliases (e.g. zoom.us <-> zoom.com, google.com <-> google.co.in)
                    let s_base = s_rd.split('.').next().unwrap_or("");
                    let t_base = t_rd.split('.').next().unwrap_or("");
                    if !s_base.is_empty() && s_base == t_base && (s_base == "zoom" || s_base == "google" || s_base == "yahoo" || s_base == "amazon" || s_base == "apple" || s_base == "microsoft") {
                        continue;
                    }
                }
            }

            return true;
        }
    }

    false
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_extract_redirect_candidates_url_param() {
        let pairs = vec![
            ("q".to_string(), Some("hello".to_string())),
            (
                "url".to_string(),
                Some("https://phishing.example.com/login".to_string()),
            ),
        ];
        let candidates = extract_redirect_candidates(&pairs);
        assert_eq!(candidates.len(), 1);
        assert_eq!(candidates[0].param_name, "url");
        assert!(candidates[0].parsed_successfully);
        assert_eq!(
            candidates[0].target_host.as_deref(),
            Some("phishing.example.com")
        );
    }

    #[test]
    fn test_extract_redirect_candidates_multiple() {
        let pairs = vec![
            (
                "redirect".to_string(),
                Some("https://evil.test/trap".to_string()),
            ),
            ("next".to_string(), Some("/relative/path".to_string())),
            (
                "u".to_string(),
                Some("https://phish.test/steal".to_string()),
            ),
        ];
        let candidates = extract_redirect_candidates(&pairs);
        assert_eq!(candidates.len(), 3);
    }

    #[test]
    fn test_extract_redirect_no_matches() {
        let pairs = vec![
            ("search".to_string(), Some("query".to_string())),
            ("page".to_string(), Some("2".to_string())),
        ];
        let candidates = extract_redirect_candidates(&pairs);
        assert!(candidates.is_empty());
    }

    #[test]
    fn test_extract_redirect_empty_value() {
        let pairs = vec![("url".to_string(), Some("".to_string()))];
        let candidates = extract_redirect_candidates(&pairs);
        assert!(candidates.is_empty());
    }

    #[test]
    fn test_known_shortener() {
        assert!(is_known_shortener("bit.ly"));
        assert!(is_known_shortener("tinyurl.com"));
        assert!(!is_known_shortener("example.com"));
    }

    #[test]
    fn test_is_known_shortener_subdomain() {
        // A subdomain of a shortener should also be detected
        assert!(is_known_shortener("sub.bit.ly"));
    }

    #[test]
    fn test_suspicious_redirect() {
        let candidates = vec![RedirectCandidate {
            param_name: "url".to_string(),
            raw_url: "https://evil.test/phish".to_string(),
            parsed_successfully: true,
            target_host: Some("evil.test".to_string()),
            target_registrable_domain: Some("evil.test".to_string()),
        }];

        assert!(has_suspicious_redirect("bank.example.com", &candidates));
    }

    #[test]
    fn test_safe_redirect() {
        let candidates = vec![RedirectCandidate {
            param_name: "continue".to_string(),
            raw_url: "https://same.example.com/page".to_string(),
            parsed_successfully: true,
            target_host: Some("same.example.com".to_string()),
            target_registrable_domain: Some("same.example.com".to_string()),
        }];

        assert!(!has_suspicious_redirect("same.example.com", &candidates));
    }

    #[test]
    fn test_redirect_param_case_insensitive() {
        let pairs = vec![
            ("URL".to_string(), Some("https://evil.test".to_string())),
            (
                "RedirectUrl".to_string(),
                Some("https://phish.test".to_string()),
            ),
        ];
        let candidates = extract_redirect_candidates(&pairs);
        assert_eq!(candidates.len(), 2);
    }
}
