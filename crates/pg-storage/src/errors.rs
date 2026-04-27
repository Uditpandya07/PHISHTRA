//! Storage error types for the `pg-storage` crate.
//!
//! Defines the `StorageError` enum that all storage adapter operations
//! return on failure. Errors are categorised into three families:
//! not-found, durability, and serialization.

use thiserror::Error;

/// Errors that can occur during storage operations.
///
/// Every method on the [`StorageAdapter`](crate::StorageAdapter) trait returns
/// `Result<_, StorageError>`, which enables platform consumers to handle
/// failures uniformly regardless of the underlying storage backend.
#[derive(Debug, Clone, PartialEq, Error)]
pub enum StorageError {
    /// The requested resource was not found (e.g., scan history entry,
    /// user rule, or pack metadata does not exist).
    #[error("resource not found: {0}")]
    NotFound(String),

    /// A durability or I/O error occurred while reading or writing to the
    /// underlying storage backend (e.g., disk full, file locked, database
    /// connection lost).
    #[error("storage durability error: {0}")]
    Durability(String),

    /// A serialization or deserialization error occurred while converting
    /// data to or from the storage format (e.g., malformed JSON, schema
    /// mismatch, type coercion failure).
    #[error("serialization error: {0}")]
    Serialization(String),
}

impl StorageError {
    /// Creates a `NotFound` error with a descriptive message.
    pub fn not_found(detail: impl Into<String>) -> Self {
        Self::NotFound(detail.into())
    }

    /// Creates a `Durability` error with a descriptive message.
    pub fn durability(detail: impl Into<String>) -> Self {
        Self::Durability(detail.into())
    }

    /// Creates a `Serialization` error with a descriptive message.
    pub fn serialization(detail: impl Into<String>) -> Self {
        Self::Serialization(detail.into())
    }
}

// ---------------------------------------------------------------------------
// Convenience conversions from common error types
// ---------------------------------------------------------------------------

impl From<std::io::Error> for StorageError {
    fn from(err: std::io::Error) -> Self {
        StorageError::Durability(err.to_string())
    }
}

impl From<serde_json::Error> for StorageError {
    fn from(err: serde_json::Error) -> Self {
        StorageError::Serialization(err.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_not_found() {
        let err = StorageError::not_found("scan result id-42");
        assert!(err.to_string().contains("scan result id-42"));
        assert!(matches!(err, StorageError::NotFound(_)));
    }

    #[test]
    fn test_durability() {
        let err = StorageError::durability("disk full");
        assert!(err.to_string().contains("disk full"));
        assert!(matches!(err, StorageError::Durability(_)));
    }

    #[test]
    fn test_serialization() {
        let err = StorageError::serialization("invalid UTF-8");
        assert!(err.to_string().contains("invalid UTF-8"));
        assert!(matches!(err, StorageError::Serialization(_)));
    }

    #[test]
    fn test_from_io_error() {
        let io_err = std::io::Error::new(std::io::ErrorKind::Other, "io failure");
        let storage_err: StorageError = io_err.into();
        assert!(matches!(storage_err, StorageError::Durability(_)));
        assert!(storage_err.to_string().contains("io failure"));
    }

    #[test]
    fn test_from_serde_error() {
        let serde_err = serde_json::from_str::<serde_json::Value>("invalid").unwrap_err();
        let storage_err: StorageError = serde_err.into();
        assert!(matches!(storage_err, StorageError::Serialization(_)));
    }

    #[test]
    fn test_clone_and_partial_eq() {
        let a = StorageError::not_found("entry");
        let b = StorageError::not_found("entry");
        assert_eq!(a, b);

        let c = StorageError::not_found("different");
        assert_ne!(a, c);
    }
}
