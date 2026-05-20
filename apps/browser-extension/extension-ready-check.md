# 🚀 Extension Ready Check — Sprint-Based Remediation Plan

**Derived From:** `Extension_ready.md` (Root Problem Analysis & Fix Plan)  
**Alignment With:** `docs/IMPLEMENTATION_PLAN.md`, `docs/TECHNICAL_ARCHITECTURE_DOCUMENT.md`, `.agents/APEX.md`  
**Version:** 1.0  
**Date:** May 2, 2026  
**Status:** Active — Sprint-based remediation tracking

---

## 📋 Table of Contents

1. [Objective & Scope](#-objective--scope)
2. [Sprint 1 — Core Pipeline & Element Mapping Fixes](#-sprint-1--core-pipeline--element-mapping-fixes)
3. [Sprint 2 — Badge Injection & UI System Fixes](#-sprint-2--badge-injection--ui-system-fixes)
4. [Sprint 3 — Stream Handling & Background Fixes](#-sprint-3--stream-handling--background-fixes)
5. [Sprint 4 — Performance Guardrails & Cross-Browser Validation](#-sprint-4--performance-guardrails--cross-browser-validation)
6. [Sprint 5 — Integration Testing & Release Gate](#-sprint-5--integration-testing--release-gate)
7. [Validation Matrix — Alignment with Extension_ready.md](#-validation-matrix--alignment-with-extension_readymd)
8. [Guard Rails & Non-Negotiables](#-guard-rails--non-negotiables)
9. [Definition of Done (Per Sprint)](#-definition-of-done-per-sprint)
10. [Risk Register](#-risk-register)

---

## 🎯 Objective & Scope

### Objective

Restore **instant badge visibility + real-time phishing detection** WITHOUT reintroducing lag or breaking performance optimizations. All fixes are targeted — no architecture rewrites, no full-file changes, no DOM-wide scans.

### Scope

| In Scope | Out of Scope |
|---|---|
| `apps/browser-extension/src/content/url-extractor.ts` | Architecture rewrites |
| `apps/browser-extension/src/content/link-shield.ts` | Full-file replacements |
| `apps/browser-extension/src/content/index.ts` | DOM-wide scanning changes |
| `apps/browser-extension/src/content/messenger.ts` | Core engine (`crates/`) changes |
| `apps/browser-extension/src/content/link-shield.test.ts` | Backend licensing changes |
| `apps/browser-extension/src/background/index.ts` | Platform agent changes (Android/iOS/Desktop) |

### Alignment with Extension_ready.md

This plan directly implements all 8 fixes identified in `Extension_ready.md`:

| Fix ID | Extension_ready.md Reference | Description |
|--------|------------------------------|-------------|
| FIX-1 | § 🔧 FIX 1 — Enforce Valid Environment | Ensure testing on `http://localhost`, not `file://` |
| FIX-2 | § 🔧 FIX 2 — Guarantee Element Mapping | Add `sourceElement: document.body` fallback |
| FIX-3 | § 🔧 FIX 3 — Fix Badge Injection Logic | Remove `maxBadgesPerBatch`, fix `isThreatLevel()` |
| FIX-4 | § 🔧 FIX 4 — Enable Pending State UI | Add `document.body` fallback in index.ts callbacks |
| FIX-5 | § 🔧 FIX 5 — Fix Stream Handling | Add stale stream guard, ensure callback fires |
| FIX-6 | § 🔧 FIX 6 — Fix Result Application | Update `applyResultToBadge()` for all risk levels |
| FIX-7 | § 🔧 FIX 7 — Remove Same-Domain Blocking | Update tests, keep `isSameDomainUrl()` for info only |
| FIX-8 | § 🔧 FIX 8 — Maintain Performance | Keep DomBatcher, viewport scanning, SeenUrlSet, etc. |

---

## 🏗 Sprint 1 — Core Pipeline & Element Mapping Fixes

**Theme:** Fix the URL extraction pipeline so every detected URL carries a valid `sourceElement` reference.

### Task 1.1 — Add `sourceElement` to `_extractCurrentPageUrl()`

| Field | Value |
|---|---|
| **File** | `apps/browser-extension/src/content/url-extractor.ts` |
| **Change** | Add `sourceElement: document.body` to the `ExtractedUrlInfo` object in `_extractCurrentPageUrl()` (around line 265) |
| **Owner Agent** | **Agent-Alpha** (Core Pipeline) — owns `url-extractor.ts` |
| **Reviewer Agent** | **Agent-Beta** (UI/Badge System) — consumes `sourceElement` for badge injection |
| **Dependencies** | None |
| **Effort Estimate** | Small (1-2 lines change) |

#### Subtasks

| # | Subtask | Owner | Guard Rails |
|---|---------|-------|-------------|
| 1.1.1 | Locate `_extractCurrentPageUrl()` method in `url-extractor.ts` | Agent-Alpha | Must not break backward compatibility of `ExtractedUrlInfo` interface (RULE-P2 in AGENT_BROWSER_ALPHA_CORE_PIPELINE.md) |
| 1.1.2 | Add `sourceElement: document.body` to the returned `ExtractedUrlInfo` | Agent-Alpha | `document.body` must exist at time of call — verify initialization order |
| 1.1.3 | Verify `document.body` is not null before assignment | Agent-Alpha | Add nullish coalescing: `sourceElement: document.body ?? undefined` |
| 1.1.4 | Run unit tests for URL extraction | Agent-Alpha | All existing tests must pass; no regression in badge injection (Quality Gate: AGENT_BROWSER_ALPHA_CORE_PIPELINE.md §4) |

### Task 1.2 — Add `sourceElement` to `_onLocationChanged()`

| Field | Value |
|---|---|
| **File** | `apps/browser-extension/src/content/url-extractor.ts` |
| **Change** | Add `sourceElement: document.body` to the `ExtractedUrlInfo` object in `_onLocationChanged()` (around line 337) |
| **Owner Agent** | **Agent-Alpha** (Core Pipeline) |
| **Reviewer Agent** | **Agent-Beta** (UI/Badge System) |
| **Dependencies** | None |
| **Effort Estimate** | Small (1-2 lines change) |

#### Subtasks

| # | Subtask | Owner | Guard Rails |
|---|---------|-------|-------------|
| 1.2.1 | Locate `_onLocationChanged()` method in `url-extractor.ts` | Agent-Alpha | Must handle SPA navigation events correctly |
| 1.2.2 | Add `sourceElement: document.body` to the returned `ExtractedUrlInfo` | Agent-Alpha | SPA navigation may occur after DOM changes — verify `document.body` is still valid |
| 1.2.3 | Verify SPA navigation does not cause stale `document.body` reference | Agent-Alpha | Test with SPA frameworks (React, Vue, Angular) |
| 1.2.4 | Run unit tests for location change extraction | Agent-Alpha | All existing tests must pass |

### Task 1.3 — Add `document.body` Fallback in Phase 2 Callback

| Field | Value |
|---|---|
| **File** | `apps/browser-extension/src/content/index.ts` |
| **Change** | Replace `if (info.sourceElement)` guard with `const element = info.sourceElement ?? document.body` (around line 1073) |
| **Owner Agent** | **Agent-Alpha** (Core Pipeline) — owns `index.ts` |
| **Reviewer Agent** | **Agent-Beta** (UI/Badge System) — owns `linkShield.injectBadge()` |
| **Dependencies** | Task 1.1, Task 1.2 |
| **Effort Estimate** | Small (2-3 lines change) |

#### Subtasks

| # | Subtask | Owner | Guard Rails |
|---|---------|-------|-------------|
| 1.3.1 | Locate Phase 2 callback in `index.ts` (around line 1073) | Agent-Alpha | Must not change the callback signature or break existing consumers |
| 1.3.2 | Replace `if (info.sourceElement)` with `const element = info.sourceElement ?? document.body` | Agent-Alpha | `document.body` fallback must only be used when `sourceElement` is undefined/null |
| 1.3.3 | Verify `DIAG.badgesInjected` counter increments correctly | Agent-Alpha | Diagnostic counter must reflect actual badge injections |
| 1.3.4 | Run unit tests for Phase 2 callback | Agent-Alpha | All existing tests must pass |

### Task 1.4 — Add `document.body` Fallback in Phase 3 Callback

| Field | Value |
|---|---|
| **File** | `apps/browser-extension/src/content/index.ts` |
| **Change** | Same pattern as Task 1.3 but in Phase 3 callback (around line 1231) |
| **Owner Agent** | **Agent-Alpha** (Core Pipeline) |
| **Reviewer Agent** | **Agent-Beta** (UI/Badge System) |
| **Dependencies** | Task 1.3 |
| **Effort Estimate** | Small (2-3 lines change) |

#### Subtasks

| # | Subtask | Owner | Guard Rails |
|---|---------|-------|-------------|
| 1.4.1 | Locate Phase 3 callback in `index.ts` (around line 1231) | Agent-Alpha | Phase 3 runs after Phase 2 — ensure no race condition |
| 1.4.2 | Apply same `document.body` fallback pattern | Agent-Alpha | Must match Phase 2 implementation exactly |
| 1.4.3 | Verify no duplicate badge injection for same URL | Agent-Alpha | `SeenUrlSet` deduplication must prevent double-injection |
| 1.4.4 | Run unit tests for Phase 3 callback | Agent-Alpha | All existing tests must pass |

### Task 1.5 — Add `document.body` Fallback in ProactiveObserver Callback

| Field | Value |
|---|---|
| **File** | `apps/browser-extension/src/content/index.ts` |
| **Change** | Same pattern in ProactiveObserver callback (around line 1103) |
| **Owner Agent** | **Agent-Alpha** (Core Pipeline) |
| **Reviewer Agent** | **Agent-Delta** (Observer/Scanner) — owns `proactive-observer.ts` |
| **Dependencies** | Task 1.3 |
| **Effort Estimate** | Small (2-3 lines change) |

#### Subtasks

| # | Subtask | Owner | Guard Rails |
|---|---------|-------|-------------|
| 1.5.1 | Locate ProactiveObserver callback in `index.ts` (around line 1103) | Agent-Alpha | ProactiveObserver may fire before Phase 2 completes |
| 1.5.2 | Apply same `document.body` fallback pattern | Agent-Alpha | Must handle case where `document.body` is not yet available |
| 1.5.3 | Verify proactive URL extraction still works | Agent-Delta | Text-URL extraction must be preserved (RULE-P6 in AGENT_BROWSER_DELTA_OBSERVER_SCANNER.md) |
| 1.5.4 | Run unit tests for proactive observer callback | Agent-Alpha + Agent-Delta | All existing tests must pass |

### Sprint 1 Exit Criteria

- [ ] All 5 tasks completed and merged
- [ ] `urlsDiscovered > 0` in `__PHISHGUARD_DIAG` console output
- [ ] `badgesInjected > 0` in `__PHISHGUARD_DIAG` console output
- [ ] All unit tests pass (URL extraction, index.ts callbacks)
- [ ] No regression in existing badge injection tests
- [ ] Performance: no new `querySelectorAll` calls introduced
- [ ] Cross-agent review completed (Agent-Alpha → Agent-Beta, Agent-Delta)

---

## 🏗 Sprint 2 — Badge Injection & UI System Fixes

**Theme:** Fix the `LinkShield` badge injection logic so badges are created for all URLs and Pending state is rendered immediately.

### Task 2.1 — Remove `maxBadgesPerBatch` Early-Exit in `injectBadge()`

| Field | Value |
|---|---|
| **File** | `apps/browser-extension/src/content/link-shield.ts` |
| **Change** | Remove the `if (this.badgeCount >= this.config.maxBadgesPerBatch) return false;` check (around line 461) |
| **Owner Agent** | **Agent-Beta** (UI/Badge System) — owns `link-shield.ts` |
| **Reviewer Agent** | **Agent-Alpha** (Core Pipeline) — owns the extraction pipeline that feeds badges |
| **Dependencies** | Sprint 1 (element mapping must be fixed first) |
| **Effort Estimate** | Small (1-2 lines removed) |

#### Subtasks

| # | Subtask | Owner | Guard Rails |
|---|---------|-------|-------------|
| 2.1.1 | Locate `maxBadgesPerBatch` check in `injectBadge()` | Agent-Beta | Must not remove any other early-exit conditions |
| 2.1.2 | Remove the check and add inline comment explaining removal | Agent-Beta | Comment must reference `Extension_ready.md` Fix #3 |
| 2.1.3 | Verify badge count is no longer capped | Agent-Beta | Test with 50+ links on a single page |
| 2.1.4 | Run unit tests for `injectBadge()` | Agent-Beta | All existing tests must pass; update tests that expected capped behavior |

### Task 2.2 — Update `isThreatLevel()` to Not Exclude 'Pending'

| Field | Value |
|---|---|
| **File** | `apps/browser-extension/src/content/link-shield.ts` |
| **Change** | Remove `'Pending'` from the exclusion list in `isThreatLevel()` (around line 352) |
| **Owner Agent** | **Agent-Beta** (UI/Badge System) |
| **Reviewer Agent** | **Agent-Foxtrot** (Background/WASM Bridge) — owns scan result delivery |
| **Dependencies** | None |
| **Effort Estimate** | Small (1 line change) |

#### Subtasks

| # | Subtask | Owner | Guard Rails |
|---|---------|-------|-------------|
| 2.2.1 | Locate `isThreatLevel()` method in `link-shield.ts` | Agent-Beta | Must not change the method signature |
| 2.2.2 | Remove `riskLevel !== 'Pending'` from the exclusion check | Agent-Beta | Pending badges should be kept until scan results arrive |
| 2.2.3 | Verify Pending badges are no longer removed by `applyResultToBadge()` | Agent-Beta | Test with simulated scan results |
| 2.2.4 | Run unit tests for `isThreatLevel()` | Agent-Beta | All existing tests must pass |

### Task 2.3 — Update `applyResultToBadge()` to Handle Pending Correctly

| Field | Value |
|---|---|
| **File** | `apps/browser-extension/src/content/link-shield.ts` |
| **Change** | Replace `isThreatLevel()` check with explicit risk level comparisons (around line 682) |
| **Owner Agent** | **Agent-Beta** (UI/Badge System) |
| **Reviewer Agent** | **Agent-Alpha** (Core Pipeline) |
| **Dependencies** | Task 2.2 |
| **Effort Estimate** | Medium (10-15 lines change) |

#### Subtasks

| # | Subtask | Owner | Guard Rails |
|---|---------|-------|-------------|
| 2.3.1 | Locate `applyResultToBadge()` method in `link-shield.ts` | Agent-Beta | Must preserve existing behavior for Safe/Low/Medium/High/Critical |
| 2.3.2 | Replace `if (!this.isThreatLevel(entry.riskLevel))` with explicit `Safe`/`Low` check | Agent-Beta | Use `entry.riskLevel === 'Safe' \|\| entry.riskLevel === 'Low'` |
| 2.3.3 | Add explicit `Pending` case that returns early (keeps badge) | Agent-Beta | Pending badges must remain visible until scan completes |
| 2.3.4 | Verify behavior matrix: Safe→remove, Low→remove, Pending→keep, Medium+→update | Agent-Beta | Test all 5 risk levels |
| 2.3.5 | Run unit tests for `applyResultToBadge()` | Agent-Beta | All existing tests must pass |

### Task 2.4 — Update Same-Domain Test to Expect Badge Creation

| Field | Value |
|---|---|
| **File** | `apps/browser-extension/src/content/link-shield.test.ts` |
| **Change** | Update the "should skip badge injection for same-domain URLs" test to expect badge creation (around line 263) |
| **Owner Agent** | **Agent-Beta** (UI/Badge System) |
| **Reviewer Agent** | **Agent-Alpha** (Core Pipeline) |
| **Dependencies** | None |
| **Effort Estimate** | Small (update existing test) |

#### Subtasks

| # | Subtask | Owner | Guard Rails |
|---|---------|-------|-------------|
| 2.4.1 | Locate same-domain test in `link-shield.test.ts` | Agent-Beta | Must not delete the test — update it to reflect new behavior |
| 2.4.2 | Rename test to "should inject badge for same-domain URLs" | Agent-Beta | Test name must accurately describe new behavior |
| 2.4.3 | Update assertion from `expect(result).toBe(false)` to `expect(result).toBe(true)` | Agent-Beta | Must also verify badge host is created |
| 2.4.4 | Run all link-shield tests | Agent-Beta | All tests must pass |

### Task 2.5 — Keep `isSameDomainUrl()` for Informational Use Only

| Field | Value |
|---|---|
| **File** | `apps/browser-extension/src/content/link-shield.ts` |
| **Change** | Add comment that `isSameDomainUrl()` is informational only — no longer used for blocking (around line 322) |
| **Owner Agent** | **Agent-Beta** (UI/Badge System) |
| **Reviewer Agent** | **Agent-Alpha** (Core Pipeline) |
| **Dependencies** | Task 2.4 |
| **Effort Estimate** | Trivial (comment-only change) |

#### Subtasks

| # | Subtask | Owner | Guard Rails |
|---|---------|-------|-------------|
| 2.5.1 | Locate `isSameDomainUrl()` method in `link-shield.ts` | Agent-Beta | Must not delete the method — may be useful for future analytics |
| 2.5.2 | Add JSDoc comment: `@deprecated Used for informational purposes only. Not used for blocking.` | Agent-Beta | Must reference `Extension_ready.md` Fix #7 |
| 2.5.3 | Verify no code path calls `isSameDomainUrl()` for blocking | Agent-Beta | Search all references in `link-shield.ts` |
| 2.5.4 | Run unit tests | Agent-Beta | All tests must pass |

### Sprint 2 Exit Criteria

- [ ] All 5 tasks completed and merged
- [ ] Badge appears instantly (grey, "Scanning...") when a link is discovered
- [ ] Badge updates to correct colour when scan results arrive
- [ ] Safe/Low results remove the badge
- [ ] Pending badges are kept until scan completes
- [ ] Same-domain URLs get badges
- [ ] No limit on badge count per batch
- [ ] All unit tests pass
- [ ] Cross-agent review completed (Agent-Beta → Agent-Alpha, Agent-Foxtrot)

---

## 🏗 Sprint 3 — Stream Handling & Background Fixes

**Theme:** Fix the streamed result handling so chunks are processed correctly and callbacks always fire.

### Task 3.1 — Add Guard Against Stale Stream Completion in `processChunk()`

| Field | Value |
|---|---|
| **File** | `apps/browser-extension/src/content/messenger.ts` |
| **Change** | Add `if (this._streamComplete && chunkIndex > 0) { return; }` guard before processing (around line 167) |
| **Owner Agent** | **Agent-Foxtrot** (Background/WASM Bridge) — owns message streaming |
| **Reviewer Agent** | **Agent-Beta** (UI/Badge System) — consumes stream results |
| **Dependencies** | None |
| **Effort Estimate** | Small (3-5 lines change) |

#### Subtasks

| # | Subtask | Owner | Guard Rails |
|---|---------|-------|-------------|
| 3.1.1 | Locate `processChunk()` method in `messenger.ts` | Agent-Foxtrot | Must understand the full stream lifecycle |
| 3.1.2 | Add stale stream completion guard before the "Detect new stream" block | Agent-Foxtrot | Guard must only apply to `chunkIndex > 0` — chunkIndex 0 resets the stream |
| 3.1.3 | Verify guard does not block valid chunks from a new stream | Agent-Foxtrot | Test with multiple sequential scans |
| 3.1.4 | Run unit tests for `StreamedResultAccumulator` | Agent-Foxtrot | All existing tests must pass |

### Task 3.2 — Ensure Callback Fires Even on Empty Results

| Field | Value |
|---|---|
| **File** | `apps/browser-extension/src/content/messenger.ts` |
| **Change** | Add callback invocation even when `_accumulated.size === 0` (around line 204) |
| **Owner Agent** | **Agent-Foxtrot** (Background/WASM Bridge) |
| **Reviewer Agent** | **Agent-Beta** (UI/Badge System) |
| **Dependencies** | Task 3.1 |
| **Effort Estimate** | Small (3-5 lines change) |

#### Subtasks

| # | Subtask | Owner | Guard Rails |
|---|---------|-------|-------------|
| 3.2.1 | Locate the callback invocation block in `processChunk()` | Agent-Foxtrot | Must not break existing callback logic |
| 3.2.2 | Add callback invocation for empty results | Agent-Foxtrot | Empty results callback must still trigger badge cleanup |
| 3.2.3 | Verify badge cleanup occurs when empty results arrive | Agent-Beta | Test with scan that returns no results |
| 3.2.4 | Run unit tests for stream accumulator | Agent-Foxtrot | All existing tests must pass |

### Task 3.3 — Verify Background Chunking Works Correctly

| Field | Value |
|---|---|
| **File** | `apps/browser-extension/src/background/index.ts` |
| **Change** | **No code change** — verify existing chunking logic works with the fixed stream handler |
| **Owner Agent** | **Agent-Foxtrot** (Background/WASM Bridge) |
| **Reviewer Agent** | **Agent-Beta** (UI/Badge System) |
| **Dependencies** | Task 3.1, Task 3.2 |
| **Effort Estimate** | Verification only |

#### Subtasks

| # | Subtask | Owner | Guard Rails |
|---|---------|-------|-------------|
| 3.3.1 | Verify `handleBatchScan()` sends chunks with correct `chunkIndex` and `totalChunks` | Agent-Foxtrot | Each chunk must include metadata (RULE-P3 in AGENT_BROWSER_FOXTROT_BACKGROUND_WASM.md) |
| 3.3.2 | Verify 50ms delay between chunks is maintained | Agent-Foxtrot | Delay prevents content script from being overwhelmed |
| 3.3.3 | Verify no results are lost across all test runs | Agent-Foxtrot | Test with 200+ URLs in a single batch |
| 3.3.4 | Verify badges update incrementally as chunks arrive | Agent-Beta | Each chunk should trigger badge updates for the URLs in that chunk |

### Task 3.4 — Handle Tab Closure Mid-Stream Gracefully

| Field | Value |
|---|---|
| **File** | `apps/browser-extension/src/background/index.ts` |
| **Change** | **No code change** — verify existing `chrome.tabs.sendMessage` error handling works |
| **Owner Agent** | **Agent-Foxtrot** (Background/WASM Bridge) |
| **Reviewer Agent** | **Agent-Infrastructure/CI** — may add CI test |
| **Dependencies** | None |
| **Effort Estimate** | Verification only |

#### Subtasks

| # | Subtask | Owner | Guard Rails |
|---|---------|-------|-------------|
| 3.4.1 | Verify `chrome.tabs.sendMessage` errors are caught (RULE-P2 in AGENT_BROWSER_FOXTROT_BACKGROUND_WASM.md) | Agent-Foxtrot | Must not throw unhandled promise rejections |
| 3.4.2 | Verify no console errors when tab is closed mid-stream | Agent-Foxtrot | Test by closing tab during scan |
| 3.4.3 | Document error handling behavior | Agent-Foxtrot | Add inline comments explaining the guard |

### Sprint 3 Exit Criteria

- [ ] All 4 tasks completed and verified
- [ ] No "Received chunk after stream completion" errors
- [ ] Callback fires even when scan returns zero results
- [ ] Badges update incrementally as chunks arrive
- [ ] No unhandled promise rejections when tab is closed mid-stream
- [ ] All unit tests pass
- [ ] Cross-agent review completed (Agent-Foxtrot → Agent-Beta)

---

## 🏗 Sprint 4 — Performance Guardrails & Cross-Browser Validation

**Theme:** Ensure all performance optimizations are preserved and cross-browser compatibility is validated.

### Task 4.1 — Verify DomBatcher Usage in All Badge DOM Operations

| Field | Value |
|---|---|
| **File** | `apps/browser-extension/src/content/link-shield.ts` |
| **Change** | **No code change** — audit and document that all badge DOM operations use `DomBatcher.scheduleSync()` |
| **Owner Agent** | **Agent-Beta** (UI/Badge System) |
| **Reviewer Agent** | **Agent-Delta** (Observer/Scanner) — owns DOM observation |
| **Dependencies** | Sprint 2 |
| **Effort Estimate** | Audit only |

#### Subtasks

| # | Subtask | Owner | Guard Rails |
|---|---------|-------|-------------|
| 4.1.1 | Audit all DOM writes in `link-shield.ts` | Agent-Beta | Every DOM write must go through `DomBatcher` (RULE-P1 in AGENT_BROWSER_BETA_UI_BADGE.md) |
| 4.1.2 | Document that layout recalculations are < 10 on page load | Agent-Beta | Use Chrome DevTools Performance tab to verify |
| 4.1.3 | Document that no forced reflows occur from badge injection | Agent-Beta | Verify with Layout Shift tracking in Chrome |
| 4.1.4 | Add inline documentation confirming DomBatcher usage | Agent-Beta | Reference `Extension_ready.md` Fix #8 |

### Task 4.2 — Verify Viewport-Only Scanning is Preserved

| Field | Value |
|---|---|
| **File** | `apps/browser-extension/src/content/proactive-observer.ts` |
| **Change** | **No code change** — verify `scanExistingDom()` only scans visible viewport |
| **Owner Agent** | **Agent-Delta** (Observer/Scanner) |
| **Reviewer Agent** | **Agent-Alpha** (Core Pipeline) |
| **Dependencies** | None |
| **Effort Estimate** | Audit only |

#### Subtasks

| # | Subtask | Owner | Guard Rails |
|---|---------|-------|-------------|
| 4.2.1 | Verify `scanExistingDom()` uses `isElementInViewport()` check | Agent-Delta | Must not scan elements outside visible viewport |
| 4.2.2 | Verify `isElementInViewport()` handles zero-dimension elements correctly | Agent-Delta | Zero-dimension elements should return `true` (as documented in Extension_ready.md) |
| 4.2.3 | Document viewport scanning behavior | Agent-Delta | Add inline comments explaining the optimization |
| 4.2.4 | Verify no `querySelectorAll` loops outside `DomScanner` | Agent-Delta | Single `querySelectorAll` rule (RULE-P1 in AGENT_BROWSER_DELTA_OBSERVER_SCANNER.md) |

### Task 4.3 — Verify Three-Phase Initialization Order

| Field | Value |
|---|---|
| **File** | `apps/browser-extension/src/content/index.ts` |
| **Change** | **No code change** — verify Phase 1 → Phase 2 → Phase 3 order is maintained |
| **Owner Agent** | **Agent-Alpha** (Core Pipeline) |
| **Reviewer Agent** | **Agent-Charlie** (Configuration/Manifest) — owns `run_at` timing |
| **Dependencies** | None |
| **Effort Estimate** | Audit only |

#### Subtasks

| # | Subtask | Owner | Guard Rails |
|---|---------|-------|-------------|
| 4.3.1 | Verify Phase 1 initializes critical systems first | Agent-Alpha | Phase 1 must complete before Phase 2 starts |
| 4.3.2 | Verify Phase 2 runs immediately (not deferred) | Agent-Alpha | Phase 2 must not use `requestIdleCallback` |
| 4.3.3 | Verify Phase 3 initializes social adaptors last | Agent-Alpha | Phase 3 must not block Phase 1 or Phase 2 |
| 4.3.4 | Document initialization timing with `performance.mark()` | Agent-Alpha | Add warning log if initialization exceeds 50ms |

### Task 4.4 — Cross-Browser Compatibility Validation

| Field | Value |
|---|---|
| **File** | `manifest.json` + cross-browser config |
| **Change** | **No code change** — verify compatibility with Chrome, Edge, Firefox, Safari |
| **Owner Agent** | **Agent-Charlie** (Configuration/Manifest) |
| **Reviewer Agent** | **Agent-Alpha** (Core Pipeline), **Agent-Beta** (UI/Badge System) |
| **Dependencies** | Sprints 1-3 |
| **Effort Estimate** | Testing only |

#### Subtasks

| # | Subtask | Owner | Guard Rails |
|---|---------|-------|-------------|
| 4.4.1 | Verify Manifest V3 compliance for Chrome/Edge | Agent-Charlie | Must maintain MV3 compliance (RULE-P1 in AGENT_BROWSER_CHARLIE_CONFIG.md) |
| 4.4.2 | Verify Firefox Manifest V2 compatibility | Agent-Charlie | Must support Firefox where MV3 is not required |
| 4.4.3 | Verify Safari `requestIdleCallback` fallback | Agent-Charlie | Safari may not support `requestIdleCallback` — use `setTimeout` fallback |
| 4.4.4 | Verify iframe early-exit logic works | Agent-Charlie | Content script must exit early in iframes (RULE-P2 in AGENT_BROWSER_CHARLIE_CONFIG.md) |
| 4.4.5 | Verify no console errors on iframe-heavy pages | Agent-Charlie | Test with pages containing 50+ iframes |

### Task 4.5 — Verify Edge Cases

| Field | Value |
|---|---|
| **Files** | Multiple — `dom-scanner.ts`, `background/index.ts`, `link-shield.ts` |
| **Change** | **No code change** — document edge case handling |
| **Owner Agent** | **All Browser Extension Agents** |
| **Reviewer Agent** | **Agent-Infrastructure/CI** |
| **Dependencies** | Sprints 1-3 |
| **Effort Estimate** | Documentation only |

#### Subtasks

| # | Subtask | Owner | Guard Rails |
|---|---------|-------|-------------|
| 4.5.1 | Document edge cases for `dom-scanner.ts` (0 links, 500+ links, SPA navigation, rapid scroll, JS-heavy content) | Agent-Delta | Each edge case must have expected behavior and verification notes |
| 4.5.2 | Document edge cases for `background/index.ts` (tab backgrounded, network offline, extension update mid-session) | Agent-Foxtrot | Each edge case must have expected behavior and verification notes |
| 4.5.3 | Document edge cases for `link-shield.ts` (element removed before badge injection, rapid scan results, duplicate URLs) | Agent-Beta | Each edge case must have expected behavior and verification notes |
| 4.5.4 | Document edge cases for `url-extractor.ts` (malformed URLs, data URLs, javascript: URLs, blob URLs) | Agent-Alpha | Each edge case must have expected behavior and verification notes |

### Sprint 4 Exit Criteria

- [ ] All 5 tasks completed and verified
- [ ] DomBatcher usage confirmed in all badge DOM operations
- [ ] Viewport-only scanning confirmed
- [ ] Three-phase initialization order confirmed
- [ ] Cross-browser compatibility validated (Chrome, Edge, Firefox, Safari)
- [ ] All edge cases documented
- [ ] No performance regression (layout recalculations < 10, no forced reflows)
- [ ] No console errors on any test page

---

## 🏗 Sprint 5 — Integration Testing & Release Gate

**Theme:** End-to-end validation that all fixes work together and the system meets the "Fast + Visible + Accurate" principle.

### Task 5.1 — End-to-End Integration Test

| Field | Value |
|---|---|
| **Scope** | Full content script pipeline: URL extraction → badge injection → scan → result application |
| **Owner Agent** | **Agent-Alpha** (Core Pipeline) — lead |
| **Supporting Agents** | **Agent-Beta**, **Agent-Delta**, **Agent-Foxtrot** |
| **Dependencies** | Sprints 1-4 |
| **Effort Estimate** | 2-3 days |

#### Subtasks

| # | Subtask | Owner | Guard Rails |
|---|---------|-------|-------------|
| 5.1.1 | Create integration test that simulates full pipeline | Agent-Alpha | Test must run on `http://localhost` test page |
| 5.1.2 | Verify `urlsDiscovered > 0` via `__PHISHGUARD_DIAG` | Agent-Alpha | Diagnostic counter must be accessible from console |
| 5.1.3 | Verify `badgesInjected > 0` via `__PHISHGUARD_DIAG` | Agent-Beta | Diagnostic counter must reflect actual badge injections |
| 5.1.4 | Verify badge appears instantly (grey, "Scanning...") | Agent-Beta | Measure time from URL discovery to badge appearance |
| 5.1.5 | Verify badge updates to correct colour when scan results arrive | Agent-Beta | Test with Safe, Low, Medium, High, Critical results |
| 5.1.6 | Verify Safe/Low results remove the badge | Agent-Beta | Badge must be removed within 2 frames of result arrival |
| 5.1.7 | Verify no lag on page load | All | Page load must not be perceptibly delayed |
| 5.1.8 | Verify no console errors | All | No "Uncaught (in promise)" or "channel closed" errors |

### Task 5.2 — Performance Benchmark Validation

| Field | Value |
|---|---|
| **Scope** | Measure initialization time, badge injection time, layout recalculations |
| **Owner Agent** | **Agent-Beta** (UI/Badge System) — lead |
| **Supporting Agents** | **Agent-Alpha**, **Agent-Delta** |
| **Dependencies** | Sprint 4 |
| **Effort Estimate** | 1-2 days |

#### Subtasks

| # | Subtask | Owner | Guard Rails |
|---|---------|-------|-------------|
| 5.2.1 | Measure Phase 1 + Phase 2 combined initialization time | Agent-Alpha | Must be < 50ms total; log warning if exceeded |
| 5.2.2 | Measure badge injection time per element | Agent-Beta | Must be < 2 frames (32ms at 60fps) |
| 5.2.3 | Measure layout recalculations on page load | Agent-Beta | Must be < 10 recalculations |
| 5.2.4 | Measure forced reflows from badge injection | Agent-Beta | Must be 0 forced reflows |
| 5.2.5 | Document benchmark results in `docs/browser/PERFORMANCE_BENCHMARKS.md` | Agent-Beta | Results must be reproducible |

### Task 5.3 — CI Pipeline Integration

| Field | Value |
|---|---|
| **Scope** | Add CI jobs for extension build, TypeScript tests, and no-regression checks |
| **Owner Agent** | **Agent-Infrastructure/CI** |
| **Supporting Agents** | **Agent-Alpha**, **Agent-Beta**, **Agent-Foxtrot** |
| **Dependencies** | Sprints 1-4 |
| **Effort Estimate** | 2-3 days |

#### Subtasks

| # | Subtask | Owner | Guard Rails |
|---|---------|-------|-------------|
| 5.3.1 | Wire extension build and TypeScript test jobs in CI | Agent-Infrastructure/CI | Must run on every PR (RULE-CI-1 in AGENT_INFRASTRUCTURE_CICD.md) |
| 5.3.2 | Add no-telemetry dependency check for extension build | Agent-Infrastructure/CI | Must fail build if telemetry/analytics SDK detected (RULE-CI-3) |
| 5.3.3 | Add no-network scanner test for extension | Agent-Infrastructure/CI | Must assert scanner crates have no network-capable dependencies (RULE-CI-2) |
| 5.3.4 | Add extension package size check | Agent-Infrastructure/CI | Must not exceed target size |
| 5.3.5 | Add benchmark regression check | Agent-Infrastructure/CI | Must fail if performance regresses beyond threshold |

### Task 5.4 — Release Gate Validation

| Field | Value |
|---|---|
| **Scope** | Final validation against all Extension_ready.md criteria |
| **Owner Agent** | **APEX** (Orchestrator) — final sign-off |
| **Supporting Agents** | All Browser Extension Agents |
| **Dependencies** | Tasks 5.1-5.3 |
| **Effort Estimate** | 1 day |

#### Subtasks

| # | Subtask | Owner | Guard Rails |
|---|---------|-------|-------------|
| 5.4.1 | Verify `urlsDiscovered > 0` on test page | Agent-Alpha | Check via `__PHISHGUARD_DIAG` in console |
| 5.4.2 | Verify `badgesInjected > 0` on test page | Agent-Beta | Check via `__PHISHGUARD_DIAG` in console |
| 5.4.3 | Verify badge appears instantly (grey) when link discovered | Agent-Beta | Visual inspection + timing measurement |
| 5.4.4 | Verify badge updates to correct colour on scan result | Agent-Beta | Test all 5 risk levels |
| 5.4.5 | Verify Safe/Low results remove the badge | Agent-Beta | Badge must disappear within 2 frames |
| 5.4.6 | Verify no lag on page load | All | No perceptible delay |
| 5.4.7 | Verify no console errors | All | No "Uncaught (in promise)" or "channel closed" |
| 5.4.8 | Verify works on `http://localhost` and real websites | All | Test on 5+ real websites |

### Sprint 5 Exit Criteria

- [ ] All 4 tasks completed and merged
- [ ] End-to-end integration test passes
- [ ] Performance benchmarks meet targets (init < 50ms, badge < 2 frames, layout recalc < 10)
- [ ] CI pipeline includes extension build, TypeScript tests, no-telemetry check, no-network check
- [ ] Release gate validation passes all 8 criteria
- [ ] All cross-agent reviews completed
- [ ] APEX final sign-off obtained

---

## ✅ Validation Matrix — Alignment with Extension_ready.md

This section proves that every fix identified in `Extension_ready.md` is addressed by at least one task in this plan.

| Extension_ready.md Fix | Sprint | Task(s) | Validation |
|------------------------|--------|---------|------------|
| **FIX-1:** Enforce Valid Environment | Sprint 4 | 4.4.4 (iframe early-exit), 4.4.5 (iframe-heavy pages) | Extension tested on `http://localhost`, not `file://`. CI enforces test environment. |
| **FIX-2:** Guarantee Element Mapping | Sprint 1 | 1.1.1-1.1.4, 1.2.1-1.2.4 | `sourceElement: document.body` added to `_extractCurrentPageUrl()` and `_onLocationChanged()`. Verified by unit tests. |
| **FIX-3:** Fix Badge Injection Logic | Sprint 2 | 2.1.1-2.1.4, 2.2.1-2.2.4 | `maxBadgesPerBatch` removed. `isThreatLevel()` no longer excludes 'Pending'. Verified by unit tests. |
| **FIX-4:** Enable Pending State UI | Sprint 1 | 1.3.1-1.3.4, 1.4.1-1.4.4, 1.5.1-1.5.4 | `document.body` fallback added to Phase 2, Phase 3, and ProactiveObserver callbacks. Verified by `badgesInjected > 0`. |
| **FIX-5:** Fix Stream Handling | Sprint 3 | 3.1.1-3.1.4, 3.2.1-3.2.4 | Stale stream completion guard added. Empty results callback fires. Verified by unit tests. |
| **FIX-6:** Fix Result Application | Sprint 2 | 2.3.1-2.3.5 | `applyResultToBadge()` uses explicit risk level comparisons. Pending badges kept. Verified by behavior matrix test. |
| **FIX-7:** Remove Same-Domain Blocking | Sprint 2 | 2.4.1-2.4.4, 2.5.1-2.5.4 | Same-domain test updated to expect badge creation. `isSameDomainUrl()` deprecated for informational use only. |
| **FIX-8:** Maintain Performance | Sprint 4 | 4.1.1-4.1.4, 4.2.1-4.2.4, 4.3.1-4.3.4 | DomBatcher usage audited. Viewport-only scanning confirmed. Three-phase initialization verified. |

### Alignment with Resolution Plan (`docs/IMPLEMENTATION_PLAN.md`)

| IMPLEMENTATION_PLAN.md Section | Alignment |
|-------------------------------|-----------|
| **§2 — Planning Assumptions** | All fixes respect offline-first constraint. No new network calls introduced. |
| **§3 — Delivery Strategy** | Sprint-based delivery matches the phased approach. Browser extension fixes are Phase 2 (Sprints 7-10). |
| **§4 — Sprint Structure** | Each sprint has clear exit criteria, matching the plan's definition of done. |
| **§5 — Quality Gates** | CI integration in Sprint 5 aligns with the plan's quality gate requirements. |

### Alignment with Technical Architecture (`docs/TECHNICAL_ARCHITECTURE_DOCUMENT.md`)

| TAD Section | Alignment |
|-------------|-----------|
| **§4 — Architecture Overview** | Content script pipeline (URL extraction → badge injection → scan → result) is preserved and fixed, not rewritten. |
| **§5 — Component Design** | LinkShield, UrlExtractor, ProactiveObserver, DomBatcher components are fixed in place, not restructured. |
| **§6 — Data Flow** | URL → WASM scan → RiskDecision → Badge update flow is preserved. No architecture changes. |
| **§7 — Performance Requirements** | Viewport-only scanning, DomBatcher batching, and three-phase initialization are explicitly preserved (FIX-8). |

### Alignment with APEX Orchestrator (`.agents/APEX.md`)

| APEX Rule | Alignment |
|-----------|-----------|
| **RULE-P1** (No network in scanner) | All fixes operate entirely within content script. No new network calls. |
| **RULE-P2** (No telemetry) | No telemetry SDKs added. Diagnostic counters are console-only, not transmitted. |
| **RULE-B1** (No cross-boundary changes) | All fixes are within `apps/browser-extension/`. No changes to `crates/`, `backend/`, etc. |
| **RULE-B2** (Versioned interfaces) | `ExtractedUrlInfo` interface is backward-compatible (`sourceElement` remains optional). |
| **§6 — Sprint Alignment** | These fixes align with Phase 2 (Browser MVP, Sprints 7-10). |

---

## 🛡 Guard Rails & Non-Negotiables

### Must Do

| # | Guard Rail | Enforced By | Violation Consequence |
|---|------------|-------------|----------------------|
| G-1 | All badge DOM operations must use `DomBatcher.scheduleSync()` | Agent-Beta code review | Layout thrashing → blocked PR |
| G-2 | Viewport-only scanning must be preserved | Agent-Delta code review | Performance regression → blocked PR |
| G-3 | Three-phase initialization order must not change | Agent-Alpha code review | Race conditions → blocked PR |
| G-4 | `SeenUrlSet` deduplication must be preserved | Agent-Alpha code review | Duplicate scans → blocked PR |
| G-5 | `StreamedResultAccumulator` chunk handling must be preserved | Agent-Foxtrot code review | Lost results → blocked PR |
| G-6 | No new `querySelectorAll` calls outside `DomScanner` | Agent-Delta code review | Performance regression → blocked PR |
| G-7 | All unit tests must pass before merge | CI pipeline | CI failure → blocked merge |
| G-8 | Cross-agent review required for all changes | PR review process | Missing review → blocked merge |

### Must Not Do

| # | Guard Rail | Rationale |
|---|------------|-----------|
| N-1 | No architecture rewrite | All fixes are targeted. Full rewrites introduce new bugs. |
| N-2 | No full-file replacements | Only specific lines changed. Full replacements lose git history. |
| N-3 | No DOM-wide scans | Viewport-only scanning is a critical performance optimization. |
| N-4 | No guessing fixes | Every fix must be traceable to a root cause in `Extension_ready.md`. |
| N-5 | Do NOT remove `DomBatcher` scheduling | Prevents layout thrashing. |
| N-6 | Do NOT remove `SeenUrlSet` deduplication | Prevents duplicate URL scans. |
| N-7 | Do NOT remove `StreamedResultAccumulator` | Handles chunked scan results. |
| N-8 | Do NOT change three-phase initialization order | Phase 1 → Phase 2 → Phase 3 is critical for correct startup. |
| N-9 | Do NOT add network calls to scanner paths | Violates RULE-P1 (offline-first constraint). |
| N-10 | Do NOT add telemetry/analytics SDKs | Violates RULE-P2 (no telemetry). |

### Agent Ownership Matrix

| Agent | Owns | Reviews | Is Reviewed By |
|-------|------|---------|----------------|
| **Agent-Alpha** (Core Pipeline) | `url-extractor.ts`, `index.ts`, `debouncer.ts` | Agent-Beta, Agent-Delta changes | Agent-Beta, Agent-Delta |
| **Agent-Beta** (UI/Badge System) | `link-shield.ts`, `proactive-alert.ts`, `dom-batcher.ts` | Agent-Alpha, Agent-Foxtrot changes | Agent-Alpha, Agent-Foxtrot |
| **Agent-Charlie** (Configuration) | `manifest.json`, build config | Agent-Alpha initialization changes | Agent-Alpha |
| **Agent-Delta** (Observer/Scanner) | `proactive-observer.ts`, `dom-scanner.ts` | Agent-Alpha, Agent-Echo changes | Agent-Alpha |
| **Agent-Echo** (Platform Adaptors) | `adaptor-registry.ts`, platform adaptors | Agent-Delta changes | Agent-Delta |
| **Agent-Foxtrot** (Background/WASM) | `background/index.ts`, `messenger.ts` | Agent-Beta changes | Agent-Beta |
| **Agent-Infrastructure/CI** | CI pipelines, test fixtures | All agent changes (CI integration) | All agents |
| **APEX** (Orchestrator) | Final sign-off, cross-agent coordination | All sprint exit criteria | N/A |

---

## ✅ Definition of Done (Per Sprint)

### Global DoD (Applies to All Sprints)

- [ ] Code merged into `main` through peer review
- [ ] Unit tests added or updated
- [ ] CI passes all quality gates
- [ ] Public APIs and data formats documented
- [ ] Security/privacy implications reviewed and annotated in PR
- [ ] Dependency licenses checked
- [ ] No production code makes external scoring, telemetry, or analytics calls
- [ ] Performance measured if the task affects hot paths
- [ ] Cross-boundary interface changes acknowledged by all consuming agents

### Sprint 1 DoD

- [ ] All 5 tasks completed and merged
- [ ] `urlsDiscovered > 0` and `badgesInjected > 0` verified
- [ ] All unit tests pass
- [ ] Cross-agent review completed (Agent-Alpha → Agent-Beta, Agent-Delta)

### Sprint 2 DoD

- [ ] All 5 tasks completed and merged
- [ ] Badge appears instantly (grey, "Scanning...")
- [ ] Badge updates to correct colour on scan result
- [ ] Safe/Low removes badge, Pending keeps badge
- [ ] Same-domain URLs get badges
- [ ] All unit tests pass
- [ ] Cross-agent review completed (Agent-Beta → Agent-Alpha, Agent-Foxtrot)

### Sprint 3 DoD

- [ ] All 4 tasks completed and verified
- [ ] No stream handling errors
- [ ] Callback fires on empty results
- [ ] Badges update incrementally
- [ ] No unhandled promise rejections
- [ ] All unit tests pass
- [ ] Cross-agent review completed (Agent-Foxtrot → Agent-Beta)

### Sprint 4 DoD

- [ ] All 5 tasks completed and verified
- [ ] DomBatcher usage confirmed
- [ ] Viewport-only scanning confirmed
- [ ] Three-phase initialization confirmed
- [ ] Cross-browser compatibility validated
- [ ] All edge cases documented
- [ ] No performance regression

### Sprint 5 DoD

- [ ] All 4 tasks completed and merged
- [ ] End-to-end integration test passes
- [ ] Performance benchmarks meet targets
- [ ] CI pipeline includes all checks
- [ ] Release gate validation passes all 8 criteria
- [ ] APEX final sign-off obtained

---

## ⚠️ Risk Register

| Risk ID | Description | Likelihood | Impact | Mitigation | Owner |
|---------|-------------|------------|--------|------------|-------|
| R-1 | `document.body` is null during early initialization | Low | High | Use nullish coalescing (`?? undefined`) and verify initialization order (Task 1.1.3) | Agent-Alpha |
| R-2 | SPA navigation causes stale `document.body` reference | Medium | Medium | Test with React/Vue/Angular SPAs (Task 1.2.3) | Agent-Alpha |
| R-3 | Removing `maxBadgesPerBatch` causes performance degradation on pages with 500+ links | Low | Medium | DomBatcher still batches DOM writes; verify with performance benchmarks (Task 5.2) | Agent-Beta |
| R-4 | Stream chunks arrive out of order after stream handler fix | Low | Medium | `_receivedChunkIndices` Set handles out-of-order delivery; verify with integration test (Task 5.1) | Agent-Foxtrot |
| R-5 | Cross-browser compatibility issues (Safari `requestIdleCallback`, Firefox MV2) | Medium | Medium | Test on all target browsers (Task 4.4); Safari fallback already documented | Agent-Charlie |
| R-6 | Regression in existing tests due to `isThreatLevel()` change | Low | High | Run all existing tests before merge (Task 2.2.4); update tests that expected old behavior | Agent-Beta |
| R-7 | CI pipeline changes break existing workflows | Low | High | Test CI changes in separate branch before merging to `main` (Task 5.3) | Agent-Infrastructure/CI |
| R-8 | Performance regression from `document.body` fallback causing unnecessary badge injections | Low | Medium | `SeenUrlSet` deduplication prevents double-injection; verify with benchmarks (Task 5.2) | Agent-Alpha |

---

## 📊 Summary

| Metric | Target |
|--------|--------|
| Total Sprints | 5 |
| Total Tasks | 23 |
| Total Subtasks | 87 |
| Files Changed | 6 (`url-extractor.ts`, `link-shield.ts`, `index.ts`, `messenger.ts`, `link-shield.test.ts`, `background/index.ts`) |
| Files Audited (no code change) | 4 (`proactive-observer.ts`, `dom-scanner.ts`, `manifest.json`, CI config) |
| Agents Involved | 8 (Alpha, Beta, Charlie, Delta, Echo, Foxtrot, Infrastructure/CI, APEX) |
| Cross-Agent Reviews Required | 12 |
| Guard Rails (Must Do) | 8 |
| Guard Rails (Must Not Do) | 10 |
| Risks Identified | 8 |

---

## 📝 Change Log

| Version | Date | Change | Author |
|---------|------|--------|--------|
| 1.0 | 2026-05-02 | Initial creation from `Extension_ready.md` root problem analysis | APEX Orchestrator |


