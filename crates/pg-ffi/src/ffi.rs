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
//! - `pg_scan_url` and `pg_version` allocate memory for the returned string.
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
//!     return 0;
//! }
//! ```

use std::ffi::{CStr, CString};
use std::os::raw::c_char;
use std::sync::Mutex;

use pg_core::context::ScanContext;
use pg_core::errors::ScanError;
use pg_core::models::ScannerConfig;
use pg_core::scanner::Scanner;
use pg_model::NoModelScoreProvider;
use pg_policy::{PolicyConfig, PolicyEngine};

// ---------------------------------------------------------------------------
// Global scanner instance (thread-safe)
// ---------------------------------------------------------------------------

/// The global scanner instance, protected by a mutex for thread safety.
///
/// Initialised once via `pg_init_scanner()`. All public FFI functions
/// acquire a lock on this mutex before accessing the scanner.
static SCANNER: Mutex<Option<Scanner<NoModelScoreProvider>>> = Mutex::new(None);

// ---------------------------------------------------------------------------
// Public C ABI — exported functions
// ---------------------------------------------------------------------------

/// Initialise the scanner with default configuration.
///
/// Must be called once before any `pg_scan_url` or `pg_load_pack` calls.
/// This function is idempotent — calling it multiple times is safe and
/// re-initialises the scanner.
///
/// # Returns
///
/// - `0` on success
/// - `-1` if initialisation fails
#[no_mangle]
pub extern "C" fn pg_init_scanner() -> i32 {
    let config = ScannerConfig::default();
    let policy = PolicyEngine::new(PolicyConfig::default());
    let scanner = Scanner::new(config, policy, None, NoModelScoreProvider);

    match SCANNER.lock() {
        Ok(mut guard) => {
            *guard = Some(scanner);
            0
        }
        Err(_) => -1,
    }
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
        Ok(scan_result) => {
            match serde_json::to_string(&scan_result) {
                Ok(json) => string_to_ptr(&json),
                Err(e) => error_string_to_ptr(&format!("Serialisation failed: {}", e), "Internal"),
            }
        }
        Err(err) => {
            let (msg, err_type) = scan_error_to_c_strings(&err);
            error_string_to_ptr(&msg, &err_type)
        }
    }
}

/// Free a string previously allocated by `pg_scan_url` or `pg_version`.
///
/// # Safety
///
/// - `ptr` must be a pointer returned by `pg_scan_url` or `pg_version`.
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
        ScanError::RuleEngine(msg) => {
            (format!("rule engine error: {}", msg), "RuleEngine".into())
        }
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
fn error_string_to_ptr(message: &str, error_type: &str) -> *mut c_char {
    let error_json = format!(
        r#"{{"error":"{}","error_type":"{}"}}"#,
        message, error_type
    );
    string_to_ptr(&error_json)
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;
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
        assert_eq!(numeric_context_to_enum(2), Some(ScanContext::ClipboardPaste));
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
}
