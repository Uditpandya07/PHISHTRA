# Mid-Term Performance Check — Task Tracker & Resolution Plan
## PhishGuard Browser Extension — 1 May 2026

> **Source Document:** `docs/mid-term-analysis-01052026.md`
> **Status:** 🟡 In Progress — 0 of 12 priorities completed across 4 sprints
> **Target:** Page load to interactive badges: **<500ms** (down from 10,000ms)

---

## Table of Contents

1. [Sprint 1 — Immediate (1-2 days)](#sprint-1--immediate-1-2-days)
2. [Sprint 2 — Short-term (3-5 days)](#sprint-2--short-term-3-5-days)
3. [Sprint 3 — Medium-term (5-7 days)](#sprint-3--medium-term-5-7-days)
4. [Sprint 4 — Long-term (3-5 days)](#sprint-4--long-term-3-5-days)
5. [Validation & Alignment Matrix](#validation--alignment-matrix)
6. [Cross-Cutting Concerns](#cross-cutting-concerns)
7. [Risk Register](#risk-register)
8. [Performance Budget](#performance-budget)

---

## Sprint 1 — Immediate (1-2 days)

### Priority 1 (P1): Kill `findAnchorByUrl()` and `lazilyInjectBadge()`

**Severity:** 🔴 CRITICAL
**Expected Improvement:** 3-6s → 0ms (eliminates O(n²) DOM thrashing)
**Source Reference:** `docs/mid-term-analysis-01052026.md` — Issue #1, Issue #4, Section 4 P1

#### Task 1.1: Add `sourceElement` to `ExtractedUrlInfo` interface

| Field | Detail |
|-------|--------|
| **File** | `apps/browser-extension/src/content/url-extractor.ts` — line 72 |
| **Action** | Add `readonly sourceElement: Element \| null;` to the interface |
| **Owner Agent(s)** | `.agents/AGENT_BROWSER_ALPHA_CORE_PIPELINE.md` |
| **Guard Rails** | - Must be nullable (`Element \| null`) to support text-URL sources<br>- Must be `readonly` to maintain immutability contract<br>- Must not break existing consumers that destructure without `sourceElement` |
| **Validation** | ✅ TypeScript compilation passes without errors<br>✅ All existing `ExtractedUrlInfo` usages still compile<br>✅ Unit test verifies `sourceElement` is `null` for text-URL sources |

#### Task 1.2: Propagate element reference in `_extractVisibleAnchorsFromDom()`

| Field | Detail |
|-------|--------|
| **File** | `apps/browser-extension/src/content/url-extractor.ts` — line 329 |
| **Action** | Include `sourceElement: anchor` in the pushed object when extracting from anchor elements |
| **Owner Agent(s)** | `.agents/AGENT_BROWSER_ALPHA_CORE_PIPELINE.md` |
| **Guard Rails** | - Only set `sourceElement` when `anchor` is a valid `HTMLAnchorElement`<br>- Must not throw if `anchor` is null/undefined<br>- Must maintain existing order of properties in the pushed object |
| **Validation** | ✅ Extracted URLs from anchors have `sourceElement` populated<br>✅ Extracted URLs from text nodes have `sourceElement: null`<br>✅ Unit test confirms element reference matches the actual DOM node |

#### Task 1.3: Propagate element reference in `_extractAnchorFromElement()`

| Field | Detail |
|-------|--------|
| **File** | `apps/browser-extension/src/content/url-extractor.ts` — line 450 |
| **Action** | Include `sourceElement: anchor` in the pushed object |
| **Owner Agent(s)** | `.agents/AGENT_BROWSER_ALPHA_CORE_PIPELINE.md` |
| **Guard Rails** | - Same as Task 1.2<br>- Ensure this works for both MutationObserver-triggered and initial-scan code paths |
| **Validation** | ✅ Same as Task 1.2 |

#### Task 1.4: Rewrite UrlExtractor callback to use `sourceElement` directly

| Field | Detail |
|-------|--------|
| **File** | `apps/browser-extension/src/content/index.ts` — lines 421-440 |
| **Action** | Replace `findAnchorByUrl(info.url)` call with direct `info.sourceElement` usage |
| **Owner Agent(s)** | `.agents/AGENT_BROWSER_ALPHA_CORE_PIPELINE.md` |
| **Guard Rails** | - Must check `info.sourceElement` is truthy before calling `linkShield.injectBadge()`<br>- Must maintain the same badge injection behavior for all valid anchors<br>- Must not regress when `sourceElement` is null (text URLs) |
| **Validation** | ✅ Badges are injected for all anchor-sourced URLs<br>✅ No calls to `findAnchorByUrl()` remain in the callback<br>✅ Performance test shows 0 calls to `querySelectorAll('a[href]')` during badge injection |

#### Task 1.5: Remove `findAnchorByUrl()` function entirely

| Field | Detail |
|-------|--------|
| **File** | `apps/browser-extension/src/content/index.ts` — lines 549-561 |
| **Action** | Delete the entire function |
| **Owner Agent(s)** | `.agents/AGENT_BROWSER_ALPHA_CORE_PIPELINE.md` |
| **Guard Rails** | - Verify no other code references `findAnchorByUrl` (search across entire codebase)<br>- If references exist in tests, update tests to use direct element references |
| **Validation** | ✅ `grep -r "findAnchorByUrl"` returns zero results<br>✅ TypeScript compilation passes<br>✅ All tests pass |

#### Task 1.6: Remove `lazilyInjectBadge()` method

| Field | Detail |
|-------|--------|
| **File** | `apps/browser-extension/src/content/link-shield.ts` — lines 609-635 |
| **Action** | Delete the entire method |
| **Owner Agent(s)** | `.agents/AGENT_BROWSER_BETA_UI_BADGE.md` |
| **Guard Rails** | - Verify no other code calls `lazilyInjectBadge`<br>- Ensure `applyResultToBadge()` no longer references this method<br>- Badge injection must still happen during extraction phase (when element refs are available) |
| **Validation** | ✅ `grep -r "lazilyInjectBadge"` returns zero results<br>✅ TypeScript compilation passes<br>✅ Badges still appear on anchors (injected during extraction, not retroactively) |

#### Task 1.7: Update `applyResultToBadge()` to skip lazy injection

| Field | Detail |
|-------|--------|
| **File** | `apps/browser-extension/src/content/link-shield.ts` — lines 576-597 |
| **Action** | Remove the call to `lazilyInjectBadge(entry)`. Only update existing badges. |
| **Owner Agent(s)** | `.agents/AGENT_BROWSER_BETA_UI_BADGE.md` |
| **Guard Rails** | - Must still update badge colors/tooltips for existing badges<br>- Must not throw when no badge exists for a result entry<br>- Scan results are still cached even if no badge is shown |
| **Validation** | ✅ Existing badges update correctly when scan results arrive<br>✅ No new badges are created retroactively (only during extraction)<br>✅ Scan result cache is still populated for toolbar-badge/notification fallback |

---

### Priority 11 (P11): Change `run_at` to `document_idle`

**Severity:** 🟢 LOW
**Expected Improvement:** No deferred init, no DOMContentLoaded fallbacks
**Source Reference:** `docs/mid-term-analysis-01052026.md` — Issue #2, Section 4 P11

#### Task 11.1: Update manifest.json

| Field | Detail |
|-------|--------|
| **File** | `manifest.json` — line 23 |
| **Action** | Change `"run_at": "document_start"` to `"run_at": "document_idle"` |
| **Owner Agent(s)** | `.agents/AGENT_BROWSER_CHARLIE_CONFIG.md` |
| **Guard Rails** | - Must keep `"all_frames": true` (will be mitigated by P6 iframe early-exit)<br>- Verify no functionality depends on `document_start` behavior<br>- Check if any initialization must happen before DOMContentLoaded |
| **Validation** | ✅ Extension loads successfully<br>✅ Content script initializes after DOM is ready<br>✅ No `DOMContentLoaded` fallbacks are needed in initialization code |

#### Task 11.2: Remove DOMContentLoaded fallback in `url-extractor.ts`

| Field | Detail |
|-------|--------|
| **File** | `apps/browser-extension/src/content/url-extractor.ts` — lines 309-318 |
| **Action** | Remove the `DOMContentLoaded` event listener in `_extractVisibleAnchors()` |
| **Owner Agent(s)** | `.agents/AGENT_BROWSER_ALPHA_CORE_PIPELINE.md` |
| **Guard Rails** | - Ensure `document.body` exists before accessing it (should be guaranteed with `document_idle`)<br>- Add a safety guard anyway: `if (!document.body) { await domReady; }` |
| **Validation** | ✅ No `DOMContentLoaded` references remain in `url-extractor.ts`<br>✅ Initialization works on fresh page loads<br>✅ No console errors about null body references |

#### Task 11.3: Remove DOMContentLoaded fallback in `proactive-observer.ts` (initialize)

| Field | Detail |
|-------|--------|
| **File** | `apps/browser-extension/src/content/proactive-observer.ts` — lines 465-476 |
| **Action** | Remove the `DOMContentLoaded` promise in `initialize()` |
| **Owner Agent(s)** | `.agents/AGENT_BROWSER_DELTA_OBSERVER_SCANNER.md` |
| **Guard Rails** | - Same as Task 11.2 |
| **Validation** | ✅ Same as Task 11.2 |

#### Task 11.4: Remove DOMContentLoaded fallback in `proactive-observer.ts` (MutationObserver setup)

| Field | Detail |
|-------|--------|
| **File** | `apps/browser-extension/src/content/proactive-observer.ts` — lines 543-553 |
| **Action** | Remove the `DOMContentLoaded` listener in `_setupMutationObserver()` |
| **Owner Agent(s)** | `.agents/AGENT_BROWSER_DELTA_OBSERVER_SCANNER.md` |
| **Guard Rails** | - Same as Task 11.2 |
| **Validation** | ✅ Same as Task 11.2 |

---

### Priority 6 (P6): Fix `all_frames: true` Performance Impact

**Severity:** 🟡 MEDIUM
**Expected Improvement:** 5-20x less work on ad-heavy pages
**Source Reference:** `docs/mid-term-analysis-01052026.md` — Issue #9, Section 4 P6

#### Task 6.1: Add iframe early-exit in `initialize()`

| Field | Detail |
|-------|--------|
| **File** | `apps/browser-extension/src/content/index.ts` — `initialize()` function |
| **Action** | Add early-exit logic: if `window !== window.top` and hostname is not a social platform, do minimal init only |
| **Owner Agent(s)** | `.agents/AGENT_BROWSER_CHARLIE_CONFIG.md` + `.agents/AGENT_BROWSER_ALPHA_CORE_PIPELINE.md` |
| **Guard Rails** | - Must still register the background message listener in iframes (for scan results)<br>- Social platform iframes (Gmail, WhatsApp, Telegram) must still get full initialization<br>- The hostname check must be case-insensitive<br>- Must not break cross-origin iframe scenarios |
| **Validation** | ✅ Non-social iframes show minimal CPU usage (verified via Performance tab)<br>✅ Social platform iframes still get full badge protection<br>✅ Background message listener works in all iframes<br>✅ Test on pages with 50+ iframes shows 5-20x performance improvement |

#### Task 6.2: Define social iframe allowlist

| Field | Detail |
|-------|--------|
| **File** | `apps/browser-extension/src/content/index.ts` — new constant or config |
| **Action** | Create a `SOCIAL_IFRAME_HOSTNAMES` constant with the allowlisted hostnames |
| **Owner Agent(s)** | `.agents/AGENT_BROWSER_CHARLIE_CONFIG.md` |
| **Guard Rails** | - Must be easily extensible (array of strings)<br>- Must include all subdomains (e.g., `mail.google.com`, `accounts.google.com`)<br>- Must document why each hostname is allowlisted |
| **Validation** | ✅ Allowlist is documented and version-controlled<br>✅ Unit tests verify hostname matching works correctly |

---

## Sprint 2 — Short-term (3-5 days)

### Priority 2 (P2): Merge DOM Scanning Into a Single Pass

**Severity:** 🔴 CRITICAL
**Expected Improvement:** 3x CPU → 1x CPU (single pass)
**Source Reference:** `docs/mid-term-analysis-01052026.md` — Issue #3, Issue #7, Issue #10, Issue #13, Section 4 P2

#### Task 2.1: Create `DomScanner` coordinator class

| Field | Detail |
|-------|--------|
| **File** | **NEW:** `apps/browser-extension/src/content/dom-scanner.ts` |
| **Action** | Create a new class that owns all DOM scanning and distributes results to registered consumers |
| **Owner Agent(s)** | `.agents/AGENT_BROWSER_DELTA_OBSERVER_SCANNER.md` — Lead<br>`.agents/AGENT_BROWSER_ALPHA_CORE_PIPELINE.md` — Review |
| **Guard Rails** | - Must implement the `DomScannerConsumer` interface pattern<br>- Must have a **single** `querySelectorAll('a[href]')` on initialization<br>- Must maintain a **single** anchor cache (not per-consumer)<br>- Must have a **single** `MutationObserver` on `document.body` (not `document`)<br>- Must have a **single** scroll listener with debounce<br>- Must have a **single** `IntersectionObserver`<br>- Must have a **single** `SeenUrlSet`<br>- Must support registering/unregistering consumers dynamically<br>- Must handle cleanup/destroy lifecycle |
| **Validation** | ✅ Only one `querySelectorAll('a[href]')` call on initialization<br>✅ Only one `MutationObserver` instance created<br>✅ Only one scroll listener registered<br>✅ Only one `IntersectionObserver` created<br>✅ All consumers receive the same discovered URLs<br>✅ Unit tests verify consumer registration/deregistration |

#### Task 2.2: Refactor `UrlExtractor` to be a `DomScannerConsumer`

| Field | Detail |
|-------|--------|
| **File** | `apps/browser-extension/src/content/url-extractor.ts` |
| **Action** | Remove all DOM scanning logic (own observers, scroll listener, anchor cache). Make it a thin wrapper that registers as a `DomScannerConsumer` and handles navigation events (popstate, hashchange) only. |
| **Owner Agent(s)** | `.agents/AGENT_BROWSER_ALPHA_CORE_PIPELINE.md` — Lead<br>`.agents/AGENT_BROWSER_DELTA_OBSERVER_SCANNER.md` — Review |
| **Guard Rails** | - Must still handle `popstate` and `hashchange` events (these are navigation, not DOM scanning)<br>- Must still produce `ExtractedUrlInfo[]` for consumers<br>- Must not lose any URL extraction functionality<br>- Keep the `_extractAnchorFromElement()` logic but receive elements from `DomScanner` instead of self-scanning |
| **Validation** | ✅ `UrlExtractor` no longer has its own `querySelectorAll`<br>✅ `UrlExtractor` no longer has its own `MutationObserver`<br>✅ `UrlExtractor` no longer has its own scroll listener<br>✅ `UrlExtractor` no longer has its own `IntersectionObserver`<br>✅ Navigation events (popstate, hashchange) still trigger re-extraction<br>✅ All existing tests pass with refactored `UrlExtractor` |

#### Task 2.3: Refactor `ProactiveObserver` to be a `DomScannerConsumer`

| Field | Detail |
|-------|--------|
| **File** | `apps/browser-extension/src/content/proactive-observer.ts` |
| **Action** | Remove all anchor scanning logic. Keep only text-URL extraction (regex on text nodes) and the discovery queue with `requestIdleCallback`. Register as a `DomScannerConsumer`. |
| **Owner Agent(s)** | `.agents/AGENT_BROWSER_DELTA_OBSERVER_SCANNER.md` — Lead<br>`.agents/AGENT_BROWSER_ALPHA_CORE_PIPELINE.md` — Review |
| **Guard Rails** | - Must keep text-URL extraction (regex pattern matching on text nodes)<br>- Must keep the discovery queue with `requestIdleCallback` for idle-time processing<br>- Must remove all anchor-related scanning (cachedAnchors, anchor querySelectorAll)<br>- Must remove its own `MutationObserver` (use `DomScanner`'s single observer)<br>- Must remove its own scroll listener (use `DomScanner`'s single listener)<br>- Must remove its own `IntersectionObserver` (use `DomScanner`'s single observer) |
| **Validation** | ✅ `ProactiveObserver` no longer queries anchors<br>✅ `ProactiveObserver` no longer has its own `MutationObserver`<br>✅ `ProactiveObserver` no longer has its own scroll listener<br>✅ `ProactiveObserver` no longer has its own `IntersectionObserver`<br>✅ Text-URL extraction still works correctly<br>✅ Discovery queue still processes at idle time |

#### Task 2.4: Refactor `SocialAdaptorManager` to use shared `MutationObserver`

| Field | Detail |
|-------|--------|
| **File** | `apps/browser-extension/src/content/adaptor-registry.ts` |
| **Action** | Register as a `DomScannerConsumer`. The `DomScanner`'s single MutationObserver detects new DOM nodes and forwards them to social adaptors for platform-specific extraction. Each adaptor keeps its own selectors but shares the observer. |
| **Owner Agent(s)** | `.agents/AGENT_BROWSER_ECHO_PLATFORM_ADAPTORS.md` — Lead<br>`.agents/AGENT_BROWSER_DELTA_OBSERVER_SCANNER.md` — Review |
| **Guard Rails** | - Each adaptor must still have its own platform-specific CSS selectors<br>- Each adaptor must still have its own `detect()` method<br>- Adaptors must only be active when their platform is detected<br>- Must not introduce cross-platform interference<br>- Must handle the case where `DomScanner` forwards nodes that are not relevant to any adaptor (no-op) |
| **Validation** | ✅ Social adaptors no longer create their own `MutationObserver` instances<br>✅ Platform detection still works correctly<br>✅ Gmail/WhatsApp/Telegram extraction still works<br>✅ Non-social pages show zero adaptor overhead<br>✅ Unit tests verify adaptor-specific extraction still functions |

#### Task 2.5: Remove duplicate scroll listeners

| Field | Detail |
|-------|--------|
| **File** | `apps/browser-extension/src/content/url-extractor.ts` (line 482) and `proactive-observer.ts` (line 936) |
| **Action** | Remove scroll listeners from both files. Only `DomScanner` has a scroll listener. |
| **Owner Agent(s)** | `.agents/AGENT_BROWSER_DELTA_OBSERVER_SCANNER.md` |
| **Guard Rails** | - Ensure `DomScanner`'s scroll listener covers all use cases (viewport re-scanning)<br>- Ensure debounce timing is appropriate for all consumers |
| **Validation** | ✅ Only one scroll listener in the entire content script<br>✅ Scroll-triggered re-scanning still works |

#### Task 2.6: Remove duplicate IntersectionObservers

| Field | Detail |
|-------|--------|
| **File** | `apps/browser-extension/src/content/url-extractor.ts` (line 395) and `proactive-observer.ts` (line 1202) |
| **Action** | Remove IntersectionObservers from both files. Only `DomScanner` has an IntersectionObserver. |
| **Owner Agent(s)** | `.agents/AGENT_BROWSER_DELTA_OBSERVER_SCANNER.md` |
| **Guard Rails** | - Ensure `DomScanner`'s IntersectionObserver covers all viewport-entry use cases |
| **Validation** | ✅ Only one IntersectionObserver in the entire content script<br>✅ Viewport-entry detection still works |

---

### Priority 4 (P4): Batch DOM Updates with `requestAnimationFrame`

**Severity:** 🟠 HIGH
**Expected Improvement:** 200 layouts → 1 layout per frame
**Source Reference:** `docs/mid-term-analysis-01052026.md` — Issue #6, Issue #18, Section 4 P4

#### Task 4.1: Create `DomBatcher` utility

| Field | Detail |
|-------|--------|
| **File** | **NEW:** `apps/browser-extension/src/content/dom-batcher.ts` |
| **Action** | Create a utility class that queues DOM operations and flushes them in the next `requestAnimationFrame` |
| **Owner Agent(s)** | `.agents/AGENT_BROWSER_BETA_UI_BADGE.md` |
| **Guard Rails** | - Must queue operations and flush them in a single `requestAnimationFrame` callback<br>- Must handle the case where `requestAnimationFrame` is not available (fallback to `setTimeout(16)`)<br>- Must be a singleton or shared instance (not per-component)<br>- Must clear the queue on destroy/cleanup<br>- Must not cause visual flickering (operations within same frame are batched) |
| **Validation** | ✅ Multiple `schedule()` calls within same frame result in single `requestAnimationFrame` callback<br>✅ DOM operations are executed in the order they were scheduled<br>✅ Unit tests verify batching behavior<br>✅ Performance test shows single layout recalc per frame (vs. 200+) |

#### Task 4.2: Refactor `injectBadge()` to use `DomBatcher`

| Field | Detail |
|-------|--------|
| **File** | `apps/browser-extension/src/content/link-shield.ts` — line 353 |
| **Action** | Schedule DOM operations via `DomBatcher.schedule()` instead of direct DOM manipulation |
| **Owner Agent(s)** | `.agents/AGENT_BROWSER_BETA_UI_BADGE.md` |
| **Guard Rails** | - Must return immediately without touching the DOM<br>- Must capture all necessary state in the closure (element reference, badge content)<br>- Must handle the case where the element is removed from DOM before the scheduled operation runs |
| **Validation** | ✅ `injectBadge()` returns synchronously without DOM writes<br>✅ Badge appears in the next frame<br>✅ No layout thrashing during batch injection |

#### Task 4.3: Refactor `applyResultToBadge()` to use `DomBatcher`

| Field | Detail |
|-------|--------|
| **File** | `apps/browser-extension/src/content/link-shield.ts` — line 576 |
| **Action** | Schedule visual updates (badge colors, tooltips) via `DomBatcher.schedule()` |
| **Owner Agent(s)** | `.agents/AGENT_BROWSER_BETA_UI_BADGE.md` |
| **Guard Rails** | - Same as Task 4.2 |
| **Validation** | ✅ Same as Task 4.2 |

#### Task 4.4: Refactor `showAlert()` to use `DomBatcher`

| Field | Detail |
|-------|--------|
| **File** | `apps/browser-extension/src/content/proactive-alert.ts` — line 81 |
| **Action** | Schedule alert creation via `DomBatcher.schedule()` |
| **Owner Agent(s)** | `.agents/AGENT_BROWSER_BETA_UI_BADGE.md` |
| **Guard Rails** | - Alert must still appear promptly (within 1-2 frames)<br>- Must handle rapid successive alerts (queue them) |
| **Validation** | ✅ Alert appears within 2 frames of triggering event<br>✅ No layout thrashing from alert creation |

---

### Priority 9 (P9): Consolidate Deduplication

**Severity:** 🟢 LOW
**Expected Improvement:** Memory reduction, cleaner code
**Source Reference:** `docs/mid-term-analysis-01052026.md` — Issue #16, Section 4 P9

#### Task 9.1: Add shared `SeenUrlSet` at content script level

| Field | Detail |
|-------|--------|
| **File** | `apps/browser-extension/src/content/index.ts` |
| **Action** | Create a `const sharedSeenUrls = new Set<string>();` at module scope |
| **Owner Agent(s)** | `.agents/AGENT_BROWSER_ALPHA_CORE_PIPELINE.md` |
| **Guard Rails** | - Must be module-scoped (not global) to avoid cross-tab pollution<br>- Must be cleared on content script unload/destroy |
| **Validation** | ✅ Shared set is accessible to all systems<br>✅ Set is cleared on destroy |

#### Task 9.2: Pass shared set to `UrlExtractor`

| Field | Detail |
|-------|--------|
| **File** | `apps/browser-extension/src/content/url-extractor.ts` |
| **Action** | Accept optional `seenUrls: Set<string>` in constructor. Use it instead of `_seenUrls` when provided. |
| **Owner Agent(s)** | `.agents/AGENT_BROWSER_ALPHA_CORE_PIPELINE.md` |
| **Guard Rails** | - Must be backward-compatible (optional parameter)<br>- Must not add to the set if the URL was already seen by another system |
| **Validation** | ✅ `UrlExtractor` uses shared set when provided<br>✅ No duplicate URLs across systems |

#### Task 9.3: Pass shared set to `ProactiveObserver`

| Field | Detail |
|-------|--------|
| **File** | `apps/browser-extension/src/content/proactive-observer.ts` |
| **Action** | Accept optional `seenUrls: Set<string>` in constructor. Use it instead of `SeenUrlSet` when provided. |
| **Owner Agent(s)** | `.agents/AGENT_BROWSER_DELTA_OBSERVER_SCANNER.md` |
| **Guard Rails** | - Same as Task 9.2 |
| **Validation** | ✅ Same as Task 9.2 |

#### Task 9.4: Pass shared set to `SocialAdaptorManager`

| Field | Detail |
|-------|--------|
| **File** | `apps/browser-extension/src/content/adaptor-registry.ts` |
| **Action** | Accept optional `seenUrls: Set<string>` in constructor. Pass to each adaptor. |
| **Owner Agent(s)** | `.agents/AGENT_BROWSER_ECHO_PLATFORM_ADAPTORS.md` |
| **Guard Rails** | - Same as Task 9.2 |
| **Validation** | ✅ Same as Task 9.2 |

#### Task 9.5: Remove individual dedup sets

| Field | Detail |
|-------|--------|
| **File** | Multiple files |
| **Action** | Remove `_seenUrls` from `UrlExtractor`, `SeenUrlSet` from `ProactiveObserver`, `_seenUrls` from each adaptor when shared set is provided |
| **Owner Agent(s)** | `.agents/AGENT_BROWSER_ALPHA_CORE_PIPELINE.md`, `.agents/AGENT_BROWSER_DELTA_OBSERVER_SCANNER.md`, `.agents/AGENT_BROWSER_ECHO_PLATFORM_ADAPTORS.md` |
| **Guard Rails** | - Keep individual sets as fallback when shared set is not provided (backward compatibility)<br>- Ensure no dangling references |
| **Validation** | ✅ Memory usage decreases (verified via heap snapshot)<br>✅ No duplicate URL processing across systems |

---

## Sprint 3 — Medium-term (5-7 days)

### Priority 3 (P3): Limit Batch Size with Streaming

**Severity:** 🟠 HIGH
**Expected Improvement:** 200 URLs at once → 10 at a time (incremental processing)
**Source Reference:** `docs/mid-term-analysis-01052026.md` — Issue #5, Section 4 P3

#### Task 3.1: Implement chunked batch processing in content script

| Field | Detail |
|-------|--------|
| **File** | `apps/browser-extension/src/content/index.ts` — debounced collector callback (lines 393-418) |
| **Action** | Chunk the batch into groups of 10-15 URLs. Send each chunk sequentially, yielding to the event loop between chunks. |
| **Owner Agent(s)** | `.agents/AGENT_BROWSER_ALPHA_CORE_PIPELINE.md` |
| **Guard Rails** | - `CHUNK_SIZE` must be configurable (start with 10, tune based on performance)<br>- Must yield to event loop between chunks (`await new Promise(resolve => setTimeout(resolve, 0))`)<br>- Must handle the case where a chunk's results arrive out of order (unlikely but defensive)<br>- Must maintain correct deduplication across chunks |
| **Validation** | ✅ Batch of 200 URLs is processed in 20 chunks of 10<br>✅ UI remains responsive during batch processing (no frame drops)<br>✅ All URLs are eventually scanned (none lost)<br>✅ Badges appear incrementally (not all at once) |

#### Task 3.2: Add `maxBatchSize` option to `createDebouncedCollector()`

| Field | Detail |
|-------|--------|
| **File** | `apps/browser-extension/src/content/debouncer.ts` — line 69 |
| **Action** | Add optional `maxBatchSize` parameter. When buffer exceeds `maxBatchSize`, flush immediately. |
| **Owner Agent(s)** | `.agents/AGENT_BROWSER_ALPHA_CORE_PIPELINE.md` |
| **Guard Rails** | - Must not break existing callers that don't pass `maxBatchSize`<br>- Must flush immediately when buffer exceeds maxBatchSize (don't wait for debounce timer)<br>- Must still respect the debounce delay for small batches |
| **Validation** | ✅ Existing callers work without changes<br>✅ Buffer is flushed immediately when it exceeds maxBatchSize<br>✅ Small batches still respect the debounce delay |

#### Task 3.3: Chunk results in background script

| Field | Detail |
|-------|--------|
| **File** | `apps/browser-extension/src/background/index.ts` — `handleBatchScan()` (line 155) |
| **Action** | Chunk scan results into groups of 10-15 and send each as a separate `LINK_SHIELD_RESULTS` message with a small delay between them |
| **Owner Agent(s)** | `.agents/AGENT_BROWSER_FOXTROT_BACKGROUND_WASM.md` |
| **Guard Rails** | - `CHUNK_SIZE` must match or be smaller than content script's chunk size<br>- Delay between chunks should be ~50ms to allow content script to process<br>- Must handle the case where the tab is closed mid-stream (catch errors from `chrome.tabs.sendMessage`)<br>- Must maintain message ordering (chunks should be processed in order) |
| **Validation** | ✅ Results arrive in multiple messages (not one large message)<br>✅ Content script processes each chunk incrementally<br>✅ No errors when tab is closed during streaming |

---

### Priority 5 (P5): Lazy Initialize Heavy Systems

**Severity:** 🟠 HIGH
**Expected Improvement:** 10s cascade → 0ms critical + background idle
**Source Reference:** `docs/mid-term-analysis-01052026.md` — Issue #15, Section 4 P5

#### Task 5.1: Implement three-phase initialization

| Field | Detail |
|-------|--------|
| **File** | `apps/browser-extension/src/content/index.ts` — `initialize()` (line 315) |
| **Action** | Restructure initialization into three phases: Phase 1 (critical, 0ms), Phase 2 (viewport scanning, requestIdleCallback with 1s timeout), Phase 3 (social adaptors, requestIdleCallback with 3s timeout) |
| **Owner Agent(s)** | `.agents/AGENT_BROWSER_ALPHA_CORE_PIPELINE.md` — Lead<br>All agents — Review |
| **Guard Rails** | - Phase 1 must complete synchronously or within first frame<br>   - LinkShield initialization<br>   - ProactiveAlert initialization<br>   - Background message listener registration<br>   - Debounced collector creation<br>- Phase 2 must start after first paint (requestIdleCallback)<br>   - DomScanner initialization (replaces UrlExtractor + ProactiveObserver scanning)<br>- Phase 3 must start after 3s idle or when platform is detected<br>   - SocialAdaptorManager initialization<br>- Must handle the case where `requestIdleCallback` is not available (fallback to `setTimeout`)<br>- Must ensure message listeners are registered before any results arrive |
| **Validation** | ✅ Phase 1 completes within 0-16ms of content script load<br>✅ Phase 2 starts after first paint (verified via Performance tab)<br>✅ Phase 3 starts after 3s on non-social pages<br>✅ Phase 3 starts immediately on social platform detection<br>✅ No functionality is lost (all systems still initialize, just later) |

#### Task 5.2: Remove hard delay in `GmailAdaptor._performInitialSweep()`

| Field | Detail |
|-------|--------|
| **File** | `apps/browser-extension/src/content/adaptors/gmail-adaptor.ts` — line 238 |
| **Action** | Remove `await this._delay(800)`. Use `requestIdleCallback` instead. |
| **Owner Agent(s)** | `.agents/AGENT_BROWSER_ECHO_PLATFORM_ADAPTORS.md` |
| **Guard Rails** | - If the email container isn't ready yet, the MutationObserver will catch it when it appears<br>- Must not break Gmail-specific functionality |
| **Validation** | ✅ Gmail initialization no longer has a hard 800ms delay<br>✅ Gmail scanning still works correctly<br>✅ Performance test shows Gmail initialization completes faster |

#### Task 5.3: Remove hard delay in `WhatsAppAdaptor._performInitialSweep()`

| Field | Detail |
|-------|--------|
| **File** | `apps/browser-extension/src/content/adaptors/whatsapp-adaptor.ts` — line 169 |
| **Action** | Remove `await this._delay(500)`. Use `requestIdleCallback` or rely on MutationObserver. |
| **Owner Agent(s)** | `.agents/AGENT_BROWSER_ECHO_PLATFORM_ADAPTORS.md` |
| **Guard Rails** | - Same as Task 5.2 |
| **Validation** | ✅ Same as Task 5.2 |

#### Task 5.4: Remove hard delay in `TelegramAdaptor._performInitialSweep()`

| Field | Detail |
|-------|--------|
| **File** | `apps/browser-extension/src/content/adaptors/telegram-adaptor.ts` — line 217 |
| **Action** | Remove `await this._delay(500)`. Use `requestIdleCallback` or rely on MutationObserver. |
|
| **Owner Agent(s)** | `.agents/AGENT_BROWSER_ECHO_PLATFORM_ADAPTORS.md` |
| **Guard Rails** | - Same as Task 5.2 |
| **Validation** | 🟾 Same as Task 5.2 |

---

### Priority 10 (P10): Stream Scan Results Back to Content Script

**Severity:** 🟢 LOW
**Expected Improvement:** Incremental badge updates, no freeze
**Source Reference:** `docs/mid-term-analysis-01052026.md` — Issue #17, Section 4 P10

#### Task 10.1: Chunk results in background script `handleBatchScan()`

| Field | Detail |
|-------|--------|
| **File** | `apps/browser-extension/src/background/index.ts` — `handleBatchScan()` (line 155) |
| **Action** | Chunk scan results into groups of 5 and send each as a separate `LINK_SHIELD_RESULTS` message with a 50ms delay between chunks |
| **Owner Agent(s)** | `.agents/AGENT_BROWSER_FOXTROT_BACKGROUND_WASM.md` |
| **Guard Rails** | - `CHUNK_SIZE` must be 5 (smaller than P3's content-side chunk size of 10)<br>- Must catch errors from `chrome.tabs.sendMessage` (tab may close mid-stream)<br>- Must maintain message ordering (chunks processed in order)<br>- Must not exceed `chrome.tabs.sendMessage` rate limits |
| **Validation** | 🟾 Results arrive in multiple messages (not one large message)<br>🟾 Content script processes each chunk incrementally<br>🟾 No errors when tab is closed during streaming |

#### Task 10.2: Process streamed chunks in `linkShieldCallback`

| Field | Detail |
|-------|--------|
| **File** | `apps/browser-extension/src/content/index.ts` — `linkShieldCallback` (line 363) |
| **Action** | Process each chunk as it arrives. Use `requestAnimationFrame` for badge updates. |
| **Owner Agent(s)** | `.agents/AGENT_BROWSER_BETA_UI_BADGE.md` |
| **Guard Rails** | - Must accumulate results across chunks (don't replace previous results)<br>- Must use `DomBatcher.schedule()` for badge updates (from P4)<br>- Must handle out-of-order delivery (unlikely but defensive: use result index) |
| **Validation** | 🟾 Badges update incrementally as each chunk arrives<br>🟾 No UI freeze during result processing<br>🟾 All results are eventually applied |

---

## Sprint 4 — Long-term (3-5 days)

### Priority 7 (P7): Optimize `isInContentArea()` and Container Matchers

**Severity:** 🟡 MEDIUM
**Expected Improvement:** 20,000 DOM calls → ~2,000
**Source Reference:** `docs/mid-term-analysis-01052026.md` — Issue #12, Section 4 P7

#### Task 7.1: Add WeakMap cache to `isInContentArea()`

| Field | Detail |
|-------|--------|
| **File** | `apps/browser-extension/src/content/proactive-observer.ts` — `isInContentArea()` (line 648) |
| **Action** | Add a `WeakMap<Element, boolean>` cache. Return cached result if available. |
| **Owner Agent(s)** | `.agents/AGENT_BROWSER_DELTA_OBSERVER_SCANNER.md` |
| **Guard Rails** | - Must use `WeakMap` (not `Map`) to allow garbage collection of removed elements<br>- Must clear cache when DOM structure changes significantly (e.g., navigation)<br>- Must not grow unboundedly (WeakMap handles this automatically) |
| **Validation** | 🟾 Repeated calls for the same element return cached result (no ancestor walk)<br>🟾 Cache is cleared on navigation<br>🟾 Memory usage is bounded (WeakMap allows GC) |

#### Task 7.2: Consolidate and reduce selector count

| Field | Detail |
|-------|--------|
| **File** | `apps/browser-extension/src/content/proactive-observer.ts` — container matchers |
| **Action** | Reduce from 20 content + 40 excluded selectors to the most impactful set. Use attribute-based selectors where possible. |
| **Owner Agent(s)** | `.agents/AGENT_BROWSER_DELTA_OBSERVER_SCANNER.md` |
| **Guard Rails** | - Must keep selectors for major content areas (`article`, `main`, `[role=main]`, `#content`)<br>- Must keep selectors for common excluded areas (`nav`, `header`, `footer`, `aside`)<br>- Remove rarely-matched selectors (`.toc`, `.breadcrumbs`, `.pager`, `.widget-area`)<br>- Must test on top 100 websites to verify no regression |
| **Validation** | 🟾 Selector count reduced by at least 50%<br>🟾 Top 100 websites show no regression in content area detection<br>🟾 Performance test shows 90% fewer DOM API calls |

---

### Priority 8 (P8): Fix `MutationObserver` Scope

**Severity:** 🟡 MEDIUM
**Expected Improvement:** Fewer mutation events processed
**Source Reference:** `docs/mid-term-analysis-01052026.md` — Issue #11, Section 4 P8

#### Task 8.1: Scope MutationObserver to `document.body`

| Field | Detail |
|-------|--------|
| **File** | `apps/browser-extension/src/content/proactive-observer.ts` — `startMutationObserver()` (line 1082) |
| **Action** | Change target from `document` to `document.body` (or `document.documentElement` as fallback). Add guard for null body. |
| **Owner Agent(s)** | `.agents/AGENT_BROWSER_DELTA_OBSERVER_SCANNER.md` |
| **Guard Rails** | - Must handle `document.body` being null (defer to `DOMContentLoaded` or use `document.documentElement`)<br>- Must keep `subtree: true` but only with `childList: true` (no `characterData` or `attributes`)<br>- Must not miss mutations in `<head>` (not needed for anchor scanning)<br>- After P2 (DomScanner), this observer is in DomScanner, not ProactiveObserver |
| **Validation** | 🟾 MutationObserver target is `document.body` (not `document`)<br>🟾 Fewer mutation events are processed (head mutations excluded)<br>🟾 No regression in anchor discovery |

---

### Priority 12 (P12): Remove Dead Code

**Severity:** 🟢 LOW
**Expected Improvement:** Smaller bundle, less confusion
**Source Reference:** `docs/mid-term-analysis-01052026.md` — Issue #14, Section 4 P12

#### Task 12.1: Remove `scanAllTextContent()` method

| Field | Detail |
|-------|--------|
| **File** | `apps/browser-extension/src/content/proactive-observer.ts` — lines 870-920 |
| **Action** | Delete the entire `scanAllTextContent()` method (marked with `@ts-expect-error`, never called) |
| **Owner Agent(s)** | `.agents/AGENT_BROWSER_DELTA_OBSERVER_SCANNER.md` |
| **Guard Rails** | - Verify no code references `scanAllTextContent` (search across codebase)<br>- Keep `scanVisibleTextContent()` — that is the active code path<br>- Remove the associated `@ts-expect-error` directive |
| **Validation** | 🟾 `grep -r "scanAllTextContent"` returns zero results<br>🟾 TypeScript compilation passes<br>🟾 Bundle size decreases |

#### Task 12.2: Remove `requestIdleCallback` fallback dead code path

| Field | Detail |
|-------|--------|
| **File** | `apps/browser-extension/src/content/proactive-observer.ts` — lines 1350-1358 |
| **Action** | Review the `setTimeout(0)` fallback. If `requestIdleCallback` is available in all target browsers (Chrome, Firefox, Edge, Safari 17+), remove the fallback. Otherwise, improve it to use `setTimeout(16)` instead of `setTimeout(0)`. |
| **Owner Agent(s)** | `.agents/AGENT_BROWSER_DELTA_OBSERVER_SCANNER.md` |
| **Guard Rails** | - Check browser compatibility matrix for `requestIdleCallback`<br>- Safari 16.4+ supports `requestIdleCallback` (Safari 15.x does not)<br>- If fallback is needed, use `setTimeout(16)` (not `setTimeout(0)`) to yield to the event loop |
| **Validation** | 🟾 Fallback (if kept) uses `setTimeout(16)` instead of `setTimeout(0)`<br>🟾 No regression on browsers without `requestIdleCallback` |

---

## Validation & Alignment Matrix

This matrix maps each of the 18 identified issues to the tasks that resolve them.

| Issue # | Description | Priority | Task(s) |
|---------|-------------|----------|---------|
| #1 | `findAnchorByUrl()` — THE #1 Performance Killer | P1 🔴 | 1.1, 1.2, 1.3, 1.4, 1.5 |
| #2 | `document_start` Injection Timing | P11 🟢 | 11.1, 11.2, 11.3, 11.4 |
| #3 | Multiple DOM Scanners (Triple Scanning) | P2 🔴 | 2.1, 2.2, 2.3, 2.4, 2.5, 2.6 |
| #4 | `lazilyInjectBadge()` — Second `querySelectorAll` Per URL | P1 🔴 | 1.6, 1.7 |
| #5 | Batch Size Explosion | P3 🟠 | 3.1, 3.2, 3.3 |
| #6 | Badge Injection Causes Layout Thrashing | P4 🟠 | 4.1, 4.2, 4.3, 4.4 |
| #7 | ProactiveObserver Already Has Viewport-Only Scanning (Corrected) | P2 🔴 | 2.1, 2.3 |
| #8 | SocialAdaptorManager Does NOT Scan Full DOM (Corrected) | P2 🔴 | 2.4 |
| #9 | `all_frames: true` Impact (Underestimated) | P6 🟡 | 6.1, 6.2 |
| #10 | ProactiveObserver Has Its Own Anchor Cache | P2 🔴 | 2.1, 2.3 |
| #11 | MutationObserver on `document` (Root Level) Too Broad | P8 🟡 | 8.1 |
| #12 | `isInContentArea()` Walks DOM Tree Per Element | P7 🟡 | 7.1, 7.2 |
| #13 | Both UrlExtractor and ProactiveObserver Have Scroll Listeners | P2 🔴 | 2.5 |
| #14 | `requestIdleCallback` Fallback Uses `setTimeout(0)` | P12 🟢 | 12.2 |
| #15 | GmailAdaptor Has Hard 800ms Delay | P5 🟠 | 5.1, 5.2 |
| #16 | `SeenUrlSet` Duplicated Across Three Systems | P9 🟢 | 9.1, 9.2, 9.3, 9.4, 9.5 |
| #17 | Background Sends Results Back via Single Message | P10 🟢 | 10.1, 10.2 |
| #18 | No `requestAnimationFrame` Batching for DOM Updates | P4 🟠 | 4.1, 4.2, 4.3, 4.4 |

---

## Cross-Cutting Concerns

### Testing Strategy

| Concern | Approach |
|---------|----------|
| **Unit Tests** | Each task includes validation criteria. Tests should be written before implementation (TDD where practical). |
| **Integration Tests** | Verify that refactored systems (DomScanner, DomBatcher) work together. Test the full pipeline: DOM scan → URL extraction → WASM scan → badge injection. |
| **Performance Tests** | Use Chrome DevTools Performance tab to measure:<br>- Time to first badge visible<br>- Total layout recalculations on page load<br>- Number of `querySelectorAll` calls<br>- Main thread blocking time |
| **Regression Tests** | Run existing test suite after each sprint. Verify no functionality loss on Gmail, WhatsApp, Telegram. |
| **A/B Testing** | Use feature flags (see below) to roll out changes incrementally. Compare performance metrics between old and new code paths. |

### Rollback Plan

| Scenario | Action |
|----------|--------|
| P1 causes badge injection failures | Revert P1 changes. `findAnchorByUrl()` and `lazilyInjectBadge()` are restored. |
| P2 (DomScanner) causes missed URLs | Fall back to individual scanners via feature flag. Report issue with reproduction case. |
| P3 chunking causes missed URLs | Increase chunk size or disable chunking. All URLs are still sent in one batch. |
| P4 RAF batching causes visual flickering | Disable batching. Fall back to synchronous DOM updates. |
| P5 lazy init causes missing badges on fast-scroll | Reduce Phase 2 timeout from 1s to 500ms. If still failing, initialize Phase 2 immediately. |
| P6 iframe early-exit breaks social platform iframes | Expand allowlist or disable early-exit for affected platforms. |
| P11 `document_idle` breaks functionality | Revert to `document_start`. Investigate dependency on early execution. |

### Feature Flags

All major changes should be behind feature flags in the content script:

```typescript
const FEATURE_FLAGS = {
  USE_DOM_SCANNER: false,      // P2 — Enable single DomScanner
  USE_DOM_BATCHER: false,      // P4 — Enable RAF-batched DOM updates
  USE_CHUNKED_BATCHING: false, // P3 — Enable chunked batch processing
  USE_LAZY_INIT: false,        // P5 — Enable three-phase initialization
  USE_IFRAME_EARLY_EXIT: false, // P6 — Enable iframe early-exit
  USE_DOCUMENT_IDLE: false,    // P11 — Enable document_idle run_at
};
```

Flags are enabled one at a time as each priority is implemented and tested.

### Monitoring & Telemetry

| Metric | How to Measure | Success Target |
|--------|---------------|----------------|
| Time to first badge | `performance.mark()` / `performance.measure()` | <500ms |
| Total layout count | Chrome DevTools Performance tab — Layout count | <10 on page load |
| `querySelectorAll(a[href])` calls | Wrapper function with counter | 1 on page load |
| Main thread blocking time | `Long Tasks API` | <100ms total |
| MutationObserver handler time | Wrapper with `performance.now()` | <5ms per handler call |
| Scroll handler time | Wrapper with `performance.now()` | <5ms per handler call |

---

## Risk Register

| # | Risk | Probability | Impact | Mitigation | Owner |
|---|------|-------------|--------|------------|-------|
| 1 | P2 (DomScanner) introduces regression in URL discovery on complex SPAs | Medium | High | Keep old scanner code behind feature flag; A/B test on top 50 SPAs before full rollout | `.agents/AGENT_BROWSER_DELTA_OBSERVER_SCANNER.md` |
| 2 | P4 (RAF batching) causes badge flicker on fast-scrolling pages | Low | Medium | Use `requestAnimationFrame` with coalescing; test with automated scroll simulations | `.agents/AGENT_BROWSER_BETA_UI_BADGE.md` |
| 3 | P5 (lazy init) delays badge injection on slow-connection pages where user scrolls before Phase 2 starts | Medium | Medium | Reduce Phase 2 timeout from 1s to 500ms; add scroll-triggered immediate activation | `.agents/AGENT_BROWSER_ALPHA_CORE_PIPELINE.md` |
| 4 | P6 (iframe early-exit) misses a social platform iframe pattern | Low | High | Comprehensive allowlist testing; add logging for iframe detection misses | `.agents/AGENT_BROWSER_CHARLIE_CONFIG.md` |
| 5 | P11 (`document_idle`) breaks extension on pages that require `document_start` behavior | Low | High | Test on top 100 extensions; document any `document_start` dependencies | `.agents/AGENT_BROWSER_CHARLIE_CONFIG.md` |
| 6 | Cumulative changes exceed Chrome extension budget (4MB total) | Low | Medium | Monitor bundle size per sprint; tree-shake dead code (P12) | `.agents/AGENT_BROWSER_CHARLIE_CONFIG.md` |
| 7 | Cross-team coordination delays (multiple agents touching same files) | Medium | Medium | Use clear file ownership per task; code review before merge; feature flags prevent conflicts | Project Lead |
| 8 | Performance improvements don't translate to real-world <500ms target | Medium | High | Measure after each sprint; adjust scope if needed; fall back to <1000ms target if necessary | Project Lead |

---

## Performance Budget

### Sprint-by-Sprint Targets

| Sprint | Target | Measurement Method |
|--------|--------|-------------------|
| **Sprint 1** (P1, P11, P6) | Time to first badge: **<2s** (from 10s) | `performance.mark()` on content script load and first badge injection |
| **Sprint 2** (P2, P4, P9) | Time to first badge: **<1s**<br>Layout recalculations: **<50** (from 200+) | Chrome DevTools Performance tab |
| **Sprint 3** (P3, P5, P10) | Time to first badge: **<500ms**<br>Main thread blocking: **<100ms** | Long Tasks API + Performance tab |
| **Sprint 4** (P7, P8, P12) | Time to first badge: **<500ms** (maintain)<br>DOM API calls: **<2,000** (from 20,000+) | Wrapper counters + Performance tab |

### Final Target

| Metric | Before | After | Improvement |
|--------|--------|-------|-------------|
| Time to first badge | 10,000ms | **<500ms** | **20x faster** |
| Layout recalculations | 200+ | **<10** | **20x fewer** |
| `querySelectorAll(a[href])` calls | 400+ | **1** | **400x fewer** |
| Main thread blocking | 3-6s | **<100ms** | **30-60x less** |
| DOM API calls per scan | 20,000 | **<2,000** | **10x fewer** |
| Bundle size | ~800KB | **<800KB** (no increase) | Maintained |

---

## Agent Responsibilities Summary

| Agent | File | Responsibilities |
|-------|------|-----------------|
| `.agents/AGENT_BROWSER_ALPHA_CORE_PIPELINE.md` | `apps/browser-extension/src/content/index.ts` | Core pipeline orchestration, `linkShieldCallback`, `handleBatchScan`, `SeenUrlSet` |
| `.agents/AGENT_BROWSER_BETA_UI_BADGE.md` | `apps/browser-extension/src/content/badge-injector.ts` | Badge injection, `lazilyInjectBadge`, RAF batching, `DomBatcher` |
| `.agents/AGENT_BROWSER_DELTA_OBSERVER_SCANNER.md` | `apps/browser-extension/src/content/proactive-observer.ts` | DOM scanning, `DomScanner`, `isInContentArea`, `MutationObserver`, scroll handling, dead code removal |
| `.agents/AGENT_BROWSER_ECHO_PLATFORM_ADAPTORS.md` | `apps/browser-extension/src/content/social-adaptors/` | Platform adaptors (Gmail, WhatsApp, Telegram), lazy init, iframe handling |
| `.agents/AGENT_BROWSER_FOXTROT_BACKGROUND_WASM.md` | `apps/browser-extension/src/background/index.ts` | Background script, WASM scanning, chunked results streaming |
| `.agents/AGENT_BROWSER_CHARLIE_CONFIG.md` | `apps/browser-extension/manifest.json` | Manifest configuration, feature flags, rollback plan, monitoring |

---

*This document is auto-generated from `docs/mid-term-analysis-01052026.md`. Update the source document first, then regenerate this task tracker.*
