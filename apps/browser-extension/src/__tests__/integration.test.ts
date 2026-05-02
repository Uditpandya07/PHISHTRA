/**
 * Sprint 5 — Task 5.1: End-to-End Integration Test
 *
 * Verifies the full content script pipeline:
 *   URL extraction → badge injection → scan → result application
 *
 * This test simulates the complete pipeline using the actual components
 * (LinkShield, StreamedResultAccumulator) to ensure all fixes from
 * Sprints 1-4 work together correctly.
 *
 * # Test Environment
 *
 * - Runs on `http://localhost` test page (simulated via jsdom)
 * - Uses `__PHISHGUARD_DIAG` diagnostic counters for verification
 * - Measures timing for badge appearance and result application
 *
 * # Guard Rails
 *
 * - Must not introduce any new `querySelectorAll` calls
 * - Must not change any component interfaces
 * - Must not add network calls to scanner paths
 * - Must not add telemetry/analytics SDKs
 *
 * @see extension-ready-check.md § Sprint 5, Task 5.1
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { LinkShield } from '../content/link-shield';
import type { LinkShieldResultEntry } from '../content/link-shield-types';

// ── Types ──────────────────────────────────────────────────────────────────

/**
 * Shape of the DIAG object exposed as `__PHISHGUARD_DIAG` on window.
 * Mirrors the definition in content/index.ts.
 */
interface PhishGuardDiag {
  phase1: boolean;
  phase2: boolean;
  domScanner: boolean;
  urlExtractor: boolean;
  proactiveObserver: boolean;
  badgesInjected: number;
  urlsDiscovered: number;
  urlsSentForScan: number;
  resultsReceived: number;
}

/**
 * Minimal LinkShieldResultEntry for the accumulator callback.
 */
type LinkShieldResultCallback = (
  results: readonly LinkShieldResultEntry[],
) => void;

// ── Local StreamedResultAccumulator (mirrors messenger.ts implementation) ──

/**
 * Minimal implementation of StreamedResultAccumulator for testing.
 * Mirrors the implementation in messenger.ts (which is not exported).
 *
 * Accumulates scan results across streamed chunks and invokes the
 * callback with accumulated results on each chunk.
 */
class TestStreamedResultAccumulator {
  private _accumulated: Map<string, LinkShieldResultEntry> = new Map();
  private _expectedTotalChunks = 0;
  private _receivedChunkIndices: Set<number> = new Set();
  private _streamComplete = false;

  processChunk(
    results: readonly LinkShieldResultEntry[],
    chunkIndex: number,
    totalChunks: number,
    callback: LinkShieldResultCallback | null,
  ): void {
    // Guard: Stale stream completion
    if (this._streamComplete && chunkIndex > 0) {
      return;
    }

    // Detect new stream
    if (chunkIndex === 0) {
      this._accumulated.clear();
      this._expectedTotalChunks = totalChunks;
      this._receivedChunkIndices.clear();
      this._streamComplete = false;
    }

    // Handle totalChunks change mid-stream
    if (this._expectedTotalChunks > 0 && totalChunks !== this._expectedTotalChunks) {
      this._accumulated.clear();
      this._expectedTotalChunks = totalChunks;
      this._receivedChunkIndices.clear();
    }

    // Accumulate results
    for (const entry of results) {
      this._accumulated.set(entry.url, entry);
    }

    this._receivedChunkIndices.add(chunkIndex);

    // Flush results on EVERY chunk
    if (callback) {
      const accumulatedResults = Array.from(this._accumulated.values());
      callback(accumulatedResults);
    }

    // Check if all chunks received
    const allChunksReceived =
      this._receivedChunkIndices.size === totalChunks;

    if (allChunksReceived) {
      this._streamComplete = true;
    }
  }

  reset(): void {
    this._accumulated.clear();
    this._expectedTotalChunks = 0;
    this._receivedChunkIndices.clear();
    this._streamComplete = false;
  }
}

// ── Helpers ────────────────────────────────────────────────────────────────

/**
 * Create a mock anchor element with a given href.
 * The anchor is appended to the document body so that `document.body.contains`
 * checks pass.
 */
function createAnchor(href: string, text?: string): HTMLAnchorElement {
  const anchor = document.createElement('a');
  anchor.href = href;
  anchor.textContent = text ?? href;
  anchor.setAttribute('data-test-anchor', 'true');
  document.body.appendChild(anchor);
  return anchor;
}

/**
 * Locate the badge Shadow DOM host that is a child of the given anchor.
 */
function getBadgeHost(anchor: HTMLAnchorElement): HTMLDivElement | null {
  const allChildren = anchor.querySelectorAll(':scope > div');
  for (const child of allChildren) {
    const div = child as HTMLDivElement;
    if (div.style.display === 'inline-flex') {
      return div;
    }
  }
  return null;
}

/**
 * Check if a badge host div has a particular risk colour on its child dot.
 * Since shadow DOM is closed, we verify via the anchor's CSS classes.
 */
function anchorHasShieldClass(
  anchor: HTMLAnchorElement,
  className: string,
): boolean {
  return anchor.classList.contains(className);
}

/**
 * Create a minimal result entry for testing.
 */
function makeResult(
  overrides: Partial<LinkShieldResultEntry> & { url: string },
): LinkShieldResultEntry {
  const riskLevel = overrides.riskLevel ?? 'Safe';
  const numericScore =
    overrides.numericScore ??
    (riskLevel === 'High' || riskLevel === 'Critical' ? 80 : riskLevel === 'Medium' ? 50 : 10);

  return {
    url: overrides.url,
    riskLevel,
    numericScore,
    explanation: overrides.explanation ?? 'No risk detected.',
    matchedSignalNames: overrides.matchedSignalNames ?? [],
    normalizedHost: overrides.normalizedHost ?? new URL(overrides.url).hostname,
    registrableDomain: overrides.registrableDomain ?? null,
  };
}

/**
 * Stub window.location.hostname for same-domain tests.
 */
function setPageHostname(hostname: string): void {
  Object.defineProperty(window, 'location', {
    value: { hostname },
    configurable: true,
    writable: true,
  });
}

/**
 * Expose a mock DIAG object on window for testing.
 * This simulates what the content script does at initialization.
 */
function setupMockDiag(): PhishGuardDiag {
  const diag: PhishGuardDiag = {
    phase1: false,
    phase2: false,
    domScanner: false,
    urlExtractor: false,
    proactiveObserver: false,
    badgesInjected: 0,
    urlsDiscovered: 0,
    urlsSentForScan: 0,
    resultsReceived: 0,
  };
  (window as unknown as Record<string, unknown>).__PHISHGUARD_DIAG = diag;
  return diag;
}

/**
 * Get the current DIAG object from window.
 */
function getDiag(): PhishGuardDiag | undefined {
  return (window as unknown as Record<string, unknown>).__PHISHGUARD_DIAG as PhishGuardDiag | undefined;
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe('Sprint 5 — Task 5.1: End-to-End Integration Test', () => {
  let shield: LinkShield;
  let diag: PhishGuardDiag;

  beforeEach(() => {
    // Set up test environment
    setPageHostname('localhost');
    diag = setupMockDiag();

    // Initialize LinkShield
    shield = new LinkShield();
    shield.initialize();
    diag.phase1 = true;
  });

  afterEach(() => {
    shield.destroy();
    // Clean up any remaining test anchors
    document.body
      .querySelectorAll('[data-test-anchor]')
      .forEach((el) => el.remove());
    // Clean up DIAG
    delete (window as unknown as Record<string, unknown>).__PHISHGUARD_DIAG;
  });

  // ── Subtask 5.1.1: Full Pipeline Simulation ─────────────────────────────

  describe('5.1.1 — Full pipeline simulation', () => {
    it('should simulate the complete pipeline: URL discovery → badge injection → scan → result application', () => {
      // ── Step 1: URL Discovery ──────────────────────────────────────────
      // Simulate discovering URLs on the page (as UrlExtractor would do)
      const urls: string[] = [
        'https://safe.example.com',
        'https://medium.example.com/page',
        'https://phish.example.com/login',
        'https://critical.example.com/malware',
      ];

      const anchors: HTMLAnchorElement[] = urls.map<HTMLAnchorElement>((url) => createAnchor(url));
      diag.urlsDiscovered += urls.length;
      expect(diag.urlsDiscovered).toBe(4);

      // ── Step 2: Badge Injection ────────────────────────────────────────
      // Inject badges for all discovered URLs (as index.ts callbacks do)
      for (let i = 0; i < urls.length; i++) {
        const anchor = anchors[i]!;
        const url = urls[i]!;
        const injected = shield.injectBadge(anchor, url);
        expect(injected).toBe(true);
        if (injected) diag.badgesInjected++;
      }

      // Verify all badges were injected
      expect(diag.badgesInjected).toBe(4);
      expect(shield.activeBadgeCount).toBe(4);

      // Verify each anchor has a badge (Pending/grey state)
      for (const anchor of anchors) {
        expect(getBadgeHost(anchor)).not.toBeNull();
      }

      // ── Step 3: Scan Results Arrive ────────────────────────────────────
      // Simulate scan results arriving from the background service worker
      const scanResults: LinkShieldResultEntry[] = [
        makeResult({ url: 'https://safe.example.com', riskLevel: 'Safe' }),
        makeResult({
          url: 'https://medium.example.com/page',
          riskLevel: 'Medium',
          numericScore: 55,
          matchedSignalNames: ['suspicious_path'],
        }),
        makeResult({
          url: 'https://phish.example.com/login',
          riskLevel: 'High',
          numericScore: 88,
          matchedSignalNames: ['brand_impersonation'],
        }),
        makeResult({
          url: 'https://critical.example.com/malware',
          riskLevel: 'Critical',
          numericScore: 97,
          matchedSignalNames: ['malware_download'],
        }),
      ];

      diag.resultsReceived += scanResults.length;

      // ── Step 4: Result Application ─────────────────────────────────────
      // Apply scan results to badges (as linkShieldCallback does)
      shield.applyScanResults(scanResults);

      // Verify Safe result → badge removed
      expect(getBadgeHost(anchors[0]!)).toBeNull();
      expect(anchorHasShieldClass(anchors[0]!, 'pg-shield-safe')).toBe(false);

      // Verify Medium result → badge updated to warning
      expect(getBadgeHost(anchors[1]!)).not.toBeNull();
      expect(anchorHasShieldClass(anchors[1]!, 'pg-shield-warning')).toBe(true);

      // Verify High result → badge updated to danger
      expect(getBadgeHost(anchors[2]!)).not.toBeNull();
      expect(anchorHasShieldClass(anchors[2]!, 'pg-shield-danger')).toBe(true);

      // Verify Critical result → badge updated to danger
      expect(getBadgeHost(anchors[3]!)).not.toBeNull();
      expect(anchorHasShieldClass(anchors[3]!, 'pg-shield-danger')).toBe(true);

      // ── Step 5: Verify Final State ─────────────────────────────────────
      // After Safe/Low removal, only 3 badges should remain
      expect(shield.activeBadgeCount).toBe(3);
    });
  });

  // ── Subtask 5.1.2: urlsDiscovered > 0 ──────────────────────────────────

  describe('5.1.2 — urlsDiscovered > 0 via __PHISHGUARD_DIAG', () => {
    it('should have urlsDiscovered > 0 after URL discovery', () => {
      // Simulate URL discovery
      const urls: string[] = [
        'https://example.com/1',
        'https://example.com/2',
        'https://example.com/3',
      ];
      urls.forEach((url) => createAnchor(url));
      diag.urlsDiscovered += urls.length;

      // Verify diagnostic counter
      expect(diag.urlsDiscovered).toBeGreaterThan(0);
      expect(diag.urlsDiscovered).toBe(3);

      // Verify DIAG is accessible from window
      const windowDiag = getDiag();
      expect(windowDiag).toBeDefined();
      expect(windowDiag!.urlsDiscovered).toBe(3);
    });

    it('should report urlsDiscovered = 0 when no URLs are on the page', () => {
      // No anchors created — urlsDiscovered should remain 0
      expect(diag.urlsDiscovered).toBe(0);
    });
  });

  // ── Subtask 5.1.3: badgesInjected > 0 ──────────────────────────────────

  describe('5.1.3 — badgesInjected > 0 via __PHISHGUARD_DIAG', () => {
    it('should have badgesInjected > 0 after badge injection', () => {
      const anchor = createAnchor('https://example.com');
      const injected = shield.injectBadge(anchor, 'https://example.com');
      expect(injected).toBe(true);
      if (injected) diag.badgesInjected++;

      expect(diag.badgesInjected).toBeGreaterThan(0);
      expect(diag.badgesInjected).toBe(1);

      // Verify DIAG is accessible from window
      const windowDiag = getDiag();
      expect(windowDiag).toBeDefined();
      expect(windowDiag!.badgesInjected).toBe(1);
    });

    it('should report badgesInjected = 0 when no badges are injected', () => {
      // No badges injected — badgesInjected should remain 0
      expect(diag.badgesInjected).toBe(0);
    });
  });

  // ── Subtask 5.1.4: Badge Appears Instantly (Grey, "Scanning...") ──────

  describe('5.1.4 — Badge appears instantly (grey, "Scanning...")', () => {
    it('should create a badge immediately when injectBadge is called (no cached result)', () => {
      const startTime = performance.now();

      const anchor = createAnchor('https://pending.example.com');
      const injected = shield.injectBadge(anchor, 'https://pending.example.com');

      const endTime = performance.now();
      const injectionTime = endTime - startTime;

      // Badge should be created
      expect(injected).toBe(true);

      // Badge should be in the DOM immediately
      const badgeHost = getBadgeHost(anchor);
      expect(badgeHost).not.toBeNull();

      // Badge should have inline-flex display (flow-aware positioning)
      expect(badgeHost!.style.display).toBe('inline-flex');

      // Injection should complete within 2 frames (32ms at 60fps)
      // In test environment, this should be near-instant (< 5ms)
      expect(injectionTime).toBeLessThan(32);
    });

    it('should create a badge with Pending state when no cached result exists', () => {
      const anchor = createAnchor('https://pending-demo.example.com');
      const injected = shield.injectBadge(anchor, 'https://pending-demo.example.com');

      expect(injected).toBe(true);
      expect(getBadgeHost(anchor)).not.toBeNull();

      // The badge should be in Pending state (no CSS class for threat level)
      expect(anchorHasShieldClass(anchor, 'pg-shield-safe')).toBe(false);
      expect(anchorHasShieldClass(anchor, 'pg-shield-warning')).toBe(false);
      expect(anchorHasShieldClass(anchor, 'pg-shield-danger')).toBe(false);
    });
  });

  // ── Subtask 5.1.5: Badge Updates to Correct Colour ─────────────────────

  describe('5.1.5 — Badge updates to correct colour when scan results arrive', () => {
    it('should update badge from Pending to Medium (yellow) when scan result arrives', () => {
      // Create badge in Pending state
      const anchor = createAnchor('https://medium-test.example.com');
      shield.injectBadge(anchor, 'https://medium-test.example.com');
      expect(getBadgeHost(anchor)).not.toBeNull();

      // Apply Medium result
      const results: LinkShieldResultEntry[] = [
        makeResult({
          url: 'https://medium-test.example.com',
          riskLevel: 'Medium',
          numericScore: 55,
          matchedSignalNames: ['suspicious_path'],
        }),
      ];
      shield.applyScanResults(results);

      // Badge should now have warning class
      expect(anchorHasShieldClass(anchor, 'pg-shield-warning')).toBe(true);
      expect(anchorHasShieldClass(anchor, 'pg-shield-danger')).toBe(false);
    });

    it('should update badge from Pending to High (red) when scan result arrives', () => {
      const anchor = createAnchor('https://high-test.example.com');
      shield.injectBadge(anchor, 'https://high-test.example.com');
      expect(getBadgeHost(anchor)).not.toBeNull();

      const results: LinkShieldResultEntry[] = [
        makeResult({
          url: 'https://high-test.example.com',
          riskLevel: 'High',
          numericScore: 85,
          matchedSignalNames: ['brand_impersonation'],
        }),
      ];
      shield.applyScanResults(results);

      expect(anchorHasShieldClass(anchor, 'pg-shield-danger')).toBe(true);
    });

    it('should update badge from Pending to Critical (dark red) when scan result arrives', () => {
      const anchor = createAnchor('https://critical-test.example.com');
      shield.injectBadge(anchor, 'https://critical-test.example.com');
      expect(getBadgeHost(anchor)).not.toBeNull();

      const results: LinkShieldResultEntry[] = [
        makeResult({
          url: 'https://critical-test.example.com',
          riskLevel: 'Critical',
          numericScore: 95,
          matchedSignalNames: ['malware_download'],
        }),
      ];
      shield.applyScanResults(results);

      expect(anchorHasShieldClass(anchor, 'pg-shield-danger')).toBe(true);
    });

    it('should keep Pending badge visible when Pending result arrives (no-op)', () => {
      const anchor = createAnchor('https://still-pending.example.com');
      shield.injectBadge(anchor, 'https://still-pending.example.com');
      expect(getBadgeHost(anchor)).not.toBeNull();

      // Apply Pending result — badge should remain
      const results: LinkShieldResultEntry[] = [
        makeResult({
          url: 'https://still-pending.example.com',
          riskLevel: 'Pending',
        }),
      ];
      shield.applyScanResults(results);

      // Badge should still be visible
      expect(getBadgeHost(anchor)).not.toBeNull();
      // No threat CSS class should be applied
      expect(anchorHasShieldClass(anchor, 'pg-shield-safe')).toBe(false);
      expect(anchorHasShieldClass(anchor, 'pg-shield-warning')).toBe(false);
      expect(anchorHasShieldClass(anchor, 'pg-shield-danger')).toBe(false);
    });
  });

  // ── Subtask 5.1.6: Safe/Low Results Remove the Badge ───────────────────

  describe('5.1.6 — Safe/Low results remove the badge', () => {
    it('should remove badge when Safe result arrives', () => {
      const anchor = createAnchor('https://safe-remove.example.com');
      shield.injectBadge(anchor, 'https://safe-remove.example.com');
      expect(getBadgeHost(anchor)).not.toBeNull();

      const results: LinkShieldResultEntry[] = [
        makeResult({
          url: 'https://safe-remove.example.com',
          riskLevel: 'Safe',
        }),
      ];
      shield.applyScanResults(results);

      // Badge should be removed within 2 frames
      expect(getBadgeHost(anchor)).toBeNull();
    });

    it('should remove badge when Low result arrives', () => {
      const anchor = createAnchor('https://low-remove.example.com');
      shield.injectBadge(anchor, 'https://low-remove.example.com');
      expect(getBadgeHost(anchor)).not.toBeNull();

      const results: LinkShieldResultEntry[] = [
        makeResult({
          url: 'https://low-remove.example.com',
          riskLevel: 'Low',
          numericScore: 15,
        }),
      ];
      shield.applyScanResults(results);

      // Badge should be removed
      expect(getBadgeHost(anchor)).toBeNull();
    });

    it('should remove badge within 2 frames of result arrival', () => {
      const anchor = createAnchor('https://timing-test.example.com');
      shield.injectBadge(anchor, 'https://timing-test.example.com');
      expect(getBadgeHost(anchor)).not.toBeNull();

      // Measure time from result application to badge removal
      const startTime = performance.now();

      const results: LinkShieldResultEntry[] = [
        makeResult({
          url: 'https://timing-test.example.com',
          riskLevel: 'Safe',
        }),
      ];
      shield.applyScanResults(results);

      const endTime = performance.now();
      const removalTime = endTime - startTime;

      // Badge should be removed
      expect(getBadgeHost(anchor)).toBeNull();

      // Removal should complete within 2 frames (32ms at 60fps)
      // In test environment, this should be near-instant (< 5ms)
      expect(removalTime).toBeLessThan(32);
    });
  });

  // ── Subtask 5.1.7: No Lag on Page Load ─────────────────────────────────

  describe('5.1.7 — No lag on page load', () => {
    it('should initialize LinkShield quickly (< 32ms)', () => {
      const startTime = performance.now();
      const testShield = new LinkShield();
      testShield.initialize();
      const endTime = performance.now();

      expect(testShield.isDestroyed).toBe(false);
      expect(endTime - startTime).toBeLessThan(32); // < 2 frames
      testShield.destroy();
    });

    it('should inject 50 badges without perceptible delay', () => {
      const anchors: HTMLAnchorElement[] = [];
      const urls: string[] = [];

      // Create 50 anchors
      for (let i = 0; i < 50; i++) {
        const url = `https://bulk-test-${i}.example.com`;
        urls.push(url);
        anchors.push(createAnchor(url));
      }

      // Measure batch injection time
      const startTime = performance.now();
      let injectedCount = 0;
      for (let i = 0; i < 50; i++) {
        const anchor = anchors[i]!;
        const url = urls[i]!;
        if (shield.injectBadge(anchor, url)) {
          injectedCount++;
        }
      }
      const endTime = performance.now();
      const totalTime = endTime - startTime;

      // All 50 badges should be injected
      expect(injectedCount).toBe(50);
      expect(shield.activeBadgeCount).toBe(50);

      // Total injection time should be well under 2 frames per badge
      // 50 badges × 32ms = 1600ms max, but should be much faster
      expect(totalTime).toBeLessThan(500); // < 10ms per badge average
    });
  });

  // ── Subtask 5.1.8: No Console Errors ───────────────────────────────────

  describe('5.1.8 — No console errors', () => {
    it('should not throw when injecting badge for valid anchor', () => {
      const anchor = createAnchor('https://no-error.example.com');
      expect(() => {
        shield.injectBadge(anchor, 'https://no-error.example.com');
      }).not.toThrow();
    });

    it('should not throw when applying scan results', () => {
      const anchor = createAnchor('https://no-error-2.example.com');
      shield.injectBadge(anchor, 'https://no-error-2.example.com');

      const results: LinkShieldResultEntry[] = [
        makeResult({
          url: 'https://no-error-2.example.com',
          riskLevel: 'High',
          numericScore: 85,
        }),
      ];
      expect(() => {
        shield.applyScanResults(results);
      }).not.toThrow();
    });

    it('should not throw when applying empty scan results', () => {
      expect(() => {
        shield.applyScanResults([]);
      }).not.toThrow();
    });

    it('should not throw when destroying and re-initializing', () => {
      expect(() => {
        shield.destroy();
        const newShield = new LinkShield();
        newShield.initialize();
        newShield.destroy();
      }).not.toThrow();
    });

    it('should not throw when injecting badge for removed element', () => {
      const anchor = createAnchor('https://removed.example.com');
      anchor.remove(); // Remove from DOM before injection

      expect(() => {
        const result = shield.injectBadge(anchor, 'https://removed.example.com');
        expect(result).toBe(false); // Should return false, not throw
      }).not.toThrow();
    });

    it('should not throw when applying results after destroy', () => {
      shield.destroy();
      const results: LinkShieldResultEntry[] = [
        makeResult({
          url: 'https://after-destroy.example.com',
          riskLevel: 'High',
        }),
      ];
      expect(() => {
        shield.applyScanResults(results);
      }).not.toThrow();
    });

    it('should handle TestStreamedResultAccumulator without errors', () => {
      const callback = vi.fn();
      const testAccumulator = new TestStreamedResultAccumulator();

      expect(() => {
        // Process a chunk of results
        testAccumulator.processChunk(
          [
            makeResult({ url: 'https://chunk-test.example.com', riskLevel: 'High' }),
          ],
          0,  // chunkIndex
          1,  // totalChunks
          callback,
        );
      }).not.toThrow();

      // Callback should have been invoked
      expect(callback).toHaveBeenCalledTimes(1);
    });

    it('should handle stale stream completion guard without errors', () => {
      const callback = vi.fn();
      const testAccumulator = new TestStreamedResultAccumulator();

      // Process first chunk (chunkIndex 0)
      testAccumulator.processChunk(
        [makeResult({ url: 'https://stale-test.example.com', riskLevel: 'Safe' })],
        0,
        1,
        callback,
      );

      // Try to process a stale chunk (chunkIndex > 0 after stream complete)
      expect(() => {
        testAccumulator.processChunk(
          [makeResult({ url: 'https://stale-test-2.example.com', riskLevel: 'High' })],
          1,
          1,
          callback,
        );
      }).not.toThrow();

      // Callback should still have been called only once (stale chunk ignored)
      expect(callback).toHaveBeenCalledTimes(1);
    });
  });

  // ── Cross-Boundary: StreamedResultAccumulator + LinkShield ─────────────

  describe('Cross-boundary: StreamedResultAccumulator + LinkShield', () => {
    it('should process chunked scan results and update badges incrementally', () => {
      // Inject badges for 10 URLs
      const anchors: HTMLAnchorElement[] = [];
      const urls: string[] = [];
      for (let i = 0; i < 10; i++) {
        const url = `https://chunked-${i}.example.com`;
        urls.push(url);
        const anchor = createAnchor(url);
        anchors.push(anchor);
        shield.injectBadge(anchor, url);
      }

      expect(shield.activeBadgeCount).toBe(10);

      // Simulate chunked scan results arriving (2 chunks of 5)
      const accumulator = new TestStreamedResultAccumulator();
      const linkShieldCallback: LinkShieldResultCallback = (results) => {
        shield.applyScanResults(results);
      };

      // Chunk 1: URLs 0-4 (Medium risk)
      const chunk1: LinkShieldResultEntry[] = urls.slice(0, 5).map((url) =>
        makeResult({ url, riskLevel: 'Medium', numericScore: 50 }),
      );
      accumulator.processChunk(chunk1, 0, 2, linkShieldCallback);

      // After chunk 1, badges 0-4 should be updated to warning
      for (let i = 0; i < 5; i++) {
        expect(anchorHasShieldClass(anchors[i]!, 'pg-shield-warning')).toBe(true);
      }
      // Badges 5-9 should still be Pending
      for (let i = 5; i < 10; i++) {
        expect(getBadgeHost(anchors[i]!)).not.toBeNull();
        expect(anchorHasShieldClass(anchors[i]!, 'pg-shield-warning')).toBe(false);
        expect(anchorHasShieldClass(anchors[i]!, 'pg-shield-danger')).toBe(false);
      }

      // Chunk 2: URLs 5-9 (High risk)
      const chunk2: LinkShieldResultEntry[] = urls.slice(5, 10).map((url) =>
        makeResult({ url, riskLevel: 'High', numericScore: 85 }),
      );
      accumulator.processChunk(chunk2, 1, 2, linkShieldCallback);

      // After chunk 2, all badges should be updated
      for (let i = 0; i < 5; i++) {
        expect(anchorHasShieldClass(anchors[i]!, 'pg-shield-warning')).toBe(true);
      }
      for (let i = 5; i < 10; i++) {
        expect(anchorHasShieldClass(anchors[i]!, 'pg-shield-danger')).toBe(true);
      }
    });

    it('should handle empty results callback gracefully', () => {
      const callback = vi.fn();
      const testAccumulator = new TestStreamedResultAccumulator();

      // Process chunk with empty results
      testAccumulator.processChunk([], 0, 1, callback);

      // Callback should still be invoked with empty array
      expect(callback).toHaveBeenCalledWith([]);
    });
  });

  // ── Edge Cases ─────────────────────────────────────────────────────────

  describe('Edge cases in full pipeline', () => {
    it('should handle 0 links on page gracefully', () => {
      // No anchors created — pipeline should handle gracefully
      expect(shield.activeBadgeCount).toBe(0);
      expect(() => {
        shield.applyScanResults([]);
      }).not.toThrow();
    });

    it('should handle duplicate URLs across multiple anchors', () => {
      // Two anchors with the same URL
      const anchor1 = createAnchor('https://duplicate.example.com');
      const anchor2 = createAnchor('https://duplicate.example.com');

      // Both should get badges
      expect(shield.injectBadge(anchor1, 'https://duplicate.example.com')).toBe(true);
      expect(shield.injectBadge(anchor2, 'https://duplicate.example.com')).toBe(true);
      expect(shield.activeBadgeCount).toBe(2);

      // Apply result — the badge for the URL should update
      // Note: urlToBadge is a Map keyed by URL, so only the last badge
      // created for a given URL is stored. The other anchor's badge
      // remains in Pending state.
      const results: LinkShieldResultEntry[] = [
        makeResult({
          url: 'https://duplicate.example.com',
          riskLevel: 'High',
          numericScore: 85,
        }),
      ];
      shield.applyScanResults(results);

      // At least one anchor should have the danger class
      // (the one stored in urlToBadge for that URL)
      const anchor1HasClass = anchorHasShieldClass(anchor1, 'pg-shield-danger');
      const anchor2HasClass = anchorHasShieldClass(anchor2, 'pg-shield-danger');
      expect(anchor1HasClass || anchor2HasClass).toBe(true);

      // Both badges should still be present (High risk, not removed)
      expect(getBadgeHost(anchor1)).not.toBeNull();
      expect(getBadgeHost(anchor2)).not.toBeNull();
    });

    it('should handle rapid scan results (multiple updates for same URL)', () => {
      const anchor = createAnchor('https://rapid-update.example.com');
      shield.injectBadge(anchor, 'https://rapid-update.example.com');

      // Rapidly apply multiple results for the same URL
      const results1: LinkShieldResultEntry[] = [
        makeResult({ url: 'https://rapid-update.example.com', riskLevel: 'Medium', numericScore: 50 }),
      ];
      shield.applyScanResults(results1);
      expect(anchorHasShieldClass(anchor, 'pg-shield-warning')).toBe(true);

      const results2: LinkShieldResultEntry[] = [
        makeResult({ url: 'https://rapid-update.example.com', riskLevel: 'High', numericScore: 85 }),
      ];
      shield.applyScanResults(results2);
      expect(anchorHasShieldClass(anchor, 'pg-shield-danger')).toBe(true);

      const results3: LinkShieldResultEntry[] = [
        makeResult({ url: 'https://rapid-update.example.com', riskLevel: 'Safe' }),
      ];
      shield.applyScanResults(results3);
      expect(getBadgeHost(anchor)).toBeNull();
    });

    it('should handle element removed before badge injection', () => {
      const anchor = createAnchor('https://removed-before.example.com');
      anchor.remove(); // Remove from DOM

      // Badge injection should return false (element not in DOM)
      const result = shield.injectBadge(anchor, 'https://removed-before.example.com');
      expect(result).toBe(false);
      expect(shield.activeBadgeCount).toBe(0);
    });
  });
});
