//! JNI bridge for Android.
//!
//! Symbol names MUST match the Kotlin class `com.phishguard.scanner.RustBridge`.
//! Each function delegates to the C ABI in `ffi.rs`.

use jni::objects::{JByteArray, JClass, JString};
use jni::sys::{jbyte, jint, jlong};
use jni::JNIEnv;

use crate::ffi;

/// Initialise the scanner. Returns 0 on success, -1 on failure.
#[no_mangle]
pub extern "system" fn Java_com_phishguard_scanner_RustBridge_nInitScanner(
    _env: JNIEnv,
    _class: JClass,
) -> jint {
    ffi::pg_init_scanner()
}

/// Load a RulePack JSON document. Returns 0 on success, negative on failure
/// (see `pg_load_rules_json`). Call after `nInitScanner`.
#[no_mangle]
pub extern "system" fn Java_com_phishguard_scanner_RustBridge_nLoadRulesJson(
    mut env: JNIEnv,
    _class: JClass,
    rules_json: JString,
) -> jint {
    let input: String = match env.get_string(&rules_json) {
        Ok(s) => s.into(),
        Err(_) => return -2,
    };
    let c_input = match std::ffi::CString::new(input) {
        Ok(s) => s,
        Err(_) => return -2,
    };
    ffi::pg_load_rules_json(c_input.as_ptr())
}

/// Apply a signed rule pack update (`.pack` format bytes).
#[no_mangle]
pub extern "system" fn Java_com_phishguard_scanner_RustBridge_nApplySignedPack(
    mut env: JNIEnv,
    _class: JClass,
    pack_bytes: JByteArray,
    pubkey_hex: JString,
) -> jint {
    let bytes = match env.convert_byte_array(&pack_bytes) {
        Ok(b) => b,
        Err(_) => return -2,
    };
    let pk_str: String = match env.get_string(&pubkey_hex) {
        Ok(s) => s.into(),
        Err(_) => return -2,
    };
    let c_pubkey = match std::ffi::CString::new(pk_str) {
        Ok(s) => s,
        Err(_) => return -2,
    };
    ffi::pg_apply_signed_pack(bytes.as_ptr(), bytes.len(), c_pubkey.as_ptr())
}

/// Apply signed rules provided as separate manifest and rules JSON strings.
#[no_mangle]
pub extern "system" fn Java_com_phishguard_scanner_RustBridge_nApplySignedRules(
    mut env: JNIEnv,
    _class: JClass,
    manifest_json: JString,
    rules_json: JString,
    pubkey_hex: JString,
) -> jint {
    let m_str: String = match env.get_string(&manifest_json) {
        Ok(s) => s.into(),
        Err(_) => return -2,
    };
    let r_str: String = match env.get_string(&rules_json) {
        Ok(s) => s.into(),
        Err(_) => return -2,
    };
    let pk_str: String = match env.get_string(&pubkey_hex) {
        Ok(s) => s.into(),
        Err(_) => return -2,
    };

    let c_m = match std::ffi::CString::new(m_str) {
        Ok(s) => s,
        Err(_) => return -2,
    };
    let c_r = match std::ffi::CString::new(r_str) {
        Ok(s) => s,
        Err(_) => return -2,
    };
    let c_pk = match std::ffi::CString::new(pk_str) {
        Ok(s) => s,
        Err(_) => return -2,
    };

    ffi::pg_apply_signed_rules(c_m.as_ptr(), c_r.as_ptr(), c_pk.as_ptr())
}

/// Scan a single URL. Returns a pointer (as jlong) to a null-terminated
/// UTF-8 JSON string. The caller must free it via `nFreeString`.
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

/// Scan multiple URLs in a batch. Returns a pointer (as jlong) to a
/// null-terminated UTF-8 JSON string. The caller must free it via `nFreeString`.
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

/// Get the pg-core API version. The caller must free the result via `nFreeString`.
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

/// Get the byte length of a null-terminated string at the given pointer.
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
        c_str.to_bytes().len() as jint
    }
}

/// Read bytes from a native pointer into a Kotlin byte array.
#[no_mangle]
pub extern "system" fn Java_com_phishguard_scanner_RustBridge_nReadString(
    env: JNIEnv,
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
        let len = s.len().min(length as usize);
        let bytes: Vec<jbyte> = s[..len].iter().map(|&b| b as jbyte).collect();
        let _ = env.set_byte_array_region(&buffer, 0, &bytes);
    }
}

/// Replace the user allow/block lists. Returns a pointer (as jlong) to a
/// null-terminated UTF-8 JSON report (`{"applied":N,"skipped":[...]}` or an
/// error payload). The caller must free it via `nFreeString`.
#[no_mangle]
pub extern "system" fn Java_com_phishguard_scanner_RustBridge_nSetUserRules(
    mut env: JNIEnv,
    _class: JClass,
    rules_json: JString,
) -> jlong {
    let input: String = match env.get_string(&rules_json) {
        Ok(s) => s.into(),
        Err(_) => return 0,
    };
    let c_input = match std::ffi::CString::new(input) {
        Ok(s) => s,
        Err(_) => return 0,
    };
    ffi::pg_set_user_rules(c_input.as_ptr()) as jlong
}

/// Restore persisted highest accepted versions per `pack_id` from JSON `{pack_id: version}`.
#[no_mangle]
pub extern "system" fn Java_com_phishguard_scanner_RustBridge_nSeedPackVersions(
    mut env: JNIEnv,
    _class: JClass,
    versions_json: JString,
) -> jint {
    let input: String = match env.get_string(&versions_json) {
        Ok(s) => s.into(),
        Err(_) => return -2,
    };
    let c_input = match std::ffi::CString::new(input) {
        Ok(s) => s,
        Err(_) => return -2,
    };
    ffi::pg_seed_pack_versions(c_input.as_ptr())
}

/// Export highest accepted versions per `pack_id` as a pointer (as jlong) to a
/// null-terminated UTF-8 JSON string. Caller must free it via `nFreeString`.
#[no_mangle]
pub extern "system" fn Java_com_phishguard_scanner_RustBridge_nGetPackVersions(
    _env: JNIEnv,
    _class: JClass,
) -> jlong {
    ffi::pg_get_pack_versions() as jlong
}
