//! License activation against the PhishGuard Licensing Service.
//!
//! This module provides [`activate_license`] which contacts the licensing
//! service to activate and bind a license key to the current device. The
//! HTTP client is gated behind the `licensing-client` feature flag.
//!
//! # Activation Flow
//!
//! 1. User enters a license key in the platform app.
//! 2. The app derives a stable device fingerprint.
//! 3. [`activate_license`] sends the key + fingerprint to the licensing service.
//! 4. The service validates the key, binds it to the fingerprint, and starts
//!    the 30-day timer (or marks it as paid).
//! 5. The app receives an [`ActivationResult`] and updates the local cache.
//!
//! # Privacy
//!
//! Only the license key and a hashed device fingerprint are sent to the
//! licensing service. No scanned URLs, browsing history, or user message
//! data is ever transmitted.

use crate::{ActivationPayload, ActivationResult, LicenseError};

/// URL path for the activate endpoint.
const ACTIVATE_PATH: &str = "/api/v1/licenses/activate";

/// Default timeout for activation requests (15 seconds — activation may involve
/// payment verification).
const REQUEST_TIMEOUT_SECS: u64 = 15;

/// Activates a license key and binds it to the current device.
///
/// This function sends a POST request to `{base_url}/api/v1/licenses/activate`
/// with the activation payload containing the license key and device fingerprint.
///
/// # Arguments
///
/// * `base_url` - The base URL of the licensing service.
/// * `payload` - The [`ActivationPayload`] containing the license key and
///   device fingerprint.
///
/// # Errors
///
/// Returns [`LicenseError::NetworkError`] if the licensing service is unreachable.
/// Returns [`LicenseError::ActivationFailed`] if the activation is rejected by
/// the server.
///
/// # Example
///
/// ```rust,ignore
/// use pg_license::{activation::activate_license, ActivationPayload};
///
/// let payload = ActivationPayload {
///     license_key: "a1b2c3d4-...".to_string(),
///     device_fingerprint: "my-fingerprint".to_string(),
///     device_name: Some("My Laptop".to_string()),
/// };
///
/// let result = activate_license(
///     "https://license.phishguard.dev",
///     payload,
/// ).await?;
/// ```
#[cfg(feature = "licensing-client")]
pub async fn activate_license(
    base_url: &str,
    payload: ActivationPayload,
) -> Result<ActivationResult, LicenseError> {
    let url = format!("{}{}", base_url.trim_end_matches('/'), ACTIVATE_PATH);

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(REQUEST_TIMEOUT_SECS))
        .build()
        .map_err(|e| LicenseError::NetworkError(format!("Failed to create HTTP client: {e}")))?;

    let request_body = serde_json::json!({
        "license_key": payload.license_key,
        "device_fingerprint": payload.device_fingerprint,
        "device_name": payload.device_name,
    });

    let response = client
        .post(&url)
        .json(&request_body)
        .send()
        .await
        .map_err(|e| {
            if e.is_timeout() {
                LicenseError::NetworkError(
                    "Activation request timed out contacting licensing service".to_string(),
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
                "Invalid license key format".to_string(),
            )),
            404 => Err(LicenseError::LicenseNotFound(
                "License key not found on server".to_string(),
            )),
            // 409: Already bound to a different device
            409 => Err(LicenseError::DeviceMismatch(
                "License is already bound to a different device".to_string(),
            )),
            // 410: Expired
            410 => Err(LicenseError::LicenseExpired(
                "License has expired".to_string(),
            )),
            // 451: Revoked
            451 => Err(LicenseError::LicenseRevoked(
                "License has been revoked".to_string(),
            )),
            _ => Err(LicenseError::ActivationFailed(format!(
                "Licensing service returned status {status}"
            ))),
        };
    }

    let result: ActivationResult = response
        .json()
        .await
        .map_err(|e| {
            LicenseError::ActivationFailed(format!(
                "Failed to parse activation response: {e}"
            ))
        })?;

    Ok(result)
}

/// Non-HTTP stub for when the `licensing-client` feature is disabled.
#[cfg(not(feature = "licensing-client"))]
pub async fn activate_license(
    _base_url: &str,
    _payload: ActivationPayload,
) -> Result<ActivationResult, LicenseError> {
    Err(LicenseError::InternalError(
        "Licensing client is not available (feature 'licensing-client' not enabled)".to_string(),
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn activate_path_is_correct() {
        assert_eq!(ACTIVATE_PATH, "/api/v1/licenses/activate");
    }

    #[cfg(not(feature = "licensing-client"))]
    #[tokio::test]
    async fn stub_returns_error() {
        let payload = ActivationPayload {
            license_key: "key".to_string(),
            device_fingerprint: "fp".to_string(),
            device_name: None,
        };
        let result = activate_license("https://license.example.com", payload).await;
        assert!(result.is_err());
        match result.unwrap_err() {
            LicenseError::InternalError(msg) => {
                assert!(msg.contains("Licensing client is not available"));
            }
            _ => panic!("Expected InternalError"),
        }
    }
}
