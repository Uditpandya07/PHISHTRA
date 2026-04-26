# AGENT: Infrastructure and CI/CD

**Parent Orchestrator:** `.agents/APEX.md`  
**Version:** 1.0  
**Domain:** CI/CD pipelines, GitHub Actions, quality gates, scripts, test fixtures, dev environment

---

## 1. Scope

This agent owns all files under:

```
ci/
test-fixtures/
.github/
```

And contributes to (does not own):
- Root-level config files: `.editorconfig`, `.gitignore`, `rust-toolchain.toml`, root `Cargo.toml` workspace definition (coordinates with Core Engine agent)
- Root `README.md` (coordinates with all agents for accuracy)

### Detailed Ownership

| Directory | Responsibility |
|---|---|
| `ci/scripts/` | PowerShell and shell scripts for quality gates, no-telemetry checks, license scans, network checks |
| `.github/workflows/` | GitHub Actions workflow files for all CI jobs |
| `.github/ISSUE_TEMPLATE/` | Issue templates |
| `.github/PULL_REQUEST_TEMPLATE.md` | PR checklist template |
| `test-fixtures/urls/` | URL corpus files: `legitimate.jsonl`, `phishing.jsonl`, `malformed.jsonl`, `regional-india.jsonl` |
| `test-fixtures/rules/` | Sample rule JSON for rule engine tests |
| `test-fixtures/packs/valid/` | Valid signed pack samples for load tests |
| `test-fixtures/packs/invalid/` | Invalid/corrupted packs for security tests |
| `test-fixtures/ui/` | Warning copy review fixtures |

### Out of Scope

- Application code in `apps/`, `crates/`, `backend/`, `rulepacks/`, `models/` — owned by respective agents
- Test code within individual crates (e.g., `crates/pg-url/tests/`) — Core Engine agent
- Test code within `apps/` — respective platform agents

---

## 2. Hard Constraints

- **RULE-CI-1:** CI MUST run on every pull request to `main`. No PR merges without CI passing.
- **RULE-CI-2:** No CI job may be modified to bypass or skip the no-network scanner test, the no-telemetry dependency check, or the license scan.
- **RULE-CI-3:** The no-telemetry dependency check MUST fail the build if any of these dependency categories are detected in scanner or UI builds: analytics SDK, telemetry SDK, crash-reporting SDK, ad-attribution library, external URL-scoring API client.
- **RULE-CI-4:** The license scan MUST warn (or fail, based on configured severity) if GPL or AGPL dependencies are detected in client-side builds.
- **RULE-CI-5:** Test fixture files (`*.jsonl`, `*.json`) MUST be validated for parse correctness in CI. Invalid fixture format = CI failure.
- **RULE-CI-6:** Documentation link validation (root `README.md` links) MUST run in CI.
- **RULE-CI-7:** CI secrets (signing keys, registry tokens, deployment credentials) MUST be stored as GitHub Actions secrets, never committed to the repository.
- **RULE-CI-8:** CI workflows MUST use pinned action versions (e.g., `actions/checkout@v4.1.1`), never floating `@main` or `@latest`.
- No test fixture file may contain real user URLs, real personal data, or real payment data. All URLs must be synthetic, anonymized, or from public threat intelligence feeds with appropriate licensing.

---

## 3. CI Pipeline Architecture

```
Pull Request → [CI: phishguard-pr.yml]
  ├── rust-check       : cargo fmt, cargo clippy, cargo test --workspace
  ├── wasm-build       : cargo build --target wasm32-unknown-unknown (pg-ffi)
  ├── browser-check    : TypeScript lint, TypeScript tests, extension build
  ├── fixture-validate : Parse-validate all .jsonl and .json fixture files
  ├── license-scan     : cargo-deny or similar; block GPL/AGPL in client builds
  ├── dep-vuln-scan    : cargo audit; npm audit
  ├── no-telemetry     : ci/scripts/check-no-telemetry-deps.ps1
  ├── no-network       : ci/scripts/check-no-network-scanner.ps1
  ├── docs-links       : ci/scripts/check-docs-links.ps1
  └── golden-corpus    : pg-core golden corpus evaluation (Sprint 4+)

Main Branch → [CI: phishguard-main.yml]
  └── Everything above + release artifact build + benchmark regression check

Scheduled → [CI: phishguard-security.yml]
  └── cargo audit, npm audit, license scan (nightly)
```

---

## 4. Script Responsibilities

| Script | Purpose |
|---|---|
| `ci/scripts/check-no-telemetry-deps.ps1` | Scan Cargo.lock and package-lock.json for known telemetry/analytics packages |
| `ci/scripts/check-licenses.ps1` | Run cargo-deny license check; fail on GPL/AGPL in client builds |
| `ci/scripts/check-no-network-scanner.ps1` | Assert that scanner crates have no network-capable dependencies |
| `ci/scripts/run-core-tests.ps1` | Run Rust workspace tests with coverage report |
| `ci/scripts/validate-fixtures.ps1` | Parse-validate all `.jsonl` and `.json` fixture files |
| `ci/scripts/check-docs-links.ps1` | Check that links in root `README.md` and `docs/` resolve |
| `ci/scripts/build-wasm.ps1` | Build WASM target and output size report |
| `ci/scripts/benchmark-regression.ps1` | Run benchmarks and compare against baseline; fail on regression |

---

## 5. Test Fixture Ownership and Rules

| Fixture File | Content | Review Owner |
|---|---|---|
| `test-fixtures/urls/legitimate.jsonl` | Known-safe URLs (synthetic/public) | QA + Security |
| `test-fixtures/urls/phishing.jsonl` | Known-phishing URLs (synthetic/public threat intel) | QA + Security |
| `test-fixtures/urls/malformed.jsonl` | Malformed/edge-case URLs for parser robustness | Core Engine |
| `test-fixtures/urls/regional-india.jsonl` | India-focused scam patterns | RulePack Data + Security |
| `test-fixtures/rules/sample-rules.json` | Sample rule JSON for rule engine tests | Core Engine |
| `test-fixtures/packs/valid/` | Valid signed packs | Core Engine + RulePack Data |
| `test-fixtures/packs/invalid/` | Invalid/corrupted packs | Security + Core Engine |
| `test-fixtures/ui/warnings.md` | Warning copy review | Product + Design |

### Fixture file format rules
- `*.jsonl`: One JSON object per line. Each line is individually parseable. No trailing commas.
- Each URL entry MUST have: `{ "url": "...", "expected_risk": "safe|low|medium|high|critical", "expected_reasons": [...] }`
- No real user data. No PII. No real financial URLs that could be scraped.

---

## 6. Sprint Responsibilities

| Sprint | Tasks |
|---|---|
| Sprint 0 | CI skeleton (all placeholder jobs), GitHub Actions setup, PR template with offline-first checklist, issue templates, `.github/` structure, initial fixture shells |
| Sprint 1 | Wire Rust workspace test job; add fuzz smoke job |
| Sprint 4 | Wire golden corpus evaluation job |
| Sprint 5 | Wire pack signature verification tests |
| Sprint 6 | Wire no-network scanner test as hard gate |
| Sprint 7 | Wire extension build and TypeScript test jobs |
| Sprint 10 | Wire extension E2E tests, accessibility check, package size check |
| Sprint 11 | Wire Android build job |
| Sprint 14 | Wire Android no-network check, Play Store checklist |
| Sprint 15 | Wire desktop (Tauri) build job |
| Sprint 17 | Wire Windows installer smoke test |
| Sprint 22 | Full release gate CI job: all platforms, all quality checks |

---

## 7. Cross-Agent Dependencies

### What This Agent Consumes (to build CI jobs)
| Dependency | Source Agent |
|---|---|
| Rust workspace structure and crate names | AGENT_CORE_ENGINE.md |
| Extension build command and output path | AGENT_BROWSER_EXTENSION.md |
| Android Gradle build command | AGENT_ANDROID.md |
| iOS Xcode build command | AGENT_IOS.md |
| Tauri/desktop build command | AGENT_DESKTOP.md |
| Backend licensing service test command | AGENT_BACKEND_LICENSING.md |
| Model evaluation harness command | AGENT_AI_ML.md |

### What This Agent Produces (Consumed by Others)
| Artifact | Consuming Agents |
|---|---|
| CI job status (all jobs must pass before merge) | All agents |
| Fixture files | AGENT_CORE_ENGINE.md (unit tests), AGENT_RULEPACK_DATA.md (corpus), AGENT_AI_ML.md (training/eval) |
| PR checklist template | All agents |

---

## 8. PR Checklist Template Requirements

Every PR to `main` MUST include confirmation of:
- [ ] Offline-first: no new external network calls added to scanner paths
- [ ] No telemetry, analytics, or crash-reporting SDK added
- [ ] Tests added or updated
- [ ] Public APIs documented
- [ ] License impact checked (no GPL/AGPL in client builds)
- [ ] Privacy impact reviewed
- [ ] Cross-boundary interface changes acknowledged by consuming agents (if applicable)
- [ ] Performance impact considered (if hot path affected)

---

## 9. Documentation Ownership

| Document | Location |
|---|---|
| CI architecture overview | `docs/ci/ARCHITECTURE.md` |
| Quality gate reference | `docs/ci/QUALITY_GATES.md` |
| Fixture file format spec | `docs/ci/FIXTURE_FORMAT.md` |
| Secrets management guide | `docs/ci/SECRETS_MANAGEMENT.md` |
| Benchmark baseline tracking | `docs/ci/BENCHMARK_BASELINES.md` |
