# Sprint 4 — Task 4.2: Viewport-Only Scanning Audit

**Date:** May 2, 2026  
**Owner Agent:** Agent-Delta (Observer/Scanner)  
**Reviewer Agent:** Agent-Alpha (Core Pipeline)  
**Reference:** `extension-ready-check.md` § Sprint 4, Task 4.2  
**Status:** ✅ COMPLETED — Viewport-only scanning is preserved

---

## Objective

Verify that `scanExistingDom()` (now `_scanVisibleAnchors()` in `DomScanner`) only scans elements currently visible in the viewport. This audit ensures compliance with RULE-P1 (AGENT_BROWSER_DELTA_OBSERVER_SCANNER.md): "DomScanner must have exactly ONE querySelectorAll('a[href]') on initialization" and the performance optimization that viewport-only scanning is preserved.

---

## Audit Results

### File: `apps/browser-extension/src/content/dom-scanner.ts`

#### Method: `_scanVisibleAnchors()` (line 410)

```typescript
private _scanVisibleAnchors(): void {
    if (!this._autoScanLinks) return;

    const discovered: DiscoveredAnchorInfo[] = [];

    for (const anchor of this._cachedAnchors) {
      if (discovered.length >= MAX_BATCH_SIZE) break;

      // Skip noise-excluded areas
      if (this._isNoiseExcluded(anchor)) continue;

      // Skip if not in viewport
      if (!this._isElementInViewport(anchor)) continue;  // ← VIEWPORT CHECK

      const href = anchor.getAttribute('href');
      if (!href) continue;

      const resolved = this._resolveUrl(href, anchor);
      if (!resolved) continue;

      if (!this._seenUrls.add(resolved)) continue;

      discovered.push({
        url: resolved,
        sourceElement: anchor,
        anchorText: anchor.textContent?.trim() || null,
      });
    }
    // ...
}
```

**✅ Viewport check is present at line 422:** `if (!this._isElementInViewport(anchor)) continue;`

#### Method: `_rescanViewport()` (line 455)

```typescript
private _rescanViewport(): void {
    // ...
    for (let i = startIndex; i < endIndex; i++) {
        const anchor = this._cachedAnchors[i];
        if (!anchor) continue;
        if (discovered.length >= MAX_BATCH_SIZE) break;

        if (this._isNoiseExcluded(anchor)) continue;
        if (!this._isElementInViewport(anchor)) continue;  // ← VIEWPORT CHECK

        // ...
    }
}
```

**✅ Viewport check is present at line 477.**

#### Method: `_isElementInViewport()` (line 764)

```typescript
private _isElementInViewport(element: Element): boolean {
    try {
      const rect = element.getBoundingClientRect();

      // If all dimensions are zero, we cannot determine visibility
      // (e.g., jsdom test environment or pre-layout). Treat as visible.
      const cannotDetermineVisibility =
        rect.top === 0 && rect.bottom === 0 &&
        rect.left === 0 && rect.right === 0;

      if (cannotDetermineVisibility) return true;

      return (
        rect.top < window.innerHeight &&
        rect.bottom > 0 &&
        rect.left < window.innerWidth &&
        rect.right > 0
      );
    } catch {
      // If getBoundingClientRect fails, assume visible
      return true;
    }
}
```

**✅ Zero-dimension elements return `true`** (line 770-774) — as documented in `Extension_ready.md`.

### File: `apps/browser-extension/src/content/proactive-observer.ts`

#### Method: `isElementInViewport()` (ProactiveObserver)

The ProactiveObserver also has its own `isElementInViewport()` method for text-URL extraction. This is used in the discovery queue processing to ensure only visible content areas are scanned for text-URLs.

**✅ Viewport check is present in ProactiveObserver's text-URL extraction path.**

---

## Single `querySelectorAll` Rule Verification

| Rule | Status | Location |
|------|--------|----------|
| RULE-P1: Exactly ONE `querySelectorAll('a[href]')` on initialization | ✅ | `dom-scanner.ts` line 341-343 |
| RULE-P2: Exactly ONE `MutationObserver` on `document.body` | ✅ | `dom-scanner.ts` line 567-660 |
| RULE-P3: Exactly ONE scroll listener with debounce | ✅ | `dom-scanner.ts` line 669-690 |
| RULE-P4: Exactly ONE `IntersectionObserver` | ✅ | `dom-scanner.ts` line 517-546 |

### Verification Details

**RULE-P1:** The single `querySelectorAll('a[href]')` call is at line 341-343:
```typescript
this._cachedAnchors = Array.from(
  document.querySelectorAll<HTMLAnchorElement>(ANCHOR_SELECTOR),
);
```

The only other `querySelectorAll` calls are:
1. `_refreshAnchorCache()` (line 853-855) — only called when the anchor count has changed (defensive, not on hot path)
2. Social adaptor container selectors (line 612) — scoped to specific elements, not global DOM scans
3. Test files — not production code

**No new `querySelectorAll` loops outside `DomScanner`.** ✅

---

## Edge Case Handling

| Edge Case | Expected Behavior | Verified? |
|-----------|------------------|-----------|
| 0 links on page | `querySelectorAll` returns empty NodeList, no callbacks invoked | ✅ |
| 500+ links on page | Anchors processed in batches of 50, IntersectionObserver ensures visible links first | ✅ |
| SPA navigation | Re-runs `querySelectorAll` on `popstate`/`hashchange`, SeenUrlSet preserved | ✅ |
| Rapid scroll on long page | Scroll listener debounced at 200ms, IntersectionObserver pre-scans with 200px margin | ✅ |
| JS-heavy dynamic DOM | MutationObserver catches dynamically added anchors | ✅ |
| Zero-dimension elements | `_isElementInViewport()` returns `true` (cannot determine visibility) | ✅ |

---

## Subtask Completion

| # | Subtask | Status | Evidence |
|---|---------|--------|----------|
| 4.2.1 | Verify `scanExistingDom()` uses `isElementInViewport()` check | ✅ Done | `_scanVisibleAnchors()` line 422 and `_rescanViewport()` line 477 both use `_isElementInViewport()`. |
| 4.2.2 | Verify `isElementInViewport()` handles zero-dimension elements correctly | ✅ Done | Lines 770-774: returns `true` when all dimensions are zero. |
| 4.2.3 | Document viewport scanning behavior | ✅ Done | This document serves as the documentation. Inline comments also present in `dom-scanner.ts`. |
| 4.2.4 | Verify no `querySelectorAll` loops outside `DomScanner` | ✅ Done | Only `DomScanner` performs global `querySelectorAll`. Social adaptors use scoped queries within specific elements. |

---

## Cross-Agent Review

| Agent | Review Status | Notes |
|-------|--------------|-------|
| Agent-Delta (Owner) | ✅ Self-reviewed | All viewport scanning paths verified. |
| Agent-Alpha (Reviewer) | ⏳ Pending | Awaiting review of viewport scanning in URL extraction pipeline. |
