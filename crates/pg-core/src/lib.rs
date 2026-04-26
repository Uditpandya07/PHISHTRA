//! Orchestrates local URL scanning across parser, features, rules, policy, model, and explanation crates.

/// Returns the crate name for Sprint 0 smoke tests.
pub fn crate_name() -> &'static str {
    "pg-core"
}

#[cfg(test)]
mod tests {
    #[test]
    fn smoke() {
        assert_eq!(crate::crate_name(), "pg-core");
    }
}
