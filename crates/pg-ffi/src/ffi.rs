//! Native FFI (C ABI) bindings for the shared detection core.
//!
//! This module exposes `pg-core`'s scan functionality to native platform
//! consumers: Android (via JNI → C ABI), iOS (via C ABI bridge), and
//! desktop apps (via direct C ABI linking).
//!
//! # ABI Contract
//!
//! All public functions use the C calling convention (`extern "C"`) and
//! accept/return only C-compatible types:
//!
//! - Input strings: `*const c_char` (null-terminated UTF-8)
//! - Output strings: `*mut c_char` (caller must free via `pg_free_string`)
//! - Error reporting: `i32` return codes where `0` = success, non-zero = error
//!
//! # Memory Ownership
//!
//! - `pg_scan_url`, `pg_scan_batch`, and `pg_version` allocate memory for the
//!   returned string.
//! - The caller MUST call `pg_free_string` to release this memory.
//! - All other functions do not allocate heap memory.
//! - Input string pointers are not retained after the function returns.
//!
//! # Thread Safety
//!
//! The scanner instance is behind a global `Mutex` and is safe to call
//! from multiple threads. However, platform callers should typically
//! call from a single background thread to avoid contention.
//!
//! # Usage (C)
//!
//! ```c
//! #include "pg_ffi.h"
//!
//! int main() {
//!     // Get version
//!     char* version = pg_version();
//!     printf("Version: %s\n", version);
//!     pg_free_string(version);
//!
//!     // Initialise the scanner
//!     int result = pg_init_scanner();
//!     if (result != 0) {
//!         fprintf(stderr, "Failed to initialise scanner\n");
//!         return 1;
//!     }
//!
//!     // Scan a URL
//!     char* scan_result = pg_scan_url("https://example.com", 1);
//!     printf("Result: %s\n", scan_result);
//!     pg_free_string(scan_result);
//!
//!     // Batch scan multiple URLs (S11-T2)
//!     char* batch_result = pg_scan_batch(
//!         "[{\"url\":\"https://example.com\",\"context\":1},"
//!         "{\"url\":\"https://phish.test\",\"context\":1}]"
//!     );
//!     printf("Batch Result: %s\n", batch_result);
//!     pg_free_string(batch_result);
//!
//!     return 0;
//! }
//! ```

use std::ffi::{CStr, CString};
use std::os::raw::c_char;
use std::sync::Mutex;

use pg_core::context::ScanContext;
use pg_core::errors::ScanError;
use pg_core::models::{BatchScanInput, ScannerConfig};
use pg_core::scanner::Scanner;
use pg_model::NoModelScoreProvider;
use pg_policy::{PolicyConfig, PolicyEngine};
use pg_rules::RuleSet;

use crate::rules_state::{parse_user_rules, RulesState};
use sha2::{Digest, Sha256};

// ---------------------------------------------------------------------------
// Global scanner instance (thread-safe)
// ---------------------------------------------------------------------------

/// The global scanner instance, protected by a mutex for thread safety.
///
/// Initialised once via `pg_init_scanner()`. All public FFI functions
/// acquire a lock on this mutex before accessing the scanner.
static SCANNER: Mutex<Option<Scanner<NoModelScoreProvider>>> = Mutex::new(None);

/// Rule packs + user lists. The scanner is rebuilt from this on every change.
/// Lock order is always RULES, then SCANNER.
static RULES: Mutex<Option<RulesState>> = Mutex::new(None);

// ---------------------------------------------------------------------------
// Public C ABI — exported functions
// ---------------------------------------------------------------------------

/// Initialise the scanner with default configuration.
///
/// Must be called once before any `pg_scan_url`, `pg_scan_batch`, or
/// `pg_load_pack` calls. This function is idempotent — calling it multiple
/// times is safe and re-initialises the scanner.
///
/// # Returns
///
/// - `0` on success
/// - `-1` if initialisation fails
#[no_mangle]
pub extern "C" fn pg_init_scanner() -> i32 {
    let scanner = Scanner::new(
        ScannerConfig::default(),
        PolicyEngine::new(PolicyConfig::default()),
        None,
        NoModelScoreProvider,
    );

    let mut rules = match RULES.lock() {
        Ok(g) => g,
        Err(_) => return -1,
    };
    let mut guard = match SCANNER.lock() {
        Ok(g) => g,
        Err(_) => return -1,
    };
    *rules = Some(RulesState::default());
    *guard = Some(scanner);
    0
}

/// Scan a URL and return the result as a JSON string.
///
/// The caller must free the returned string via `pg_free_string`.
///
/// # Parameters
///
/// * `input` — Null-terminated UTF-8 URL string.
/// * `context` — Numeric scan context (see `wasm.rs` for values).
///   Pass `0` (Background) if unsure.
///
/// # Returns
///
/// A null-terminated UTF-8 JSON string containing the `ScanResult`.
/// On error, returns a JSON object with `"error"` and `"error_type"` fields.
///
/// Returns a null pointer if the scanner is not initialised or if
/// memory allocation fails.
#[no_mangle]
pub extern "C" fn pg_scan_url(input: *const c_char, context: u8) -> *mut c_char {
    if input.is_null() {
        return error_string_to_ptr("Input pointer is null", "InputInvalid");
    }

    // Convert C string to Rust &str
    let input_str = match unsafe { CStr::from_ptr(input) }.to_str() {
        Ok(s) => s,
        Err(_) => return error_string_to_ptr("Input is not valid UTF-8", "InputInvalid"),
    };

    // Acquire the scanner lock
    let scanner_guard = match SCANNER.lock() {
        Ok(guard) => guard,
        Err(_) => {
            return error_string_to_ptr("Internal mutex lock error", "Internal");
        }
    };

    let scanner = match scanner_guard.as_ref() {
        Some(s) => s,
        None => return error_string_to_ptr("Scanner not initialised", "Internal"),
    };

    let ctx = numeric_context_to_enum(context);

    // Perform the scan
    let result = scanner.scan_url(input_str, ctx);

    // Release the lock before allocating the result
    drop(scanner_guard);

    match result {
        Ok(scan_result) => match serde_json::to_string(&scan_result) {
            Ok(json) => string_to_ptr(&json),
            Err(e) => error_string_to_ptr(&format!("Serialisation failed: {}", e), "Internal"),
        },
        Err(err) => {
            let (msg, err_type) = scan_error_to_c_strings(&err);
            error_string_to_ptr(&msg, &err_type)
        }
    }
}

/// Scan multiple URLs in a single batch call (S11-T2).
///
/// Accepts a JSON-encoded array of batch entries:
///
/// ```json
/// [
///   {"url": "https://example.com", "context": 1},
///   {"url": "https://phish.test", "context": 1}
/// ]
/// ```
///
/// Returns a JSON-encoded `BatchScanResult`:
///
/// ```json
/// {
///   "results": [
///     {"ok": true, "result": {...}},
///     {"ok": false, "error": "..."}
///   ],
///   "total_duration_ms": 42,
///   "success_count": 1,
///   "error_count": 1
/// }
/// ```
///
/// Each URL is scanned independently. A failure on one URL does NOT abort
/// the batch — the remaining URLs are still scanned. Results are returned
/// in the same order as the input entries.
///
/// The caller must free the returned string via `pg_free_string`.
///
/// # Parameters
///
/// * `batch_json` — Null-terminated UTF-8 JSON string containing a
///   `BatchScanInput` payload (`{"entries": [...]}`).
///
/// # Returns
///
/// A null-terminated UTF-8 JSON string containing the `BatchScanResult`.
/// On error, returns a JSON object with `"error"` and `"error_type"` fields.
///
/// Returns a null pointer if the scanner is not initialised or if
/// memory allocation fails.
#[no_mangle]
pub extern "C" fn pg_scan_batch(batch_json: *const c_char) -> *mut c_char {
    if batch_json.is_null() {
        return error_string_to_ptr("Batch JSON pointer is null", "InputInvalid");
    }

    // Convert C string to Rust &str
    let batch_str = match unsafe { CStr::from_ptr(batch_json) }.to_str() {
        Ok(s) => s,
        Err(_) => {
            return error_string_to_ptr("Batch JSON is not valid UTF-8", "InputInvalid");
        }
    };

    // Acquire the scanner lock
    let scanner_guard = match SCANNER.lock() {
        Ok(guard) => guard,
        Err(_) => {
            return error_string_to_ptr("Internal mutex lock error", "Internal");
        }
    };

    let scanner = match scanner_guard.as_ref() {
        Some(s) => s,
        None => return error_string_to_ptr("Scanner not initialised", "Internal"),
    };

    // Parse the batch input JSON
    let batch: BatchScanInput = match serde_json::from_str(batch_str) {
        Ok(b) => b,
        Err(e) => {
            let error_msg = format!("Invalid batch JSON: {}", e);
            return error_string_to_ptr(&error_msg, "InputInvalid");
        }
    };

    // Perform the batch scan
    let batch_result = scanner.scan_batch(&batch);

    // Release the lock before allocating the result
    drop(scanner_guard);

    // Serialize the batch result to JSON
    match serde_json::to_string(&batch_result) {
        Ok(json) => string_to_ptr(&json),
        Err(e) => error_string_to_ptr(&format!("Serialisation failed: {}", e), "Internal"),
    }
}

/// Free a string previously allocated by `pg_scan_url`, `pg_scan_batch`,
/// or `pg_version`.
///
/// # Safety
///
/// - `ptr` must be a pointer returned by `pg_scan_url`, `pg_scan_batch`,
///   or `pg_version`.
/// - `ptr` must not be freed more than once.
/// - Passing null pointers is safe (no-op).
#[no_mangle]
pub extern "C" fn pg_free_string(ptr: *mut c_char) {
    if ptr.is_null() {
        return;
    }
    unsafe {
        // Reconstruct the CString to deallocate it
        let _ = CString::from_raw(ptr);
    }
}

/// Return the pg-core API version as a semver string.
///
/// The caller must free the returned string via `pg_free_string`.
///
/// # Returns
///
/// A null-terminated UTF-8 string (e.g., `"1.0.0"`) or null on
/// memory allocation failure.
#[no_mangle]
pub extern "C" fn pg_version() -> *mut c_char {
    string_to_ptr(pg_core::PG_CORE_API_VERSION)
}

/// Load a RulePack JSON document (source format, not the signed `.pack`
/// archive) and rebuild the global scanner with it.
///
/// Call after `pg_init_scanner()`; `pg_init_scanner()` resets the scanner
/// to rules-less defaults.
///
/// # Returns
///
/// - `0` success
/// - `-1` mutex poisoned
/// - `-2` null pointer or invalid UTF-8
/// - `-3` rule compilation/validation failed
#[no_mangle]
pub extern "C" fn pg_load_rules_json(rules_json: *const c_char) -> i32 {
    if rules_json.is_null() {
        return -2;
    }
    let json = match unsafe { CStr::from_ptr(rules_json) }.to_str() {
        Ok(s) => s,
        Err(_) => return -2,
    };
    let ruleset = match pg_rules::compile_rules(json) {
        Ok(r) => r,
        Err(_) => return -3,
    };
    activate_ruleset(ruleset)
}

/// Apply a cryptographically signed rule pack update (`.pack` format).
///
/// Verifies the Ed25519 signature against `pubkey_hex`, verifies the resource
/// SHA-256 checksums, compiles the contained rules, and atomically updates the
/// active scanner instance.
///
/// # Parameters
///
/// - `pack_bytes`: Pointer to the raw bytes of the `.pack` bundle or JSON envelope.
/// - `pack_len`: Length of `pack_bytes` in bytes.
/// - `pubkey_hex`: Null-terminated 64-char hex string of the Ed25519 public key.
///
/// # Returns
///
/// - `0` on success.
/// - `-1` if internal mutex lock is poisoned.
/// - `-2` on null pointer, invalid UTF-8, or invalid public key hex.
/// - `-3` on rule compilation failure.
/// - `-4` on signature verification failure.
/// - `-5` on SHA-256 checksum mismatch.
#[no_mangle]
pub extern "C" fn pg_apply_signed_pack(
    pack_bytes: *const u8,
    pack_len: usize,
    pubkey_hex: *const c_char,
) -> i32 {
    if pack_bytes.is_null() || pack_len == 0 || pubkey_hex.is_null() {
        return -2;
    }
    let pk_str = match unsafe { CStr::from_ptr(pubkey_hex) }.to_str() {
        Ok(s) => s,
        Err(_) => return -2,
    };
    let pubkey = match parse_pubkey_hex(pk_str) {
        Ok(k) => k,
        Err(code) => return code,
    };
    let bytes = unsafe { std::slice::from_raw_parts(pack_bytes, pack_len) };
    unpack_and_activate(bytes, &pubkey)
}

/// Apply a signed rule update provided as separate manifest JSON and rules JSON.
///
/// # Parameters
///
/// - `manifest_json`: Null-terminated UTF-8 JSON string containing `SignedManifest`.
/// - `rules_json`: Null-terminated UTF-8 JSON string containing `RulePack`.
/// - `pubkey_hex`: Null-terminated 64-char hex string of the Ed25519 public key.
///
/// # Returns
///
/// - `0` on success.
/// - `-1` if internal mutex lock is poisoned.
/// - `-2` on null pointer, invalid UTF-8, or invalid public key hex.
/// - `-3` on rule compilation failure.
/// - `-4` on signature verification failure.
/// - `-5` on SHA-256 checksum mismatch.
#[no_mangle]
pub extern "C" fn pg_apply_signed_rules(
    manifest_json: *const c_char,
    rules_json: *const c_char,
    pubkey_hex: *const c_char,
) -> i32 {
    if manifest_json.is_null() || rules_json.is_null() || pubkey_hex.is_null() {
        return -2;
    }
    let m_str = match unsafe { CStr::from_ptr(manifest_json) }.to_str() {
        Ok(s) => s,
        Err(_) => return -2,
    };
    let r_str = match unsafe { CStr::from_ptr(rules_json) }.to_str() {
        Ok(s) => s,
        Err(_) => return -2,
    };
    let pk_str = match unsafe { CStr::from_ptr(pubkey_hex) }.to_str() {
        Ok(s) => s,
        Err(_) => return -2,
    };
    let pubkey = match parse_pubkey_hex(pk_str) {
        Ok(k) => k,
        Err(code) => return code,
    };
    let manifest: pg_update::SignedManifest = match serde_json::from_str(m_str) {
        Ok(m) => m,
        Err(_) => return -2,
    };
    verify_and_activate(&manifest, r_str, &pubkey)
}

/// Add or replace a pack in the shared state and rebuild the scanner.
fn activate_ruleset(ruleset: RuleSet) -> i32 {
    let mut rules = match RULES.lock() {
        Ok(g) => g,
        Err(_) => return -1,
    };
    let state = rules.get_or_insert_with(RulesState::default);
    state.upsert_pack(ruleset);
    install_state(state)
}

/// Rebuild the global scanner from `state`. Caller holds the RULES lock.
fn install_state(state: &RulesState) -> i32 {
    let scanner = state.build_scanner();
    match SCANNER.lock() {
        Ok(mut guard) => {
            *guard = Some(scanner);
            0
        }
        Err(_) => -1,
    }
}

/// Replace the user allow/block lists.
///
/// Input is a JSON array: `[{"domain","action":"allow"|"block",
/// "match":"subdomains"|"exact"}]` (`match` defaults to "subdomains"). An empty
/// array clears the lists. Invalid individual entries (e.g. public suffixes)
/// are skipped rather than rejecting the whole call. Lists survive rule-pack
/// updates but not `pg_init_scanner`.
///
/// # Returns
///
/// A C-owned JSON string freed via `pg_free_string`:
/// - Success: `{"applied": N, "skipped": [indexes...]}`
/// - Error (null, invalid UTF-8, malformed top-level JSON, or lock error):
///   `{"error": "...", "error_type": "InputInvalid"|"Internal"}`
#[no_mangle]
pub extern "C" fn pg_set_user_rules(rules_json: *const c_char) -> *mut c_char {
    if rules_json.is_null() {
        return error_string_to_ptr("null rules_json pointer", "InputInvalid");
    }
    let json = match unsafe { CStr::from_ptr(rules_json) }.to_str() {
        Ok(s) => s,
        Err(_) => return error_string_to_ptr("invalid UTF-8 in rules_json", "InputInvalid"),
    };
    let (lists, report) = match parse_user_rules(json) {
        Ok(r) => r,
        Err(msg) => return error_string_to_ptr(&msg, "InputInvalid"),
    };

    let mut rules = match RULES.lock() {
        Ok(g) => g,
        Err(_) => return error_string_to_ptr("rules mutex poisoned", "Internal"),
    };
    let state = rules.get_or_insert_with(RulesState::default);
    state.set_user_lists(lists);
    if install_state(state) != 0 {
        return error_string_to_ptr("scanner mutex poisoned", "Internal");
    }
    let report_json = match serde_json::to_string(&report) {
        Ok(j) => j,
        Err(e) => return error_string_to_ptr(&e.to_string(), "Internal"),
    };
    string_to_ptr(&report_json)
}

/// Restore persisted highest accepted versions per `pack_id` from a JSON object
/// `{"pack_id": "semver", ...}`.
///
/// # Returns
///
/// - `>= 0` (number of version floors applied) on success.
/// - `-1` if internal mutex lock is poisoned.
/// - `-2` on null pointer, invalid UTF-8, or malformed JSON.
#[no_mangle]
pub extern "C" fn pg_seed_pack_versions(versions_json: *const c_char) -> i32 {
    if versions_json.is_null() {
        return -2;
    }
    let json = match unsafe { CStr::from_ptr(versions_json) }.to_str() {
        Ok(s) => s,
        Err(_) => return -2,
    };
    let mut rules = match RULES.lock() {
        Ok(g) => g,
        Err(_) => return -1,
    };
    let state = rules.get_or_insert_with(RulesState::default);
    match state.seed_pack_versions_json(json) {
        Ok(n) => n as i32,
        Err(_) => -2,
    }
}

/// Export the highest accepted version per `pack_id` as a JSON object string.
/// Caller MUST free the returned pointer with `pg_free_string`.
#[no_mangle]
pub extern "C" fn pg_get_pack_versions() -> *mut c_char {
    let mut rules = match RULES.lock() {
        Ok(g) => g,
        Err(_) => return error_string_to_ptr("rules mutex poisoned", "Internal"),
    };
    let state = rules.get_or_insert_with(RulesState::default);
    string_to_ptr(&state.get_pack_versions_json())
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/// Convert a numeric context value to a `ScanContext` enum variant.
///
/// # Mapping
///
/// | Value | ScanContext Variant  |
/// |-------|----------------------|
/// | 0     | Background           |
/// | 1     | BrowserClick         |
/// | 2     | ClipboardPaste       |
/// | 3     | QrCode               |
/// | 4     | Notification         |
/// | 5     | Sms                  |
/// | 6     | Share                |
/// | 7     | ManualEntry          |
///
/// Values outside the 0–7 range return `None`.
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
        _ => None,
    }
}

/// Convert a `ScanError` to a human-readable message and error type.
fn scan_error_to_c_strings(err: &ScanError) -> (String, String) {
    match err {
        ScanError::InputInvalid(msg) => (format!("invalid input: {}", msg), "InputInvalid".into()),
        ScanError::UrlParse(msg) => (format!("URL parse error: {}", msg), "UrlParse".into()),
        ScanError::RuleEngine(msg) => (format!("rule engine error: {}", msg), "RuleEngine".into()),
        ScanError::ModelScore(msg) => {
            (format!("model scoring error: {}", msg), "ModelScore".into())
        }
        ScanError::Policy(msg) => (format!("policy error: {}", msg), "Policy".into()),
        ScanError::Explanation(msg) => {
            (format!("explanation error: {}", msg), "Explanation".into())
        }
        ScanError::Internal(msg) => (format!("internal error: {}", msg), "Internal".into()),
    }
}

/// Convert a Rust `String` to a C-owned `*mut c_char`.
///
/// The caller must free the returned pointer via `pg_free_string`.
fn string_to_ptr(s: &str) -> *mut c_char {
    match CString::new(s) {
        Ok(cs) => cs.into_raw(),
        Err(_) => std::ptr::null_mut(),
    }
}

/// Create a JSON error string and return it as a C-owned pointer.
/// Uses serde_json so quotes, backslashes and control chars are escaped.
fn error_string_to_ptr(message: &str, error_type: &str) -> *mut c_char {
    let error_json = serde_json::json!({
        "error": message,
        "error_type": error_type,
    })
    .to_string();
    string_to_ptr(&error_json)
}

/// Helper: parse 64 hex characters into a 32-byte Ed25519 public key.
fn parse_pubkey_hex(pubkey_hex: &str) -> Result<[u8; 32], i32> {
    let trimmed = pubkey_hex.trim();
    if trimmed.len() != 64 {
        return Err(-2);
    }
    let bytes = hex::decode(trimmed).map_err(|_| -2)?;
    let mut key = [0u8; 32];
    key.copy_from_slice(&bytes);
    Ok(key)
}

/// Helper: verify manifest signature and rules SHA-256 checksum, compile rules, and activate in SCANNER.
fn verify_and_activate(
    manifest: &pg_update::SignedManifest,
    rules_json: &str,
    public_key: &[u8; 32],
) -> i32 {
    // 1. Verify Ed25519 signature of canonical manifest
    let canonical = match manifest.canonical_bytes() {
        Ok(b) => b,
        Err(_) => return -2,
    };
    let sig_hex = match &manifest.signature {
        Some(s) => s,
        None => return -4,
    };
    let sig_bytes = match hex::decode(sig_hex) {
        Ok(b) if b.len() == 64 => {
            let mut arr = [0u8; 64];
            arr.copy_from_slice(&b);
            arr
        }
        _ => return -4,
    };

    match pg_update::verify_raw_signature(&canonical, &sig_bytes, public_key) {
        Ok(true) => {}
        _ => return -4,
    }

    // 1b. Only rule packs may replace the rule set.
    if manifest.pack_type != pg_update::PackType::RulePack {
        return -2;
    }

    // 2. The signature covers the manifest only; the rules are bound to it
    //    through the checksums, so a manifest without checksums is rejected.
    if manifest.checksums.is_empty() {
        return -5;
    }
    {
        let mut hasher = Sha256::new();
        hasher.update(rules_json.as_bytes());
        let hash_hex = hex::encode(hasher.finalize());
        let matches_checksum = manifest
            .checksums
            .iter()
            .any(|c| c.sha256.eq_ignore_ascii_case(&hash_hex));
        if !matches_checksum {
            return -5;
        }
    }

    // 3. Compile rules
    let ruleset = match pg_rules::compile_rules(rules_json) {
        Ok(r) => r,
        Err(_) => return -3,
    };

    // 4. Enforce min_app_version / compatibility and rollback protection, then activate
    let mut rules = match RULES.lock() {
        Ok(g) => g,
        Err(_) => return -1,
    };
    let state = rules.get_or_insert_with(RulesState::default);
    let current_ver = option_env!("PHISHTRA_APP_VERSION").unwrap_or(pg_core::PG_CORE_API_VERSION);
    if state
        .check_pack_update(&manifest, &ruleset, current_ver, pg_core::PG_CORE_API_VERSION)
        .is_err()
    {
        return -6;
    }
    state.upsert_pack(ruleset);
    install_state(state)
}

/// Helper: unpack pack bytes from envelope, combined JSON, or newline-delimited format.
fn unpack_and_activate(pack_bytes: &[u8], public_key: &[u8; 32]) -> i32 {
    let s = match std::str::from_utf8(pack_bytes) {
        Ok(s) => s.trim(),
        Err(_) => return -2,
    };

    // Try parsing as JSON Value
    if let Ok(val) = serde_json::from_str::<serde_json::Value>(s) {
        // Subcase 1: Envelope {"manifest": ..., "rules": ...} or {"manifest": ..., "rules_json": ...}
        if val.get("manifest").is_some() && (val.get("rules").is_some() || val.get("rules_json").is_some()) {
            let manifest: pg_update::SignedManifest = match serde_json::from_value(val["manifest"].clone()) {
                Ok(m) => m,
                Err(_) => return -2,
            };
            let rules_json = if let Some(rj) = val.get("rules_json").and_then(|r| r.as_str()) {
                rj.to_string()
            } else if let Some(r) = val.get("rules").and_then(|r| r.as_str()) {
                r.to_string()
            } else {
                match serde_json::to_string(&val["rules"]) {
                    Ok(rj) => rj,
                    Err(_) => return -2,
                }
            };
            return verify_and_activate(&manifest, &rules_json, public_key);
        }

        // Subcase 2: Combined JSON with manifest fields + "rules" field
        if val.get("manifest_version").is_some() && val.get("rules").is_some() {
            let manifest: pg_update::SignedManifest = match serde_json::from_value(val.clone()) {
                Ok(m) => m,
                Err(_) => return -2,
            };
            let rules_val = &val["rules"];
            let rules_json = if rules_val.is_array() {
                serde_json::json!({
                    "pack_id": val.get("signing_key_id").and_then(|k| k.as_str()).unwrap_or("signed-pack"),
                    "version": "1.0.0",
                    "schema_version": "1.0.0",
                    "rules": rules_val
                }).to_string()
            } else if rules_val.is_object() {
                rules_val.to_string()
            } else if rules_val.is_string() {
                rules_val.as_str().unwrap().to_string()
            } else {
                return -2;
            };
            return verify_and_activate(&manifest, &rules_json, public_key);
        }
    }

    // Subcase 3: Delimited by newline (e.g. manifest \n rules)
    if let Some((first_line, rest)) = s.split_once('\n') {
        let first = first_line.trim();
        let second = rest.trim();
        if let Ok(manifest) = serde_json::from_str::<pg_update::SignedManifest>(first) {
            if !second.is_empty() {
                return verify_and_activate(&manifest, second, public_key);
            }
        }
    }

    -2
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json;
    use std::ffi::CString;

    #[test]
    fn test_pg_init_scanner() {
        // Reset any existing scanner state
        *SCANNER.lock().unwrap() = None;

        let result = pg_init_scanner();
        assert_eq!(result, 0, "pg_init_scanner should succeed");

        // Verify the scanner is now initialised
        let guard = SCANNER.lock().unwrap();
        assert!(guard.is_some(), "Scanner should be initialised");
    }

    #[test]
    fn test_pg_init_scanner_idempotent() {
        let result1 = pg_init_scanner();
        let result2 = pg_init_scanner();
        assert_eq!(result1, 0);
        assert_eq!(result2, 0, "Second init should also succeed");
    }

    #[test]
    fn test_pg_scan_url_valid() {
        pg_init_scanner();

        let input = CString::new("https://example.com").unwrap();
        let ptr = pg_scan_url(input.as_ptr(), 1); // BrowserClick

        assert!(!ptr.is_null(), "Result pointer should not be null");

        let result_str = unsafe { CStr::from_ptr(ptr) }.to_str().unwrap();
        assert!(!result_str.is_empty(), "Result should not be empty");
        assert!(
            result_str.contains("risk_level"),
            "Result should contain risk_level: {}",
            result_str
        );

        // Clean up
        pg_free_string(ptr);
    }

    #[test]
    fn test_pg_scan_url_null_input() {
        pg_init_scanner();

        let ptr = pg_scan_url(std::ptr::null(), 0);
        assert!(!ptr.is_null(), "Error result should not be null");

        let result_str = unsafe { CStr::from_ptr(ptr) }.to_str().unwrap();
        assert!(result_str.contains("error"), "Should contain error field");

        pg_free_string(ptr);
    }

    #[test]
    fn test_pg_scan_batch_valid() {
        pg_init_scanner();

        let batch_input = r#"{"entries":[
            {"url":"https://example.com","context":1},
            {"url":"https://www.google.com","context":1},
            {"url":"https://github.com","context":1}
        ]}"#;
        let c_batch = CString::new(batch_input).unwrap();
        let ptr = pg_scan_batch(c_batch.as_ptr());

        assert!(!ptr.is_null(), "Batch result pointer should not be null");

        let result_str = unsafe { CStr::from_ptr(ptr) }.to_str().unwrap();
        assert!(!result_str.is_empty(), "Batch result should not be empty");

        // Verify it parses as a BatchScanResult
        let parsed: serde_json::Value =
            serde_json::from_str(result_str).expect("Batch result should be valid JSON");
        assert!(
            parsed.get("results").is_some(),
            "Batch result should contain 'results' field"
        );
        assert_eq!(parsed["success_count"], 3, "All 3 URLs should succeed");
        assert_eq!(parsed["error_count"], 0, "Should have 0 errors");
        assert!(
            parsed["total_duration_ms"].as_u64().unwrap_or(0) > 0,
            "total_duration_ms should be > 0"
        );

        // Verify each entry has a result
        let results = parsed["results"].as_array().unwrap();
        assert_eq!(results.len(), 3, "Should have 3 results");
        for (i, item) in results.iter().enumerate() {
            assert!(item["ok"].as_bool().unwrap(), "Entry {} should be ok", i);
            assert!(
                item["result"].is_object(),
                "Entry {} should have a result object",
                i
            );
        }

        pg_free_string(ptr);
    }

    #[test]
    fn test_pg_scan_batch_empty() {
        pg_init_scanner();

        let batch_input = r#"{"entries":[]}"#;
        let c_batch = CString::new(batch_input).unwrap();
        let ptr = pg_scan_batch(c_batch.as_ptr());

        assert!(!ptr.is_null(), "Batch result pointer should not be null");

        let result_str = unsafe { CStr::from_ptr(ptr) }.to_str().unwrap();
        let parsed: serde_json::Value =
            serde_json::from_str(result_str).expect("Batch result should be valid JSON");
        assert_eq!(
            parsed["results"].as_array().unwrap().len(),
            0,
            "Empty batch should have zero results"
        );
        assert_eq!(parsed["success_count"], 0);
        assert_eq!(parsed["error_count"], 0);
        assert_eq!(parsed["total_duration_ms"], 0);

        pg_free_string(ptr);
    }

    #[test]
    fn test_pg_scan_batch_mixed_safe_and_phishing() {
        pg_init_scanner();

        let batch_input = r#"{"entries":[
            {"url":"https://example.com","context":1},
            {"url":"https://secure-paypal-login.attacker.test/verify/password","context":1},
            {"url":"https://www.github.com","context":1}
        ]}"#;
        let c_batch = CString::new(batch_input).unwrap();
        let ptr = pg_scan_batch(c_batch.as_ptr());

        assert!(!ptr.is_null(), "Batch result pointer should not be null");

        let result_str = unsafe { CStr::from_ptr(ptr) }.to_str().unwrap();
        let parsed: serde_json::Value =
            serde_json::from_str(result_str).expect("Batch result should be valid JSON");

        assert_eq!(parsed["success_count"], 3, "All 3 should succeed");
        assert_eq!(parsed["error_count"], 0);

        let results = parsed["results"].as_array().unwrap();
        // First: example.com — safe
        assert!(results[0]["ok"].as_bool().unwrap());
        let risk0 = results[0]["result"]["decision"]["risk_level"]
            .as_str()
            .unwrap();
        assert_eq!(risk0, "Safe", "example.com should be safe");

        // Second: phishing — should be Medium or higher
        assert!(results[1]["ok"].as_bool().unwrap());
        let risk1 = results[1]["result"]["decision"]["risk_level"]
            .as_str()
            .unwrap();
        assert!(
            risk1 == "Medium" || risk1 == "High" || risk1 == "Critical",
            "Phishing URL should be Medium+, got: {}",
            risk1
        );

        // Third: github.com — safe
        assert!(results[2]["ok"].as_bool().unwrap());
        let risk2 = results[2]["result"]["decision"]["risk_level"]
            .as_str()
            .unwrap();
        assert_eq!(risk2, "Safe", "github.com should be safe");

        pg_free_string(ptr);
    }

    #[test]
    fn test_pg_scan_batch_with_errors_independently() {
        pg_init_scanner();

        let batch_input = r#"{"entries":[
            {"url":"https://example.com","context":1},
            {"url":"","context":1},
            {"url":"https://github.com","context":1}
        ]}"#;
        let c_batch = CString::new(batch_input).unwrap();
        let ptr = pg_scan_batch(c_batch.as_ptr());

        assert!(!ptr.is_null(), "Batch result pointer should not be null");

        let result_str = unsafe { CStr::from_ptr(ptr) }.to_str().unwrap();
        let parsed: serde_json::Value =
            serde_json::from_str(result_str).expect("Batch result should be valid JSON");

        assert_eq!(parsed["success_count"], 2, "2 URLs should succeed");
        assert_eq!(parsed["error_count"], 1, "1 URL should fail");
        assert_eq!(parsed["results"].as_array().unwrap().len(), 3);

        // First: ok
        assert!(parsed["results"][0]["ok"].as_bool().unwrap());
        // Second: error (empty URL)
        assert!(
            !parsed["results"][1]["ok"].as_bool().unwrap(),
            "Empty URL should fail"
        );
        assert!(
            parsed["results"][1]["error"].is_string(),
            "Should have error message"
        );
        // Third: ok (unaffected by second entry's failure)
        assert!(parsed["results"][2]["ok"].as_bool().unwrap());

        pg_free_string(ptr);
    }

    #[test]
    fn test_pg_scan_batch_null_input() {
        pg_init_scanner();

        let ptr = pg_scan_batch(std::ptr::null());
        assert!(!ptr.is_null(), "Error result should not be null");

        let result_str = unsafe { CStr::from_ptr(ptr) }.to_str().unwrap();
        assert!(result_str.contains("error"), "Should contain error field");

        pg_free_string(ptr);
    }

    #[test]
    fn test_pg_scan_batch_invalid_json() {
        pg_init_scanner();

        let invalid_input = CString::new("not valid json at all").unwrap();
        let ptr = pg_scan_batch(invalid_input.as_ptr());
        assert!(!ptr.is_null(), "Error result should not be null");

        let result_str = unsafe { CStr::from_ptr(ptr) }.to_str().unwrap();
        assert!(result_str.contains("error"), "Should contain error field");
        assert!(
            result_str.contains("Invalid batch JSON"),
            "Should mention invalid JSON"
        );

        pg_free_string(ptr);
    }

    #[test]
    fn test_pg_scan_batch_preserves_input_order() {
        pg_init_scanner();

        let batch_input = r#"{"entries":[
            {"url":"https://a.com","context":0},
            {"url":"https://b.com","context":1},
            {"url":"https://c.com","context":2}
        ]}"#;
        let c_batch = CString::new(batch_input).unwrap();
        let ptr = pg_scan_batch(c_batch.as_ptr());

        assert!(!ptr.is_null(), "Batch result pointer should not be null");

        let result_str = unsafe { CStr::from_ptr(ptr) }.to_str().unwrap();
        let parsed: serde_json::Value =
            serde_json::from_str(result_str).expect("Batch result should be valid JSON");

        let results = parsed["results"].as_array().unwrap();
        // Verify order is preserved
        for (i, expected_host) in ["a.com", "b.com", "c.com"].iter().enumerate() {
            let host = results[i]["result"]["normalized_url"]["normalized_host"]
                .as_str()
                .unwrap();
            assert_eq!(
                host, *expected_host,
                "Entry {} should have host {}",
                i, expected_host
            );
        }

        pg_free_string(ptr);
    }

    #[test]
    fn test_pg_version_not_null() {
        let ptr = pg_version();
        assert!(!ptr.is_null(), "Version pointer should not be null");

        let version = unsafe { CStr::from_ptr(ptr) }.to_str().unwrap();
        assert!(!version.is_empty(), "Version should not be empty");
        assert!(
            version.split('.').count() == 3,
            "Version should be semver (x.y.z): {}",
            version
        );

        pg_free_string(ptr);
    }

    #[test]
    fn test_pg_free_string_null_is_safe() {
        pg_free_string(std::ptr::null_mut());
        // Should not crash
    }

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
        assert_eq!(numeric_context_to_enum(255), None);
    }

    #[test]
    fn test_string_to_ptr_and_back() {
        let s = "hello, world!";
        let ptr = string_to_ptr(s);
        assert!(!ptr.is_null());

        let result = unsafe { CStr::from_ptr(ptr) }.to_str().unwrap();
        assert_eq!(result, s);

        pg_free_string(ptr);
    }

    #[test]
    fn test_error_string_to_ptr() {
        let ptr = error_string_to_ptr("test error", "TestError");
        assert!(!ptr.is_null());

        let result = unsafe { CStr::from_ptr(ptr) }.to_str().unwrap();
        assert!(result.contains("test error"));
        assert!(result.contains("TestError"));

        pg_free_string(ptr);
    }

    #[test]
    fn test_error_string_is_valid_json_with_special_chars() {
        let ptr = error_string_to_ptr("bad \"quote\" and \\ slash\nnewline", "Internal");
        let s = unsafe { CStr::from_ptr(ptr) }.to_str().unwrap().to_string();
        pg_free_string(ptr);
        let v: serde_json::Value = serde_json::from_str(&s).expect("must be valid JSON");
        assert_eq!(v["error_type"], "Internal");
        assert!(v["error"].as_str().unwrap().contains("\"quote\""));
    }

    #[test]
    fn test_pg_load_rules_json_blocks_listed_domain() {
        pg_init_scanner();
        let rules = CString::new(
            r#"{"pack_id":"t","version":"1.0.0","schema_version":"1.0.0","rules":[
                {"id":"b","type":"exact_domain","category":"official_block","severity":"critical","description":"t","domain":"evil-phish.test"}]}"#,
        )
        .unwrap();
        assert_eq!(pg_load_rules_json(rules.as_ptr()), 0);

        let url = CString::new("https://evil-phish.test/").unwrap();
        let ptr = pg_scan_url(url.as_ptr(), 1);
        let out = unsafe { CStr::from_ptr(ptr) }.to_str().unwrap().to_string();
        pg_free_string(ptr);

        let v: serde_json::Value = serde_json::from_str(&out).unwrap();
        assert!(v["rule_match_count"].as_u64().unwrap() >= 1);
    }

    #[test]
    fn test_pg_load_rules_json_rejects_null_and_garbage() {
        assert_eq!(pg_load_rules_json(std::ptr::null()), -2);
        let bad = CString::new("not json").unwrap();
        assert_eq!(pg_load_rules_json(bad.as_ptr()), -3);
    }

    #[test]
    fn test_apply_signed_rules_lifecycle() {
        use ed25519_dalek::{Signer, SigningKey};
        use pg_update::manifest::{CompatibilityRange, PackType, ResourceChecksum, SignedManifest};
        use rand::rngs::OsRng;
        use sha2::{Digest, Sha256};

        // 1. Generate keypair
        let mut csprng = OsRng;
        let signing_key = SigningKey::generate(&mut csprng);
        let pubkey_bytes = signing_key.verifying_key().to_bytes();
        let pubkey_hex = hex::encode(pubkey_bytes);

        // 2. Prepare rules JSON
        let rules_json = r#"{"pack_id":"signed-test","version":"1.0.0","schema_version":"1.0.0","rules":[{"id":"s1","type":"exact_domain","category":"official_block","severity":"critical","description":"signed block","domain":"signed-evil.test"}]}"#;
        let mut hasher = Sha256::new();
        hasher.update(rules_json.as_bytes());
        let rules_sha256 = hex::encode(hasher.finalize());

        // 3. Create and sign manifest
        let compat = CompatibilityRange {
            min_app_version: "1.0.0".to_string(),
            max_app_version: None,
            min_core_version: "1.0.0".to_string(),
        };
        let mut manifest = SignedManifest::new(
            PackType::RulePack,
            "SecEng".to_string(),
            "2026-11-07T00:00:00Z".to_string(),
            compat,
            vec![ResourceChecksum {
                path: "rules.json".to_string(),
                sha256: rules_sha256,
            }],
        );
        let canonical = manifest.canonical_bytes().unwrap();
        let sig = signing_key.sign(&canonical);
        manifest.signature = Some(hex::encode(sig.to_bytes()));
        let manifest_json = serde_json::to_string(&manifest).unwrap();

        // 4. Apply via pg_apply_signed_rules
        pg_init_scanner();
        let c_manifest = CString::new(manifest_json.clone()).unwrap();
        let c_rules = CString::new(rules_json).unwrap();
        let c_pubkey = CString::new(pubkey_hex.clone()).unwrap();

        let res = pg_apply_signed_rules(c_manifest.as_ptr(), c_rules.as_ptr(), c_pubkey.as_ptr());
        assert_eq!(res, 0, "pg_apply_signed_rules should succeed");

        // 5. Verify the domain is now blocked
        let url = CString::new("https://signed-evil.test/").unwrap();
        let ptr = pg_scan_url(url.as_ptr(), 1);
        let out = unsafe { CStr::from_ptr(ptr) }.to_str().unwrap().to_string();
        pg_free_string(ptr);
        let v: serde_json::Value = serde_json::from_str(&out).unwrap();
        assert!(v["rule_match_count"].as_u64().unwrap() >= 1);

        // 6. Test envelope format via pg_apply_signed_pack
        let envelope = serde_json::json!({
            "manifest": serde_json::from_str::<serde_json::Value>(&manifest_json).unwrap(),
            "rules_json": rules_json,
        })
        .to_string();
        let c_envelope = envelope.as_bytes();
        let pack_res = pg_apply_signed_pack(c_envelope.as_ptr(), c_envelope.len(), c_pubkey.as_ptr());
        assert_eq!(pack_res, 0, "pg_apply_signed_pack envelope should succeed");

        // 6b. Test newline-delimited format
        let delimited = format!("{}\n{}", manifest_json, rules_json);
        let d_bytes = delimited.as_bytes();
        let d_res = pg_apply_signed_pack(d_bytes.as_ptr(), d_bytes.len(), c_pubkey.as_ptr());
        assert_eq!(d_res, 0, "pg_apply_signed_pack delimited should succeed");

        // 7. Test invalid signature rejection
        let wrong_key_hex = CString::new("0".repeat(64)).unwrap();
        let wrong_res = pg_apply_signed_rules(c_manifest.as_ptr(), c_rules.as_ptr(), wrong_key_hex.as_ptr());
        assert_eq!(wrong_res, -4, "Wrong signature should return -4");

        // 8. Test checksum mismatch rejection
        let tampered_rules = CString::new(r#"{"pack_id":"tampered","version":"1.0.0","schema_version":"1.0.0","rules":[]}"#).unwrap();
        let mismatch_res = pg_apply_signed_rules(c_manifest.as_ptr(), tampered_rules.as_ptr(), c_pubkey.as_ptr());
        assert_eq!(mismatch_res, -5, "Tampered rules checksum should return -5");
    }

    // ── user rules, pack coexistence, signed-pack hardening ───────────────

    fn scan_json(url: &str) -> serde_json::Value {
        let c = CString::new(url).unwrap();
        let ptr = pg_scan_url(c.as_ptr(), 1);
        let out = unsafe { CStr::from_ptr(ptr) }.to_str().unwrap().to_string();
        pg_free_string(ptr);
        serde_json::from_str(&out).unwrap()
    }

    fn is_block(v: &serde_json::Value) -> bool {
        v["decision"]["action"].as_str().unwrap_or("").starts_with("Block")
    }

    fn load_pack_json(pack_id: &str, severity: &str, domain: &str) -> i32 {
        let json = format!(
            r#"{{"pack_id":"{}","version":"1.0.0","schema_version":"1.0.0","rules":[{{"id":"r","type":"exact_domain","category":"official_block","severity":"{}","description":"t","domain":"{}"}}]}}"#,
            pack_id, severity, domain
        );
        let c = CString::new(json).unwrap();
        pg_load_rules_json(c.as_ptr())
    }

    fn set_user_rules_json(json: &str) -> serde_json::Value {
        let c = CString::new(json).unwrap();
        let ptr = pg_set_user_rules(c.as_ptr());
        assert!(!ptr.is_null());
        let out = unsafe { CStr::from_ptr(ptr) }.to_str().unwrap().to_string();
        pg_free_string(ptr);
        serde_json::from_str(&out).expect("pg_set_user_rules must return valid JSON")
    }

    #[test]
    fn test_pg_set_user_rules_reports_and_effect() {
        pg_init_scanner();
        let null_ptr = pg_set_user_rules(std::ptr::null());
        let null_out = unsafe { CStr::from_ptr(null_ptr) }.to_str().unwrap().to_string();
        pg_free_string(null_ptr);
        let null_v: serde_json::Value = serde_json::from_str(&null_out).unwrap();
        assert_eq!(null_v["error_type"], "InputInvalid");

        let malformed = set_user_rules_json("not json");
        assert_eq!(malformed["error_type"], "InputInvalid");

        let all_bad = set_user_rules_json(r#"[{"domain":"com","action":"allow"}]"#);
        assert_eq!(all_bad["applied"], 0);
        assert_eq!(all_bad["skipped"], serde_json::json!([0]));

        let mixed = set_user_rules_json(
            r#"[{"domain":"github.io","action":"allow"},{"domain":"example.com","action":"block"}]"#,
        );
        assert_eq!(mixed["applied"], 1);
        assert_eq!(mixed["skipped"], serde_json::json!([0]));
        assert!(is_block(&scan_json("https://example.com/")));

        let empty = set_user_rules_json("[]");
        assert_eq!(empty["applied"], 0);
        assert_eq!(empty["skipped"], serde_json::json!([]));
        assert!(!is_block(&scan_json("https://example.com/")));
    }

    #[test]
    fn test_user_rules_and_packs_survive_each_other() {
        pg_init_scanner();
        let res = set_user_rules_json(r#"[{"domain":"example.com","action":"block"}]"#);
        assert_eq!(res["applied"], 1);

        assert_eq!(load_pack_json("p1", "critical", "evil-one.test"), 0);
        assert_eq!(load_pack_json("p2", "critical", "evil-two.test"), 0);

        assert!(is_block(&scan_json("https://example.com/")), "user rule kept");
        assert!(is_block(&scan_json("https://evil-one.test/")), "first pack kept");
        assert!(is_block(&scan_json("https://evil-two.test/")), "second pack active");

        pg_init_scanner();
        assert!(!is_block(&scan_json("https://example.com/")), "init clears everything");
    }

    #[test]
    fn test_user_allow_cannot_override_critical_pack_rule() {
        pg_init_scanner();
        assert_eq!(load_pack_json("p", "critical", "evil-crit.test"), 0);
        assert_eq!(load_pack_json("q", "high", "evil-high.test"), 0);
        let res = set_user_rules_json(
            r#"[{"domain":"evil-crit.test","action":"allow"},{"domain":"evil-high.test","action":"allow"}]"#,
        );
        assert_eq!(res["applied"], 2);
        assert!(is_block(&scan_json("https://evil-crit.test/")), "Critical survives allow");
        assert!(!is_block(&scan_json("https://evil-high.test/")), "High yields to allow");
    }

    fn signed_apply_with(
        pack_type: pg_update::manifest::PackType,
        with_checksum: bool,
        rules_json: &str,
        override_signed_rules_json: Option<&str>,
        min_app_version: &str,
        wrong_verify_key: bool,
    ) -> i32 {
        use ed25519_dalek::{Signer, SigningKey};
        use pg_update::manifest::{CompatibilityRange, ResourceChecksum, SignedManifest};
        use rand::rngs::OsRng;
        use sha2::{Digest, Sha256};

        let key = SigningKey::generate(&mut OsRng);
        let verify_key = if wrong_verify_key {
            SigningKey::generate(&mut OsRng)
        } else {
            key.clone()
        };
        let pubkey_hex = hex::encode(verify_key.verifying_key().to_bytes());
        let hashed_rules = override_signed_rules_json.unwrap_or(rules_json);
        let checksums = if with_checksum {
            vec![ResourceChecksum {
                path: "rules.json".to_string(),
                sha256: hex::encode(Sha256::digest(hashed_rules.as_bytes())),
            }]
        } else {
            vec![]
        };
        let mut manifest = SignedManifest::new(
            pack_type,
            "SecEng".to_string(),
            "2026-11-07T00:00:00Z".to_string(),
            CompatibilityRange {
                min_app_version: min_app_version.to_string(),
                max_app_version: None,
                min_core_version: "1.0.0".to_string(),
            },
            checksums,
        );
        let sig = key.sign(&manifest.canonical_bytes().unwrap());
        manifest.signature = Some(hex::encode(sig.to_bytes()));

        let m = CString::new(serde_json::to_string(&manifest).unwrap()).unwrap();
        let r = CString::new(rules_json).unwrap();
        let k = CString::new(pubkey_hex).unwrap();
        pg_apply_signed_rules(m.as_ptr(), r.as_ptr(), k.as_ptr())
    }

    fn signed_apply(
        pack_type: pg_update::manifest::PackType,
        with_checksum: bool,
        rules_json: &str,
    ) -> i32 {
        signed_apply_with(pack_type, with_checksum, rules_json, None, "1.0.0", false)
    }

    #[test]
    fn test_signed_tampered_rules_and_wrong_key_rejected() {
        pg_init_scanner();
        let valid = r#"{"pack_id":"s","version":"1.0.0","schema_version":"1.0.0","rules":[{"id":"r","type":"exact_domain","category":"official_block","severity":"critical","description":"t","domain":"evil-tamper.test"}]}"#;
        let tampered = r#"{"pack_id":"s","version":"1.0.0","schema_version":"1.0.0","rules":[{"id":"r","type":"exact_domain","category":"official_block","severity":"critical","description":"t","domain":"safe-tamper.test"}]}"#;

        assert_eq!(
            signed_apply_with(pg_update::manifest::PackType::RulePack, true, tampered, Some(valid), "1.0.0", false),
            -5,
            "tampered rules must fail checksum check"
        );
        assert_eq!(
            signed_apply_with(pg_update::manifest::PackType::RulePack, true, valid, None, "1.0.0", true),
            -4,
            "wrong public key must fail signature check"
        );
    }

    #[test]
    fn test_signed_pack_enforces_min_app_version_and_rollback_protection() {
        pg_init_scanner();
        let v2 = r#"{"pack_id":"rb","version":"2.0.0","schema_version":"1.0.0","rules":[{"id":"r2","type":"exact_domain","category":"official_block","severity":"critical","description":"t","domain":"evil-v2.test"}]}"#;
        let v1 = r#"{"pack_id":"rb","version":"1.0.0","schema_version":"1.0.0","rules":[{"id":"r1","type":"exact_domain","category":"official_block","severity":"critical","description":"t","domain":"evil-v1.test"}]}"#;

        assert_eq!(
            signed_apply_with(pg_update::manifest::PackType::RulePack, true, v2, None, "99.0.0", false),
            -6,
            "pack requiring newer app version must be rejected"
        );

        assert_eq!(signed_apply(pg_update::manifest::PackType::RulePack, true, v2), 0);
        assert!(is_block(&scan_json("https://evil-v2.test/")));

        assert_eq!(
            signed_apply(pg_update::manifest::PackType::RulePack, true, v1),
            -6,
            "older version of active pack must be rejected (rollback protection)"
        );
        assert!(is_block(&scan_json("https://evil-v2.test/")), "v2 pack must remain active after rejected rollback");
    }

    const SIGNED_RULES: &str = r#"{"pack_id":"s","version":"1.0.0","schema_version":"1.0.0","rules":[{"id":"s1","type":"exact_domain","category":"official_block","severity":"critical","description":"x","domain":"signed-hardening.test"}]}"#;

    #[test]
    fn test_signed_manifest_without_checksums_is_rejected() {
        pg_init_scanner();
        use pg_update::manifest::PackType;
        assert_eq!(signed_apply(PackType::RulePack, true, SIGNED_RULES), 0);
        pg_init_scanner();
        assert_eq!(
            signed_apply(PackType::RulePack, false, SIGNED_RULES),
            -5,
            "a valid signature over a manifest with no checksums must not activate arbitrary rules"
        );
        assert!(!is_block(&scan_json("https://signed-hardening.test/")));
    }

    #[test]
    fn test_signed_non_rule_pack_is_rejected() {
        pg_init_scanner();
        use pg_update::manifest::PackType;
        assert_eq!(signed_apply(PackType::LocalizationPack, true, SIGNED_RULES), -2);
        assert_eq!(signed_apply(PackType::ModelPack, true, SIGNED_RULES), -2);
    }

    #[test]
    fn test_persisted_pack_version_floor_survives_restart() {
        pg_init_scanner();
        let v2 = r#"{"pack_id":"p1","version":"2.0.0","schema_version":"1.0.0","rules":[{"id":"r2","type":"exact_domain","category":"official_block","severity":"critical","description":"x","domain":"evil-v2-persist.test"}]}"#;
        let v1 = r#"{"pack_id":"p1","version":"1.0.0","schema_version":"1.0.0","rules":[{"id":"r1","type":"exact_domain","category":"official_block","severity":"critical","description":"x","domain":"evil-v1-persist.test"}]}"#;

        assert_eq!(signed_apply(pg_update::manifest::PackType::RulePack, true, v2), 0);
        let ptr = pg_get_pack_versions();
        assert!(!ptr.is_null());
        let saved_json = unsafe { CStr::from_ptr(ptr) }.to_str().unwrap().to_string();
        pg_free_string(ptr);
        assert!(saved_json.contains("2.0.0"));

        // Simulate process/worker restart (in-memory RULES cleared) + restore persisted floors
        pg_init_scanner();
        let c_saved = CString::new(saved_json).unwrap();
        assert_eq!(pg_seed_pack_versions(c_saved.as_ptr()), 1);

        // Replaying older validly signed v1 pack must be rejected
        assert_eq!(signed_apply(pg_update::manifest::PackType::RulePack, true, v1), -6);
    }

    #[test]
    fn test_high_version_compile_failure_does_not_advance_floor() {
        pg_init_scanner();
        let v1 = r#"{"pack_id":"p-compile","version":"1.0.0","schema_version":"1.0.0","rules":[{"id":"r1","type":"exact_domain","category":"official_block","severity":"critical","description":"x","domain":"evil-v1-compile.test"}]}"#;
        let bad_v9 = r#"{"pack_id":"p-compile","version":"9.0.0","schema_version":"1.0.0","rules":[{"id":"r9","type":"exact_domain"}]}"#;
        let v2 = r#"{"pack_id":"p-compile","version":"2.0.0","schema_version":"1.0.0","rules":[{"id":"r2","type":"exact_domain","category":"official_block","severity":"critical","description":"x","domain":"evil-v2-compile.test"}]}"#;

        assert_eq!(signed_apply(pg_update::manifest::PackType::RulePack, true, v1), 0);
        // Validly signed & checksummed v9.0.0 fails to compile (-3); floor must remain at 1.0.0
        assert_eq!(signed_apply(pg_update::manifest::PackType::RulePack, true, bad_v9), -3);

        let ptr = pg_get_pack_versions();
        assert!(!ptr.is_null());
        let saved_json = unsafe { CStr::from_ptr(ptr) }.to_str().unwrap().to_string();
        pg_free_string(ptr);
        assert!(saved_json.contains("1.0.0"), "floor should stay at 1.0.0, got: {}", saved_json);
        assert!(!saved_json.contains("9.0.0"), "failed v9.0.0 must not advance floor");

        // Subsequent v2.0.0 pack must still be accepted
        assert_eq!(signed_apply(pg_update::manifest::PackType::RulePack, true, v2), 0);
    }
}
