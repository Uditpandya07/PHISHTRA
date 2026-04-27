//! Scan context re-exports for the `pg-core` crate.
//!
//! Re-exports `ScanContext` and `ContextFeatures` from `pg-features::models`
//! so that platform consumers can construct scan contexts without depending
//! directly on `pg-features`.
//!
//! # Usage
//!
//! ```rust
//! use pg_core::context::ScanContext;
//!
//! let ctx = ScanContext::BrowserClick;
//! ```

/// Re-export of `ScanContext` from `pg-features::models`.
pub use pg_features::models::ScanContext;

/// Re-export of `ContextFeatures` from `pg-features::models`.
pub use pg_features::models::ContextFeatures;
