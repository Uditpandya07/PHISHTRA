//! Signed local pack manifest, verification, staging, activation, and rollback crate.

/// Returns the crate name for Sprint 0 smoke tests.
pub fn crate_name() -> &'static str {
    "pg-update"
}

#[cfg(test)]
mod tests {
    #[test]
    fn smoke() {
        assert_eq!(crate::crate_name(), "pg-update");
    }
}
