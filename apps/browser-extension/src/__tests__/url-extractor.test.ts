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
 * - Destroy (cleanup) behavior
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { UrlExtractor } from '../content/url-extractor';
import type { ExtractedUrlInfo } from '../content/url-extractor';
import { SCAN_CONTEXT } from '../wasm/wasm-types';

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
  });

  afterEach(() => {
    vi.restoreAllMocks();
    resetDom();
  });

  // ── Constructor & Initialization ─────────────────────────────────────

  it('should accept a callback and not throw on construction', () => {
    const callback = vi.fn();
    const extractor = new UrlExtractor(callback);
    expect(extractor).toBeInstanceOf(UrlExtractor);
  });

  it('should extract the current page URL on initialize()', async () => {
    const callback = vi.fn();
    const extractor = new UrlExtractor(callback);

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
    const extractor = new UrlExtractor(callback);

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

    const extractor = new UrlExtractor(callback);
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

    const extractor = new UrlExtractor(callback);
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

    const extractor = new UrlExtractor(callback);
    await extractor.initialize();

    expect(callback).not.toHaveBeenCalled();
  });

  // ── Anchor Extraction ───────────────────────────────────────────────

  it('should extract anchor hrefs from the DOM', async () => {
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

    const extractor = new UrlExtractor(callback);
    await extractor.initialize();

    expect(callback).toHaveBeenCalled();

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
    expect(allUrls).not.toContain('https://example.com/page#fragment');
    expect(allUrls).not.toContain('javascript:void(0)');
  });

  it('should deduplicate anchor URLs within the same DOM', async () => {
    const callback = vi.fn();
    setupDom(`
      <a href="https://example.com/link">Link</a>
      <a href="https://example.com/link">Duplicate</a>
    `);

    mockStorageData['phishguard_scanner_config'] = {
      scanEnabled: true,
      autoScanLinks: true,
    };

    const extractor = new UrlExtractor(callback);
    await extractor.initialize();

    const anchorUrls = new Set<string>();
    for (const call of callback.mock.calls) {
      const batch = call[0] as ExtractedUrlInfo[];
      for (const info of batch) {
        if (info.source === 'anchor') anchorUrls.add(info.url);
      }
    }

    expect(anchorUrls.size).toBe(1);
    expect(anchorUrls.has('https://example.com/link')).toBe(true);
  });

  it('should skip mailto:, tel:, data: and blob: links', async () => {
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

    const extractor = new UrlExtractor(callback);
    await extractor.initialize();

    const anchorUrls: string[] = [];
    for (const call of callback.mock.calls) {
      const batch = call[0] as ExtractedUrlInfo[];
      for (const info of batch) {
        if (info.source === 'anchor') anchorUrls.push(info.url);
      }
    }

    expect(anchorUrls.length).toBe(0);
  });

  it('should skip empty or whitespace hrefs', async () => {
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

    const extractor = new UrlExtractor(callback);
    await extractor.initialize();

    const anchorUrls: string[] = [];
    for (const call of callback.mock.calls) {
      const batch = call[0] as ExtractedUrlInfo[];
      for (const info of batch) {
        if (info.source === 'anchor') anchorUrls.push(info.url);
      }
    }

    expect(anchorUrls.length).toBe(0);
  });

  it('should extract anchorText from anchor elements', async () => {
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

    const extractor = new UrlExtractor(callback);
    await extractor.initialize();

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

  it('should not extract anchors when autoScanLinks=false', async () => {
    const callback = vi.fn();
    setupDom('<a href="https://example.com/link">Link</a>');

    mockStorageData['phishguard_scanner_config'] = {
      scanEnabled: true,
      autoScanLinks: false,
    };

    const extractor = new UrlExtractor(callback);
    await extractor.initialize();

    const anchorUrls: string[] = [];
    for (const call of callback.mock.calls) {
      const batch = call[0] as ExtractedUrlInfo[];
      for (const info of batch) {
        if (info.source === 'anchor') anchorUrls.push(info.url);
      }
    }

    expect(anchorUrls.length).toBe(0);
  });

  // ── Destroy ─────────────────────────────────────────────────────────

  it('should clean up on destroy without error', () => {
    const callback = vi.fn();
    const extractor = new UrlExtractor(callback);
    expect(() => extractor.destroy()).not.toThrow();
  });
});
