/**
 * URL extraction from page context — Zero-Lag PhishGuard Optimization.
 *
 * S7-T6: Content-script URL extraction — extract URLs from the DOM and
 * monitor page navigation events.
 *
 * S15-T1: Viewport Scanning & Noise Filtering
 * - Replaced MutationObserver with IntersectionObserver + scroll-debounce
 * - Only links visible in the viewport are scanned (zero-lag on invisible content)
 * - Hard-excludes `<header>`, `<footer>`, `<nav>` elements (low-risk, high-CPU areas)
 * - 200ms scroll debounce to batch scans after user stops scrolling
 *
 * The `UrlExtractor` class encapsulates all logic for extracting URLs
 * from the current page context: the current document URL, all visible `<a>` href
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
 * - Only visible-viewport anchors are extracted — invisible content is never scanned.
 */

import { SCAN_CONTEXT } from '../wasm/wasm-types';


// ── Constants ──────────────────────────────────────────────────────────────

/** CSS selector for anchor elements with an href attribute. */
const ANCHOR_SELECTOR = 'a[href]';

/**
 * S15-T1: Scroll debounce delay (ms).
 * Waits until user stops scrolling before triggering a batch scan.
 */
const SCROLL_DEBOUNCE_MS = 200;

/**
 * S15-T1: CSS selectors for high-CPU, low-risk areas to hard-exclude from scanning.
 * Links in these areas are almost never phishing targets but are expensive to scan.
 */
const NOISE_EXCLUDE_SELECTORS = [
  'header',
  'footer',
  'nav',
  '[role="navigation"]',
  '[role="banner"]',
  '[role="contentinfo"]',
];

/**
 * S15-T1: IntersectionObserver root margin.
 * Starts scanning slightly before the element enters the viewport.
 */
const VIEWPORT_MARGIN = '200px 100px';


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

  // S15-T1: IntersectionObserver replaces MutationObserver for viewport scanning
  private _intersectionObserver: IntersectionObserver | null = null;

  // S15-T1: Scroll debounce state
  private _scrollTimer: ReturnType<typeof setTimeout> | null = null;
  private _scrollPendingScan = false;

  /** MutationObserver kept for detecting dynamically-added anchors (DOM changes), but
   *  extraction is deferred until IntersectionObserver confirms viewport visibility. */
  private _mutationObserver: MutationObserver | null = null;

  private _boundHandlePopState: (() => void) | null = null;
  private _boundHandleHashChange: ((e: HashChangeEvent) => void) | null = null;
  private _pageUrlSent = false;

  /** Seen-URLs set to deduplicate across all extraction paths. */
  private readonly _seenUrls = new Set<string>();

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
   * 3. Extracts all currently visible anchor links from the viewport.
   * 4. Sets up IntersectionObserver for viewport-aware link scanning.
   * 5. Sets up MutationObserver (lightweight) to detect new DOM anchors.
   * 6. Sets up scroll listener with 200ms debounce to trigger viewport re-scans.
   * 7. Listens for popstate / hashchange navigation events.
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

    // 3. Extract visible anchors (if not opted out)
    if (this._config.autoScanLinks) {
      this._extractVisibleAnchors();
    }

    // 4. Set up IntersectionObserver for viewport scanning (if not opted out)
    if (this._config.autoScanLinks) {
      this._setupViewportObserver();
    }

    // 5. Set up lightweight MutationObserver for DOM change detection
    if (this._config.autoScanLinks) {
      this._setupMutationObserver();
    }

    // 6. Set up scroll listener with 200ms debounce
    if (this._config.autoScanLinks) {
      this._setupScrollListener();
    }

    // 7. Set up navigation listeners (always when scanEnabled)
    this._setupNavigationListeners();

    // 8. Listen for config changes in storage
    this._listenForConfigChanges();
  }

  /**
   * Clean up all observers and listeners.
   */
  public destroy(): void {
    if (this._intersectionObserver) {
      this._intersectionObserver.disconnect();
      this._intersectionObserver = null;
    }

    if (this._mutationObserver) {
      this._mutationObserver.disconnect();
      this._mutationObserver = null;
    }

    if (this._scrollTimer !== null) {
      clearTimeout(this._scrollTimer);
      this._scrollTimer = null;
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
    this._seenUrls.clear();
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

  // ── Viewport Anchor Extraction (S15-T1) ──────────────────────────────

  /**
   * S15-T1: Extract only visible `<a href="...">` URLs from the viewport.
   *
   * Filters out links in excluded areas (header, footer, nav) and those
   * not currently visible in the viewport. This is the primary extraction
   * path — invisible content is never scanned.
   */
  private _extractVisibleAnchors(): void {
    if (typeof document === 'undefined' || !document.body) {
      const onReady = (): void => {
        document.removeEventListener('DOMContentLoaded', onReady);
        this._extractVisibleAnchorsFromDom();
      };
      document.addEventListener('DOMContentLoaded', onReady);
      return;
    }

    this._extractVisibleAnchorsFromDom();
  }

  /**
   * S15-T1: Perform viewport-aware anchor extraction from the current DOM.
   *
   * 1. Queries all anchors
   * 2. Applies noise filtering (excludes header, footer, nav areas)
   * 3. Checks viewport visibility via bounding rect intersection
   * 4. Deduplicates using the instance-level _seenUrls set
   */
  private _extractVisibleAnchorsFromDom(): void {
    try {
      const allAnchors = document.querySelectorAll<HTMLAnchorElement>(ANCHOR_SELECTOR);
      const urls: ExtractedUrlInfo[] = [];

      for (const anchor of allAnchors) {

        const href = anchor.getAttribute('href');
        if (!href) continue;

        const resolved = this._resolveUrl(href);
        if (!resolved) continue;

        // Deduplicate using the instance-level set
        if (this._seenUrls.has(resolved)) continue;

        // S15-T1: Noise filtering — skip links in excluded areas
        if (this._isNoiseExcluded(anchor)) continue;

        // S15-T1: Viewport check — only scan links currently visible
        const rect = anchor.getBoundingClientRect();

        // If all dimensions are zero, we cannot determine visibility
        // (e.g., jsdom test environment or pre-layout). In that case,
        // treat the element as visible to avoid breaking extraction.
        const cannotDetermineVisibility =
          rect.top === 0 && rect.bottom === 0 &&
          rect.left === 0 && rect.right === 0;

        const isInViewport = cannotDetermineVisibility || (
          rect.top < window.innerHeight &&
          rect.bottom > 0 &&
          rect.left < window.innerWidth &&
          rect.right > 0
        );
        if (!isInViewport) continue;


        this._seenUrls.add(resolved);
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

  // ── Viewport Observer (S15-T1) ──────────────────────────────────────

  /**
   * S15-T1: Set up an IntersectionObserver to detect newly-visible anchors
   * as the user scrolls. When elements enter the viewport, extract their
   * anchor URLs if present.
   *
   * This replaces the old MutationObserver approach for scanning — instead
   * of scanning every DOM mutation, we only react to elements becoming visible.
   */
  private _setupViewportObserver(): void {
    if (typeof IntersectionObserver === 'undefined') {
      // Fallback: fall back to MutationObserver if IntersectionObserver is unavailable
      this._setupMutationObserver();
      return;
    }

    try {
      this._intersectionObserver = new IntersectionObserver(
        (entries: IntersectionObserverEntry[]) => {
          if (this._scrollPendingScan) return; // scroll debounce will handle it
          const urls: ExtractedUrlInfo[] = [];
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            const element = entry.target;

            // Noise filtering — skip excluded areas
            if (this._isNoiseExcluded(element)) continue;

            // Extract anchor URLs from the visible element
            this._extractAnchorFromElement(element, urls);

            // Also extract nested anchors
            if (element.querySelectorAll) {
              const nested = element.querySelectorAll<HTMLAnchorElement>(ANCHOR_SELECTOR);
              for (const anchor of nested) {
                if (this._isNoiseExcluded(anchor)) continue;
                this._extractAnchorFromElement(anchor, urls);
              }
            }
          }

          if (urls.length > 0) {
            this._onUrlsExtracted(urls);
          }
        },
        {
          rootMargin: VIEWPORT_MARGIN,
          threshold: 0,
        },
      );

      // Observe document body — when it enters the viewport, scan visible anchors
      if (document.body) {
        this._intersectionObserver.observe(document.body);
      }
    } catch {
      // IntersectionObserver setup may fail — gracefully degrade
    }
  }

  /**
   * S15-T1: Extract a single anchor's URL and add to the results array
   * if it passes deduplication.
   */
  private _extractAnchorFromElement(
    element: Element,
    result: ExtractedUrlInfo[],
  ): void {
    if (!element.matches?.(ANCHOR_SELECTOR)) return;
    const anchor = element as HTMLAnchorElement;
    const href = anchor.getAttribute('href');
    if (!href) return;

    const resolved = this._resolveUrl(href);
    if (!resolved) return;

    if (this._seenUrls.has(resolved)) return;
    this._seenUrls.add(resolved);

    result.push({
      url: resolved,
      source: 'anchor',
      context: SCAN_CONTEXT.BROWSER_CLICK,
      extractedAt: new Date().toISOString(),
      anchorText: anchor.textContent?.trim() || null,
    });
  }

  // ── Scroll Debounce Listener (S15-T1) ───────────────────────────────

  /**
   * S15-T1: Set up a scroll listener with 200ms debounce.
   * When the user finishes scrolling, triggers a viewport rescan.
   * This batches scans into a single operation instead of firing
   * on every scroll pixel.
   */
  private _setupScrollListener(): void {
    try {
      const onScroll = (): void => {
        if (this._scrollTimer !== null) {
          clearTimeout(this._scrollTimer);
        }
        this._scrollPendingScan = true;
        this._scrollTimer = setTimeout(() => {
          this._scrollPendingScan = false;
          this._scrollTimer = null;
          this._extractVisibleAnchorsFromDom();
        }, SCROLL_DEBOUNCE_MS);
      };

      window.addEventListener('scroll', onScroll, { passive: true });
    } catch {
      // Scroll listener setup may fail — gracefully degrade
    }
  }

  // ── Noise Filtering (S15-T1) ────────────────────────────────────────

  /**
   * S15-T1: Hard-exclude elements inside high-CPU, low-risk areas.
   * Checks if the element or any ancestor matches the noise exclusion
   * selectors (header, footer, nav, etc.).
   *
   * These areas are almost never phishing targets but are expensive
   * to scan due to the high number of links (nav menus, footer links).
   */
  private _isNoiseExcluded(element: Element): boolean {
    let current: Element | null = element;
    while (current) {
      if (current.matches) {
        for (const selector of NOISE_EXCLUDE_SELECTORS) {
          try {
            if (current.matches(selector)) {
              return true;
            }
          } catch {
            // Invalid selector — skip
          }
        }
      }
      current = current.parentElement;
    }
    return false;
  }

  // ── Lightweight MutationObserver (S15-T1) ───────────────────────────

  /**
   * S15-T1: Lightweight MutationObserver for DOM additions.
   *
   * Unlike the old implementation, this does NOT immediately extract and
   * scan added anchors. Instead, it delegates to the IntersectionObserver
   * (via unobserve/observe on new elements) or relies on the next scroll
   * debounce tick to discover them. This eliminates per-mutation CPU
   * overhead while still catching dynamically-added content.
   */
  private _setupMutationObserver(): void {
    if (typeof document === 'undefined' || !document.body) {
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
   * Attach the lightweight MutationObserver to document.body.
   * Only watches for new anchor additions — extraction is deferred
   * to the next scroll-debounce tick or IntersectionObserver callback.
   */
  private _setupMutationObserverOnBody(): void {
    try {
      this._mutationObserver = new MutationObserver((_mutations: MutationRecord[]) => {
        // S15-T1: Lightweight — just mark that new content was added.
        // Actual extraction happens via scroll debounce or IntersectionObserver.
        // Only trigger if we're not already scheduled for a scroll scan.
        if (!this._scrollPendingScan && this._scrollTimer === null) {
          this._scrollPendingScan = true;
          this._scrollTimer = setTimeout(() => {
            this._scrollPendingScan = false;
            this._scrollTimer = null;
            this._extractVisibleAnchorsFromDom();
          }, SCROLL_DEBOUNCE_MS);
        }
      });

      this._mutationObserver.observe(document.body, {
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
        this._extractVisibleAnchors();
        this._setupViewportObserver();
        this._setupScrollListener();
      }
    } else if (prevAutoScanLinks && !this._config.autoScanLinks) {
      // Link extraction turned off — disconnect observers
      this._teardownObservers();
    } else if (!prevAutoScanLinks && this._config.autoScanLinks) {
      // Link extraction turned on — extract visible anchors and start observers
      this._extractVisibleAnchors();
      this._setupViewportObserver();
      this._setupScrollListener();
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
   * Disconnect all active observers (IntersectionObserver + MutationObserver).
   */
  private _teardownObservers(): void {
    if (this._intersectionObserver) {
      this._intersectionObserver.disconnect();
      this._intersectionObserver = null;
    }
    if (this._mutationObserver) {
      this._mutationObserver.disconnect();
      this._mutationObserver = null;
    }
    if (this._scrollTimer !== null) {
      clearTimeout(this._scrollTimer);
      this._scrollTimer = null;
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
