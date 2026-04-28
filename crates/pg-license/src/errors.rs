//! License error types for the PhishGuard licensing client.
//!
//! This module defines the [`LicenseError`] enum that all licensing client
//! operations return. The error types are designed to be:
//!
//! - **Actionable**: Each variant describes what went wrong and hints at the
//!   recovery action the platform UI should present.
//! - **Privacy-preserving**: Error messages never expose raw device identifiers,
//!   license keys (beyond prefix), or user credentials.
//! - **Serialisable**: All errors implement `serde::Serialize` for FFI/JSON
//!   transport to platform layers.

use serde::{Deserialize, Serialize};

/// Errors that can occur during licensing client operations.
///
/// These errors cover validation, network, and licence state issues that
/// platform UIs need to display to the user with appropriate recovery actions.
///
/// # Error Hierarchy
///
/// ```text
/// LicenseError
/// ├── NetworkError           — HTTP/dns/timeout failures contacting licensing service
/// ├── InvalidLicenseKey      — Key format or UUID validation failure
/// ├── DeviceMismatch         — License bound to a different device
/// ├── LicenseExpired         — 30-day trial or paid license has expired
/// ├── LicenseRevoked         — License administratively revoked
/// ├── LicenseRegenerated     — Old key invalid; new key exists
/// ├── RegenerationLimitReached — Max regenerations (3) exceeded
/// ├── LicenseNotFound        — Key doesn't exist on server
/// ├── ActivationFailed       — Generic activation error (with message)
/// ├── CacheError             — Local cache read/write failure
/// ├── DeviceFingerprintError — Fingerprint derivation failure
/// └── InternalError          — Unexpected error (serialization, etc.)
/// ```
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", content = "message")]
pub enum LicenseError {
    /// A network error occurred while contacting the licensing service.
    ///
    /// **Recovery:** Retry the operation after checking network connectivity.
    /// Show a "Connection failed" message with a Retry button.
    ///
    /// Examples: DNS resolution failure, connection timeout, TLS error.
    NetworkError(String),

    /// The provided license key is not in a valid UUID format.
    ///
    /// **Recovery:** Prompt the user to re-enter the key, checking for typos.
    ///
    /// Example: "abc-def-ghi" (wrong format), "123" (too short).
    InvalidLicenseKey(String),

    /// The license is bound to a different device fingerprint.
    ///
    /// **Recovery:** Show a "Wrong device" message. If the user has genuinely
    /// changed devices, direct them to the admin portal or in-app regeneration
    /// flow to reset the binding.
    DeviceMismatch(String),

    /// The license has expired (30-day trial or paid period).
    ///
    /// **Recovery:** Show an "Expired" message with a renewal/purchase CTA.
    LicenseExpired(String),

    /// The license key has been administratively revoked.
    ///
    /// **Recovery:** Show a "Revoked" message. Direct the user to contact
    /// support for assistance.
    LicenseRevoked(String),

    /// The license key has been regenerated (old key is invalid).
    ///
    /// **Recovery:** Inform the user that the old key is no longer valid.
    /// If the user still has access to the new key, they can enter it.
    /// Otherwise, direct them to the regeneration flow.
    LicenseRegenerated(String),

    /// The regeneration limit for this license has been reached.
    ///
    /// **Recovery:** Inform the user they've used all available regenerations
    /// (default 3). Direct them to purchase a new license.
    RegenerationLimitReached(String),

    /// The license key was not found on the server.
    ///
    /// **Recovery:** Prompt the user to check the key for typos or purchase
    /// a new license if they don't have one.
    LicenseNotFound(String),

    /// Generic activation error.
    ///
    /// **Recovery:** Show the embedded message to the user with a Retry button.
    /// If the error persists, direct to support.
    ActivationFailed(String),

    /// Local license cache read or write error.
    ///
    /// **Recovery:** Clear the local cache and re-validate. If the error
    /// persists, suggest reinstallation.
    CacheError(String),

    /// Device fingerprint derivation failed.
    ///
    /// **Recovery:** Show a "Device identification failed" message.
    /// This is typically a platform-specific issue.
    DeviceFingerprintError(String),

    /// An unexpected internal error occurred.
    ///
    /// **Recovery:** Show a generic "Something went wrong" message with a
    /// Retry button. Log the original error for diagnostics.
    InternalError(String),
}

impl LicenseError {
    /// Returns a human-readable summary of the error suitable for UI display.
    ///
    /// ```rust
    /// use pg_license::LicenseError;
    ///
    /// let err = LicenseError::NetworkError("Connection refused".to_string());
    /// assert_eq!(err.summary(), "Network error");
    ///
    /// let err = LicenseError::LicenseExpired("Trial has ended".to_string());
    /// assert_eq!(err.summary(), "License expired");
    /// ```
    pub fn summary(&self) -> &'static str {
        match self {
            LicenseError::NetworkError(_) => "Network error",
            LicenseError::InvalidLicenseKey(_) => "Invalid license key",
            LicenseError::DeviceMismatch(_) => "Device mismatch",
            LicenseError::LicenseExpired(_) => "License expired",
            LicenseError::LicenseRevoked(_) => "License revoked",
            LicenseError::LicenseRegenerated(_) => "License regenerated",
            LicenseError::RegenerationLimitReached(_) => "Regeneration limit reached",
            LicenseError::LicenseNotFound(_) => "License not found",
            LicenseError::ActivationFailed(_) => "Activation failed",
            LicenseError::CacheError(_) => "Cache error",
            LicenseError::DeviceFingerprintError(_) => "Device identification error",
            LicenseError::InternalError(_) => "Internal error",
        }
    }

    /// Returns ``true`` if the error is recoverable by retrying the operation.
    ///
    /// Network errors and cache errors are generally retryable.
    /// Invalid keys, expired/revoked licenses, and device mismatches require
    /// user action and should not be automatically retried.
    ///
    /// ```rust
    /// use pg_license::LicenseError;
    ///
    /// assert!(LicenseError::NetworkError("timeout".into()).is_retryable());
    /// assert!(!LicenseError::LicenseExpired("expired".into()).is_retryable());
    /// assert!(!LicenseError::DeviceMismatch("wrong device".into()).is_retryable());
    /// ```
    pub fn is_retryable(&self) -> bool {
        matches!(
            self,
            LicenseError::NetworkError(_)
                | LicenseError::CacheError(_)
                | LicenseError::ActivationFailed(_)
                | LicenseError::InternalError(_)
        )
    }
}

impl std::fmt::Display for LicenseError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        let msg = match self {
            LicenseError::NetworkError(m)
            | LicenseError::InvalidLicenseKey(m)
            | LicenseError::DeviceMismatch(m)
            | LicenseError::LicenseExpired(m)
            | LicenseError::LicenseRevoked(m)
            | LicenseError::LicenseRegenerated(m)
            | LicenseError::RegenerationLimitReached(m)
            | LicenseError::LicenseNotFound(m)
            | LicenseError::ActivationFailed(m)
            | LicenseError::CacheError(m)
            | LicenseError::DeviceFingerprintError(m)
            | LicenseError::InternalError(m) => m,
        };
        write!(f, "[{}] {}", self.summary(), msg)
    }
}

impl std::error::Error for LicenseError {}

/// Convenience conversion from a string to `LicenseError::InternalError`.
impl From<String> for LicenseError {
    fn from(msg: String) -> Self {
        LicenseError::InternalError(msg)
    }
}

/// Convenience conversion from a static string to `LicenseError::InternalError`.
impl From<&str> for LicenseError {
    fn from(msg: &str) -> Self {
        LicenseError::InternalError(msg.to_string())
    }
}
