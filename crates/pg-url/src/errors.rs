//! URL parse error types for the `pg-url` crate.
//!
//! This module defines all error variants that can occur during URL parsing,
//! normalization, and canonicalization. Each variant includes a human-readable
//! description and, where appropriate, the offending input fragment.

use thiserror::Error;

/// Errors that can occur during URL parsing and normalization.
#[derive(Error, Debug, Clone, PartialEq, Eq)]
pub enum UrlParseError {
    /// The input string was empty.
    #[error("empty input: URL string must not be empty")]
    EmptyInput,

    /// The input exceeds the maximum allowed length.
    #[error("input too long: length {0} exceeds maximum of {1}")]
    TooLong(usize, usize),

    /// The URL is missing a host component where one is required.
    #[error("missing host: URL {0} requires a host component")]
    MissingHost(String),

    /// The URL contains an invalid or unsupported scheme.
    #[error("unsupported scheme: '{0}' is not supported")]
    UnsupportedScheme(String),

    /// The host component is invalid or could not be parsed.
    #[error("invalid host: {0}")]
    InvalidHost(String),

    /// The port component is invalid (non-numeric or out of range).
    #[error("invalid port: '{0}' is not a valid port number")]
    InvalidPort(String),

    /// Invalid percent-encoding encountered.
    #[error("invalid percent encoding at position {0}: '{1}'")]
    InvalidPercentEncoding(usize, String),

    /// Invalid or failed IDN/punycode conversion.
    #[error("invalid IDN: {0}")]
    InvalidIdn(String),

    /// The input could not be interpreted as a URL.
    #[error("invalid URL format: {0}")]
    InvalidFormat(String),

    /// A URL component exceeded its maximum allowed length.
    #[error("component too long: {0} exceeds maximum of {1} characters")]
    ComponentTooLong(String, usize),

    /// The URL contains embedded credentials (detected for policy reasons).
    #[error("URL contains embedded credentials")]
    EmbeddedCredentials,
}

/// Maximum length for a URL input string.
pub const MAX_URL_LENGTH: usize = 8192;

/// Maximum length for any single URL component.
pub const MAX_COMPONENT_LENGTH: usize = 2048;
