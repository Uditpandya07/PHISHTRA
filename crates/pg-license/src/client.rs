//! High-level licensing client that wraps validation, activation, regeneration,
//! device fingerprinting, and local caching into a single convenience API.
//!
//! This module provides [`LicenseClient`], which is the intended entry point for
//! platform consumers. It handles:
//!
//! - **Caching**: Validation results are cached with a configurable TTL so the app
//!   does not contact the licensing service on every operation.
//! - **Fingerprinting**: Delegates device fingerprint retrieval to the platform's
//!   [`DeviceFingerprintProvider`] implementation.
//! - **Error handling**: Maps HTTP/network errors to structured [`LicenseError`] variants.
//!
//! # Example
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
//! let client = LicenseClient::new(
//!     "https://license.phishguard.dev",
//!     MyDeviceProvider,
//! );
//!
//! // Check if the scanner should be enabled
//! let state = client.check_license("my-license-key").await?;
//! if state.can_scan() {
//!     // Enable scanner
//! }
//! ```

use crate::cache::LicenseCache;
use crate::device::DeviceFingerprintProvider;
use crate::{
    ActivationPayload, ActivationResult, LicenseError, LicenseState,
    LicenseValidationResult, RegeneratePayload, RegenerateResult,
};

/// High-level licensing client for platform consumers.
///
/// `LicenseClient` wraps validation, activation, regeneration, and local
/// caching into a single convenient API. It requires:
///
/// - A **base URL** pointing to the PhishGuard Licensing Service.
/// - A **device fingerprint provider** that returns a stable, privacy-preserving
///   device identifier.
///
/// # Type Parameters
///
/// * `D` — A type implementing [`DeviceFingerprintProvider`], used to derive
///   the device fingerprint for activation and validation requests.
///
/// # Caching
///
/// The client uses an in-memory [`LicenseCache`] with a configurable TTL
/// (default 1 hour). Validation results are cached to avoid network calls
/// on every check. The cache is automatically consulted by [`check_license`]
/// before making a network request.
///
/// # Privacy
///
/// - Only the license key and a hashed device fingerprint are sent to the
///   licensing service.
/// - No scanned URLs, browsing history, or user message data is ever transmitted.
/// - Device fingerprints are never raw hardware identifiers.
///
/// [`check_license`]: LicenseClient::check_license
#[derive(Debug)]
pub struct LicenseClient<D: DeviceFingerprintProvider> {
    /// Base URL of the licensing service.
    base_url: String,
    /// Device fingerprint provider.
    device_provider: D,
    /// Local license cache.
    cache: LicenseCache,
}

impl<D: DeviceFingerprintProvider> LicenseClient<D> {
    /// Creates a new licensing client with the given service URL and device provider.
    ///
    /// The cache uses the default TTL of 1 hour.
    ///
    /// # Arguments
    ///
    /// * `base_url` — The base URL of the licensing service (e.g.,
    ///   `https://license.phishguard.dev`).
    /// * `device_provider` — A device fingerprint provider.
    pub fn new(base_url: &str, device_provider: D) -> Self {
        Self {
            base_url: base_url.trim_end_matches('/').to_string(),
            device_provider,
            cache: LicenseCache::new(),
        }
    }

    /// Returns a reference to the device fingerprint provider.
    pub fn device_provider(&self) -> &D {
        &self.device_provider
    }

    /// Returns a reference to the license cache.
    pub fn cache(&self) -> &LicenseCache {
        &self.cache
    }

    /// Returns a mutable reference to the license cache.
    pub fn cache_mut(&mut self) -> &mut LicenseCache {
        &mut self.cache
    }

    /// Clears the local license cache.
    pub fn clear_cache(&mut self) {
        self.cache.clear();
    }

    /// Checks the license status, using the cache if possible.
    ///
    /// This is the primary method that platform consumers should call to
    /// determine whether the scanner should be enabled. It:
    ///
    /// 1. Checks the local cache for a valid (non-expired) result.
    /// 2. If cached, returns the cached result immediately (no network call).
    /// 3. If not cached, calls [`validate_license`] and caches the result.
    ///
    /// # Arguments
    ///
    /// * `license_key` — The UUID-format license key to validate.
    ///
    /// # Errors
    ///
    /// Returns a [`LicenseError`] if both the cache is empty and the network
    /// validation fails.
    ///
    /// # Example
    ///
    /// ```rust,ignore
    /// let result = client.check_license("my-license-key").await?;
    /// if result.can_scan() {
    ///     println!("Scanner enabled ({} days remaining)", result.days_remaining);
    /// }
    /// ```
    ///
    /// [`validate_license`]: crate::validation::validate_license
    pub async fn check_license(
        &mut self,
        license_key: &str,
    ) -> Result<LicenseValidationResult, LicenseError> {
        // Fast path: return cached result if available
        if let Some(cached) = self.cache.get() {
            return Ok(cached.clone());
        }

        // Slow path: validate with the licensing service
        let fingerprint = self
            .device_provider
            .get_device_fingerprint()
            .map_err(|e| LicenseError::DeviceFingerprintError(e))?;

        let result = crate::validation::validate_license(
            &self.base_url,
            license_key,
            &fingerprint,
        )
        .await?;

        // Cache the result
        self.cache.set(result.clone());
        Ok(result)
    }

    /// Activates a license key and binds it to the current device.
    ///
    /// After successful activation, the result is cached locally.
    ///
    /// # Arguments
    ///
    /// * `license_key` — The UUID-format license key to activate.
    /// * `device_name` — An optional human-readable name for this device.
    ///
    /// # Errors
    ///
    /// Returns a [`LicenseError`] if activation fails (e.g., key not found,
    /// already bound, expired, revoked).
    ///
    /// # Example
    ///
    /// ```rust,ignore
    /// let result = client.activate("my-license-key", Some("My Work Laptop")).await?;
    /// if result.is_success() {
    ///     println!("Activated! {}", result.days_remaining);
    /// }
    /// ```
    pub async fn activate(
        &mut self,
        license_key: &str,
        device_name: Option<String>,
    ) -> Result<ActivationResult, LicenseError> {
        let fingerprint = self
            .device_provider
            .get_device_fingerprint()
            .map_err(|e| LicenseError::DeviceFingerprintError(e))?;

        let payload = ActivationPayload {
            license_key: license_key.to_string(),
            device_fingerprint: fingerprint,
            device_name,
        };

        let result = crate::activation::activate_license(&self.base_url, payload).await?;

        // Cache the resulting validation state
        let validation = LicenseValidationResult {
            state: result.state,
            days_remaining: result.days_remaining,
            product_tier: Some(result.product_tier.clone()),
            message: result.message.clone(),
        };
        self.cache.set(validation);

        Ok(result)
    }

    /// Regenerates a lost/forgotten license key.
    ///
    /// This method regenerates but does **not** auto-activate the new key.
    /// The caller receives the new key and must activate it separately
    /// (or use [`regenerate_and_activate`] instead).
    ///
    /// # Arguments
    ///
    /// * `payload` — A [`RegeneratePayload`] with the original key or email.
    ///
    /// # Errors
    ///
    /// Returns [`LicenseError::RegenerationLimitReached`] if the user has
    /// exceeded the regeneration limit.
    ///
    /// # Example
    ///
    /// ```rust,ignore
    /// use pg_license::RegeneratePayload;
    ///
    /// let payload = RegeneratePayload {
    ///     license_key: None,
    ///     email: Some("user@example.com".to_string()),
    /// };
    /// let result = client.regenerate(payload).await?;
    /// ```
    ///
    /// [`regenerate_and_activate`]: LicenseClient::regenerate_and_activate
    pub async fn regenerate(
        &mut self,
        payload: RegeneratePayload,
    ) -> Result<RegenerateResult, LicenseError> {
        let result =
            crate::regenerate::regenerate_license(&self.base_url, payload).await?;

        // Clear cache since the old key is now invalid
        self.cache.clear();

        Ok(result)
    }

    /// Combined in-app regeneration + auto-activation flow (Sprint 6.75, Task T7).
    ///
    /// This is the primary method that platform consumers should call when the
    /// user triggers the "Forgot your license key?" flow. It:
    ///
    /// 1. **Regenerates** the license key via the licensing service (old key invalidated).
    /// 2. **Auto-activates** the new key and binds it to the current device.
    /// 3. **Caches** the activation result locally so the scanner is immediately usable.
    ///
    /// # Arguments
    ///
    /// * `payload` — A [`RegeneratePayload`] with either the original `license_key`
    ///   or the registered `email`.
    ///
    /// # Errors
    ///
    /// Returns [`LicenseError::RegenerationLimitReached`] if the user has
    /// exceeded the regeneration limit (3 per purchase).
    /// Returns [`LicenseError::NetworkError`] if the licensing service is unreachable.
    /// Returns other [`LicenseError`] variants from the regenerate or activate calls.
    ///
    /// # Example
    ///
    /// ```rust,ignore
    /// use pg_license::RegeneratePayload;
    ///
    /// // User enters their registered email
    /// let payload = RegeneratePayload {
    ///     license_key: None,
    ///     email: Some("user@example.com".to_string()),
    /// };
    ///
    /// match client.regenerate_and_activate(payload).await {
    ///     Ok(activation) => {
    ///         // Scanner is now active with the new key
    ///         println!("License renewed! Days remaining: {}", activation.days_remaining);
    ///     }
    ///     Err(e) => {
    ///         // Show error to user
    ///         println!("Regeneration failed: {}", e.summary());
    ///     }
    /// }
    /// ```
    pub async fn regenerate_and_activate(
        &mut self,
        payload: RegeneratePayload,
        device_name: Option<String>,
    ) -> Result<ActivationResult, LicenseError> {
        let fingerprint = self
            .device_provider
            .get_device_fingerprint()
            .map_err(|e| LicenseError::DeviceFingerprintError(e))?;

        let result = crate::regenerate::regenerate_and_activate_license(
            &self.base_url,
            payload,
            &fingerprint,
            device_name,
        )
        .await?;

        // Cache the resulting validation state so the new key is immediately usable
        let validation = LicenseValidationResult {
            state: result.state,
            days_remaining: result.days_remaining,
            product_tier: Some(result.product_tier.clone()),
            message: result.message.clone(),
        };
        self.cache.set(validation);

        Ok(result)
    }

    /// Returns the current license state from the cache, without making a network call.
    ///
    /// Returns `None` if the cache is empty or expired.
    pub fn cached_state(&self) -> Option<LicenseState> {
        self.cache.get().map(|r| r.state)
    }

    /// Returns `true` if the cached license state allows scanning.
    ///
    /// This is a non-blocking check that does not contact the licensing service.
    /// Returns `false` if no valid cached result exists.
    pub fn can_scan_cached(&self) -> bool {
        self.cache.get().map_or(false, |r| r.is_valid())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::device::TestDeviceFingerprintProvider;

    #[test]
    fn client_new_sets_base_url() {
        let provider = TestDeviceFingerprintProvider::new("test-fp");
        let client = LicenseClient::new("https://license.example.com/", provider);
        assert_eq!(client.base_url, "https://license.example.com");
    }

    #[test]
    fn client_without_licensing_client_cached_state() {
        let provider = TestDeviceFingerprintProvider::new("test-fp");
        let mut client = LicenseClient::new("https://license.example.com", provider);

        // Initially no cached state
        assert!(client.cached_state().is_none());
        assert!(!client.can_scan_cached());

        // Set a cached result manually
        let result = LicenseValidationResult {
            state: LicenseState::Licensed,
            days_remaining: 30,
            product_tier: Some(crate::ProductTier::Browser),
            message: "Active".to_string(),
        };
        client.cache.set(result);
        assert_eq!(
            client.cached_state(),
            Some(LicenseState::Licensed)
        );
        assert!(client.can_scan_cached());
    }

    #[test]
    fn client_clear_cache_empties_it() {
        let provider = TestDeviceFingerprintProvider::new("test-fp");
        let mut client = LicenseClient::new("https://license.example.com", provider);
        client.cache.set(LicenseValidationResult {
            state: LicenseState::Licensed,
            days_remaining: 30,
            product_tier: None,
            message: "".to_string(),
        });
        assert!(client.can_scan_cached());
        client.clear_cache();
        assert!(!client.can_scan_cached());
    }

    #[test]
    fn client_device_provider_is_accessible() {
        let provider = TestDeviceFingerprintProvider::new("my-fp");
        let client = LicenseClient::new("https://license.example.com", provider);
        assert_eq!(
            client.device_provider().get_device_fingerprint().unwrap(),
            "my-fp"
        );
    }
}
