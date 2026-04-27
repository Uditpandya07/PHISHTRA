//! Error types for the `pg-update` crate.
//!
//! Defines all error variants that can occur during pack loading,
//! verification, staging, activation, and rollback operations.

use std::fmt;

/// Errors that can occur in the update/pack management system.
#[derive(Debug, Clone, PartialEq)]
pub enum PackError {
    /// The pack file could not be found or opened.
    IoError(String),
    /// The pack data is corrupted or incomplete.
    CorruptedPack(String),
    /// The pack signature is missing, invalid, or cannot be verified.
    SignatureFailure(String),
    /// The pack version is not compatible with the current application or core.
    VersionMismatch(String),
    /// The pack format or schema version is not supported.
    UnsupportedVersion(String),
    /// The pack data is incomplete or truncated.
    IncompleteData(String),
    /// A pack with the same ID already exists and cannot be overridden.
    AlreadyExists(String),
    /// The pack was not found in the registry.
    NotFound(String),
    /// Rollback is not available (no previous pack to revert to).
    RollbackUnavailable(String),
    /// Staging operation failed (e.g., temp directory creation).
    StagingFailed(String),
    /// Activation operation failed.
    ActivationFailed(String),
    /// Deserialization or JSON parsing error.
    DeserializationError(String),
    /// A general or unexpected error occurred.
    General(String),
}

impl fmt::Display for PackError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            PackError::IoError(msg) => write!(f, "I/O error: {}", msg),
            PackError::CorruptedPack(msg) => write!(f, "Corrupted pack: {}", msg),
            PackError::SignatureFailure(msg) => write!(f, "Signature verification failed: {}", msg),
            PackError::VersionMismatch(msg) => write!(f, "Version mismatch: {}", msg),
            PackError::UnsupportedVersion(v) => write!(f, "Unsupported pack version: {}", v),
            PackError::IncompleteData(msg) => write!(f, "Incomplete pack data: {}", msg),
            PackError::AlreadyExists(id) => write!(f, "Pack '{}' already exists", id),
            PackError::NotFound(id) => write!(f, "Pack '{}' not found", id),
            PackError::RollbackUnavailable(msg) => write!(f, "Rollback unavailable: {}", msg),
            PackError::StagingFailed(msg) => write!(f, "Staging failed: {}", msg),
            PackError::ActivationFailed(msg) => write!(f, "Activation failed: {}", msg),
            PackError::DeserializationError(msg) => write!(f, "Deserialization error: {}", msg),
            PackError::General(msg) => write!(f, "Update error: {}", msg),
        }
    }
}

impl std::error::Error for PackError {}

impl From<std::io::Error> for PackError {
    fn from(e: std::io::Error) -> Self {
        PackError::IoError(e.to_string())
    }
}

impl From<serde_json::Error> for PackError {
    fn from(e: serde_json::Error) -> Self {
        PackError::DeserializationError(e.to_string())
    }
}
