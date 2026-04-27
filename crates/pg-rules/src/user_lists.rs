//! User allowlist/blocklist module for the `pg-rules` crate.
//!
//! Manages user-defined allowlist and blocklist entries separately
//! from official compiled rules so that precedence can be enforced
//! correctly. The `UserListMatcher` type is implemented in `models.rs`
//! and re-exported here for organizational consistency.
//!
//! # Precedence
//!
//! - User blocklist has the highest precedence (overrides all other rules).
//! - User allowlist has the second-highest precedence, but can be overridden
//!   by critical OfficialBlock or MalwareDownload rules.

pub use crate::models::UserListMatcher;

/// Returns the module name for verification.
pub fn user_lists_module_name() -> &'static str {
    "user_lists"
}
