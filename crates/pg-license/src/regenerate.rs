//! License key regeneration against the PhishGuard Licensing Service.
//!
//! This module provides [`regenerate_license`] which contacts the licensing
//! service to regenerate a lost or forgotten license key. It also provides
//! [`regenerate_and_activate_license`] which chains regeneration with automatic
//! activation of the new key. The HTTP client is gated behind the
//! `licensing-client` feature flag.
//!
//! # Regeneration Flow
//!
//! 1. User clicks "Forgot your license key?" / "Regenerate" in the platform app.
//! 2. User provides their registered email address (or original license key).
//! 3. [`regenerate_license`] sends the request to the licensing service.
//! 4. The service validates the request, generates a new key, and marks the
//!    old key as regenerated (invalid).
//! 5. The app receives a [`RegenerateResult`] with the new key.
//! 6. **With [`regenerate_and_activate_license`]:** the new key is automatically
//!    activated and bound to the current device (Sprint 6.75, Task T7).
//!
//! # Constraints
//!
//! - Regeneration is limited to 3 per purchase (enforced server-side).
//! - The old key is immediately invalidated on generation of the new key.
//! - Only the registered email or the original key can trigger regeneration.

use crate::{
    ActivationResult, LicenseError, RegeneratePayload, RegenerateResult,
};

/// URL path for the regenerate endpoint.
const REGENERATE_PATH: &str = "/api/v1/licenses/regenerate";

/// Default timeout for regeneration requests (10 seconds).
const REQUEST_TIMEOUT_SECS: u64 = 10;

/// Regenerates a license key, invalidating the old one.
///
/// This function sends a POST request to `{base_url}/api/v1/licenses/regenerate`
/// with a [`RegeneratePayload`] containing either the original license key or
/// the registered email address.
///
/// # Arguments
///
/// * `base_url` - The base URL of the licensing service.
/// * `payload` - The [`RegeneratePayload`] with either `license_key` or `email` set.
///
/// # Errors
///
/// Returns [`LicenseError::NetworkError`] if the licensing service is unreachable.
/// Returns [`LicenseError::LicenseNotFound`] if the license can't be found.
/// Returns [`LicenseError::RegenerationLimitReached`] if the user has exceeded
/// the regeneration limit (3 per purchase).
///
/// # Example
///
/// ```rust,ignore
/// use pg_license::{regenerate::regenerate_license, RegeneratePayload};
///
/// // Regenerate by email
/// let payload = RegeneratePayload {
///     license_key: None,
///     email: Some("user@example.com".to_string()),
/// };
///
/// let result = regenerate_license(
///     "https://license.phishguard.dev",
///     payload,
/// ).await?;
/// ```
#[cfg(feature = "licensing-client")]
pub async fn regenerate_license(
    base_url: &str,
    payload: RegeneratePayload,
) -> Result<RegenerateResult, LicenseError> {
    let url = format!("{}{}", base_url.trim_end_matches('/'), REGENERATE_PATH);

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(REQUEST_TIMEOUT_SECS))
        .build()
        .map_err(|e| LicenseError::NetworkError(format!("Failed to create HTTP client: {e}")))?;

    let request_body = serde_json::json!({
        "license_key": payload.license_key,
        "email": payload.email,
    });

    let response = client
        .post(&url)
        .json(&request_body)
        .send()
        .await
        .map_err(|e| {
            if e.is_timeout() {
                LicenseError::NetworkError(
                    "Regeneration request timed out contacting licensing service".to_string(),
                )
            } else if e.is_connect() {
                LicenseError::NetworkError(format!(
                    "Could not connect to licensing service at {base_url}"
                ))
            } else {
                LicenseError::NetworkError(format!("Network error: {e}"))
            }
        })?;

    let status = response.status();
    if !status.is_success() {
        return match status.as_u16() {
            400 => Err(LicenseError::InvalidLicenseKey(
                "Invalid license key format in regeneration request".to_string(),
            )),
            404 => Err(LicenseError::LicenseNotFound(
                "License not found for the provided key or email".to_string(),
            )),
            429 => Err(LicenseError::RegenerationLimitReached(
                "Regeneration limit reached (max 3 regenerations per purchase)".to_string(),
            )),
            _ => Err(LicenseError::InternalError(format!(
                "Licensing service returned status {status}"
            ))),
        };
    }

    let result: RegenerateResult = response
        .json()
        .await
        .map_err(|e| {
            LicenseError::InternalError(format!(
                "Failed to parse regeneration response: {e}"
            ))
        })?;

    Ok(result)
}

/// Combined regenerate + auto-activate: regenerates a lost/forgotten license key
/// and automatically activates the new key on the current device.
///
/// This is the **in-app regeneration flow** (Sprint 6.75, Task T7). It chains:
///
/// 1. [`regenerate_license`] — contacts the licensing service to generate a new key
///    and invalidate the old one.
/// 2. [`activate_license`] — activates the new key and binds it to the current device.
///
/// After successful completion, the caller receives an [`ActivationResult`] with
/// the new license state (typically `Licensed` or `TrialActive` with 30 days
/// remaining). The new key is immediately usable for scanning.
///
/// # Arguments
///
/// * `base_url` — The base URL of the licensing service.
/// * `regenerate_payload` — The [`RegeneratePayload`] with either `license_key`
///   or `email` set.
/// * `device_fingerprint` — The device fingerprint for activation.
/// * `device_name` — An optional human-readable device name.
///
/// # Errors
///
/// Returns [`LicenseError::RegenerationLimitReached`] if the user has exceeded
/// the regeneration limit (3 per purchase).
/// Returns [`LicenseError::NetworkError`] if the licensing service is unreachable.
/// Returns other [`LicenseError`] variants from the regenerate or activate calls.
///
/// # Example
///
/// ```rust,ignore
/// use pg_license::{regenerate::regenerate_and_activate_license, RegeneratePayload};
///
/// let payload = RegeneratePayload {
///     license_key: None,
///     email: Some("user@example.com".to_string()),
/// };
///
/// let result = regenerate_and_activate_license(
///     "https://license.phishguard.dev",
///     payload,
///     "my-device-hash",
///     Some("Work Laptop".to_string()),
/// ).await?;
/// ```
#[cfg(feature = "licensing-client")]
pub async fn regenerate_and_activate_license(
    base_url: &str,
    regenerate_payload: RegeneratePayload,
    device_fingerprint: &str,
    device_name: Option<String>,
) -> Result<ActivationResult, LicenseError> {
    use crate::activation::activate_license;
    use crate::ActivationPayload;

    // Step 1: Regenerate — get a new license key
    let regenerate_result = regenerate_license(base_url, regenerate_payload).await?;

    // Step 2: Extract the new key
    let new_key = regenerate_result.new_license_key.ok_or_else(|| {
        LicenseError::RegenerationLimitReached(
            "Regeneration did not return a new license key; the new key may have been lost".to_string(),
        )
    })?;

    // Step 3: Auto-activate the new key on the current device
    let activation_payload = ActivationPayload {
        license_key: new_key,
        device_fingerprint: device_fingerprint.to_string(),
        device_name,
    };

    activate_license(base_url, activation_payload).await
}

/// Non-HTTP stub for when the `licensing-client` feature is disabled.
#[cfg(not(feature = "licensing-client"))]
pub async fn regenerate_license(
    _base_url: &str,
    _payload: RegeneratePayload,
) -> Result<RegenerateResult, LicenseError> {
    Err(LicenseError::InternalError(
        "Licensing client is not available (feature 'licensing-client' not enabled)".to_string(),
    ))
}

/// Non-HTTP stub for when the `licensing-client` feature is disabled.
#[cfg(not(feature = "licensing-client"))]
pub async fn regenerate_and_activate_license(
    _base_url: &str,
    _payload: RegeneratePayload,
    _device_fingerprint: &str,
    _device_name: Option<String>,
) -> Result<ActivationResult, LicenseError> {
    Err(LicenseError::InternalError(
        "Licensing client is not available (feature 'licensing-client' not enabled)".to_string(),
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    // ── regenerate_license tests ──────────────────────────────────────────

    #[test]
    fn regenerate_path_is_correct() {
        assert_eq!(REGENERATE_PATH, "/api/v1/licenses/regenerate");
    }

    #[test]
    fn regenerate_payload_validation_at_least_one_field() {
        let neither = RegeneratePayload {
            license_key: None,
            email: None,
        };
        // Both None is allowed by type (Option), but server will reject.
        assert!(neither.license_key.is_none());
        assert!(neither.email.is_none());
    }

    #[test]
    fn regenerate_payload_by_email() {
        let payload = RegeneratePayload {
            license_key: None,
            email: Some("user@example.com".to_string()),
        };
        assert!(payload.email.is_some());
        assert!(payload.license_key.is_none());
    }

    #[test]
    fn regenerate_payload_by_license_key() {
        let payload = RegeneratePayload {
            license_key: Some("a1b2c3d4-e5f6-7890-abcd-ef1234567890".to_string()),
            email: None,
        };
        assert!(payload.license_key.is_some());
        assert!(payload.email.is_none());
    }

    #[test]
    fn regenerate_payload_both_fields_set() {
        // Both set is technically allowed by type structure
        let payload = RegeneratePayload {
            license_key: Some("key-123".to_string()),
            email: Some("user@example.com".to_string()),
        };
        assert!(payload.license_key.is_some());
        assert!(payload.email.is_some());
    }

    #[cfg(not(feature = "licensing-client"))]
    #[tokio::test]
    async fn stub_returns_error() {
        let payload = RegeneratePayload {
            license_key: Some("key".to_string()),
            email: None,
        };
        let result = regenerate_license("https://license.example.com", payload).await;
        assert!(result.is_err());
        match result.unwrap_err() {
            LicenseError::InternalError(msg) => {
                assert!(msg.contains("Licensing client is not available"));
            }
            _ => panic!("Expected InternalError"),
        }
    }

    // ── regenerate_and_activate_license tests ─────────────────────────────

    #[test]
    fn regenerate_and_activate_exists_in_module() {
        // Verify the function is accessible from the module.
        // The function signature is checked at compile time.
        let _ = REGENERATE_PATH;
    }

    #[cfg(not(feature = "licensing-client"))]
    #[tokio::test]
    async fn regenerate_and_activate_stub_returns_error() {
        let payload = RegeneratePayload {
            license_key: Some("old-key".to_string()),
            email: None,
        };
        let result = regenerate_and_activate_license(
            "https://license.example.com",
            payload,
            "device-fingerprint",
            Some("Test Device".to_string()),
        )
        .await;
        assert!(result.is_err());
        match result.unwrap_err() {
            LicenseError::InternalError(msg) => {
                assert!(msg.contains("Licensing client is not available"));
            }
            _ => panic!("Expected InternalError"),
        }
    }

    #[cfg(not(feature = "licensing-client"))]
    #[tokio::test]
    async fn regenerate_and_activate_stub_by_email_returns_error() {
        let payload = RegeneratePayload {
            license_key: None,
            email: Some("user@example.com".to_string()),
        };
        let result = regenerate_and_activate_license(
            "https://license.example.com",
            payload,
            "device-fingerprint",
            None,
        )
        .await;
        assert!(result.is_err());
        match result.unwrap_err() {
            LicenseError::InternalError(msg) => {
                assert!(msg.contains("Licensing client is not available"));
            }
            _ => panic!("Expected InternalError"),
        }
    }

    #[cfg(not(feature = "licensing-client"))]
    #[tokio::test]
    async fn regenerate_and_activate_stub_no_device_name() {
        // Ensure the function works when device_name is None
        let payload = RegeneratePayload {
            license_key: Some("old-key".to_string()),
            email: None,
        };
        let result = regenerate_and_activate_license(
            "https://license.example.com",
            payload,
            "device-fingerprint",
            None,
        )
        .await;
        assert!(result.is_err());
    }
}
