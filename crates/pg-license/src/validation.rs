//! License validation against the PhishGuard Licensing Service.
//!
//! This module provides [`validate_license`] which contacts the licensing
//! service to validate a license key + device fingerprint pair. The HTTP
//! client is gated behind the `licensing-client` feature flag.
//!
//! # Architecture
//!
//! ```text
//! Platform App
//!   │
//!   ├── LicenseCache (cache.rs) ── fast path: return cached result
//!   │
//!   └── validate_license() ── HTTP POST to /api/v1/licenses/validate
//!         │
//!         ▼
//!   Licensing Service (backend)
//! ```
//!
//! # Privacy
//!
//! Only the license key and a hashed device fingerprint are sent to the
//! licensing service. No scanned URLs, browsing history, or user message
//! data is ever transmitted.

use crate::{LicenseError, LicenseValidationResult};

/// URL path for the validate endpoint.
const VALIDATE_PATH: &str = "/api/v1/licenses/validate";

/// Default timeout for validation requests (10 seconds).
const REQUEST_TIMEOUT_SECS: u64 = 10;

/// Validates a license key + device fingerprint against the licensing service.
///
/// This function sends a POST request to `{base_url}/api/v1/licenses/validate`
/// with the given license key and device fingerprint. It returns a
/// [`LicenseValidationResult`] indicating the current state of the license.
///
/// # Arguments
///
/// * `base_url` - The base URL of the licensing service (e.g., `https://license.phishguard.dev`).
/// * `license_key` - The UUID-format license key to validate.
/// * `device_fingerprint` - The device fingerprint (hashed, privacy-preserving ID).
///
/// # Errors
///
/// Returns [`LicenseError::NetworkError`] if the licensing service is unreachable
/// or returns a non-success HTTP status. Returns other [`LicenseError`] variants
/// based on the server response.
///
/// # Example
///
/// ```rust,ignore
/// use pg_license::validation::validate_license;
///
/// let result = validate_license(
///     "https://license.phishguard.dev",
///     "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
///     "my-device-fingerprint",
/// ).await?;
/// ```
#[cfg(feature = "licensing-client")]
pub async fn validate_license(
    base_url: &str,
    license_key: &str,
    device_fingerprint: &str,
) -> Result<LicenseValidationResult, LicenseError> {
    let url = format!("{}{}", base_url.trim_end_matches('/'), VALIDATE_PATH);

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(REQUEST_TIMEOUT_SECS))
        .build()
        .map_err(|e| LicenseError::NetworkError(format!("Failed to create HTTP client: {e}")))?;

    let payload = serde_json::json!({
        "license_key": license_key,
        "device_fingerprint": device_fingerprint,
    });

    let response = client
        .post(&url)
        .json(&payload)
        .send()
        .await
        .map_err(|e| {
            if e.is_timeout() {
                LicenseError::NetworkError("Request timed out contacting licensing service".to_string())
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
            404 => Err(LicenseError::LicenseNotFound(
                "License key not found on server".to_string(),
            )),
            409 => Err(LicenseError::DeviceMismatch(
                "License is bound to a different device".to_string(),
            )),
            410 => Err(LicenseError::LicenseExpired(
                "License has expired".to_string(),
            )),
            451 => Err(LicenseError::LicenseRevoked(
                "License has been revoked".to_string(),
            )),
            _ => Err(LicenseError::NetworkError(format!(
                "Licensing service returned status {status}"
            ))),
        };
    }

    let result: LicenseValidationResult = response
        .json()
        .await
        .map_err(|e| LicenseError::InternalError(format!("Failed to parse validation response: {e}")))?;

    Ok(result)
}

/// Non-HTTP stub for when the `licensing-client` feature is disabled.
///
/// This stub returns an error indicating that the licensing client is not
/// available. It exists so that code referencing `validate_license` compiles
/// even without the HTTP client feature.
#[cfg(not(feature = "licensing-client"))]
pub async fn validate_license(
    _base_url: &str,
    _license_key: &str,
    _device_fingerprint: &str,
) -> Result<LicenseValidationResult, LicenseError> {
    Err(LicenseError::InternalError(
        "Licensing client is not available (feature 'licensing-client' not enabled)".to_string(),
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validate_path_is_correct() {
        assert_eq!(VALIDATE_PATH, "/api/v1/licenses/validate");
    }

    #[cfg(not(feature = "licensing-client"))]
    #[tokio::test]
    async fn stub_returns_error() {
        let result = validate_license(
            "https://license.example.com",
            "key",
            "fingerprint",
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
}
