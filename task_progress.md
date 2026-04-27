# S4-T1: Implement `pg-policy` crate (Decision Policy, Scoring, Risk Actions)

**Goal:** Implement proper decision policy types: `PolicyEngine`, `PolicyConfig`, `RiskLevel`, `RiskAction`, `OverrideRequirement`, `DecisionReason` with default V1 policy config.

## Todo
- [x] Analyze existing codebase and requirements
- [x] Create `crates/pg-policy/src/errors.rs` - PolicyError enum
- [x] Create `crates/pg-policy/src/decision.rs` - RiskLevel, RiskAction, RiskDecision, RiskSignal, DecisionReason, OverrideRequirement
- [x] Create `crates/pg-policy/src/config.rs` - PolicyConfig with default V1 config
- [x] Create `crates/pg-policy/src/scoring.rs` - Scoring logic and risk thresholds
- [x] Create `crates/pg-policy/src/precedence.rs` - Decision precedence ordering
- [x] Create `crates/pg-policy/src/override.rs` - Override metadata and requirements
- [x] Update `crates/pg-policy/Cargo.toml` - add pg-rules dependency
- [x] Update `crates/pg-policy/src/lib.rs` - re-export new modules, update decide() API, add PolicyEngine
- [x] Update/Create tests for new types
- [x] Run `cargo build` and `cargo test` to verify
