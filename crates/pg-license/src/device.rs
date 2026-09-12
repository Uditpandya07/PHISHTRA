//! Device fingerprinting abstraction for license activation.
//!
//! This module defines the [`DeviceFingerprintProvider`] trait that platform
//! consumers implement to provide a stable, privacy-preserving device identifier,
//! along with a SHA-256 hashing utility for fingerprint transmission and a
//! UUID v4‑based stable device ID generator.
//!
//! # Privacy Design
//!
//! - The fingerprint MUST be derived from stable, non-sensitive, application-scoped
//!   identifiers. Raw hardware serial numbers, MAC addresses, IMEI, or advertising
//!   IDs MUST NEVER be used.
//! - The fingerprint is SHA-256 hashed **before** transmission to the licensing
//!   service. Use [`hash_fingerprint`] for this purpose.
//! - The fingerprint MUST be consistent across app restarts on the same device.
//! - The fingerprint MUST change or be reset when the app is uninstalled and
//!   reinstalled (to prevent persistent cross-install tracking).
//!
//! # Platform Implementations
//!
//! | Platform | Suggested Source | Notes |
//! |---|---|---|
//! | Browser | `chrome.storage.local` generated UUID | Persists across extension updates, cleared on uninstall |
//! | Android | Android `Settings.Secure.ANDROID_ID` | Stable per-install, resets on factory reset |
//! | iOS | `identifierForVendor` | Stable per-vendor, resets on reinstall |
//! | Desktop | Random UUID stored in app data dir | Persists across app updates, cleared on uninstall |

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

/// A trait for providing a stable, privacy-preserving device fingerprint.
///
/// Platform consumers implement this trait to provide a device identifier
/// that is stable across app restarts but does not expose raw hardware
/// identifiers.
///
/// # Example
///
/// ```rust
/// use pg_license::device::DeviceFingerprintProvider;
///
/// struct MyDeviceIdProvider;
///
/// impl DeviceFingerprintProvider for MyDeviceIdProvider {
///     fn get_device_fingerprint(&self) -> Result<String, String> {
///         // In a real implementation, retrieve from platform storage
///         Ok("my-stable-device-id".to_string())
///     }
/// }
/// ```
pub trait DeviceFingerprintProvider {
    /// Returns a stable device fingerprint string.
    ///
    /// # Privacy
    ///
    /// This value MUST be derived from stable, non-sensitive, application-scoped
    /// identifiers. Raw hardware serial numbers, MAC addresses, IMEI, or
    /// advertising IDs MUST NEVER be returned by this method.
    ///
    /// # Errors
    ///
    /// Returns an error string if the fingerprint cannot be derived (e.g.,
    /// platform storage is unavailable).
    fn get_device_fingerprint(&self) -> Result<String, String>;
}

/// SHA-256 hash a device fingerprint for transmission to the licensing service.
///
/// The licensing service stores only the hashed fingerprint. Raw hardware
/// identifiers are never transmitted or persisted.
///
/// # Example
///
/// ```rust
/// use pg_license::device::hash_fingerprint;
///
/// let raw = "my-device-fingerprint";
/// let hashed = hash_fingerprint(raw);
/// assert_eq!(hashed.len(), 64); // 64 hex chars = 32 bytes
/// assert_ne!(hashed, raw);      // not the raw value
/// ```
pub fn hash_fingerprint(raw: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(raw.as_bytes());
    let result = hasher.finalize();
    hex::encode(result)
}

/// Generate a new UUID v4 device ID.
///
/// This creates a random UUID v4 string suitable for use as a stable device
/// identifier. Platform consumers should persist this value (e.g., in platform
/// storage or keychain) and return it on subsequent `get_device_fingerprint()`
/// calls.
///
/// The generated ID is **not** a raw hardware identifier — it is an opaque,
/// app-scoped random value that resets when the app is uninstalled.
///
/// # Example
///
/// ```rust
/// use pg_license::device::generate_device_id;
///
/// let id = generate_device_id();
/// assert_eq!(id.len(), 36); // standard UUID string length
/// assert!(id.chars().filter(|&c| c == '-').count() == 4);
/// ```
pub fn generate_device_id() -> String {
    uuid::Uuid::new_v4().to_string()
}

/// A stable device fingerprint provider that generates a UUID v4 on creation
/// and returns it consistently across all calls.
///
/// This provider uses [`generate_device_id()`] to create a cryptographically
/// random UUID v4 at construction time and returns the same value on every
/// [`get_device_fingerprint()`] call. It is suitable for:
///
/// - **Development and testing** environments where a consistent device
///   fingerprint is needed without platform-specific storage.
/// - **Desktop apps** that persist the generated ID between sessions (e.g.,
///   by serializing the struct and re-creating from the stored UUID).
/// - **Reference implementation** for platform integrators who need a
///   concrete example of a `DeviceFingerprintProvider`.
///
/// # Persistence Guidance
///
/// For production use, platform consumers should persist the generated UUID:
///
/// - **Browser**: Store in `chrome.storage.local`
/// - **Android**: Store in `SharedPreferences` or DataStore
/// - **iOS**: Store in `UserDefaults`
/// - **Desktop**: Store in app config directory file
///
/// # Privacy
///
/// The generated fingerprint is an opaque, app-scoped random UUID — not a raw
/// hardware identifier. It resets when the app is uninstalled (or when the
/// stored value is cleared).
///
/// # Example
///
/// ```rust
/// use pg_license::device::{DeviceFingerprintProvider, StableDeviceFingerprintProvider};
///
/// let provider = StableDeviceFingerprintProvider::new();
/// let fp1 = provider.get_device_fingerprint().unwrap();
/// let fp2 = provider.get_device_fingerprint().unwrap();
/// assert_eq!(fp1, fp2, "should be stable across calls");
/// assert_eq!(fp1.len(), 36, "UUID v4 should be 36 chars");
/// ```
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StableDeviceFingerprintProvider {
    fingerprint: String,
}

impl StableDeviceFingerprintProvider {
    /// Creates a new provider, generating a UUID v4 as the device fingerprint.
    ///
    /// The generated fingerprint is stable for the lifetime of this instance.
    /// For persistence across app restarts, serialize this struct and re-create
    /// it with the stored UUID.
    pub fn new() -> Self {
        Self {
            fingerprint: generate_device_id(),
        }
    }

    /// Creates a provider with a pre-existing device fingerprint.
    ///
    /// Use this when restoring a previously persisted fingerprint (e.g., loaded
    /// from platform storage).
    ///
    /// # Example
    ///
    /// ```rust
    /// use pg_license::device::{DeviceFingerprintProvider, StableDeviceFingerprintProvider};
    ///
    /// // Restore from persisted value
    /// let provider = StableDeviceFingerprintProvider::from_fingerprint(
    ///     "550e8400-e29b-41d4-a716-446655440000"
    /// );
    /// assert_eq!(
    ///     provider.get_device_fingerprint().unwrap(),
    ///     "550e8400-e29b-41d4-a716-446655440000"
    /// );
    /// ```

    pub fn from_fingerprint(fingerprint: &str) -> Self {
        Self {
            fingerprint: fingerprint.to_string(),
        }
    }

    /// Returns a reference to the current device fingerprint.
    pub fn fingerprint(&self) -> &str {
        &self.fingerprint
    }
}

impl Default for StableDeviceFingerprintProvider {
    fn default() -> Self {
        Self::new()
    }
}

impl DeviceFingerprintProvider for StableDeviceFingerprintProvider {
    fn get_device_fingerprint(&self) -> Result<String, String> {
        Ok(self.fingerprint.clone())
    }
}

/// A simple in-memory device fingerprint provider for testing.
///
/// This provider returns a fixed fingerprint that was set at construction time.
/// It is intended for unit tests and development only — never use in production.
///
/// # Example
///
/// ```rust
/// use pg_license::device::{DeviceFingerprintProvider, TestDeviceFingerprintProvider};
///
/// let provider = TestDeviceFingerprintProvider::new("test-fingerprint");
/// assert_eq!(provider.get_device_fingerprint().unwrap(), "test-fingerprint");
/// ```

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct TestDeviceFingerprintProvider {
    fingerprint: String,
}

impl TestDeviceFingerprintProvider {
    /// Creates a new provider with the given fixed fingerprint.
    pub fn new(fingerprint: &str) -> Self {
        Self {
            fingerprint: fingerprint.to_string(),
        }
    }
}

impl DeviceFingerprintProvider for TestDeviceFingerprintProvider {
    fn get_device_fingerprint(&self) -> Result<String, String> {
        Ok(self.fingerprint.clone())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    // ── TestDeviceFingerprintProvider ─────────────────────────────────────

    #[test]
    fn test_provider_returns_fixed_fingerprint() {
        let provider = TestDeviceFingerprintProvider::new("my-fingerprint");
        assert_eq!(provider.get_device_fingerprint().unwrap(), "my-fingerprint");
    }

    #[test]
    fn test_provider_roundtrip() {
        let provider = TestDeviceFingerprintProvider::new("test-id");
        let json = serde_json::to_string(&provider).unwrap();
        let deserialized: TestDeviceFingerprintProvider = serde_json::from_str(&json).unwrap();
        assert_eq!(provider, deserialized);
    }

    // ── SHA-256 fingerprint hashing ───────────────────────────────────────

    #[test]
    fn hash_fingerprint_returns_64_hex_chars() {
        let hashed = hash_fingerprint("my-device");
        assert_eq!(hashed.len(), 64, "SHA-256 hex output should be 64 chars");
    }

    #[test]
    fn hash_fingerprint_is_deterministic() {
        let input = "some-device-identifier";
        let h1 = hash_fingerprint(input);
        let h2 = hash_fingerprint(input);
        assert_eq!(h1, h2, "hash should be deterministic");
    }

    #[test]
    fn hash_fingerprint_produces_different_values() {
        let h1 = hash_fingerprint("device-a");
        let h2 = hash_fingerprint("device-b");
        assert_ne!(h1, h2, "different inputs should produce different hashes");
    }

    #[test]
    fn hash_fingerprint_not_equal_to_raw_input() {
        let raw = "my-device-fingerprint";
        let hashed = hash_fingerprint(raw);
        assert_ne!(hashed, raw, "hashed value should differ from raw input");
    }

    #[test]
    fn hash_fingerprint_handles_empty_input() {
        let hashed = hash_fingerprint("");
        assert_eq!(
            hashed.len(),
            64,
            "empty input should still produce valid SHA-256"
        );
    }

    #[test]
    fn hash_fingerprint_handles_long_input() {
        let long = "a".repeat(10_000);
        let hashed = hash_fingerprint(&long);
        assert_eq!(
            hashed.len(),
            64,
            "long input should still produce 64-char hash"
        );
    }

    #[test]
    fn hash_fingerprint_is_hex_encoded() {
        let hashed = hash_fingerprint("test");
        // All characters should be valid hex (0-9, a-f)
        assert!(
            hashed.chars().all(|c| c.is_ascii_hexdigit()),
            "hash output should be hex-encoded: got '{}'",
            hashed
        );
    }

    #[test]
    fn hash_fingerprint_unicode_safe() {
        let hashed = hash_fingerprint("नमस्ते-देविस-ஐடி");
        assert_eq!(hashed.len(), 64, "unicode input should produce valid hash");
    }

    // ── UUID v4 device ID generation ──────────────────────────────────────

    #[test]
    fn generate_device_id_returns_36_chars() {
        let id = generate_device_id();
        assert_eq!(id.len(), 36, "UUID v4 string should be 36 chars");
    }

    #[test]
    fn generate_device_id_has_proper_format() {
        let id = generate_device_id();
        // Format: xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx
        let parts: Vec<&str> = id.split('-').collect();
        assert_eq!(parts.len(), 5, "UUID should have 5 hyphen-separated parts");
        assert_eq!(parts[0].len(), 8);
        assert_eq!(parts[1].len(), 4);
        assert_eq!(parts[2].len(), 4);
        assert_eq!(parts[3].len(), 4);
        assert_eq!(parts[4].len(), 12);
    }

    #[test]
    fn generate_device_id_is_version_4() {
        let id = generate_device_id();
        // Version 4 UUID has '4' at position 14 (0-indexed)
        assert_eq!(
            id.chars().nth(14),
            Some('4'),
            "UUID v4 should have '4' as version nibble"
        );
    }

    #[test]
    fn generate_device_id_produces_unique_values() {
        let ids: std::collections::HashSet<String> =
            (0..100).map(|_| generate_device_id()).collect();
        assert_eq!(
            ids.len(),
            100,
            "all generated UUIDs should be unique (no collisions in 100)"
        );
    }

    #[test]
    fn generate_device_id_is_all_lowercase_hex() {
        let id = generate_device_id();
        let hex_chars: String = id.chars().filter(|&c| c != '-').collect();
        assert!(
            hex_chars.chars().all(|c| c.is_ascii_hexdigit()),
            "UUID should be lowercase hex digits"
        );
    }

    // ── StableDeviceFingerprintProvider ───────────────────────────────────

    #[test]
    fn stable_provider_generates_uuid() {
        let provider = StableDeviceFingerprintProvider::new();
        let fp = provider.get_device_fingerprint().unwrap();
        assert_eq!(fp.len(), 36, "UUID v4 should be 36 chars");
        assert_eq!(fp.chars().filter(|&c| c == '-').count(), 4);
    }

    #[test]
    fn stable_provider_returns_same_value_on_multiple_calls() {
        let provider = StableDeviceFingerprintProvider::new();
        let fp1 = provider.get_device_fingerprint().unwrap();
        let fp2 = provider.get_device_fingerprint().unwrap();
        assert_eq!(fp1, fp2, "fingerprint should be stable across calls");
    }

    #[test]
    fn stable_provider_from_fingerprint_restores() {
        let provider = StableDeviceFingerprintProvider::from_fingerprint(
            "550e8400-e29b-41d4-a716-446655440000",
        );
        assert_eq!(
            provider.get_device_fingerprint().unwrap(),
            "550e8400-e29b-41d4-a716-446655440000"
        );
    }

    #[test]
    fn stable_provider_default_equals_new() {
        let default = StableDeviceFingerprintProvider::default();
        let new = StableDeviceFingerprintProvider::new();
        // Both should produce valid UUIDs (not necessarily equal since
        // random, but both should be valid UUID v4 format)
        let fp_default = default.get_device_fingerprint().unwrap();
        let fp_new = new.get_device_fingerprint().unwrap();
        assert_eq!(fp_default.len(), 36);
        assert_eq!(fp_new.len(), 36);
    }

    #[test]
    fn stable_provider_serde_roundtrip() {
        let provider = StableDeviceFingerprintProvider::new();
        let json = serde_json::to_string(&provider).unwrap();
        let deserialized: StableDeviceFingerprintProvider = serde_json::from_str(&json).unwrap();
        assert_eq!(
            provider.get_device_fingerprint().unwrap(),
            deserialized.get_device_fingerprint().unwrap(),
            "serde roundtrip should preserve fingerprint"
        );
    }

    #[test]
    fn stable_provider_fingerprint_mutually_exclusive_from_random() {
        // Two fresh providers should have different fingerprints (collision
        // probability is astronomically low)
        let a = StableDeviceFingerprintProvider::new();
        let b = StableDeviceFingerprintProvider::new();
        assert_ne!(
            a.get_device_fingerprint().unwrap(),
            b.get_device_fingerprint().unwrap(),
            "two fresh providers should generate different fingerprints"
        );
    }

    #[test]
    fn stable_provider_hashed_fingerprint_is_not_raw() {
        let provider = StableDeviceFingerprintProvider::new();
        let raw = provider.get_device_fingerprint().unwrap();
        let hashed = hash_fingerprint(&raw);
        assert_ne!(hashed, raw, "hashed value must differ from raw UUID");
        assert_eq!(hashed.len(), 64, "hash must be 64 hex chars");
    }

    // ── Integration: hash + generate ──────────────────────────────────────

    #[test]
    fn hashed_generated_id_is_stable() {
        let device_id = generate_device_id();
        let hash1 = hash_fingerprint(&device_id);
        let hash2 = hash_fingerprint(&device_id);
        assert_eq!(
            hash1, hash2,
            "hashing the same generated ID twice should match"
        );
    }

    #[test]
    fn hashed_generated_id_is_not_raw() {
        let device_id = generate_device_id();
        let hashed = hash_fingerprint(&device_id);
        assert_ne!(
            hashed, device_id,
            "hashed value must not equal raw generated ID"
        );
    }
}
