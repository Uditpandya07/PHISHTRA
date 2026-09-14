//! Storage adapter trait for the `pg-storage` crate.
//!
//! Defines the `StorageAdapter` trait that all platform-specific storage
//! backends must implement. This trait provides a uniform interface for
//! scanning history, user-defined allow/block rules, and pack metadata
//! persistence, abstracting over in-memory, SQLite, Room, or other backends.

use pg_core::models::ScanResult;
use pg_update::models::PackMetadata;

use crate::errors::StorageError;
use crate::models::{DiagnosticsReport, ErrorLogEntry, UserRule};

/// A generic storage adapter that provides persistence for scan history,
/// user-defined rules, and pack metadata.
///
/// Platform consumers (browser, Android, iOS, desktop) implement this trait
/// using their platform-native storage backend:
///
/// - **Browser**: `chrome.storage.local` (via a wrapper).
/// - **Android**: Room database.
/// - **Desktop**: SQLite via `rusqlite`.
/// - **iOS**: Core Data or similar.
///
/// # Design Constraints
///
/// - **No network calls**: Implementations must never contact external
///   services during any storage operation.
/// - **Deterministic**: `get_scan_history` and `get_user_rules` must return
///   results in a consistent, predictable order (newest-first for history).
/// - **Privacy-preserving**: Scan results and user rules must not be
///   transmitted off-device. Implementations should ensure no accidental
///   sync to cloud services.
pub trait StorageAdapter {
    /// Store a scan result in local history.
    ///
    /// The implementation should deduplicate identical results where
    /// practical (e.g., same URL + timestamp) and respect the maximum
    /// history entry limit configured by the user.
    ///
    /// # Errors
    ///
    /// Returns `StorageError::Durability` if the underlying storage fails.
    /// Returns `StorageError::Serialization` if the scan result cannot be
    /// serialised for storage.
    fn store_scan_result(&self, result: &ScanResult) -> Result<(), StorageError>;

    /// Retrieve a paginated list of recent scan results.
    ///
    /// Results should be returned in reverse chronological order (newest
    /// first). If `limit` is 0, an empty vector is returned. If `offset`
    /// exceeds the number of available entries, an empty vector is returned.
    ///
    /// # Arguments
    ///
    /// * `limit` — Maximum number of results to return.
    /// * `offset` — Number of results to skip (for pagination).
    ///
    /// # Errors
    ///
    /// Returns `StorageError::Durability` if the underlying storage fails.
    fn get_scan_history(&self, limit: u32, offset: u32) -> Result<Vec<ScanResult>, StorageError>;

    /// Clear all scan history.
    ///
    /// This is a destructive operation. After calling this method,
    /// `get_scan_history` should return an empty vector for any parameters.
    ///
    /// # Errors
    ///
    /// Returns `StorageError::Durability` if the underlying storage fails.
    fn clear_history(&self) -> Result<(), StorageError>;

    /// Add or update a user-defined allow or block rule.
    ///
    /// If a rule with the same domain already exists, its action and
    /// timestamp are updated to the values provided (upsert semantics).
    ///
    /// # Arguments
    ///
    /// * `rule` — The user-defined rule to store.
    ///
    /// # Errors
    ///
    /// Returns `StorageError::Durability` if the underlying storage fails.
    /// Returns `StorageError::Serialization` if the rule cannot be serialised.
    fn set_user_rule(&self, rule: UserRule) -> Result<(), StorageError>;

    /// Retrieve all user-defined allow and block rules.
    ///
    /// The order is not guaranteed to be stable across calls.
    /// Returns an empty vector if no rules have been set.
    ///
    /// # Errors
    ///
    /// Returns `StorageError::Durability` if the underlying storage fails.
    fn get_user_rules(&self) -> Result<Vec<UserRule>, StorageError>;

    /// Retrieve metadata for a previously activated pack.
    ///
    /// # Arguments
    ///
    /// * `pack_id` — The unique identifier of the pack (UUID format).
    ///
    /// # Errors
    ///
    /// Returns `StorageError::NotFound` if no pack with the given ID exists.
    /// Returns `StorageError::Durability` if the underlying storage fails.
    fn get_pack_metadata(&self, pack_id: &str) -> Result<PackMetadata, StorageError>;

    /// Record a redacted error log entry for diagnostics.
    ///
    /// The `message` MUST already be redacted before being passed to this
    /// method — it should contain no raw URLs, domain names, or user data.
    ///
    /// Implementations should keep at most the last 50 error entries,
    /// dropping the oldest when the limit is exceeded.
    ///
    /// # Arguments
    ///
    /// * `entry` — The redacted error log entry to record.
    ///
    /// # Errors
    ///
    /// Returns `StorageError::Durability` if the underlying storage fails.
    fn record_error(&self, entry: ErrorLogEntry) -> Result<(), StorageError>;

    /// Export a privacy-redacted diagnostics report.
    ///
    /// The returned [`DiagnosticsReport`] contains scanner configuration,
    /// active pack versions, scan counts, redacted error logs, and storage
    /// usage — but **never** raw URLs, user domains, or sensitive data.
    ///
    /// # Privacy Contract
    ///
    /// - All URLs in the output are replaced with `[REDACTED]`.
    /// - User rules are exported as counts only (allow count, block count).
    /// - Error messages must not contain user data.
    ///
    /// # Errors
    ///
    /// Returns `StorageError::Durability` if the underlying storage fails.
    fn export_diagnostics(&self) -> Result<DiagnosticsReport, StorageError>;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;
    use pg_core::models::ScanResult;
    use pg_policy::decision::{RiskAction, RiskDecision, RiskLevel};
    use pg_update::models::PackMetadata;
    use pg_url::models::{DomainInfo, NormalizedUrl, ParsedUrl};

    use crate::UserRuleAction;

    /// A simple in-memory storage adapter for testing the trait contract.
    struct TestStorage {
        history: Vec<ScanResult>,
        rules: Vec<UserRule>,
        pack_meta: Vec<PackMetadata>,
        error_log: Vec<ErrorLogEntry>,
        scan_count: u64,
    }

    impl TestStorage {
        fn new() -> Self {
            Self {
                history: Vec::new(),
                rules: Vec::new(),
                pack_meta: Vec::new(),
                error_log: Vec::new(),
                scan_count: 0,
            }
        }
    }

    impl StorageAdapter for TestStorage {
        fn store_scan_result(&self, _result: &ScanResult) -> Result<(), StorageError> {
            // Immutable test — not actually storing; trait methods take &self
            // to allow interior mutability via RefCell/Mutex in real impls.
            // For this test we just validate the trait compiles and returns OK.
            Ok(())
        }

        fn get_scan_history(
            &self,
            _limit: u32,
            _offset: u32,
        ) -> Result<Vec<ScanResult>, StorageError> {
            Ok(self.history.clone())
        }

        fn clear_history(&self) -> Result<(), StorageError> {
            Ok(())
        }

        fn set_user_rule(&self, _rule: UserRule) -> Result<(), StorageError> {
            Ok(())
        }

        fn get_user_rules(&self) -> Result<Vec<UserRule>, StorageError> {
            Ok(self.rules.clone())
        }

        fn get_pack_metadata(&self, _pack_id: &str) -> Result<PackMetadata, StorageError> {
            if self.pack_meta.is_empty() {
                Err(StorageError::not_found("pack not found"))
            } else {
                Ok(self.pack_meta[0].clone())
            }
        }

        fn record_error(&self, entry: ErrorLogEntry) -> Result<(), StorageError> {
            // Just validate the trait compiles; not actually storing here
            let _ = entry;
            Ok(())
        }

        fn export_diagnostics(&self) -> Result<DiagnosticsReport, StorageError> {
            let report = DiagnosticsReport {
                scanner_config: crate::models::StorageScannerConfig::default(),
                rule_pack_versions: self
                    .pack_meta
                    .iter()
                    .map(|m| (m.pack_id.clone(), m.version.clone()))
                    .collect(),
                scan_count: self.scan_count,
                last_scan_timestamp: None,
                error_log: self.error_log.clone(),
                storage_usage_bytes: 0,
                user_rule_counts: crate::models::UserRuleCounts {
                    allow_count: 0,
                    block_count: 0,
                },
            };
            Ok(report)
        }
    }

    fn make_placeholder_domain() -> DomainInfo {
        DomainInfo {
            registrable_domain: Some("example.com".to_string()),
            tld: Some("com".to_string()),
            public_suffix: Some("com".to_string()),
            subdomain: None,
            labels: vec!["example".to_string(), "com".to_string()],
            subdomain_count: 0,
            is_ip_literal: false,
            is_localhost: false,
        }
    }

    fn make_placeholder_normalized() -> NormalizedUrl {
        NormalizedUrl {
            original: "https://example.com".to_string(),
            scheme: "https".to_string(),
            normalized_host: "example.com".to_string(),
            display_host: "example.com".to_string(),
            port: None,
            normalized_path: "/".to_string(),
            original_path: "/".to_string(),
            normalized_query: None,
            original_query: None,
            query_pairs: vec![],
            fragment: None,
            domain_info: make_placeholder_domain(),
            is_https: true,
            has_credentials: false,
            unicode_host: None,
        }
    }

    fn make_placeholder_parsed() -> ParsedUrl {
        ParsedUrl {
            original: "https://example.com".to_string(),
            scheme: "https".to_string(),
            username: None,
            has_password: false,
            host: "example.com".to_string(),
            port: None,
            path: "/".to_string(),
            query: None,
            query_pairs: vec![],
            fragment: None,
        }
    }

    fn make_safe_result() -> ScanResult {
        let decision = RiskDecision {
            input_url: "https://example.com".to_string(),
            normalized_host: "example.com".to_string(),
            registrable_domain: Some("example.com".to_string()),
            risk_level: RiskLevel::Safe,
            numeric_score: 0.0,
            action: RiskAction::Allow,
            reasons: vec![],
            matched_signals: vec![],
            override_requirement: None,
            policy_version: "1.0.0".to_string(),
            pack_versions: vec![],
        };
        ScanResult {
            decision,
            normalized_url: make_placeholder_normalized(),
            parsed_url: make_placeholder_parsed(),
            rule_match_count: 0,
            scan_duration_ms: Some(5),
        }
    }

    #[test]
    fn test_trait_compiles_and_returns_ok() {
        let storage = TestStorage::new();
        let result = make_safe_result();
        let rule = UserRule::new_with_timestamp(
            "example.com",
            UserRuleAction::Allow,
            "2026-04-27T12:00:00Z",
        );

        assert!(storage.store_scan_result(&result).is_ok());
        assert!(storage.clear_history().is_ok());
        assert!(storage.set_user_rule(rule).is_ok());
    }

    #[test]
    fn test_get_scan_history_empty() {
        let storage = TestStorage::new();
        let history = storage.get_scan_history(10, 0).expect("should succeed");
        assert!(history.is_empty());
    }

    #[test]
    fn test_get_user_rules_empty() {
        let storage = TestStorage::new();
        let rules = storage.get_user_rules().expect("should succeed");
        assert!(rules.is_empty());
    }

    #[test]
    fn test_get_pack_metadata_not_found() {
        let storage = TestStorage::new();
        let err = storage.get_pack_metadata("nonexistent-pack").unwrap_err();
        assert!(matches!(err, StorageError::NotFound(_)));
    }

    #[test]
    fn test_trait_object_compatibility() {
        // Verify that StorageAdapter can be used as a trait object
        let storage: &dyn StorageAdapter = &TestStorage::new();
        let result = make_safe_result();
        assert!(storage.store_scan_result(&result).is_ok());
        assert!(storage.clear_history().is_ok());
    }
}
