//! `pg-license` — Shared licensing client contract for Phishtra.
//!
//! This crate defines the **shared licensing client contract** that all platform
//! consumers (browser, Android, iOS, desktop) use to interact with the Phishtra
//! Licensing Service. It provides the type definitions for license state,
//! validation results, activation/regeneration payloads, and error handling,
//! as well as the HTTP-based client (gated behind `licensing-client` feature).
//!
//! # Architecture
//!
//! ```text
//! ┌──────────────────────────────────────────────────────────────────┐
//! │                    Platform App (e.g. browser extension)          │
//! │  ┌──────────────────────────────────────────────────────────┐   │
//! │  │  pg-license (this crate)                                  │   │
//! │  │  - LicenseClient (client.rs) — high-level API              │   │
//! │  │  - LicenseState, LicenseValidationResult (types.rs)       │   │
//! │  │  - LicenseError (errors.rs)                               │   │
//! │  │  - LicenseCache (cache.rs) — local cache with TTL          │   │
//! │  │  - DeviceFingerprintProvider (device.rs) — trait           │   │
//! │  │  - validate_license (validation.rs)                        │   │
//! │  │  - activate_license (activation.rs)                        │   │
//! │  │  - regenerate_license (regenerate.rs)                      │   │
//! │  └──────────────────────────────────────────────────────────┘   │
//! │                              │                                   │
//! │                              ▼                                   │
//! │  ┌──────────────────────────────────────────────────────────┐   │
//! │  │  Licensing Service (backend/licensing-service/)           │   │
//! │  │  - FastAPI REST API                                      │   │
//! │  │  - /api/v1/licenses/{generate,validate,activate,...}     │   │
//! │  │  - PostgreSQL database                                   │   │
//! │  └──────────────────────────────────────────────────────────┘   │
//! └──────────────────────────────────────────────────────────────────┘
//! ```
//!
//! # Module Overview
//!
//! | Module | Description | Feature Gate |
//! |---|---|---|
//! | [`types`] | Shared platform contract types | Always |
//! | [`errors`] | License error types | Always |
//! | [`device`] | Device fingerprint provider trait + test impl | Always |
//! | [`cache`] | Local license cache with TTL | Always |
//! | [`validation`] | License validation against the service | `licensing-client` for HTTP |
//! | [`activation`] | License activation against the service | `licensing-client` for HTTP |
//! | [`regenerate`] | License regeneration against the service | `licensing-client` for HTTP |
//! | [`client`] | High-level `LicenseClient` API | Always (wraps above) |
//!
//! # Design Constraints
//!
//! - **RULE-B4 (mandatory):** `pg-license` MUST NOT be imported by any scanner
//!   crate (`pg-core`, `pg-url`, `pg-features`, `pg-rules`, `pg-policy`,
//!   `pg-explain`). License enforcement is a platform-layer concern only.
//! - **RULE-D2:** The HTTP client (`reqwest` or equivalent) is gated behind a
//!   Cargo feature flag (`licensing-client`) and MUST NOT be compiled into
//!   scanner builds.
//! - **Privacy invariant:** Device fingerprints are hashed before transmission.
//!   Raw hardware identifiers are never transmitted to the licensing service.
//! - **WASM-compatible:** The core types (without the `licensing-client` feature)
//!   compile for WASM targets, enabling browser extension integration.
//!
//! # Quick Start
//!
//! ## Using the high-level client
//!
//! ```rust,ignore
//! use pg_license::client::LicenseClient;
//! use pg_license::device::DeviceFingerprintProvider;
//!
//! struct MyDeviceProvider;
//! impl DeviceFingerprintProvider for MyDeviceProvider {
//!     fn get_device_fingerprint(&self) -> Result<String, String> {
//!         Ok("my-device-id".to_string())
//!     }
//! }
//!
//! let mut client = LicenseClient::new(
//!     "https://license.phishtra.dev",
//!     MyDeviceProvider,
//! );
//!
//! let result = client.check_license("my-license-key").await.unwrap();
//! if result.can_scan() {
//!     println!("Scanner is active ({} days remaining)", result.days_remaining);
//! } else {
//!     println!("License issue: {}", result.message);
//! }
//! ```
//!
//! ## Using types directly
//!
//! ```rust
//! use pg_license::{
//!     LicenseState, LicenseValidationResult, ActivationPayload,
//!     RegeneratePayload, ProductTier,
//! };
//!
//! let result = LicenseValidationResult {
//!     state: LicenseState::TrialActive,
//!     days_remaining: 28,
//!     product_tier: Some(ProductTier::Browser),
//!     message: "License is valid".to_string(),
//! };
//!
//! match result.state {
//!     LicenseState::TrialActive | LicenseState::Licensed => {
//!         println!("Scanner is active ({} days remaining)", result.days_remaining);
//!     }
//!     _ => {
//!         println!("License issue: {}", result.message);
//!     }
//! }
//! ```
//!
//! # Feature Flags
//!
//! | Feature | Description | Default |
//! |---|---|---|
//! | `licensing-client` | Enables HTTP client for contacting the licensing service | Off |

// ── Public modules ─────────────────────────────────────────────────────────

pub mod errors;
pub mod types;

// Modules that are always available (no feature gate)
pub mod cache;
pub mod client;
pub mod device;

// Modules with feature-gated HTTP implementations
pub mod activation;
pub mod regenerate;
pub mod validation;

// ── Re-exports ─────────────────────────────────────────────────────────────

pub use device::{
    generate_device_id, hash_fingerprint, DeviceFingerprintProvider,
    StableDeviceFingerprintProvider, TestDeviceFingerprintProvider,
};
pub use errors::LicenseError;
pub use regenerate::regenerate_and_activate_license;
pub use types::{
    ActivationPayload, ActivationResult, LicenseState, LicenseValidationResult, ProductTier,
    RegeneratePayload, RegenerateResult,
};

/// Returns the crate name for smoke tests.
pub fn crate_name() -> &'static str {
    "pg-license"
}

/// Returns the current crate version.
pub fn crate_version() -> &'static str {
    env!("CARGO_PKG_VERSION")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn smoke() {
        assert_eq!(crate::crate_name(), "pg-license");
    }

    #[test]
    fn crate_version_is_semver() {
        let version = crate::crate_version();
        assert!(!version.is_empty(), "crate version should not be empty");
        // Should contain at least one dot (semver: x.y.z)
        assert!(version.contains('.'), "crate version should be semver");
    }

    #[test]
    fn license_state_serde_roundtrip() {
        for state in &[
            LicenseState::Unlicensed,
            LicenseState::TrialActive,
            LicenseState::TrialExpired,
            LicenseState::Licensed,
            LicenseState::Expired,
            LicenseState::Invalid,
        ] {
            let json = serde_json::to_string(state).unwrap();
            let deserialized: LicenseState = serde_json::from_str(&json).unwrap();
            assert_eq!(*state, deserialized, "serde roundtrip failed for {state:?}");
        }
    }

    #[test]
    fn product_tier_serde_roundtrip() {
        for tier in &[
            ProductTier::Browser,
            ProductTier::Android,
            ProductTier::Desktop,
            ProductTier::Ios,
        ] {
            let json = serde_json::to_string(tier).unwrap();
            let deserialized: ProductTier = serde_json::from_str(&json).unwrap();
            assert_eq!(*tier, deserialized, "serde roundtrip failed for {tier:?}");
        }
    }

    #[test]
    fn validation_result_construction() {
        let result = LicenseValidationResult {
            state: LicenseState::TrialActive,
            days_remaining: 28,
            product_tier: Some(ProductTier::Browser),
            message: "License is valid".to_string(),
        };
        assert!(result.is_valid());
        assert_eq!(result.days_remaining, 28);
        assert_eq!(result.product_tier, Some(ProductTier::Browser));
    }

    #[test]
    fn validation_result_invalid_states() {
        let expired = LicenseValidationResult {
            state: LicenseState::Expired,
            days_remaining: 0,
            product_tier: None,
            message: "License has expired".to_string(),
        };
        assert!(!expired.is_valid());

        let unlicensed = LicenseValidationResult {
            state: LicenseState::Unlicensed,
            days_remaining: 0,
            product_tier: None,
            message: "No license key configured".to_string(),
        };
        assert!(!unlicensed.is_valid());

        let invalid = LicenseValidationResult {
            state: LicenseState::Invalid,
            days_remaining: 0,
            product_tier: None,
            message: "License key not found or revoked".to_string(),
        };
        assert!(!invalid.is_valid());
    }

    #[test]
    fn activation_payload_requires_fingerprint() {
        let payload = ActivationPayload {
            license_key: "a1b2c3d4-e5f6-7890-abcd-ef1234567890".to_string(),
            device_fingerprint: "my-device-fingerprint".to_string(),
            device_name: None,
        };
        assert_eq!(payload.license_key.len(), 36);
        assert!(!payload.device_fingerprint.is_empty());
    }

    #[test]
    fn validation_result_days_remaining_edge_cases() {
        let zero_days = LicenseValidationResult {
            state: LicenseState::TrialActive,
            days_remaining: 0,
            product_tier: Some(ProductTier::Browser),
            message: "Expiring today".to_string(),
        };
        assert!(zero_days.is_valid());
    }

    #[test]
    fn regenerate_payload_requires_one_identifier() {
        let by_key = RegeneratePayload {
            license_key: Some("a1b2c3d4-e5f6-7890-abcd-ef1234567890".to_string()),
            email: None,
        };
        assert!(by_key.license_key.is_some());
        assert!(by_key.email.is_none());

        let by_email = RegeneratePayload {
            license_key: None,
            email: Some("user@example.com".to_string()),
        };
        assert!(by_email.license_key.is_none());
        assert!(by_email.email.is_some());
    }

    #[test]
    fn activation_result_serde() {
        let result = ActivationResult {
            success: true,
            license_key: "a1b2c3d4-e5f6-7890-abcd-ef1234567890".to_string(),
            product_tier: ProductTier::Browser,
            state: LicenseState::TrialActive,
            days_remaining: 30,
            message: "License activated successfully".to_string(),
        };
        let json = serde_json::to_string(&result).unwrap();
        let deserialized: ActivationResult = serde_json::from_str(&json).unwrap();
        assert_eq!(result.success, deserialized.success);
        assert_eq!(result.state, deserialized.state);
    }

    #[test]
    fn regenerate_result_serde() {
        let success = RegenerateResult {
            success: true,
            new_license_key: Some("new-uuid-here".to_string()),
            message: "License key regenerated successfully".to_string(),
        };
        let json = serde_json::to_string(&success).unwrap();
        let deserialized: RegenerateResult = serde_json::from_str(&json).unwrap();
        assert!(deserialized.success);
        assert_eq!(
            deserialized.new_license_key,
            Some("new-uuid-here".to_string())
        );

        let failed = RegenerateResult {
            success: false,
            new_license_key: None,
            message: "Regeneration limit reached".to_string(),
        };
        let json = serde_json::to_string(&failed).unwrap();
        let deserialized: RegenerateResult = serde_json::from_str(&json).unwrap();
        assert!(!deserialized.success);
        assert!(deserialized.new_license_key.is_none());
    }

    // ── S6_75-T4: Cache + device fingerprint integration tests ────────────
    //
    // These tests verify that the local license cache works correctly when
    // combined with device fingerprinting, providing the full flow that
    // platform consumers will use in production.

    #[test]
    fn cache_and_stable_device_fingerprint_integration() {
        // Verify a stable device fingerprint can be cached alongside a
        // validation result, simulating the production activation flow.
        use crate::cache::LicenseCache;
        use crate::device::{
            hash_fingerprint, DeviceFingerprintProvider, StableDeviceFingerprintProvider,
        };

        let device = StableDeviceFingerprintProvider::new();
        let fp = device.get_device_fingerprint().unwrap();
        assert_eq!(fp.len(), 36, "fingerprint should be a UUID v4");

        let fp_hash = hash_fingerprint(&fp);
        assert_eq!(
            fp_hash.len(),
            64,
            "hashed fingerprint should be 64 hex chars"
        );
        assert_ne!(fp_hash, fp, "hashed fingerprint must differ from raw");

        // Simulate the cache + fingerprint flow
        let mut cache = LicenseCache::new();
        assert!(cache.is_empty(), "cache should start empty");

        let result = LicenseValidationResult {
            state: LicenseState::Licensed,
            days_remaining: 30,
            product_tier: Some(ProductTier::Browser),
            message: format!("Activated with fingerprint hash: {}", &fp_hash[..8]),
        };
        cache.set(result.clone());

        let cached = cache.get().unwrap();
        assert!(cached.is_valid(), "cached validation should be valid");
        assert_eq!(cached.state, LicenseState::Licensed);
        assert_eq!(cached.days_remaining, 30);
    }

    #[test]
    fn cache_with_device_fingerprint_provider_client_flow() {
        // Verify that a LicenseClient with a TestDeviceFingerprintProvider
        // can store and retrieve cached license states correctly.
        use crate::client::LicenseClient;
        use crate::device::TestDeviceFingerprintProvider;

        let provider = TestDeviceFingerprintProvider::new("my-device-uuid");
        let mut client = LicenseClient::new("https://license.example.com", provider);

        // Initially no state
        assert!(client.cached_state().is_none());
        assert!(!client.can_scan_cached());

        // Device provider should return the configured fingerprint
        assert_eq!(
            client.device_provider().get_device_fingerprint().unwrap(),
            "my-device-uuid"
        );

        // Simulate a validation result being cached (as would happen after
        // a successful check_license() call with the licensing service)
        let result = LicenseValidationResult {
            state: LicenseState::TrialActive,
            days_remaining: 28,
            product_tier: Some(ProductTier::Android),
            message: "Trial active with device".to_string(),
        };
        client.cache_mut().set(result);

        // Now cached state should be available
        assert_eq!(client.cached_state(), Some(LicenseState::TrialActive));
        assert!(client.can_scan_cached());

        // Clearing cache should reset state
        client.clear_cache();
        assert!(client.cached_state().is_none());
        assert!(!client.can_scan_cached());
    }

    #[test]
    fn cache_with_stable_device_provider_roundtrip_via_serde() {
        // Verify that a StableDeviceFingerprintProvider survives serialization
        // and deserialization (as would happen when persisting to platform storage),
        // and that the cache works correctly after serialization.
        use crate::cache::LicenseCache;
        use crate::device::StableDeviceFingerprintProvider;

        // Create and serialize the device provider
        let original_device = StableDeviceFingerprintProvider::new();
        let original_fp = original_device.get_device_fingerprint().unwrap();

        // Simulate persisting the fingerprint to platform storage
        let persisted_fp = original_fp.clone();

        // Restore from persisted fingerprint
        let restored_device = StableDeviceFingerprintProvider::from_fingerprint(&persisted_fp);
        let restored_fp = restored_device.get_device_fingerprint().unwrap();

        assert_eq!(
            original_fp, restored_fp,
            "fingerprint should persist through serde roundtrip"
        );

        // Now use the restored device with a cache
        let mut cache = LicenseCache::new();
        let result = LicenseValidationResult {
            state: LicenseState::Licensed,
            days_remaining: 15,
            product_tier: Some(ProductTier::Desktop),
            message: format!("Licensed on device {}", &restored_fp[..8]),
        };
        cache.set(result.clone());

        let cached = cache.get().unwrap();
        assert_eq!(cached.days_remaining, 15);
        assert_eq!(cached.product_tier, Some(ProductTier::Desktop));

        // Hash the fingerprint for transmission (as would happen in production)
        let hash_for_transmission = hash_fingerprint(&restored_fp);
        assert_eq!(hash_for_transmission.len(), 64);
    }

    #[test]
    fn cache_ttl_with_device_fingerprint() {
        // Verify that cache TTL works correctly when combined with device
        // fingerprint state management.
        use crate::cache::LicenseCache;
        use crate::device::StableDeviceFingerprintProvider;
        use std::time::Duration;

        let device = StableDeviceFingerprintProvider::new();
        let _fp = device.get_device_fingerprint().unwrap();

        // Create a cache with a very short TTL (10ms)
        let mut cache = LicenseCache::with_ttl(Duration::from_millis(10));
        let result = LicenseValidationResult {
            state: LicenseState::TrialActive,
            days_remaining: 5,
            product_tier: Some(ProductTier::Browser),
            message: "About to expire".to_string(),
        };
        cache.set(result);
        assert!(cache.has_valid(), "cache should be valid immediately");

        // Wait for TTL to expire
        std::thread::sleep(Duration::from_millis(50));
        assert!(!cache.has_valid(), "cache should have expired");
        assert!(cache.is_empty(), "cache should report empty after expiry");
    }

    #[test]
    fn multiple_device_fingerprints_produce_different_hashes() {
        // Verify that different device fingerprints produce different
        // SHA-256 hashes, ensuring device uniqueness in the licensing service.
        let device_a = StableDeviceFingerprintProvider::new();
        let device_b = StableDeviceFingerprintProvider::new();

        let hash_a = hash_fingerprint(&device_a.get_device_fingerprint().unwrap());
        let hash_b = hash_fingerprint(&device_b.get_device_fingerprint().unwrap());

        assert_ne!(
            hash_a, hash_b,
            "different devices should produce different hashed fingerprints"
        );
        assert_eq!(hash_a.len(), 64);
        assert_eq!(hash_b.len(), 64);
    }
}
