//! Shared licensing contract types for PhishGuard AI.
//!
//! These types define the **shared platform contract** (Sprint 6.75, Task T1)
//! that all platform consumers use to interact with the PhishGuard Licensing
//! Service. They are the canonical Rust representation of the licensing API
//! contract defined in `backend/licensing-service/api-spec.yaml`.
//!
//! # Mapping to Backend API
//!
//! | pg-license type | Backend schema (Python) | API endpoint |
//! |---|---|---|
//! | [`LicenseValidationResult`] | `ValidateLicenseResponse` | `POST /api/v1/licenses/validate` |
//! | [`ActivationPayload`] | `ActivateLicenseRequest` | `POST /api/v1/licenses/activate` |
//! | [`ActivationResult`] | `ActivateLicenseResponse` | `POST /api/v1/licenses/activate` |
//! | [`RegeneratePayload`] | `RegenerateLicenseRequest` | `POST /api/v1/licenses/regenerate` |
//! | [`RegenerateResult`] | `RegenerateLicenseResponse` | `POST /api/v1/licenses/regenerate` |
//! | [`ProductTier`] | `ProductTier` | — (enum used by multiple endpoints) |
//! | [`LicenseState`] | `TrialState` | Derived from validation/activation response |
//!
//! # Stabilization
//!
//! These types are part of the frozen platform contract. Changes require
//! cross-agent acknowledgement and coordinated version bumps across all
//! platform consumers.

use serde::{Deserialize, Serialize};

// ── Product Tier ───────────────────────────────────────────────────────────

/// Which PhishGuard product a licence unlocks.
///
/// This maps to the ``product_tier`` field in the licensing service API.
///
/// # Variants
///
/// | Variant | Product | Notes |
/// |---|---|---|
/// | `Browser` | Browser extension (Chrome, Edge, Firefox, Safari) | First MVP target |
/// | `Android` | Android app | Second MVP target |
/// | `Desktop` | Desktop companion (Windows, macOS, Linux) | Third target |
/// | `Ios` | iOS app | Fourth target |
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ProductTier {
    /// Browser extension (Chrome, Edge, Firefox, Safari)
    Browser,
    /// Android app
    Android,
    /// Desktop companion (Windows, macOS, Linux)
    Desktop,
    /// iOS app
    Ios,
}

impl std::fmt::Display for ProductTier {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            ProductTier::Browser => write!(f, "browser"),
            ProductTier::Android => write!(f, "android"),
            ProductTier::Desktop => write!(f, "desktop"),
            ProductTier::Ios => write!(f, "ios"),
        }
    }
}

// ── License State ─────────────────────────────────────────────────────────

/// The user-facing license state, designed for clear communication in platform UIs.
///
/// This enum is derived from the backend's ``LicenseStatus`` and ``TrialState``
/// enums and represents the subset of states that client apps need to display
/// the right messaging and call-to-action buttons.
///
/// # State Machine
///
/// ```text
///                    ┌──────────────┐
///                    │  Unlicensed  │  ← No license key configured
///                    └──────┬───────┘
///                           │ activate
///                           ▼
///                    ┌──────────────┐
///                    │ TrialActive  │  ← 30-day trial running (1-30 days remaining)
///                    └──────┬───────┘
///                           │
///              ┌────────────┼────────────┐
///              ▼            ▼            ▼
///     ┌────────────┐ ┌───────────┐ ┌──────────┐
///     │  Licensed  │ │ Expired   │ │TrialExp. │  ← Trial expired without payment
///     │ (paid)     │ │ (post-trl)│ │          │
///     └────────────┘ └───────────┘ └──────────┘
///                           │
///                           ▼
///                    ┌──────────────┐
///                    │   Invalid    │  ← Revoked, regenerated, not found
///                    └──────────────┘
/// ```
///
/// # Examples
///
/// ```rust
/// use pg_license::LicenseState;
///
/// // In your activation screen
/// let state = LicenseState::TrialActive;
/// match state {
///     LicenseState::Unlicensed => show_enter_key_screen(),
///     LicenseState::TrialActive | LicenseState::Licensed => enable_scanner(),
///     LicenseState::TrialExpired | LicenseState::Expired => show_renewal_offer(),
///     LicenseState::Invalid => show_error_and_contact_support(),
/// }
/// # fn show_enter_key_screen() {} fn enable_scanner() {} fn show_renewal_offer() {} fn show_error_and_contact_support() {}
/// ```
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum LicenseState {
    /// No license key has been configured or entered by the user.
    ///
    /// **UI action:** Show the activation screen with an entry field for the
    /// license key and a "Buy License" CTA.
    Unlicensed,

    /// License is within the 30-day free trial window and active.
    ///
    /// **UI action:** Enable full scanner functionality. Optionally show a
    /// banner indicating days remaining.
    TrialActive,

    /// The 30-day free trial has expired and no paid license was activated.
    ///
    /// **UI action:** Show a trial-expired screen with options to purchase
    /// or enter a paid license key.
    TrialExpired,

    /// A valid, paid license is active (post-trial, or user skipped trial).
    ///
    /// **UI action:** Enable full scanner functionality. Show a "licensed"
    /// badge. No countdown needed.
    Licensed,

    /// The license has expired after the 30-day period for a paid license
    /// or post-trial usage.
    ///
    /// **UI action:** Show an expired screen with renewal options.
    Expired,

    /// The license key is invalid, revoked, or has been regenerated.
    ///
    /// This is a terminal state for the current key. The user must obtain
    /// a new key (either purchase or use the regeneration flow).
    ///
    /// **UI action:** Show the error message and a "Get New Key" / "Regenerate" CTA.
    Invalid,
}

impl LicenseState {
    /// Returns ``true`` if the scanner should be fully operational.
    ///
    /// The scanner is usable when the license is in an active state:
    /// `TrialActive`, or `Licensed`.
    ///
    /// ```rust
    /// use pg_license::LicenseState;
    ///
    /// assert!(LicenseState::TrialActive.can_scan());
    /// assert!(LicenseState::Licensed.can_scan());
    /// assert!(!LicenseState::Unlicensed.can_scan());
    /// assert!(!LicenseState::Expired.can_scan());
    /// assert!(!LicenseState::Invalid.can_scan());
    /// ```
    pub fn can_scan(&self) -> bool {
        matches!(self, LicenseState::TrialActive | LicenseState::Licensed)
    }

    /// Returns ``true`` if the state represents a "locked" or "blocked" condition
    /// that requires explicit user action to resolve.
    ///
    /// Locked states are: `Unlicensed`, `TrialExpired`, `Expired`, `Invalid`.
    pub fn is_locked(&self) -> bool {
        !self.can_scan()
    }

    /// Returns a human-readable label suitable for UI badges.
    ///
    /// ```rust
    /// use pg_license::LicenseState;
    ///
    /// assert_eq!(LicenseState::TrialActive.label(), "Trial Active");
    /// assert_eq!(LicenseState::Licensed.label(), "Licensed");
    /// assert_eq!(LicenseState::Expired.label(), "Expired");
    /// ```
    pub fn label(&self) -> &'static str {
        match self {
            LicenseState::Unlicensed => "Unlicensed",
            LicenseState::TrialActive => "Trial Active",
            LicenseState::TrialExpired => "Trial Expired",
            LicenseState::Licensed => "Licensed",
            LicenseState::Expired => "Expired",
            LicenseState::Invalid => "Invalid",
        }
    }
}

impl std::fmt::Display for LicenseState {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}", self.label())
    }
}

// ── License Validation Result ─────────────────────────────────────────────

/// The result of validating a license key + device fingerprint pair.
///
/// This is returned by the `POST /api/v1/licenses/validate` endpoint and
/// represents the complete validation outcome that platform UIs need to
/// render the correct state.
///
/// # Examples
///
/// ```rust
/// use pg_license::{LicenseState, LicenseValidationResult, ProductTier};
///
/// // Valid, active license with 28 days remaining
/// let result = LicenseValidationResult {
///     state: LicenseState::TrialActive,
///     days_remaining: 28,
///     product_tier: Some(ProductTier::Browser),
///     message: "License is valid".to_string(),
/// };
/// assert!(result.is_valid());
///
/// // Expired license
/// let expired = LicenseValidationResult {
///     state: LicenseState::Expired,
///     days_remaining: 0,
///     product_tier: None,
///     message: "License has expired".to_string(),
/// };
/// assert!(!expired.is_valid());
/// ```
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct LicenseValidationResult {
    /// The current state of the license.
    pub state: LicenseState,

    /// Number of whole days remaining before the license expires.
    ///
    /// This is ``0`` for expired, unlicensed, or invalid licenses.
    pub days_remaining: u32,

    /// The product tier this license unlocks, if known.
    ///
    /// This may be ``None`` for invalid/expired states where the tier
    /// information is not available.
    pub product_tier: Option<ProductTier>,

    /// A human-readable message describing the result.
    ///
    /// This message is suitable for display in the platform UI.
    /// Examples: "License is valid", "License has expired",
    /// "Device fingerprint mismatch — license is bound to another device".
    pub message: String,
}

impl LicenseValidationResult {
    /// Returns ``true`` if the license is valid and can be used for scanning.
    ///
    /// This is a convenience method equivalent to checking
    /// ``self.state.can_scan()``.
    pub fn is_valid(&self) -> bool {
        self.state.can_scan()
    }
}

// ── Activation Payload ────────────────────────────────────────────────────

/// Payload for the activation request sent to `POST /api/v1/licenses/activate`.
///
/// This is sent when the user enters a license key and the app needs to bind
/// it to the current device.
///
/// # Privacy
///
/// The ``device_fingerprint`` MUST be derived from stable, non-sensitive,
/// application-scoped identifiers (see `docs/licensing/DEVICE_FINGERPRINT_PRIVACY.md`).
/// Raw hardware serial numbers, MAC addresses, IMEI, or advertising IDs
/// MUST NEVER be used.
///
/// The fingerprint is SHA-256 hashed server-side before storage.
///
/// # Example
///
/// ```rust
/// use pg_license::ActivationPayload;
///
/// let payload = ActivationPayload {
///     license_key: "a1b2c3d4-e5f6-7890-abcd-ef1234567890".to_string(),
///     device_fingerprint: "my-device-fingerprint".to_string(),
///     device_name: Some("Work Laptop".to_string()),
/// };
/// ```
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ActivationPayload {
    /// The UUID-format license key entered by the user.
    pub license_key: String,

    /// The device fingerprint identifier.
    ///
    /// **Privacy:** This is a SHA-256 hashed, application-scoped identifier.
    /// Never a raw hardware serial, MAC, IMEI, or advertising ID.
    pub device_fingerprint: String,

    /// An optional human-readable name for the device.
    ///
    /// This is displayed in the admin portal to help identify activated devices.
    /// Example: "Work Laptop", "Personal Phone".
    pub device_name: Option<String>,
}

// ── Activation Result ─────────────────────────────────────────────────────

/// The result of a license activation request.
///
/// This is returned by the `POST /api/v1/licenses/activate` endpoint.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ActivationResult {
    /// Whether the activation was successful.
    pub success: bool,

    /// The license key that was activated (or attempted).
    pub license_key: String,

    /// The product tier of the activated license.
    pub product_tier: ProductTier,

    /// The current license state after activation.
    pub state: LicenseState,

    /// Number of days remaining until the license expires.
    ///
    /// For a new activation, this will typically be ``30``.
    /// For a re-activation of the same device, this reflects remaining time.
    pub days_remaining: u32,

    /// A human-readable message about the activation outcome.
    pub message: String,
}

impl ActivationResult {
    /// Returns ``true`` if the activation was successful.
    pub fn is_success(&self) -> bool {
        self.success
    }
}

// ── Regeneration Payload ──────────────────────────────────────────────────

/// Payload for the regeneration request sent to `POST /api/v1/licenses/regenerate`.
///
/// The user can regenerate their license key by providing **either** the
/// original license key **or** the email address they used during purchase.
///
/// # Example
///
/// ```rust
/// use pg_license::RegeneratePayload;
///
/// // By license key
/// let by_key = RegeneratePayload {
///     license_key: Some("a1b2c3d4-e5f6-7890-abcd-ef1234567890".to_string()),
///     email: None,
/// };
///
/// // By email
/// let by_email = RegeneratePayload {
///     license_key: None,
///     email: Some("user@example.com".to_string()),
/// };
/// ```
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RegeneratePayload {
    /// The original license key to regenerate.
    ///
    /// This is mutually exclusive with ``email``.
    /// At least one of ``license_key`` or ``email`` must be provided.
    pub license_key: Option<String>,

    /// The registered email for the license.
    ///
    /// This is mutually exclusive with ``license_key``.
    /// At least one of ``license_key`` or ``email`` must be provided.
    pub email: Option<String>,
}

// ── Regeneration Result ───────────────────────────────────────────────────

/// The result of a license regeneration request.
///
/// This is returned by the `POST /api/v1/licenses/regenerate` endpoint.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RegenerateResult {
    /// Whether the regeneration was successful.
    pub success: bool,

    /// The new license key, if regeneration succeeded.
    ///
    /// This is ``None`` if regeneration failed (e.g., limit reached).
    pub new_license_key: Option<String>,

    /// A human-readable message about the regeneration outcome.
    pub message: String,
}

impl RegenerateResult {
    /// Returns ``true`` if the regeneration was successful.
    pub fn is_success(&self) -> bool {
        self.success
    }
}
