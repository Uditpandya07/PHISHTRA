/**
 * Unit tests for ProactiveObserver.
 *
 * S11-T1: Implement Real-time DOM Mutation Observer
 *
 * Covers:
 * - IntersectionObserver-based viewport detection
 * - Text URL extraction from DOM text nodes
 * - Combined detection of `<a>` tags AND text-URLs
 * - Debounced batch dispatch
 * - Respecting user opt-out configuration
 * - Cleanup on destroy
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ProactiveObserver } from '../content/proactive-observer';
import type { ProactiveUrlInfo } from '../content/proactive-observer';
import { DomScanner } from '../content/dom-scanner';
import { SeenUrlSet } from '../content/seen-url-set';

// ── Mock chrome.storage ──────────────────────────────────────────────────

const mockStorageData: Record<string, unknown> = {};

const mockChromeStorage = {
  local: {
    get: vi.fn((keys: string | string[] | Record<string, unknown> | null) => {
      if (typeof keys === 'string') {
        const value = mockStorageData[keys];
        return Promise.resolve({ [keys]: value });
      }
      return Promise.resolve(mockStorageData);
    }),
    set: vi.fn((items: Record<string, unknown>) => {
      Object.assign(mockStorageData, items);
      return Promise.resolve();
    }),
    remove: vi.fn((keys: string | string[]) => {
      if (typeof keys === 'string') {
        delete mockStorageData[keys];
      } else {
        for (const k of keys) delete mockStorageData[k];
      }
      return Promise.resolve();
    }),
  },
  onChanged: {
    addListener: vi.fn(),
    removeListener: vi.fn(),
  },
};

// ── Helpers ───────────────────────────────────────────────────────────────

const SCANNER_CONFIG_KEY = 'phishguard_scanner_config';

function setupDom(bodyHtml: string): void {
  document.body.innerHTML = bodyHtml;
}

function resetDom(): void {
  document.body.innerHTML = '';
}

function setPageUrl(url: string): void {
  Object.defineProperty(document, 'URL', {
    value: url,
    writable: true,
    configurable: true,
  } as PropertyDescriptor);
}

// ── Mock IntersectionObserver ─────────────────────────────────────────────

/**
 * A minimal mock for IntersectionObserver that immediately calls
 * the callback with the observed elements as intersecting.
 */
function mockIntersectionObserver(): void {
  class MockIntersectionObserver implements IntersectionObserver {
    readonly callback: IntersectionObserverCallback;
    readonly elements: Element[] = [];
    readonly root: Element | Document | null = null;
    readonly rootMargin: string = '0px';
    readonly scrollMargin: string = '0px';
    readonly thresholds: ReadonlyArray<number> = [0];

    constructor(
      callback: IntersectionObserverCallback,
      _options?: IntersectionObserverInit,
    ) {
      this.callback = callback;
    }

    observe(element: Element): void {
      this.elements.push(element);
      // Simulate immediate intersection callback
      const entry: IntersectionObserverEntry = {
        boundingClientRect: element.getBoundingClientRect(),
        intersectionRatio: 1,
        intersectionRect: element.getBoundingClientRect(),
        isIntersecting: true,
        rootBounds: null,
        target: element,
        time: performance.now(),
      };
      // Fire asynchronously to match real observer behavior
      setTimeout(() => this.callback([entry], this as unknown as IntersectionObserver), 0);
    }

    unobserve(element: Element): void {
      const idx = this.elements.indexOf(element);
      if (idx >= 0) this.elements.splice(idx, 1);
    }

    disconnect(): void {
      this.elements.length = 0;
    }

    takeRecords(): IntersectionObserverEntry[] {
      return [];
    }
  }

  (globalThis as any).IntersectionObserver = MockIntersectionObserver;
}

describe('ProactiveObserver', () => {
  beforeEach(() => {
    vi.stubGlobal('chrome', {
      runtime: {
        id: 'test-extension-id',
        onMessage: { addListener: vi.fn(), removeListener: vi.fn() },
      },
      storage: mockChromeStorage,
    });

    Object.keys(mockStorageData).forEach((k) => delete mockStorageData[k]);

    document.head.innerHTML = '';
    document.body.innerHTML = '';
    setPageUrl('https://example.com/page');

    // Ensure IntersectionObserver is mocked
    vi.stubGlobal('IntersectionObserver', undefined);
    mockIntersectionObserver();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    resetDom();
  });

  // ── Helpers ──────────────────────────────────────────────────────────

  /** Create a mock DomScanner for ProactiveObserver construction. */
  function createMockDomScanner(): DomScanner {
    const scanner = new DomScanner();
    // Initialize with a mock SeenUrlSet
    Object.defineProperty(scanner, 'seenUrls', {
      get: () => new SeenUrlSet(),
      configurable: true,
    });
    return scanner;
  }

  // ── Construction & Initialization ─────────────────────────────────────

  it('should accept a callback and construct without throwing', () => {
    const callback = vi.fn();
    const scanner = createMockDomScanner();
    const observer = new ProactiveObserver(scanner, callback);
    expect(observer).toBeInstanceOf(ProactiveObserver);
  });

  it('should extract text-URLs from the DOM on initialize()', async () => {
    const callback = vi.fn();
    setupDom(`
      <div>Check out https://phishing.example.com/login for your account</div>
      <p>Please verify at http://fake-bank.com/verify</p>
    `);

    mockStorageData[SCANNER_CONFIG_KEY] = {
      scanEnabled: true,
      autoScanLinks: true,
    };

    const scanner = createMockDomScanner();
    const observer = new ProactiveObserver(scanner, callback);
    await observer.initialize();

    // Wait for any deferred callbacks
    await new Promise((r) => setTimeout(r, 50));

    expect(callback).toHaveBeenCalled();
    const allUrls: string[] = [];
    for (const call of callback.mock.calls) {
      const batch = call[0] as ProactiveUrlInfo[];
      for (const info of batch) {
        allUrls.push(info.url);
      }
    }

    expect(allUrls).toContain('https://phishing.example.com/login');
    expect(allUrls).toContain('http://fake-bank.com/verify');
  });

  it('should extract both <a> hrefs and text-URLs from the DOM', async () => {
    const callback = vi.fn();
    setupDom(`
      <a href="https://evil.com/trap">Click here</a>
      <div>Update your account at https://phish.example.com/login</div>
      <span>Message: http://scam.com/claim-prize</span>
    `);

    mockStorageData[SCANNER_CONFIG_KEY] = {
      scanEnabled: true,
      autoScanLinks: true,
    };

    const scanner = createMockDomScanner();
    const observer = new ProactiveObserver(scanner, callback);
    await observer.initialize();

    await new Promise((r) => setTimeout(r, 50));

    const allUrls: string[] = [];
    for (const call of callback.mock.calls) {
      const batch = call[0] as ProactiveUrlInfo[];
      for (const info of batch) {
        allUrls.push(info.url);
      }
    }

    expect(allUrls).toContain('https://evil.com/trap');
    expect(allUrls).toContain('https://phish.example.com/login');
    expect(allUrls).toContain('http://scam.com/claim-prize');
  });

  it('should respect scanEnabled=false and skip all extraction', async () => {
    const callback = vi.fn();
    setupDom('<div>https://evil.com</div>');

    mockStorageData[SCANNER_CONFIG_KEY] = {
      scanEnabled: false,
      autoScanLinks: true,
    };

    const scanner = createMockDomScanner();
    const observer = new ProactiveObserver(scanner, callback);
    await observer.initialize();

    await new Promise((r) => setTimeout(r, 50));

    expect(callback).not.toHaveBeenCalled();
  });

  it('should respect autoScanLinks=false and skip link extraction', async () => {
    const callback = vi.fn();
    setupDom('<div>https://evil.com</div>');

    mockStorageData[SCANNER_CONFIG_KEY] = {
      scanEnabled: true,
      autoScanLinks: false,
    };

    const scanner = createMockDomScanner();
    const observer = new ProactiveObserver(scanner, callback);
    await observer.initialize();

    await new Promise((r) => setTimeout(r, 50));

    expect(callback).not.toHaveBeenCalled();
  });

  it('should use defaults when storage read fails', async () => {
    const callback = vi.fn();
    setupDom('<div>https://evil.com</div>');
    mockChromeStorage.local.get.mockRejectedValueOnce(new Error('Storage error'));

    const scanner = createMockDomScanner();
    const observer = new ProactiveObserver(scanner, callback);
    await observer.initialize();

    await new Promise((r) => setTimeout(r, 50));

    expect(callback).toHaveBeenCalled();
  });

  // ── Text URL Extraction Edge Cases ────────────────────────────────────

  it('should not extract URLs from javascript: or mailto: text', async () => {
    const callback = vi.fn();
    setupDom(`
      <div>javascript:void(0) and mailto:user@test.com are not URLs</div>
    `);

    mockStorageData[SCANNER_CONFIG_KEY] = {
      scanEnabled: true,
      autoScanLinks: true,
    };

    const scanner = createMockDomScanner();
    const observer = new ProactiveObserver(scanner, callback);
    await observer.initialize();

    await new Promise((r) => setTimeout(r, 50));

    // Should find no http/https URLs in that text
    for (const call of callback.mock.calls) {
      const batch = call[0] as ProactiveUrlInfo[];
      for (const info of batch) {
        expect(info.url).not.toMatch(/^javascript:/);
        expect(info.url).not.toMatch(/^mailto:/);
      }
    }
  });

  it('should deduplicate the same URL appearing multiple times', async () => {
    const callback = vi.fn();
    setupDom(`
      <div>Visit https://evil.com/dup for details</div>
      <p>Also check https://evil.com/dup here</p>
      <a href="https://evil.com/dup">Link</a>
    `);

    mockStorageData[SCANNER_CONFIG_KEY] = {
      scanEnabled: true,
      autoScanLinks: true,
    };

    const scanner = createMockDomScanner();
    const observer = new ProactiveObserver(scanner, callback);
    await observer.initialize();

    await new Promise((r) => setTimeout(r, 50));

    const seen = new Set<string>();
    for (const call of callback.mock.calls) {
      const batch = call[0] as ProactiveUrlInfo[];
      for (const info of batch) {
        seen.add(info.url);
      }
    }

    expect(seen.has('https://evil.com/dup')).toBe(true);
    // Should only appear once
    let count = 0;
    for (const call of callback.mock.calls) {
      const batch = call[0] as ProactiveUrlInfo[];
      for (const info of batch) {
        if (info.url === 'https://evil.com/dup') count++;
      }
    }
    expect(count).toBe(1);
  });

  it('should handle empty DOM without throwing', async () => {
    const callback = vi.fn();

    mockStorageData[SCANNER_CONFIG_KEY] = {
      scanEnabled: true,
      autoScanLinks: true,
    };

    const scanner = createMockDomScanner();
    const observer = new ProactiveObserver(scanner, callback);
    await observer.initialize();
    await new Promise((r) => setTimeout(r, 10));

    expect(callback).not.toHaveBeenCalled();
  });

  // ── Destroy ──────────────────────────────────────────────────────────

  it('should clean up on destroy without error', () => {
    const callback = vi.fn();
    const scanner = createMockDomScanner();
    const observer = new ProactiveObserver(scanner, callback);
    expect(() => observer.destroy()).not.toThrow();
  });

  it('should disconnect observers on destroy', async () => {
    const callback = vi.fn();
    setupDom('<div>https://evil.com</div>');

    mockStorageData[SCANNER_CONFIG_KEY] = {
      scanEnabled: true,
      autoScanLinks: true,
    };

    const scanner = createMockDomScanner();
    const observer = new ProactiveObserver(scanner, callback);
    await observer.initialize();
    await new Promise((r) => setTimeout(r, 10));

    // After destroy, no further callbacks should fire
    observer.destroy();

    // Add new content after destroy
    const div = document.createElement('div');
    div.textContent = 'https://new-evil.com';
    document.body.appendChild(div);

    await new Promise((r) => setTimeout(r, 50));

    // Should still have only the initial callbacks
    expect(callback).toHaveBeenCalledTimes(1);
  });
});
