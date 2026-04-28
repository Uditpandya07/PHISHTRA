/**
 * NetworkMonitor — intercepts and records network requests for privacy testing.
 *
 * S7-T8: Privacy no-network test harness
 *
 * Wraps `globalThis.fetch`, `XMLHttpRequest`, and `navigator.sendBeacon` with
 * instrumentation spies that record every request.  Provides assertion helpers
 * to verify that zero external network requests occurred during a test.
 *
 * # Design
 *
 * - Replaces `globalThis.fetch` with a spy that records the request URL and
 *   method, then returns a controlled response (network failure) to simulate
 *   what would happen if network was blocked.
 * - Wraps `XMLHttpRequest.prototype.open` and `.send` to record requests.
 * - Wraps `navigator.sendBeacon` to record beacon requests.
 * - Extracts the host from each request URL to determine if it's an internal
 *   extension request (chrome-extension://, moz-extension://, about:) or an
 *   external request (http://, https://, etc.).
 * - Provides `generateReport()` that formats all captured requests into a
 *   human-readable test report.
 *
 * # Usage
 *
 * ```typescript
 * const monitor = new NetworkMonitor();
 * monitor.install();
 * try {
 *   // ... perform scan operations ...
 *   monitor.assertNoExternalRequests();
 *   const report = monitor.generateReport();
 *   console.log(report);
 * } finally {
 *   monitor.restore();
 * }
 * ```
 *
 * # Privacy Assertion
 *
 * The PhishGuard extension MUST never make external network requests during
 * scanning.  The only allowed network-like operations are:
 *   1. Loading the WASM module from the extension package (chrome-extension://).
 *   2. Reading/writing chrome.storage.local (Chrome internal API, not a fetch).
 *
 * This monitor enforces that constraint at the JavaScript runtime level.
 */

// ── Types ──────────────────────────────────────────────────────────────────

/**
 * A captured network request.
 */
export interface CapturedRequest {
  /** The request type (fetch, xhr, beacon). */
  readonly type: 'fetch' | 'xhr' | 'beacon';
  /** The HTTP method or equivalent. */
  readonly method: string;
  /** The full request URL. */
  readonly url: string;
  /**
   * The origin/host extracted from the URL.
   * For non-http(s) URLs this is the scheme (e.g., "chrome-extension://...").
   */
  readonly host: string;
  /** Whether this request targets an external (non-extension) origin. */
  readonly isExternal: boolean;
  /** ISO 8601 timestamp of when the request was captured. */
  readonly capturedAt: string;
  /** The request body, if any (truncated to 1024 chars for report safety). */
  readonly body: string | null;
}

/**
 * Summary statistics for the network report.
 */
export interface NetworkReport {
  /** Total number of captured network requests. */
  readonly totalRequests: number;
  /** Number of external (non-extension) requests. */
  readonly externalRequests: number;
  /** Number of internal (extension) requests. */
  readonly internalRequests: number;
  /** Whether the no-external-request assertion passed. */
  readonly passed: boolean;
  /** All captured requests, sorted by timestamp. */
  readonly requests: ReadonlyArray<CapturedRequest>;
  /** Human-readable report string. */
  readonly report: string;
}

// ── Known Safe / Internal URL Patterns ─────────────────────────────────────

/**
 * URL schemes that are internal to the browser extension and do not
 * represent external network calls.
 */
const INTERNAL_SCHEMES = [
  'chrome-extension:',
  'moz-extension:',
  'ms-browser-extension:',
  'about:',
  'blob:',
  'data:',
];

/**
 * Check if a URL is an internal extension URL (not an external network call).
 *
 * @param url - The URL to inspect.
 * @returns true if the URL targets an internal extension resource.
 */
function isInternalUrl(url: string): boolean {
  for (const scheme of INTERNAL_SCHEMES) {
    if (url.startsWith(scheme)) return true;
  }

  // chrome:// URLs (e.g., chrome://settings) are internal browser pages.
  if (url.startsWith('chrome://')) return true;

  // moz-extension:// scheme for Firefox
  if (url.startsWith('moz-extension://')) return true;

  return false;
}

/**
 * Extract the host portion from a URL string, handling all schemes.
 *
 * @param url - The full URL string.
 * @returns The extracted host or scheme prefix.
 */
function extractHost(url: string): string {
  try {
    // For http/https, use URL parsing
    if (url.startsWith('http:') || url.startsWith('https:')) {
      const parsed = new URL(url);
      return parsed.host;
    }

    // For other schemes, return the scheme + authority part
    const schemeEnd = url.indexOf('://');
    if (schemeEnd !== -1) {
      const afterScheme = url.slice(schemeEnd + 3);
      const pathEnd = afterScheme.indexOf('/');
      return pathEnd !== -1 ? afterScheme.slice(0, pathEnd) : afterScheme;
    }

    // No scheme — return the beginning of the URL
    return url.split('/')[0] ?? url;
  } catch {
    // Malformed URL — return as-is (truncated for safety)
    return url.slice(0, 120);
  }
}

// ── NetworkMonitor ─────────────────────────────────────────────────────────

export class NetworkMonitor {
  // ── Private State ──────────────────────────────────────────────────────

  /** All captured network requests, in the order they were made. */
  private readonly _requests: CapturedRequest[] = [];

  /** Whether the monitor is currently installed (spies active). */
  private _installed = false;

  /** Saved references to original functions for restore(). */
  private _originalFetch: typeof globalThis.fetch | null = null;
  private _originalXhrOpen: typeof XMLHttpRequest.prototype.open | null = null;
  private _originalXhrSend: typeof XMLHttpRequest.prototype.send | null = null;
  private _originalSendBeacon: typeof navigator.sendBeacon | null = null;

  // ── Installation ───────────────────────────────────────────────────────

  /**
   * Install network request spies.
   *
   * Wraps `globalThis.fetch`, `XMLHttpRequest.prototype.open`/`.send`,
   * and `navigator.sendBeacon` with instrumentation that records every request.
   *
   * Safe to call multiple times — subsequent calls are no-ops if already installed.
   */
  public install(): void {
    if (this._installed) return;

    this._installFetchSpy();
    this._installXhrSpy();
    this._installBeaconSpy();

    this._installed = true;
  }

  /**
   * Restore original network functions and clear captured state.
   *
   * Must be called after each test to avoid cross-test contamination.
   */
  public restore(): void {
    if (!this._installed) return;

    this._restoreFetch();
    this._restoreXhr();
    this._restoreBeacon();

    this._requests.length = 0;
    this._installed = false;
  }

  // ── Accessors ──────────────────────────────────────────────────────────

  /**
   * Get all captured network requests.
   */
  public getRequests(): ReadonlyArray<CapturedRequest> {
    return [...this._requests];
  }

  /**
   * Get only external (non-extension-internal) network requests.
   */
  public getExternalRequests(): ReadonlyArray<CapturedRequest> {
    return this._requests.filter((r) => r.isExternal);
  }

  /**
   * Get only internal (extension-internal) network requests.
   */
  public getInternalRequests(): ReadonlyArray<CapturedRequest> {
    return this._requests.filter((r) => !r.isExternal);
  }

  /**
   * Clear all captured requests (useful between test sub-phases).
   */
  public clearRequests(): void {
    this._requests.length = 0;
  }

  // ── Assertions ─────────────────────────────────────────────────────────

  /**
   * Assert that zero external network requests were made.
   *
   * @throws {AssertionError} If any external requests were captured.
   */
  public assertNoExternalRequests(): void {
    const external = this.getExternalRequests();
    if (external.length > 0) {
      const urls = external.map((r) => `  [${r.type}] ${r.method} ${r.url}`).join('\n');
      throw new Error(
        `Privacy violation: ${external.length} external network request(s) detected during scanning.\n` +
        `Expected zero external requests.\nCaptured external requests:\n${urls}\n\n` +
        `Full report:\n${this.generateReport()}`,
      );
    }
  }

  /**
   * Assert that the total number of network requests (internal + external)
   * meets an expected count.  Useful for verifying that the monitor is
   * actually capturing requests when expected.
   *
   * @param count - The expected total number of requests.
   * @param label - Optional label for the assertion (for debug messages).
   */
  public assertRequestCount(count: number, label?: string): void {
    if (this._requests.length !== count) {
      throw new Error(
        `Network request count mismatch${label ? ` (${label})` : ''}: ` +
        `expected ${count}, got ${this._requests.length}. ` +
        `Requests: ${this._requests.map((r) => r.url).join(', ')}`,
      );
    }
  }

  // ── Report Generation ──────────────────────────────────────────────────

  /**
   * Generate a comprehensive test report of all captured network requests.
   *
   * @returns A string report suitable for logging or CI output.
   */
  public generateReport(): string {
    const external = this.getExternalRequests();
    const internal = this.getInternalRequests();

    const lines: string[] = [];
    lines.push('╔═══════════════════════════════════════════════════════════════╗');
    lines.push('║         PhishGuard Privacy No-Network Test Report           ║');
    lines.push('╚═══════════════════════════════════════════════════════════════╝');
    lines.push('');
    lines.push(`  Test Time:          ${new Date().toISOString()}`);
    lines.push(`  Total Requests:     ${this._requests.length}`);
    lines.push(`  External Requests:  ${external.length}  ${external.length === 0 ? '✓ PASS' : '✗ FAIL'}`);
    lines.push(`  Internal Requests:  ${internal.length}`);
    lines.push('');

    if (this._requests.length === 0) {
      lines.push('  No network requests were captured during the test.');
      lines.push('');
      lines.push('  ⚠  Note: If the scanner did not execute as expected, this could');
      lines.push('     indicate a test configuration issue rather than a privacy pass.');
      lines.push('     Ensure ScannerService was initialized and scans were performed.');
      lines.push('');
    } else {
      lines.push('  ── All Captured Requests ──');
      lines.push('');

      let reqIndex = 0;
      for (const req of this._requests) {
        reqIndex++;
        const marker = req.isExternal ? '✗ EXTERNAL' : '  INTERNAL';
        const method = req.method.padEnd(8);
        const type = req.type.padEnd(6);

        lines.push(`  #${reqIndex.toString().padStart(3)}  [${marker}]  ${type}  ${method}  ${req.url}`);

        if (req.body) {
          const truncated =
            req.body.length > 200
              ? req.body.slice(0, 200) + '...'
              : req.body;
          lines.push(`       Body: ${truncated}`);
        }
      }
      lines.push('');
    }

    // Summary
    lines.push('  ── Summary ──');
    lines.push('');
    if (external.length === 0) {
      lines.push('  ✓ PASS: No external network requests were made during scanning.');
      lines.push('    The extension correctly processes all URLs locally via WASM.');
    } else {
      lines.push('  ✗ FAIL: External network requests were detected!');
      lines.push('    This violates the offline-first privacy invariant.');
      lines.push('');
      external.forEach((req) => {
        lines.push(`    - [${req.type}] ${req.url}`);
      });
    }
    lines.push('');

    return lines.join('\n');
  }

  /**
   * Get a structured report object for programmatic consumption.
   */
  public getReport(): NetworkReport {
    const requests = this.getRequests();
    const external = this.getExternalRequests();

    return {
      totalRequests: requests.length,
      externalRequests: external.length,
      internalRequests: requests.length - external.length,
      passed: external.length === 0,
      requests,
      report: this.generateReport(),
    };
  }

  // ── Spy Implementations ────────────────────────────────────────────────

  /**
   * Record a captured request into the internal buffer.
   */
  private _record(
    type: CapturedRequest['type'],
    method: string,
    url: string,
    body: string | null,
  ): void {
    // Sanitize: truncate body to avoid memory issues with large payloads
    const sanitizedBody = body !== null ? body.slice(0, 1024) : null;

    this._requests.push({
      type,
      method,
      url,
      host: extractHost(url),
      isExternal: !isInternalUrl(url),
      capturedAt: new Date().toISOString(),
      body: sanitizedBody,
    });
  }

  // ── Fetch Spy ──────────────────────────────────────────────────────────

  /**
   * Install the fetch spy.
   *
   * Wraps `globalThis.fetch` to record every request and then reject it
   * (simulating a network failure).  This ensures that even if the scanner
   * accidentally tries to fetch an external URL, the request is blocked
   * at the test level.
   */
  private _installFetchSpy(): void {
    this._originalFetch = globalThis.fetch;

    const self = this;

    globalThis.fetch = function fetchSpy(
      input: RequestInfo | URL,
      init?: RequestInit,
    ): Promise<Response> {
      const url = typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.href
          : input.url;

      const method = (init?.method ?? 'GET').toUpperCase();
      const body = typeof init?.body === 'string' ? init.body : null;

      self._record('fetch', method, url, body);

      // Always reject — if the scanner tries to reach an external server,
      // we want that to fail fast so the test is clearly red.
      return Promise.reject(
        new Error(
          `[PhishGuard Test] Network blocked: ${method} ${url}. ` +
          'The scanner must not make external network requests.',
        ),
      );
    };
  }

  private _restoreFetch(): void {
    if (this._originalFetch) {
      globalThis.fetch = this._originalFetch;
      this._originalFetch = null;
    }
  }

  // ── XMLHttpRequest Spy ─────────────────────────────────────────────────

  /**
   * Install the XHR spy.
   *
   * Wraps `XMLHttpRequest.prototype.open` and `.send` to record requests.
   * The actual send is prevented by calling `abort()` immediately, ensuring
   * no data is transmitted even accidentally.
   */
  private _installXhrSpy(): void {
    const self = this;
    const XhrProto = XMLHttpRequest.prototype;

    // Wrap open
    this._originalXhrOpen = XhrProto.open;
    XhrProto.open = function xhrOpenSpy(
      method: string,
      url: string | URL,
      _async?: boolean,
      _username?: string | null,
      _password?: string | null,
    ): void {
      const urlStr = typeof url === 'string' ? url : url.href;
      // Store URL and method on the instance for the send spy to read
      (this as unknown as Record<string, unknown>).__phishguard_url = urlStr;
      (this as unknown as Record<string, unknown>).__phishguard_method = method.toUpperCase();
    };

    // Wrap send
    this._originalXhrSend = XhrProto.send;
    XhrProto.send = function xhrSendSpy(body?: Document | XMLHttpRequestBodyInit | null): void {
      const xhr = this as unknown as Record<string, unknown>;
      const url = xhr.__phishguard_url as string | undefined;
      const method = (xhr.__phishguard_method as string | undefined) ?? 'GET';

      if (url) {
        const bodyStr = typeof body === 'string' ? body : null;
        self._record('xhr', method, url, bodyStr);
      }

      // Abort the request — no actual network I/O should happen
      try {
        this.abort();
      } catch {
        // Abort may throw if the request hasn't been sent yet — safe to ignore
      }
    };
  }

  private _restoreXhr(): void {
    const XhrProto = XMLHttpRequest.prototype;

    if (this._originalXhrOpen) {
      XhrProto.open = this._originalXhrOpen;
      this._originalXhrOpen = null;
    }

    if (this._originalXhrSend) {
      XhrProto.send = this._originalXhrSend;
      this._originalXhrSend = null;
    }
  }

  // ── Beacon Spy ─────────────────────────────────────────────────────────

  /**
   * Install the sendBeacon spy.
   */
  private _installBeaconSpy(): void {
    this._originalSendBeacon = navigator.sendBeacon;

    const self = this;

    navigator.sendBeacon = function sendBeaconSpy(
      url: string | URL,
      data?: BodyInit | null,
    ): boolean {
      const urlStr = typeof url === 'string' ? url : url.href;
      const bodyStr = typeof data === 'string' ? data : null;

      self._record('beacon', 'POST', urlStr, bodyStr);

      // Return false to indicate failure (network blocked)
      return false;
    };
  }

  private _restoreBeacon(): void {
    if (this._originalSendBeacon) {
      navigator.sendBeacon = this._originalSendBeacon;
      this._originalSendBeacon = null;
    }
  }
}

// ── Convenience: createAndInstall ───────────────────────────────────────────

/**
 * Create a NetworkMonitor, install it, and return a cleanup function.
 *
 * Useful in `beforeEach` / `afterEach` patterns:
 *
 * ```typescript
 * let monitor: NetworkMonitor;
 *
 * beforeEach(() => {
 *   monitor = new NetworkMonitor();
 *   monitor.install();
 * });
 *
 * afterEach(() => {
 *   monitor.restore();
 * });
 * ```
 *
 * @returns A tuple of [NetworkMonitor, cleanup function].
 */
export function createNetworkMonitor(): [NetworkMonitor, () => void] {
  const monitor = new NetworkMonitor();
  monitor.install();
  return [
    monitor,
    () => {
      monitor.restore();
    },
  ];
}
