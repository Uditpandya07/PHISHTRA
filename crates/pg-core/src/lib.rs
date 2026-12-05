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
//! use pg_core::*;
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
//! # Ok::<_, ScanError>(())
//! ```
//!
//! # Stabilized API (S6-T5)
//!
//! The following types are part of the frozen public API contract for
//! platform consumers. Changes to these types require cross-agent
//! acknowledgement and a major version bump.
//!
//! | Type | Source | Status |
//! |---|---|---|
//! | [`Scanner`] | `pg_core::Scanner` | Frozen |
//! | [`ScanResult`] | `pg_core::ScanResult` | Frozen |
//! | [`ScannerConfig`] | `pg_core::ScannerConfig` | Frozen |
//! | [`ScanError`] | `pg_core::ScanError` | Frozen |
//! | [`ScanContext`] | `pg_core::ScanContext` | Frozen |
//! | [`ContextFeatures`] | `pg_core::ContextFeatures` | Stable |
//! | [`RiskDecision`] | `pg_core::RiskDecision` | Frozen |
//! | [`RiskLevel`] | `pg_core::RiskLevel` | Frozen |
//! | [`RiskAction`] | `pg_core::RiskAction` | Frozen |
//!
//! "Frozen" means the fields, method signatures, and serialization format
//! will not change without a major version bump and documented migration path.
//! "Stable" means the type is available but may receive additive changes.
//!
//! # Deprecation Policy
//!
//! API items marked with `#[deprecated]` will remain available for one minor
//! version cycle before removal. See the [`API_CHANGELOG`] for migration guides.
//! Platform consumers should migrate to the recommended replacement before
//! the next major version bump.

// Public modules
pub mod context;
pub mod errors;
#[cfg(not(target_arch = "wasm32"))]
pub mod graph;
pub mod models;
#[cfg(feature = "sandbox")]
pub mod sandbox;
pub mod scanner;
pub mod security;

// ────────────────────────────────────────────────────────────────────────────
// Re-exported types — Frozen public API for platform consumers (S6-T5)
// ────────────────────────────────────────────────────────────────────────────

// Core scan types
pub use models::{
    BatchScanInput, BatchScanItemResult, BatchScanResult, ScanResult, ScannerConfig, MAX_URL_LENGTH,
};
pub use scanner::Scanner;

// Error types
pub use errors::ScanError;

// Scan context types (re-exported from pg-core::context for convenience)
pub use context::{ContextFeatures, ScanContext};

// Policy decision types (re-exported so platform consumers don't need
// a direct dependency on pg-policy)
pub use pg_policy::decision::{
    ConfirmationType, DecisionReason, OverrideRequirement, ReasonCategory, RiskAction,
    RiskDecision, RiskLevel, RiskSignal, SignalSource,
};

/// The version of the stabilized `pg-core` public API.
///
/// This constant MUST be bumped according to semver rules whenever the
/// frozen public API types (`ScanResult`, `ScannerConfig`, `ScanError`,
/// `ScanContext`, `RiskDecision`, `RiskLevel`, `RiskAction`) change.
///
/// - **Patch bump**: Backward-compatible bug fix (no API change).
/// - **Minor bump**: Backward-compatible addition (new fields, new methods).
/// - **Major bump**: Breaking change (field removal, type removal, method signature change).
///
/// Platform consumers should pin to a specific major version and verify
/// compatibility at build time.
pub const PG_CORE_API_VERSION: &str = "1.0.0";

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
