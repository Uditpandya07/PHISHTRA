//! `pg-core` — Shared detection core orchestration crate.
//!
//! This crate provides the top-level `Scanner` API that platform consumers
//! (browser, mobile, desktop) use to scan URLs through the full detection
//! pipeline. It orchestrates URL parsing, feature extraction, rule matching,
//! model scoring, policy evaluation, and explanation generation.
//!
//! # Architecture
//!
//! ```text
//!  Scanner::scan_url(input, context)
//!      │
//!      ├── pg-url::parse_url()        → ParsedUrl
//!      ├── pg-url::normalize_url()    → NormalizedUrl
//!      ├── pg-features::extract()     → UrlFeatures
//!      ├── pg-rules::match_url()      → Vec<MatchResult>  (optional)
//!      ├── pg-model::score()          → Option<ModelScore> (V1: None)
//!      ├── pg-policy::evaluate()      → RiskDecision
//!      └── ScanResult                 → decision + metadata
//! ```
//!
//! # Design Constraints
//!
//! - **No network calls**: The scan pipeline never contacts external services.
//! - **Deterministic**: Same input always produces the same scan result.
//! - **Privacy-preserving**: Raw credential values are never exposed in output.
//! - **Panic-free**: All errors are returned through `ScanError`.
//!
//! # Quick Start
//!
//! ```rust,ignore
//! use pg_core::Scanner;
//! use pg_core::models::ScannerConfig;
//! use pg_core::context::ScanContext;
//! use pg_policy::{PolicyEngine, PolicyConfig};
//! use pg_model::NoModelScoreProvider;
//!
//! let scanner = Scanner::new(
//!     ScannerConfig::default(),
//!     PolicyEngine::new(PolicyConfig::default()),
//!     None,                           // no rule matcher
//!     NoModelScoreProvider,          // rules-only mode
//! );
//!
//! let result = scanner.scan_url(
//!     "https://example.com",
//!     Some(ScanContext::BrowserClick),
//! )?;
//!
//! println!("Risk: {:?}, Action: {:?}",
//!     result.decision.risk_level,
//!     result.decision.action,
//! );
//! # Ok::<_, pg_core::errors::ScanError>(())
//! ```

// Public modules
pub mod context;
pub mod errors;
pub mod models;
pub mod scanner;

// Re-export core types for convenience
pub use models::{ScanResult, ScannerConfig, MAX_URL_LENGTH};
pub use scanner::Scanner;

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
