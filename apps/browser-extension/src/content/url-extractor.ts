/**
 * URL extraction from page context.
 *
 * S7-T6: Content-script URL extraction — extract URLs from the DOM and
 * monitor page navigation events.
 *
 * The `UrlExtractor` class encapsulates all logic for extracting URLs
 * from the current page context: the current document URL, all `<a>` href
 * attributes in the DOM, and `window.location` changes (popstate, hashchange).
 *
 * # Privacy
 *
 * - URL extraction only runs when the user has not opted out (checked via
 *   the scanner configuration stored in chrome.storage.local).
 * - Extracted URLs are passed to a caller-provided callback. The caller
 *   is responsible for sending them to the background service worker
 *   through the typed message contract.
 * - No extracted URLs are stored or logged by this module.
 * - The MutationObserver monitors only `<a>` element additions — it does
 *   not observe text content, input values, or other DOM data.
 */

import { SCAN_CONTEXT } from '../wasm/wasm-types';

// ── Constants ──────────────────────────────────────────────────────────────

/** CSS selector for anchor elements with an href attribute. */
const ANCHOR_SELECTOR = 'a[href]';

// ── Types ──────────────────────────────────────────────────────────────────

/**
 * The source from which a URL was extracted.
 */
export type UrlSource = 'current_page' | 'anchor' | 'location_change';

/**
 * Information about an extracted URL.
 */
export interface ExtractedUrlInfo {
  /** The extracted URL string. */
  readonly url: string;

  /** How this URL was discovered. */
  readonly source: UrlSource;

  /**
   * Numeric scan context for this URL (from SCAN_CONTEXT constants).
   * - `current_page` → SCAN_CONTEXT.BACKGROUND (0) — automatic page scan
   * - `anchor`       → SCAN_CONTEXT.BROWSER_CLICK (1) — user could click
   * - `location_change` → SCAN_CONTEXT.BACKGROUND (0) — SPA navigation
   */
  readonly context: number;

  /** ISO 8601 timestamp of when the URL was extracted. */
  readonly extractedAt: string;

  /**
   * The visible link text, if extracted from an anchor element.
   * May be empty or the element's innerText if available.
   */
  readonly anchorText: string | null;
}

/**
 * Callback invoked when URLs are extracted.
 */
export type UrlExtractedCallback = (urls: ExtractedUrlInfo[]) => void;

// ── Scanner Config Cache (for opt‑out) ─────────────────────────────────────

/**
 * Minimal scanner config fields needed by the content script for opt-out.
 */
interface ExtractionConfig {
  readonly scanEnabled: boolean;
  readonly autoScanLinks: boolean;
}

/** Storage key for scanner config (must match scanner-config.ts). */
const SCANNER_CONFIG_KEY = 'phishguard_scanner_config';

/** Default config used when storage read fails. */
const DEFAULT_EXTRACTION_CONFIG: ExtractionConfig = {
  scanEnabled: true,
  autoScanLinks: true,
};

// ── UrlExtractor ───────────────────────────────────────────────────────────

/**
 * Extracts URLs from the current page context and monitors for changes.
 *
 * Usage:
 * ```ts
 * const extractor = new UrlExtractor((urls) => {
 *   // Send the batch of URLs to the background service worker
 *   for (const info of urls) {
 *     sendScanRequest(info);
 *   }
 * });
 * await extractor.initialize();
 * ```
 */
export class UrlExtractor {
  private readonly _onUrlsExtracted: UrlExtractedCallback;
  private _config: ExtractionConfig;
  private _initialized = false;
  private _observer: MutationObserver | null = null;
  private _boundHandlePopState: (() => void) | null = null;
  private _boundHandleHashChange: ((e: HashChangeEvent) => void) | null = null;
  private _pageUrlSent = false;

  constructor(onUrlsExtracted: UrlExtractedCallback) {
    this._onUrlsExtracted = onUrlsExtracted;
    this._config = { ...DEFAULT_EXTRACTION_CONFIG };
  }

  // ── Initialization ──────────────────────────────────────────────────

  /**
   * Initialize the URL extractor.
   *
   * 1. Reads scanner config from storage (for opt-out check).
   * 2. Extracts the current page URL.
   * 3. Extracts all anchor links currently in the DOM.
   * 4. Sets up MutationObserver for future anchor additions.
   * 5. Listens for popstate / hashchange navigation events.
   *
   * Safe to call multiple times — subsequent calls are no-ops.
   */
  public async initialize(): Promise<void> {
    if (this._initialized) return;
    this._initialized = true;

    // 1. Read config for opt-out check
    await this._loadConfig();

    if (!this._config.scanEnabled) {
      // Scanning is completely disabled — no extraction at all
      return;
    }

    // 2. Extract current page URL
    this._extractCurrentPageUrl();

    // 3. Extract anchors (if not opted out)
    if (this._config.autoScanLinks) {
      this._extractAnchors();
    }

    // 4. Set up DOM observer for new anchors (if not opted out)
    if (this._config.autoScanLinks) {
      this._setupMutationObserver();
    }

    // 5. Set up navigation listeners (always when scanEnabled)
    this._setupNavigationListeners();

    // 6. Listen for config changes in storage
    this._listenForConfigChanges();
  }

  /**
   * Clean up all observers and listeners.
   */
  public destroy(): void {
    if (this._observer) {
      this._observer.disconnect();
      this._observer = null;
    }

    if (this._boundHandlePopState) {
      window.removeEventListener('popstate', this._boundHandlePopState);
      this._boundHandlePopState = null;
    }

    if (this._boundHandleHashChange) {
      window.removeEventListener('hashchange', this._boundHandleHashChange);
      this._boundHandleHashChange = null;
    }

    chrome.storage.onChanged.removeListener(this._onStorageChanged);
    this._initialized = false;
  }

  // ── Current Page URL ─────────────────────────────────────────────────

  /**
   * Extract the current page's URL.
   *
   * Sends it once on initialization. Subsequent calls do nothing
   * (avoids re-sending the same URL on observer re-triggers).
   */
  private _extractCurrentPageUrl(): void {
    if (this._pageUrlSent) return;
    this._pageUrlSent = true;

    let currentUrl: string;
    try {
      currentUrl = document.URL || window.location.href || '';
    } catch {
      // document.URL may throw in some sandboxed contexts
      try {
        currentUrl = window.location.href || '';
      } catch {
        return; // Cannot determine URL — skip
      }
    }

    if (!currentUrl || currentUrl === 'about:blank') return;

    // Skip non-http(s) URLs
    if (!currentUrl.startsWith('http://') && !currentUrl.startsWith('https://')) {
      return;
    }

    this._onUrlsExtracted([
      {
        url: currentUrl,
        source: 'current_page',
        context: SCAN_CONTEXT.BACKGROUND,
        extractedAt: new Date().toISOString(),
        anchorText: null,
      },
    ]);
  }

  // ── Anchor Extraction ────────────────────────────────────────────────

  /**
   * Extract all `<a href="...">` URLs currently in the DOM.
   */
  private _extractAnchors(): void {
    // Wait for the DOM to be available
    if (typeof document === 'undefined' || !document.body) {
      // DOM not ready yet — schedule for DOMContentLoaded
      const onReady = (): void => {
        document.removeEventListener('DOMContentLoaded', onReady);
        this._extractAnchorsFromDom();
      };
      document.addEventListener('DOMContentLoaded', onReady);
      return;
    }

    this._extractAnchorsFromDom();
  }

  /**
   * Perform the actual anchor extraction from the current DOM.
   */
  private _extractAnchorsFromDom(): void {
    try {
      const anchors = document.querySelectorAll<HTMLAnchorElement>(ANCHOR_SELECTOR);
      const urls: ExtractedUrlInfo[] = [];
      const seen = new Set<string>();

      for (const anchor of anchors) {
        const href = anchor.getAttribute('href');
        if (!href) continue;

        const resolved = this._resolveUrl(href);
        if (!resolved) continue;
        if (seen.has(resolved)) continue;
        seen.add(resolved);

        urls.push({
          url: resolved,
          source: 'anchor',
          context: SCAN_CONTEXT.BROWSER_CLICK,
          extractedAt: new Date().toISOString(),
          anchorText: anchor.textContent?.trim() || null,
        });
      }

      if (urls.length > 0) {
        this._onUrlsExtracted(urls);
      }
    } catch {
      // DOM access may fail in some sandboxed contexts — ignore gracefully
    }
  }

  // ── MutationObserver ─────────────────────────────────────────────────

  /**
   * Set up a MutationObserver to watch for newly added `<a>` elements.
   */
  private _setupMutationObserver(): void {
    if (typeof document === 'undefined' || !document.body) {
      // DOM not ready — defer setup
      const onReady = (): void => {
        document.removeEventListener('DOMContentLoaded', onReady);
        this._setupMutationObserverOnBody();
      };
      document.addEventListener('DOMContentLoaded', onReady);
      return;
    }

    this._setupMutationObserverOnBody();
  }

  /**
   * Attach the MutationObserver to the document body once available.
   */
  private _setupMutationObserverOnBody(): void {
    try {
      this._observer = new MutationObserver((mutations) => {
        const urls: ExtractedUrlInfo[] = [];
        const seen = new Set<string>();

        for (const mutation of mutations) {
          if (mutation.type !== 'childList') continue;

          for (const node of mutation.addedNodes) {
            if (node.nodeType !== Node.ELEMENT_NODE) continue;

            const element = node as Element;

            // If the added node is an anchor, extract its href
            if (element.matches?.(ANCHOR_SELECTOR)) {
              const anchor = element as HTMLAnchorElement;
              const href = anchor.getAttribute('href');
              if (href) {
                const resolved = this._resolveUrl(href);
                if (resolved && !seen.has(resolved)) {
                  seen.add(resolved);
                  urls.push({
                    url: resolved,
                    source: 'anchor',
                    context: SCAN_CONTEXT.BROWSER_CLICK,
                    extractedAt: new Date().toISOString(),
                    anchorText: anchor.textContent?.trim() || null,
                  });
                }
              }
            }

            // If the added node contains anchors, extract them
            if (element.querySelectorAll) {
              const nestedAnchors = element.querySelectorAll<HTMLAnchorElement>(ANCHOR_SELECTOR);
              for (const nested of nestedAnchors) {
                const href = nested.getAttribute('href');
                if (href) {
                  const resolved = this._resolveUrl(href);
                  if (resolved && !seen.has(resolved)) {
                    seen.add(resolved);
                    urls.push({
                      url: resolved,
                      source: 'anchor',
                      context: SCAN_CONTEXT.BROWSER_CLICK,
                      extractedAt: new Date().toISOString(),
                      anchorText: nested.textContent?.trim() || null,
                    });
                  }
                }
              }
            }
          }
        }

        if (urls.length > 0) {
          this._onUrlsExtracted(urls);
        }
      });

      // Observe the body and its subtree for added child nodes
      this._observer.observe(document.body, {
        childList: true,
        subtree: true,
      });
    } catch {
      // MutationObserver setup may fail in restricted contexts — ignore
    }
  }

  // ── Navigation Listeners ────────────────────────────────────────────

  /**
   * Set up listeners for SPA navigation events (popstate, hashchange).
   */
  private _setupNavigationListeners(): void {
    this._boundHandlePopState = (): void => {
      this._onLocationChanged();
    };

    this._boundHandleHashChange = (e: HashChangeEvent): void => {
      this._onLocationChanged(e.newURL);
    };

    try {
      window.addEventListener('popstate', this._boundHandlePopState);
      window.addEventListener('hashchange', this._boundHandleHashChange);

      // Also intercept history.pushState / replaceState to detect SPA navigation
      this._patchHistoryApi();
    } catch {
      // May fail in restricted contexts
    }
  }

  /**
   * Monkey-patch history.pushState and replaceState to detect SPA navigations
   * that do not trigger popstate events.
   */
  private _patchHistoryApi(): void {
    try {
      const originalPushState = history.pushState.bind(history);
      const originalReplaceState = history.replaceState.bind(history);

      history.pushState = (...args: Parameters<typeof history.pushState>): void => {
        originalPushState(...args);
        this._onLocationChanged();
      };

      history.replaceState = (...args: Parameters<typeof history.replaceState>): void => {
        originalReplaceState(...args);
        this._onLocationChanged();
      };
    } catch {
      // Patching may fail in some contexts — SPA detection degrades gracefully
    }
  }

  /**
   * Called when the page URL changes (popstate, hashchange, pushState).
   */
  private _onLocationChanged(newUrl?: string): void {
    // Small delay to let the URL settle
    setTimeout(() => {
      try {
        const currentUrl = newUrl || document.URL || window.location.href;
        if (!currentUrl || currentUrl === 'about:blank') return;
        if (!currentUrl.startsWith('http://') && !currentUrl.startsWith('https://')) {
          return;
        }

        this._onUrlsExtracted([
          {
            url: currentUrl,
            source: 'location_change',
            context: SCAN_CONTEXT.BACKGROUND,
            extractedAt: new Date().toISOString(),
            anchorText: null,
          },
        ]);
      } catch {
        // Ignore
      }
    }, 50);
  }

  // ── Config Change Listener ──────────────────────────────────────────────

  /**
   * Listen for storage changes so that opt-out takes effect without
   * requiring a page reload.
   */
  private _onStorageChanged = (
    changes: Record<string, chrome.storage.StorageChange>,
    areaName: string,
  ): void => {
    if (areaName !== 'local') return;
    if (!changes[SCANNER_CONFIG_KEY]) return;

    const newValue = changes[SCANNER_CONFIG_KEY]?.newValue as
      | Partial<ExtractionConfig>
      | undefined;
    if (!newValue) return;

    const prevScanEnabled = this._config.scanEnabled;
    const prevAutoScanLinks = this._config.autoScanLinks;

    this._config = {
      scanEnabled:
        typeof newValue.scanEnabled === 'boolean'
          ? newValue.scanEnabled
          : this._config.scanEnabled,
      autoScanLinks:
        typeof newValue.autoScanLinks === 'boolean'
          ? newValue.autoScanLinks
          : this._config.autoScanLinks,
    };

    // Handle transitions
    if (prevScanEnabled && !this._config.scanEnabled) {
      // Scanning turned off — disconnect observer
      this._teardownObservers();
    } else if (!prevScanEnabled && this._config.scanEnabled) {
      // Scanning turned on — reinitialize extraction
      this._pageUrlSent = false;
      this._extractCurrentPageUrl();
      if (this._config.autoScanLinks) {
        this._extractAnchors();
        this._setupMutationObserver();
      }
    } else if (prevAutoScanLinks && !this._config.autoScanLinks) {
      // Link extraction turned off — disconnect observer only
      if (this._observer) {
        this._observer.disconnect();
        this._observer = null;
      }
    } else if (!prevAutoScanLinks && this._config.autoScanLinks) {
      // Link extraction turned on — extract existing anchors and start observer
      this._extractAnchors();
      this._setupMutationObserver();
    }
  };

  private _listenForConfigChanges(): void {
    try {
      chrome.storage.onChanged.addListener(this._onStorageChanged);
    } catch {
      // May fail in restricted contexts
    }
  }

  // ── Teardown Helpers ─────────────────────────────────────────────────

  /**
   * Disconnect the MutationObserver if active.
   */
  private _teardownObservers(): void {
    if (this._observer) {
      this._observer.disconnect();
      this._observer = null;
    }
  }

  // ── URL Resolution ─────────────────────────────────────────────────────

  /**
   * Resolve a potentially relative href to an absolute URL.
   *
   * Returns `null` for:
   * - Empty or whitespace-only strings
   * - JavaScript: URIs (javascript:void(0), etc.)
   * - Mailto: URIs
   * - Tel: URIs
   * - Fragment-only links (#section)
   * - Non-http(s) schemes
   *
   * @param href - The raw href value from an anchor element.
   * @returns The resolved absolute URL, or null if invalid.
   */
  private _resolveUrl(href: string): string | null {
    if (!href || href.trim().length === 0) return null;

    const trimmed = href.trim();

    // Skip non-http protocols
    if (
      trimmed.startsWith('javascript:') ||
      trimmed.startsWith('mailto:') ||
      trimmed.startsWith('tel:') ||
      trimmed.startsWith('sms:') ||
      trimmed.startsWith('fax:') ||
      trimmed.startsWith('data:') ||
      trimmed.startsWith('file:') ||
      trimmed.startsWith('blob:')
    ) {
      return null;
    }

    // Skip fragment-only links (e.g., #section, #)
    if (trimmed.startsWith('#')) return null;

    // Skip empty hrefs
    if (trimmed === '' || trimmed === '.') return null;

    try {
      // Resolve relative URLs against the current page URL
      const resolved = new URL(trimmed, window.location.href);

      // Only keep http / https URLs
      if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') {
        return null;
      }

      return resolved.href;
    } catch {
      // URL parsing failed — href is malformed
      return null;
    }
  }

  // ── Config Loading ───────────────────────────────────────────────────

  /**
   * Load scanner config from chrome.storage.local for opt-out check.
   */
  private async _loadConfig(): Promise<void> {
    try {
      const data = await chrome.storage.local.get(SCANNER_CONFIG_KEY);
      const stored = data[SCANNER_CONFIG_KEY] as Partial<ExtractionConfig> | undefined;

      if (stored) {
        this._config = {
          scanEnabled:
            typeof stored.scanEnabled === 'boolean'
              ? stored.scanEnabled
              : DEFAULT_EXTRACTION_CONFIG.scanEnabled,
          autoScanLinks:
            typeof stored.autoScanLinks === 'boolean'
              ? stored.autoScanLinks
              : DEFAULT_EXTRACTION_CONFIG.autoScanLinks,
        };
      }
    } catch {
      // Storage read failed — use defaults
    }
  }
}
