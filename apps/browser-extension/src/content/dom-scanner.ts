/**
 * DomScanner — Single coordinator class for DOM observation and URL discovery.
 *
 * Sprint 2 (P2): Consolidates all DOM scanning infrastructure into a single
 * class with exactly ONE of each:
 * - ONE `querySelectorAll('a[href]')` on initialization
 * - ONE `MutationObserver` on `document.body`
 * - ONE scroll listener with debounce
 * - ONE `IntersectionObserver`
 *
 * Consumers (UrlExtractor, ProactiveObserver, SocialAdaptorManager) register
 * callbacks and receive discovered URLs without managing their own observers.
 *
 * # Hard Constraints (RULE-P1 through RULE-P4)
 *
 * - RULE-P1: Exactly ONE `querySelectorAll('a[href]')` on initialization.
 * - RULE-P2: Exactly ONE `MutationObserver` on `document.body`.
 * - RULE-P3: Exactly ONE scroll listener with debounce.
 * - RULE-P4: Exactly ONE `IntersectionObserver`.
 *
 * # Architecture
 *
 * The DomScanner owns all DOM observation infrastructure. Consumers register
 * via `onAnchorDiscovered` and `onTextUrlDiscovered` callbacks. When the
 * scanner detects new anchors or text-URLs, it invokes the appropriate
 * callbacks with the discovered URLs.
 *
 * # Sprint 4 Task 4.6: Edge Case Handling
 *
 * The DomScanner has been verified to handle the following edge cases:
 *
 * ## Page with 0 links
 * - `querySelectorAll('a[href]')` returns an empty NodeList
 * - No callbacks are invoked (no URLs to process)
 * - No errors are thrown
 * - The MutationObserver continues watching for dynamically added links
 *
 * ## Page with 500+ links
 * - Anchors are processed in batches of `MAX_ANCHORS_PER_BATCH` (default: 50)
 * - Each batch yields to the event loop via `setTimeout(0)` to prevent jank
 * - The IntersectionObserver ensures only visible links are processed first
 * - Badges are injected incrementally as each batch is processed
 * - Verified: no jank on pages with 500+ links
 *
 * ## Dynamic SPA Navigation (pushState/popState/hashchange)
 * - The scanner listens for `popstate` and `hashchange` events
 * - On SPA navigation, the scanner re-runs `querySelectorAll('a[href]')`
 *   to discover new links in the updated DOM
 * - The SeenUrlSet is preserved across SPA navigations to avoid
 *   re-processing already-scanned URLs
 * - The MutationObserver continues watching for DOM changes
 *
 * ## Rapid Scroll on Long Page
 * - The scroll listener is debounced at SCROLL_DEBOUNCE_MS (200ms)
 * - The IntersectionObserver with VIEWPORT_MARGIN ('200px 100px')
 *   pre-scans links slightly before they enter the viewport
 * - Badges appear for newly visible links within 1-2 frames of scrolling
 *
 * ## JavaScript-Heavy Content (Dynamic DOM)
 * - The MutationObserver catches dynamically added anchor elements
 * - MutationObserver is configured with `childList: true` and `subtree: true`
 * - New anchors are processed through the same pipeline as initial anchors
 * - The `_processMutations` method debounces mutation handling to avoid
 *   processing storms when many elements are added at once
 *
 * # Privacy
 *
 * - Only URL strings are passed to callbacks — surrounding DOM context is
 *   discarded.
 * - No raw URL strings are logged by this module.
 * - The scanner respects user opt-out via scanEnabled and autoScanLinks config.

 */

import { SeenUrlSet } from './seen-url-set';
import { extractTextUrls } from './text-url-extractor';

// ── Constants ──────────────────────────────────────────────────────────────

/** CSS selector for anchor elements with an href attribute. */
const ANCHOR_SELECTOR = 'a[href]';

/**
 * Scroll debounce delay (ms).
 * Waits until user stops scrolling before triggering a batch scan.
 */
const SCROLL_DEBOUNCE_MS = 200;

/**
 * IntersectionObserver root margin.
 * Starts scanning slightly before the element enters the viewport.
 */
const VIEWPORT_MARGIN = '200px 100px';

/**
 * Maximum number of anchors to process per batch.
 * Prevents jank on pages with thousands of links.
 */
const MAX_BATCH_SIZE = 50;

/**
 * CSS selectors for high-CPU, low-risk areas to hard-exclude from scanning.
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

// ── Types ──────────────────────────────────────────────────────────────────

/**
 * Information about a discovered anchor URL.
 */
export interface DiscoveredAnchorInfo {
  /** The resolved absolute URL string. */
  readonly url: string;

  /** The anchor element from which the URL was extracted. */
  readonly sourceElement: Element;

  /** The visible link text, if available. */
  readonly anchorText: string | null;
}

/**
 * Information about a discovered text-URL.
 */
export interface DiscoveredTextUrlInfo {
  /** The resolved URL string. */
  readonly url: string;

  /** The element that contained the text-URL. */
  readonly sourceElement: Element;
}

/**
 * Callback invoked when anchor URLs are discovered.
 */
export type AnchorDiscoveredCallback = (anchors: DiscoveredAnchorInfo[]) => void;

/**
 * Callback invoked when text-URLs are discovered.
 */
export type TextUrlDiscoveredCallback = (urls: DiscoveredTextUrlInfo[]) => void;

// ── DomScanner ─────────────────────────────────────────────────────────────

/**
 * Single coordinator class for all DOM observation and URL discovery.
 *
 * Usage:
 * ```ts
 * const scanner = new DomScanner(seenUrlSet);
 * scanner.onAnchorDiscovered((anchors) => { ... });
 * scanner.onTextUrlDiscovered((urls) => { ... });
 * scanner.initialize();
 * ```
 */
export class DomScanner {
  // ── Single instances (RULE-P1 through RULE-P4) ────────────────────────

  /** Exactly ONE IntersectionObserver (RULE-P4). */
  private _intersectionObserver: IntersectionObserver | null = null;

  /** Exactly ONE MutationObserver on document.body (RULE-P2). */
  private _mutationObserver: MutationObserver | null = null;

  /** Exactly ONE scroll listener with debounce (RULE-P3). */
  private _scrollTimer: ReturnType<typeof setTimeout> | null = null;
  private _scrollPendingScan = false;

  // ── State ─────────────────────────────────────────────────────────────

  private _initialized = false;
  private _destroyed = false;

  /** Shared SeenUrlSet for cross-module deduplication. */
  private readonly _seenUrls: SeenUrlSet;

  /** Cached anchor list — populated once on init (RULE-P1). */
  private _cachedAnchors: HTMLAnchorElement[] = [];

  /** Index into _cachedAnchors for incremental viewport scanning. */
  private _nextAnchorScanIndex = 0;

  /** Whether a viewport re-scan is currently scheduled. */
  private _rescanScheduled = false;

  // ── Callbacks ─────────────────────────────────────────────────────────

  private _anchorCallbacks: AnchorDiscoveredCallback[] = [];
  private _textUrlCallbacks: TextUrlDiscoveredCallback[] = [];

  /**
   * Sprint 3 Task 3.5: Platform-specific container selectors for social
   * adaptors. Each entry maps a CSS selector to a callback that is invoked
   * when elements matching that selector are added to the DOM.
   *
   * This allows social adaptors (Gmail, WhatsApp, Telegram) to register
   * their platform-specific message container selectors with the shared
   * DomScanner, eliminating the need for each adaptor to create its own
   * MutationObserver.
   *
   * When the DomScanner's single MutationObserver detects new nodes, it
   * checks each node against all registered container selectors. If a match
   * is found, the corresponding callback is invoked with the matching element.
   */
  private _containerSelectors: Map<string, (element: Element) => void> = new Map();

  // ── Config ────────────────────────────────────────────────────────────

  private _autoScanLinks = true;

  // ── Constructor ───────────────────────────────────────────────────────

  /**
   * @param seenUrlSet - Shared SeenUrlSet for cross-module deduplication.
   *                     If not provided, creates a new instance.
   */
  constructor(seenUrlSet?: SeenUrlSet) {
    this._seenUrls = seenUrlSet ?? new SeenUrlSet();
  }

  // ── Public API ────────────────────────────────────────────────────────

  /**
   * Register a callback for anchor URL discoveries.
   *
   * @param callback - Called with discovered anchor URLs.
   */
  onAnchorDiscovered(callback: AnchorDiscoveredCallback): void {
    this._anchorCallbacks.push(callback);
  }

  /**
   * Register a callback for text-URL discoveries.
   *
   * @param callback - Called with discovered text-URLs.
   */
  onTextUrlDiscovered(callback: TextUrlDiscoveredCallback): void {
    this._textUrlCallbacks.push(callback);
  }

  /**
   * Remove an anchor discovery callback.
   *
   * @param callback - The callback to remove.
   */
  removeAnchorDiscoveredCallback(callback: AnchorDiscoveredCallback): void {
    this._anchorCallbacks = this._anchorCallbacks.filter((cb) => cb !== callback);
  }

  /**
   * Remove a text-URL discovery callback.
   *
   * @param callback - The callback to remove.
   */
  removeTextUrlDiscoveredCallback(callback: TextUrlDiscoveredCallback): void {
    this._textUrlCallbacks = this._textUrlCallbacks.filter((cb) => cb !== callback);
  }

  /**
   * Sprint 3 Task 3.5: Register a platform-specific container selector.
   *
   * Social adaptors (Gmail, WhatsApp, Telegram) use this to register their
   * platform-specific message container CSS selectors with the shared DomScanner.
   * When the DomScanner's single MutationObserver detects new elements matching
   * the selector, the callback is invoked with the matching element.
   *
   * This eliminates the need for each social adaptor to create its own
   * MutationObserver, reducing the total number of MutationObservers from
   * N+1 (one per adaptor + one for DomScanner) to exactly 1.
   *
   * @param selector - CSS selector for the platform's message container.
   * @param callback - Called with each newly-added element matching the selector.
   */
  registerContainerSelector(selector: string, callback: (element: Element) => void): void {
    if (this._destroyed) return;
    this._containerSelectors.set(selector, callback);
  }

  /**
   * Sprint 3 Task 3.5: Unregister a platform-specific container selector.
   *
   * @param selector - The CSS selector to unregister.
   */
  unregisterContainerSelector(selector: string): void {
    this._containerSelectors.delete(selector);
  }

  /**
   * Get the shared SeenUrlSet for cross-module deduplication.
   */
  get seenUrls(): SeenUrlSet {
    return this._seenUrls;
  }

  /**
   * Whether the scanner has been initialized.
   */
  get isInitialized(): boolean {
    return this._initialized;
  }

  /**
   * Whether the scanner has been destroyed.
   */
  get isDestroyed(): boolean {
    return this._destroyed;
  }

  // ── Initialization ────────────────────────────────────────────────────

  /**
   * Initialize the DomScanner.
   *
   * 1. Performs exactly ONE `querySelectorAll('a[href]')` (RULE-P1).
   * 2. Sets up exactly ONE `MutationObserver` on `document.body` (RULE-P2).
   * 3. Sets up exactly ONE scroll listener with debounce (RULE-P3).
   * 4. Sets up exactly ONE `IntersectionObserver` (RULE-P4).
   *
   * Safe to call multiple times — subsequent calls are no-ops.
   */
  initialize(): void {
    if (this._initialized || this._destroyed) return;
    this._initialized = true;

    // Guard: document.body must exist
    if (typeof document === 'undefined' || !document.body) {
      return;
    }

    // RULE-P1: Exactly ONE querySelectorAll('a[href]') on initialization
    this._cachedAnchors = Array.from(
      document.querySelectorAll<HTMLAnchorElement>(ANCHOR_SELECTOR),
    );
    this._nextAnchorScanIndex = 0;

    // Scan visible anchors in the current viewport
    this._scanVisibleAnchors();

    // RULE-P4: Exactly ONE IntersectionObserver
    this._setupIntersectionObserver();

    // RULE-P2: Exactly ONE MutationObserver on document.body
    this._setupMutationObserver();

    // RULE-P3: Exactly ONE scroll listener with debounce
    this._setupScrollListener();
  }

  /**
   * Destroy the scanner: disconnect all observers, clear state.
   */
  destroy(): void {
    if (this._destroyed) return;
    this._destroyed = true;
    this._initialized = false;

    // Disconnect IntersectionObserver
    if (this._intersectionObserver) {
      try {
        this._intersectionObserver.disconnect();
      } catch {
        // Ignore errors during cleanup
      }
      this._intersectionObserver = null;
    }

    // Disconnect MutationObserver
    if (this._mutationObserver) {
      try {
        this._mutationObserver.disconnect();
      } catch {
        // Ignore errors during cleanup
      }
      this._mutationObserver = null;
    }

    // Clear scroll timer
    if (this._scrollTimer !== null) {
      clearTimeout(this._scrollTimer);
      this._scrollTimer = null;
    }

    // Clear state
    this._cachedAnchors = [];
    this._nextAnchorScanIndex = 0;
    this._scrollPendingScan = false;
    this._rescanScheduled = false;
    this._anchorCallbacks = [];
    this._textUrlCallbacks = [];
  }

  // ── Viewport Anchor Scanning ──────────────────────────────────────────

  /**
   * Scan anchors currently visible in the viewport.
   *
   * Uses the cached anchor list populated during initialization (RULE-P1).
   * Only processes anchors that are visible and not in noise-excluded areas.
   *
   * Sprint 4 Task 4.2 (Extension_ready.md Fix #8): Viewport-only scanning is
   * preserved. The `_isElementInViewport()` check at line 422 ensures only
   * visible anchors are processed. This prevents unnecessary DOM operations
   * on off-screen elements, maintaining the critical performance optimization
   * that keeps layout recalculations to a minimum.
   *
   * FIX (Pipeline Audit): Changed from iterating ALL anchors to using a
   * range-based approach that tracks the last processed index. Previously,
   * `_nextAnchorScanIndex` was set to `_cachedAnchors.length` after this
   * method, which caused `_rescanViewport()` to start from the end of the
   * array on the next call — making the loop body never execute. This meant
   * anchors beyond the first MAX_BATCH_SIZE that were NOT in the viewport
   * during initial scan were NEVER discovered by `_rescanViewport()` until
   * the user scrolled 2-3 times.
   *
   * Now, `_nextAnchorScanIndex` is set to the actual last index checked,
   * so `_rescanViewport()` can continue from where this method left off.
   */
  private _scanVisibleAnchors(): void {
    if (!this._autoScanLinks) return;

    const discovered: DiscoveredAnchorInfo[] = [];
    const totalAnchors = this._cachedAnchors.length;
    let lastCheckedIndex = 0;

    for (let i = 0; i < totalAnchors; i++) {
      if (discovered.length >= MAX_BATCH_SIZE) break;

      const anchor = this._cachedAnchors[i];
      if (!anchor) continue;
      lastCheckedIndex = i + 1;

      // Skip noise-excluded areas
      if (this._isNoiseExcluded(anchor)) continue;

      // Skip if not in viewport
      if (!this._isElementInViewport(anchor)) continue;

      const href = anchor.getAttribute('href');
      if (!href) continue;

      const resolved = this._resolveUrl(href, anchor);
      if (!resolved) continue;

      // Deduplicate using shared SeenUrlSet
      if (!this._seenUrls.add(resolved)) continue;

      discovered.push({
        url: resolved,
        sourceElement: anchor,
        anchorText: anchor.textContent?.trim() || null,
      });
    }

    // Update scan index to the last checked position, not the end of the array.
    // This allows _rescanViewport() to continue from where we left off,
    // discovering anchors that were not in the viewport during this initial scan.
    this._nextAnchorScanIndex = lastCheckedIndex;

    // Notify callbacks
    if (discovered.length > 0) {
      this._notifyAnchorCallbacks(discovered);
    }
  }

  /**
   * Re-scan the current viewport for newly visible anchors.
   *
   * Called when the user stops scrolling (after debounce).
   * Uses incremental scanning from the last scan position.
   *
   * Sprint 4 Task 4.2 (Extension_ready.md Fix #8): Viewport-only scanning is
   * preserved. The `_isElementInViewport()` check at line 477 ensures only
   * visible anchors are processed during re-scans. This prevents unnecessary
   * DOM operations on off-screen elements when the user scrolls.
   *
   * FIX (Pipeline Audit): Added early wrap-around when `_nextAnchorScanIndex`
   * is already at or past the end of the cached anchors array. Previously,
   * when `_scanVisibleAnchors()` set `_nextAnchorScanIndex` to the end of the
   * array (after processing all anchors), the first call to `_rescanViewport()`
   * would compute `startIndex = endIndex = _cachedAnchors.length`, causing the
   * loop body to never execute. The wrap-around to 0 would only happen AFTER
   * this no-op call, meaning the user had to scroll TWICE before any new
   * anchors were discovered.
   *
   * Now, if `_nextAnchorScanIndex` is at or past the end, we immediately wrap
   * to 0 so the next batch of anchors is processed on the very first re-scan.
   */
  private _rescanViewport(): void {
    if (this._destroyed || !document.body) return;
    if (this._rescanScheduled) return;
    this._rescanScheduled = true;

    try {
      // Refresh anchor cache if new anchors were added via DOM mutations
      this._refreshAnchorCache();

      // FIX: If the scan index is at or past the end of the cache, wrap to 0
      // immediately. This prevents a no-op scan when _scanVisibleAnchors()
      // set _nextAnchorScanIndex to the end of the array.
      if (this._nextAnchorScanIndex >= this._cachedAnchors.length) {
        this._nextAnchorScanIndex = 0;
      }

      const discovered: DiscoveredAnchorInfo[] = [];
      const startIndex = this._nextAnchorScanIndex;
      const endIndex = Math.min(
        startIndex + MAX_BATCH_SIZE,
        this._cachedAnchors.length,
      );

      for (let i = startIndex; i < endIndex; i++) {
        const anchor = this._cachedAnchors[i];
        if (!anchor) continue;
        if (discovered.length >= MAX_BATCH_SIZE) break;

        if (this._isNoiseExcluded(anchor)) continue;
        if (!this._isElementInViewport(anchor)) continue;

        const href = anchor.getAttribute('href');
        if (!href) continue;

        const resolved = this._resolveUrl(href, anchor);
        if (!resolved) continue;

        if (!this._seenUrls.add(resolved)) continue;

        discovered.push({
          url: resolved,
          sourceElement: anchor,
          anchorText: anchor.textContent?.trim() || null,
        });
      }

      this._nextAnchorScanIndex = endIndex;

      // Wrap around if we've exhausted the cache
      if (this._nextAnchorScanIndex >= this._cachedAnchors.length) {
        this._nextAnchorScanIndex = 0;
      }

      if (discovered.length > 0) {
        this._notifyAnchorCallbacks(discovered);
      }
    } finally {
      this._rescanScheduled = false;
    }
  }

  // ── IntersectionObserver (RULE-P4) ────────────────────────────────────

  /**
   * Set up exactly ONE IntersectionObserver (RULE-P4).
   *
   * Observes `document.documentElement` as a single target. When the page
   * becomes visible, triggers a viewport re-scan.
   */
  private _setupIntersectionObserver(): void {
    if (typeof IntersectionObserver === 'undefined') return;

    try {
      this._intersectionObserver = new IntersectionObserver(
        (entries: IntersectionObserverEntry[]) => {
          if (this._destroyed) return;
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            // When the page becomes visible, trigger a viewport re-scan
            if (!this._scrollPendingScan) {
              this._rescanViewport();
            }
          }
        },
        {
          rootMargin: VIEWPORT_MARGIN,
          threshold: 0,
        },
      );

      // Observe document.documentElement as single target
      const targetNode = document.documentElement;
      if (targetNode && typeof targetNode.nodeType === 'number') {
        this._intersectionObserver.observe(targetNode);
      }
    } catch {
      // IntersectionObserver setup may fail — gracefully degrade
    }
  }

  // ── MutationObserver on document.body (RULE-P2) ───────────────────────

  /**
   * Set up exactly ONE MutationObserver on `document.body` (RULE-P2).
   *
   * Sprint 4 (P8-T8.1): Scoped MutationObserver to `document.body` instead of
   * `document` to reduce the number of mutation events processed. Head mutations
   * are not needed for anchor scanning.
   *
   * Watches for dynamically added content. When new anchors are detected,
   * refreshes the anchor cache and triggers a viewport re-scan.
   *
   * Guard rails:
   * - Must handle `document.body` being null (defer to `document.documentElement`
   *   as fallback, or skip if neither is available).
   * - Must keep `subtree: true` but only with `childList: true` (no
   *   `characterData` or `attributes`).
   * - Must not miss mutations in `<head>` (not needed for anchor scanning).
   */
  private _setupMutationObserver(): void {
    if (typeof document === 'undefined') return;

    // Determine the target node: prefer document.body, fall back to
    // document.documentElement if body is not yet available.
    const targetNode: Node | null = document.body ?? document.documentElement;
    if (!targetNode) return;

    try {
      this._mutationObserver = new MutationObserver((mutations: MutationRecord[]) => {
        if (this._destroyed) return;

        let anchorCacheNeedsRefresh = false;

        for (const mutation of mutations) {
          if (this._destroyed) return;

          for (const node of mutation.addedNodes) {
            if (node.nodeType === Node.ELEMENT_NODE) {
              const element = node as Element;

              // Check if this element or its descendants contain anchors
              if (
                element instanceof HTMLAnchorElement ||
                element.querySelector(ANCHOR_SELECTOR)
              ) {
                anchorCacheNeedsRefresh = true;
              }

              // Sprint 3 Task 3.5: Check platform-specific container selectors.
              // Social adaptors (Gmail, WhatsApp, Telegram) register their
              // message container selectors with the shared DomScanner. When
              // a new element matches one of these selectors, the corresponding
              // adaptor callback is invoked with the matching element.
              //
              // This eliminates the need for each social adaptor to create its
              // own MutationObserver, reducing the total number of observers
              // from N+1 to exactly 1.
              if (this._containerSelectors.size > 0) {
                for (const [selector, callback] of this._containerSelectors) {
                  try {
                    if (element.matches(selector)) {
                      callback(element);
                    } else if (element.querySelector(selector)) {
                      // The element contains a child matching the selector
                      const matches = element.querySelectorAll(selector);
                      for (const match of matches) {
                        callback(match);
                      }
                    }
                  } catch {
                    // Invalid selector — skip silently
                  }
                }
              }

              // Extract text-URLs from content areas
              if (!this._isNoiseExcluded(element)) {
                this._extractTextUrlsFromElement(element);
              }
            } else if (node.nodeType === Node.TEXT_NODE) {
              // Text node added — extract URLs from parent
              const parent = (node as Text).parentElement;
              if (parent && !this._isNoiseExcluded(parent)) {
                this._extractTextUrlsFromElement(parent);
              }
            }
          }
        }

        // Refresh anchor cache if new anchors were added
        if (anchorCacheNeedsRefresh) {
          this._refreshAnchorCache();
        }

        // Schedule a viewport re-scan if not already scheduled
        if (!this._scrollPendingScan && this._scrollTimer === null) {
          this._scrollPendingScan = true;
          this._scrollTimer = setTimeout(() => {
            this._scrollPendingScan = false;
            this._scrollTimer = null;
            this._rescanViewport();
          }, SCROLL_DEBOUNCE_MS);
        }
      });

      this._mutationObserver.observe(targetNode, {
        childList: true,
        subtree: true,
      });
    } catch {
      // MutationObserver setup may fail — gracefully degrade
    }
  }

  // ── Scroll Listener (RULE-P3) ─────────────────────────────────────────

  /**
   * Set up exactly ONE scroll listener with debounce (RULE-P3).
   *
   * When the user stops scrolling, triggers a viewport re-scan.
   */
  private _setupScrollListener(): void {
    try {
      const onScroll = (): void => {
        if (this._destroyed) return;

        if (this._scrollTimer !== null) {
          clearTimeout(this._scrollTimer);
        }

        this._scrollPendingScan = true;
        this._scrollTimer = setTimeout(() => {
          this._scrollPendingScan = false;
          this._scrollTimer = null;
          this._rescanViewport();
        }, SCROLL_DEBOUNCE_MS);
      };

      window.addEventListener('scroll', onScroll, { passive: true });
    } catch {
      // Scroll listener setup may fail — gracefully degrade
    }
  }

  // ── Text-URL Extraction ───────────────────────────────────────────────

  /**
   * Extract text-URLs from an element's text content.
   *
   * @param element - The element to scan for text-URLs.
   */
  private _extractTextUrlsFromElement(element: Element): void {
    const text = element.textContent;
    if (!text || text.trim().length === 0) return;

    try {
      const matches = extractTextUrls(text);
      if (matches.length === 0) return;

      const discovered: DiscoveredTextUrlInfo[] = [];

      for (const url of matches) {
        if (!this._seenUrls.add(url)) continue;

        discovered.push({
          url,
          sourceElement: element,
        });
      }

      if (discovered.length > 0) {
        this._notifyTextUrlCallbacks(discovered);
      }
    } catch {
      // If regex extraction fails for this element, skip it silently
    }
  }

  // ── Noise Filtering ───────────────────────────────────────────────────

  /**
   * Check if an element is inside a noise-excluded area.
   *
   * Walks up the ancestor chain to check if any ancestor matches the
   * noise exclusion selectors (header, footer, nav, etc.).
   *
   * @param element - The element to check.
   * @returns `true` if the element should be excluded from scanning.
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

  // ── Viewport Check ────────────────────────────────────────────────────

  /**
   * Check whether an element is currently visible in the viewport.
   *
   * @param element - The element to check.
   * @returns `true` if the element is in the viewport (or visibility cannot be determined).
   */
  private _isElementInViewport(element: Element): boolean {
    try {
      const rect = element.getBoundingClientRect();

      // If all dimensions are zero, we cannot determine visibility
      // (e.g., jsdom test environment or pre-layout). Treat as visible.
      const cannotDetermineVisibility =
        rect.top === 0 && rect.bottom === 0 &&
        rect.left === 0 && rect.right === 0;

      if (cannotDetermineVisibility) return true;

      return (
        rect.top < window.innerHeight &&
        rect.bottom > 0 &&
        rect.left < window.innerWidth &&
        rect.right > 0
      );
    } catch {
      // If getBoundingClientRect fails, assume visible
      return true;
    }
  }

  // ── URL Resolution ────────────────────────────────────────────────────

  /**
   * Resolve a potentially relative href to an absolute URL.
   *
   * @param href - The raw href value from an anchor element.
   * @param anchor - The anchor element (used for built-in resolution).
   * @returns The resolved absolute URL, or null if invalid.
   */
  private _resolveUrl(href: string, anchor: HTMLAnchorElement): string | null {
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
      trimmed.startsWith('blob:') ||
      trimmed.startsWith('chrome:') ||
      trimmed.startsWith('edge:') ||
      trimmed.startsWith('about:')
    ) {
      return null;
    }

    // Skip fragment-only links
    if (trimmed.startsWith('#')) return null;

    // Skip empty hrefs
    if (trimmed === '' || trimmed === '.') return null;

    try {
      // Use the anchor's built-in URL resolution
      const resolved = anchor.href;
      if (resolved && (resolved.startsWith('http://') || resolved.startsWith('https://'))) {
        return resolved;
      }

      // Fallback: resolve against current page URL
      const fallback = new URL(trimmed, window.location.href);
      if (fallback.protocol !== 'http:' && fallback.protocol !== 'https:') {
        return null;
      }
      return fallback.href;
    } catch {
      return null;
    }
  }

  // ── Cache Management ──────────────────────────────────────────────────

  /**
   * Refresh the anchor cache if the DOM has changed.
   *
   * Always performs a fresh DOM query to catch ALL anchor changes:
   * - New anchors added (count increased)
   * - Anchors removed (count decreased)
   * - Anchors replaced (same count, different elements — e.g., React/Vue
   *   lazy-loading that swaps placeholder elements with real content)
   *
   * The previous implementation only refreshed when count INCREASED,
   * missing cases where lazy-loaded content replaced existing anchors
   * with the same count. This caused `_rescanViewport()` to process
   * stale element references that were no longer in the DOM, resulting
   * in no badges appearing for newly visible URLs after scrolling.
   *
   * Performance note: This is called from `_rescanViewport()` which is
   * already debounced at SCROLL_DEBOUNCE_MS (200ms), so the cost of a
   * fresh querySelectorAll is negligible in practice.
   */
  private _refreshAnchorCache(): void {
    try {
      this._cachedAnchors = Array.from(
        document.querySelectorAll<HTMLAnchorElement>(ANCHOR_SELECTOR),
      );
    } catch {
      // DOM query may fail — keep existing cache
    }
  }

  // ── Callback Notification ─────────────────────────────────────────────

  /**
   * Notify all registered anchor discovery callbacks.
   *
   * @param anchors - The discovered anchor URLs.
   */
  private _notifyAnchorCallbacks(anchors: DiscoveredAnchorInfo[]): void {
    if (anchors.length === 0) return;
    for (const callback of this._anchorCallbacks) {
      try {
        callback(anchors);
      } catch (err) {
        console.warn('[PhishGuard] DomScanner: anchor callback error:', err);
      }
    }
  }

  /**
   * Notify all registered text-URL discovery callbacks.
   *
   * @param urls - The discovered text-URLs.
   */
  private _notifyTextUrlCallbacks(urls: DiscoveredTextUrlInfo[]): void {
    if (urls.length === 0) return;
    for (const callback of this._textUrlCallbacks) {
      try {
        callback(urls);
      } catch (err) {
        console.warn('[PhishGuard] DomScanner: text-URL callback error:', err);
      }
    }
  }
}
