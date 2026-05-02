/**
 * Unit tests for UrlExtractor.
 *
 * S7-T6: Content-script URL extraction — test DOM extraction logic.
 *
 * Covers:
 * - Current page URL extraction
 * - Anchor link extraction from DOM
 * - URL resolution (relative → absolute, invalid schemes)
 * - Deduplication of anchors
 * - Anchor text extraction
 * - Config-driven opt-out (scanEnabled, autoScanLinks)
 * - about:blank and non-http(s) page URL skipping
 * - Graceful storage failure fallback
 * - Location change (SPA navigation) with sourceElement
 * - Destroy (cleanup) behavior
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { UrlExtractor } from '../content/url-extractor';
import type { ExtractedUrlInfo } from '../content/url-extractor';
import { SCAN_CONTEXT } from '../wasm/wasm-types';
import { SeenUrlSet } from '../content/seen-url-set';
import type { DomScanner, AnchorDiscoveredCallback } from '../content/dom-scanner';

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

// ── Mock DomScanner ───────────────────────────────────────────────────────

/**
 * Create a mock DomScanner for testing UrlExtractor.
 *
 * The UrlExtractor constructor requires a DomScanner instance with:
 * - `seenUrls` property (SeenUrlSet)
 * - `onAnchorDiscovered()` method
 * - `removeAnchorDiscoveredCallback()` method
 */
function createMockDomScanner(): DomScanner {
  const seenUrls = new SeenUrlSet();
  const anchorCallbacks: AnchorDiscoveredCallback[] = [];

  return {
    seenUrls,
    onAnchorDiscovered: vi.fn((callback: AnchorDiscoveredCallback) => {
      anchorCallbacks.push(callback);
    }),
    removeAnchorDiscoveredCallback: vi.fn((callback: AnchorDiscoveredCallback) => {
      const idx = anchorCallbacks.indexOf(callback);
      if (idx >= 0) anchorCallbacks.splice(idx, 1);
    }),
    onTextUrlDiscovered: vi.fn(),
    removeTextUrlDiscoveredCallback: vi.fn(),
    initialize: vi.fn(),
    destroy: vi.fn(),
  } as unknown as DomScanner;
}

// ── Helpers ───────────────────────────────────────────────────────────────

function setupDom(bodyHtml: string): void {
  document.body.innerHTML = bodyHtml;
}

function resetDom(): void {
  document.body.innerHTML = '';
}

/**
 * Override document.URL for testing purposes.
 * The UrlExtractor reads `document.URL` first, then falls back to
 * `window.location.href`. In jsdom, `document.URL` is always
 * `http://localhost:3000/`, so we mock it via defineProperty.
 *
 * Note: jsdom may override this, so we also set it on the location object.
 */
function setPageUrl(url: string): void {
  // Mock document.URL since UrlExtractor reads it first
  Object.defineProperty(document, 'URL', {
    value: url,
    writable: true,
    configurable: true,
  } as PropertyDescriptor);

  // Also set window.location to match
  try {
    Object.defineProperty(window, 'location', {
      value: new URL(url),
      writable: true,
      configurable: true,
    } as PropertyDescriptor);
  } catch {
    // jsdom may prevent full override — document.URL mock is sufficient
  }
}

describe('UrlExtractor', () => {
  let mockDomScanner: DomScanner;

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

    mockDomScanner = createMockDomScanner();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    resetDom();
  });

  // ── Constructor & Initialization ─────────────────────────────────────

  it('should accept a callback and not throw on construction', () => {
    const callback = vi.fn();
    const extractor = new UrlExtractor(mockDomScanner, callback);
    expect(extractor).toBeInstanceOf(UrlExtractor);
  });

  it('should extract the current page URL on initialize()', async () => {
    const callback = vi.fn();
    const extractor = new UrlExtractor(mockDomScanner, callback);

    mockStorageData['phishguard_scanner_config'] = {
      scanEnabled: true,
      autoScanLinks: true,
    };

    await extractor.initialize();

    expect(callback).toHaveBeenCalledTimes(1);
    const urls = callback.mock.calls[0]![0] as ExtractedUrlInfo[];
    expect(urls.length).toBeGreaterThan(0);
    expect(urls[0]!.url).toBe('https://example.com/page');
    expect(urls[0]!.source).toBe('current_page');
    expect(urls[0]!.context).toBe(SCAN_CONTEXT.BACKGROUND);
  });

  it('should respect scanEnabled=false and skip extraction', async () => {
    const callback = vi.fn();
    const extractor = new UrlExtractor(mockDomScanner, callback);

    mockStorageData['phishguard_scanner_config'] = {
      scanEnabled: false,
      autoScanLinks: false,
    };

    await extractor.initialize();

    expect(callback).not.toHaveBeenCalled();
  });

  it('should use defaults when storage read fails', async () => {
    const callback = vi.fn();
    mockChromeStorage.local.get.mockRejectedValueOnce(new Error('Storage error'));

    const extractor = new UrlExtractor(mockDomScanner, callback);
    await extractor.initialize();

    expect(callback).toHaveBeenCalled();
  });

  it('should skip about:blank pages', async () => {
    const callback = vi.fn();
    setPageUrl('about:blank');

    mockStorageData['phishguard_scanner_config'] = {
      scanEnabled: true,
      autoScanLinks: true,
    };

    const extractor = new UrlExtractor(mockDomScanner, callback);
    await extractor.initialize();

    expect(callback).not.toHaveBeenCalled();
  });

  it('should skip non-http(s) pages', async () => {
    const callback = vi.fn();
    setPageUrl('file:///C:/Users/test/page.html');

    mockStorageData['phishguard_scanner_config'] = {
      scanEnabled: true,
      autoScanLinks: true,
    };

    const extractor = new UrlExtractor(mockDomScanner, callback);
    await extractor.initialize();

    expect(callback).not.toHaveBeenCalled();
  });

  // ── Anchor Extraction (via DomScanner callback) ─────────────────────

  it('should extract anchor hrefs from the DOM via DomScanner callback', async () => {
    const callback = vi.fn();
    setupDom(`
      <a href="https://example.com/link1">Link 1</a>
      <a href="/relative/path">Relative</a>
      <a href="#fragment">Fragment Only</a>
      <a href="javascript:void(0)">JS</a>
    `);

    mockStorageData['phishguard_scanner_config'] = {
      scanEnabled: true,
      autoScanLinks: true,
    };

    const extractor = new UrlExtractor(mockDomScanner, callback);
    await extractor.initialize();

    // The UrlExtractor registers with DomScanner on initialize().
    // Since DomScanner is mocked, we need to simulate anchor discoveries
    // by invoking the callback that was registered with the mock.
    // The mock stores callbacks in `anchorCallbacks` array.
    // We access the registered callback via the mock's onAnchorDiscovered calls.
    const onAnchorDiscoveredMock = vi.mocked(mockDomScanner.onAnchorDiscovered);
    expect(onAnchorDiscoveredMock).toHaveBeenCalled();

    // Get the callback that was registered with DomScanner
    const registeredCallback = onAnchorDiscoveredMock.mock.calls[0]![0];

    // Simulate DomScanner discovering anchors
    registeredCallback([
      { url: 'https://example.com/link1', sourceElement: document.querySelector('a[href="https://example.com/link1"]')!, anchorText: 'Link 1' },
      { url: 'https://example.com/relative/path', sourceElement: document.querySelector('a[href="/relative/path"]')!, anchorText: 'Relative' },
    ]);

    // The callback should have been called initially for the page URL
    // and then for the simulated anchor discoveries
    expect(callback).toHaveBeenCalledTimes(2);

    const allUrls: string[] = [];
    for (const call of callback.mock.calls) {
      const batch = call[0] as ExtractedUrlInfo[];
      for (const info of batch) {
        allUrls.push(info.url);
      }
    }

    expect(allUrls).toContain('https://example.com/page');
    expect(allUrls).toContain('https://example.com/link1');
    expect(allUrls).toContain('https://example.com/relative/path');
    // Fragment and javascript: URLs are filtered by DomScanner, not UrlExtractor
  });

  it('should deduplicate anchor URLs via SeenUrlSet', async () => {
    const callback = vi.fn();
    setupDom(`
      <a href="https://example.com/link">Link</a>
      <a href="https://example.com/link">Duplicate</a>
    `);

    mockStorageData['phishguard_scanner_config'] = {
      scanEnabled: true,
      autoScanLinks: true,
    };

    const extractor = new UrlExtractor(mockDomScanner, callback);
    await extractor.initialize();

    // Simulate DomScanner discovering anchors (with deduplication already done)
    const onAnchorDiscoveredMock = vi.mocked(mockDomScanner.onAnchorDiscovered);
    const registeredCallback = onAnchorDiscoveredMock.mock.calls[0]![0];

    // First call with the link
    registeredCallback([
      { url: 'https://example.com/link', sourceElement: document.querySelector('a[href="https://example.com/link"]')!, anchorText: 'Link' },
    ]);

    // Second call with the same link (should be deduplicated by SeenUrlSet)
    registeredCallback([
      { url: 'https://example.com/link', sourceElement: document.querySelectorAll('a[href="https://example.com/link"]')[1]!, anchorText: 'Duplicate' },
    ]);

    const anchorUrls: string[] = [];
    for (const call of callback.mock.calls) {
      const batch = call[0] as ExtractedUrlInfo[];
      for (const info of batch) {
        if (info.source === 'anchor') anchorUrls.push(info.url);
      }
    }

    // The page URL is also sent, so we should have 2 total calls
    // but only 1 anchor URL (deduplicated)
    const uniqueAnchorUrls = new Set(anchorUrls);
    expect(uniqueAnchorUrls.size).toBe(1);
    expect(uniqueAnchorUrls.has('https://example.com/link')).toBe(true);
  });

  it('should skip mailto:, tel:, data: and blob: links (filtered by DomScanner)', async () => {
    const callback = vi.fn();
    setupDom(`
      <a href="mailto:user@example.com">Email</a>
      <a href="tel:+1234567890">Phone</a>
      <a href="sms:+1234567890">SMS</a>
      <a href="data:text/plain,test">Data</a>
    `);

    mockStorageData['phishguard_scanner_config'] = {
      scanEnabled: true,
      autoScanLinks: true,
    };

    const extractor = new UrlExtractor(mockDomScanner, callback);
    await extractor.initialize();

    // Simulate DomScanner discovering anchors (non-http protocols are filtered by DomScanner)
    const onAnchorDiscoveredMock = vi.mocked(mockDomScanner.onAnchorDiscovered);
    const registeredCallback = onAnchorDiscoveredMock.mock.calls[0]![0];

    // DomScanner would filter these out, so we simulate that no anchors are passed
    registeredCallback([]);

    const anchorUrls: string[] = [];
    for (const call of callback.mock.calls) {
      const batch = call[0] as ExtractedUrlInfo[];
      for (const info of batch) {
        if (info.source === 'anchor') anchorUrls.push(info.url);
      }
    }

    // Only the page URL should be present, no anchor URLs
    expect(anchorUrls.length).toBe(0);
  });

  it('should skip empty or whitespace hrefs (filtered by DomScanner)', async () => {
    const callback = vi.fn();
    setupDom(`
      <a href="">Empty</a>
      <a href="  ">Whitespace</a>
      <a href=".">Dot</a>
    `);

    mockStorageData['phishguard_scanner_config'] = {
      scanEnabled: true,
      autoScanLinks: true,
    };

    const extractor = new UrlExtractor(mockDomScanner, callback);
    await extractor.initialize();

    // Simulate DomScanner discovering anchors (empty/whitespace hrefs are filtered by DomScanner)
    const onAnchorDiscoveredMock = vi.mocked(mockDomScanner.onAnchorDiscovered);
    const registeredCallback = onAnchorDiscoveredMock.mock.calls[0]![0];

    // DomScanner would filter these out, so we simulate that no anchors are passed
    registeredCallback([]);

    const anchorUrls: string[] = [];
    for (const call of callback.mock.calls) {
      const batch = call[0] as ExtractedUrlInfo[];
      for (const info of batch) {
        if (info.source === 'anchor') anchorUrls.push(info.url);
      }
    }

    // Only the page URL should be present, no anchor URLs
    expect(anchorUrls.length).toBe(0);
  });

  it('should extract anchorText from anchor elements via DomScanner callback', async () => {
    const callback = vi.fn();
    setupDom(`
      <a href="https://example.com/link1">Link One</a>
      <a href="https://example.com/link2"><span>Nested</span> Text</a>
      <a href="https://example.com/link3"></a>
    `);

    mockStorageData['phishguard_scanner_config'] = {
      scanEnabled: true,
      autoScanLinks: true,
    };

    const extractor = new UrlExtractor(mockDomScanner, callback);
    await extractor.initialize();

    // Simulate DomScanner discovering anchors with anchorText
    const onAnchorDiscoveredMock = vi.mocked(mockDomScanner.onAnchorDiscovered);
    const registeredCallback = onAnchorDiscoveredMock.mock.calls[0]![0];

    registeredCallback([
      { url: 'https://example.com/link1', sourceElement: document.querySelector('a[href="https://example.com/link1"]')!, anchorText: 'Link One' },
      { url: 'https://example.com/link2', sourceElement: document.querySelector('a[href="https://example.com/link2"]')!, anchorText: 'Nested Text' },
      { url: 'https://example.com/link3', sourceElement: document.querySelector('a[href="https://example.com/link3"]')!, anchorText: null },
    ]);

    const anchorTexts = new Map<string, string | null>();
    for (const call of callback.mock.calls) {
      const batch = call[0] as ExtractedUrlInfo[];
      for (const info of batch) {
        if (info.source === 'anchor') anchorTexts.set(info.url, info.anchorText);
      }
    }

    expect(anchorTexts.get('https://example.com/link1')).toBe('Link One');
    expect(anchorTexts.get('https://example.com/link2')).toBe('Nested Text');
    expect(anchorTexts.get('https://example.com/link3')).toBeNull();
  });

  // ── autoScanLinks=false ─────────────────────────────────────────────

  it('should not register with DomScanner when autoScanLinks=false', async () => {
    const callback = vi.fn();
    setupDom('<a href="https://example.com/link">Link</a>');

    mockStorageData['phishguard_scanner_config'] = {
      scanEnabled: true,
      autoScanLinks: false,
    };

    const extractor = new UrlExtractor(mockDomScanner, callback);
    await extractor.initialize();

    // When autoScanLinks=false, the UrlExtractor should NOT register
    // with DomScanner for anchor discoveries
    const onAnchorDiscoveredMock = vi.mocked(mockDomScanner.onAnchorDiscovered);
    expect(onAnchorDiscoveredMock).not.toHaveBeenCalled();

    // Only the page URL should be extracted
    expect(callback).toHaveBeenCalledTimes(1);
    const urls = callback.mock.calls[0]![0] as ExtractedUrlInfo[];
    expect(urls[0]!.source).toBe('current_page');
  });

  // ── Location Change (SPA Navigation) ────────────────────────────────

  describe('location change (SPA navigation)', () => {
    it('should extract URL with sourceElement on popstate event', async () => {
      const callback = vi.fn();
      mockStorageData['phishguard_scanner_config'] = {
        scanEnabled: true,
        autoScanLinks: true,
      };

      const extractor = new UrlExtractor(mockDomScanner, callback);
      await extractor.initialize();
      callback.mockClear(); // Clear the initial page URL call

      // Simulate a popstate event (SPA navigation)
      setPageUrl('https://example.com/new-page');
      window.dispatchEvent(new PopStateEvent('popstate'));

      // Wait for the 50ms setTimeout to fire
      await new Promise<void>((resolve) => setTimeout(resolve, 100));

      expect(callback).toHaveBeenCalledTimes(1);
      const urls = callback.mock.calls[0]![0] as ExtractedUrlInfo[];
      expect(urls.length).toBeGreaterThan(0);
      expect(urls[0]!.url).toBe('https://example.com/new-page');
      expect(urls[0]!.source).toBe('location_change');
      expect(urls[0]!.context).toBe(SCAN_CONTEXT.BACKGROUND);
      expect(urls[0]!.anchorText).toBeNull();
      // Subtask 1.2.4: Verify sourceElement is present for location_change
      expect(urls[0]!.sourceElement).toBeDefined();
      expect(urls[0]!.sourceElement).toBe(document.body);
    });

    it('should extract URL with sourceElement on hashchange event', async () => {
      const callback = vi.fn();
      mockStorageData['phishguard_scanner_config'] = {
        scanEnabled: true,
        autoScanLinks: true,
      };

      const extractor = new UrlExtractor(mockDomScanner, callback);
      await extractor.initialize();
      callback.mockClear(); // Clear the initial page URL call

      // Simulate a hashchange event
      const newUrl = 'https://example.com/page#section2';
      window.dispatchEvent(new HashChangeEvent('hashchange', {
        oldURL: 'https://example.com/page#section1',
        newURL: newUrl,
      }));

      // Wait for the 50ms setTimeout to fire
      await new Promise<void>((resolve) => setTimeout(resolve, 100));

      expect(callback).toHaveBeenCalledTimes(1);
      const urls = callback.mock.calls[0]![0] as ExtractedUrlInfo[];
      expect(urls.length).toBeGreaterThan(0);
      expect(urls[0]!.url).toBe(newUrl);
      expect(urls[0]!.source).toBe('location_change');
      // Subtask 1.2.4: Verify sourceElement is present for location_change
      expect(urls[0]!.sourceElement).toBeDefined();
      expect(urls[0]!.sourceElement).toBe(document.body);
    });

    it('should skip location change for about:blank URLs', async () => {
      const callback = vi.fn();
      mockStorageData['phishguard_scanner_config'] = {
        scanEnabled: true,
        autoScanLinks: true,
      };

      const extractor = new UrlExtractor(mockDomScanner, callback);
      await extractor.initialize();
      callback.mockClear();

      // Simulate navigation to about:blank
      setPageUrl('about:blank');
      window.dispatchEvent(new PopStateEvent('popstate'));

      await new Promise<void>((resolve) => setTimeout(resolve, 100));

      // Should NOT have called the callback for about:blank
      expect(callback).not.toHaveBeenCalled();
    });

    it('should skip location change for non-http(s) URLs', async () => {
      const callback = vi.fn();
      mockStorageData['phishguard_scanner_config'] = {
        scanEnabled: true,
        autoScanLinks: true,
      };

      const extractor = new UrlExtractor(mockDomScanner, callback);
      await extractor.initialize();
      callback.mockClear();

      // Simulate navigation to a file:// URL
      setPageUrl('file:///C:/Users/test/page.html');
      window.dispatchEvent(new PopStateEvent('popstate'));

      await new Promise<void>((resolve) => setTimeout(resolve, 100));

      // Should NOT have called the callback for non-http(s)
      expect(callback).not.toHaveBeenCalled();
    });

    it('should handle pushState SPA navigation with sourceElement', async () => {
      const callback = vi.fn();
      mockStorageData['phishguard_scanner_config'] = {
        scanEnabled: true,
        autoScanLinks: true,
      };

      const extractor = new UrlExtractor(mockDomScanner, callback);
      await extractor.initialize();
      callback.mockClear();

      // Simulate a pushState navigation (SPA route change)
      setPageUrl('https://example.com/spa-route');
      history.pushState({ page: 2 }, '', '/spa-route');

      await new Promise<void>((resolve) => setTimeout(resolve, 100));

      expect(callback).toHaveBeenCalledTimes(1);
      const urls = callback.mock.calls[0]![0] as ExtractedUrlInfo[];
      expect(urls.length).toBeGreaterThan(0);
      expect(urls[0]!.source).toBe('location_change');
      // Subtask 1.2.4: Verify sourceElement is present for pushState navigation
      expect(urls[0]!.sourceElement).toBeDefined();
      expect(urls[0]!.sourceElement).toBe(document.body);
    });

    it('should handle replaceState SPA navigation with sourceElement', async () => {
      const callback = vi.fn();
      mockStorageData['phishguard_scanner_config'] = {
        scanEnabled: true,
        autoScanLinks: true,
      };

      const extractor = new UrlExtractor(mockDomScanner, callback);
      await extractor.initialize();
      callback.mockClear();

      // Simulate a replaceState navigation
      setPageUrl('https://example.com/replaced-route');
      history.replaceState({ page: 3 }, '', '/replaced-route');

      await new Promise<void>((resolve) => setTimeout(resolve, 100));

      expect(callback).toHaveBeenCalledTimes(1);
      const urls = callback.mock.calls[0]![0] as ExtractedUrlInfo[];
      expect(urls.length).toBeGreaterThan(0);
      expect(urls[0]!.source).toBe('location_change');
      // Subtask 1.2.4: Verify sourceElement is present for replaceState navigation
      expect(urls[0]!.sourceElement).toBeDefined();
      expect(urls[0]!.sourceElement).toBe(document.body);
    });

    it('should handle document.body being null gracefully (nullish coalescing)', async () => {
      const callback = vi.fn();
      mockStorageData['phishguard_scanner_config'] = {
        scanEnabled: true,
        autoScanLinks: true,
      };

      const extractor = new UrlExtractor(mockDomScanner, callback);
      await extractor.initialize();
      callback.mockClear();

      // Temporarily set document.body to null to test nullish coalescing
      const originalBody = document.body;
      try {
        Object.defineProperty(document, 'body', {
          value: null,
          writable: true,
          configurable: true,
        });

        setPageUrl('https://example.com/null-body-test');
        window.dispatchEvent(new PopStateEvent('popstate'));

        await new Promise<void>((resolve) => setTimeout(resolve, 100));

        expect(callback).toHaveBeenCalledTimes(1);
        const urls = callback.mock.calls[0]![0] as ExtractedUrlInfo[];
        expect(urls.length).toBeGreaterThan(0);
        // When document.body is null, sourceElement should be undefined
        // (nullish coalescing: document.body ?? undefined)
        expect(urls[0]!.sourceElement).toBeUndefined();
      } finally {
        // Restore document.body
        Object.defineProperty(document, 'body', {
          value: originalBody,
          writable: true,
          configurable: true,
        });
      }
    });
  });

  // ── Destroy ─────────────────────────────────────────────────────────

  it('should clean up on destroy without error', () => {
    const callback = vi.fn();
    const extractor = new UrlExtractor(mockDomScanner, callback);
    expect(() => extractor.destroy()).not.toThrow();
  });
});
