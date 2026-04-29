//! Local license cache with TTL.
//!
//! This module provides an in-memory cache for license validation results
//! so that the app does not need to contact the licensing service on every
//! operation. The cache:
//!
//! - Stores the last [`LicenseValidationResult`] with a timestamp.
//! - Provides a configurable TTL (default 1 hour).
//! - Automatically expires entries older than the TTL.
//! - Is purely in-memory; no persistence layer (cache is lost on app restart).
//!
//! # Design Constraints
//!
//! - **RULE-B4:** This module MUST NOT be imported by any scanner crate.
//! - **Privacy invariant:** Cached values contain only license metadata
//!   (state, days remaining, product tier) — never scanned URLs or user data.
//! - **TTL justification:** A 1-hour default TTL balances freshness with
//!   offline resilience. The app re-validates at startup, after any network
//!   state change, and on explicit payment/regeneration actions.

use std::time::Duration;
use web_time::Instant;

use crate::{LicenseError, LicenseValidationResult};

/// Default time-to-live for cached validation results (1 hour).
const DEFAULT_CACHE_TTL_SECS: u64 = 3600;

/// Maximum TTL (24 hours).
const MAX_CACHE_TTL_SECS: u64 = 86400;

/// An in-memory cache for license validation results.
///
/// # Example
///
/// ```rust
/// use pg_license::cache::LicenseCache;
/// use pg_license::{LicenseState, LicenseValidationResult, ProductTier};
///
/// let mut cache = LicenseCache::new();
///
/// // Initially, the cache is empty.
/// assert!(cache.get().is_none());
///
/// // Store a validation result.
/// let result = LicenseValidationResult {
///     state: LicenseState::Licensed,
///     days_remaining: 30,
///     product_tier: Some(ProductTier::Desktop),
///     message: "License is active".to_string(),
/// };
/// cache.set(result.clone());
///
/// // Retrieve it.
/// let cached = cache.get().unwrap();
/// assert!(cached.is_valid());
/// ```
#[derive(Debug)]
pub struct LicenseCache {
    /// The cached result, if any.
    entry: Option<CachedEntry>,
    /// Time-to-live for cached entries.
    ttl: Duration,
}

/// A cached entry with timestamp.
#[derive(Debug, Clone)]
struct CachedEntry {
    /// The cached validation result.
    result: LicenseValidationResult,
    /// When this entry was cached.
    cached_at: Instant,
}

impl LicenseCache {
    /// Creates a new cache with the default TTL (1 hour).
    pub fn new() -> Self {
        Self {
            entry: None,
            ttl: Duration::from_secs(DEFAULT_CACHE_TTL_SECS),
        }
    }

    /// Creates a new cache with a custom TTL.
    ///
    /// The TTL is capped at `MAX_CACHE_TTL_SECS` (24 hours).
    ///
    /// # Example
    ///
    /// ```rust
    /// use std::time::Duration;
    /// use web_time::Instant;
    /// use pg_license::cache::LicenseCache;
    ///
    /// // 30-minute TTL
    /// let cache = LicenseCache::with_ttl(Duration::from_secs(1800));
    /// ```
    pub fn with_ttl(ttl: Duration) -> Self {
        let max_ttl = Duration::from_secs(MAX_CACHE_TTL_SECS);
        let capped = if ttl > max_ttl { max_ttl } else { ttl };
        Self {
            entry: None,
            ttl: capped,
        }
    }

    /// Returns a reference to the cached result, if it exists and is not expired.
    ///
    /// Returns `None` if:
    /// - No result has been cached yet.
    /// - The cached result has exceeded the TTL (expired).
    pub fn get(&self) -> Option<&LicenseValidationResult> {
        match &self.entry {
            Some(entry) if entry.cached_at.elapsed() < self.ttl => Some(&entry.result),
            _ => None,
        }
    }

    /// Stores a validation result in the cache.
    ///
    /// This overwrites any previously cached result and resets the timestamp.
    pub fn set(&mut self, result: LicenseValidationResult) {
        self.entry = Some(CachedEntry {
            result,
            cached_at: Instant::now(),
        });
    }

    /// Clears the cache.
    ///
    /// After calling this, `get()` will return `None` until a new result is stored.
    pub fn clear(&mut self) {
        self.entry = None;
    }

    /// Returns the current TTL of the cache.
    pub fn ttl(&self) -> Duration {
        self.ttl
    }

    /// Returns `true` if the cache has a valid (non-expired) entry.
    pub fn has_valid(&self) -> bool {
        self.get().is_some()
    }

    /// Returns `true` if the cache is empty (no entry or entry expired).
    pub fn is_empty(&self) -> bool {
        self.get().is_none()
    }

    /// Returns the cached validation result, or a `CacheError` if no valid entry exists.
    ///
    /// This is a convenience method for use in validation flows.
    ///
    /// # Errors
    ///
    /// Returns [`LicenseError::CacheError`] if no valid cached result exists.
    pub fn get_or_err(&self) -> Result<&LicenseValidationResult, LicenseError> {
        self.get().ok_or_else(|| {
            LicenseError::CacheError("No valid cached license result".to_string())
        })
    }
}

impl Default for LicenseCache {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{LicenseState, ProductTier};

    fn sample_result() -> LicenseValidationResult {
        LicenseValidationResult {
            state: LicenseState::Licensed,
            days_remaining: 25,
            product_tier: Some(ProductTier::Browser),
            message: "Active".to_string(),
        }
    }

    #[test]
    fn new_cache_is_empty() {
        let cache = LicenseCache::new();
        assert!(cache.is_empty());
        assert!(!cache.has_valid());
        assert!(cache.get().is_none());
    }

    #[test]
    fn set_and_get() {
        let mut cache = LicenseCache::new();
        let result = sample_result();
        cache.set(result.clone());
        assert!(cache.has_valid());
        assert!(!cache.is_empty());
        assert_eq!(cache.get().unwrap(), &result);
    }

    #[test]
    fn clear_removes_entry() {
        let mut cache = LicenseCache::new();
        cache.set(sample_result());
        assert!(cache.has_valid());
        cache.clear();
        assert!(cache.is_empty());
        assert!(cache.get().is_none());
    }

    #[test]
    fn default_ttl_is_one_hour() {
        let cache = LicenseCache::new();
        assert_eq!(cache.ttl().as_secs(), DEFAULT_CACHE_TTL_SECS);
    }

    #[test]
    fn custom_ttl_is_capped() {
        let too_long = Duration::from_secs(MAX_CACHE_TTL_SECS + 1);
        let cache = LicenseCache::with_ttl(too_long);
        assert_eq!(cache.ttl().as_secs(), MAX_CACHE_TTL_SECS);
    }

    #[test]
    fn get_or_err_returns_error_for_empty() {
        let cache = LicenseCache::new();
        let err = cache.get_or_err().unwrap_err();
        assert!(matches!(err, LicenseError::CacheError(_)));
    }

    #[test]
    fn get_or_err_returns_ok_for_cached() {
        let mut cache = LicenseCache::new();
        cache.set(sample_result());
        let result = cache.get_or_err().unwrap();
        assert!(result.is_valid());
    }

    #[test]
    fn cache_ttl_expiration() {
        let mut cache = LicenseCache::with_ttl(Duration::from_millis(10));
        cache.set(sample_result());
        assert!(cache.has_valid());
        std::thread::sleep(Duration::from_millis(50));
        assert!(!cache.has_valid());
        assert!(cache.get().is_none());
    }
}
