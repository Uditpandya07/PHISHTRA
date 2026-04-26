//! FFI and WASM binding boundary for platform clients.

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
