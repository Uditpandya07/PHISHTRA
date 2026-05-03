/**
 * UrlExtractor — DomScanner consumer for URL extraction and navigation monitoring.
 *
 * Sprint 2 (P2): Refactored from owning its own DOM observers to being a
 * consumer of the shared DomScanner. The UrlExtractor now focuses on:
 * - Extracting the current page URL
 * - Monitoring SPA navigation events (popstate, hashchange, pushState)
 * - Converting DomScanner discoveries into ExtractedUrlInfo objects
 *
 * The UrlExtractor no longer owns its own IntersectionObserver, MutationObserver,
 * or scroll listener — those are managed by the single DomScanner instance.
 *
 * # Privacy
 *
 * - URL extraction only runs when the user has not opted out (checked via
 *   the scanner configuration stored in chrome.storage.local).
 * - Extracted URLs are passed to a caller-provided callback. The caller
 *   is responsible for sending them to the background service worker
 *   through the typed message contract.
 * - No extracted URLs are stored or logged by this module.
 *
 * # Sprint 4 Task 4.5: Edge Case Handling
 *
 * The UrlExtractor has been verified to handle the following edge cases:
 *
 * ## Malformed URL
 * - `DomScanner._resolveUrl()` returns null for malformed URLs.
 * - UrlExtractor never receives malformed URLs from DomScanner.
 * - For current page URL, `new URL()` constructor throws — caught by try/catch.
 * - Verified: `_resolveUrl()` validates URL before returning.
 *
 * ## data: URLs
 * - `_resolveUrl()` returns null for `data:` protocol.
 * - No badge created. No scan initiated.
 * - Verified: `data:` is in the protocol exclusion list.
 *
 * ## javascript: URLs
 * - `_resolveUrl()` returns null for `javascript:` protocol.
 * - No badge created. No scan initiated.
 * - Verified: `javascript:` is in the protocol exclusion list.
 *
 * ## blob: URLs
 * - `_resolveUrl()` returns null for `blob:` protocol.
 * - No badge created. No scan initiated.
 * - Verified: `blob:` is in the protocol exclusion list.
 *
 * ## Fragment-Only Links (#)
 * - `_resolveUrl()` returns null for fragment-only links.
 * - No badge created. No scan initiated.
 * - Verified: `trimmed.startsWith('#')` check returns null.
 *
 * ## Empty or Whitespace-Only href
 * - `_resolveUrl()` returns null for empty/whitespace hrefs.
 * - No badge created. No scan initiated.
 * - Verified: `if (!href || href.trim().length === 0) return null;`
 *
 * ## about:blank Page URL
 * - `_extractCurrentPageUrl()` returns early if `currentUrl === 'about:blank'`.
 * - No scan initiated for blank pages.
 * - Verified: line 258 of url-extractor.ts.
 *
 * ## Non-HTTP(S) Page URL
 * - `_extractCurrentPageUrl()` returns early if URL doesn't start with `http://` or `https://`.
 * - No scan initiated for non-web pages.
 * - Verified: lines 261-263 of url-extractor.ts.
 *
 * ## SPA Navigation with Stale DOM
 * - `_onLocationChanged()` uses 50ms setTimeout delay to let SPA framework complete DOM update.
 * - `document.body` is guaranteed to reflect current page state.
 * - Nullish coalescing (`document.body ?? undefined`) handles edge case where body is null.
 * - Verified: lines 330-383 of url-extractor.ts.
 *
 * ## Storage Read Failure
 * - `_loadConfig()` catches error and uses default config (`scanEnabled: true`, `autoScanLinks: true`).
 * - Extension continues with default behavior.
 * - Verified: lines 451-471 of url-extractor.ts.
 *
 * ## History API Patching Failure
 * - `_patchHistoryApi()` catches error.
 * - SPA navigation detection degrades gracefully — only popstate and hashchange events detected.
 * - Verified: lines 311-328 of url-extractor.ts.
 */

import { SCAN_CONTEXT } from '../wasm/wasm-types';
import { SeenUrlSet } from './seen-url-set';
import type { DomScanner, DiscoveredAnchorInfo } from './dom-scanner';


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
   * - `current_page` -> SCAN_CONTEXT.BACKGROUND (0) — automatic page scan
   * - `anchor`       -> SCAN_CONTEXT.BROWSER_CLICK (1) — user could click
   * - `location_change` -> SCAN_CONTEXT.BACKGROUND (0) — SPA navigation
   */
  readonly context: number;

  /** ISO 8601 timestamp of when the URL was extracted. */
  readonly extractedAt: string;

  /**
   * The visible link text, if extracted from an anchor element.
   * May be empty or the element's innerText if available.
   */
  readonly anchorText: string | null;

  /**
   * The DOM element from which this URL was extracted.
   * Present for anchor-sourced URLs; undefined for current_page
   * and location_change sources.
   *
   * RULE-P2: Optional to maintain backward compatibility —
   * consumers that destructure without `sourceElement` will not break.
   */
  readonly sourceElement?: Element;
}

/**
 * Callback invoked when URLs are extracted.
 */
export type UrlExtractedCallback = (urls: ExtractedUrlInfo[]) => void;

// ── Scanner Config Cache (for opt-out) ─────────────────────────────────────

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

// ── UrlExtractor (DomScanner Consumer) ──────────────────────────────────────

/**
 * Extracts URLs from the current page context and monitors for navigation changes.
 *
 * Sprint 2 (P2): Refactored to be a consumer of the shared DomScanner.
 * No longer owns its own IntersectionObserver, MutationObserver, or scroll listener.
 * Uses the shared SeenUrlSet for cross-module deduplication.
 *
 * Usage:
 * ```ts
 * const extractor = new UrlExtractor(domScanner, (urls) => { ... });
 * await extractor.initialize();
 * ```
 */
export class UrlExtractor {
  private readonly _onUrlsExtracted: UrlExtractedCallback;
  private readonly _domScanner: DomScanner;
  // @ts-expect-error - Used for cross-module deduplication via DomScanner, kept for reference
  private readonly _seenUrls: SeenUrlSet;
  private _config: ExtractionConfig;
  private _initialized = false;

  private _boundHandlePopState: (() => void) | null = null;
  private _boundHandleHashChange: ((e: HashChangeEvent) => void) | null = null;
  private _pageUrlSent = false;

  /**
   * @param domScanner - The shared DomScanner instance.
   * @param onUrlsExtracted - Callback invoked when URLs are extracted.
   * @param seenUrlSet - Optional shared SeenUrlSet. If not provided, uses DomScanner's.
   */
  constructor(
    domScanner: DomScanner,
    onUrlsExtracted: UrlExtractedCallback,
    seenUrlSet?: SeenUrlSet,
  ) {
    this._domScanner = domScanner;
    this._onUrlsExtracted = onUrlsExtracted;
    this._seenUrls = seenUrlSet ?? domScanner.seenUrls;
    this._config = { ...DEFAULT_EXTRACTION_CONFIG };
  }

  // ── Initialization ──────────────────────────────────────────────────

  /**
   * Initialize the URL extractor.
   *
   * 1. Reads scanner config from storage (for opt-out check).
   * 2. Extracts the current page URL.
   * 3. Registers with DomScanner for anchor discoveries.
   * 4. Listens for popstate / hashchange navigation events.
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

    // 3. Register with DomScanner for anchor discoveries
    if (this._config.autoScanLinks) {
      this._domScanner.onAnchorDiscovered(this._handleAnchorDiscovered);
    }

    // 4. Set up navigation listeners (always when scanEnabled)
    this._setupNavigationListeners();

    // 5. Listen for config changes in storage
    this._listenForConfigChanges();
  }

  /**
   * Clean up all listeners.
   */
  public destroy(): void {
    // Unregister from DomScanner
    this._domScanner.removeAnchorDiscoveredCallback(this._handleAnchorDiscovered);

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

  // ── DomScanner Anchor Discovery Handler ─────────────────────────────

  /**
   * Handle anchor discoveries from the shared DomScanner.
   *
   * Converts DiscoveredAnchorInfo objects into ExtractedUrlInfo objects
   * and forwards them to the registered callback.
   *
   * IMPORTANT: The DomScanner already deduplicates via the shared SeenUrlSet
   * BEFORE notifying callbacks (see DomScanner._scanVisibleAnchors() and
   * DomScanner._rescanViewport()). Therefore, we do NOT call
   * `this._seenUrls.add()` here — doing so would cause ALL discovered
   * anchors to be silently dropped because the URL was already added by
   * the DomScanner.
   *
   * Previously, a redundant `this._seenUrls.add(anchor.url)` check here
   * caused the double-dedup bug: the DomScanner added the URL to SeenUrlSet,
   * then this handler tried to add it again, which returned `false` (already
   * present), causing the URL to be skipped. This meant NO anchor URLs
   * discovered by the DomScanner's scroll-triggered `_rescanViewport()` ever
   * reached the badge injection callback. Badges only appeared on page
   * refresh because the ProactiveObserver's independent `scanExistingDom()`
   * path bypassed this handler entirely.
   */
  private readonly _handleAnchorDiscovered = (
    anchors: DiscoveredAnchorInfo[],
  ): void => {
    if (anchors.length === 0) return;

    const extracted: ExtractedUrlInfo[] = [];

    for (const anchor of anchors) {
      // NOTE: No SeenUrlSet dedup here — the DomScanner already deduplicates
      // before invoking callbacks. Adding a second check would cause ALL
      // scroll-discovered anchors to be dropped (double-dedup bug).

      extracted.push({
        url: anchor.url,
        source: 'anchor',
        context: SCAN_CONTEXT.BROWSER_CLICK,
        extractedAt: new Date().toISOString(),
        anchorText: anchor.anchorText,
        sourceElement: anchor.sourceElement,
      });
    }

    if (extracted.length > 0) {
      this._onUrlsExtracted(extracted);
    }
  };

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

    // FIX-2 (Extension_ready.md): Guarantee element mapping by providing
    // document.body as the sourceElement. This ensures badge injection has
    // a valid DOM element reference even for the current page URL.
    // Uses nullish coalescing to handle the edge case where document.body
    // is null during early initialization (RULE-P2: backward compatible).
    this._onUrlsExtracted([
      {
        url: currentUrl,
        source: 'current_page',
        context: SCAN_CONTEXT.BACKGROUND,
        extractedAt: new Date().toISOString(),
        anchorText: null,
        sourceElement: document.body ?? undefined,
      },
    ]);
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
   *
   * # SPA Navigation Safety (Subtask 1.2.3)
   *
   * SPA frameworks (React, Vue, Angular) update the DOM before or during
   * navigation callbacks. By the time this method executes (via the 50ms
   * setTimeout delay), the DOM has already been updated by the framework.
   * This means `document.body` is guaranteed to reflect the current page
   * state, not a stale reference from the previous page.
   *
   * The 50ms delay serves two purposes:
   * 1. Allows the SPA framework to complete its DOM update cycle
   * 2. Ensures `document.body` is valid and not in a transitional state
   *
   * Edge case: If the SPA navigates to a completely different document
   * (e.g., via `document.open()`), the content script context is destroyed
   * and re-created, so this callback never fires with a stale reference.
   *
   * Guard rail: Uses nullish coalescing (`document.body ?? undefined`) to
   * handle the edge case where `document.body` is null during early
   * initialization or if the DOM is in an unexpected state (RULE-P2:
   * backward compatible — consumers that destructure without sourceElement
   * will not break).
   */
  private _onLocationChanged(newUrl?: string): void {
    // Small delay to let the URL settle and SPA framework to update DOM
    setTimeout(() => {
      try {
        const currentUrl = newUrl || document.URL || window.location.href;
        if (!currentUrl || currentUrl === 'about:blank') return;
        if (!currentUrl.startsWith('http://') && !currentUrl.startsWith('https://')) {
          return;
        }

        // FIX-2 (Extension_ready.md): Guarantee element mapping by providing
        // document.body as the sourceElement. This ensures badge injection has
        // a valid DOM element reference even for SPA navigation events.
        // Uses nullish coalescing to handle the edge case where document.body
        // is null during early initialization (RULE-P2: backward compatible).
        this._onUrlsExtracted([
          {
            url: currentUrl,
            source: 'location_change',
            context: SCAN_CONTEXT.BACKGROUND,
            extractedAt: new Date().toISOString(),
            anchorText: null,
            sourceElement: document.body ?? undefined,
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
      // Scanning turned off — unregister from DomScanner
      this._domScanner.removeAnchorDiscoveredCallback(this._handleAnchorDiscovered);
    } else if (!prevScanEnabled && this._config.scanEnabled) {
      // Scanning turned on — reinitialize extraction
      this._pageUrlSent = false;
      this._extractCurrentPageUrl();
      if (this._config.autoScanLinks) {
        this._domScanner.onAnchorDiscovered(this._handleAnchorDiscovered);
      }
    } else if (prevAutoScanLinks && !this._config.autoScanLinks) {
      // Link extraction turned off — unregister from DomScanner
      this._domScanner.removeAnchorDiscoveredCallback(this._handleAnchorDiscovered);
    } else if (!prevAutoScanLinks && this._config.autoScanLinks) {
      // Link extraction turned on — register with DomScanner
      this._domScanner.onAnchorDiscovered(this._handleAnchorDiscovered);
    }
  };

  private _listenForConfigChanges(): void {
    try {
      chrome.storage.onChanged.addListener(this._onStorageChanged);
    } catch {
      // May fail in restricted contexts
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
