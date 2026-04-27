//! `pg-storage` — Storage interfaces and local data models for PhishGuard AI.
//!
//! This crate defines the [`StorageAdapter`] trait that all platform-specific
//! storage backends must implement, along with the [`UserRule`] data model
//! and the [`StorageError`] error type. It re-exports `ScanResult` and
//! `PackMetadata` types from their respective crates so platform consumers
//! can work with a single `pg-storage` dependency.
//!
//! # Architecture
//!
//! ```text
//! ┌─────────────────────────────────────────────────────────────┐
//! │  Platform Storage Backend (platform crate)                   │
//! │  e.g. InMemoryStorage, ChromeStorage, RoomStorage, Sqlite    │
//! │                                                              │
//! │  impl StorageAdapter {                                       │
//! │      store_scan_result()                                     │
//! │      get_scan_history()                                      │
//! │      clear_history()                                         │
//! │      set_user_rule()                                         │
//! │      get_user_rules()                                        │
//! │      get_pack_metadata()                                     │
//! │  }                                                            │
//! └─────────────────────────────────────────────────────────────┘
//!                              │
//!                              ▼
//! ┌─────────────────────────────────────────────────────────────┐
//! │  pg-storage (this crate)                                     │
//! │  - StorageAdapter trait                                      │
//! │  - UserRule model                                            │
//! │  - StorageError types                                        │
//! └─────────────────────────────────────────────────────────────┘
//! ```
//!
//! # Design Constraints
//!
//! - **No network calls**: Implementations must never contact external
//!   services. This crate has no HTTP client dependency.
//! - **Privacy-preserving**: Scan results and user rules must never be
//!   transmitted off-device.
//! - **No telemetry**: No analytics or crash-reporting in the storage path.
//!
//! # Usage
//!
//! ```rust,ignore
//! use pg_storage::{StorageAdapter, StorageError, UserRule, UserRuleAction};
//! use pg_core::models::ScanResult;
//!
//! fn example<S: StorageAdapter>(storage: &S) -> Result<(), StorageError> {
//!     // Store a scan result
//!     storage.store_scan_result(&my_scan_result)?;
//!
//!     // Retrieve the last 50 entries
//!     let recent = storage.get_scan_history(50, 0)?;
//!
//!     // Add a user block rule
//!     let rule = UserRule::new("evil.test", UserRuleAction::Block);
//!     storage.set_user_rule(rule)?;
//!
//!     // Get pack metadata
//!     let meta = storage.get_pack_metadata("pack-uuid-1234")?;
//!     Ok(())
//! }
//! ```

// Public modules
pub mod adapter;
pub mod errors;
pub mod in_memory;
pub mod models;

// Re-export public API
pub use adapter::StorageAdapter;
pub use in_memory::InMemoryStorage;
pub use errors::StorageError;
pub use models::{
    OverrideLogEntry, PackMetadata, ScanHistoryEntry, SettingsEntry, StorageScannerConfig,
    UserRule, UserRuleAction,
};

/// Returns the crate name for Sprint 0 smoke tests.
pub fn crate_name() -> &'static str {
    "pg-storage"
}

#[cfg(test)]
mod tests {
    #[test]
    fn smoke() {
        assert_eq!(crate::crate_name(), "pg-storage");
    }
}
