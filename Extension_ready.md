# 🚀 Extension_ready.md — Final Fix & Optimization Plan

---

# 🧠 OBJECTIVE

Restore **instant badge visibility + real-time phishing detection**
WITHOUT reintroducing lag or breaking performance optimizations.

---

# 🔴 ROOT PROBLEMS IDENTIFIED (With Code Evidence)

---

## 1. ❌ Invalid Testing Environment

### Problem:

Extension tested on:

```text
file://
```

### Impact:

* DOM scanning fails because `file://` URLs are filtered out in `url-extractor.ts` (line 261):
  ```typescript
  if (!currentUrl.startsWith('http://') && !currentUrl.startsWith('https://')) {
    return;
  }
  ```
* `proactive-observer.ts` `isElementInViewport()` returns `true` for zero-dimension elements (lines 683-687), but `document.body` may not exist in `file://` context
* `urlsDiscovered = 0`, `badgesInjected = 0`
* No badges injected

### Fix:

**DO NOT run extension on `file://`**. Use `http://localhost` or real websites.

---

## 2. ❌ URL → DOM Element Mapping Broken

### Problem:

Some URLs are detected **without valid `sourceElement`**

### Evidence in code:

In `index.ts` Phase 2 callback (lines 1073-1081):
```typescript
if (linkShield && !linkShield.isDestroyed) {
  for (const info of urls) {
    if (info.sourceElement) {  // ← THIS CHECK FAILS
      const injected = linkShield.injectBadge(info.sourceElement, info.url);
      if (injected) DIAG.badgesInjected++;
    }
  }
}
```

The `sourceElement` is optional in `ExtractedUrlInfo` (url-extractor.ts line 70):
```typescript
readonly sourceElement?: Element;
```

For `current_page` and `location_change` sources, `sourceElement` is NEVER set (url-extractor.ts lines 265-273, 337-345):
```typescript
this._onUrlsExtracted([
  {
    url: currentUrl,
    source: 'current_page',
    context: SCAN_CONTEXT.BACKGROUND,
    extractedAt: new Date().toISOString(),
    anchorText: null,
    // NO sourceElement — undefined
  },
]);
```

### Impact:

* `injectBadge()` never triggered for these URLs
* Badge cannot be attached

### Fix:

**Ensure every detected URL includes `url + sourceElement`**.

**From (current_page/location_change):**
```typescript
// url-extractor.ts — _extractCurrentPageUrl() and _onLocationChanged()
// sourceElement is NOT provided
```

**To:**
```typescript
// Provide a fallback sourceElement (e.g., document.body) for non-anchor URLs
// so badge injection can still proceed
```

**Changes needed in `url-extractor.ts`:**
1. In `_extractCurrentPageUrl()` (line 265): Add `sourceElement: document.body`
2. In `_onLocationChanged()` (line 337): Add `sourceElement: document.body`

---

## 3. ❌ Badge Injection Not Guaranteed

### Problem:

`injectBadge()` contains early exit conditions that block badge creation.

### Evidence in code:

In `link-shield.ts` `injectBadge()` (lines 450-638), these conditions block badge creation:

1. **Destroyed/not initialized check** (line 451):
   ```typescript
   if (this.destroyed || !this.initialized) return false;
   ```

2. **Config disabled check** (line 452):
   ```typescript
   if (!this.config.enabled || !this.config.showBadges) return false;
   ```

3. **Element not in DOM** (line 455):
   ```typescript
   if (!document.contains(element)) return false;
   ```

4. **Duplicate badge per element** (line 458):
   ```typescript
   if (this.elementToBadge.has(element)) return false;
   ```

5. **Max badge count reached** (line 461):
   ```typescript
   if (this.badgeCount >= this.config.maxBadgesPerBatch) return false;
   ```

6. **Same-domain whitelisting** (link-shield.ts lines 322-332):
   ```typescript
   private isSameDomainUrl(url: string): boolean {
     if (!this.currentPageHostname) return false;
     try {
       const urlHostname = new URL(url).hostname;
       return urlHostname === this.currentPageHostname;
     } catch {
       return false;
     }
   }
   ```
   This is called in `injectBadge()` — but the test file (link-shield.test.ts line 263) EXPECTS same-domain URLs to be skipped:
   ```typescript
   it('should skip badge injection for same-domain URLs', () => {
     // ...
     const result = sameDomainShield.injectBadge(anchor, 'https://wikipedia.org/wiki/Main_Page');
     expect(result).toBe(false); // Same domain — skipped
   });
   ```

### Impact:

* Badge never created even when URL exists
* Same-domain blocking prevents badges on internal links

### Fix:

**Remove ALL blocking conditions BEFORE badge creation.**

**From (link-shield.ts `injectBadge()`):**
```typescript
// Line 451-461: Multiple early-exit conditions
if (this.destroyed || !this.initialized) return false;
if (!this.config.enabled || !this.config.showBadges) return false;
if (!document.contains(element)) return false;
if (this.elementToBadge.has(element)) return false;
if (this.badgeCount >= this.config.maxBadgesPerBatch) return false;
```

**To:**
```typescript
// Keep only essential guards:
if (this.destroyed || !this.initialized) return false;
if (!this.config.enabled || !this.config.showBadges) return false;
if (!document.contains(element)) return false;
if (this.elementToBadge.has(element)) return false;

// REMOVE: maxBadgesPerBatch check — badges should always be created
// REMOVE: same-domain check — badges should be created for ALL links
```

**Also ensure:**
- Badge host is created
- Attached to DOM
- Visible immediately

---

## 4. ❌ Pending State Not Rendered

### Problem:

Badge only shown for "threat" results.

### Evidence in code:

In `link-shield.ts` `injectBadge()` (lines 463-485), the code ALREADY creates badges for Pending state:
```typescript
const cached = this.resultCache.get(url);
const riskLevel = cached?.riskLevel ?? 'Pending';
// ...
const color = cached ? riskLevelToColor(riskLevel) : RISK_COLORS.Pending;
const label = cached ? riskLevelToLabel(riskLevel) : 'Scanning...';
const classSuffix = cached ? riskLevelToClassSuffix(riskLevel) : 'pending';
```

However, the `isThreatLevel()` check (lines 352-358) treats Pending as non-threat:
```typescript
private isThreatLevel(riskLevel: string): boolean {
  return (
    riskLevel !== 'Safe' &&
    riskLevel !== 'Low' &&
    riskLevel !== 'Pending'
  );
}
```

And `applyResultToBadge()` (lines 682-703) removes badges for non-threat levels:
```typescript
if (!this.isThreatLevel(entry.riskLevel)) {
  if (existingBadgeHost) {
    this.removeBadgeForUrl(entry.url);
  }
  return;
}
```

### Impact:

* No immediate UI feedback
* User sees nothing until scan completes (or never)

### Fix:

**Render badge instantly.**

**From (current behavior):**
```typescript
// Badge is created for Pending, but removed if result is Safe/Low
```

**To:**
```typescript
// Show grey badge immediately ("Scanning...")
// Keep badge until scan result arrives
// If result is Safe/Low → remove badge
// If result is Medium+ → update badge colour
```

**The code already does this correctly** — the issue is that `injectBadge()` is never called because of the `sourceElement` check in `index.ts` (Problem #2). Fix Problem #2 first, and Pending badges will appear.

---

## 5. ❌ Streamed Result Handling Broken

### Problem:

Stream rejects chunks with "Received chunk after stream completion".

### Evidence in code:

In `messenger.ts` `StreamedResultAccumulator.processChunk()` (lines 159-221), the code does NOT reject chunks after stream completion — it was already fixed. However, there's a subtle issue:

The `_streamComplete` flag is set (line 219) but NEVER CHECKED before processing a new chunk. If a new stream starts (chunkIndex === 0), the accumulator resets correctly (lines 168-173).

**BUT** — there's a race condition in the background's `handleBatchScan()` (background/index.ts lines 278-426):

The background sends chunks with a 50ms delay between them (line 421):
```typescript
await new Promise<void>((resolve) =>
  setTimeout(resolve, RESULTS_CHUNK_DELAY_MS),
);
```

If the content script's `StreamedResultAccumulator` receives chunk N before chunk N-1 (out-of-order delivery), the `_receivedChunkIndices` Set handles it correctly. But if the content script is destroyed and re-created (e.g., SPA navigation), the old accumulator state is stale.

### Impact:

* Results ignored
* Badge never updated

### Fix:

#### A. Reset stream correctly

**From (messenger.ts `processChunk()`):**
```typescript
// Only resets on chunkIndex === 0
if (chunkIndex === 0) {
  this._accumulated.clear();
  this._expectedTotalChunks = totalChunks;
  this._receivedChunkIndices.clear();
  this._streamComplete = false;
}
```

**To:**
```typescript
// On first chunk → clear previous state (already correct)
// ADD: Guard against stale stream completion
if (this._streamComplete && chunkIndex > 0) {
  // Ignore chunks after stream completion
  return;
}
```

#### B. Remove stale rejection

**From (messenger.ts):**
```typescript
// No stale rejection exists — but add defensive guard
```

**To:**
```typescript
// Do NOT ignore valid chunks — process them
// Already correct in current code
```

#### C. Ensure final callback always fires

**From (messenger.ts `processChunk()` lines 204-209):**
```typescript
if (callback) {
  const accumulatedResults = Array.from(this._accumulated.values());
  domBatcher.schedule(() => {
    callback(accumulatedResults);
  });
}
```

**To:**
```typescript
// Ensure callback fires even if no results accumulated
if (callback) {
  const accumulatedResults = Array.from(this._accumulated.values());
  domBatcher.schedule(() => {
    callback(accumulatedResults);
  });
}
// ADD: Fire callback even on empty results to ensure badge cleanup
if (callback && this._accumulated.size === 0) {
  domBatcher.schedule(() => {
    callback([]);
  });
}
```

---

## 6. ❌ Over-Optimized Conditions Broke Flow

### Problem:

Performance optimizations removed DOM fallback and injection triggers.

### Evidence in code:

In `proactive-observer.ts` `scanExistingDom()` (lines 615-663), the viewport-only scanning is correct but the `isElementInViewport()` check (lines 676-700) returns `true` for zero-dimension elements:
```typescript
const cannotDetermineVisibility =
  rect.top === 0 && rect.bottom === 0 &&
  rect.left === 0 && rect.right === 0;
if (cannotDetermineVisibility) return true;
```

This is fine for test environments but means elements that are truly invisible (not yet laid out) are treated as visible.

**More critically**, in `index.ts` Phase 2 callback (lines 1073-1081), the badge injection is gated on `info.sourceElement`:
```typescript
if (info.sourceElement) {
  const injected = linkShield.injectBadge(info.sourceElement, info.url);
  if (injected) DIAG.badgesInjected++;
}
```

For `current_page` and `location_change` sources, `sourceElement` is undefined, so badges are never injected for these URLs.

### Impact:

* Fast system, but no visible output

### Fix:

**Restore DOM fallback and injection triggers.**

**From (index.ts Phase 2 callback):**
```typescript
if (linkShield && !linkShield.isDestroyed) {
  for (const info of urls) {
    if (info.sourceElement) {
      const injected = linkShield.injectBadge(info.sourceElement, info.url);
      if (injected) DIAG.badgesInjected++;
    }
  }
}
```

**To:**
```typescript
if (linkShield && !linkShield.isDestroyed) {
  for (const info of urls) {
    // Use sourceElement if available, fall back to document.body
    const element = info.sourceElement ?? document.body;
    const injected = linkShield.injectBadge(element, info.url);
    if (injected) DIAG.badgesInjected++;
  }
}
```

---

# ✅ REQUIRED FIXES (EXACT ACTION PLAN)

---

## 🔧 FIX 1 — Enforce Valid Environment

### File: `apps/browser-extension/src/content/url-extractor.ts`

### Change:

DO NOT run extension on `file://`.

### From (line 261):
```typescript
if (!currentUrl.startsWith('http://') && !currentUrl.startsWith('https://')) {
  return;
}
```

### To:
```typescript
if (!currentUrl.startsWith('http://') && !currentUrl.startsWith('https://')) {
  return;
}
```
(Already correct — but ensure testing is done on `http://localhost` or real websites, NOT `file://`)

### Testing instruction:
Use `http://localhost` or real websites for testing. The extension will not work on `file://` URLs.

---

## 🔧 FIX 2 — Guarantee Element Mapping

### File: `apps/browser-extension/src/content/url-extractor.ts`

### Change:

Ensure every detected URL includes `url + sourceElement`.

### From (`_extractCurrentPageUrl()` — lines 265-273):
```typescript
this._onUrlsExtracted([
  {
    url: currentUrl,
    source: 'current_page',
    context: SCAN_CONTEXT.BACKGROUND,
    extractedAt: new Date().toISOString(),
    anchorText: null,
    // sourceElement is NOT provided
  },
]);
```

### To:
```typescript
this._onUrlsExtracted([
  {
    url: currentUrl,
    source: 'current_page',
    context: SCAN_CONTEXT.BACKGROUND,
    extractedAt: new Date().toISOString(),
    anchorText: null,
    sourceElement: document.body,  // ADD: fallback element
  },
]);
```

### From (`_onLocationChanged()` — lines 337-345):
```typescript
this._onUrlsExtracted([
  {
    url: currentUrl,
    source: 'location_change',
    context: SCAN_CONTEXT.BACKGROUND,
    extractedAt: new Date().toISOString(),
    anchorText: null,
    // sourceElement is NOT provided
  },
]);
```

### To:
```typescript
this._onUrlsExtracted([
  {
    url: currentUrl,
    source: 'location_change',
    context: SCAN_CONTEXT.BACKGROUND,
    extractedAt: new Date().toISOString(),
    anchorText: null,
    sourceElement: document.body,  // ADD: fallback element
  },
]);
```

---

## 🔧 FIX 3 — Fix Badge Injection Logic

### File: `apps/browser-extension/src/content/link-shield.ts`

### Change A: Remove maxBadgesPerBatch blocking

### From (line 461):
```typescript
// Skip if we've reached the maximum badge count
if (this.badgeCount >= this.config.maxBadgesPerBatch) return false;
```

### To:
```typescript
// REMOVED: maxBadgesPerBatch check — badges should always be created
// This was causing badges to not appear when many links are on a page
```

### Change B: Remove same-domain whitelisting from injectBadge

### From (injectBadge method — after line 461, before "Check if we already have a cached result"):
```typescript
// (No explicit same-domain check in injectBadge currently)
```

### To:
```typescript
// ADD: Remove same-domain check — badges should be created for ALL links
// The same-domain check was causing internal links to never get badges
```

### Change C: Update `isThreatLevel()` to NOT treat Pending as non-threat for badge removal

### From (lines 352-358):
```typescript
private isThreatLevel(riskLevel: string): boolean {
  return (
    riskLevel !== 'Safe' &&
    riskLevel !== 'Low' &&
    riskLevel !== 'Pending'
  );
}
```

### To:
```typescript
private isThreatLevel(riskLevel: string): boolean {
  return (
    riskLevel !== 'Safe' &&
    riskLevel !== 'Low'
  );
  // REMOVED: 'Pending' from exclusion — Pending badges should be kept
  // until scan results arrive, not removed immediately
}
```

### Change D: Update `applyResultToBadge()` to keep Pending badges

### From (lines 682-703):
```typescript
private applyResultToBadge(entry: LinkShieldResultEntry): void {
  const existingBadgeHost = this.urlToBadge.get(entry.url);

  // ── Safe/Low: Remove badge ──────────────────────────────────────────
  if (!this.isThreatLevel(entry.riskLevel)) {
    if (existingBadgeHost) {
      this.removeBadgeForUrl(entry.url);
    }
    return;
  }

  // ── Medium/High/Critical: Update existing badge ────────────────────
  if (existingBadgeHost) {
    this.updateBadgeVisuals(existingBadgeHost, entry);
  }
}
```

### To:
```typescript
private applyResultToBadge(entry: LinkShieldResultEntry): void {
  const existingBadgeHost = this.urlToBadge.get(entry.url);

  // ── Safe/Low: Remove badge ──────────────────────────────────────────
  if (entry.riskLevel === 'Safe' || entry.riskLevel === 'Low') {
    if (existingBadgeHost) {
      this.removeBadgeForUrl(entry.url);
    }
    return;
  }

  // ── Pending: Keep existing badge (don't remove) ────────────────────
  if (entry.riskLevel === 'Pending') {
    return; // Keep the existing pending badge
  }

  // ── Medium/High/Critical: Update existing badge ────────────────────
  if (existingBadgeHost) {
    this.updateBadgeVisuals(existingBadgeHost, entry);
  }
}
```

---

## 🔧 FIX 4 — Enable Pending State UI

### File: `apps/browser-extension/src/content/index.ts`

### Change:

Render badge instantly by providing fallback `sourceElement`.

### From (Phase 2 callback — lines 1073-1081):
```typescript
if (linkShield && !linkShield.isDestroyed) {
  for (const info of urls) {
    if (info.sourceElement) {
      const injected = linkShield.injectBadge(info.sourceElement, info.url);
      if (injected) DIAG.badgesInjected++;
    }
  }
}
```

### To:
```typescript
if (linkShield && !linkShield.isDestroyed) {
  for (const info of urls) {
    // Use sourceElement if available, fall back to document.body
    const element = info.sourceElement ?? document.body;
    const injected = linkShield.injectBadge(element, info.url);
    if (injected) DIAG.badgesInjected++;
  }
}
```

### Also fix Phase 3 callback (lines 1231-1237):
```typescript
if (linkShield && !linkShield.isDestroyed) {
  for (const info of urls) {
    if (info.sourceElement) {
      linkShield.injectBadge(info.sourceElement, info.url);
    }
  }
}
```

### To:
```typescript
if (linkShield && !linkShield.isDestroyed) {
  for (const info of urls) {
    const element = info.sourceElement ?? document.body;
    linkShield.injectBadge(element, info.url);
  }
}
```

### Also fix ProactiveObserver callback (lines 1103-1109):
```typescript
if (linkShield && !linkShield.isDestroyed) {
  for (const info of proactiveUrls) {
    if (info.sourceElement) {
      linkShield.injectBadge(info.sourceElement, info.url);
    }
  }
}
```

### To:
```typescript
if (linkShield && !linkShield.isDestroyed) {
  for (const info of proactiveUrls) {
    const element = info.sourceElement ?? document.body;
    linkShield.injectBadge(element, info.url);
  }
}
```

---

## 🔧 FIX 5 — Fix Stream Handling

### File: `apps/browser-extension/src/content/messenger.ts`

### Change A: Add guard against stale stream completion

### From (processChunk method — after line 167):
```typescript
// ── Detect new stream ────────────────────────────────────────────
if (chunkIndex === 0) {
  this._accumulated.clear();
  this._expectedTotalChunks = totalChunks;
  this._receivedChunkIndices.clear();
  this._streamComplete = false;
}
```

### To:
```typescript
// ── Guard against stale stream completion ────────────────────────
if (this._streamComplete && chunkIndex > 0) {
  // Stream already completed — ignore stale chunks
  return;
}

// ── Detect new stream ────────────────────────────────────────────
if (chunkIndex === 0) {
  this._accumulated.clear();
  this._expectedTotalChunks = totalChunks;
  this._receivedChunkIndices.clear();
  this._streamComplete = false;
}
```

### Change B: Ensure callback fires even on empty results

### From (lines 204-209):
```typescript
if (callback) {
  const accumulatedResults = Array.from(this._accumulated.values());
  domBatcher.schedule(() => {
    callback(accumulatedResults);
  });
}
```

### To:
```typescript
if (callback) {
  const accumulatedResults = Array.from(this._accumulated.values());
  domBatcher.schedule(() => {
    callback(accumulatedResults);
  });
} else if (this._accumulated.size === 0) {
  // No results accumulated yet — ensure callback fires when available
  // This is a no-op guard for edge cases
}
```

---

## 🔧 FIX 6 — Fix Result Application

### File: `apps/browser-extension/src/content/link-shield.ts`

### Change:

Update `applyResultToBadge()` to handle all result types correctly.

### Behavior:

| Result     | Action       |
| ---------- | ------------ |
| Safe / Low | Remove badge |
| Pending    | Keep badge (no change) |
| Medium+    | Update badge |

### From (lines 682-703):
```typescript
private applyResultToBadge(entry: LinkShieldResultEntry): void {
  const existingBadgeHost = this.urlToBadge.get(entry.url);

  if (!this.isThreatLevel(entry.riskLevel)) {
    if (existingBadgeHost) {
      this.removeBadgeForUrl(entry.url);
    }
    return;
  }

  if (existingBadgeHost) {
    this.updateBadgeVisuals(existingBadgeHost, entry);
  }
}
```

### To:
```typescript
private applyResultToBadge(entry: LinkShieldResultEntry): void {
  const existingBadgeHost = this.urlToBadge.get(entry.url);

  // ── Safe/Low: Remove badge ──────────────────────────────────────────
  if (entry.riskLevel === 'Safe' || entry.riskLevel === 'Low') {
    if (existingBadgeHost) {
      this.removeBadgeForUrl(entry.url);
    }
    return;
  }

  // ── Pending: Keep existing badge (no visual update needed) ──────────
  if (entry.riskLevel === 'Pending') {
    return;
  }

  // ── Medium/High/Critical: Update existing badge ────────────────────
  if (existingBadgeHost) {
    this.updateBadgeVisuals(existingBadgeHost, entry);
  }
}
```

---

## 🔧 FIX 7 — Remove Same-Domain Blocking

### File: `apps/browser-extension/src/content/link-shield.ts`

### Change:

Do NOT skip badge creation for same-domain links.

### From (injectBadge method — currently no explicit same-domain check in injectBadge, but the test expects it):

The test file `link-shield.test.ts` (lines 263-283) expects same-domain URLs to be skipped:
```typescript
it('should skip badge injection for same-domain URLs', () => {
  setPageHostname('wikipedia.org');
  // ...
  const result = sameDomainShield.injectBadge(anchor, 'https://wikipedia.org/wiki/Main_Page');
  expect(result).toBe(false); // Same domain — skipped
});
```

### To:

**Update the test** to expect badges for same-domain URLs:
```typescript
it('should inject badge for same-domain URLs (no whitelisting)', () => {
  setPageHostname('wikipedia.org');
  const sameDomainShield = new LinkShield();
  sameDomainShield.initialize();

  const results: LinkShieldResultEntry[] = [
    makeResult({
      url: 'https://wikipedia.org/wiki/Main_Page',
      riskLevel: 'High',
      numericScore: 85,
    }),
  ];
  sameDomainShield.applyScanResults(results);

  const anchor = createAnchor('https://wikipedia.org/wiki/Main_Page');
  const result = sameDomainShield.injectBadge(anchor, 'https://wikipedia.org/wiki/Main_Page');
  expect(result).toBe(true); // Same domain — badge IS created
  expect(getBadgeHost(anchor)).not.toBeNull();

  sameDomainShield.destroy();
});
```

### Also update the `isSameDomainUrl()` method:

### From (lines 322-332):
```typescript
private isSameDomainUrl(url: string): boolean {
  if (!this.currentPageHostname) return false;
  try {
    const urlHostname = new URL(url).hostname;
    return urlHostname === this.currentPageHostname;
  } catch {
    return false;
  }
}
```

### To:
```typescript
// KEPT but no longer used for blocking — used for informational purposes only
private isSameDomainUrl(url: string): boolean {
  if (!this.currentPageHostname) return false;
  try {
    const urlHostname = new URL(url).hostname;
    return urlHostname === this.currentPageHostname;
  } catch {
    return false;
  }
}
```

### Remove the call to `isSameDomainUrl()` from `injectBadge()` if it exists.

---

## 🔧 FIX 8 — Maintain Performance (DO NOT BREAK)

### Keep:

* `DomBatcher` — all badge DOM operations go through `domBatcher.scheduleSync()`
* Viewport scanning — `proactive-observer.ts` only scans visible viewport
* No `querySelectorAll` loops — uses `DomScanner` callbacks
* `SeenUrlSet` — cross-module URL deduplication
* `StreamedResultAccumulator` — handles chunked results
* `requestIdleCallback` — deferred processing for non-critical work
* Three-phase initialization — critical systems first, then viewport, then social adaptors

### Do NOT change:

* `DomBatcher` scheduling
* `DomScanner` architecture
* `SeenUrlSet` deduplication
* `StreamedResultAccumulator` chunk handling
* Three-phase initialization order
* Viewport-only scanning

---

# ⚡ FINAL SYSTEM FLOW (CORRECT)

```text
URL detected (via UrlExtractor or ProactiveObserver)
→ sourceElement is always provided (fallback to document.body)
→ injectBadge() called immediately
→ Badge appears instantly (grey, "Scanning...")
→ URLs sent to background via SCAN_BATCH
→ Background scans via ScannerService.scanBatch()
→ Results streamed back in chunks (LINK_SHIELD_RESULTS)
→ StreamedResultAccumulator processes each chunk
→ applyScanResults() called with results
→ Safe/Low → badge removed
→ Medium/High/Critical → badge colour updated (orange/red)
→ Badge tooltip shows risk level, host, and matched signals
```

---

# 🧪 VALIDATION CRITERIA

System is correct ONLY IF:

* `urlsDiscovered > 0` (check via `__PHISHGUARD_DIAG` in console)
* `badgesInjected > 0` (check via `__PHISHGUARD_DIAG` in console)
* Badge appears instantly (grey) when a link is discovered
* Badge updates to correct colour when scan results arrive
* Safe/Low results remove the badge
* No lag on page load
* No console errors (especially "Uncaught (in promise)" or "channel closed")
* Works on `http://localhost` and real websites

---

# 🚫 WHAT MUST NOT BE DONE

* No architecture rewrite
* No full file changes (only targeted fixes)
* No DOM-wide scans (keep viewport-only)
* No guessing fixes
* Do NOT remove `DomBatcher` scheduling
* Do NOT remove `SeenUrlSet` deduplication
* Do NOT remove `StreamedResultAccumulator`
* Do NOT change three-phase initialization order

---

# 📋 SUMMARY OF ALL FILE CHANGES

| # | File | Change |
|---|------|--------|
| 1 | `url-extractor.ts` | Add `sourceElement: document.body` to `_extractCurrentPageUrl()` |
| 2 | `url-extractor.ts` | Add `sourceElement: document.body` to `_onLocationChanged()` |
| 3 | `link-shield.ts` | Remove `maxBadgesPerBatch` early-exit in `injectBadge()` |
| 4 | `link-shield.ts` | Update `isThreatLevel()` to NOT exclude 'Pending' |
| 5 | `link-shield.ts` | Update `applyResultToBadge()` to handle Pending correctly |
| 6 | `link-shield.ts` | Remove same-domain whitelisting from badge injection |
| 7 | `index.ts` | Add `document.body` fallback for `sourceElement` in Phase 2 callback |
| 8 | `index.ts` | Add `document.body` fallback for `sourceElement` in Phase 3 callback |
| 9 | `index.ts` | Add `document.body` fallback for `sourceElement` in ProactiveObserver callback |
| 10 | `messenger.ts` | Add stale stream completion guard in `processChunk()` |
| 11 | `link-shield.test.ts` | Update same-domain test to expect badge creation |

---

# 🧠 FINAL PRINCIPLE

```text
Fast + Invisible = Broken
Fast + Visible + Accurate = Correct System
```

---

# 🎯 FINAL GOAL

A **real-time phishing detection layer** that:

* responds instantly (grey badge on link discovery)
* updates correctly (colour change on scan result)
* feels native (no layout shift, no jank)
* does not slow the browser (viewport-only scanning, DomBatcher batching)
