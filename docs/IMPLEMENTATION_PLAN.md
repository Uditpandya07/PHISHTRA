# PhishGuard AI Implementation Plan

**Version:** 1.0  
**Date:** April 26, 2026  
**Status:** Draft for engineering planning  
**Source Documents:** `BUSINESS_REQUIREMENTS_DOCUMENT.md`, `TECHNICAL_ARCHITECTURE_DOCUMENT.md`  

---

## 1. Purpose

PhishGuard AI is an offline-first anti-phishing product for individual users. It protects users from deceptive URLs embedded in email, SMS, browser pages, notifications, QR codes, copied links, and chat notifications where the operating system exposes them with user permission. The product will ship as:

- Browser extensions for Chrome, Edge, Firefox, and Safari.
- Mobile apps for Android and iOS.
- Desktop apps/background services for Windows, macOS, and Linux.

The core product promise is local protection without sending user URLs, messages, browsing history, or notification content to company servers. The only external network dependency is a signed product update channel for application binaries, rule packs, allowlists, blocklists, and offline ML model packs.

The recommended architecture uses a shared Rust detection core compiled to WebAssembly for browser extensions and linked through native FFI for mobile and desktop. Platform-specific shells handle interception, user interface, settings, storage, and operating-system permissions.

This document converts the BRD and TAD into an executable implementation plan. It defines the development order, sprint structure, tasks, subtasks, deliverables, test expectations, and release gates for building PhishGuard AI as a standalone, offline-first anti-phishing product.

The plan intentionally builds from the inside out:

1. Create solution structure and engineering foundations.
2. Build shared core components and services.
3. Build platform integration layers.
4. Build user interfaces.
5. Harden, test, package, and release.

This order ensures that UI development sits on a stable detection engine and that tests protect core behavior from regression throughout the project.

---

## 2. Planning Assumptions

- Sprint length: 2 weeks.
- Initial release target: Browser MVP for Chrome and Edge.
- Android follows after browser MVP reaches release-candidate quality.
- Desktop and iOS follow after core platform abstractions stabilize.
- Product is standalone and offline-first.
- No external URL-scoring APIs, telemetry SDKs, cloud analytics, or cloud dashboards are part of V1. The only planned cloud dependency is the licensing service (key generation, validation, usage tracking, and regeneration), which is intentionally separate from all scanning and privacy-sensitive paths.
- Licensing data (anonymized license IDs, device fingerprints, activation timestamps) is stored on the licensing service solely for enforcement and fraud prevention. No scanned URLs, browsing history, or user message data ever reaches the licensing cloud.
- Only signed update channels are allowed for app binaries, rule packs, policy packs, model packs, and localization packs.
- Shared detection logic is implemented in Rust and reused by browser through WASM and by native platforms through FFI/JNI/C ABI.

---

## 3. Delivery Strategy

### 3.1 Release Tracks

| Track | Purpose | First Milestone |
|---|---|---|
| Core Engine | URL parsing, rules, scoring, decisions, explanations | Stable Rust API and test corpus |
| Pack System | Rule/model/policy pack format, signing, validation, rollback | Signed local pack install |
| Licensing Service | License key generation, validation, usage tracking, regeneration, and in-app purchase API | Deployed licensing service |
| Browser MVP | Chrome/Edge extension with warning and override flow | Store-submission candidate |
| Android MVP | Scanner, share target, QR, notification scanning | Internal alpha |
| Desktop Companion | Local scanner, tray, native messaging | Windows alpha |
| iOS MVP | Scanner, share extension, Safari/SMS research | Feasibility prototype |
| Quality System | Tests, CI, benchmarks, license scans, regression gates | Required from Sprint 0 |

### 3.2 Build Order

1. Repository and CI foundation.
2. Test fixtures and evaluation corpus.
3. Core URL parsing and normalization.
4. Feature extraction.
5. Rule engine.
6. Decision policy.
7. Explanation generator.
8. Pack signing and update mechanism.
9. Licensing service (backend for license key generation, validation, device binding, and regeneration).
10. In-app licensing client (license unlock flow embedded in each platform app).
11. Browser extension service layer.
12. Browser warning UI and settings.
13. Browser MVP hardening and packaging.
14. Android platform services.
15. Android UI.
16. Desktop platform services.
17. Desktop UI.
18. iOS platform services and UI.

---

## 4. Definition of Done

Every task is complete only when:

- Code is merged into the main branch through review.
- Unit tests are added or updated.
- Existing tests pass.
- Public APIs and data formats are documented.
- Security/privacy implications are reviewed.
- Dependency licenses are checked.
- No production code introduces external scoring, telemetry, or analytics.
- Performance is measured when the task affects hot paths.
- User-facing behavior is covered by integration or end-to-end tests where practical.

---

## 5. Test Strategy

### 5.1 Test Pyramid

| Layer | Purpose | Required From |
|---|---|---|
| Unit tests | Protect core functions and edge cases | Sprint 1 |
| Property/fuzz tests | Stress URL parser and rule engine | Sprint 3 |
| Golden corpus tests | Prevent detection regressions | Sprint 4 |
| Pack compatibility tests | Ensure old/new packs load correctly | Sprint 5 |
| Integration tests | Validate platform service flows | Sprint 6 |
| Browser E2E tests | Validate extension navigation and warning flows | Sprint 8 |
| Performance benchmarks | Track latency and memory | Sprint 4 |
| License/security scans | Block unsafe dependencies and CVEs | Sprint 0 |

### 5.2 Regression Policy

- A known phishing URL in the golden corpus must not silently regress from high/critical to safe.
- A known legitimate URL in the golden corpus must not regress to high/critical without explicit approval.
- Parser crashes are release blockers.
- Invalid signed packs must never activate.
- The browser extension must not upload scanned URLs in production builds.
- New dependencies must pass license and vulnerability checks before merge.

### 5.3 CI Quality Gates

Required checks:

- Rust format and clippy.
- Rust unit tests.
- Rust fuzz smoke tests where configured.
- TypeScript lint and tests.
- Browser extension build.
- WASM build.
- Golden corpus evaluation.
- Dependency vulnerability scan.
- License scan.
- Pack signature verification tests.
- No-network privacy test for scanner flows.
- Crash/no-crash diagnostics infrastructure test: scanner panic handling and user-controlled export flow verified.


---

## 6. Solution Structure

Target repository structure:

```text
phishguard/
  apps/
    browser-extension/
    android/
    ios/
    desktop/
  backend/
    licensing-service/
  crates/
    pg-core/
    pg-url/
    pg-features/
    pg-rules/
    pg-model/
    pg-explain/
    pg-policy/
    pg-update/
    pg-storage/
    pg-ffi/
  packages/
    ui-shared/
    browser-shared/
    test-fixtures/
  rulepacks/
    schemas/
    compiler/
    samples/
  models/
    training/
    export/
    eval/
  docs/
    BUSINESS_REQUIREMENTS_DOCUMENT.md
    TECHNICAL_ARCHITECTURE_DOCUMENT.md
    IMPLEMENTATION_PLAN.md
    PRIVACY_MODEL.md
    THREAT_MODEL.md
    PLATFORM_LIMITATIONS.md
  ci/
    scripts/
```

Initial crate responsibilities:

- `pg-url`: URL parsing, canonicalization, eTLD+1, IDN/punycode handling.
- `pg-features`: lexical and contextual feature extraction.
- `pg-rules`: compiled rule matching.
- `pg-model`: offline ML model abstraction and scoring.
- `pg-policy`: risk decision thresholds and precedence.
- `pg-explain`: explanation reason mapping.
- `pg-core`: orchestration API used by platforms.
- `pg-update`: signed manifest, pack verification, staging, rollback.
- `pg-storage`: storage interfaces and local data models.
- `pg-ffi`: exported bindings for WASM/native/mobile.

---

## 7. Sprint Plan

## Phase 0: Foundation and Product Alignment

### Sprint 0: Solution Shell, Scope Lock, and Engineering Setup

**Goal:** Create the initial solution shell before feature development begins. This sprint produces the folder structure, placeholder modules, documentation locations, CI skeleton, and test fixture scaffolding that all later sprints will build on.

**Agent Owner(s):** `AGENT_INFRASTRUCTURE_CICD` (lead) · `AGENT_CORE_ENGINE` · `AGENT_BROWSER_EXTENSION` · `AGENT_ANDROID` · `AGENT_IOS` · `AGENT_DESKTOP` · `AGENT_BACKEND_LICENSING` · `AGENT_AI_ML` · `AGENT_RULEPACK_DATA`

**Task → Agent:**

| Task ID | Owning Agent(s) |
|---|---|
| S0-T1 | All Agents — Engineering Lead approves |
| S0-T2 | `AGENT_INFRASTRUCTURE_CICD` |
| S0-T3 | `AGENT_CORE_ENGINE` |
| S0-T4 | `AGENT_BROWSER_EXTENSION` |
| S0-T5 | `AGENT_ANDROID` · `AGENT_IOS` · `AGENT_DESKTOP` |
| S0-T6 | `AGENT_BROWSER_EXTENSION` |
| S0-T7 | `AGENT_RULEPACK_DATA` · `AGENT_AI_ML` |
| S0-T8 | `AGENT_INFRASTRUCTURE_CICD` |
| S0-T9 | `AGENT_INFRASTRUCTURE_CICD` |
| S0-T10 | `AGENT_INFRASTRUCTURE_CICD` |
| S0-T11 | `AGENT_INFRASTRUCTURE_CICD` |
| S0-T12 | `AGENT_BACKEND_LICENSING` |

Tasks:

| Task ID | Task | Detailed Deliverables |
|---|---|---|
| S0-T1 | Finalize active source documents | `docs/BUSINESS_REQUIREMENTS_DOCUMENT.md`, `docs/TECHNICAL_ARCHITECTURE_DOCUMENT.md`, `docs/IMPLEMENTATION_PLAN.md`; old BRD/TAD text file archived or deleted after approval; `docs/README.md` linking the three source documents |
| S0-T2 | Create monorepo solution shell | Top-level folders: `apps/`, `crates/`, `packages/`, `rulepacks/`, `models/`, `docs/`, `ci/`, `test-fixtures/`; each folder includes a short `README.md` explaining ownership and intended contents |
| S0-T3 | Create Rust workspace shell | Root `Cargo.toml` workspace; placeholder crates: `pg-core`, `pg-url`, `pg-features`, `pg-rules`, `pg-model`, `pg-policy`, `pg-explain`, `pg-update`, `pg-storage`, `pg-ffi`; each crate has `src/lib.rs`, placeholder module docs, and one smoke test |
| S0-T4 | Create browser app shell | `apps/browser-extension/` with `manifest.json` placeholder, `src/background/`, `src/content/`, `src/popup/`, `src/warning/`, `src/settings/`, `src/storage/`, `src/shared/`, and build config placeholder |
| S0-T5 | Create future platform app shells | `apps/android/README.md`, `apps/ios/README.md`, `apps/desktop/README.md` with scope, deferred status, expected integration points, and no telemetry rule |
| S0-T6 | Create shared package shells | `packages/ui-shared/`, `packages/browser-shared/`, `packages/test-fixtures/`; placeholders for shared risk colors, warning copy, browser message contracts, and fixture loaders |
| S0-T7 | Create rulepack/model shells | `rulepacks/schemas/`, `rulepacks/compiler/`, `rulepacks/samples/`, `models/training/`, `models/export/`, `models/eval/`; include sample placeholder files and README explaining that V1 uses local packs only |
| S0-T8 | Create initial test fixture shell | `test-fixtures/urls/legitimate.jsonl`, `phishing.jsonl`, `malformed.jsonl`, `regional-india.jsonl`; `test-fixtures/rules/sample-rules.json`; `test-fixtures/packs/valid/`, `invalid/`; `test-fixtures/ui/warnings.md` |
| S0-T9 | Define engineering standards | `CONTRIBUTING.md`, `SECURITY.md`, `LICENSES.md`, `docs/DEPENDENCY_POLICY.md`, `docs/PRIVACY_ENGINEERING_RULES.md`, `docs/BRANCHING_AND_RELEASE.md` |
| S0-T10 | Create CI skeleton | CI jobs for Rust format, Rust tests, TypeScript placeholder checks, dependency/license scan placeholder, no-telemetry dependency check placeholder, and docs link validation |
| S0-T11 | Create issue and PR templates | `.github/ISSUE_TEMPLATE/`, `.github/PULL_REQUEST_TEMPLATE.md`; PR template includes offline-first checklist, tests added, license impact, and privacy impact |
| S0-T12 | Create licensing service backend shell | `backend/licensing-service/` with README, placeholder API contract, database migration placeholder, and deployment config placeholder. This folder hosts the cloud licensing control portal used for key generation, payment integration, device binding, usage tracking, and key regeneration. |

Subtasks:

- Move existing markdown documents into `docs/` or update links if they remain at repo root for now.
- Add root `README.md` with product summary, offline-first constraints, current release target, and developer setup placeholder.
- Add root `.gitignore` covering Rust, Node, Android, iOS, desktop, build, and IDE outputs.
- Add root `.editorconfig`.
- Add placeholder `rust-toolchain.toml` or document the Rust version if the team decides not to pin yet.
- Add placeholder `package.json` only if browser tooling is selected; otherwise add `apps/browser-extension/TOOLING_DECISION.md`.
- Add `docs/PLATFORM_LIMITATIONS.md` with the mobile/browser limits from the TAD.
- Add `docs/THREAT_MODEL.md` placeholder.
- Add `docs/PRIVACY_MODEL.md` placeholder.
- Add `docs/TEST_STRATEGY.md` placeholder referencing this implementation plan.
- Add `ci/scripts/check-no-telemetry-deps.ps1` placeholder.
- Add `ci/scripts/check-licenses.ps1` placeholder.
- Add `ci/scripts/check-no-network-scanner.ps1` placeholder.
- Add `ci/scripts/run-core-tests.ps1` placeholder.

Tests and quality gates:

- CI must run on every pull request.
- Rust workspace smoke tests must pass, even if crates are placeholders.
- License scan placeholder must fail or warn if GPL/AGPL dependencies are detected.
- No platform app shell may include telemetry, analytics, crash-reporting, ad attribution, or external URL-scoring SDK dependencies.
- Test fixture files must parse as valid JSONL or JSON where applicable.
- Documentation links from root `README.md` must resolve.

Deliverables:

- Working solution shell.
- Folder ownership documented.
- Placeholder crates and app folders created.
- Initial CI skeleton.
- Initial test fixture shell.
- Engineering standards and privacy rules documented.

Exit criteria:

- A developer can clone the repo, read `README.md`, understand the product constraints, and run the placeholder test command.
- The repository has the complete shell for core, browser, Android, iOS, desktop, packs, models, docs, CI, and fixtures.
- Sprint 1 can start by implementing `pg-url` without needing structural rework.

---

## Phase 1: Shared Core Engine

### Sprint 1: URL Parser and Canonicalizer

**Goal:** Build the first real core component: safe URL parsing and normalization. This absorbs the backlog items for URL parser/canonicalizer, public suffix/eTLD+1 handling, IDN/punycode/homograph groundwork, benchmark suite baseline, and fuzz suite baseline.

**Agent Owner(s):** `AGENT_CORE_ENGINE` (all tasks)

**Task → Agent:**

| Task ID | Owning Agent(s) |
|---|---|
| S1-T1 | `AGENT_CORE_ENGINE` |
| S1-T2 | `AGENT_CORE_ENGINE` |
| S1-T3 | `AGENT_CORE_ENGINE` |
| S1-T4 | `AGENT_CORE_ENGINE` |
| S1-T5 | `AGENT_CORE_ENGINE` |
| S1-T6 | `AGENT_CORE_ENGINE` |
| S1-T7 | `AGENT_CORE_ENGINE` |
| S1-T8 | `AGENT_CORE_ENGINE` |
| S1-T9 | `AGENT_CORE_ENGINE` · `AGENT_INFRASTRUCTURE_CICD` (fixture files in `test-fixtures/`) |
| S1-T10 | `AGENT_CORE_ENGINE` |

Tasks:

| Task ID | Task | Detailed Deliverables |
|---|---|---|
| S1-T1 | Implement `pg-url` public API | `parse_url(input: &str) -> Result<ParsedUrl, UrlParseError>`; `normalize_url(input: &str) -> Result<NormalizedUrl, UrlParseError>`; public structs documented with examples |
| S1-T2 | Define URL data models | `ParsedUrl`, `NormalizedUrl`, `HostInfo`, `DomainInfo`, `RedirectCandidate`, `UrlParseError`; serde support where useful for test snapshots |
| S1-T3 | Implement scheme and authority parsing | Support `http`, `https`, and unknown scheme handling; extract username/password presence without exposing secret values in logs; extract host and port |
| S1-T4 | Implement path/query/fragment handling | Preserve original path for display; normalize safe path representation; parse query pairs; remove fragment from security scoring unless needed for display |
| S1-T5 | Implement IDN and punycode handling | Convert Unicode domains to ASCII form; keep display-safe Unicode form where allowed; flag punycode presence for later feature extraction |
| S1-T6 | Implement eTLD+1 extraction | Add Public Suffix List data loading strategy; expose `registrable_domain`; handle localhost/IP/no-suffix cases safely |
| S1-T7 | Implement safe percent-decoding | Decode only for canonical matching where safe; avoid double-decoding; preserve original URL for display |
| S1-T8 | Implement obvious redirect candidate extraction | Detect common parameters: `url`, `u`, `redirect`, `redirect_uri`, `target`, `to`, `next`, `continue`; return nested URL candidates without automatically trusting them |
| S1-T9 | Add parser fixtures | Expand `test-fixtures/urls/malformed.jsonl`, `legitimate.jsonl`, and focused parser fixture files for IDN, credentials, ports, IP literals, nested redirects, and malformed input |
| S1-T10 | Add parser benchmark and fuzz smoke | Add benchmark harness for parse/normalize; add fuzz target or property-test harness for arbitrary input |

Subtasks:

- Add module files: `crates/pg-url/src/models.rs`, `parser.rs`, `normalize.rs`, `domain.rs`, `idn.rs`, `redirect.rs`, `errors.rs`, `tests.rs`.
- Add `UrlParseError` variants: empty input, unsupported input shape, invalid host, invalid port, invalid percent encoding, invalid IDN, missing host, too long.
- Add max input length guard to prevent pathological parsing.
- Add canonical host lowercase behavior.
- Add default port normalization for HTTP/HTTPS.
- Add trailing-dot domain normalization rules.
- Add IP address parsing for IPv4 and IPv6.
- Add explicit handling for `localhost`, intranet-like names, and file-like input.
- Add test snapshots for normalized output.
- Add parser documentation in `docs/core/URL_NORMALIZATION.md`.

Tests and quality gates:

- Unit tests for normal HTTPS URLs, HTTP URLs, malformed URLs, encoded URLs, IDN URLs, punycode URLs, IP literal URLs, credential-bearing URLs, unusual ports, and redirect parameters.
- Property/fuzz smoke test must prove parser does not panic on arbitrary input.
- Parser must not perform network calls.
- Parser must not log raw credentials.
- p95 parse latency baseline captured on local benchmark corpus.
- All fixture files used in this sprint must parse as expected.

Deliverables:

- Working `pg-url` crate.
- URL model and error API.
- URL normalization documentation.
- Parser unit and property/fuzz smoke tests.
- Parser benchmark baseline.

Exit criteria:

- URL normalization behavior is documented and approved.
- Later crates can depend on `NormalizedUrl` without re-parsing raw strings.

### Sprint 2: Feature Extraction

**Goal:** Convert normalized URLs into deterministic risk signals. This absorbs the backlog items for URL feature extraction, IDN/punycode/homograph detection, benchmark suite expansion, and inputs needed by brand impersonation matching.

**Agent Owner(s):** `AGENT_CORE_ENGINE` (all tasks)

**Task → Agent:**

| Task ID | Owning Agent(s) |
|---|---|
| S2-T1 | `AGENT_CORE_ENGINE` |
| S2-T2 | `AGENT_CORE_ENGINE` |
| S2-T3 | `AGENT_CORE_ENGINE` |
| S2-T4 | `AGENT_CORE_ENGINE` |
| S2-T5 | `AGENT_CORE_ENGINE` |
| S2-T6 | `AGENT_CORE_ENGINE` |
| S2-T7 | `AGENT_CORE_ENGINE` |
| S2-T8 | `AGENT_CORE_ENGINE` |
| S2-T9 | `AGENT_CORE_ENGINE` |
| S2-T10 | `AGENT_CORE_ENGINE` · `AGENT_INFRASTRUCTURE_CICD` (snapshot fixture files) |

Tasks:

| Task ID | Task | Detailed Deliverables |
|---|---|---|
| S2-T1 | Implement `pg-features` crate API | `extract_features(normalized: &NormalizedUrl, context: ScanContext) -> UrlFeatures`; documented feature categories and stable serialization for snapshots |
| S2-T2 | Define feature model | `UrlFeatures`, `DomainFeatures`, `PathFeatures`, `QueryFeatures`, `LexicalFeatures`, `SecurityPostureFeatures`, `ContextFeatures` |
| S2-T3 | Extract domain structure features | Registrable domain, subdomain count, domain label count, max label length, digit/hyphen ratio, suspicious label positions, TLD/suffix metadata |
| S2-T4 | Extract lexical features | URL length, host length, path length, query length, token counts, entropy-like approximations, digit counts, symbol counts, repeated character patterns |
| S2-T5 | Extract suspicious token features | Banking/payment/government/login/verify/update/urgent/kyc/refund/reward/security words in host, path, and query |
| S2-T6 | Extract security posture features | HTTP vs HTTPS, embedded credential presence, IP literal host, unusual port, localhost/intranet, file/download-like path |
| S2-T7 | Extract redirect and shortener features | Known shortener indicator placeholder, redirect parameter count, nested URL presence, suspicious destination mismatch flags where statically visible |
| S2-T8 | Extract IDN and homograph features | Punycode flag, Unicode script metadata, mixed-script flag, confusable-character groundwork, display-domain mismatch flag |
| S2-T9 | Add context features | Source context: browser click, paste, QR, notification, SMS, share, clipboard; this is passed in and never inferred by network |
| S2-T10 | Add fixtures, snapshots, and benchmarks | Feature snapshot files for representative URLs; benchmark for feature extraction over corpus |

Subtasks:

- Add module files: `crates/pg-features/src/domain.rs`, `lexical.rs`, `tokens.rs`, `security.rs`, `redirect.rs`, `homograph.rs`, `context.rs`, `models.rs`.
- Add `ScanContext` enum in a shared place or define it in `pg-core` and mirror temporarily if `pg-core` is not ready.
- Add token dictionaries in local files under `crates/pg-features/src/data/` or `rulepacks/samples/` depending on final ownership.
- Add feature documentation in `docs/core/FEATURES.md`.
- Add fixture categories: banking impersonation, government impersonation, ecommerce impersonation, shortener, redirector, QR, malware download, legitimate bank, legitimate government, legitimate ecommerce.
- Add deterministic ordering for tokens and feature lists.
- Add feature redaction rule: features may be logged in tests, but raw sensitive query values must not be logged in production.

Tests and quality gates:

- Snapshot tests must be stable across runs.
- Feature extraction must be deterministic for same input.
- Feature extractor must not perform network calls.
- Feature extractor must not mutate `NormalizedUrl`.
- No raw credential values or full sensitive query values in debug output.
- Benchmark baseline captured.

Deliverables:

- Working `pg-features` crate.
- Stable `UrlFeatures` schema.
- Feature snapshot suite.
- Feature documentation.
- Feature benchmark baseline.

Exit criteria:

- Rule engine and policy engine can consume `UrlFeatures` without duplicating parsing logic.

### Sprint 3: Rule Engine and Local Rule Format

**Goal:** Build local rule matching without external threat services. This absorbs the backlog items for rule engine, brand impersonation matching, user allow/block list policy, rule source schema, binary pack format candidate, pack compiler prototype, and rule-engine fuzz/performance tests.

**Agent Owner(s):** `AGENT_CORE_ENGINE` (lead) · `AGENT_RULEPACK_DATA`

**Task → Agent:**

| Task ID | Owning Agent(s) |
|---|---|
| S3-T1 | `AGENT_CORE_ENGINE` |
| S3-T2 | `AGENT_RULEPACK_DATA` (schema in `rulepacks/schemas/`) · `AGENT_CORE_ENGINE` (validates in `pg-rules`) |
| S3-T3 | `AGENT_CORE_ENGINE` |
| S3-T4 | `AGENT_CORE_ENGINE` |
| S3-T5 | `AGENT_CORE_ENGINE` |
| S3-T6 | `AGENT_CORE_ENGINE` |
| S3-T7 | `AGENT_CORE_ENGINE` |
| S3-T8 | `AGENT_CORE_ENGINE` |
| S3-T9 | `AGENT_CORE_ENGINE` (`crates/pg-rules/src/compiler.rs`) · `AGENT_RULEPACK_DATA` (`rulepacks/compiler/`) |
| S3-T10 | `AGENT_RULEPACK_DATA` |

Tasks:

| Task ID | Task | Detailed Deliverables |
|---|---|---|
| S3-T1 | Implement `pg-rules` crate API | `RuleSet`, `RuleMatch`, `RuleMatcher`, `CompiledRules`, `UserListMatcher`; stable API for matching `NormalizedUrl` plus `UrlFeatures` |
| S3-T2 | Define source rule schema | JSON schema for exact domain, suffix domain, exact URL hash, brand keyword, suspicious pattern, shortener, redirector, official allowlist, official blocklist |
| S3-T3 | Define match result model | Match ID, severity, confidence, reason code, source pack ID, rule category, matched field, matched value redaction behavior |
| S3-T4 | Implement exact and suffix domain matching | Efficient domain lookup; suffix matching for subdomains; deterministic precedence |
| S3-T5 | Implement URL hash matching | Canonical URL hash matching without storing raw URLs in distributed blocklist where hash approach is selected |
| S3-T6 | Implement brand impersonation matching | Brand keywords in host/path/query plus official brand-domain allowlist; produce impersonation signal only when claimed brand and destination domain mismatch |
| S3-T7 | Implement suspicious pattern matching | Safe pattern subset or constrained regex use; complexity guard; no catastrophic backtracking |
| S3-T8 | Implement user allowlist/blocklist policy hooks | Local user rules modeled separately from official packs; user blocklist highest precedence; user allowlist allowed except critical malware/block rule |
| S3-T9 | Build rule compiler prototype | Convert JSON source rules to compiled local format candidate; include schema validation and deterministic output |
| S3-T10 | Build sample rule pack | Banking, government, payment, ecommerce, delivery, shortener, suspicious redirect, and malware download examples |

Subtasks:

- Add module files: `crates/pg-rules/src/schema.rs`, `matcher.rs`, `domain_matcher.rs`, `hash_matcher.rs`, `brand.rs`, `patterns.rs`, `user_lists.rs`, `compiler.rs`, `errors.rs`.
- Add JSON schema under `rulepacks/schemas/rules.schema.json`.
- Add sample source pack under `rulepacks/samples/base-rules.json`.
- Add compiled sample pack under `test-fixtures/rules/compiled/` if binary format is ready; otherwise add golden compiler output snapshots.
- Add rule category enum: official_allow, official_block, user_allow, user_block, brand_impersonation, suspicious_pattern, shortener, redirector, malware_download.
- Add precedence table in `docs/core/RULE_PRECEDENCE.md`.
- Add safe-pattern guidelines in `docs/core/RULE_AUTHORING.md`.
- Add performance benchmark with synthetic 100K-rule corpus.

Tests and quality gates:

- Unit tests for every rule type.
- Tests for user blocklist precedence.
- Tests for user allowlist precedence.
- Tests proving critical blocklist can override user allowlist.
- Tests for brand keyword in unrelated domain.
- Tests proving official brand domain does not trigger impersonation.
- Pattern complexity tests must reject unsafe rules.
- Rule compiler output must be deterministic.
- Performance benchmark with at least 100K sample rules.
- Rule engine must not perform network calls.

Deliverables:

- Working `pg-rules` crate.
- JSON source rule schema.
- Rule compiler prototype.
- Sample source rule pack.
- Rule precedence documentation.
- Rule performance and safety tests.

Exit criteria:

- Rule engine can produce structured matches for known sample URLs using local rules only.
- Rule outputs are ready for Sprint 4 policy decisions.

### Sprint 4: Decision Policy, Explanation Engine, and Core Scan API

**Goal:** Convert parser output, features, rules, and optional model placeholders into user-facing risk decisions. This absorbs the backlog items for decision policy, explanation mapping, offline model adapter placeholder, golden corpus tests, and benchmark suite expansion.

**Agent Owner(s):** `AGENT_CORE_ENGINE` (lead) · `AGENT_AI_ML` · `AGENT_INFRASTRUCTURE_CICD`

**Task → Agent:**

| Task ID | Owning Agent(s) |
|---|---|
| S4-T1 | `AGENT_CORE_ENGINE` |
| S4-T2 | `AGENT_CORE_ENGINE` |
| S4-T3 | `AGENT_CORE_ENGINE` |
| S4-T4 | `AGENT_CORE_ENGINE` |
| S4-T5 | `AGENT_CORE_ENGINE` |
| S4-T6 | `AGENT_CORE_ENGINE` |
| S4-T7 | `AGENT_CORE_ENGINE` (trait definition) · `AGENT_AI_ML` (future implementation) |
| S4-T8 | `AGENT_CORE_ENGINE` |
| S4-T9 | `AGENT_CORE_ENGINE` (harness code) · `AGENT_INFRASTRUCTURE_CICD` (CI wiring + fixture files) |
| S4-T10 | `AGENT_CORE_ENGINE` · `AGENT_INFRASTRUCTURE_CICD` (benchmark baseline tracking) |

Tasks:

| Task ID | Task | Detailed Deliverables |
|---|---|---|
| S4-T1 | Implement `pg-policy` crate | `PolicyEngine`, `PolicyConfig`, `RiskLevel`, `RiskAction`, `OverrideRequirement`, `DecisionReason`; default V1 policy config |
| S4-T2 | Implement decision precedence | User blocklist, user allowlist, critical official block, brand impersonation, model score placeholder, suspicious rules, medium warning, safe allow |
| S4-T3 | Implement scoring and risk thresholds | Deterministic rule/feature scoring; configurable thresholds for safe/low/medium/high/critical; no cloud scoring |
| S4-T4 | Implement override metadata | For high/critical decisions, return required confirmation type, warning severity, timeout/hold requirement, and local log requirement |
| S4-T5 | Implement `pg-explain` crate | Map `RuleMatch` and `UrlFeatures` signals to plain-language explanations; support reason ordering and deduplication |
| S4-T6 | Implement warning text templates | Templates for credential theft, OTP theft, payment fraud, malware/ransomware, spoofed brand, homograph/punycode, shortener, suspicious redirect, unusual port, embedded credentials |
| S4-T7 | Implement offline model adapter placeholder | `ModelScoreProvider` trait and `NoModelScoreProvider` implementation so future classical/ONNX model work can plug in without changing policy API |
| S4-T8 | Implement `pg-core.scan_url()` | Orchestrate parse -> normalize -> features -> rules -> optional model -> policy -> explanation -> `RiskDecision` |
| S4-T9 | Introduce golden corpus harness | Evaluate `legitimate.jsonl`, `phishing.jsonl`, `malformed.jsonl`, and `regional-india.jsonl`; expected risk and expected reason codes supported |
| S4-T10 | Add end-to-end benchmarks | Benchmark complete local scan over representative corpus and capture baseline latency |

Subtasks:

- Add module files: `crates/pg-policy/src/config.rs`, `decision.rs`, `precedence.rs`, `scoring.rs`, `override.rs`, `errors.rs`.
- Add module files: `crates/pg-explain/src/templates.rs`, `reason_map.rs`, `language.rs`, `redaction.rs`.
- Add module files: `crates/pg-core/src/scanner.rs`, `context.rs`, `models.rs`, `errors.rs`.
- Define `RiskDecision` fields: input URL display value, normalized host, registrable domain, risk level, numeric score, action, reasons, matched signals, override requirement, policy version, pack versions.
- Define `RiskAction` values: allow, passive_notice, warn_with_continue, block_with_override, block_no_override_for_policy_testing.
- Define `RiskSignal` values from parser, features, rules, and model placeholder.
- Add expected decision fields to test fixtures.
- Add `docs/core/DECISION_POLICY.md`.
- Add `docs/core/EXPLANATION_COPY.md`.
- Add benchmark command and output location.
- Add local-only guarantee test: `scan_url()` must not accept any network client and must not call network APIs.

Tests and quality gates:

- Golden corpus test harness introduced and wired into CI.
- Known phishing fixtures produce expected medium/high/critical risk levels.
- Known legitimate fixtures remain safe/low unless explicitly marked for warning.
- Malformed URL fixtures return safe parse errors without panic.
- Explanations must be present for medium/high/critical decisions.
- Explanation output must not expose raw credentials.
- Decision policy must be deterministic.
- Core scan API must not perform network calls.
- p95 scan latency baseline captured.

Deliverables:

- Working `pg-policy`, `pg-explain`, and orchestrating `pg-core.scan_url()` API.
- `RiskDecision` schema ready for browser service integration.
- Golden corpus v0 with expected decisions.
- Decision policy and explanation documentation.
- Complete local scan benchmark baseline.

Exit criteria:

- A caller can pass a URL and scan context to `pg-core.scan_url()` and receive a complete, explainable local decision.
- Browser service work can start without changing the decision contract.

### Sprint 5: Pack Signing, Pack Loading, and Update Core

**Goal:** Build the offline pack system that replaces external APIs.

**Agent Owner(s):** `AGENT_CORE_ENGINE` (lead — `pg-update` crate) · `AGENT_RULEPACK_DATA` (dev signing key workflow, pack provenance fields, corrupted/invalid pack test fixtures)

Tasks:

- Implement `pg-update` crate.
- Define signed update manifest.
- Define rule/model/policy/localization pack metadata.
- Implement Ed25519 signature verification.
- Implement pack staging and activation.
- Implement rollback to previous known-good pack.
- Implement compatibility version checks.

Subtasks:

- Add dev signing key flow.
- Add invalid signature tests.
- Add corrupted pack tests.
- Add interrupted activation tests.
- Add manifest schema validation.
- Add pack provenance fields.

Tests and quality gates:

- Invalid packs must never activate.
- Corrupted packs must fail safely.
- Previous known-good pack must remain usable.
- Update code must not send scanned URLs or local history.

Deliverables:

- Signed sample pack.
- Pack verifier.
- Staging/activation flow.
- Update security tests.

Exit criteria:

- Core engine can load signed local packs and scan URLs using them.

### Sprint 6: Storage, Diagnostics, and Core API Stabilization

**Goal:** Prepare core services for platform integration.

**Agent Owner(s):** `AGENT_CORE_ENGINE` (all tasks — `pg-storage`, diagnostics, WASM build, native FFI design, `pg-core` API stabilization)

Tasks:

- Implement local storage interfaces.
- Define settings, allowlist, blocklist, scan history, override log, and pack metadata models.
- Implement diagnostics export redaction rules.
- Stabilize `pg-core` API for platform consumers.
- Implement WASM export surface.
- Implement native FFI shape.

Subtasks:

- Define `ScannerConfig`.
- Define `StorageAdapter` trait/interface.
- Add in-memory storage adapter for tests.
- Add browser storage adapter design.
- Add SQLite adapter design.
- Add diagnostics redaction tests.
- Add API versioning.

Tests and quality gates:

- Core API backward compatibility test.
- Diagnostics export must redact raw URLs by default.
- Storage tests for retention and clearing.

Deliverables:

- Stable core API v0.
- WASM build prototype.
- Native FFI design.
- Storage and diagnostics model.

Exit criteria:

- Browser integration can begin without changing core scan contract.

---

## Phase 1.5: Licensing Service and In-App Purchase

### Sprint 6.5: Licensing Service Backend

**Goal:** Build and deploy the licensing control portal that enables monetisation. Users purchase license keys from the portal (or from inside the app), and those keys unlock a 30-day free-use limit. The service enforces device binding so a single license cannot be used on multiple devices simultaneously, and supports key regeneration for users who forget their keys.

**Agent Owner(s):** `AGENT_BACKEND_LICENSING` (all tasks)

**Task → Agent:**

| Task ID | Owning Agent(s) |
|---|---|
| S6_5-T1 | `AGENT_BACKEND_LICENSING` |
| S6_5-T2 | `AGENT_BACKEND_LICENSING` |
| S6_5-T3 | `AGENT_BACKEND_LICENSING` |
| S6_5-T4 | `AGENT_BACKEND_LICENSING` |
| S6_5-T5 | `AGENT_BACKEND_LICENSING` |
| S6_5-T6 | `AGENT_BACKEND_LICENSING` |
| S6_5-T7 | `AGENT_BACKEND_LICENSING` |
| S6_5-T8 | `AGENT_BACKEND_LICENSING` |
| S6_5-T9 | `AGENT_BACKEND_LICENSING` |
| S6_5-T10 | `AGENT_BACKEND_LICENSING` |

Tasks:

| Task ID | Task | Detailed Deliverables |
|---|---|---|
| S6_5-T1 | Scaffold licensing service | `backend/licensing-service/` with Node.js/Express or Python/FastAPI; REST API for key generation, validation, regeneration, and device binding; health-check endpoint |
| S6_5-T2 | Design license data model | `licenses` table: license_key (UUID), product_tier (browser/android/desktop/ios), status (active/expired/revoked), device_fingerprint, device_name, activation_date, expiry_date (30 days from activation), regeneration_count, regeneration_limit, payment_txn_id, created_at, updated_at |
| S6_5-T3 | Implement key generation API | `POST /api/v1/licenses/generate` — generates a signed UUID key; optionally tied to a payment transaction ID; returns the license key and activation instructions |
| S6_5-T4 | Implement key validation API | `POST /api/v1/licenses/validate` — accepts license_key + device_fingerprint; returns validity status, days remaining, and optional block reason if device mismatch detected |
| S6_5-T5 | Implement device binding | On first activation, bind the license to the requesting device fingerprint. On subsequent activation requests, reject if the device fingerprint does not match (with a manual override flow for genuine device changes) |
| S6_5-T6 | Implement key regeneration API | `POST /api/v1/licenses/regenerate` — accepts email or original key metadata; marks old key as regenerated; issues a new key; enforces a regeneration limit (e.g., 3 per purchase) |
| S6_5-T7 | Implement 30-day free-use enforcement | License activates a 30-day timer on first use. After expiry, the local app must re-validate. If no valid license is found, the app falls back to a locked/limited state |
| S6_5-T8 | Build licensing control portal UI | Web-based admin portal for viewing licenses, revoking keys, searching by email/key, and manual override for device changes |
| S6_5-T9 | Integrate payment provider placeholder | Stub/fake payment confirmation endpoint for testing; documented integration point for real payment gateway (Razorpay, Stripe, etc.) |
| S6_5-T10 | Add license usage analytics dashboard placeholder | Admin view showing total activations, active licenses, regenerations, and expiry distribution — no user scan data, only license metadata |

Subtasks:

- Add database migration files under `backend/licensing-service/migrations/`.
- Add API schema documentation under `backend/licensing-service/api-spec.yaml`.
- Add Docker Compose setup for local development (API + PostgreSQL).
- Add rate limiting on key generation and validation endpoints.
- Add audit logging for all license state changes.
- Add placeholder webhook endpoint for payment provider callback.
- Add environment-based configuration (dev/staging/production) with secrets management stubs.

Tests and quality gates:

- Unit tests for key generation uniqueness and format.
- Unit tests for device binding collision and rejection.
- Unit tests for 30-day expiry calculation across time zones.
- Unit tests for regeneration limit enforcement.
- Integration tests for full activation flow (generate → validate → bind → re-validate).
- Integration tests for regenerate flow (regenerate → old key invalid → new key works).
- API contract tests for all endpoints.
- License service must not receive or process scanned URLs, browsing history, or user message data.
- Payment integration must not store full card details or raw payment credentials.

Deliverables:

- Deployable licensing service with REST API.
- Licensing control portal UI.
- Database schema and migration files.
- API specification document.
- Docker Compose local setup.

Exit criteria:

- A client app can generate a license, activate it on a device, validate it, and reach end-of-life at 30 days.
- The admin portal can view, regenerate, and revoke licenses.

---

### Sprint 6.75: In-App Licensing Client Integration

**Goal:** Embed the license unlock flow into every platform app so users can activate, validate, and (if expired) renew their license from inside the app, as well as regenerate a forgotten key. This sprint runs as a cross-cutting activity integrated into each platform build.

**Agent Owner(s):** `AGENT_BACKEND_LICENSING` (crate lead) · `AGENT_BROWSER_EXTENSION` · `AGENT_ANDROID` · `AGENT_IOS` · `AGENT_DESKTOP` · `AGENT_INFRASTRUCTURE_CICD`

**Task → Agent:**

| Task ID | Owning Agent(s) |
|---|---|
| S6_75-T1 | `AGENT_BACKEND_LICENSING` (shared contract definition) |
| S6_75-T2 | `AGENT_BACKEND_LICENSING` (`crates/pg-license/`) |
| S6_75-T3 | `AGENT_BACKEND_LICENSING` (device fingerprint logic in `pg-license`) |
| S6_75-T4 | `AGENT_BACKEND_LICENSING` (local cache in `pg-license`) |
| S6_75-T5 | `AGENT_BROWSER_EXTENSION` · `AGENT_ANDROID` · `AGENT_IOS` · `AGENT_DESKTOP` (each platform integrates enforcement gate) |
| S6_75-T6 | `AGENT_BROWSER_EXTENSION` · `AGENT_ANDROID` · `AGENT_IOS` · `AGENT_DESKTOP` (per-platform activation UI) |
| S6_75-T7 | `AGENT_BROWSER_EXTENSION` · `AGENT_ANDROID` · `AGENT_IOS` · `AGENT_DESKTOP` (per-platform regeneration flow) |
| S6_75-T8 | `AGENT_BROWSER_EXTENSION` · `AGENT_ANDROID` · `AGENT_IOS` · `AGENT_DESKTOP` (per-platform license state badge) |
| S6_75-T9 | `AGENT_INFRASTRUCTURE_CICD` |

Tasks:

| Task ID | Task | Detailed Deliverables |
|---|---|---|
| S6_75-T1 | Define shared licensing client contract | `LicenseState` enum (unlicensed / trial_active / trial_expired / licensed / expired / invalid), `LicenseValidationResult`, `ActivationPayload`, `RegeneratePayload` — shared across all platforms |
| S6_75-T2 | Implement Rust licensing client crate (`pg-license`) | `validate_license(license_key, device_fingerprint) -> Result<LicenseValidationResult, LicenseError>`; `activate_license(license_key, device_fingerprint) -> Result<ActivationResult, LicenseError>`; `regenerate_license(old_key_or_email) -> Result<RegenerationResult, LicenseError>`; HTTP client to licensing service with timeout and retry |
| S6_75-T3 | Implement device fingerprinting | Stable device ID derived from hardware/OS identifiers without violating privacy invariants; consistent across app restarts |
| S6_75-T4 | Implement local license cache | Cache validation result locally (with TTL) so the app does not contact the licensing server on every scan — only at app start, periodic refresh, and on explicit payment/regeneration |
| S6_75-T5 | Implement 30-day trial enforcement gate | In each platform app, gate the scan functionality behind license check: allow scanning only if valid license or within 30-day trial; show locked state with purchase/activation CTA when unlicensed or expired |
| S6_75-T6 | Implement in-app purchase/activation screen | Screen where user enters a license key (purchased from portal) or taps "Buy License" to open portal checkout; shows activation status, days remaining, and regenerate option |
| S6_75-T7 | Implement in-app regeneration flow | User enters registered email; app calls regenerate API; new key is auto-activated locally; old key is invalidated on server |
| S6_75-T8 | Add license state UI indicators | Badge/icon in scanner UI showing license status (trial days remaining, licensed, expired); warning banner on expiry |
| S6_75-T9 | Add license-related CI validation | CI scripts that verify no platform build compiles with license enforcement stubbed out in production builds |

Subtasks:

- Create `crates/pg-license/` with `src/lib.rs`, `src/validation.rs`, `src/activation.rs`, `src/regenerate.rs`, `src/device.rs`, `src/cache.rs`, `src/errors.rs`.
- Add `pg-license` to workspace `Cargo.toml`.
- Add HTTP client dependency (`reqwest` or equivalent) gated behind feature flag — only enabled in licensing client, never in scanner core.
- Add integration test harness that runs against a local licensing service instance.

Tests and quality gates:

- Unit tests for license cache TTL and refresh behavior.
- Unit tests for device fingerprint stability across reboots (mocked).
- Integration test: full activation flow against local licensing service.
- Integration test: expired license returns correct state.
- Integration test: regeneration makes old key unusable.
- No licensing code may be imported by the scanner core or storage crates.
- Device fingerprint must not contain raw hardware serial numbers or persistent cross-app identifiers.
- License cache must not persist beyond app uninstall.

Deliverables:

- `pg-license` crate with WASM-compatible API surface.
- Shared license state machine and contracts.
- Activation UI components for each platform.
- In-app regeneration flow.

Exit criteria:

- A user can launch the app, see the trial state, purchase/enter a key, activate it, and use the full scanner for 30 days.
- A user who forgets their key can regenerate it from inside the app.
- The scanner core never calls the licensing service.

### Sprint 7: Browser Extension Scaffold and Service Layer

**Goal:** Build the extension plumbing before visual polish.

**Agent Owner(s):** `AGENT_BROWSER_EXTENSION` (all tasks) · `AGENT_INFRASTRUCTURE_CICD` (privacy no-network test harness)

Tasks:

- Scaffold Chrome/Edge Manifest V3 extension.
- Add TypeScript build pipeline.
- Load WASM detection core.
- Load signed sample packs from extension storage.
- Implement background service worker scanner service.
- Implement content-script URL extraction service.
- Implement navigation interception decision flow.

Subtasks:

- Define extension message contracts.
- Add scan request/response types.
- Add error handling for WASM load failure.
- Add local extension storage adapter.
- Add static DNR ruleset prototype.
- Add privacy no-network test harness.

Tests and quality gates:

- Unit tests for message contracts.
- Integration test for service worker scan call.
- WASM load test.
- Extension must build without telemetry dependencies.

Deliverables:

- Browser extension scaffold.
- Scanner service.
- Content script extraction service.
- Extension storage adapter.

Exit criteria:

- Extension can scan a pasted or clicked URL and log a local decision without final UI.

### Sprint 8: Browser Warning Flow and Override Mechanics

**Goal:** Implement behavior-first warning and override flow.

**Agent Owner(s):** `AGENT_BROWSER_EXTENSION` (all tasks)

Tasks:

- Implement warning page route.
- Implement risk decision handoff from background service.
- Implement medium-risk continue flow.
- Implement high/critical block by default.
- Implement deliberate override confirmation.
- Implement local override log.
- Implement local allow/block actions.

Subtasks:

- Add warning state machine.
- Add safe redirect back to original URL after override.
- Add domain display safety rules.
- Add tests for override token expiry.
- Add tests for blocked navigation.
- Add tests for user allowlist behavior.

Tests and quality gates:

- Browser E2E: safe URL passes.
- Browser E2E: medium URL warns.
- Browser E2E: high URL blocks.
- Browser E2E: override requires deliberate action.
- Browser E2E: allowlist affects future decisions.

Deliverables:

- Functional warning flow.
- Override mechanism.
- Local decision history.

Exit criteria:

- Browser MVP behavior works end to end with basic UI.

### Sprint 9: Browser Settings, Popup Scanner, and Local History

**Goal:** Add the remaining browser MVP product surfaces.

**Agent Owner(s):** `AGENT_BROWSER_EXTENSION` (all tasks)

Tasks:

- Implement popup URL scanner.
- Implement settings page.
- Implement allowlist/blocklist management.
- Implement scan history view.
- Implement history retention controls.
- Implement update-pack import/activation UI for local testing.

Subtasks:

- Add empty/error states.
- Add clear history action.
- Add disable history setting.
- Add manual pack import dev flow.
- Add accessibility labels.
- Add keyboard navigation.

Tests and quality gates:

- UI unit tests for settings state.
- E2E: popup scan returns decision.
- E2E: clear history removes local records.
- E2E: disabled history records no new scans.

Deliverables:

- Browser popup.
- Browser settings.
- Browser local history.

Exit criteria:

- All Browser MVP functional requirements are represented.

### Sprint 10: Browser UI Polish, Accessibility, and Store Readiness

**Goal:** Move browser MVP from functional to release candidate.

**Agent Owner(s):** `AGENT_BROWSER_EXTENSION` (lead — UI polish, accessibility, store assets, release build) · `AGENT_INFRASTRUCTURE_CICD` (production no-network test, no-telemetry check, package size gate)

Tasks:

- Polish warning page visual design.
- Polish popup and settings UI.
- Add accessibility pass.
- Add onboarding/privacy screens.
- Implement local crash/diagnostics infrastructure with user-controlled opt-in export.

- Add store assets and descriptions.
- Add extension permissions review.
- Add package size optimization.
- Add release build process.

Subtasks:

- Verify WCAG AA contrast.
- Review copy for non-technical users.
- Remove development-only logs.
- Add production privacy no-network test.
- Document permissions in store copy.
- Add release checklist.

Tests and quality gates:

- Full browser E2E suite passes.
- Accessibility checks pass.
- No production network calls except update endpoint.
- Detection benchmarks meet target.
- Golden corpus thresholds meet target.

Deliverables:

- Chrome/Edge release candidate.
- Store submission package.
- Release notes.

Exit criteria:

- Browser MVP is ready for controlled beta or store submission.

---

## Phase 3: Android MVP Services Before UI

### Sprint 11: Android Project Scaffold and Core Integration

**Goal:** Build Android foundation and Rust core integration.

**Agent Owner(s):** `AGENT_ANDROID` (all tasks — app scaffold, JNI bridge, storage adapter, manual scanner service)

Tasks:

- Scaffold Android app with Kotlin and Compose.
- Integrate Rust core through JNI or selected FFI path.
- Add local storage layer.
- Add settings and permission state models.
- Add manual URL scanner service.

Subtasks:

- Add Android build flavors for debug/release.
- Add JNI smoke test.
- Add scanner service test.
- Add local pack loading.
- Add no-network production build check.

Tests and quality gates:

- Android unit tests pass.
- Rust core scan works on Android emulator/device.
- No telemetry dependencies in dependency tree.

Deliverables:

- Android app scaffold.
- Core scanner service.
- Local storage adapter.

Exit criteria:

- Android app can scan a URL through shared core.

### Sprint 12: Android Platform Services

**Goal:** Build Android link input services before final UI.

**Agent Owner(s):** `AGENT_ANDROID` (all tasks — share target, QR scanner, notification listener, VPN/DNS feasibility)

Tasks:

- Implement share-target scanner.
- Implement QR scanner service.
- Implement notification listener service.
- Implement notification URL extraction.
- Implement warning notification behavior.
- Research and prototype optional local VPN/DNS blocking.

Subtasks:

- Add permission education flow logic.
- Add notification text redaction rules.
- Add QR URL extraction tests.
- Add notification extraction tests.
- Add service lifecycle tests.
- Document local VPN feasibility decision.

Tests and quality gates:

- Notification scanning only works after explicit permission.
- Raw notification content is not stored.
- Share-target scanner works offline.
- QR scanner returns local decisions.

Deliverables:

- Android share scanner.
- Android notification scanner.
- Android QR scanner.
- VPN/DNS feasibility note.

Exit criteria:

- Android core platform services work with simple/debug UI.

### Sprint 13: Android UI and Permission UX

**Goal:** Build Android user-facing flows.

**Agent Owner(s):** `AGENT_ANDROID` (all tasks — Compose UI screens, permission onboarding, accessibility)

Tasks:

- Implement scanner screen.
- Implement result/warning screen.
- Implement share result screen.
- Implement QR scan result flow.
- Implement notification permission onboarding.
- Implement settings and history screens.
- Implement allowlist/blocklist UI.

Subtasks:

- Add copy explaining local-only scanning.
- Add permission copy for notification access.
- Add accessibility labels and large-text behavior.
- Add clear history and disable history controls.
- Add warning override UI.

Tests and quality gates:

- Compose UI tests for scanner/result/settings.
- Permission flow tests.
- Accessibility checks.
- Manual device test on at least 3 Android versions.

Deliverables:

- Android MVP UI.
- Android local history/settings.
- Android warning flows.

Exit criteria:

- Android MVP is ready for internal alpha.

### Sprint 14: Android Hardening and Beta Candidate

**Goal:** Prepare Android for beta testing.

**Agent Owner(s):** `AGENT_ANDROID` (lead — profiling, signing, Play Store review) · `AGENT_INFRASTRUCTURE_CICD` (final no-network CI validation, golden corpus Android run)

Tasks:

- Battery and memory profiling.
- App startup profiling.
- Release signing setup.
- Store policy review.
- Permission claims review.
- Crash/local diagnostics flow.
- Final no-network validation.

Subtasks:

- Test on low/mid/high-end devices.
- Validate notification scanner lifecycle.
- Validate pack updates.
- Validate history retention.
- Prepare Play Store listing copy.

Tests and quality gates:

- Android idle memory under target.
- Cold start under target.
- No URL uploads in network inspection.
- Golden corpus results match core baseline.

Deliverables:

- Android beta candidate.
- Play Store draft materials.
- Android test report.

Exit criteria:

- Android build is ready for closed testing.

---

## Phase 4: Desktop Companion

### Sprint 15: Desktop Scaffold and Local Services

**Goal:** Build desktop foundation before UI polish.

**Agent Owner(s):** `AGENT_DESKTOP` (all tasks — Tauri scaffold, Rust core link, SQLite storage, tray shell, signed updater)

Tasks:

- Scaffold desktop app, preferably Tauri unless decision changes.
- Integrate Rust core directly.
- Implement local scanner service.
- Implement SQLite storage.
- Implement tray/menu shell.
- Implement signed updater prototype.

Subtasks:

- Add Windows-first build configuration.
- Add app startup tests.
- Add storage migration tests.
- Add pack loading tests.
- Add updater signature tests.

Tests and quality gates:

- Windows build passes.
- Desktop scanner works offline.
- Invalid update pack fails safely.

Deliverables:

- Desktop scaffold.
- Tray service.
- Local scanner service.

Exit criteria:

- Desktop can scan manually with debug/basic UI.

### Sprint 16: Desktop Browser Bridge and Clipboard Service

**Goal:** Add desktop services that extend browser protection.

**Agent Owner(s):** `AGENT_DESKTOP` (lead — native messaging host, clipboard scanner, warning notifications) · `AGENT_BROWSER_EXTENSION` (browser side of native messaging contract, per `packages/browser-shared/`)

Tasks:

- Implement native messaging host.
- Connect browser extension to desktop service.
- Implement clipboard scanner with explicit opt-in.
- Implement local warning notification behavior.
- Prototype local DNS/proxy domain blocking if still in scope.

Subtasks:

- Add native messaging contract tests.
- Add clipboard opt-in state tests.
- Add clipboard no-store tests.
- Add browser-to-desktop integration test.
- Document DNS/proxy limitations.

Tests and quality gates:

- Clipboard scanner disabled by default.
- Browser bridge works without external network.
- Clipboard content is not stored unless URL history is enabled and redacted policy allows it.

Deliverables:

- Native messaging bridge.
- Clipboard scanner.
- Desktop service integration.

Exit criteria:

- Desktop companion provides meaningful value beyond manual scan.

### Sprint 17: Desktop UI, Installer, and Beta Candidate

**Goal:** Package desktop MVP for Windows beta.

**Agent Owner(s):** `AGENT_DESKTOP` (lead — UI, installer, tray actions, release build) · `AGENT_INFRASTRUCTURE_CICD` (installer smoke test, memory/CPU benchmark gate, no-telemetry dep check)

Tasks:

- Implement desktop scanner UI.
- Implement history/settings UI.
- Implement allowlist/blocklist UI.
- Implement tray actions.
- Build Windows installer.
- Add update/rollback UX.
- Prepare beta documentation.

Subtasks:

- Add accessibility pass.
- Add installer signing plan.
- Add uninstall cleanup behavior.
- Add release notes.
- Add manual test checklist.

Tests and quality gates:

- Installer smoke test.
- Upgrade/downgrade/rollback tests.
- Memory and idle CPU benchmarks.
- No telemetry dependency check.

Deliverables:

- Windows desktop beta candidate.
- Installer.
- Desktop test report.

Exit criteria:

- Desktop build is ready for controlled beta.

---

## Phase 5: iOS MVP and Platform-Limited Protection

### Sprint 18: iOS Feasibility and Scanner Foundation

**Goal:** Validate iOS scope and build the basic scanner app.

**Agent Owner(s):** `AGENT_IOS` (all tasks — SwiftUI scaffold, Core FFI integration, manual scanner, feasibility research for Safari/SMS)

Tasks:

- Scaffold iOS app.
- Integrate shared core through selected FFI path.
- Implement manual URL scanner.
- Implement local pack loading.
- Implement local settings and history.
- Confirm Safari extension and SMS filter feasibility.

Subtasks:

- Add iOS core scan smoke test.
- Add platform entitlement checklist.
- Add App Store claim review.
- Add no-network validation plan.

Tests and quality gates:

- iOS scanner works offline.
- No claim depends on unavailable platform access.
- No telemetry SDKs included.

Deliverables:

- iOS scanner prototype.
- iOS feasibility report.

Exit criteria:

- iOS MVP scope is locked.

### Sprint 19: iOS Extensions and UI

**Goal:** Build platform-allowed iOS protection surfaces.

**Agent Owner(s):** `AGENT_IOS` (all tasks — share extension, QR scanner, Safari extension if approved, SMS filter if approved, result/warning UI) · `AGENT_INFRASTRUCTURE_CICD` (App Store privacy label CI check)

Tasks:

- Implement share extension.
- Implement QR scanner.
- Implement Safari extension/content blocker if approved.
- Implement SMS/MMS filter if approved.
- Implement result/warning UI.
- Implement settings/history UI.

Subtasks:

- Add extension data-sharing design.
- Add app group storage if required.
- Add SMS filter test cases.
- Add Safari content blocker test cases.
- Add accessibility pass.

Tests and quality gates:

- Share extension scans locally.
- QR scanner scans locally.
- SMS/Safari tests pass where included.
- App Store privacy labels align with behavior.

Deliverables:

- iOS MVP candidate.
- Extension test report.
- App Store readiness checklist.

Exit criteria:

- iOS build is ready for internal testing or store review prep.

---

## Phase 6: Regional Intelligence, Localization, and Release Hardening

### Sprint 20: India-Focused Regional Pack

**Goal:** Improve relevance for India-first launch without cloud dependency.

**Agent Owner(s):** `AGENT_RULEPACK_DATA` (lead — India brand allowlists, bank/govt/payment patterns, scam templates, legitimate corpus) · `AGENT_INFRASTRUCTURE_CICD` (CI pack activation tests, false-positive rate gate)

Tasks:

- Build India brand allowlist source.
- Build bank/government/payment impersonation patterns.
- Build regional scam templates.
- Build shortener and redirector pack.
- Add curated legitimate Indian site corpus.
- Add curated phishing/scam corpus.

Subtasks:

- Define brand ownership metadata.
- Add review process for allowlist entries.
- Add false positive review checklist.
- Add corpus update process.
- Add pack signing workflow.

Tests and quality gates:

- False positive rate under target on legitimate corpus.
- High-risk detections for known scam templates.
- Pack activation tests pass.

Deliverables:

- India regional pack v0.
- Evaluation report.

Exit criteria:

- Regional pack is safe enough for beta distribution.

### Sprint 21: Localization and Accessibility

**Goal:** Prepare warnings for broader non-technical users.

**Agent Owner(s):** `AGENT_BROWSER_EXTENSION` · `AGENT_ANDROID` · `AGENT_IOS` · `AGENT_DESKTOP` (each owns localization integration in their platform) · `AGENT_INFRASTRUCTURE_CICD` (missing-string CI check, layout overflow check)

Tasks:

- Create localization string framework.
- Localize core warnings into Hindi first.
- Add selected regional languages after review.
- Add large text testing.
- Add screen reader testing.
- Add warning comprehension study plan.

Subtasks:

- Add translation review workflow.
- Add string snapshot tests.
- Add missing-string CI check.
- Add UI layout checks for longer strings.

Tests and quality gates:

- No missing strings in supported locales.
- Warning text fits in UI.
- Accessibility checks pass.

Deliverables:

- Localization framework.
- Hindi warning pack.
- Accessibility report.

Exit criteria:

- Core warnings are understandable and accessible.

### Sprint 22: Cross-Platform Release Candidate

**Goal:** Stabilize builds and prevent regressions before broader beta.

**Agent Owner(s):** All Agents — each agent owns the release gate checklist for their platform. `AGENT_INFRASTRUCTURE_CICD` coordinates the cross-platform gate CI job. `AGENT_RULEPACK_DATA` owns pack signing and release. `AGENT_AI_ML` provides model evaluation report.

Tasks:

- Run full regression suite.
- Run golden corpus evaluation on all platforms.
- Run no-network privacy tests.
- Run dependency and license audit.
- Run security review.
- Run store policy review.
- Prepare release notes.
- Prepare support and feedback workflow.

Subtasks:

- Create release candidate build matrix.
- Validate pack updates across platforms.
- Validate rollback across platforms.
- Validate local history deletion.
- Validate override logging.
- Validate app-store listing claims.

Tests and quality gates:

- All critical tests pass.
- No critical CVEs.
- No GPL/AGPL client dependency.
- No production URL uploads.
- Performance targets met or exceptions approved.

Deliverables:

- Cross-platform release candidate.
- Release checklist.
- Security/privacy review report.

Exit criteria:

- Product is ready for public beta or staged app-store release.

---

## 8. Component-to-Sprint Mapping

The earlier backlog items are now mapped into the sprint plan. This section is retained as a traceability view, not as a separate backlog.

### 8.1 Core Engine Mapping

| Component | Primary Sprint | Notes |
|---|---|---|
| URL parser and canonicalizer | Sprint 1 | Implemented in `pg-url` |
| Public suffix/eTLD+1 handling | Sprint 1 | Part of `DomainInfo` and normalization |
| IDN/punycode groundwork | Sprint 1 | Parsing and normalized representation |
| Homograph detection signals | Sprint 2 | Feature extraction; deeper regional handling later |
| URL feature extraction | Sprint 2 | Implemented in `pg-features` |
| Rule engine | Sprint 3 | Implemented in `pg-rules` |
| Brand impersonation matching | Sprint 3 | Rule-backed brand/domain mismatch logic |
| User allow/block list policy | Sprint 3 and Sprint 4 | Matching hooks in Sprint 3; final precedence in Sprint 4 |
| Decision policy | Sprint 4 | Implemented in `pg-policy` |
| Explanation mapping | Sprint 4 | Implemented in `pg-explain` |
| Offline model adapter | Sprint 4 placeholder, later Sprint TBD | Trait and no-model implementation first |
| Benchmark suite | Sprints 1-4 | Parser, features, rules, full scan |
| Fuzz suite | Sprint 1 and Sprint 3 | Parser first, rule safety later |

### 8.2 Pack and Update Mapping

| Component | Primary Sprint | Notes |
|---|---|---|
| Rule source schema | Sprint 3 | JSON schema for local rules |
| Binary pack format | Sprint 3 candidate, Sprint 5 finalization | Rule compiler candidate first |
| Manifest schema | Sprint 5 | Signed update manifest |
| Signature verification | Sprint 5 | Ed25519 verification |
| Pack compiler | Sprint 3 prototype, Sprint 5 integration | Compiler produces signed/verified packs later |
| Pack staging | Sprint 5 | Safe activation path |
| Pack activation | Sprint 5 | Atomic activation |
| Rollback | Sprint 5 | Previous known-good pack |
| Compatibility checks | Sprint 5 | App/core/pack version compatibility |
| Dev pack import flow | Sprint 9 | Browser testing UI for local pack import |
| Release signing workflow | Sprint 22 | Final release hardening |

### 8.3 Browser Mapping

| Component | Primary Sprint | Notes |
|---|---|---|
| Manifest V3 scaffold | Sprint 7 | Browser service foundation |
| WASM loader | Sprint 7 | Loads shared core |
| Background scanner service | Sprint 7 | Service worker scan orchestration |
| Content script link extraction | Sprint 7 | URL extraction before UI |
| Navigation interception | Sprint 7 and Sprint 8 | Decision plumbing first, warning flow next |
| Warning page | Sprint 8 | Behavior-first warning page |
| Override flow | Sprint 8 | Deliberate confirmation and local log |
| Popup scanner | Sprint 9 | User-facing scanner |
| Settings page | Sprint 9 | Local controls |
| Local history | Sprint 9 | Retention and clearing |
| Allowlist/blocklist UI | Sprint 9 | User list management |
| DNR static/dynamic rules | Sprint 7 and Sprint 10 | Prototype early, harden before release |
| Store package | Sprint 10 | Store readiness |

### 8.4 Android Mapping

| Component | Primary Sprint | Notes |
|---|---|---|
| Kotlin/Compose scaffold | Sprint 11 | Android foundation |
| JNI/FFI integration | Sprint 11 | Shared core integration |
| Manual scanner | Sprint 11 and Sprint 13 | Service first, UI later |
| Share target | Sprint 12 | Platform service before UI |
| QR scanner | Sprint 12 and Sprint 13 | Service first, UI later |
| Notification listener | Sprint 12 | Permission-gated |
| Warning notification | Sprint 12 | Local warning behavior |
| Local history/settings | Sprint 11 and Sprint 13 | Storage first, UI later |
| Optional local VPN/DNS | Sprint 12 feasibility, Sprint TBD | Include only if approved |
| Permission education | Sprint 13 | User-facing permission UX |
| Play Store package | Sprint 14 | Beta candidate |

### 8.5 Desktop Mapping

| Component | Primary Sprint | Notes |
|---|---|---|
| Desktop scaffold | Sprint 15 | Tauri/native decision applied |
| Tray/menu service | Sprint 15 | Background control |
| Manual scanner | Sprint 15 and Sprint 17 | Service first, UI later |
| SQLite storage | Sprint 15 | Local data |
| Native messaging host | Sprint 16 | Browser bridge |
| Clipboard scanner | Sprint 16 | Explicit opt-in |
| Optional DNS/proxy | Sprint 16 feasibility, Sprint TBD | Include only if approved |
| Installer | Sprint 17 | Windows beta package |
| Signed updater | Sprint 15 and Sprint 17 | Prototype then UX/package |
| Windows beta package | Sprint 17 | Desktop MVP gate |

### 8.6 Licensing Mapping

| Component | Primary Sprint | Notes |
|---|---|---|
| Licensing service backend | Sprint 6.5 | REST API, database, payment stub |
| Licensing control portal UI | Sprint 6.5 | Admin web UI for viewing/revoking keys |
| Key generation and validation | Sprint 6.5 | UUID key generation, device binding, validation |
| Key regeneration | Sprint 6.5 | Email-based regeneration with limit enforcement |
| 30-day trial enforcement | Sprint 6.5 and Sprint 6.75 | Server-side expiry + local cache |
| In-app licensing client (`pg-license`) | Sprint 6.75 | Shared Rust crate for all platforms |
| Device fingerprinting | Sprint 6.75 | Stable device ID for binding |
| In-app activation screen | Sprint 6.75 per platform | UI for entering keys and seeing license state |
| In-app regeneration flow | Sprint 6.75 per platform | Email-based rekey inside the app |
| Payment integration | Sprint 6.5 and later | Razorpay/Stripe integration deferred to later sprint |

### 8.7 iOS Mapping

| Component | Primary Sprint | Notes |
|---|---|---|
| SwiftUI scanner app | Sprint 18 | iOS foundation |
| Core FFI integration | Sprint 18 | Shared core integration |
| Share extension | Sprint 19 | Platform-allowed link input |
| QR scanner | Sprint 19 | User-initiated scan |
| Safari extension/content blocker | Sprint 19 if approved | Platform feasibility decides scope |
| SMS/MMS filter | Sprint 19 if approved | Platform feasibility decides scope |
| Local history/settings | Sprint 18 and Sprint 19 | Storage first, UI later |
| App Store privacy labels | Sprint 19 and Sprint 22 | Must match behavior |
| App Store package | Sprint 22 | Release hardening |

---

## 9. Test Artifacts to Maintain

| Artifact | Owner | Purpose |
|---|---|---|
| `test-fixtures/urls/legitimate.jsonl` | QA + Security | Prevent false positive regression |
| `test-fixtures/urls/phishing.jsonl` | QA + Security | Prevent false negative regression |
| `test-fixtures/urls/malformed.jsonl` | Engineering | Parser robustness |
| `test-fixtures/urls/regional-india.jsonl` | Product + Security | Regional scam coverage |
| `test-fixtures/rules/sample-rules.json` | Engineering | Rule engine tests |
| `test-fixtures/packs/valid/` | Engineering | Pack load tests |
| `test-fixtures/packs/invalid/` | Security | Signature/corruption tests |
| `test-fixtures/ui/warnings.md` | Product + Design | Warning copy review |

---

## 10. Release Gates

### 10.1 Browser MVP Gate

Required:

- Chrome/Edge extension builds cleanly.
- Core golden corpus passes target thresholds.
- Browser E2E tests pass.
- Warning and override flows pass.
- Signed pack update flow works.
- No production URL uploads.
- No telemetry dependencies.
- License scan clean.
- Store permissions documented.

### 10.2 Android MVP Gate

Required:

- Manual scanner, share target, QR scanner, and notification scanner work.
- Notification scanning requires explicit permission.
- Raw notification text is not stored.
- Core golden corpus passes on Android.
- Battery and memory are acceptable.
- No production URL uploads.
- No telemetry dependencies.
- Play Store claims reviewed.

### 10.3 Desktop MVP Gate

Required:

- Windows installer works.
- Tray app starts reliably.
- Manual scanner works offline.
- Browser bridge works if included.
- Clipboard scanner is opt-in if included.
- Signed updates and rollback work.
- No telemetry dependencies.

### 10.4 iOS MVP Gate

Required:

- Manual scanner works.
- Share extension works.
- QR scanner works.
- Safari/SMS functionality included only if platform review allows.
- App Store claims reviewed.
- Privacy labels match implementation.
- No telemetry dependencies.

---

## 11. Team Roles

Suggested roles:

- Product Lead: requirements, prioritization, acceptance criteria.
- Engineering Lead: architecture execution, sprint delivery, code quality.
- Rust/Core Engineer: shared detection engine.
- Browser Engineer: extension implementation.
- Android Engineer: Android app and services.
- Desktop Engineer: tray app, native messaging, installer.
- iOS Engineer: iOS app and extensions.
- Security Engineer: threat model, pack signing, parser fuzzing, dependency review.
- QA Engineer: test plans, regression corpus, E2E testing.
- Designer/UX Writer: warning flows, permission copy, accessibility.
- Backend Engineer: licensing service API, control portal, payment integration, database schema, and deployment.

---

## 12. Open Decisions Before Sprint 1

1. Final repository name and product package identifiers.
2. Browser framework: plain TypeScript, WXT, or another Manifest V3 toolchain.
3. Desktop framework: Tauri or native UI.
4. Rust FFI strategy for Android and iOS.
5. Initial ML scope: rules-only first, classical model, or ONNX adapter in MVP.
6. Whether Android local VPN/DNS is included in Android MVP or deferred.
7. First regional corpus sources and review owners.
8. Public open-source license for the project.
9. Licensing service tech stack: Node.js/Express vs Python/FastAPI vs other.
10. Payment gateway provider: Razorpay (India-first), Stripe, or both.
11. Licensing pricing model and 30-day trial policy details.
12. Device fingerprint stability approach and privacy review.

---

## 13. Immediate Next Actions

1. Approve this implementation plan.
2. Start Sprint 0 by creating the solution shell.
3. Move documents into a `docs/` folder or update links if they temporarily remain at repo root.
4. Create placeholder crates, app folders, pack folders, model folders, CI scripts, and test-fixture folders.
5. Add CI with placeholder quality gates.
6. Create the initial test fixture schema and sample URL corpus.
7. Start Sprint 1 with `pg-url` only after Sprint 0 exit criteria are met.

---

## 14. Summary

This plan keeps development aligned with the BRD and TAD by building the core engine and test safety net before UI surfaces. The browser MVP is the first release target because it offers the strongest pre-click URL control. Android follows with scanner, share, QR, and notification protection. Desktop and iOS are added once core APIs, pack updates, and privacy guarantees are stable.

The most important engineering principle is simple: every new surface must reuse the same tested local detection core, and every sprint must strengthen the regression suite.
