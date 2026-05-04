//! JNI bridge for Android.
//!
//! This module provides JNI-compatible function names that match what the
//! Kotlin `RustBridge` object expects. Each function delegates to the
//! corresponding C ABI function in `ffi.rs`.
//!
//! # JNI Naming Convention
//!
//! JNI function names follow the pattern:
//! `Java_<package>_<Class>_<method>`
//!
//! For `com.phishguard.scanner.RustBridge`:
//! - `nInitScanner()` → `Java_com_phishguard_scanner_RustBridge_nInitScanner`
//! - `nScanUrl()`    → `Java_com_phishguard_scanner_RustBridge_nScanUrl`
//! - etc.

use jni::objects::{JByteArray, JClass, JString};
use jni::sys::{jbyte, jint, jlong};
use jni::JNIEnv;

use crate::ffi;

// ---------------------------------------------------------------------------
// JNI exports — matching RustBridge.kt native method declarations
// ---------------------------------------------------------------------------

/// Initialise the scanner. Returns 0 on success, -1 on failure.
#[no_mangle]
pub extern "system" fn Java_com_phishguard_scanner_RustBridge_nInitScanner(
    _env: JNIEnv,
    _class: JClass,
) -> jint {
    ffi::pg_init_scanner()
}

/// Scan a single URL.
/// Returns a pointer (as jlong) to a null-terminated UTF-8 JSON string.
/// The caller must free this pointer via `nFreeString`.
#[no_mangle]
pub extern "system" fn Java_com_phishguard_scanner_RustBridge_nScanUrl(
    mut env: JNIEnv,
    _class: JClass,
    url: JString,
    context: jbyte,
) -> jlong {
    let input: String = match env.get_string(&url) {
        Ok(s) => s.into(),
        Err(_) => return 0,
    };

    let c_input = match std::ffi::CString::new(input) {
        Ok(s) => s,
        Err(_) => return 0,
    };

    let ptr = ffi::pg_scan_url(c_input.as_ptr(), context as u8);
    ptr as jlong
}

/// Scan multiple URLs in a batch.
/// Returns a pointer (as jlong) to a null-terminated UTF-8 JSON string.
/// The caller must free this pointer via `nFreeString`.
#[no_mangle]
pub extern "system" fn Java_com_phishguard_scanner_RustBridge_nScanBatch(
    mut env: JNIEnv,
    _class: JClass,
    batch_json: JString,
) -> jlong {
    let input: String = match env.get_string(&batch_json) {
        Ok(s) => s.into(),
        Err(_) => return 0,
    };

    let c_input = match std::ffi::CString::new(input) {
        Ok(s) => s,
        Err(_) => return 0,
    };

    let ptr = ffi::pg_scan_batch(c_input.as_ptr());
    ptr as jlong
}

/// Get the pg-core API version.
/// Returns a pointer (as jlong) to a null-terminated UTF-8 string.
/// The caller must free this pointer via `nFreeString`.
#[no_mangle]
pub extern "system" fn Java_com_phishguard_scanner_RustBridge_nVersion(
    _env: JNIEnv,
    _class: JClass,
) -> jlong {
    let ptr = ffi::pg_version();
    ptr as jlong
}

/// Free a string previously allocated by the Rust side.
#[no_mangle]
pub extern "system" fn Java_com_phishguard_scanner_RustBridge_nFreeString(
    _env: JNIEnv,
    _class: JClass,
    ptr: jlong,
) {
    if ptr != 0 {
        ffi::pg_free_string(ptr as *mut std::os::raw::c_char);
    }
}

/// Get the length of a null-terminated string at the given pointer.
#[no_mangle]
pub extern "system" fn Java_com_phishguard_scanner_RustBridge_nGetStringLength(
    _env: JNIEnv,
    _class: JClass,
    ptr: jlong,
) -> jint {
    if ptr == 0 {
        return 0;
    }
    unsafe {
        let c_str = std::ffi::CStr::from_ptr(ptr as *const std::os::raw::c_char);
        match c_str.to_str() {
            Ok(s) => s.len() as jint,
            Err(_) => 0,
        }
    }
}

/// Read bytes from a native pointer into a Kotlin byte array.
#[no_mangle]
pub extern "system" fn Java_com_phishguard_scanner_RustBridge_nReadString(
    mut env: JNIEnv,
    _class: JClass,
    ptr: jlong,
    buffer: JByteArray,
    length: jint,
) {
    if ptr == 0 || length <= 0 {
        return;
    }
    unsafe {
        let c_str = std::ffi::CStr::from_ptr(ptr as *const std::os::raw::c_char);
        let s = c_str.to_bytes();
        let len = (s.len()).min(length as usize);
        let bytes: Vec<jbyte> = s[..len].iter().map(|&b| b as jbyte).collect();
        let _ = env.set_byte_array_region(&buffer, 0, &bytes);
    }
}
