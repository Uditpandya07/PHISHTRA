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

**Task → Agent:**

| Task ID | Owning Agent(s) |
|---|---|
| S5-T1 | `AGENT_CORE_ENGINE` |
| S5-T2 | `AGENT_CORE_ENGINE` |
| S5-T3 | `AGENT_CORE_ENGINE` · `AGENT_RULEPACK_DATA` (pack metadata schema coordination) |
| S5-T4 | `AGENT_CORE_ENGINE` |
| S5-T5 | `AGENT_CORE_ENGINE` |
| S5-T6 | `AGENT_CORE_ENGINE` |
| S5-T7 | `AGENT_CORE_ENGINE` |
| S5-T8 | `AGENT_RULEPACK_DATA` (dev signing key generation + test fixtures) |
| S5-T9 | `AGENT_RULEPACK_DATA` · `AGENT_CORE_ENGINE` |
| S5-T10 | `AGENT_RULEPACK_DATA` (provenance fields, corrupted/invalid pack fixtures) |

Tasks:

| Task ID | Task | Detailed Deliverables |
|---|---|---|
| S5-T1 | Implement `pg-update` crate | `crates/pg-update/src/lib.rs` with public API: `load_pack(path: &Path) -> Result<Pack, PackError>`, `verify_pack(pack: &Pack) -> Result<VerificationReport, PackError>`; `Pack` struct with metadata, rules, model bytes, signature, compatibility version; `PackError` enum for corruption, signature failure, version mismatch, incomplete data |
| S5-T2 | Define signed update manifest schema | `SignedManifest` struct containing manifest version, pack type (rule/model/policy/localization), author, created_at, target app version range, min_core_version, checksums (SHA-256 per resource), Ed25519 signature, signing key ID; JSON schema at `rulepacks/schemas/manifest.schema.json` |
| S5-T3 | Define pack metadata model | `PackMetadata` struct: pack_id (UUID), pack_type (enum: RulePack / ModelPack / PolicyPack / LocalizationPack), version (semver), author, description, compatibility range (min_app_version, max_app_version), min_core_semver, created_at, signature_algorithm (Ed25519), signing_key_fingerprint, provenance fields (source_repo, build_commit, reviewer) |
| S5-T4 | Implement Ed25519 signature verification | `verify_pack_signature(pack: &Pack, public_key: &[u8; 32]) -> Result<bool, PackError>`; constant-time comparison for signature bytes; reject on any verification failure; log verification outcome without exposing key material |
| S5-T5 | Implement pack staging | `stage_pack(source: &Path, stage_dir: &Path) -> Result<StagedPack, PackError>`; copy pack to staging directory; verify signature; validate compatibility; compute and compare checksums; return `StagedPack` handle ready for activation; atomic staging using temp directory followed by rename |
| S5-T6 | Implement pack activation | `activate_pack(staged: StagedPack, active_dir: &Path) -> Result<ActivePack, PackError>`; move staged pack to active directory; persist previous active pack as rollback candidate; update active pack registry file; log activation event with timestamp and pack ID |
| S5-T7 | Implement rollback | `rollback_pack(pack_type: PackType, active_dir: &Path) -> Result<ActivePack, PackError>`; restore previous known-good pack from rollback directory; validate the rollback pack signature before activation; revert active pack registry; log rollback event |
| S5-T8 | Implement compatibility version checks | `check_compatibility(pack: &Pack, app_version: &SemVer, core_version: &SemVer) -> Result<(), PackError>`; reject if app version outside pack's compatibility range; reject if core version below min_core_semver; clear error message for each rejection case |
| S5-T9 | Implement dev signing key workflow | Script under `rulepacks/compiler/generate-dev-keys.sh` (or `.ps1`) that generates Ed25519 key pair; outputs public key for CI verification and private key for local dev signing; stores keys outside the repo tree; documents key rotation and compromise procedures in `docs/core/PACK_SIGNING.md` |
| S5-T10 | Produce signed sample pack and fixtures | Build one valid signed sample pack at `test-fixtures/packs/valid/sample-rules.signed.pack`; build multiple invalid pack fixtures at `test-fixtures/packs/invalid/`: corrupted (bit-flipped bytes), wrong-signature (signed with different key), expired-timestamp, incompatible-version, truncated, and empty pack files; add manifest schema validation test fixtures |

Subtasks:

- Add module files: `crates/pg-update/src/lib.rs`, `manifest.rs`, `verification.rs`, `staging.rs`, `activation.rs`, `rollback.rs`, `compatibility.rs`, `errors.rs`.
- Add `ed25519-dalek` dependency to `pg-update` Cargo.toml (no network-capable HTTP client dependency in this crate).
- Add pack registry file format design doc in `docs/core/PACK_REGISTRY.md`.
- Add pack signing documentation in `docs/core/PACK_SIGNING.md`.
- Add provenance field definitions in `docs/core/PACK_PROVENANCE.md`.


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

**Task → Agent:**

| Task ID | Owning Agent(s) |
|---|---|
| S6-T1 | `AGENT_CORE_ENGINE` |
| S6-T2 | `AGENT_CORE_ENGINE` |
| S6-T3 | `AGENT_CORE_ENGINE` |
| S6-T4 | `AGENT_CORE_ENGINE` |
| S6-T5 | `AGENT_CORE_ENGINE` |
| S6-T6 | `AGENT_CORE_ENGINE` |
| S6-T7 | `AGENT_CORE_ENGINE` (API versioning contract) · `AGENT_INFRASTRUCTURE_CICD` (backward compat CI gate) |
| S6-T8 | `AGENT_CORE_ENGINE` |

Tasks:

| Task ID | Task | Detailed Deliverables |
|---|---|---|
| S6-T1 | Implement `pg-storage` crate storage interfaces | `StorageAdapter` trait with methods: `store_scan_result(result: &ScanResult) -> Result<(), StorageError>`, `get_scan_history(limit: u32, offset: u32) -> Result<Vec<ScanResult>, StorageError>`, `clear_history() -> Result<(), StorageError>`, `set_user_rule(rule: UserRule) -> Result<(), StorageError>`, `get_user_rules() -> Result<Vec<UserRule>, StorageError>`, `get_pack_metadata(pack_id: &str) -> Result<PackMetadata, StorageError>`; `UserRule` struct with domain/pattern, action (allow/block), created_at; `StorageError` enum for not-found, durability, serialization |
| S6-T2 | Define storage data models | `ScannerConfig` struct: max_input_length, record_duration, enable_rule_matching, enable_model_scoring, history_retention_days, max_history_entries; settings model (persisted key-value pairs), allowlist/blocklist model (list of user rules), scan history model (ScanResult + timestamp + input URL redacted), override log model (timestamp, original decision, override reason, expiry), pack metadata model (pack_id, version, activation_date, rollback_available) |
| S6-T3 | Implement in-memory storage adapter | `InMemoryStorage` that implements `StorageAdapter` using `HashMap` and `Vec` backing stores; supports all storage operations in memory for unit-test use; provides `reset()` for test isolation |
| S6-T4 | Implement diagnostics export with redaction | `export_diagnostics() -> Result<DiagnosticsReport, StorageError>`; `DiagnosticsReport` struct with scanner_config, rule_pack_versions, scan_count (numeric only), last_scan_timestamp, error_log (redacted), storage_usage_bytes; raw URLs must be replaced with `[REDACTED]` in all export output; user rules must be exported without allowing reverse-engineering of user's blocklist |
| S6-T5 | Stabilize `pg-core` public API for platform consumers | Audit `pg-core` public surface: freeze `scan_url()` signature, freeze `ScanResult` fields, freeze `ScannerConfig` fields, freeze error types; add `pub use` re-exports for all platform-facing types (`RiskDecision`, `RiskLevel`, `RiskAction`, `ScanResult`, `ScannerConfig`, `ScanError`); remove any `pub` items that are internal-only; add deprecation attribute path for future changes |
| S6-T6 | Implement WASM export surface | Add `wasm-pack` build config to `pg-core` or create `pg-ffi/src/wasm.rs`; export `scan_url_wasm(input: &str, context: u8) -> JsValue` that returns serialized `ScanResult` JSON; export `init_panic_hook()` for WASM debugging; add `wasm-bindgen` dependency behind feature flag; add WASM build CI job |
| S6-T7 | Implement native FFI shape (design + header) | Define C ABI in `pg-ffi/src/ffi.rs`: `pg_scan_url(input: *const c_char, context: u8) -> *mut c_char` returning JSON string; `pg_free_string(ptr: *mut c_char)` for memory cleanup; `pg_version() -> *mut c_char` returning semver; produce `pg_ffi.h` C header file using `cbindgen`; document FFI memory ownership rules |
| S6-T8 | Add API versioning and backward compatibility tests | Define `PG_CORE_API_VERSION` constant (semver); add integration-level test that tests the full scan pipeline against a known corpus and verifies `ScanResult` field names and types match expected schema; add CI gate that flags any breaking change to public API |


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

**Task → Agent:**

| Task ID | Owning Agent(s) |
|---|---|
| S7-T1 | `AGENT_BROWSER_EXTENSION` |
| S7-T2 | `AGENT_BROWSER_EXTENSION` |
| S7-T3 | `AGENT_BROWSER_EXTENSION` |
| S7-T4 | `AGENT_BROWSER_EXTENSION` |
| S7-T5 | `AGENT_BROWSER_EXTENSION` |
| S7-T6 | `AGENT_BROWSER_EXTENSION` |
| S7-T7 | `AGENT_BROWSER_EXTENSION` |
| S7-T8 | `AGENT_BROWSER_EXTENSION` · `AGENT_INFRASTRUCTURE_CICD` |

Tasks:

| Task ID | Task | Detailed Deliverables |
|---|---|---|
| S7-T1 | Scaffold Chrome/Edge Manifest V3 extension | `apps/browser-extension/manifest.json` with Manifest V3, `background.service_worker`, `content_scripts`, `host_permissions` (`<all_urls>` or navigation API), `storage` permission, `action` popup placeholder; TypeScript `tsconfig.json`; npm `package.json` with build scripts for dev and prod |
| S7-T2 | Add TypeScript build pipeline | Webpack or esbuild config that compiles `src/background/`, `src/content/`, `src/popup/`, `src/warning/`, `src/settings/`; outputs to `dist/` directory; source maps in dev; minified output in prod; lint and type-check scripts |
| S7-T3 | Load WASM detection core | WASM module loaded in background service worker: `await WebAssembly.instantiateStreaming()` or fetch + instantiate fallback; expose `scan_url(input: string, context: number) -> ScanResult` wrapper; handle WASM load failure with graceful degradation message |
| S7-T4 | Load signed sample packs from extension storage | On extension install/update, fetch signed pack from bundled assets or local storage; verify signature in WASM (call `pg-update` verify function via WASM); store verified pack in `chrome.storage.local`; log pack version and activation status |
| S7-T5 | Implement background service worker scanner service | `ScannerService` class with: `scanUrl(url, context) -> Promise<ScanResult>`, `loadPack(packData) -> Promise<void>`, `getHistory() -> ScanResult[]`, `clearHistory()`, `getConfig() -> ScannerConfig`, `updateConfig(config) -> void`; persist scan history in `chrome.storage.local`; listen for tab update events |
| S7-T6 | Implement content-script URL extraction service | Content script injected on all pages: extract `document.URL`, all `<a>` href attributes, all `window.location` changes; send extracted URLs to background service worker via `chrome.runtime.sendMessage`; debounce rapid URL events; respect user's opt-out for URL extraction |
| S7-T7 | Implement navigation interception decision flow | Before tab navigates to a URL, call background scanner → if risk >= medium, intercept navigation and show warning page (delegate to Sprint 8 for warning UI); if risk is safe/low, allow navigation; if WASM unavailable, allow with passive notice |
| S7-T8 | Add privacy no-network test harness | E2E test that installs the extension, captures all network requests via `chrome.webRequest` or puppeteer CDN session, triggers scan of 10 URLs, and asserts zero external network requests were made; produce test report with all captured URLs |


Subtasks:

- Add Chrome and Edge-specific manifest differences (Edge uses `__MSG_` for localization, Chrome uses `_locales/`).
- Add WASM binary optimization: compress WASM module with brotli for distribution, lazy-load on service worker start.
- Add storage migration strategy for future schema changes in `chrome.storage.local`.
- Add tab-scoped scan deduplication: avoid re-scanning the same URL within 30 seconds.
- Add error fallback: if WASM load fails, extension shows "Scanner unavailable" passive notice without crashing.
- Add debug logging mode toggled via extension settings for development builds.

Tests and quality gates:

- Unit tests for `ScannerService` message handling (mock chrome API).
- Unit tests for content script URL extraction and deduplication.
- Unit tests for navigation interception decision logic.
- Integration test: extension loads WASM successfully on install.
- Integration test: signed pack loads and verifies correctly.
- Integration test: content script sends URLs to background service worker.
- Privacy no-network test: triggers 10 URL scans and asserts zero external network connections.
- WASM load failure test: simulate failed WASM instantiation and verify graceful degradation message.

Deliverables:

- Chrome/Edge Manifest V3 extension scaffold with TypeScript build pipeline.
- Background service worker with WASM detection core loaded.
- Content script for URL extraction from all web pages.
- Navigation interception decision flow.
- Privacy no-network test harness for CI.

Exit criteria:

- Extension installs and loads WASM core without errors.
- Content script extracts URLs from example.com page and sends them to background service worker.
- Navigation to a medium/high risk URL can be intercepted (UI comes in Sprint 8).
- Zero network requests made during scan in production build.



### Sprint 8: Browser Warning Flow and Override Mechanics

**Goal:** Implement behavior-first warning and override flow.

**Agent Owner(s):** `AGENT_BROWSER_EXTENSION` (all tasks)

**Task → Agent:**

| Task ID | Owning Agent(s) |
|---|---|
| S8-T1 | `AGENT_BROWSER_EXTENSION` |
| S8-T2 | `AGENT_BROWSER_EXTENSION` |
| S8-T3 | `AGENT_BROWSER_EXTENSION` |
| S8-T4 | `AGENT_BROWSER_EXTENSION` |
| S8-T5 | `AGENT_BROWSER_EXTENSION` |
| S8-T6 | `AGENT_BROWSER_EXTENSION` |
| S8-T7 | `AGENT_BROWSER_EXTENSION` |
| S8-T8 | `AGENT_BROWSER_EXTENSION` |

Tasks:

| Task ID | Task | Detailed Deliverables |
|---|---|---|
| S8-T1 | Implement warning page route | HTML page at `apps/browser-extension/src/warning/warning.html` with locked-down CSP; displayed when navigation is intercepted; shows risk level (medium/high/critical), reason summary, domain display (redacted/truncated for safety), and action buttons (go back vs. continue with override) |
| S8-T2 | Implement risk decision handoff from background service | Background service worker sends `RiskDecision` to warning page via `chrome.runtime.sendMessage`; warning page renders risk level, matched signals, and explanation string; pass navigation target URL and tab ID for redirect on override |
| S8-T3 | Implement medium-risk continue flow | For medium-risk decisions, show warning with "Continue anyway" option in a single-step confirmation; no timeout requirement; log the override decision locally |
| S8-T4 | Implement high/critical block by default | For high/critical risk, navigation is blocked by default; warning page shows "Dangerous URL blocked" heading; override requires deliberate multi-step confirmation (type "continue" or hold checkbox + confirm); 5-second cooldown before override is available |
| S8-T5 | Implement deliberate override confirmation | For high/critical: user must check "I understand the risks" checkbox, wait 5 seconds, then click "Continue anyway"; override token is single-use and expires after 30 seconds; on expiry, user must repeat the confirmation flow |
| S8-T6 | Implement local override log | Each override is logged to `chrome.storage.local` with: timestamp, original URL (hashed for privacy), risk level, matched signals, override reason (user-provided optional text), token expiry; log viewable in settings page (Sprint 9) |
| S8-T7 | Implement local allow/block actions | Warning page includes "Always allow this domain" and "Always block this domain" buttons; allow action adds domain to user allowlist; block action adds to user blocklist; blocklist entries have higher precedence than allowlist |
| S8-T8 | Add warning state machine and tests | Finite state machine: `intercepted -> warning_shown -> [override_confirmation -> overridden -> navigated] \| [go_back -> safe_return] \| [timeout -> return_to_safety]`; unit tests for each state transition; E2E tests for safe/medium/high/override flows |


Subtasks:

- Add URL display safety rules: truncate long URLs (max 120 chars shown), redact query parameters with sensitive values (password, token, secret, otp, key), show only registrable domain + first subdomain for clarity.
- Add override token expiry handling: token expires after 30 seconds, show countdown timer on warning page, auto-return to safe state on expiry.
- Add keyboard shortcuts: ESC to go back, Enter/Space to confirm override, Tab to cycle through buttons.
- Add warning page CSP: locked-down Content Security Policy that blocks inline scripts, external images, and iframe embeds on the warning page.
- Add test fixtures for different risk levels and matched signal combinations to verify warning page rendering.

Tests and quality gates:

- Unit tests for warning state machine: each state transition tested (intercepted -> warning_shown -> override_confirmation -> overridden -> navigated, warning_shown -> go_back -> safe_return, warning_shown -> timeout -> return_to_safety).
- Unit tests for override token generation, validation, and expiry.
- Unit tests for local allow/block actions and their effect on subsequent scans.
- E2E test: safe URL passes through without warning.
- E2E test: medium-risk URL shows warning and user can continue with single click.
- E2E test: high-risk URL blocks navigation, override requires multi-step confirmation.
- E2E test: override token expires, user must repeat confirmation flow.
- E2E test: user clicks "Always allow this domain" and subsequent scan of same domain is allowed.
- E2E test: user clicks "Always block this domain" and subsequent scan of same domain is blocked.
- E2E test: blocked domain overrides allowed domain (blocklist has higher precedence).
- Override is logged locally with hashed URL and timestamp.

Deliverables:

- Warning page HTML with locked-down CSP and risk-level-appropriate UI.
- Medium-risk continue flow with single-step confirmation.
- High/critical block flow with deliberate multi-step override (checkbox + 5s cooldown).
- Override token system with 30-second expiry and countdown.
- Local override log with hashed URL, risk level, and timestamp.
- Local allow/block actions integrated with user list storage.
- Warning state machine with unit tests for all transitions.

Exit criteria:

- Warning page displays correctly for medium, high, and critical risk levels.
- Medium-risk user can continue with single confirmation click.
- High/critical user must complete deliberate override flow before navigation proceeds.
- Override token expires after 30 seconds and user must re-confirm.
- Allow/block actions persist and affect future scans.
- All state machine transitions are covered by unit tests.
- Override is logged locally with privacy-preserving URL hashing.



### Sprint 9: Browser Settings, Popup Scanner, and Local History

**Goal:** Add the remaining browser MVP product surfaces.

**Agent Owner(s):** `AGENT_BROWSER_EXTENSION` (all tasks)

**Task → Agent:**

| Task ID | Owning Agent(s) |
|---|---|
| S9-T1 | `AGENT_BROWSER_EXTENSION` |
| S9-T2 | `AGENT_BROWSER_EXTENSION` |
| S9-T3 | `AGENT_BROWSER_EXTENSION` |
| S9-T4 | `AGENT_BROWSER_EXTENSION` |
| S9-T5 | `AGENT_BROWSER_EXTENSION` |
| S9-T6 | `AGENT_BROWSER_EXTENSION` |
| S9-T7 | `AGENT_BROWSER_EXTENSION` |
| S9-T8 | `AGENT_BROWSER_EXTENSION` |

Tasks:

| Task ID | Task | Detailed Deliverables |
|---|---|---|
| S9-T1 | Implement popup URL scanner | `apps/browser-extension/src/popup/popup.html` with text input for manual URL entry; "Scan" button triggers background scan via `chrome.runtime.sendMessage`; result display showing risk level (color-coded), matched signals, explanation text, and action buttons (allow/block domain); loading spinner during scan; error state for invalid input |
| S9-T2 | Implement settings page | `apps/browser-extension/src/settings/settings.html` with toggle switches for: enable/disable scanner, record history, enable notifications, enable content script URL extraction; slider for history retention days (1-90); dropdown for max history entries; "Clear all history" button with confirmation dialog; link to privacy policy |
| S9-T3 | Implement allowlist/blocklist management | Settings section showing two lists: allowed domains and blocked domains; each entry shows domain, date added, and a "Remove" button; "Add domain" text input with validation; allowlist entries show green badge; blocklist entries show red badge; blocklist entries include warning text about precedence |
| S9-T4 | Implement scan history view | Settings section with paginated list of recent scans: URL (truncated/redacted), risk level badge, timestamp, matched signals summary; click to expand details (full explanation, matched rules, scan duration); "Clear all" button with confirmation; empty state message when no history |
| S9-T5 | Implement history retention controls | Automatic cleanup: on extension startup and after each scan, remove entries older than `history_retention_days` setting; if `max_history_entries` exceeded, remove oldest entries first; retention runs in background service worker; log number of purged entries for diagnostics |
| S9-T6 | Implement update-pack import/activation UI for local testing | Dev-only settings section: "Import Rule Pack" button opens file picker for `.signed.pack` files; displays pack metadata (name, version, author, created_at) before activation; "Activate" button triggers pack verification and activation via WASM; shows success/failure message with error details |
| S9-T7 | Add accessibility labels and keyboard navigation | All interactive elements have `aria-label` or `title` attributes; focus order follows visual layout; keyboard shortcuts: Enter/Space to toggle, Tab to navigate, Escape to close modals; screen reader announcements for risk level changes; large text mode support via CSS media query |
| S9-T8 | Add empty/error states and E2E tests | Empty state illustrations/text for: no history, empty allowlist, empty blocklist; error states for: scan failure, pack import failure, storage full; unit tests for all settings state transitions; E2E tests: popup scan returns decision, clear history removes records, disabled history records no new scans |


Subtasks:

- Add popup URL validation: reject non-http/https schemes, check URL length < 2048 chars before scanning, show inline validation error message.
- Add keyboard navigation for popup: Enter to submit, Escape to close, Tab to cycle through focusable elements.
- Add settings persistence validation: verify all toggle states survive extension restart and browser restart.
- Add history empty state: illustration and message "No scans yet. Scan a URL to see your history here."
- Add allowlist/blocklist empty states: "No allowed domains" / "No blocked domains" with explanation text.
- Add history retention edge cases: ensure cleanup runs correctly when retention is set to 1 day (clean hourly), when max entries is 10 (keep 10 most recent), and when both settings change simultaneously.

Tests and quality gates:

- Unit tests for settings state transitions: enable/disable scanner, toggle history, toggle content script, change retention days.
- Unit tests for history retention cleanup logic: entries older than retention days are removed, oldest entries removed when max exceeded.
- Unit tests for allowlist/blocklist: add domain, remove domain, validate domain format, deduplicate entries.
- Unit tests for popup scan flow: valid URL returns decision, invalid URL shows error, empty input shows prompt.
- E2E test: popup scan returns correct risk decision for known safe URL.
- E2E test: popup scan returns correct risk decision for known phishing URL.
- E2E test: clear history removes all records from display and storage.
- E2E test: disabled history records no new scans (history list remains empty after scan).
- E2E test: allowlist prevents warning on previously blocked domain.
- E2E test: blocklist triggers warning even for normally safe URL.
- E2E test: pack import UI loads, validates, and activates a signed test pack.
- E2E test: accessibility labels present on all interactive elements in popup and settings.

Deliverables:

- Popup URL scanner with text input, scan button, and result display (risk level, matched signals, explanation, allow/block actions).
- Settings page with toggles for scanner, history, notifications, content script extraction; slider for retention days; dropdown for max entries.
- Allowlist/blocklist management with add/remove domain, green/red badges, precedence documentation.
- Scan history view with paginated list, expandable details, clear all button.
- History retention controls with automatic cleanup on startup and after each scan.
- Update-pack import/activation UI with pack metadata display and verification status.
- Accessibility labels and keyboard navigation for all UI elements.
- Empty and error states for history, allowlist, blocklist, and scan failure.

Exit criteria:

- User can scan a URL from the popup and see a complete result with risk level, explanation, and action buttons.
- User can configure all settings and settings persist across browser restarts.
- User can manage allowlist and blocklist, and these affect scan decisions.
- User can view and clear scan history, and retention controls work correctly.
- Test pack import/activation works for development workflows.
- All UI elements are accessible via keyboard and screen reader.



### Sprint 10: Browser UI Polish, Accessibility, and Store Readiness

**Goal:** Move browser MVP from functional to release candidate.

**Agent Owner(s):** `AGENT_BROWSER_EXTENSION` (lead - UI polish, accessibility, store assets, release build) . `AGENT_INFRASTRUCTURE_CICD` (production no-network test, no-telemetry check, package size gate)

**Task -> Agent:**

| Task ID | Owning Agent(s) |
|---|---|
| S10-T1 | `AGENT_BROWSER_EXTENSION` |
| S10-T2 | `AGENT_BROWSER_EXTENSION` |
| S10-T3 | `AGENT_BROWSER_EXTENSION` |
| S10-T4 | `AGENT_BROWSER_EXTENSION` |
| S10-T5 | `AGENT_BROWSER_EXTENSION` |
| S10-T6 | `AGENT_BROWSER_EXTENSION` . `AGENT_INFRASTRUCTURE_CICD` |
| S10-T7 | `AGENT_BROWSER_EXTENSION` |
| S10-T8 | `AGENT_BROWSER_EXTENSION` . `AGENT_INFRASTRUCTURE_CICD` |

Tasks:

| Task ID | Task | Detailed Deliverables |
|---|---|---|
| S10-T1 | Polish warning page visual design | Warning page with animated shield icon (green/yellow/red based on risk level), gradient background matching risk severity, centered card layout with shadow, responsive design for all window sizes, favicon update to show warning state in browser tab |
| S10-T2 | Polish popup and settings UI | Popup: rounded corners, smooth transitions between idle/loading/result states, hover effects on buttons, consistent spacing and typography, brand colors applied throughout; Settings: section headers with icons, collapsible sections, smooth toggle animations, consistent with Chrome/Edge design language |
| S10-T3 | Add accessibility pass | Verify WCAG AA contrast ratio (4.5:1 for normal text, 3:1 for large text) on all color combinations; add aria-live regions for dynamic content changes (risk level updates, scan results); add role="alert" for warning messages; test with ChromeVox screen reader; ensure all interactive elements are keyboard-focusable; add skip-to-content link on warning page |
| S10-T4 | Add onboarding/privacy screens | First-install experience: welcome screen explaining product (offline-first, no data collection), permission explanation screen (storage for history, host permissions for URL scanning), feature tour (popup scanner, automatic protection, settings), privacy policy link; screens shown only on first install or after update with new permissions |
| S10-T5 | Implement local crash/diagnostics infrastructure | Catch unhandled exceptions and Promise rejections in service worker and content script; store last 10 crash reports in chrome.storage.local with redacted context (extension version, browser version, timestamp, no URLs); Settings page has "Export Diagnostics" button that produces a JSON file with redacted info; user-controlled opt-in only; no automatic crash reporting |
| S10-T6 | Add store assets and descriptions | Chrome Web Store: 128x128 icon, 440x280 promo tile, 6 screenshots (popup scan, warning page, settings, history, allowlist, onboarding), detailed description covering features, permissions explanation, privacy policy URL; Edge Add-ons: equivalent assets; verify all assets meet store size/format requirements |
| S10-T7 | Add extension permissions review and package size optimization | Audit all manifest permissions against actual usage: remove unused permissions, add optional_permissions where possible; minimize package size: remove dev-only files from dist, compress WASM binary, tree-shake JavaScript, optimize SVGs, enable brotli for distribution; target < 2MB packaged size |
| S10-T8 | Add release build process | Production build script: npm run build:prod that runs type-check, lint, tests, WASM build, pack assets, version bump from git tag, output signed .zip; CI job that runs on release branch: builds, tests, packages, and uploads to store channels |

Subtasks:

- Verify WCAG AA contrast for all text and background color combinations on warning page, popup, and settings using automated tool + manual review.
- Review warning copy for non-technical users at 8th-grade reading level with UX writer.
- Remove all development-only console.log statements, debug flags, and mock data from production build.
- Add production privacy no-network test as CI gate: Puppeteer test loads extension, scans 50 URLs, captures all network requests via page.on('request'), asserts zero external HTTP requests.
- Document each Chrome API permission in store copy with clear explanation of why the extension needs it.
- Create release checklist document docs/RELEASE_CHECKLIST.md covering all browser MVP exit criteria.

Tests and quality gates:

- Full browser E2E suite passes: safe URL pass-through, medium warning with continue, high block with override, allowlist override, blocklist enforcement, popup scan, settings persistence, history retention and clearing.
- Accessibility checks pass: WCAG AA contrast verified with axe DevTools, keyboard navigation covers all UI elements, screen reader announces risk level changes.
- No production network calls detected: verified by privacy test that scans 50 URLs and asserts zero outbound HTTP connections (except licensing service validation).
- Detection benchmarks meet target: p95 scan latency < 50ms on mid-range desktop, WASM cold load time < 500ms.
- Golden corpus evaluation passes thresholds: false positive rate < 1% on legitimate corpus, false negative rate < 3% on phishing corpus.
- Packaged extension size < 2MB.

Deliverables:

- Chrome/Edge release candidate with polished UI, WCAG AA accessibility, onboarding flow, and crash diagnostics.
- Store submission package: extension .zip, all required store assets (icon, promo tile, screenshots, description), privacy policy document.
- Release notes document covering what's new in this build, known issues, and upgrade instructions for beta testers.

Exit criteria:

- Browser MVP extension is fully polished, accessibility-checked, privacy-verified, and ready for Chrome Web Store submission or controlled beta distribution.
- All store materials are prepared and reviewed.
---

## Phase 3: Android MVP Services Before UI

### Sprint 11: Android Project Scaffold and Core Integration

**Goal:** Build Android foundation and Rust core integration.

**Agent Owner(s):** `AGENT_ANDROID` (all tasks - app scaffold, JNI bridge, storage adapter, manual scanner service)

**Task -> Agent:**

| Task ID | Owning Agent(s) |
|---|---|
| S11-T1 | `AGENT_ANDROID` |
| S11-T2 | `AGENT_ANDROID` |
| S11-T3 | `AGENT_ANDROID` |
| S11-T4 | `AGENT_ANDROID` |
| S11-T5 | `AGENT_ANDROID` |
| S11-T6 | `AGENT_ANDROID` |

Tasks:

| Task ID | Task | Detailed Deliverables |
|---|---|---|
| S11-T1 | Scaffold Android app with Kotlin and Compose | Android project under `apps/android/` with Gradle (Kotlin DSL), Compose enabled, min SDK 26, target SDK 34; navigation component with bottom nav bar (Scanner, History, Settings tabs); Material 3 theme with dynamic color support; Hilt dependency injection setup; LeakCanary for debug memory leak detection |
| S11-T2 | Integrate Rust core through JNI | Build Rust core (pg-core, pg-url, pg-features, pg-rules, pg-policy, pg-explain, pg-update) as shared library (.so) for Android ABIs: arm64-v8a, armeabi-v7a, x86_64 (emulator); use cargo-ndk for cross-compilation; create RustBridge.kt Kotlin object with external fun declarations: scanUrl(input: String, context: Byte): String, loadPack(path: String): Boolean, getVersion(): String, freeString(ptr: Long) |
| S11-T3 | Add local storage layer | Room database with DAOs: ScanHistoryDao (insert, query paged, delete older than, clear all), UserRuleDao (insert, query all, delete by domain), ScannerConfigDao (upsert, query); StorageAdapter implementation using Room; database migration support for schema changes; WAL mode for performance |
| S11-T4 | Add settings and permission state models | ScannerConfig data class with fields: scannerEnabled, historyEnabled, historyRetentionDays, maxHistoryEntries, notificationScannerEnabled, qrScannerDefault, themeMode (system/light/dark); PermissionState sealed class for each runtime permission; persisted via DataStore Preferences |
| S11-T5 | Implement manual URL scanner service | ScannerService class that runs scan on Dispatchers.Default: validates input, calls RustBridge.scanUrl(), deserializes JSON result to ScanResult data class, stores result in Room, returns result to caller; error handling for invalid URL, scan timeout, JNI crash; coroutine-based with structured concurrency |
| S11-T6 | Add build flavors for debug/release and no-network production check | Gradle build flavors: debug (debuggable, LeakCanary, strict mode), release (minified, proguard, no debuggable); CI check: search release dependency tree for telemetry/analytics/crash-reporting SDKs (Firebase, Sentry, Crashlytics, Mixpanel, Amplitude); fail build if any found |

Subtasks:

- Add cargo-ndk build script to Gradle that cross-compiles Rust libraries for all Android ABIs before APK assembly.
- Add JNI smoke test: call RustBridge.scanUrl("https://example.com", 0) on emulator and verify non-null result.
- Add scanner service unit test with mocked JNI bridge returning known results.
- Add local signed pack loading: copy .signed.pack from assets to app data directory on first launch.
- Ensure no telemetry SDKs (Firebase Analytics, Crashlytics, Sentry, etc.) appear in release dependency tree.

Tests and quality gates:

- Android unit tests pass: ViewModel tests, Repository tests, Room DAO tests (with in-memory database).
- Rust core scan works on Android emulator (x86_64) and physical device (arm64-v8a).
- JNI bridge handles null/empty/malformed input without crashing the JVM.
- Release build has no telemetry, analytics, crash-reporting, ad attribution, or external URL-scoring SDKs in dependency tree.
- Scanner service processes 100 URLs in under 5 seconds on mid-range emulator.

Deliverables:

- Android app scaffold with Compose, navigation, Hilt, Material 3.
- RustCore JNI bridge for arm64-v8a, armeabi-v7a, x86_64.
- Room database with scan history, user rules, and config DAOs.
- Manual scanner service with coroutine-based async scanning.
- Debug/release build flavors with no-telemetry CI validation.

Exit criteria:

- Android app can scan a URL through shared Rust core and display the result in a debug Compose view.
- Scanner service persists results to Room and handles all error cases.
- No prohibited SDKs in release build dependency tree.
### Sprint 12: Android Platform Services

**Goal:** Build Android link input services before final UI.

**Agent Owner(s):** `AGENT_ANDROID` (all tasks - share target, QR scanner, notification listener, VPN/DNS feasibility)

**Task -> Agent:**

| Task ID | Owning Agent(s) |
|---|---|
| S12-T1 | `AGENT_ANDROID` |
| S12-T2 | `AGENT_ANDROID` |
| S12-T3 | `AGENT_ANDROID` |
| S12-T4 | `AGENT_ANDROID` |
| S12-T5 | `AGENT_ANDROID` |
| S12-T6 | `AGENT_ANDROID` |
| S12-T7 | `AGENT_ANDROID` |

Tasks:

| Task ID | Task | Detailed Deliverables |
|---|---|---|
| S12-T1 | Implement share-target scanner | Android intent filter in AndroidManifest.xml for ACTION_SEND with text/plain MIME type; ShareActivity that receives shared text, validates it contains a URL, calls ScannerService.scanUrl(), displays result in a bottom sheet with risk level badge and explanation |
| S12-T2 | Implement QR scanner service | CameraX-based QR scanner using ML Kit Barcode Scanning (offline model); QrScannerActivity with viewfinder overlay; extracted URL text passed to ScannerService.scanUrl(); result displayed with risk badge; torch/flashlight toggle for low-light scanning |
| S12-T3 | Implement notification listener service | NotificationListenerService bound in manifest; on notification posted, extract text content from title and body; detect URLs using regex/pattern matching; pass detected URLs through scanner; if risk >= medium, post a local warning notification with override action |
| S12-T4 | Implement notification URL extraction | URL detection logic: extract URLs from notification title and body text using URI regex; deduplicate same URL from multiple notifications; respect per-app notification opt-out list; handle edge cases: no URL found, malformed text, non-URL content |
| S12-T5 | Implement warning notification behavior | For medium/high/critical scan results from notification listener, post Android notification with: title (risk level + domain), body (explanation summary), action button to open warning detail screen, action button to allow domain; notification priority matches risk level |
| S12-T6 | Add permission education flow logic | For notification listener: show rationale dialog explaining why notification access is needed and how data is used; link to system Settings for enabling the permission; detect permission revocation and disable notification scanner; for QR scanner: camera permission rationale with illustration |
| S12-T7 | Research and prototype optional local VPN/DNS blocking | Feasibility study document: Android VPN API requirements, always-on VPN restrictions, split-tunneling for non-browser apps, DNS-over-HTTP local blocking feasibility, battery impact of local VPN service, user permission friction; produce decision recommendation (include/defer/exclude) for Android MVP |

Subtasks:

- Add notification text redaction rules: notification content is scanned but never stored or logged.
- Add QR URL extraction unit tests with known QR code images.
- Add notification extraction unit tests with sample notification payloads.
- Add service lifecycle tests: verify services restart after process kill.
- Document VPN/DNS feasibility decision in docs/PLATFORM_DECISIONS.md.

Tests and quality gates:

- Notification scanning only triggers after user explicitly grants notification listener permission.
- Raw notification content is never stored in database, logs, or shared preferences.
- Share-target scanner works in airplane mode (offline).
- QR scanner returns correct risk decisions and works in low-light conditions.
- Notification listener does not scan URLs from the app's own notifications (infinite loop prevention).

Deliverables:

- Android share target scanner with result bottom sheet.
- Android QR scanner with camera preview, torch, gallery import.
- Android notification listener with URL extraction and warning notifications.
- Permission education flow for notification access and camera.
- VPN/DNS feasibility research document with recommendation.

Exit criteria:

- Android core platform services work with debug UI: share target returns scan result, QR scanner decodes and scans, notification listener extracts URLs and posts warnings.
- Notification scanning is gated behind explicit user permission.
### Sprint 13: Android UI and Permission UX

**Goal:** Build Android user-facing flows.

**Agent Owner(s):** `AGENT_ANDROID` (all tasks - Compose UI screens, permission onboarding, accessibility)

**Task -> Agent:**

| Task ID | Owning Agent(s) |
|---|---|
| S13-T1 | `AGENT_ANDROID` |
| S13-T2 | `AGENT_ANDROID` |
| S13-T3 | `AGENT_ANDROID` |
| S13-T4 | `AGENT_ANDROID` |
| S13-T5 | `AGENT_ANDROID` |
| S13-T6 | `AGENT_ANDROID` |
| S13-T7 | `AGENT_ANDROID` |
| S13-T8 | `AGENT_ANDROID` |

Tasks:

| Task ID | Task | Detailed Deliverables |
|---|---|---|
| S13-T1 | Implement scanner screen | Compose screen with: text input field for URL (with paste detection), Scan FAB button, scan history list below input; loading state with circular progress indicator; result card slides in from bottom showing risk level (color-coded badge), matched signals count, explanation summary; action buttons: View Details, Allow Domain, Block Domain |
| S13-T2 | Implement result/warning screen | Full-screen warning for medium/high/critical results: animated shield icon (green/yellow/red), risk level text (SAFE / WARNING / DANGEROUS), domain display (redacted/truncated), explanation list with bullet points, matched signals breakdown; action buttons: Go Back (safe return), Continue Anyway (override for medium/high), Allow Domain, Block Domain |
| S13-T3 | Implement share result screen | Bottom sheet shown after share-target scan; shows same risk result format as scanner screen; compact layout for share context; action to open full result/warning screen; close button to dismiss |
| S13-T4 | Implement QR scan result flow | After QR scan, show result overlay on camera preview: green border + safe icon, or red border + warning icon; tap result overlay to open full result/warning screen; option to scan another QR without leaving the activity |
| S13-T5 | Implement notification permission onboarding | Compose screen shown on first notification scanner activation: illustration explaining notification scanning, bullet points about privacy (no content stored, no network sent), Enable button (opens system Settings), Maybe Later button |
| S13-T6 | Implement settings and history screens | Settings: Compose screen with toggle switches (scanner enabled, history enabled, notification scanner, QR scanner default), dropdowns (history retention days, max entries), Clear All History button with confirmation dialog; History: LazyColumn of scan results with pull-to-refresh, swipe-to-delete, pagination |
| S13-T7 | Implement allowlist/blocklist UI | Two-tab layout: Allowed Domains / Blocked Domains; each tab shows LazyColumn with domain, date added, Remove icon button; Add Domain button with dialog input; allowlist entries show green shield icon; blocklist entries show red block icon with warning text |
| S13-T8 | Add accessibility and large-text support | Content descriptions for all icons and buttons; focus order follows visual layout; minimum touch target 48dp; text scaling support (sp units); dark theme support; screen reader announcements for risk level changes; test with TalkBack on physical device |

Subtasks:

- Add copy explaining local-only scanning in scanner screen and settings.
- Add permission copy specific to notification access: describe exactly what is read and what is not stored.
- Add warning override UI: confirmation dialog with "I understand the risks" text for high/critical overrides.
- Add clear history with confirmation dialog.
- Add disable history control that stops all history recording immediately.

Tests and quality gates:

- Compose UI tests for scanner screen (input validation, scan trigger, result display).
- Compose UI tests for settings screen (toggle persistence, clear history).
- Permission flow tests: grant, deny, revoke scenarios for notification and camera.
- Accessibility checks pass: TalkBack can navigate all screens, all controls have content descriptions.
- Manual device test on at least 3 Android versions (Android 10, 12, 14) and 2 screen sizes.

Deliverables:

- Android MVP UI with scanner, result/warning, share result, QR result, and settings screens.
- Android local history, allowlist, blocklist management.
- Android warning and override flows with permission onboarding.

Exit criteria:

- Android MVP UI is complete and testable: user can scan a URL via text input, see a result, override a warning, manage allowlist/blocklist, and configure settings.
- Notification and camera permissions have proper onboarding and education flows.
### Sprint 14: Android Hardening and Beta Candidate

**Goal:** Prepare Android for beta testing.

**Agent Owner(s):** `AGENT_ANDROID` (lead - profiling, signing, Play Store review) . `AGENT_INFRASTRUCTURE_CICD` (final no-network CI validation, golden corpus Android run)

**Task -> Agent:**

| Task ID | Owning Agent(s) |
|---|---|
| S14-T1 | `AGENT_ANDROID` |
| S14-T2 | `AGENT_ANDROID` |
| S14-T3 | `AGENT_ANDROID` |
| S14-T4 | `AGENT_ANDROID` |
| S14-T5 | `AGENT_ANDROID` |
| S14-T6 | `AGENT_ANDROID` . `AGENT_INFRASTRUCTURE_CICD` |
| S14-T7 | `AGENT_ANDROID` |

Tasks:

| Task ID | Task | Detailed Deliverables |
|---|---|---|
| S14-T1 | Battery and memory profiling | Profile on low-end (3GB RAM, Android 10): idle memory, scan peak, notification listener background, QR camera; mid-range (6GB, Android 12) and high-end (12GB, Android 14); targets: idle < 80MB, scan peak < 150MB |
| S14-T2 | App startup profiling | Cold start (process creation to first scan ready) and warm start; optimize JNI loading, Room init, pack loading sequence; targets: cold < 2s, warm < 500ms |
| S14-T3 | Release signing setup | Play App Signing key; upload key in Gradle; signing config for release flavor; CI keystore handling; verify APK alignment and signature |
| S14-T4 | Store policy review | Google Play Deceptive Behavior policy, Permissions policy (notification access justification), privacy policy; draft Play Store privacy page |
| S14-T5 | Crash/local diagnostics flow | Catch uncaught Kotlin exceptions and native crashes; store last N redacted reports locally (app version, device, OS, no URLs); user-initiated export to file; opt-in only, no auto-reporting |
| S14-T6 | Final no-network validation | Install release APK on emulator, scan suite (10 legit + 10 phishing + 10 malformed URLs), capture all network via iptables; assert zero external connections; document results |
| S14-T7 | Golden corpus Android run and Play Store materials | Run golden corpus on Android x86_64 and ARM64 emulators; compare against core baseline; produce test report; prepare Play Store screenshots (scanner, result, settings, QR, notification permission), description, feature graphic |

Subtasks:

- Test on low/mid/high-end devices (document device models and OS versions).
- Validate notification scanner lifecycle: service restarts after process kill, permission persists.
- Validate pack update: install v1 pack, scan, update to v2, verify new rules active.
- Validate history retention: set 1-day retention, verify entries older than 1 day are cleaned.
- Prepare Play Store listing copy with privacy claims matching implementation.

Tests and quality gates:

- Android idle memory < 80MB, cold start < 2s on all target devices.
- No URL uploads in network inspection: zero outbound HTTP connections during scan.
- Golden corpus results on Android match core baseline within 0.5% tolerance.
- App does not crash on any of the 30 test URLs (malformed included).

Deliverables:

- Android beta candidate APK/AAB ready for distribution.
- Play Store draft materials (screenshots, description, privacy policy).
- Android test report covering performance, privacy, and golden corpus results.

Exit criteria:

- Android build is ready for closed beta testing via Google Play internal testing track.
- Privacy guarantees are validated: no scanned URLs leave the device.
---

## Phase 4: Desktop Companion

### Sprint 15: Desktop Scaffold and Local Services

**Goal:** Build desktop foundation before UI polish.

**Agent Owner(s):** `AGENT_DESKTOP` (all tasks - Tauri scaffold, Rust core link, SQLite storage, tray shell, signed updater)

**Task -> Agent:**

| Task ID | Owning Agent(s) |
|---|---|
| S15-T1 | `AGENT_DESKTOP` |
| S15-T2 | `AGENT_DESKTOP` |
| S15-T3 | `AGENT_DESKTOP` |
| S15-T4 | `AGENT_DESKTOP` |
| S15-T5 | `AGENT_DESKTOP` |
| S15-T6 | `AGENT_DESKTOP` |
| S15-T7 | `AGENT_DESKTOP` |

Tasks:

| Task ID | Task | Detailed Deliverables |
|---|---|---|
| S15-T1 | Scaffold desktop app (Tauri) | Tauri project under `apps/desktop/` with Rust backend + web frontend; tauri.conf.json for Windows (msi/nsis), system tray config, app icon; build scripts for dev (npm run tauri dev) and release (npm run tauri build) |
| S15-T2 | Integrate Rust core directly | Link pg-core, pg-update, pg-storage crates directly into Tauri Rust backend; expose #[tauri::command] functions: scan_url(input, context) -> ScanResult, load_pack(path) -> bool, get_history(limit, offset) -> Vec<ScanResult>, get_config() -> ScannerConfig, update_config(config) |
| S15-T3 | Implement SQLite storage | rusqlite database with tables: scan_history (id, url_hash, risk_level, score, explanation, matched_signals, timestamp), user_rules (id, domain, action allow/block, created_at), scanner_config (key, value), pack_metadata (pack_id, version, activation_date); migration system; WAL mode for performance |
| S15-T4 | Implement tray/menu shell | System tray icon with context menu: Open Scanner, Recent Scans (submenu with last 10 results), Enable/Disable Protection (toggle state), Open Settings, Check for Updates, About, Exit; tray icon color changes: green=active, gray=paused, red=error state; double-click tray icon opens scanner window |
| S15-T5 | Implement signed updater prototype | Check for updates on startup; download signed update package; verify Ed25519 signature; stage update to temp directory; apply update on application restart; rollback on failure to previous known-good version |
| S15-T6 | Add pack loading and storage migration tests | Unit test: load signed pack and verify activation; Integration test: scan URL with loaded pack returns correct risk; Storage test: old schema migrates to new schema without data loss; Security test: invalid/corrupted pack fails safely without affecting current state |
| S15-T7 | Add Windows-first build configuration | Configure MSI installer with: app name, icon, publisher metadata, version from Cargo.toml; add code signing certificate placeholder for future store distribution; document macOS/Linux build config as deferred work |

Subtasks:

- Add Windows-first build configuration: MSI installer with app icon, publisher metadata.
- Add app startup tests: verify tray icon loads, scanner window opens, database initializes.
- Add storage migration tests: create v1 schema, apply migration to v2, verify data preserved.
- Add pack loading tests: valid pack activates, invalid pack fails with clear error.
- Add updater signature tests: valid signature passes, invalid signature rejected.

Tests and quality gates:

- Windows build passes: npm run tauri build produces working MSI installer.
- Desktop scanner works offline: scan URL in airplane mode returns correct result.
- Invalid update pack fails safely: corrupted pack does not replace active pack.
- Storage migration preserves existing data when upgrading database schema.
- Tray icon and menu functional on Windows 10 and 11.

Deliverables:

- Desktop app scaffold (Tauri + web frontend) with Rust core integration.
- Tray service with context menu and status icon.
- Local scanner service with SQLite storage backend.
- Signed updater prototype with signature verification.

Exit criteria:

- Desktop app can scan a URL through shared Rust core and display result in debug frontend.
- Tray icon appears in system tray with functional menu.
- Invalid packs are rejected and do not affect existing functionality.
### Sprint 16: Desktop Browser Bridge and Clipboard Service

**Goal:** Add desktop services that extend browser protection.

**Agent Owner(s):** `AGENT_DESKTOP` (lead - native messaging host, clipboard scanner, warning notifications) . `AGENT_BROWSER_EXTENSION` (browser side of native messaging contract)

**Task -> Agent:**

| Task ID | Owning Agent(s) |
|---|---|
| S16-T1 | `AGENT_DESKTOP` |
| S16-T2 | `AGENT_DESKTOP` . `AGENT_BROWSER_EXTENSION` |
| S16-T3 | `AGENT_DESKTOP` |
| S16-T4 | `AGENT_DESKTOP` |
| S16-T5 | `AGENT_DESKTOP` |

Tasks:

| Task ID | Task | Detailed Deliverables |
|---|---|---|
| S16-T1 | Implement native messaging host | Native messaging executable registered via Chrome/Edge manifest; JSON message protocol: incoming {type: "scan_url", url: string, context: byte} and outgoing {type: "scan_result", result: ScanResultJSON}; install native manifest alongside desktop app; gracefully handle missing/uninstalled browser |
| S16-T2 | Connect browser extension to desktop service | Extension background service detects native messaging host availability via chrome.runtime.connectNative; for faster scan performance, delegates scan request to desktop service; falls back to WASM-based scanning if native host unavailable; synchronizes allowlist/blocklist between extension and desktop storage |
| S16-T3 | Implement clipboard scanner (opt-in) | Monitor clipboard changes via Windows clipboard API; detect URL content using URI pattern matching; call scan_url() on detected URL; if risk >= medium, show desktop warning notification; opt-in only (disabled by default); scanned clipboard URLs never stored unless history is explicitly enabled and redaction policy allows |
| S16-T4 | Implement local warning notification behavior | Windows toast notification for scan results from clipboard scanner and browser bridge: risk level icon, domain, explanation summary; action buttons: View Details (opens scanner window), Allow Domain (adds to allowlist), Dismiss; notification priority matches risk level; rate-limited to 1 notification per URL per 5 minutes |
| S16-T5 | Prototype local DNS/proxy blocking feasibility | Feasibility study: hosts file approach, local DNS proxy service, PAC file configuration, Windows Filtering Platform (WFP) driver approach; document limitations (admin rights required, VPN conflicts, browser-specific behavior, enterprise policy restrictions); produce recommendation for desktop MVP scope |

Subtasks:

- Add native messaging contract tests: verify JSON message format and error handling.
- Add clipboard opt-in state tests: opt-in persists across app restarts, opt-out stops monitoring immediately.
- Add clipboard no-store tests: verify clipboard content is not stored unless explicitly enabled by user.
- Add browser-to-desktop integration test: send scan request from extension, receive result from native host.
- Document DNS/proxy limitations in docs/PLATFORM_DECISIONS.md.

Tests and quality gates:

- Clipboard scanner is disabled by default and requires explicit user opt-in.
- Browser bridge works without external network: scans are processed locally.
- Clipboard content is not stored unless URL history is explicitly enabled and redaction policy allows it.
- Native messaging host registers correctly with Chrome and Edge on Windows.

Deliverables:

- Native messaging bridge between browser extension and desktop app.
- Clipboard scanner with explicit opt-in and notification warnings.
- Desktop warning notifications for high-risk URLs.
- DNS/proxy blocking feasibility document.

Exit criteria:

- Desktop companion provides meaningful value beyond manual scan: browser integration for faster scanning, clipboard monitoring for paste protection.
- All privacy invariants are met: clipboard scanning is opt-in, none of the scanned data leaves the device.
### Sprint 17: Desktop UI, Installer, and Beta Candidate

**Goal:** Package desktop MVP for Windows beta.

**Agent Owner(s):** `AGENT_DESKTOP` (lead — UI, installer, tray actions, release build) · `AGENT_INFRASTRUCTURE_CICD` (installer smoke test, memory/CPU benchmark gate, no-telemetry dep check)

**Task → Agent:**

| Task ID | Owning Agent(s) |
|---|---|
| S17-T1 | `AGENT_DESKTOP` |
| S17-T2 | `AGENT_DESKTOP` |
| S17-T3 | `AGENT_DESKTOP` |
| S17-T4 | `AGENT_DESKTOP` |
| S17-T5 | `AGENT_DESKTOP` |
| S17-T6 | `AGENT_DESKTOP` |
| S17-T7 | `AGENT_DESKTOP` · `AGENT_INFRASTRUCTURE_CICD` |

Tasks:

| Task ID | Task | Detailed Deliverables |
|---|---|---|
| S17-T1 | Implement desktop scanner UI | Tauri frontend scanner page: URL input field with Scan button, result display with risk level badge, explanation text, matched signals list, action buttons (Allow Domain, Block Domain, Copy Result); keyboard shortcut (Ctrl+Shift+S) to open scanner window from anywhere |
| S17-T2 | Implement history/settings UI | History page: paginated table of recent scans with URL (truncated), risk level badge, timestamp, View Details action; Clear All button with confirmation; Settings page: toggle switches (protection enabled, clipboard scanner, notifications, history), dropdowns (history retention days, 1-90), theme selector (light/dark/system) |
| S17-T3 | Implement allowlist/blocklist UI | Two-column layout: Allowed Domains (left) and Blocked Domains (right); each column lists domains with Remove button and date added; Add Domain input at top of each column; allowlist entries show green badge; blocklist entries show red badge with precedence warning; search/filter across both lists |
| S17-T4 | Implement tray actions | Tray context menu fully functional: Open Scanner, Recent Scans (dynamic submenu with last 10), Enable/Disable Protection (toggle state persisted), Open Settings, Check for Updates, About, Exit; tray icon updates in real-time when protection state changes; double-click tray icon opens scanner window |
| S17-T5 | Build Windows installer | Configure Tauri bundler for Windows: NSIS or MSI installer with app icon, publisher metadata, version info; include native messaging host manifests in installer; include signed pack files in app data directory; add uninstaller that cleans app data, registry entries, and native messaging manifests; test clean install, upgrade, and uninstall |
| S17-T6 | Add update/rollback UX | Settings section for updates: current version display, Check for Updates button, last check timestamp, update progress bar; on new version available: notification with changelog, Download and Install button, Remind Later button; on update failure: error message with retry and rollback option; manual rollback to previous version in settings |
| S17-T7 | Add beta documentation and release checklist | Create RELEASE_CHECKLIST.md: clean install test, upgrade test, uninstall test, scanner smoke test, clipboard scanner opt-in test, native messaging bridge test, golden corpus evaluation, no-network privacy test, memory/CPU benchmark, accessibility check; add manual test plan document for beta testers |



Subtasks:

- Add accessibility pass for desktop UI: verify keyboard navigation, narrator support, high-contrast theme.
- Add installer code signing: set up certificate, configure Tauri bundler for signed installer.
- Add uninstaller cleanup: remove app data, registry entries, native messaging host manifests.
- Add startup registration: option to start with Windows (startup shortcut in installer).
- Add first-run experience: welcome screen explaining features on first launch.

Tests and quality gates:

- Installer smoke test: clean install, verify app launches and tray icon appears.
- Upgrade test: install v1, install v2 over it, verify settings and history preserved.
- Uninstall test: uninstall, verify no leftover files or registry entries.
- Scanner smoke test: scan https://example.com returns safe result.
- Clipboard scanner test: enable opt-in, copy phishing URL, verify notification appears.
- Native messaging test: browser extension connects to desktop, scan returns result.
- Golden corpus evaluation on Windows: results match core baseline.
- No-network privacy test: scan URLs while monitoring network, verify zero outbound connections.
- Memory/CPU benchmarks: idle < 50MB, scan peak < 100MB, CPU < 5% idle.

Deliverables:

- Desktop scanner UI with scan, history, settings, and allowlist/blocklist management.
- Tray actions fully functional with dynamic recent scans submenu.
- Windows installer (MSI/NSIS) with clean install, upgrade, and uninstall.
- Update/rollback UX with notification and progress.
- Release checklist and beta test plan document.

Exit criteria:

- Desktop beta candidate is packaged, tested, and ready for Windows beta distribution.
- All privacy invariants validated: no outbound network during scanning, clipboard scanner is opt-in.

---

## Phase 5: iOS MVP and Platform-Limited Protection

### Sprint 18: iOS Feasibility and Scanner Foundation

**Goal:** Validate iOS scope and build the basic scanner app.

**Agent Owner(s):** `AGENT_IOS` (all tasks — SwiftUI scaffold, Core FFI integration, manual scanner, feasibility research for Safari/SMS)

**Task → Agent:**

| Task ID | Owning Agent(s) |
|---|---|
| S18-T1 | `AGENT_IOS` |
| S18-T2 | `AGENT_IOS` |
| S18-T3 | `AGENT_IOS` |
| S18-T4 | `AGENT_IOS` |
| S18-T5 | `AGENT_IOS` |

Tasks:

| Task ID | Task | Detailed Deliverables |
|---|---|---|
| S18-T1 | Scaffold iOS app | SwiftUI project under `apps/ios/` with iOS 16+ minimum deployment target; Xcode project with SwiftUI lifecycle; tab-based navigation (Scanner, History, Settings); placeholder views for each tab; Swift Package Manager config; debug/release build schemes |
| S18-T2 | Integrate shared core through selected FFI path | Evaluate FFI options: C ABI static library (recommended), Rust -> C -> Swift bridging, or cargo-xcframework; build Rust core as universal static library for iOS simulator and device; create Swift wrapper class CoreScanner that calls C FFI functions: pg_scan_url, pg_load_pack, pg_free_string; add smoke test that verifies scan works on simulator |
| S18-T3 | Implement manual URL scanner | SwiftUI ScannerView with TextField for URL input, Scan button, loading indicator, result card showing risk level, explanation, matched signals; calls CoreScanner.scanUrl() on background thread; handles errors gracefully (invalid URL, scan failure, core not loaded) |
| S18-T4 | Implement local pack loading | Bundle signed rule packs in Xcode asset catalog; on first launch, copy packs to app Documents directory; call CoreScanner.loadPack() with pack path; verify pack signature; log activation status; periodic pack refresh via signed update channel (deferred) |
| S18-T5 | Confirm Safari extension and SMS filter feasibility | Research document: Safari Web Extension availability on iOS (container app + extension bundle), SMS/MMS Message Filter extension API (ILMessageFilterExtension), App Store review guidelines for both extension types, privacy implications, user permission flow for each; produce scope recommendation: include, defer, or exclude for iOS MVP |



Subtasks:

- Add Xcode project configuration for iOS 16+ with SwiftUI lifecycle.
- Add cargo-xcframework build script to produce universal static library for simulator + device.
- Add CoreScanner smoke test: call CoreScanner.scanUrl() on simulator and verify non-nil result.
- Add error handling for FFI failures: null pointer, empty string, timeout.
- Add documentation for FFI build process in docs/core/IOS_FFI_BUILD.md.

Tests and quality gates:

- iOS unit tests pass on simulator (x86_64) and device (arm64).
- CoreScanner scan returns correct risk decision for known test URLs.
- Local pack loading from asset catalog works on simulator and device.
- Pack signature verification passes for bundled packs.
- App does not crash on invalid URL input or FFI failure.

Deliverables:

- iOS SwiftUI app scaffold with tab navigation (Scanner, History, Settings).
- CoreScanner Swift wrapper for Rust FFI integration.
- Manual URL scanner with input validation and result display.
- Local pack loading from asset catalog with signature verification.
- Safari/SMS feasibility report with scope recommendation.

Exit criteria:

- iOS app can scan a URL through shared Rust core and display result.
- Safari extension and SMS filter feasibility is documented with clear recommendations.

### Sprint 19: iOS Extensions and UI

**Goal:** Build platform-allowed iOS protection surfaces.

**Agent Owner(s):** `AGENT_IOS` (all tasks — share extension, QR scanner, Safari extension if approved, SMS filter if approved, result/warning UI) · `AGENT_INFRASTRUCTURE_CICD` (App Store privacy label CI check)

**Task → Agent:**

| Task ID | Owning Agent(s) |
|---|---|
| S19-T1 | `AGENT_IOS` |
| S19-T2 | `AGENT_IOS` |
| S19-T3 | `AGENT_IOS` (if approved) |
| S19-T4 | `AGENT_IOS` (if approved) |
| S19-T5 | `AGENT_IOS` |
| S19-T6 | `AGENT_IOS` |

Tasks:

| Task ID | Task | Detailed Deliverables |
|---|---|---|
| S19-T1 | Implement share extension | iOS Share Extension target: UIViewController with compact layout; receives NSExtensionItem with text content; extracts URL using NSDataDetector; calls CoreScanner.scanUrl() via shared app group container; displays result inline with risk level badge, explanation, and Allow/Block actions; Close button to dismiss |
| S19-T2 | Implement QR scanner | AVFoundation-based QR scanner view in main app; AVCaptureSession with metadata output for QR codes; extracted URL text passed to CoreScanner.scanUrl(); result overlay on camera preview (green/red border); tap to open full result view; torch toggle for low-light scanning; gallery image import option |
| S19-T3 | Implement Safari extension/content blocker (if approved) | Safari Web Extension target: inject content script into web pages; extract page URL; send to parent app via openURL or app group UserDefaults; display inline warning banner on high/critical risk pages; user action to dismiss warning or navigate away |
| S19-T4 | Implement SMS/MMS filter (if approved) | ILMessageFilterExtension target: implement resolveMessage callback; extract URLs from message body using NSDataDetector; call CoreScanner.scanUrl() via shared container; return ILMessageFilterActionFilter for high/critical risk; return ILMessageFilterActionAllow for safe/low |
| S19-T5 | Implement result/warning UI | SwiftUI ResultView: animated shield icon with risk color, risk level text, domain (redacted), explanation cards list, matched signals breakdown; action buttons: Go Back, Continue Anyway (override), Allow Domain, Block Domain; override requires confirmation alert for high/critical |
| S19-T6 | Implement settings/history UI | SwiftUI SettingsView: toggle switches (scanner enabled, history enabled, notification scanner, QR default), clear history with confirmation, about section (version, licenses, privacy policy); HistoryView: List of recent scans with pull-to-refresh, swipe-to-delete, URL (truncated), risk badge, timestamp |



Subtasks:

- Add share extension target in Xcode with proper entitlements.
- Add app group container for data sharing between main app and extensions.
- Add QR scanner permission flow: camera rationale dialog before first scan.
- Add Safari extension bundle (if approved) with content script for URL detection.
- Add SMS filter extension (if approved) with ILMessageFilterExtension implementation.
- Add Accessibility labels and dynamic type support for all UI screens.

Tests and quality gates:

- Share extension scan returns correct risk decision for shared URLs.
- QR scanner decodes QR codes from camera and gallery images correctly.
- Safari extension (if approved) displays warning banner on high-risk pages.
- SMS filter (if approved) blocks phishing URLs in messages.
- No data sharing between extensions and third-party apps.
- Accessibility checks pass: VoiceOver navigable, dynamic type supported.
- App Store privacy labels match actual behavior (no data collection).

Deliverables:

- iOS Share Extension for URL scanning from other apps.
- iOS QR scanner with camera preview and gallery import.
- Safari extension (if approved) with inline warning banner.
- SMS/MMS filter extension (if approved) for message URL scanning.
- Result/warning UI with risk level display and override flow.
- Settings and history screens with allowlist/blocklist management.

Exit criteria:

- All iOS MVP features approved for scope are implemented and tested.
- App privacy labels accurately reflect offline-only scanning behavior.

---

## Phase 6: Regional Intelligence, Localization, and Release Hardening

### Sprint 20: India-Focused Regional Pack

**Goal:** Improve relevance for India-first launch without cloud dependency.

**Agent Owner(s):** `AGENT_RULEPACK_DATA` (lead — India brand allowlists, bank/govt/payment patterns, scam templates, legitimate corpus) · `AGENT_INFRASTRUCTURE_CICD` (CI pack activation tests, false-positive rate gate)

**Task → Agent:**

| Task ID | Owning Agent(s) |
|---|---|
| S20-T1 | `AGENT_RULEPACK_DATA` |
| S20-T2 | `AGENT_RULEPACK_DATA` |
| S20-T3 | `AGENT_RULEPACK_DATA` |
| S20-T4 | `AGENT_RULEPACK_DATA` |
| S20-T5 | `AGENT_RULEPACK_DATA` |
| S20-T6 | `AGENT_RULEPACK_DATA` · `AGENT_INFRASTRUCTURE_CICD` |

Tasks:

| Task ID | Task | Detailed Deliverables |
|---|---|---|
| S20-T1 | Build India brand allowlist source | Curated JSON file under `rulepacks/samples/india-brand-allowlist.json` containing official domains for: top 50 Indian banks (SBI, HDFC, ICICI, Axis, Kotak, Yes Bank, PNB, BOB, etc.), government portals (income tax, DigiLocker, Aadhaar, PAN, passport seva, EPFO, UMANG, etc.), payment platforms (Paytm, PhonePe, Google Pay, Amazon Pay, CRED, etc.), e-commerce (Flipkart, Amazon.in, Myntra, Ajio, etc.), delivery services (Zomato, Swiggy, Blinkit, Zepto, etc.) |
| S20-T2 | Build bank/government/payment impersonation patterns | JSON rule entries for: exact domain and suffix-domain matches for known phishing domains (from curated corpus); brand keyword + domain mismatch rules (e.g., url contains "sbi" + domain != sbi.co.in); regional bank name variants (e.g., "SBI", "State Bank", "HDFC", "ICICI" in host/path); government portal impersonation patterns (e.g., "income tax", "tax return", "ITR" + suspicious host) |
| S20-T3 | Build regional scam templates | Rule entries for common India-specific scams: KYC update scams ("update KYC", "complete KYC", "KYC expiry"), SIM card scams ("SIM blocked", "SIM expiry", "SIM recharge"), courier scams ("shipment held", "customs fee", "package delivery"), lottery/prize scams ("lottery winner", "you won", "cash prize India"), fake invoice/scareware ("bill overdue", "legal notice", "service suspended") |
| S20-T4 | Build shortener and redirector pack | Rule entries for common shorteners used in India: bit.ly, tinyurl, ow.ly, is.gd, rb.gy, shorturl.at, t.co, lnkd.in, and Indian-specific ones; redirect parameter extraction: all common redirect params (url, redirect, to, next, continue, return) in both English and Hindi transliterations in paths |
| S20-T5 | Add curated legitimate Indian site corpus and phishing corpus | `test-fixtures/urls/regional-india.jsonl` expanded to at least 200 legitimate Indian URLs across all categories; `test-fixtures/urls/phishing.jsonl` expanded with 100+ India-specific phishing URLs from known patterns; each entry includes expected risk level and expected reason codes |
| S20-T6 | Add pack signing workflow and CI validation | Script to compile, sign, and pack India regional rules into `.signed.pack`; CI job that activates the India pack and runs golden corpus evaluation; CI fails if false positive rate > 1% on Indian legitimate corpus or false negative rate > 5% on Indian phishing corpus; produce evaluation report |



Subtasks:

- Add brand allowlist review process: each entry must be verified by 2 reviewers before inclusion.
- Add false-positive review checklist: document steps for investigating and fixing false positives.
- Add corpus update process: script to validate JSONL format and expected decision fields.
- Add pack signing workflow documentation in docs/core/REGIONAL_PACK_BUILD.md.

Tests and quality gates:

- False positive rate < 1% on Indian legitimate corpus (at least 200 URLs).
- False negative rate < 5% on Indian phishing corpus (at least 100 URLs).
- CI pack activation test: compile, sign, activate India pack, run golden corpus, fail if thresholds exceeded.
- Every allowlist entry has a corresponding legitimate URL in the test corpus.
- Every impersonation pattern has at least 3 phishing test URLs.

Deliverables:

- India brand allowlist JSON file with reviewed entries for banks, government, payment, e-commerce, delivery.
- India impersonation rule pack covering bank, government, and payment brand phishing.
- India scam template rule pack for KYC, SIM, courier, lottery, and invoice scams.
- India shortener and redirector rule pack.
- Expanded regional-india.jsonl (200+ legitimate URLs) and phishing.jsonl (100+ India-specific phishing URLs).
- Pack signing workflow script and CI validation job.
- Evaluation report with false positive and false negative rates.

Exit criteria:

- India regional pack meets accuracy thresholds: FP < 1%, FN < 5%.
- All pack contents are reviewed and signed for distribution.

### Sprint 21: Localization and Accessibility

**Goal:** Prepare warnings for broader non-technical users.

**Agent Owner(s):** `AGENT_BROWSER_EXTENSION` · `AGENT_ANDROID` · `AGENT_IOS` · `AGENT_DESKTOP` (each owns localization integration in their platform) · `AGENT_INFRASTRUCTURE_CICD` (missing-string CI check, layout overflow check)

**Task → Agent:**

| Task ID | Owning Agent(s) |
|---|---|
| S21-T1 | `AGENT_BROWSER_EXTENSION` (lead for framework) |
| S21-T2 | `AGENT_BROWSER_EXTENSION` (lead for Hindi first) |
| S21-T3 | All platform agents |
| S21-T4 | All platform agents |
| S21-T5 | All platform agents |
| S21-T6 | `AGENT_INFRASTRUCTURE_CICD` |
| S21-T7 | `AGENT_INFRASTRUCTURE_CICD` · Product Lead |

Tasks:

| Task ID | Task | Detailed Deliverables |
|---|---|---|
| S21-T1 | Create localization string framework | JSON-based i18n system: locale files in `packages/ui-shared/locales/{locale}.json`; each locale file contains key-value pairs for all user-facing strings (warning titles, explanations, settings labels, button text, error messages, risk level names); fallback chain: requested locale -> en -> key name; string interpolation support for dynamic values (domain name, risk level, count) |
| S21-T2 | Localize core warnings into Hindi | Create `hi.json` locale file with translations for: all risk level names (safe/surakshit, warning/savdhani, dangerous/khatarnak), all warning explanation templates (10+ templates for credential theft, OTP theft, payment fraud, malware, spoofed brand, homograph, shortener, redirect, unusual port, embedded credentials), settings labels, button text (scan/jaanch karein, allow/anumati den, block/avrodh karein, go back/vapas jayein), error messages; reviewed by native Hindi speaker |
| S21-T3 | Add selected regional languages after review | Prioritize additional languages based on user distribution: Marathi, Bengali, Tamil, Telugu, Gujarati, Kannada, Malayalam, Urdu; each language gets a locale file with review gate (at least 2 reviewers per language); minimum viable set: risk levels, warning explanations, settings labels; full set: all user-facing strings |
| S21-T4 | Add large text testing | Test each platform UI with system font size set to largest setting (Android: Font size largest, iOS: Accessibility -> Larger Text); verify no text truncation or overlap; verify touch targets remain at least 48dp; fix layout issues with dynamic text sizing; add CI layout snapshot tests for longest-string locales |
| S21-T5 | Add screen reader testing | Test each platform with screen reader: Android TalkBack, iOS VoiceOver, Windows Narrator, browser NVDA; verify all controls have content descriptions; verify warning announcements are clear; verify override flow is fully navigable with screen reader; fix any accessibility issues found |
| S21-T6 | Add missing-string CI check | CI job that scans all locale files against UI source code to find missing keys; fails build if any locale is missing a key that exists in en.json; fails build if any UI string is not wrapped in i18n function; produces report of missing strings per locale |
| S21-T7 | Add warning comprehension study plan | Document plan for user study: recruit 10-20 non-technical users, show them warning pages in their preferred language, ask comprehension questions (what is the warning about, what should you do, how confident are you); measure comprehension rate target > 80%; incorporate feedback into warning copy |



Subtasks:

- Add locale file validation: each locale JSON must have same keys as en.json (verified by CI).
- Add translation review workflow: each locale file approved by at least 2 native speakers.
- Add layout snapshot tests for each locale's longest string to catch overflow.
- Add screen reader test plan documenting expected announcements for each screen.

Tests and quality gates:

- Missing-string CI check fails if any locale is missing a key that exists in en.json.
- Missing-string CI check fails if any UI string is not wrapped in i18n function.
- Layout overflow CI check fails if any UI element clips text in any supported locale.
- Screen reader test passes: all screens navigable with TalkBack/VoiceOver/NVDA.
- Warning comprehension study target: >80% of non-technical users understand the warning correctly.

Deliverables:

- JSON-based localization framework with fallback chain and string interpolation.
- Hindi locale file with reviewed translations for all user-facing strings.
- Locale files for up to 8 additional Indian languages (minimum viable set).
- Accessibility test reports for all platforms.
- Missing-string CI job integrated into platform build pipelines.
- Warning comprehension study plan document.

Exit criteria:

- Core warnings are available in Hindi and at least 3 additional regional languages.
- Accessibility tests pass on all supported platforms.
- Missing-string CI gate prevents locale gaps from reaching production.

### Sprint 22: Cross-Platform Release Candidate

**Goal:** Stabilize builds and prevent regressions before broader beta.

**Agent Owner(s):** All Agents — each agent owns the release gate checklist for their platform. `AGENT_INFRASTRUCTURE_CICD` coordinates the cross-platform gate CI job. `AGENT_RULEPACK_DATA` owns pack signing and release. `AGENT_AI_ML` provides model evaluation report.

**Task → Agent:**

| Task ID | Owning Agent(s) |
|---|---|
| S22-T1 | `AGENT_CORE_ENGINE` |
| S22-T2 | `AGENT_INFRASTRUCTURE_CICD` |
| S22-T3 | `AGENT_INFRASTRUCTURE_CICD` |
| S22-T4 | `AGENT_INFRASTRUCTURE_CICD` |
| S22-T5 | `AGENT_CORE_ENGINE` (core) · `AGENT_RULEPACK_DATA` (pack security) · `AGENT_INFRASTRUCTURE_CICD` |
| S22-T6 | `AGENT_BROWSER_EXTENSION` · `AGENT_ANDROID` · `AGENT_IOS` · `AGENT_DESKTOP` |
| S22-T7 | `AGENT_INFRASTRUCTURE_CICD` |
| S22-T8 | Product Lead |

Tasks:

| Task ID | Task | Detailed Deliverables |
|---|---|---|
| S22-T1 | Run full regression suite | Execute the complete test suite across all platforms: Rust unit tests, WASM tests, browser E2E tests, Android instrumentation tests, iOS XCTests, desktop integration tests; golden corpus evaluation on all platforms; compare results against baseline thresholds; any regression must be documented and approved before release |
| S22-T2 | Run no-network privacy tests on all platforms | Browser: Puppeteer/Playwright test that scans 50 URLs and captures all network requests, asserts zero external connections (except licensing validation). Android: install APK on emulator, run full scan suite, capture network via iptables log. iOS: run on device with network proxy, verify no outgoing connections. Desktop: run scanner, monitor network activity with traffic capture |
| S22-T3 | Run dependency and license audit | Run cargo-deny for Rust dependencies: verify no GPL/AGPL dependencies in client builds, no dependencies with known critical CVEs, all licenses on allowlist; run npm audit for browser extension; run vulnerability scanner (Snyk or equivalent) for all platforms; produce dependency audit report |
| S22-T4 | Verify pack updates, rollback, local history deletion, and override logging | Test signed pack update: install v1 pack, scan URL, update to v2 pack, verify new rules active; test pack rollback: update to corrupted pack, verify rollback to v1; clear local history on all platforms; verify override log is properly recorded; test that local history deletion actually removes all local scan data |
| S22-T5 | Run security review | Threat model review: verify all privacy invariants from PRIVACY_MODEL.md are enforced; review pack signature verification flow; review input validation in scanner; review WASM/FFI memory safety; review notification listener data handling; produce security review report with any findings and remediation plans |
| S22-T6 | Prepare store materials and release notes | Each platform: Chrome Web Store listing (screenshots, description, permissions justification, privacy policy); Play Store listing (screenshots, description, privacy policy, permissions); App Store listing (privacy labels, screenshots, description); Desktop (installer, README, release notes); unified release notes covering all platforms with what's new, known issues, and upgrade instructions |
| S22-T7 | Create cross-platform release candidate build matrix | CI pipeline that builds all platforms from a single git tag: produces browser extension .zip, Android AAB/APK, iOS archive (.xcarchive + .ipa), desktop installer (.msi/.dmg); runs full regression suite on each build; signs all artifacts; uploads to store-specific channels (Chrome Web Store developer dashboard, Play Console internal testing, App Store Connect, GitHub Releases for desktop) |
| S22-T8 | Prepare support and feedback workflow | Create support email address/contact form; create FAQ document for beta testers; create bug report template with privacy-preserving log collection instructions; set up feedback tracking (GitHub Issues or equivalent); create internal escalation path for security/privacy issues |



Subtasks:

- Create release candidate build matrix script that tags all platforms from a single git tag.
- Create support email address and contact form for beta feedback.
- Create FAQ document for beta testers covering: what data is collected (none), how to report bugs, how updates work.
- Create bug report template with privacy-preserving log collection instructions.
- Create internal escalation path for security/privacy issue handling.

Tests and quality gates:

- Full regression suite passes on all platforms (Rust, WASM, browser E2E, Android, iOS, desktop).
- No-network privacy tests pass on all platforms: zero external connections during scan.
- Dependency audit passes: no GPL/AGPL dependencies, no critical CVEs, all licenses allowlisted.
- Pack update/rollback tests pass on all platforms.
- Security review finds no critical or high-severity issues.
- Store materials (descriptions, screenshots, privacy labels) are accurate and reviewed.

Deliverables:

- Cross-platform release candidate build matrix from a single git tag.
- Full regression test report for all platforms.
- Dependency audit report with license and vulnerability scan results.
- Security review report with findings and remediation plan.
- Store submission materials for Chrome Web Store, Play Store, App Store, and desktop installer.
- Store policy review: execute each platform's MVP gate checklist from Section 10 and confirm all items are checked.
- Release notes covering all platforms: what's new, known issues, upgrade instructions.
- Support workflow: FAQ, bug report template, feedback channel, escalation path.

Exit criteria:

- Product is ready for public beta or staged store release on target platforms.
- All privacy, security, and license checks pass with no blockers.
- Store listings are accurate and approved by product and legal review.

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
