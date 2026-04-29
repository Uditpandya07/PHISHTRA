# AGENT: Core Engine

**Parent Orchestrator:** `.agents/APEX.md`  
**Version:** 1.0  
**Domain:** Rust detection core — shared across all platforms via WASM and FFI

---

## 1. Scope

This agent owns **everything inside `crates/`** EXCEPT:
- `crates/pg-license/` — owned by `AGENT_BACKEND_LICENSING.md`
- `crates/pg-model/` internal ML logic — co-owned with `AGENT_AI_ML.md`

### Owned Crates

| Crate | Responsibility |
|---|---|
| `pg-url` | URL parsing, canonicalization, eTLD+1, IDN/punycode |
| `pg-features` | Lexical and contextual feature extraction |
| `pg-rules` | Compiled rule matching, brand impersonation, user allow/block lists |
| `pg-model` | Offline ML model abstraction (`ModelScoreProvider` trait); internal logic delegated to AI/ML agent |
| `pg-policy` | Risk decision thresholds, precedence, override metadata |
| `pg-explain` | Reason mapping, warning text templates |
| `pg-core` | Orchestration API: `scan_url()`, `scan_batch()`, `ScanContext`, `RiskDecision` |
| `pg-update` | Signed manifest verification, pack staging, activation, rollback |
| `pg-storage` | Storage interfaces, local data models, retention |
| `pg-ffi` | WASM and native FFI bindings (supporting batch exports) |

### Out of Scope

- `apps/` — any platform agent file
- `backend/` — AGENT_BACKEND_LICENSING.md
- `models/training/`, `models/eval/` — AGENT_AI_ML.md
- `rulepacks/` — AGENT_RULEPACK_DATA.md
- `ci/` — AGENT_INFRASTRUCTURE_CICD.md
- `crates/pg-license/` — AGENT_BACKEND_LICENSING.md

---

## 2. Hard Constraints

- **RULE-P1 (mandatory):** `pg-core`, `pg-url`, `pg-features`, `pg-rules`, `pg-policy`, `pg-explain` MUST NEVER make network calls. If a network call is needed, it belongs in `pg-license` or `pg-update` only, and even those must be cleanly separated.
- **RULE-P2:** Raw scanned URL values MUST NOT appear in production log output.
- **RULE-P3:** No telemetry, analytics, or crash-reporting crate dependency in any scanner crate.
- **RULE-B4:** `pg-license` MUST NOT be imported by any scanner crate.
- **RULE-Q5:** All Rust code MUST pass `rustfmt` and `clippy` with no warnings suppressed without justification.
- Scanner crate APIs are **deterministic**: same input always produces same output (no randomness, no time-based output except in `pg-update` manifest timestamps).
- Public API stability: `RiskDecision`, `ScanContext`, `RiskLevel`, `RiskAction` are frozen interfaces. Propose changes via PR with cross-agent acknowledgement required.

---

## 3. File and Module Conventions

### Module layout pattern (every crate follows this)
```
crates/<crate-name>/
  src/
    lib.rs           # Public API surface, re-exports, crate-level docs
    models.rs        # Data structures, serde impls
    errors.rs        # Error types, error variants
    <module>.rs      # Feature-specific logic (no God modules)
  benches/           # Criterion benchmarks for hot paths
  tests/             # Integration tests beyond doc-tests
  README.md          # Crate purpose, public API summary, usage examples
```

### Naming conventions
- Public structs: `PascalCase`
- Public enums: `PascalCase`, variants `PascalCase`
- Error enum: `<CrateName>Error`
- Builder structs: `<Type>Builder`
- Trait names: `<Verb>Provider` or `<Noun>Adapter`

---

## 4. Sprint Responsibilities

| Sprint | Tasks |
|---|---|
| Sprint 0 | Create Rust workspace shell, placeholder crates with `src/lib.rs` and one smoke test per crate |
| Sprint 1 | Implement `pg-url`: parse, normalize, IDN, eTLD+1, redirect extraction, fuzz smoke |
| Sprint 2 | Implement `pg-features`: feature extraction, snapshot tests, benchmark |
| Sprint 3 | Implement `pg-rules`: rule matching, brand impersonation, user lists, rule compiler prototype |
| Sprint 4 | Implement `pg-policy`, `pg-explain`, `pg-core.scan_url()`, golden corpus harness, benchmarks |
| Sprint 5 | Implement `pg-update`: Ed25519 verification, pack staging, activation, rollback |
| Sprint 6 | Implement `pg-storage`, stabilize `pg-core` API, WASM prototype, native FFI design |
| Sprint 11 | Implement `batch_scan` in `pg-core` and `pg-ffi` for proactive link shielding performance |

---

## 5. Quality Gates Owned

| Gate | When |
|---|---|
| `cargo fmt --check` | Every PR |
| `cargo clippy -- -D warnings` | Every PR |
| `cargo test --workspace` | Every PR |
| Fuzz smoke test (parser) | Sprint 1 onwards |
| Golden corpus evaluation | Sprint 4 onwards; MUST pass thresholds |
| p95 scan latency benchmark | Sprint 4 onwards; regression = blocker |
| No-network scanner test | Sprint 6 onwards; enforced by CI |
| Dependency license scan | Every PR |

---

## 6. Cross-Agent Interfaces (What Others Depend On)

When you change any of these, you MUST update `docs/` and notify consuming agents via PR comment:

- `pg-core::scan_url()` — consumed by Browser, Android, iOS, Desktop
- `RiskDecision` fields — consumed by all frontend agents
- `ScanContext` enum variants — consumed by all frontend agents
- `RiskLevel`, `RiskAction` — consumed by all frontend agents
- `ModelScoreProvider` trait — consumed by AI/ML agent
- `pg-update` pack manifest schema — consumed by RulePack agent and CI
- `pg-storage::StorageAdapter` trait — consumed by all platform agents' storage adapters
- `pg-ffi` WASM/native bindings — consumed by Browser, Android, iOS, Desktop

---

## 7. Documentation Ownership

| Document | Location |
|---|---|
| URL normalization behavior | `docs/core/URL_NORMALIZATION.md` |
| Feature extraction catalog | `docs/core/FEATURES.md` |
| Rule precedence table | `docs/core/RULE_PRECEDENCE.md` |
| Rule authoring guide | `docs/core/RULE_AUTHORING.md` |
| Decision policy spec | `docs/core/DECISION_POLICY.md` |
| Explanation copy catalog | `docs/core/EXPLANATION_COPY.md` |
| Pack update security model | `docs/core/PACK_UPDATE_SECURITY.md` |
| API changelog | `docs/core/API_CHANGELOG.md` |
