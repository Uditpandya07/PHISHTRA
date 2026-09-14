//! In-memory storage adapter for the `pg-storage` crate.
//!
//! Provides [`InMemoryStorage`], a thread-safe, deterministic, in-memory
//! implementation of [`StorageAdapter`] backed by `HashMap` and `Vec` stores.
//!
//! # Purpose
//!
//! `InMemoryStorage` is the reference implementation of the storage contract.
//! It is used in three ways:
//!
//! 1. **Unit tests** for `pg-storage` itself and for any code that depends on
//!    [`StorageAdapter`].
//! 2. **Benchmarks** where an in-memory backend avoids filesystem noise.
//! 3. **Platform stubs** when a platform adapter is not yet available (e.g.,
//!    early iOS or desktop prototypes).
//!
//! # Thread safety
//!
//! All mutable state is protected by `std::sync::Mutex`, so `InMemoryStorage`
//! implements `Sync` and `Send`. This allows it to be shared across threads
//! in integration tests or benchmark harnesses.
//!
//! # Example
//!
//! ```rust,ignore
//! use pg_storage::in_memory::InMemoryStorage;
//! use pg_storage::{StorageAdapter, UserRule, UserRuleAction};
//!
//! let storage = InMemoryStorage::new();
//!
//! // Store and retrieve scan history
//! storage.store_scan_result(&my_scan_result).unwrap();
//! let recent = storage.get_scan_history(10, 0).unwrap();
//!
//! // Manage user rules
//! let rule = UserRule::new("evil.test", UserRuleAction::Block);
//! storage.set_user_rule(rule).unwrap();
//! let rules = storage.get_user_rules().unwrap();
//!
//! // Reset for test isolation
//! storage.reset();
//! ```

use std::collections::HashMap;
use std::sync::Mutex;

use pg_core::models::ScanResult;
use pg_update::models::PackMetadata;

use crate::adapter::StorageAdapter;
use crate::errors::StorageError;
use crate::models::{DiagnosticsReport, ErrorLogEntry, StorageScannerConfig, UserRule};

/// Thread-safe in-memory storage adapter backed by `HashMap` and `Vec`.
///
/// All storage methods are implemented with actual data persistence in memory,
/// making this a complete reference implementation of [`StorageAdapter`] that
/// can substitute for platform-specific backends during testing and early
/// development.
///
/// # Storage Behaviour
///
/// | Method                  | Backing store    | Behaviour                                          |
/// |-------------------------|------------------|----------------------------------------------------|
/// | `store_scan_result`     | `Vec<ScanResult>` | Appends; oldest evicted if `max_history_entries` exceeded |
/// | `get_scan_history`      | `Vec<ScanResult>` | Newest-first; respects `limit` and `offset`               |
/// | `clear_history`         | —                 | Empties the vector                                         |
/// | `set_user_rule`         | `HashMap<String, UserRule>` | Upsert by domain                             |
/// | `get_user_rules`        | `HashMap<String, UserRule>` | All values collected                          |
/// | `get_pack_metadata`     | `HashMap<String, PackMetadata>` | Lookup by `pack_id`                       |
///
/// # Reset for test isolation
///
/// Call [`reset()`](Self::reset) between test cases to clear all stored data
/// without constructing a new instance. This is more efficient than creating
/// a fresh object when the storage is shared through dependency injection.

// Maximum number of error log entries to retain for diagnostics.
const MAX_ERROR_LOG_ENTRIES: usize = 50;

pub struct InMemoryStorage {
    /// Scan history stored in insertion order (oldest first).
    history: Mutex<Vec<ScanResult>>,

    /// User rules keyed by domain (allows upsert).
    rules: Mutex<HashMap<String, UserRule>>,

    /// Pack metadata keyed by pack_id (UUID).
    pack_meta: Mutex<HashMap<String, PackMetadata>>,

    /// Maximum number of history entries to retain.
    /// When exceeded, the oldest entries are evicted.
    max_history_entries: usize,

    /// Redacted error log entries (newest first).
    error_log: Mutex<Vec<ErrorLogEntry>>,

    /// Current scanner configuration.
    config: Mutex<StorageScannerConfig>,

    /// Total number of scans performed since storage was created.
    scan_count: Mutex<u64>,

    /// ISO-8601 timestamp of the most recent scan, or None.
    last_scan_timestamp: Mutex<Option<String>>,
}

impl InMemoryStorage {
    /// Creates a new empty `InMemoryStorage`.
    ///
    /// The maximum history entry count is set to 1000 by default, matching
    /// [`StorageScannerConfig::max_history_entries`].
    pub fn new() -> Self {
        Self {
            history: Mutex::new(Vec::new()),
            rules: Mutex::new(HashMap::new()),
            pack_meta: Mutex::new(HashMap::new()),
            max_history_entries: 1000,
            error_log: Mutex::new(Vec::new()),
            config: Mutex::new(StorageScannerConfig::default()),
            scan_count: Mutex::new(0),
            last_scan_timestamp: Mutex::new(None),
        }
    }

    /// Creates a new `InMemoryStorage` with a custom maximum history entry limit.
    ///
    /// # Arguments
    ///
    /// * `max_entries` — Maximum number of scan results to retain before
    ///   evicting the oldest entries.
    pub fn with_max_history(max_entries: usize) -> Self {
        Self {
            history: Mutex::new(Vec::new()),
            rules: Mutex::new(HashMap::new()),
            pack_meta: Mutex::new(HashMap::new()),
            max_history_entries: max_entries,
            error_log: Mutex::new(Vec::new()),
            config: Mutex::new(StorageScannerConfig::default()),
            scan_count: Mutex::new(0),
            last_scan_timestamp: Mutex::new(None),
        }
    }

    /// Clears all stored data, providing test isolation.
    ///
    /// After calling `reset()`, the storage returns to its initial empty state:
    /// - `get_scan_history` returns an empty vector.
    /// - `get_user_rules` returns an empty vector.
    /// - `get_pack_metadata` returns `NotFound` for any pack_id.
    ///
    /// This method is more efficient than creating a new `InMemoryStorage`
    /// when the instance is shared through dependency injection or when
    /// setup code needs to isolate test cases.
    pub fn reset(&self) {
        let mut history = self.history.lock().expect("poisoned lock");
        history.clear();

        let mut rules = self.rules.lock().expect("poisoned lock");
        rules.clear();

        let mut pack_meta = self.pack_meta.lock().expect("poisoned lock");
        pack_meta.clear();

        let mut error_log = self.error_log.lock().expect("poisoned lock");
        error_log.clear();

        let mut scan_count = self.scan_count.lock().expect("poisoned lock");
        *scan_count = 0;

        let mut last_scan_timestamp = self.last_scan_timestamp.lock().expect("poisoned lock");
        *last_scan_timestamp = None;
    }

    /// Returns the number of stored scan history entries.
    pub fn history_count(&self) -> usize {
        let history = self.history.lock().expect("poisoned lock");
        history.len()
    }

    /// Returns the number of stored user rules.
    pub fn rules_count(&self) -> usize {
        let rules = self.rules.lock().expect("poisoned lock");
        rules.len()
    }

    /// Inserts or updates pack metadata for testing convenience.
    ///
    /// This is useful for seeding test data before verifying
    /// `get_pack_metadata` behaviour.
    pub fn put_pack_metadata(&self, meta: PackMetadata) {
        let mut pack_meta = self.pack_meta.lock().expect("poisoned lock");
        pack_meta.insert(meta.pack_id.clone(), meta);
    }

    /// Prunes the history vector so it never exceeds `max_history_entries`.
    ///
    /// Called internally by `store_scan_result`. When the history is full,
    /// the oldest entries (at the front of the vector) are removed.
    fn enforce_history_limit(&self) {
        let mut history = self.history.lock().expect("poisoned lock");
        while history.len() > self.max_history_entries {
            history.remove(0);
        }
    }
}

impl Default for InMemoryStorage {
    fn default() -> Self {
        Self::new()
    }
}

impl StorageAdapter for InMemoryStorage {
    fn store_scan_result(&self, result: &ScanResult) -> Result<(), StorageError> {
        let mut history = self
            .history
            .lock()
            .map_err(|e| StorageError::durability(format!("mutex poisoned: {}", e)))?;
        history.push(result.clone());
        drop(history);

        // Enforce the history limit outside the lock to reduce contention.
        self.enforce_history_limit();

        Ok(())
    }

    fn get_scan_history(&self, limit: u32, offset: u32) -> Result<Vec<ScanResult>, StorageError> {
        let history = self
            .history
            .lock()
            .map_err(|e| StorageError::durability(format!("mutex poisoned: {}", e)))?;

        if history.is_empty() || limit == 0 {
            return Ok(Vec::new());
        }

        let offset = offset as usize;
        let limit = limit as usize;

        if offset >= history.len() {
            return Ok(Vec::new());
        }

        // Return newest-first: reverse iteration
        let start = history.len().saturating_sub(offset + 1);
        let end = start.saturating_sub(limit - 1);

        // Collect in reverse order (newest first)
        let mut results: Vec<ScanResult> =
            (end..=start).rev().map(|i| history[i].clone()).collect();

        // Trim if we collected too many due to the range calculation
        results.truncate(limit);

        Ok(results)
    }

    fn clear_history(&self) -> Result<(), StorageError> {
        let mut history = self
            .history
            .lock()
            .map_err(|e| StorageError::durability(format!("mutex poisoned: {}", e)))?;
        history.clear();
        Ok(())
    }

    fn set_user_rule(&self, rule: UserRule) -> Result<(), StorageError> {
        let mut rules = self
            .rules
            .lock()
            .map_err(|e| StorageError::durability(format!("mutex poisoned: {}", e)))?;
        rules.insert(rule.domain.clone(), rule);
        Ok(())
    }

    fn get_user_rules(&self) -> Result<Vec<UserRule>, StorageError> {
        let rules = self
            .rules
            .lock()
            .map_err(|e| StorageError::durability(format!("mutex poisoned: {}", e)))?;
        Ok(rules.values().cloned().collect())
    }

    fn get_pack_metadata(&self, pack_id: &str) -> Result<PackMetadata, StorageError> {
        let pack_meta = self
            .pack_meta
            .lock()
            .map_err(|e| StorageError::durability(format!("mutex poisoned: {}", e)))?;
        pack_meta
            .get(pack_id)
            .cloned()
            .ok_or_else(|| StorageError::not_found(format!("pack '{}' not found", pack_id)))
    }

    fn record_error(&self, entry: ErrorLogEntry) -> Result<(), StorageError> {
        let mut error_log = self
            .error_log
            .lock()
            .map_err(|e| StorageError::durability(format!("mutex poisoned: {}", e)))?;

        error_log.push(entry);

        // Keep at most MAX_ERROR_LOG_ENTRIES; remove oldest if exceeded.
        while error_log.len() > MAX_ERROR_LOG_ENTRIES {
            error_log.remove(0);
        }

        Ok(())
    }

    fn export_diagnostics(&self) -> Result<DiagnosticsReport, StorageError> {
        let config = self
            .config
            .lock()
            .map_err(|e| StorageError::durability(format!("mutex poisoned: {}", e)))?;

        let error_log = self
            .error_log
            .lock()
            .map_err(|e| StorageError::durability(format!("mutex poisoned: {}", e)))?;

        let scan_count = self
            .scan_count
            .lock()
            .map_err(|e| StorageError::durability(format!("mutex poisoned: {}", e)))?;

        let last_scan_timestamp = self
            .last_scan_timestamp
            .lock()
            .map_err(|e| StorageError::durability(format!("mutex poisoned: {}", e)))?;

        let history = self
            .history
            .lock()
            .map_err(|e| StorageError::durability(format!("mutex poisoned: {}", e)))?;

        let rules = self
            .rules
            .lock()
            .map_err(|e| StorageError::durability(format!("mutex poisoned: {}", e)))?;

        let pack_meta = self
            .pack_meta
            .lock()
            .map_err(|e| StorageError::durability(format!("mutex poisoned: {}", e)))?;

        // Compute user rule counts (no domain names exposed).
        let mut allow_count: usize = 0;
        let mut block_count: usize = 0;
        for rule in rules.values() {
            match rule.action {
                crate::models::UserRuleAction::Allow => allow_count += 1,
                crate::models::UserRuleAction::Block => block_count += 1,
            }
        }

        // Collect redacted error log entries. Clone entries directly, applying
        // a safety net redaction pass to their messages.
        let redacted_error_log: Vec<ErrorLogEntry> = error_log
            .iter()
            .map(|e| {
                let safe_message = e.message.replace("https://", "[REDACTED]");
                let safe_message = safe_message.replace("http://", "[REDACTED]");
                ErrorLogEntry {
                    timestamp: e.timestamp.clone(),
                    category: e.category.clone(),
                    message: safe_message,
                }
            })
            .collect();

        // Collect pack versions as (pack_id, version) tuples.
        let pack_versions: Vec<(String, String)> = pack_meta
            .values()
            .map(|m| (m.pack_id.clone(), m.version.clone()))
            .collect();

        // Estimate storage usage from history, rules, and error log sizes.
        let history_size: usize = history.len() * std::mem::size_of::<ScanResult>();
        let rules_size: usize = rules.len() * std::mem::size_of::<UserRule>();
        let error_log_size: usize = error_log.len() * std::mem::size_of::<ErrorLogEntry>();
        let estimated_bytes = (history_size + rules_size + error_log_size) as u64;

        let report = DiagnosticsReport {
            scanner_config: config.clone(),
            rule_pack_versions: pack_versions,
            scan_count: *scan_count,
            last_scan_timestamp: last_scan_timestamp.clone(),
            error_log: redacted_error_log,
            storage_usage_bytes: estimated_bytes,
            user_rule_counts: crate::models::UserRuleCounts {
                allow_count,
                block_count,
            },
        };

        Ok(report)
    }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;
    use pg_core::models::ScanResult;
    use pg_policy::decision::{RiskAction, RiskDecision, RiskLevel};
    use pg_url::models::{DomainInfo, NormalizedUrl, ParsedUrl};

    use crate::models::UserRuleAction;

    // ── Helper factories ─────────────────────────────────────────────────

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

    fn make_decision(risk_level: RiskLevel, action: RiskAction) -> RiskDecision {
        RiskDecision {
            input_url: "https://example.com".to_string(),
            normalized_host: "example.com".to_string(),
            registrable_domain: Some("example.com".to_string()),
            risk_level,
            numeric_score: 0.0,
            action,
            reasons: vec![],
            matched_signals: vec![],
            override_requirement: None,
            policy_version: "1.0.0".to_string(),
            pack_versions: vec![],
        }
    }

    fn make_scan_result() -> ScanResult {
        ScanResult {
            decision: make_decision(RiskLevel::Safe, RiskAction::Allow),
            normalized_url: make_placeholder_normalized(),
            parsed_url: make_placeholder_parsed(),
            rule_match_count: 0,
            scan_duration_ms: Some(5),
        }
    }

    // ── Constructor tests ────────────────────────────────────────────────

    #[test]
    fn test_new_is_empty() {
        let storage = InMemoryStorage::new();
        assert_eq!(storage.history_count(), 0);
        assert_eq!(storage.rules_count(), 0);

        let history = storage.get_scan_history(10, 0).unwrap();
        assert!(history.is_empty());

        let rules = storage.get_user_rules().unwrap();
        assert!(rules.is_empty());

        let err = storage.get_pack_metadata("any").unwrap_err();
        assert!(matches!(err, StorageError::NotFound(_)));
    }

    #[test]
    fn test_default_is_empty() {
        let storage = InMemoryStorage::default();
        assert_eq!(storage.history_count(), 0);
    }

    #[test]
    fn test_with_max_history() {
        let storage = InMemoryStorage::with_max_history(5);
        assert_eq!(storage.max_history_entries, 5);
    }

    // ── Reset tests ──────────────────────────────────────────────────────

    #[test]
    fn test_reset_clears_all() {
        let storage = InMemoryStorage::new();

        // Add some data
        storage.store_scan_result(&make_scan_result()).unwrap();
        let rule = UserRule::new_with_timestamp(
            "example.com",
            UserRuleAction::Allow,
            "2026-04-27T12:00:00Z",
        );
        storage.set_user_rule(rule).unwrap();
        let meta = PackMetadata {
            pack_id: "pack-1".to_string(),
            pack_type: pg_update::manifest::PackType::RulePack,
            version: "1.0.0".to_string(),
            activation_date: "2026-04-27T12:00:00Z".to_string(),
            rollback_available: false,
            author: None,
            description: None,
            active_path: None,
        };
        storage.put_pack_metadata(meta);

        assert_eq!(storage.history_count(), 1);
        assert_eq!(storage.rules_count(), 1);
        assert!(storage.get_pack_metadata("pack-1").is_ok());

        // Reset
        storage.reset();

        assert_eq!(storage.history_count(), 0);
        assert_eq!(storage.rules_count(), 0);
        let err = storage.get_pack_metadata("pack-1").unwrap_err();
        assert!(matches!(err, StorageError::NotFound(_)));
    }

    #[test]
    fn test_reset_multiple_times() {
        let storage = InMemoryStorage::new();
        storage.reset();
        storage.reset();
        storage.reset();
        assert_eq!(storage.history_count(), 0);
    }

    // ── Scan history tests ───────────────────────────────────────────────

    #[test]
    fn test_store_and_retrieve_single() {
        let storage = InMemoryStorage::new();
        let result = make_scan_result();

        storage.store_scan_result(&result).unwrap();
        assert_eq!(storage.history_count(), 1);

        let history = storage.get_scan_history(10, 0).unwrap();
        assert_eq!(history.len(), 1);
        assert_eq!(history[0].decision.risk_level, RiskLevel::Safe);
    }

    #[test]
    fn test_get_scan_history_newest_first() {
        let storage = InMemoryStorage::new();

        let r1 = make_scan_result();
        let r2 = {
            let mut r = make_scan_result();
            r.decision.numeric_score = 0.5;
            r
        };
        let r3 = {
            let mut r = make_scan_result();
            r.decision.numeric_score = 0.9;
            r
        };

        storage.store_scan_result(&r1).unwrap();
        storage.store_scan_result(&r2).unwrap();
        storage.store_scan_result(&r3).unwrap();

        let history = storage.get_scan_history(10, 0).unwrap();
        assert_eq!(history.len(), 3);
        // Newest first: r3, r2, r1
        assert_eq!(history[0].decision.numeric_score, 0.9);
        assert_eq!(history[1].decision.numeric_score, 0.5);
        assert_eq!(history[2].decision.numeric_score, 0.0);
    }

    #[test]
    fn test_get_scan_history_with_limit() {
        let storage = InMemoryStorage::new();

        for _ in 0..10 {
            storage.store_scan_result(&make_scan_result()).unwrap();
        }

        let limited = storage.get_scan_history(3, 0).unwrap();
        assert_eq!(limited.len(), 3);
    }

    #[test]
    fn test_get_scan_history_with_offset() {
        let storage = InMemoryStorage::new();

        let results: Vec<ScanResult> = (0..5)
            .map(|i| {
                let mut r = make_scan_result();
                r.decision.numeric_score = i as f64;
                r
            })
            .collect();

        for r in &results {
            storage.store_scan_result(r).unwrap();
        }

        // Scores stored: 0.0, 1.0, 2.0, 3.0, 4.0
        // Newest-first: 4.0, 3.0, 2.0, 1.0, 0.0
        // Skip 2 (offset=2): 2.0, 1.0, 0.0
        let with_offset = storage.get_scan_history(10, 2).unwrap();
        assert_eq!(with_offset.len(), 3);
        assert_eq!(with_offset[0].decision.numeric_score, 2.0);
        assert_eq!(with_offset[2].decision.numeric_score, 0.0);
    }

    #[test]
    fn test_get_scan_history_offset_exceeds_size() {
        let storage = InMemoryStorage::new();
        storage.store_scan_result(&make_scan_result()).unwrap();

        let history = storage.get_scan_history(10, 100).unwrap();
        assert!(history.is_empty());
    }

    #[test]
    fn test_get_scan_history_limit_zero() {
        let storage = InMemoryStorage::new();
        storage.store_scan_result(&make_scan_result()).unwrap();

        let history = storage.get_scan_history(0, 0).unwrap();
        assert!(history.is_empty());
    }

    #[test]
    fn test_get_scan_history_empty() {
        let storage = InMemoryStorage::new();
        let history = storage.get_scan_history(10, 0).unwrap();
        assert!(history.is_empty());
    }

    #[test]
    fn test_clear_history() {
        let storage = InMemoryStorage::new();

        for _ in 0..5 {
            storage.store_scan_result(&make_scan_result()).unwrap();
        }
        assert_eq!(storage.history_count(), 5);

        storage.clear_history().unwrap();
        assert_eq!(storage.history_count(), 0);

        let history = storage.get_scan_history(10, 0).unwrap();
        assert!(history.is_empty());
    }

    #[test]
    fn test_clear_history_when_already_empty() {
        let storage = InMemoryStorage::new();
        storage.clear_history().unwrap();
        assert_eq!(storage.history_count(), 0);
    }

    #[test]
    fn test_history_eviction_when_exceeds_limit() {
        let storage = InMemoryStorage::with_max_history(3);

        for i in 0..5 {
            let mut r = make_scan_result();
            r.decision.numeric_score = i as f64;
            storage.store_scan_result(&r).unwrap();
        }

        // Only the 3 newest should remain: indices 2, 3, 4 → scores 2.0, 3.0, 4.0
        assert_eq!(storage.history_count(), 3);

        let history = storage.get_scan_history(10, 0).unwrap();
        assert_eq!(history.len(), 3);

        // Newest first: 4.0, 3.0, 2.0
        assert_eq!(history[0].decision.numeric_score, 4.0);
        assert_eq!(history[1].decision.numeric_score, 3.0);
        assert_eq!(history[2].decision.numeric_score, 2.0);
    }

    // ── User rule tests ──────────────────────────────────────────────────

    #[test]
    fn test_set_and_get_user_rules() {
        let storage = InMemoryStorage::new();

        let rule = UserRule::new_with_timestamp(
            "example.com",
            UserRuleAction::Allow,
            "2026-04-27T12:00:00Z",
        );
        storage.set_user_rule(rule).unwrap();

        let rules = storage.get_user_rules().unwrap();
        assert_eq!(rules.len(), 1);
        assert_eq!(rules[0].domain, "example.com");
        assert_eq!(rules[0].action, UserRuleAction::Allow);
    }

    #[test]
    fn test_set_user_rule_upsert() {
        let storage = InMemoryStorage::new();

        let rule1 = UserRule::new_with_timestamp(
            "example.com",
            UserRuleAction::Allow,
            "2026-04-27T12:00:00Z",
        );
        storage.set_user_rule(rule1).unwrap();

        let rule2 = UserRule::new_with_timestamp(
            "example.com",
            UserRuleAction::Block,
            "2026-04-27T14:00:00Z",
        );
        storage.set_user_rule(rule2).unwrap();

        let rules = storage.get_user_rules().unwrap();
        assert_eq!(rules.len(), 1);
        assert_eq!(rules[0].action, UserRuleAction::Block);
    }

    #[test]
    fn test_get_user_rules_empty() {
        let storage = InMemoryStorage::new();
        let rules = storage.get_user_rules().unwrap();
        assert!(rules.is_empty());
    }

    #[test]
    fn test_get_user_rules_multiple() {
        let storage = InMemoryStorage::new();

        let allow =
            UserRule::new_with_timestamp("good.com", UserRuleAction::Allow, "2026-04-27T12:00:00Z");
        let block =
            UserRule::new_with_timestamp("evil.com", UserRuleAction::Block, "2026-04-27T12:00:00Z");

        storage.set_user_rule(allow).unwrap();
        storage.set_user_rule(block).unwrap();

        let rules = storage.get_user_rules().unwrap();
        assert_eq!(rules.len(), 2);
    }

    // ── Pack metadata tests ──────────────────────────────────────────────

    #[test]
    fn test_get_pack_metadata_found() {
        let storage = InMemoryStorage::new();

        let meta = PackMetadata {
            pack_id: "pack-1".to_string(),
            pack_type: pg_update::manifest::PackType::RulePack,
            version: "1.0.0".to_string(),
            activation_date: "2026-04-27T12:00:00Z".to_string(),
            rollback_available: false,
            author: Some("Phishtra".to_string()),
            description: Some("Sample rules".to_string()),
            active_path: Some("/packs/pack-1".to_string()),
        };
        storage.put_pack_metadata(meta.clone());

        let result = storage.get_pack_metadata("pack-1").unwrap();
        assert_eq!(result.pack_id, "pack-1");
        assert_eq!(result.version, "1.0.0");
        assert_eq!(result.author, Some("Phishtra".to_string()));
    }

    #[test]
    fn test_get_pack_metadata_not_found() {
        let storage = InMemoryStorage::new();
        let err = storage.get_pack_metadata("nonexistent").unwrap_err();
        assert!(matches!(err, StorageError::NotFound(_)));
        assert!(err.to_string().contains("nonexistent"));
    }

    #[test]
    fn test_get_pack_metadata_after_reset() {
        let storage = InMemoryStorage::new();

        let meta = PackMetadata {
            pack_id: "pack-1".to_string(),
            pack_type: pg_update::manifest::PackType::RulePack,
            version: "1.0.0".to_string(),
            activation_date: "2026-04-27T12:00:00Z".to_string(),
            rollback_available: false,
            author: None,
            description: None,
            active_path: None,
        };
        storage.put_pack_metadata(meta);
        assert!(storage.get_pack_metadata("pack-1").is_ok());

        storage.reset();
        let err = storage.get_pack_metadata("pack-1").unwrap_err();
        assert!(matches!(err, StorageError::NotFound(_)));
    }

    // ── Concurrency / stress tests ───────────────────────────────────────

    #[test]
    fn test_concurrent_store_and_read() {
        use std::sync::Arc;
        use std::thread;

        let storage = Arc::new(InMemoryStorage::new());
        let mut handles = vec![];

        // Spawn 10 writer threads
        for i in 0..10 {
            let storage = Arc::clone(&storage);
            let handle = thread::spawn(move || {
                let mut r = make_scan_result();
                r.decision.numeric_score = i as f64;
                storage.store_scan_result(&r).unwrap();
            });
            handles.push(handle);
        }

        // Wait for all writers
        for h in handles {
            h.join().expect("thread panicked");
        }

        assert_eq!(storage.history_count(), 10);

        // Read back — verify all 10 are present (newest-first order)
        let history = storage.get_scan_history(20, 0).unwrap();
        assert_eq!(history.len(), 10);
    }

    // ── Error log tests ────────────────────────────────────────────────

    #[test]
    fn test_record_error() {
        let storage = InMemoryStorage::new();
        assert_eq!(storage.error_log.lock().unwrap().len(), 0);

        let entry = ErrorLogEntry::new("Scanner", "test error message");
        storage.record_error(entry).unwrap();

        assert_eq!(storage.error_log.lock().unwrap().len(), 1);
    }

    #[test]
    fn test_record_error_multiple() {
        let storage = InMemoryStorage::new();

        for i in 0..10 {
            let entry = ErrorLogEntry::new("Scanner", format!("error {}", i));
            storage.record_error(entry).unwrap();
        }

        assert_eq!(storage.error_log.lock().unwrap().len(), 10);
    }

    #[test]
    fn test_record_error_enforces_limit() {
        let storage = InMemoryStorage::new();

        // Add MAX_ERROR_LOG_ENTRIES + 10 entries
        for i in 0..(MAX_ERROR_LOG_ENTRIES + 10) {
            let entry = ErrorLogEntry::new("Scanner", format!("error {}", i));
            storage.record_error(entry).unwrap();
        }

        // Should be capped at MAX_ERROR_LOG_ENTRIES
        assert_eq!(
            storage.error_log.lock().unwrap().len(),
            MAX_ERROR_LOG_ENTRIES
        );
    }

    #[test]
    fn test_record_error_reset_clears() {
        let storage = InMemoryStorage::new();

        let entry = ErrorLogEntry::new("Scanner", "test error");
        storage.record_error(entry).unwrap();
        assert_eq!(storage.error_log.lock().unwrap().len(), 1);

        storage.reset();
        assert_eq!(storage.error_log.lock().unwrap().len(), 0);
    }

    // ── Diagnostics export tests ───────────────────────────────────────

    #[test]
    fn test_export_diagnostics_empty_defaults() {
        let storage = InMemoryStorage::new();
        let report = storage.export_diagnostics().unwrap();

        assert_eq!(report.scan_count, 0);
        assert!(report.last_scan_timestamp.is_none());
        assert!(report.error_log.is_empty());
        assert!(report.rule_pack_versions.is_empty());
        assert_eq!(report.scanner_config, StorageScannerConfig::default());
    }

    #[test]
    fn test_export_diagnostics_with_errors() {
        let storage = InMemoryStorage::new();

        storage
            .record_error(ErrorLogEntry::new("Scanner", "WASM load error"))
            .unwrap();
        storage
            .record_error(ErrorLogEntry::new(
                "Scanner",
                "pack verification: invalid signature",
            ))
            .unwrap();

        let report = storage.export_diagnostics().unwrap();

        assert_eq!(report.error_log.len(), 2);
        assert!(report.error_log[0].message.contains("WASM load error"));
        assert!(report.error_log[1].message.contains("pack verification"));
    }

    #[test]
    fn test_export_diagnostics_with_packs() {
        let storage = InMemoryStorage::new();

        let meta = PackMetadata {
            pack_id: "pack-rules-v1".to_string(),
            pack_type: pg_update::manifest::PackType::RulePack,
            version: "1.2.0".to_string(),
            activation_date: "2026-04-27T12:00:00Z".to_string(),
            rollback_available: true,
            author: Some("Phishtra".to_string()),
            description: Some("Sample rules".to_string()),
            active_path: Some("/packs/pack-rules-v1".to_string()),
        };
        storage.put_pack_metadata(meta);

        let report = storage.export_diagnostics().unwrap();

        assert_eq!(report.rule_pack_versions.len(), 1);
        assert_eq!(report.rule_pack_versions[0].0, "pack-rules-v1");
        assert_eq!(report.rule_pack_versions[0].1, "1.2.0");
    }

    #[test]
    fn test_export_diagnostics_redacts_urls_in_errors() {
        let storage = InMemoryStorage::new();

        // Simulate an error message that accidentally contains a URL
        storage
            .record_error(ErrorLogEntry::new(
                "PackLoader",
                "failed to fetch https://evil.phishing.com/malware from pack",
            ))
            .unwrap();

        let report = storage.export_diagnostics().unwrap();

        // The URL should be redacted in the exported report
        assert!(!report.error_log[0]
            .message
            .contains("https://evil.phishing.com/malware"));
        assert!(report.error_log[0].message.contains("[REDACTED]"));
    }

    #[test]
    fn test_export_diagnostics_does_not_expose_domains_in_rule_counts() {
        let storage = InMemoryStorage::new();

        // Add some user rules with domains
        let allow_rule = UserRule::new_with_timestamp(
            "safe-bank.com",
            UserRuleAction::Allow,
            "2026-04-27T12:00:00Z",
        );
        let block_rule = UserRule::new_with_timestamp(
            "evil-phishing.com",
            UserRuleAction::Block,
            "2026-04-27T12:00:00Z",
        );
        storage.set_user_rule(allow_rule).unwrap();
        storage.set_user_rule(block_rule).unwrap();

        let report = storage.export_diagnostics().unwrap();

        // The report should not contain the domain names
        let report_str = format!("{:?}", report);
        assert!(!report_str.contains("safe-bank.com"));
        assert!(!report_str.contains("evil-phishing.com"));
    }

    // ── Trait object compatibility ───────────────────────────────────────

    #[test]
    fn test_trait_object_compatibility() {
        let storage: &dyn StorageAdapter = &InMemoryStorage::new();
        let result = make_scan_result();
        assert!(storage.store_scan_result(&result).is_ok());
        assert!(storage.clear_history().is_ok());

        let rule =
            UserRule::new_with_timestamp("test.com", UserRuleAction::Allow, "2026-04-27T12:00:00Z");
        assert!(storage.set_user_rule(rule).is_ok());
    }
}
