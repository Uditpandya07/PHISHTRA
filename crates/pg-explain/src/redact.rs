//! Privacy-preserving redaction utilities for explanation text.
//!
//! Sensitive values (domains, URLs, credentials, tokens) are redacted before
//! being included in explanation messages. This ensures explanations can be
//! safely displayed to users, logged, or transmitted without leaking private
//! information.
//!
//! # Redaction Strategy
//!
//! - **Domains**: Show first and last character of non-TLD labels, replace middle with `***`.
//!   TLD (last label) is preserved as-is. E.g., `example.com` -> `e***e.com`
//! - **Short strings** (< 3 chars): Shown as-is.
//!   E.g., `ab` -> `ab`
//! - **Credentials**: Never included - the `has_credentials` flag is a boolean.
//! - **Query values**: Never included - only token presence flags are exposed.

/// Redact a domain string for safe display.
///
/// Preserves the TLD (last label) without redaction. For other labels,
/// shows first and last character with middle replaced by `***`.
///
/// # Examples
///
/// ```
/// use pg_explain::redact::redact_domain;
/// assert_eq!(redact_domain("example.com"), "e***e.com");
/// assert_eq!(redact_domain("a"), "a");
/// assert_eq!(redact_domain("ab"), "ab");
/// ```
pub fn redact_domain(domain: &str) -> String {
    let labels: Vec<&str> = domain.split('.').collect();
    if labels.is_empty() {
        return domain.to_string();
    }
    let tld_index = labels.len() - 1;
    let redacted: Vec<String> = labels
        .iter()
        .enumerate()
        .map(|(i, label)| {
            if i == tld_index {
                label.to_string() // Preserve TLD as-is
            } else {
                redact_label(label)
            }
        })
        .collect();
    redacted.join(".")
}

/// Redact a single domain label, preserving first and last character.
fn redact_label(label: &str) -> String {
    let len = label.len();
    if len <= 2 {
        label.to_string()
    } else {
        let first = &label[..1];
        let last = &label[len - 1..];
        format!("{}***{}", first, last)
    }
}

/// Redact a path component for safe display.
///
/// Shows the first and last segment portions with the middle redacted.
pub fn redact_path(path: &str) -> String {
    if path.len() < 5 {
        return "***".to_string();
    }
    let segments: Vec<&str> = path.split('/').filter(|s| !s.is_empty()).collect();
    if segments.is_empty() {
        return "***".to_string();
    }
    if segments.len() == 1 {
        let s = segments[0];
        if s.len() <= 4 {
            return format!("{}***", &s[..1]);
        }
        return format!("{}***{}", &s[..1], &s[s.len() - 1..]);
    }
    let first = segments[0];
    let last = segments[segments.len() - 1];
    let redacted_first = redact_label(first);
    let redacted_last = redact_label(last);
    if segments.len() == 2 {
        format!("{}/***/{}", redacted_first, redacted_last)
    } else {
        format!("{}/***/***/{}", redacted_first, redacted_last)
    }
}

/// Redact a query parameter name for safe display.
pub fn redact_param_name(name: &str) -> String {
    redact_label(name)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_redact_domain_simple() {
        assert_eq!(redact_domain("example.com"), "e***e.com");
    }

    #[test]
    fn test_redact_domain_subdomain() {
        assert_eq!(redact_domain("www.example.com"), "w***w.e***e.com");
    }

    #[test]
    fn test_redact_domain_short_label() {
        // TLD "de" length <= 2, preserved. "ab" length <= 2, preserved.
        assert_eq!(redact_domain("ab.de"), "ab.de");
    }

    #[test]
    fn test_redact_domain_single_char() {
        assert_eq!(redact_domain("a"), "a");
    }

    #[test]
    fn test_redact_domain_two_chars() {
        assert_eq!(redact_domain("ab"), "ab");
    }

    #[test]
    fn test_redact_path_single_segment() {
        let r = redact_path("login");
        assert_eq!(r, "l***n");
    }

    #[test]
    fn test_redact_path_multi_segment() {
        let r = redact_path("secure/login/verify");
        assert_eq!(r, "s***e/***/***/v***y");
    }

    #[test]
    fn test_redact_path_two_segments() {
        let r = redact_path("secure/admin");
        assert_eq!(r, "s***e/***/a***n");
    }

    #[test]
    fn test_redact_path_short() {
        assert_eq!(redact_path("a/b"), "***");
    }

    #[test]
    fn test_redact_param_name() {
        let r = redact_param_name("token");
        assert_eq!(r, "t***n");
    }
}
