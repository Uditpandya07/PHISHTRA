//! WebAssembly (WASM) export surface for the shared detection core.
//!
//! This module exposes `pg-core`'s `scan_url()` function to JavaScript
//! environments (browser extensions, web pages) via `wasm-bindgen`.
//!
//! # Architecture
//!
//! ```text
//!  JavaScript (browser)
//!      │
//!      ├─ scanUrl(input, context)   → JSON string
//!      ├─ initPanicHook()           → initialize WASM panic hook
//!      └─ pgVersion()              → semver string
//! ```
//!
//! # Usage (JavaScript)
//!
//! ```javascript
//! import init, { scanUrl, pgVersion } from './pg_core.js';
//!
//! await init();
//!
//! const resultJson = scanUrl(
//!     "https://example.com",
//!     1,  // ScanContext::BrowserClick
//! );
//! const result = JSON.parse(resultJson);
//! console.log(result.decision.risk_level);
//! ```
//!
//! # Privacy
//!
//! - All scanning happens locally in the WASM module — no network calls.
//! - Raw input URLs are processed in-memory and discarded after scanning.
//! - No telemetry, analytics, or crash reporting is included.
//! - Panic hook is only enabled in debug builds by default.
//!
//! # Error Handling
//!
//! All errors are returned as JSON strings with an `"error"` field:
//!
//! ```json
//! { "error": "invalid input: URL string must not be empty", "error_type": "InputInvalid" }
//! ```

use wasm_bindgen::prelude::*;

use pg_core::context::ScanContext;
use pg_core::errors::ScanError;
use pg_core::models::{BatchScanInput, ScannerConfig};
use pg_core::scanner::Scanner;
use pg_model::NoModelScoreProvider;
use pg_policy::{PolicyConfig, PolicyEngine};

/// The WASM-compatible scanner instance.
///
/// Created once during module initialisation and reused for all scans.
/// This avoids re-creating the rule matcher and policy engine for each call.
///
/// # Safety
///
/// Access is guarded by `unsafe` in `init_scanner()` (single initialisation)
/// and `scan_url()` (immutable borrow). `wasm-bindgen` ensures single-threaded
/// execution in the browser's main/worker context, so no data races occur.
#[allow(static_mut_refs)]
static mut SCANNER: Option<Scanner<NoModelScoreProvider>> = None;

/// Rule packs + user lists (single-threaded, same reasoning as `SCANNER`).
/// The scanner is rebuilt from this whenever a pack or the user lists change.
#[allow(static_mut_refs)]
static mut RULES: Option<crate::rules_state::RulesState> = None;

#[allow(static_mut_refs)]
fn rules_state() -> &'static mut crate::rules_state::RulesState {
    unsafe { RULES.get_or_insert_with(crate::rules_state::RulesState::default) }
}

fn install_scanner(state: &crate::rules_state::RulesState) {
    let scanner = state.build_scanner();
    unsafe {
        SCANNER = Some(scanner);
    }
}

fn apply_ruleset(json: &str, what: &str) -> Result<(), JsValue> {
    match pg_rules::compile_rules(json) {
        Ok(ruleset) => {
            let state = rules_state();
            state.upsert_pack(ruleset);
            install_scanner(state);
            Ok(())
        }
        Err(e) => Err(error_js(&format!("failed to compile {}: {}", what, e), "Internal")),
    }
}

// ────────────────────────────────────────────────────────────────────────────
// Public API — exported to JavaScript
// ────────────────────────────────────────────────────────────────────────────

/// Initialise the WASM panic hook for better debugging.
///
/// Call this once after loading the WASM module to get human-readable
/// panic messages in the browser console. In production builds, this
/// is safe to call but has no effect if the console hook is not configured.
#[wasm_bindgen]
pub fn init_panic_hook() {
    // `console_error_panic_hook` provides better panic messages in WASM.
    // If the dependency is not available, this is a no-op.
    #[cfg(feature = "console_error_panic_hook")]
    console_error_panic_hook::set_once();
}

/// Initialise the scanner with a default configuration.
///
/// Must be called once before `scanUrl()`. Creates a scanner with sensible
/// V1 defaults:
/// - Rules-only mode (no ML model scoring).
/// - No rule matcher (browser packs are loaded separately via `loadPack`).
/// - Default `ScannerConfig` (max URL length 8192, duration recording enabled).
///
/// This function is idempotent — calling it multiple times is safe and
/// re-initialises the scanner with the same defaults.
#[wasm_bindgen]
pub fn init_scanner() -> Result<(), JsValue> {
    let config = ScannerConfig::default();
    let policy = PolicyEngine::new(PolicyConfig::default());
    let scanner = Scanner::new(config, policy, None, NoModelScoreProvider);

    unsafe {
        RULES = Some(crate::rules_state::RulesState::default());
        SCANNER = Some(scanner);
    }

    Ok(())
}

/// Build a JSON error payload as a JsValue (properly escaped).
fn error_js(message: &str, error_type: &str) -> JsValue {
    JsValue::from_str(
        &serde_json::json!({
            "error": message,
            "error_type": error_type,
        })
        .to_string(),
    )
}

/// Load a signed rule pack into the scanner.
///
/// Compiles the provided JSON pack data and re-initialises the scanner
/// to use the new rule set.
///
/// Accepts the internal `RulePack` format:
/// ```json
/// {
///   "pack_id": "sample-rules",
///   "version": "1.0.0",
///   "schema_version": "1.0.0",
///   "rules": [...]
/// }
/// ```
#[wasm_bindgen]
pub fn load_pack(pack_json: &str) -> Result<(), JsValue> {
    apply_ruleset(pack_json, "pack")
}

/// Load a raw rules JSON array into the scanner.
///
/// This function accepts a JSON object in the `RulePack` format directly
/// without requiring the signed manifest wrapper. This is used by the
/// extension to pass rule content after it has been extracted from the
/// signed pack storage format.
///
/// Accepts:
/// ```json
/// {
///   "pack_id": "sample-rules",
///   "version": "1.0.0",
///   "schema_version": "1.0.0",
///   "rules": [
///     {"id": "block-evil", "type": "exact_domain", "category": "official_block", ...}
///   ]
/// }
/// ```
#[wasm_bindgen]
pub fn load_rules_json(rules_json: &str) -> Result<(), JsValue> {
    apply_ruleset(rules_json, "rules")
}

/// Replace the user allow/block lists.
///
/// JSON array of `{"domain","action":"allow"|"block","match":"subdomains"|"exact"}`
/// (`match` defaults to "subdomains"). Invalid individual entries (e.g. public
/// suffixes) are skipped; returns `{"applied": N, "skipped": [indexes...]}` as
/// a JSON string. Lists survive pack loads but are cleared by `init_scanner`,
/// so call this after every initialisation.
#[wasm_bindgen]
pub fn set_user_rules(rules_json: &str) -> Result<JsValue, JsValue> {
    match crate::rules_state::parse_user_rules(rules_json) {
        Ok((lists, report)) => {
            let state = rules_state();
            state.set_user_lists(lists);
            install_scanner(state);
            match serde_json::to_string(&report) {
                Ok(json) => Ok(JsValue::from_str(&json)),
                Err(e) => Err(error_js(&format!("serialization failed: {}", e), "Internal")),
            }
        }
        Err(msg) => Err(error_js(&msg, "InputInvalid")),
    }
}

/// Apply a cryptographically signed rule pack update in WASM.
#[wasm_bindgen]
#[allow(static_mut_refs)]
pub fn apply_signed_pack(pack_bytes: &[u8], pubkey_hex: &str) -> Result<(), JsValue> {
    let pk_bytes = match hex::decode(pubkey_hex.trim()) {
        Ok(b) if b.len() == 32 => {
            let mut arr = [0u8; 32];
            arr.copy_from_slice(&b);
            arr
        }
        _ => return Err(error_js("invalid public key hex", "InputInvalid")),
    };

    let s = match std::str::from_utf8(pack_bytes) {
        Ok(s) => s.trim(),
        Err(_) => return Err(error_js("pack bytes must be UTF-8", "InputInvalid")),
    };

    let (manifest, rules_json) = if let Ok(val) = serde_json::from_str::<serde_json::Value>(s) {
        if val.get("manifest").is_some() && (val.get("rules").is_some() || val.get("rules_json").is_some()) {
            let manifest: pg_update::SignedManifest = serde_json::from_value(val["manifest"].clone())
                .map_err(|e| error_js(&format!("manifest parse error: {}", e), "InputInvalid"))?;
            let rj = if let Some(r) = val.get("rules_json").and_then(|r| r.as_str()) {
                r.to_string()
            } else if let Some(r) = val.get("rules").and_then(|r| r.as_str()) {
                r.to_string()
            } else {
                serde_json::to_string(&val["rules"])
                    .map_err(|e| error_js(&format!("rules serialization error: {}", e), "Internal"))?
            };
            (manifest, rj)
        } else if let Some((first, rest)) = s.split_once('\n') {
            let manifest: pg_update::SignedManifest = serde_json::from_str(first.trim())
                .map_err(|e| error_js(&format!("manifest parse error: {}", e), "InputInvalid"))?;
            (manifest, rest.trim().to_string())
        } else {
            return Err(error_js("invalid pack structure", "InputInvalid"));
        }
    } else if let Some((first, rest)) = s.split_once('\n') {
        let manifest: pg_update::SignedManifest = serde_json::from_str(first.trim())
            .map_err(|e| error_js(&format!("manifest parse error: {}", e), "InputInvalid"))?;
        (manifest, rest.trim().to_string())
    } else {
        return Err(error_js("invalid pack payload", "InputInvalid"));
    };

    // Verify signature
    let canonical = manifest.canonical_bytes()
        .map_err(|e| error_js(&format!("canonical serialization error: {}", e), "Internal"))?;
    let sig_hex = manifest.signature.as_ref()
        .ok_or_else(|| error_js("manifest missing signature", "SignatureInvalid"))?;
    let sig_bytes = hex::decode(sig_hex)
        .map_err(|_| error_js("invalid signature hex", "SignatureInvalid"))?;
    if sig_bytes.len() != 64 {
        return Err(error_js("signature must be 64 bytes", "SignatureInvalid"));
    }
    let mut sig_arr = [0u8; 64];
    sig_arr.copy_from_slice(&sig_bytes);

    match pg_update::verify_raw_signature(&canonical, &sig_arr, &pk_bytes) {
        Ok(true) => {}
        _ => return Err(error_js("signature verification failed", "SignatureInvalid")),
    }

    // Verify checksum
    if manifest.pack_type != pg_update::PackType::RulePack {
        return Err(error_js("manifest is not a rule pack", "InputInvalid"));
    }
    if manifest.checksums.is_empty() {
        return Err(error_js("manifest has no checksums binding the rules", "ChecksumMismatch"));
    }
    {
        use sha2::{Digest, Sha256};
        let mut hasher = Sha256::new();
        hasher.update(rules_json.as_bytes());
        let hash_hex = hex::encode(hasher.finalize());
        let matches = manifest.checksums.iter().any(|c| c.sha256.eq_ignore_ascii_case(&hash_hex));
        if !matches {
            return Err(error_js("checksum mismatch: rules SHA-256 does not match manifest", "ChecksumMismatch"));
        }
    }

    let ruleset = pg_rules::compile_rules(&rules_json)
        .map_err(|e| error_js(&format!("failed to compile rules: {}", e), "Internal"))?;
    let state = rules_state();
    let current_ver = option_env!("PHISHTRA_APP_VERSION").unwrap_or(pg_core::PG_CORE_API_VERSION);
    state
        .check_pack_update(&manifest, &ruleset, current_ver, pg_core::PG_CORE_API_VERSION)
        .map_err(|e| error_js(&e, "InputInvalid"))?;
    state.upsert_pack(ruleset);
    install_scanner(state);
    Ok(())
}

/// Restore persisted highest accepted versions per `pack_id` from JSON `{pack_id: version}`.
#[wasm_bindgen]
#[allow(static_mut_refs)]
pub fn seed_pack_versions(versions_json: &str) -> Result<u32, JsValue> {
    let state = rules_state();
    let count = state
        .seed_pack_versions_json(versions_json)
        .map_err(|e| error_js(&e, "InputInvalid"))?;
    Ok(count as u32)
}

/// Export highest accepted versions per `pack_id` as JSON `{pack_id: version}`.
#[wasm_bindgen]
#[allow(static_mut_refs)]
pub fn get_pack_versions() -> String {
    rules_state().get_pack_versions_json()
}

/// Apply signed rules provided as separate manifest and rules JSON strings.
#[wasm_bindgen]
#[allow(static_mut_refs)]
pub fn apply_signed_rules(manifest_json: &str, rules_json: &str, pubkey_hex: &str) -> Result<(), JsValue> {
    let pk_bytes = match hex::decode(pubkey_hex.trim()) {
        Ok(b) if b.len() == 32 => {
            let mut arr = [0u8; 32];
            arr.copy_from_slice(&b);
            arr
        }
        _ => return Err(error_js("invalid public key hex", "InputInvalid")),
    };

    let manifest: pg_update::SignedManifest = serde_json::from_str(manifest_json)
        .map_err(|e| error_js(&format!("manifest parse error: {}", e), "InputInvalid"))?;

    let canonical = manifest.canonical_bytes()
        .map_err(|e| error_js(&format!("canonical serialization error: {}", e), "Internal"))?;
    let sig_hex = manifest.signature.as_ref()
        .ok_or_else(|| error_js("manifest missing signature", "SignatureInvalid"))?;
    let sig_bytes = hex::decode(sig_hex)
        .map_err(|_| error_js("invalid signature hex", "SignatureInvalid"))?;
    if sig_bytes.len() != 64 {
        return Err(error_js("signature must be 64 bytes", "SignatureInvalid"));
    }
    let mut sig_arr = [0u8; 64];
    sig_arr.copy_from_slice(&sig_bytes);

    match pg_update::verify_raw_signature(&canonical, &sig_arr, &pk_bytes) {
        Ok(true) => {}
        _ => return Err(error_js("signature verification failed", "SignatureInvalid")),
    }

    if !manifest.checksums.is_empty() {
        use sha2::{Digest, Sha256};
        let mut hasher = Sha256::new();
        hasher.update(rules_json.as_bytes());
        let hash_hex = hex::encode(hasher.finalize());
        let matches = manifest.checksums.iter().any(|c| c.sha256.eq_ignore_ascii_case(&hash_hex));
        if !matches {
            return Err(error_js("checksum mismatch: rules SHA-256 does not match manifest", "ChecksumMismatch"));
        }
    }

    load_rules_json(rules_json)
}

/// Scan a URL and return the result as a JSON string.
///
/// # Arguments
///
/// * `input` — The URL string to scan (e.g., `"https://example.com"`).
/// * `context` — Numeric representation of the scan context:
///   - `0` = Background (automatic, no direct user action)
///   - `1` = BrowserClick (user clicked a link)
///   - `2` = Paste (user pasted a URL)
///   - `3` = QR (scanned from a QR code)
///   - `4` = Notification (from an OS notification)
///   - `5` = SMS (from an SMS/MMS message)
///   - `6` = Share (shared from another app)
///   - `7` = Clipboard (from clipboard monitoring)
///
/// # Returns
///
/// A JSON-encoded `ScanResult` string on success, or a JSON error object
/// on failure:
///
/// ```json
/// {
///   "decision": {
///     "risk_level": "Safe",
///     "action": "Allow",
///     "numeric_score": 0.0,
///     ...
///   },
///   "rule_match_count": 0,
///   "scan_duration_ms": 5
/// }
/// ```
///
/// On error:
/// ```json
/// { "error": "scanner not initialised", "error_type": "Internal" }
/// ```
#[wasm_bindgen]
#[allow(static_mut_refs)]
pub fn scan_url(input: &str, context: u8) -> JsValue {
    scan_url_impl(
        input,
        context,
        #[cfg(feature = "page-signals")]
        None,
    )
}

/// Scan a single URL with optional JSON-encoded `PageSignals` (booleans & counts only).
#[cfg(feature = "page-signals")]
#[wasm_bindgen]
#[allow(static_mut_refs)]
pub fn scan_url_with_page_signals(
    input: &str,
    context: u8,
    page_signals_json: Option<String>,
) -> JsValue {
    let parsed_signals: Option<pg_core::PageSignals> = match page_signals_json {
        Some(ref json) if !json.trim().is_empty() => match serde_json::from_str(json) {
            Ok(sig) => Some(sig),
            Err(e) => {
                return error_js(
                    &format!("invalid page_signals_json: {}", e),
                    "InputInvalid",
                );
            }
        },
        _ => None,
    };
    scan_url_impl(input, context, parsed_signals.as_ref())
}

#[allow(static_mut_refs)]
fn scan_url_impl(
    input: &str,
    context: u8,
    #[cfg(feature = "page-signals")] page_signals: Option<&pg_core::PageSignals>,
) -> JsValue {
    let scanner = unsafe { SCANNER.as_ref() };

    let result = match scanner {
        Some(s) => {
            let ctx = numeric_context_to_enum(context);
            #[cfg(feature = "page-signals")]
            let res = s.scan_url_with_page_signals(input, ctx, page_signals);
            #[cfg(not(feature = "page-signals"))]
            let res = s.scan_url(input, ctx);
            res.map_err(|e| scan_error_to_js_string(&e))
        }
        None => Err("scanner not initialised".to_string()),
    };

    match result {
        Ok(scan_result) => {
            // Serialise the scan result to JSON
            match serde_json::to_string(&scan_result) {
                Ok(json) => JsValue::from_str(&json),
                Err(e) => error_js(&format!("serialization failed: {}", e), "Internal"),
            }
        }
        Err(error_msg) => {
            // Determine error type from the message prefix
            let error_type = if error_msg.contains("invalid input") {
                "InputInvalid"
            } else if error_msg.contains("URL parse") {
                "UrlParse"
            } else if error_msg.contains("rule engine") {
                "RuleEngine"
            } else if error_msg.contains("model scoring") {
                "ModelScore"
            } else if error_msg.contains("policy") {
                "Policy"
            } else if error_msg.contains("explanation") {
                "Explanation"
            } else {
                "Internal"
            };

            let error_json = serde_json::json!({
                "error": error_msg,
                "error_type": error_type,
            });
            JsValue::from_str(&error_json.to_string())
        }
    }
}

/// Scan multiple URLs in a single WASM call (batch mode).
///
/// Accepts a JSON-encoded `BatchScanInput`:
///
/// ```json
/// {
///   "entries": [
///     {"url": "https://example.com", "context": 1},
///     {"url": "https://phish.test", "context": 1}
///   ]
/// }
/// ```
///
/// Returns a JSON-encoded `BatchScanResult`:
///
/// ```json
/// {
///   "results": [
///     {"ok": true, "result": { ... }},
///     {"ok": false, "error": "..."}
///   ],
///   "total_duration_ms": 42,
///   "success_count": 1,
///   "error_count": 1
/// }
/// ```
///
/// Each URL is scanned independently. A failure on one URL does NOT
/// abort the batch — the remaining URLs are still scanned.
///
/// This is the primary API for proactive link shielding (S11-T2),
/// enabling the extension to scan 20+ links in a single WASM call
/// with minimal overhead.
#[wasm_bindgen]
#[allow(static_mut_refs)]
pub fn scan_batch_wasm(batch_json: &str) -> JsValue {
    let scanner = unsafe { SCANNER.as_ref() };

    let s = match scanner {
        Some(s) => s,
        None => return error_js("scanner not initialised", "Internal"),
    };

    let batch: BatchScanInput = match serde_json::from_str(batch_json) {
        Ok(b) => b,
        Err(e) => return error_js(&format!("invalid batch JSON: {}", e), "InputInvalid"),
    };

    let batch_result = s.scan_batch(&batch);

    match serde_json::to_string(&batch_result) {
        Ok(json) => JsValue::from_str(&json),
        Err(e) => error_js(&format!("serialization failed: {}", e), "Internal"),
    }
}

/// Return the pg-core API version as a semver string.
///
/// Example: `"1.0.0"`
#[wasm_bindgen]
pub fn pg_version() -> String {
    pg_core::PG_CORE_API_VERSION.to_string()
}

// ────────────────────────────────────────────────────────────────────────────
// Internal helpers
// ────────────────────────────────────────────────────────────────────────────

/// Convert a numeric context value to a `ScanContext` enum variant.
///
/// Maps the compact integer representation (usable from JavaScript,
/// FFI, and message passing) to the Rust `ScanContext` enum.
///
/// # Mapping
///
/// | Value | ScanContext Variant |
/// |-------|---------------------|
/// | 0     | Background          |
/// | 1     | BrowserClick        |
/// | 2     | ClipboardPaste      |
/// | 3     | QrCode              |
/// | 4     | Notification        |
/// | 5     | Sms                 |
/// | 6     | Share               |
/// | 7     | ManualEntry         |
/// | 8+    | None (unknown)      |
fn numeric_context_to_enum(value: u8) -> Option<ScanContext> {
    match value {
        0 => Some(ScanContext::Background),
        1 => Some(ScanContext::BrowserClick),
        2 => Some(ScanContext::ClipboardPaste),
        3 => Some(ScanContext::QrCode),
        4 => Some(ScanContext::Notification),
        5 => Some(ScanContext::Sms),
        6 => Some(ScanContext::Share),
        7 => Some(ScanContext::ManualEntry),
        _ => None, // Unknown context — caller omitted context
    }
}

/// Convert a `ScanError` to a human-readable string for JS consumers.
fn scan_error_to_js_string(err: &ScanError) -> String {
    match err {
        ScanError::InputInvalid(msg) => format!("invalid input: {}", msg),
        ScanError::UrlParse(msg) => format!("URL parse error: {}", msg),
        ScanError::RuleEngine(msg) => format!("rule engine error: {}", msg),
        ScanError::ModelScore(msg) => format!("model scoring error: {}", msg),
        ScanError::Policy(msg) => format!("policy error: {}", msg),
        ScanError::Explanation(msg) => format!("explanation error: {}", msg),
        ScanError::Internal(msg) => format!("internal error: {}", msg),
    }
}

// ────────────────────────────────────────────────────────────────────────────
// Tests
// ────────────────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_numeric_context_mapping() {
        assert_eq!(numeric_context_to_enum(0), Some(ScanContext::Background));
        assert_eq!(numeric_context_to_enum(1), Some(ScanContext::BrowserClick));
        assert_eq!(
            numeric_context_to_enum(2),
            Some(ScanContext::ClipboardPaste)
        );
        assert_eq!(numeric_context_to_enum(3), Some(ScanContext::QrCode));
        assert_eq!(numeric_context_to_enum(4), Some(ScanContext::Notification));
        assert_eq!(numeric_context_to_enum(5), Some(ScanContext::Sms));
        assert_eq!(numeric_context_to_enum(6), Some(ScanContext::Share));
        assert_eq!(numeric_context_to_enum(7), Some(ScanContext::ManualEntry));
    }

    #[test]
    fn test_numeric_context_unknown_returns_none() {
        assert_eq!(numeric_context_to_enum(255), None);
        assert_eq!(numeric_context_to_enum(8), None);
    }

    #[test]
    fn test_scan_error_to_js_string() {
        let err = ScanError::InputInvalid("empty URL".to_string());
        let msg = scan_error_to_js_string(&err);
        assert!(msg.contains("invalid input"));

        let err = ScanError::UrlParse("bad host".to_string());
        let msg = scan_error_to_js_string(&err);
        assert!(msg.contains("URL parse error"));

        let err = ScanError::Internal("something broke".to_string());
        let msg = scan_error_to_js_string(&err);
        assert!(msg.contains("internal error"));
    }

    #[test]
    fn test_pg_version_returns_semver() {
        let version = pg_version();
        assert!(!version.is_empty(), "version should not be empty");
        assert!(
            version.split('.').count() == 3,
            "version should be semver (x.y.z): {}",
            version
        );
    }
}
