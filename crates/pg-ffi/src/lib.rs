//! FFI and WASM binding boundary for platform clients.
//!
//! This crate intentionally uses `unsafe` code for C FFI interoperability
//! (`extern "C"` functions, raw pointer handling). All unsafe blocks are
//! carefully scoped and documented with safety invariants.
//!
//! # Safety Rationale
//!
//! - `CStr::from_ptr()` is required to read null-terminated C strings.
//! - `CString::into_raw()` / `from_raw()` is required for memory ownership
//!   transfer across the FFI boundary.
//! - Global `static mut` in `wasm.rs` is required for WASM singleton pattern.
//! - All unsafe blocks are documented with SAFETY comments.
#![allow(unsafe_code)]
//!
//! This crate provides the bridge between the shared Rust detection core
//! (`pg-core` and its sub-crates) and platform-specific consumers:
//!
//! - **WASM** (feature = "wasm"): Exports `scan_url`, `init_scanner`, and
//!   `pg_version` to JavaScript via `wasm-bindgen`. Used by browser extensions.
//! - **Native FFI** (default): Exposes a C ABI (`extern "C"`) for native
//!   platforms: Android (through JNI), iOS (through C bridge), and desktop
//!   apps (through direct linking).
//!
//! # Feature Flags
//!
//! - `wasm`: Enables WASM exports via `wasm-bindgen`.
//! - `ffi-header`: Enables `cbindgen`-based C header generation.
//!
//! # Privacy
//!
//! This crate does not perform any network calls, telemetry, or analytics.
//! All scanning is purely local computational work operating on the input
//! URL string and returning a `ScanResult` JSON payload.

pub mod rules_state;

#[cfg(feature = "wasm")]
pub mod wasm;

#[cfg(not(feature = "wasm"))]
pub mod ffi;

#[cfg(feature = "android")]
pub mod android_jni;

/// Returns the crate name for Sprint 0 smoke tests.
pub fn crate_name() -> &'static str {
    "pg-ffi"
}

#[cfg(test)]
mod tests {
    #[test]
    fn smoke() {
        assert_eq!(crate::crate_name(), "pg-ffi");
    }
}
