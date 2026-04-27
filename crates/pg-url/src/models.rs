//! URL data models for the `pg-url` crate.
//!
//! This module defines the core data structures used throughout the URL
//! parsing and normalization pipeline: raw parsed representations,
//! normalized representations, domain info, and redirect candidates.

use serde::{Deserialize, Serialize};

use std::fmt;

/// A parsed URL before normalization.
///
/// Preserves the original input for display purposes while providing
/// structured access to all URL components.
#[derive(Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ParsedUrl {
    /// The original input string.
    pub original: String,

    /// The URL scheme (e.g., "https", "http").
    pub scheme: String,

    /// Optional username from embedded credentials.
    pub username: Option<String>,

    /// Whether a password was present (never exposed in logs).
    pub has_password: bool,

    /// The decoded host string.
    pub host: String,

    /// The port number, if explicitly specified.
    pub port: Option<u16>,

    /// The path component.
    pub path: String,

    /// The raw query string (everything after '?' except fragment).
    pub query: Option<String>,

    /// Parsed query pairs.
    pub query_pairs: Vec<(String, Option<String>)>,

    /// The fragment component (everything after '#').
    pub fragment: Option<String>,
}

impl fmt::Debug for ParsedUrl {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("ParsedUrl")
            .field("original", &crate::redact_url(&self.original))
            .field("scheme", &self.scheme)
            .field("username", &self.username)
            .field("has_password", &self.has_password)
            .field("host", &self.host)
            .field("port", &self.port)
            .field("path", &self.path)
            .field("query", &self.query)
            .field("query_pairs", &self.query_pairs)
            .field("fragment", &self.fragment)
            .finish()
    }
}

/// A normalized, security-relevant representation of a URL.
///
/// This is the canonical form used by downstream components (feature
/// extraction, rule matching, policy decisions). It should be
/// deterministic: the same logical URL always produces the same
/// `NormalizedUrl`.
#[derive(Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct NormalizedUrl {
    /// The original input (preserved for display only).
    pub original: String,

    /// Normalized scheme (lowercase, defaults to "https" if absent in some contexts).
    pub scheme: String,

    /// Normalized host in lowercase ASCII (punycode form).
    pub normalized_host: String,

    /// The display-safe host form (Unicode where safe, punycode otherwise).
    pub display_host: String,

    /// Port number (None for default ports after normalization).
    pub port: Option<u16>,

    /// Normalized path with safe percent-decoding applied.
    pub normalized_path: String,

    /// Original path for display.
    pub original_path: String,

    /// Normalized query string (sorted key-value pairs).
    pub normalized_query: Option<String>,

    /// Original query string.
    pub original_query: Option<String>,

    /// Query parameter key-value pairs after normalization.
    pub query_pairs: Vec<(String, Option<String>)>,

    /// Fragment (retained for display, stripped from security evaluation).
    pub fragment: Option<String>,

    /// Domain information extracted from the host.
    pub domain_info: DomainInfo,

    /// Whether this URL uses HTTPS.
    pub is_https: bool,

    /// Whether the URL contains embedded credentials.
    pub has_credentials: bool,

    /// The host in decoded Unicode form (for display purposes).
    pub unicode_host: Option<String>,
}

impl fmt::Debug for NormalizedUrl {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("NormalizedUrl")
            .field("original", &crate::redact_url(&self.original))
            .field("scheme", &self.scheme)
            .field("normalized_host", &self.normalized_host)
            .field("display_host", &self.display_host)
            .field("port", &self.port)
            .field("normalized_path", &self.normalized_path)
            .field("original_path", &self.original_path)
            .field("normalized_query", &self.normalized_query)
            .field("original_query", &self.original_query)
            .field("query_pairs", &self.query_pairs)
            .field("fragment", &self.fragment)
            .field("domain_info", &self.domain_info)
            .field("is_https", &self.is_https)
            .field("has_credentials", &self.has_credentials)
            .field("unicode_host", &self.unicode_host)
            .finish()
    }
}


/// Structured domain information derived from a URL's host component.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DomainInfo {
    /// The registrable domain (eTLD+1). None for IP literals or bare localhost.
    pub registrable_domain: Option<String>,

    /// The top-level domain (e.g., "com", "org", "in").
    pub tld: Option<String>,

    /// The public suffix (eTLD) (e.g., "co.uk", "com").
    pub public_suffix: Option<String>,

    /// The subdomain portion (everything before the registrable domain).
    pub subdomain: Option<String>,

    /// All domain labels split by '.'.
    pub labels: Vec<String>,

    /// Number of subdomain levels.
    pub subdomain_count: usize,

    /// Whether the host is an IP address literal.
    pub is_ip_literal: bool,

    /// Whether the host is "localhost".
    pub is_localhost: bool,
}

/// A candidate redirect URL extracted from query parameters.
///
/// These are detected via common redirect parameter names. The candidate
/// URL is parsed but NOT automatically trusted — downstream policy must
/// decide whether to scan the redirect target.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RedirectCandidate {
    /// The parameter name that contained the redirect URL.
    pub param_name: String,

    /// The raw redirect URL string.
    pub raw_url: String,

    /// Whether the candidate was successfully parsed as a URL.
    pub parsed_successfully: bool,

    /// The parsed host of the redirect candidate, if available.
    pub target_host: Option<String>,

    /// The registrable domain of the redirect candidate, if available.
    pub target_registrable_domain: Option<String>,
}
