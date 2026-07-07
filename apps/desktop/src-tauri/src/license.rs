/// Desktop license service for Phishtra.
///
/// S6_75-T5: 30-day trial enforcement gate (persistent across app restarts)
/// S6_75-T6: Activation flow
/// S6_75-T7: Regeneration flow
/// S6_75-T8: License state UI indicators
///
/// Uses persistent JSON storage in the platform app-data directory so that
/// trial state and license keys survive application restarts.
///
/// CRITICAL FIX: Previously, `trial_start_timestamp` was initialized to
/// `SystemTime::now()` on every construction, meaning the 30-day trial
/// reset on every app restart. Now it is loaded from disk persistence
/// so the trial counter is truly monotonic.
///
/// Privacy invariant: only license metadata (state, key fingerprint, trial start)
/// is persisted on disk — never scanned URLs, browsing history, or user content.
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::State;

// ── Constants ───────────────────────────────────────────────────────────────

const CACHE_TTL_MS: u128 = 60 * 60 * 1000; // 1 hour
const TRIAL_DURATION_DAYS: i32 = 30;
const STORAGE_FILENAME: &str = "Phishtra-license-state.json";

// ── License State ───────────────────────────────────────────────────────────

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub enum LicenseState {
    Unlicensed,
    TrialActive,
    TrialExpired,
    Licensed,
    Expired,
    Invalid,
}

impl LicenseState {
    pub fn can_scan(&self) -> bool {
        matches!(self, LicenseState::TrialActive | LicenseState::Licensed)
    }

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

// ── Data Models ─────────────────────────────────────────────────────────────

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LicenseValidationResult {
    pub state: LicenseState,
    pub days_remaining: i32,
    pub product_tier: Option<String>,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ActivationResult {
    pub success: bool,
    pub license_key: String,
    pub product_tier: String,
    pub state: LicenseState,
    pub days_remaining: i32,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RegenerateResult {
    pub success: bool,
    pub new_license_key: Option<String>,
    pub message: String,
}

// ── Persistent State (on-disk JSON) ─────────────────────────────────────────

/// Data that survives app restarts — stored as JSON in the app data directory.
#[derive(Debug, Clone, Serialize, Deserialize)]
struct PersistedLicenseData {
    /// Unix-epoch millis when the trial was first started.
    /// Once set, this is never reset — the trial is truly 30 wall-clock days.
    trial_start_timestamp: Option<u128>,
    /// The user's activated license key, if any.
    stored_license_key: Option<String>,
    /// Stable device fingerprint so we don't regenerate on every install.
    device_fingerprint: Option<String>,
}

// ── Runtime License Manager ─────────────────────────────────────────────────

/// Tracks all license state at runtime, with on-disk persistence for values
/// that must survive app restarts (trial start time, license key).
pub struct LicenseManager {
    pub device_fingerprint: String,
    pub cached_result: Option<LicenseValidationResult>,
    pub cache_timestamp: u128,
    pub stored_license_key: Option<String>,
    pub trial_start_timestamp: u128,
    pub licensing_service_url: String,
    storage_path: PathBuf,
}

impl LicenseManager {
    /// Create a new LicenseManager backed by the given storage directory.
    ///
    /// The storage directory should be the platform-appropriate app data dir
    /// (e.g. `%APPDATA%/Phishtra` on Windows, `~/.local/share/Phishtra`
    /// on Linux, `~/Library/Application Support/Phishtra` on macOS).
    pub fn new(storage_dir: PathBuf) -> Self {
        // Ensure the storage directory exists
        let _ = fs::create_dir_all(&storage_dir);
        let storage_path = storage_dir.join(STORAGE_FILENAME);

        // Load previously-persisted data (or create fresh defaults)
        let persisted = Self::load_persisted(&storage_path);
        let device_fingerprint = persisted
            .device_fingerprint
            .unwrap_or_else(Self::generate_fingerprint);

        // CRITICAL FIX: Use the persisted trial_start_timestamp, or set it NOW
        // only if this is truly the first ever launch (no persisted data).
        // This ensures the trial counter is monotonic across restarts.
        let trial_start_timestamp = match persisted.trial_start_timestamp {
            Some(ts) => ts,
            None => {
                // First launch ever — record the current time as trial start
                let now = std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .map(|d| d.as_millis())
                    .unwrap_or(0);
                now
            }
        };

        let stored_license_key = persisted.stored_license_key;

        let mut mgr = Self {
            device_fingerprint,
            cached_result: None,
            cache_timestamp: 0,
            stored_license_key,
            trial_start_timestamp,
            licensing_service_url: "https://license.phishguard.dev".to_string(),
            storage_path,
        };

        // Persist the initial state (ensures trial_start_timestamp is saved
        // on first launch and that the device_fingerprint is saved).
        mgr.save_persisted();

        mgr
    }

    /// Load the persisted license data from disk. Returns defaults if the
    /// file does not exist or is corrupted.
    fn load_persisted(path: &PathBuf) -> PersistedLicenseData {
        match fs::read_to_string(path) {
            Ok(json) => {
                match serde_json::from_str::<PersistedLicenseData>(&json) {
                    Ok(data) => data,
                    Err(_) => {
                        // Corrupted file — start fresh
                        PersistedLicenseData {
                            trial_start_timestamp: None,
                            stored_license_key: None,
                            device_fingerprint: None,
                        }
                    }
                }
            }
            Err(_) => {
                // File doesn't exist yet — first launch
                PersistedLicenseData {
                    trial_start_timestamp: None,
                    stored_license_key: None,
                    device_fingerprint: None,
                }
            }
        }
    }

    /// Write current state to disk atomically (write to temp file, then rename).
    fn save_persisted(&self) {
        let data = PersistedLicenseData {
            trial_start_timestamp: Some(self.trial_start_timestamp),
            stored_license_key: self.stored_license_key.clone(),
            device_fingerprint: Some(self.device_fingerprint.clone()),
        };

        let json = match serde_json::to_string_pretty(&data) {
            Ok(j) => j,
            Err(_) => return, // Serialization failure is non-fatal
        };

        // Atomic write: write to a temp file, then rename
        let temp_path = self.storage_path.with_extension("json.tmp");
        if fs::write(&temp_path, &json).is_ok() {
            let _ = fs::rename(&temp_path, &self.storage_path);
        }
    }

    fn generate_fingerprint() -> String {
        // Stable per-machine fingerprint using hostname
        let hostname = hostname::get()
            .map(|h| h.to_string_lossy().to_string())
            .unwrap_or_default();
        format!("desktop-{}", blake3::hash(hostname.as_bytes()).to_hex())
    }

    fn is_cache_valid(&self) -> bool {
        let now = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0);
        self.cached_result.is_some() && (now - self.cache_timestamp) < CACHE_TTL_MS
    }

    fn check_trial_state(&self) -> LicenseValidationResult {
        let now = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0);

        let elapsed_ms = now.saturating_sub(self.trial_start_timestamp);
        let elapsed_days = (elapsed_ms / (24 * 60 * 60 * 1000)) as i32;

        if elapsed_days >= TRIAL_DURATION_DAYS {
            return LicenseValidationResult {
                state: LicenseState::TrialExpired,
                days_remaining: 0,
                product_tier: None,
                message: "Your 30-day free trial has ended. Please purchase a license to continue using Phishtra.".to_string(),
            };
        }

        let remaining = TRIAL_DURATION_DAYS.saturating_sub(elapsed_days);
        LicenseValidationResult {
            state: LicenseState::TrialActive,
            days_remaining: remaining,
            product_tier: None,
            message: format!(
                "You have {} day(s) remaining in your free trial.",
                remaining
            ),
        }
    }
}

// ── Tauri Commands ──────────────────────────────────────────────────────────

/// T5: Check if scanning is allowed (enforcement gate).
#[tauri::command]
pub async fn check_scan_allowed(
    state: State<'_, Mutex<LicenseManager>>,
) -> Result<(bool, LicenseState, LicenseValidationResult), String> {
    let result = validate_license_internal(&state).await?;
    Ok((result.state.can_scan(), result.state.clone(), result))
}

/// T5: Validate the license (checks cache, then trial, then remote).
#[tauri::command]
pub async fn validate_license_cmd(
    state: State<'_, Mutex<LicenseManager>>,
) -> Result<LicenseValidationResult, String> {
    validate_license_internal(&state).await
}

async fn validate_license_internal(
    state: &State<'_, Mutex<LicenseManager>>,
) -> Result<LicenseValidationResult, String> {
    // Fast path: check cache
    {
        let mgr = state.lock().map_err(|e| e.to_string())?;
        if mgr.is_cache_valid() {
            return Ok(mgr.cached_result.clone().unwrap());
        }
    }

    // Check stored key
    let (license_key, fp, url) = {
        let mgr = state.lock().map_err(|e| e.to_string())?;
        let key = mgr.stored_license_key.clone();
        if key.is_none() {
            // No key stored — trial state
            return Ok(mgr.check_trial_state());
        }
        (
            key.unwrap(),
            mgr.device_fingerprint.clone(),
            mgr.licensing_service_url.clone(),
        )
    };

    // Slow path: contact licensing service
    let client = reqwest::Client::new();
    let response = client
        .post(format!("{}/api/v1/licenses/validate", url))
        .json(&serde_json::json!({
            "license_key": license_key,
            "device_fingerprint": fp,
        }))
        .timeout(std::time::Duration::from_secs(15))
        .send()
        .await;

    match response {
        Ok(resp) => {
            if resp.status().is_success() {
                let json: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
                let result = LicenseValidationResult {
                    state: parse_state(
                        json.get("state")
                            .and_then(|v| v.as_str())
                            .unwrap_or("invalid"),
                    ),
                    days_remaining: json
                        .get("days_remaining")
                        .and_then(|v| v.as_i64())
                        .unwrap_or(0) as i32,
                    product_tier: json
                        .get("product_tier")
                        .and_then(|v| v.as_str())
                        .map(|s| s.to_string()),
                    message: json
                        .get("message")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .to_string(),
                };
                // Update cache
                let mut mgr = state.lock().map_err(|e| e.to_string())?;
                mgr.cached_result = Some(result.clone());
                mgr.cache_timestamp = std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .map(|d| d.as_millis())
                    .unwrap_or(0);
                Ok(result)
            } else {
                // Fall back to stale cache or trial
                let mgr = state.lock().map_err(|e| e.to_string())?;
                if let Some(cached) = &mgr.cached_result {
                    Ok(LicenseValidationResult {
                        message: format!("Offline mode — {}", cached.message),
                        ..cached.clone()
                    })
                } else {
                    Ok(mgr.check_trial_state())
                }
            }
        }
        Err(_) => {
            // Network error — fall back to stale cache or trial
            let mgr = state.lock().map_err(|e| e.to_string())?;
            if let Some(cached) = &mgr.cached_result {
                Ok(LicenseValidationResult {
                    message: format!("Offline mode — {}", cached.message),
                    ..cached.clone()
                })
            } else {
                Ok(mgr.check_trial_state())
            }
        }
    }
}

/// T6: Activate a license key.
#[tauri::command]
pub async fn activate_license_cmd(
    license_key: String,
    state: State<'_, Mutex<LicenseManager>>,
) -> Result<ActivationResult, String> {
    let (fp, url) = {
        let mgr = state.lock().map_err(|e| e.to_string())?;
        (
            mgr.device_fingerprint.clone(),
            mgr.licensing_service_url.clone(),
        )
    };

    let client = reqwest::Client::new();
    let response = client
        .post(format!("{}/api/v1/licenses/activate", url))
        .json(&serde_json::json!({
            "license_key": license_key,
            "device_fingerprint": fp,
        }))
        .timeout(std::time::Duration::from_secs(15))
        .send()
        .await
        .map_err(|e| format!("Network error: {}", e))?;

    if response.status().is_success() {
        let json: serde_json::Value = response.json().await.map_err(|e| e.to_string())?;
        let result = ActivationResult {
            success: json
                .get("success")
                .and_then(|v| v.as_bool())
                .unwrap_or(false),
            license_key: json
                .get("license_key")
                .and_then(|v| v.as_str())
                .unwrap_or(&license_key)
                .to_string(),
            product_tier: json
                .get("product_tier")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string(),
            state: parse_state(
                json.get("state")
                    .and_then(|v| v.as_str())
                    .unwrap_or("invalid"),
            ),
            days_remaining: json
                .get("days_remaining")
                .and_then(|v| v.as_i64())
                .unwrap_or(0) as i32,
            message: json
                .get("message")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string(),
        };

        if result.success {
            let mut mgr = state.lock().map_err(|e| e.to_string())?;
            mgr.stored_license_key = Some(license_key);
            mgr.cached_result = Some(LicenseValidationResult {
                state: result.state.clone(),
                days_remaining: result.days_remaining,
                product_tier: Some(result.product_tier.clone()),
                message: result.message.clone(),
            });
            mgr.cache_timestamp = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_millis())
                .unwrap_or(0);
            // Persist the license key to disk
            mgr.save_persisted();
        }

        Ok(result)
    } else {
        let error_text = response.text().await.unwrap_or_default();
        Ok(ActivationResult {
            success: false,
            license_key,
            product_tier: String::new(),
            state: LicenseState::Invalid,
            days_remaining: 0,
            message: if error_text.is_empty() {
                "Activation failed".to_string()
            } else {
                error_text
            },
        })
    }
}

/// T7: Regenerate a lost license key.
#[tauri::command]
pub async fn regenerate_license_cmd(
    email: Option<String>,
    state: State<'_, Mutex<LicenseManager>>,
) -> Result<RegenerateResult, String> {
    let url = {
        let mgr = state.lock().map_err(|e| e.to_string())?;
        mgr.licensing_service_url.clone()
    };

    let client = reqwest::Client::new();
    let mut body = serde_json::json!({});
    if let Some(ref e) = email {
        body["email"] = serde_json::Value::String(e.clone());
    }

    let response = client
        .post(format!("{}/api/v1/licenses/regenerate", url))
        .json(&body)
        .timeout(std::time::Duration::from_secs(15))
        .send()
        .await
        .map_err(|e| format!("Network error: {}", e))?;

    if response.status().is_success() {
        let json: serde_json::Value = response.json().await.map_err(|e| e.to_string())?;
        let result = RegenerateResult {
            success: json
                .get("success")
                .and_then(|v| v.as_bool())
                .unwrap_or(false),
            new_license_key: json
                .get("new_license_key")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string()),
            message: json
                .get("message")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string(),
        };

        if result.success {
            if let Some(ref new_key) = result.new_license_key {
                let mut mgr = state.lock().map_err(|e| e.to_string())?;
                mgr.stored_license_key = Some(new_key.clone());
                mgr.cached_result = None;
                // Persist the new license key to disk
                mgr.save_persisted();
            }
        }

        Ok(result)
    } else {
        let error_text = response.text().await.unwrap_or_default();
        Ok(RegenerateResult {
            success: false,
            new_license_key: None,
            message: if error_text.is_empty() {
                "Regeneration failed".to_string()
            } else {
                error_text
            },
        })
    }
}

/// T8: Get the current license state for UI badge display.
#[tauri::command]
pub async fn get_license_state(
    state: State<'_, Mutex<LicenseManager>>,
) -> Result<LicenseValidationResult, String> {
    validate_license_internal(&state).await
}

/// T8: Remove the stored license key and clear cache.
#[tauri::command]
pub async fn remove_license(state: State<'_, Mutex<LicenseManager>>) -> Result<(), String> {
    let mut mgr = state.lock().map_err(|e| e.to_string())?;
    mgr.stored_license_key = None;
    mgr.cached_result = None;
    // Persist the removal to disk
    mgr.save_persisted();
    Ok(())
}

// ── Helpers ─────────────────────────────────────────────────────────────────

fn parse_state(raw: &str) -> LicenseState {
    match raw {
        "Unlicensed" => LicenseState::Unlicensed,
        "TrialActive" => LicenseState::TrialActive,
        "TrialExpired" => LicenseState::TrialExpired,
        "Licensed" => LicenseState::Licensed,
        "Expired" => LicenseState::Expired,
        _ => LicenseState::Invalid,
    }
}
