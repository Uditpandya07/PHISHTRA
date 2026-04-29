/**
 * Privacy no-network test harness (S7-T8).
 *
 * E2E-style unit test that:
 * 1. Installs network request interception (NetworkMonitor) that wraps
 *    `globalThis.fetch`, `XMLHttpRequest`, and `navigator.sendBeacon`.
 * 2. Initializes the ScannerService (with WASM mocked via setup.ts).
 * 3. Scans 10 diverse URLs from the test fixture corpus covering
 *    legitimate, phishing, malformed, and regional-india categories.
 * 4. Asserts that ZERO external network requests were made during scanning.
 * 5. Produces a detailed test report with all captured requests.
 *
 * # Privacy Invariant
 *
 * The PhishGuard extension MUST NEVER make external network requests during
 * scanning. All scan operations must be performed locally via the WASM
 * detection core. The only allowed "network-like" operations are:
 *   - Reading chrome.storage.local (Chrome internal API)
 *   - Loading WASM from chrome-extension:// (extension package)
 *
 * # CI Integration
 *
 * This test is referenced by the CI pipeline as the hard privacy gate.
 * If this test fails, the CI pipeline must fail — no PR may merge with
 * a privacy violation in the scanner code path.
 *
 * @see RULE-P1: Extension MUST NEVER upload scanned URLs or browsing
 *               history to external servers.
 * @see RULE-P3: Extension MUST NOT pass raw URLs outside the WASM scan
 *               boundary except for display purposes.
 * @see RULE-CI-2: No CI job may be modified to bypass the no-network test.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { NetworkMonitor } from './network-monitor';
import { ScannerService } from '../scanner/ScannerService';
import type { ScannerConfig } from '../scanner/scanner-config';

// ── Chrome Type Declaration ─────────────────────────────────────────────────
// The test setup (setup.ts) stubs `chrome` on the global object via
// `vi.stubGlobal`. This declaration provides TypeScript types for the stub.

declare const chrome: {
  runtime: {
    id: string;
    getURL: ReturnType<typeof vi.fn>;
    onMessage: { addListener: ReturnType<typeof vi.fn>; removeListener: ReturnType<typeof vi.fn> };
    onInstalled: { addListener: ReturnType<typeof vi.fn>; removeListener: ReturnType<typeof vi.fn> };
    onStartup: { addListener: ReturnType<typeof vi.fn>; removeListener: ReturnType<typeof vi.fn> };
    sendMessage: ReturnType<typeof vi.fn>;
  };
  storage: {
    local: { get: ReturnType<typeof vi.fn>; set: ReturnType<typeof vi.fn>; remove: ReturnType<typeof vi.fn>; clear: ReturnType<typeof vi.fn> };
    sync: { get: ReturnType<typeof vi.fn>; set: ReturnType<typeof vi.fn>; remove: ReturnType<typeof vi.fn>; clear: ReturnType<typeof vi.fn> };
  };
  tabs: {
    query: ReturnType<typeof vi.fn>;
    get: ReturnType<typeof vi.fn>;
    sendMessage: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    goBack: ReturnType<typeof vi.fn>;
    remove: ReturnType<typeof vi.fn>;
    onUpdated: { addListener: ReturnType<typeof vi.fn>; removeListener: ReturnType<typeof vi.fn> };
    onActivated: { addListener: ReturnType<typeof vi.fn>; removeListener: ReturnType<typeof vi.fn> };
  };
  webNavigation: {
    onBeforeNavigate: { addListener: ReturnType<typeof vi.fn>; removeListener: ReturnType<typeof vi.fn> };
    onCommitted: { addListener: ReturnType<typeof vi.fn>; removeListener: ReturnType<typeof vi.fn> };
  };
  action: {
    setBadgeText: ReturnType<typeof vi.fn>;
    setBadgeBackgroundColor: ReturnType<typeof vi.fn>;
    setIcon: ReturnType<typeof vi.fn>;
    onClicked: { addListener: ReturnType<typeof vi.fn>; removeListener: ReturnType<typeof vi.fn> };
  };
};

// ── Test Fixture URLs ───────────────────────────────────────────────────────

/**
 * 10 diverse test URLs that exercise the full scanner code path.
 *
 * Drawn from `test-fixtures/urls/` corpus files. Covers all major
 * risk categories to ensure the scanner doesn't accidentally make
 * external network requests when processing any type of URL.
 *
 * Each entry includes metadata from the fixture file for traceability.
 */
interface FixtureUrl {
  /** The fixture ID from the .jsonl file. */
  readonly id: string;
  /** The URL string to scan. */
  readonly url: string;
  /** The expected category (legitimate, phishing, malformed, regional-india). */
  readonly category: string;
  /** The expected risk level. */
  readonly expectedRisk: string;
  /** The tab ID to assign for dedup/scoping. */
  readonly tabId: number;
}

const TEST_FIXTURE_URLS: FixtureUrl[] = [
  // ── Legitimate (4 URLs) ───────────────────────────────────────────────
  {
    id: 'legit-bank-example',
    url: 'https://www.examplebank.test/login',
    category: 'legitimate',
    expectedRisk: 'safe',
    tabId: 1,
  },
  {
    id: 'legit-https-standard',
    url: 'https://www.google.com/search?q=test',
    category: 'legitimate',
    expectedRisk: 'safe',
    tabId: 2,
  },
  {
    id: 'legit-subdomain',
    url: 'https://mail.example.com/inbox',
    category: 'legitimate',
    expectedRisk: 'safe',
    tabId: 3,
  },
  {
    id: 'legit-cloud-service',
    url: 'https://console.cloud.example.com/project/my-app/resources',
    category: 'legitimate',
    expectedRisk: 'safe',
    tabId: 4,
  },

  // ── Phishing (2 URLs) ─────────────────────────────────────────────────
  {
    id: 'phish-bank-keyword-unrelated-domain',
    url: 'https://examplebank-login.attacker.test/verify',
    category: 'phishing',
    expectedRisk: 'high',
    tabId: 5,
  },
  {
    id: 'phish-credential-path',
    url: 'http://secure-update.example.test/login/verify-password',
    category: 'phishing',
    expectedRisk: 'medium',
    tabId: 6,
  },

  // ── Malformed / Edge Case (2 URLs) ────────────────────────────────────
  {
    id: 'double-encoded',
    url: 'https://example.test/%252Fpath%252Fto%252Fresource',
    category: 'malformed',
    expectedRisk: 'safe',
    tabId: 7,
  },
  {
    id: 'port-out-of-range',
    url: 'https://example.test:99999/path',
    category: 'malformed',
    expectedRisk: 'error',
    tabId: 8,
  },

  // ── Regional India (2 URLs) ───────────────────────────────────────────
  {
    id: 'india-upi-kyc-synthetic',
    url: 'https://upi-kyc-update.attacker.test/verify',
    category: 'regional-india-phishing',
    expectedRisk: 'high',
    tabId: 9,
  },
  {
    id: 'india-refund-synthetic',
    url: 'https://refund-claim.attacker.test/pay',
    category: 'regional-india-phishing',
    expectedRisk: 'high',
    tabId: 10,
  },
];

/**
 * Extended scan outcome with fixture metadata for report generation.
 */
interface ScannedResult {
  readonly fixture: FixtureUrl;
  readonly success: boolean;
  readonly riskLevel: string | null;
  readonly error: string | null;
  readonly scanDurationMs: number | null;
}

// ── Test Suite ──────────────────────────────────────────────────────────────

describe('S7-T8: Privacy No-Network Test Harness', () => {
  let monitor: NetworkMonitor;
  let scanner: ScannerService;
  const scannedResults: ScannedResult[] = [];

  /**
   * Reset all state before each test.
   *
   * 1. Reset singleton instances (ScannerService).
   * 2. Clear all mocks.
   * 3. Install the NetworkMonitor to intercept any network requests.
   */
  beforeEach(async () => {
    ScannerService.resetInstance();
    vi.clearAllMocks();
    scannedResults.length = 0;

    // Install the network monitor to intercept all fetch/XHR/beacon calls.
    // This must happen BEFORE any scanner initialization to ensure we
    // catch any network calls made during init.
    monitor = new NetworkMonitor();
    monitor.install();

    // Initialize ScannerService (loads config, history, registers listeners,
    // and prepares the WASM mock).
    scanner = ScannerService.getInstance();
    await scanner.initialize();

    // Enable debug mode for verbose history during testing
    await scanner.updateConfig({ debugMode: true } as Partial<ScannerConfig>);
  });

  /**
   * Clean up after each test.
   *
   * 1. Restore original network functions.
   * 2. Print the test report if external requests were detected.
   * 3. Reset scanner singleton.
   */
  afterEach(() => {
    monitor.restore();
    ScannerService.resetInstance();
  });

  // ── Core Privacy Test ─────────────────────────────────────────────────

  it('should scan 10 diverse URLs with zero external network requests', async () => {
    // ── Phase 1: Scan each URL and record results ──────────────────────

    for (const fixture of TEST_FIXTURE_URLS) {
      const outcome = await scanner.scanUrl(fixture.url, 1, fixture.tabId);

      scannedResults.push({
        fixture,
        success: outcome.ok,
        riskLevel: outcome.ok ? outcome.result.decision.risk_level : null,
        error: outcome.ok ? null : outcome.error,
        scanDurationMs: outcome.ok ? outcome.result.scan_duration_ms : null,
      });

      // Log progress for test report context
      const status = outcome.ok
        ? `✓ ${outcome.result.decision.risk_level}`
        : `✗ ${outcome.error}`;
      console.log(
        `  [${fixture.id}] ${fixture.url.slice(0, 80)} → ${status}`,
      );
    }

    // ── Phase 2: Verify all scans completed (with or without errors) ────

    expect(scannedResults.length).toBe(TEST_FIXTURE_URLS.length);

    // Each fixture MUST have produced a result (success or error)
    for (const result of scannedResults) {
      // The result object must exist
      expect(result).toBeDefined();
      expect(result.fixture).toBeDefined();
    }

    // Verify the scanner recorded history for all scans
    const history = scanner.getHistory();
    expect(history.length).toBeGreaterThanOrEqual(TEST_FIXTURE_URLS.length);

    // ── Phase 3: Privacy Assertion ─────────────────────────────────────
    // THIS IS THE CORE ASSERTION — ZERO EXTERNAL NETWORK REQUESTS.
    //
    // If the scanner, WASM loader, or any supporting code accidentally
    // makes an external network request (e.g., to a remote API, CDN,
    // analytics endpoint, or telemetry server), this assertion will fail.
    //
    // The assertion error includes a full report of all captured requests
    // to aid debugging.

    const externalRequests = monitor.getExternalRequests();
    const report = monitor.generateReport();

    // Log the full report for CI/debugging visibility
    console.log('\n' + report);

    // THE CRITICAL ASSERTION:
    expect(
      externalRequests.length,
      `Privacy violation: ${externalRequests.length} external network request(s) made during scanning.\n` +
      'The scanner code path must not make any external network requests.\n' +
      'All scan operations must be performed locally via WASM.\n' +
      'See report above for details of captured requests.',
    ).toBe(0);

    // ── Phase 4: Additional Sanity Checks ──────────────────────────────

    // Verify the NetworkMonitor was actually active (collected at least
    // some internal requests or had the opportunity to collect).
    // If total captured requests = 0, the monitor might not be working,
    // which would make the zero-external assertion meaningless.
    const totalRequests = monitor.getRequests().length;

    console.log(
      `\n  NetworkMonitor captured ${totalRequests} total request(s)` +
      ` (${monitor.getInternalRequests().length} internal, ` +
      `${externalRequests.length} external).`,
    );

    // Warn if no requests were captured at all — might indicate a
    // test configuration issue.
    if (totalRequests === 0) {
      console.warn(
        '\n  ⚠  WARNING: NetworkMonitor captured zero requests. This could mean:\n' +
        '     1. The scanner code path does not use fetch/XHR/beacon (expected for offline-first).\n' +
        '     2. The monitor spies were not properly installed before scanner operations ran.\n' +
        '     3. The code path uses a different networking mechanism not covered by the monitor.\n' +
        '    \n' +
        '    Review the scanner code to confirm that no network calls are expected.\n' +
        '    If external network calls ARE expected, this test should fail.\n' +
        '    If NO network calls are expected (desired behavior), zero captures is valid.\n',
      );
    }
  });

  // ── Edge Case Test: Scanner should not make network calls when disabled ──

  it('should not make external requests when scanning is disabled', async () => {
    // Disable scanning
    await scanner.updateConfig({ scanEnabled: false } as Partial<ScannerConfig>);
    monitor.clearRequests();

    // Attempt scans (should all be rejected without processing)
    for (const fixture of TEST_FIXTURE_URLS.slice(0, 3)) {
      await scanner.scanUrl(fixture.url, 1, fixture.tabId);
    }

    const external = monitor.getExternalRequests();
    expect(external.length).toBe(0);

    // Additionally, verify the error response is correct for disabled scans
    const outcome = await scanner.scanUrl(
// @ts-ignore
      TEST_FIXTURE_URLS[0].url,
      1,
// @ts-ignore
      TEST_FIXTURE_URLS[0].tabId,
    );
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.error).toContain('disabled');
    }
  });

  // ── Edge Case Test: Dedup cache should not trigger network calls ────────

  it('should not make external requests when using dedup cache', async () => {
    const fixture = TEST_FIXTURE_URLS[0]; // legitimate, safe URL

    // Enable dedup with a long interval
    await scanner.updateConfig({ dedupIntervalMs: 120_000 } as Partial<ScannerConfig>);

    // Clear any requests captured during init
    monitor.clearRequests();

    // First scan
// @ts-ignore
    await scanner.scanUrl(fixture.url, 1, fixture.tabId);

    // Second scan (should hit dedup cache, not WASM)
// @ts-ignore
    await scanner.scanUrl(fixture.url, 1, fixture.tabId);

    // Third scan with different tab ID (should NOT hit dedup cache)
// @ts-ignore
    await scanner.scanUrl(fixture.url, 1, fixture.tabId + 100);

    const external = monitor.getExternalRequests();
    expect(external.length).toBe(0);
  });

  // ── Edge Case Test: History persistence should not trigger network calls ─

  it('should not make external requests when managing scan history', async () => {
    // Perform a few scans to populate history
    for (const fixture of TEST_FIXTURE_URLS.slice(0, 4)) {
      await scanner.scanUrl(fixture.url, 1, fixture.tabId);
    }

    // Clear any captured requests from scanning
    monitor.clearRequests();

    // Retrieve history
    const history = scanner.getHistory();
    expect(history.length).toBeGreaterThanOrEqual(4);

    // Clear history
    await scanner.clearHistory();

    // Verify history is empty
    const emptyHistory = scanner.getHistory();
    expect(emptyHistory.length).toBe(0);

    // Assert no external requests were made during history operations
    const external = monitor.getExternalRequests();
    expect(external.length).toBe(0);
  });

  // ── Edge Case Test: Loading packs should not trigger network calls ──────

  it('should not make external requests when attempting to load packs', async () => {
    monitor.clearRequests();

    // Attempt to load an empty pack (should throw synchronously, no network)
    try {
      await scanner.loadPack('{"test": "data"}');
    } catch {
      // Expected — pack data is invalid. The important thing is no network
      // calls were made in the attempt.
    }

    // Also try the packs API directly
    try {
      const { loadBundledPacks } = await import('../packs/index');
      await loadBundledPacks(true);
    } catch {
      // Expected if WASM is not available or packs not configured.
      // The important thing is no network calls were made.
    }

    const external = monitor.getExternalRequests();
    expect(external.length).toBe(0);
  });

  // ── Navigation interceptor integration test ───────────────────────────

  it('should not make external requests during navigation interception', async () => {
    // Start the navigation interceptor
    const { NavigationInterceptor } = await import('../background/navigation-interceptor');
    const interceptor = NavigationInterceptor.getInstance();
    interceptor.start();

    // Clear any requests captured during init
    monitor.clearRequests();

    // Decide navigation for each fixture URL
    for (const fixture of TEST_FIXTURE_URLS) {
      const decision = await interceptor.decideNavigation(fixture.url, fixture.tabId);
      expect(decision).toBeDefined();
    }

    const external = monitor.getExternalRequests();
    expect(external.length).toBe(0);

    // Stop the interceptor
    interceptor.stop();
  });

  // ── NetworkMonitor self-test: verify monitor captures external fetches ──

  it('should detect external network requests (NetworkMonitor self-test)', async () => {
    // Clear any prior captured requests
    monitor.clearRequests();

    // Manually trigger a fetch to an external URL (simulating a privacy violation)
    try {
      await fetch('https://external-service.example.com/api/scan');
    } catch {
      // Expected — the monitor blocks all fetches
    }

    // Manually trigger an XHR to an external URL
    const xhr = new XMLHttpRequest();
    xhr.open('GET', 'https://analytics.example.com/collect');
    xhr.send();

    // Manually trigger a sendBeacon to an external URL (if available)
    if (typeof navigator.sendBeacon === 'function') {
      navigator.sendBeacon('https://telemetry.example.com/event', 'test-data');
    }

    // Verify the monitor captured all three types of requests
    const external = monitor.getExternalRequests();
    expect(external.length).toBeGreaterThanOrEqual(2); // fetch + xhr (beacon is optional)

    // Verify they are marked as external
    for (const req of external) {
      expect(req.isExternal).toBe(true);
    }

    // Now clear and verify
    monitor.clearRequests();
    expect(monitor.getRequests().length).toBe(0);
  });

  // ── Report generation test ─────────────────────────────────────────────

  it('should generate a valid test report', async () => {
    // Clear prior captured requests and add some fake data for report generation
    monitor.clearRequests();

    // Simulate a few internal and external requests
    try {
      await fetch('chrome-extension://abc123/wasm/pg_core_bg.wasm');
    } catch {
      // Expected — blocked by monitor
    }

    try {
      await fetch('https://evil-phishing-server.com/collect');
    } catch {
      // Expected — blocked by monitor
    }

    // Generate the report
    const reportStr = monitor.generateReport();
    const reportObj = monitor.getReport();

    // Validate report string structure
    expect(reportStr).toContain('PhishGuard Privacy No-Network Test Report');
    expect(reportStr).toContain('Total Requests:');
    expect(reportStr).toContain('External Requests:');
    expect(reportStr).toContain('Internal Requests:');

    // Validate report object structure
    expect(reportObj.totalRequests).toBe(2);
    expect(reportObj.externalRequests).toBe(1);
    expect(reportObj.internalRequests).toBe(1);
    expect(reportObj.passed).toBe(false); // Because there IS an external request

    // The external URL should be in the report
    expect(reportStr).toContain('evil-phishing-server.com');

    // Generate report for passing scenario
    monitor.clearRequests();
    const cleanReport = monitor.generateReport();
    expect(cleanReport).toContain('✓ PASS');
  });
});
