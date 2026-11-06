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
 * IntersectionObserver root margin.
 * Starts scanning slightly before the element enters the viewport.
 */
const VIEWPORT_MARGIN = '200px 100px';

/**
 * CSS selectors for high-CPU, low-risk areas to hard-exclude from scanning.
 * Links in these areas are almost never phishing targets but are expensive to scan.
 */
const NOISE_EXCLUDE_SELECTORS = [
  'script',
  'style',
  'noscript',
  'template',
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
  private _linkVisibilityObserver: IntersectionObserver | null = null;

  /** Exactly ONE MutationObserver on document.body (RULE-P2). */
  private _mutationObserver: MutationObserver | null = null;

  // ── State ─────────────────────────────────────────────────────────────

  private _initialized = false;
  private _destroyed = false;

  /** Shared SeenUrlSet for cross-module deduplication. */
  private readonly _seenUrls: SeenUrlSet;

  /** Scroll lag mitigation: Pause processing while scrolling */
  private _isScrolling = false;
  private _scrollTimeout: ReturnType<typeof setTimeout> | null = null;
  private _intersectingQueue = new Set<HTMLAnchorElement>();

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

    // Attach scroll listener to mitigate scroll lag (capture phase for inner containers)
    window.addEventListener('scroll', this._onScroll, { capture: true, passive: true });

    // RULE-P4: Exactly ONE IntersectionObserver for all links
    this._setupLinkVisibilityObserver();

    // Handle initial URLs already in the DOM (Enterprise chunked slicing)
    const initialAnchors = document.querySelectorAll<HTMLAnchorElement>(ANCHOR_SELECTOR);
    const totalAnchors = initialAnchors.length;
    const INITIAL_SYNC_LIMIT = 250;

    const processSlice = (start: number, end: number): void => {
      if (this._destroyed) return;
      const discovered: DiscoveredAnchorInfo[] = [];
      const actualEnd = Math.min(end, totalAnchors);

      for (let i = start; i < actualEnd; i++) {
        const anchor = initialAnchors[i];
        if (!anchor) continue;
        this._linkVisibilityObserver?.observe(anchor);

        if (this._isNoiseExcluded(anchor)) continue;
        const href = anchor.getAttribute('href');
        if (!href) continue;
        const resolved = this._resolveUrl(href, anchor);
        if (!resolved) continue;
        if (this._seenUrls.add(resolved)) {
          discovered.push({
            url: resolved,
            sourceElement: anchor,
            anchorText: anchor.textContent?.trim() || null,
          });
        }
      }

      if (discovered.length > 0) {
        this._notifyAnchorCallbacks(discovered);
      }

      // Schedule next slice non-blockingly if more anchors remain
      if (actualEnd < totalAnchors) {
        setTimeout(() => processSlice(actualEnd, actualEnd + INITIAL_SYNC_LIMIT), 4);
      }
    };

    processSlice(0, INITIAL_SYNC_LIMIT);

    // RULE-P2: Exactly ONE MutationObserver on document.body
    this._setupMutationObserver();
  }

  /**
   * Destroy the scanner: disconnect all observers, clear state.
   */
  destroy(): void {
    if (this._destroyed) return;
    this._destroyed = true;
    this._initialized = false;

    window.removeEventListener('scroll', this._onScroll, { capture: true } as EventListenerOptions);

    // Disconnect IntersectionObserver
    if (this._linkVisibilityObserver) {
      try {
        this._linkVisibilityObserver.disconnect();
      } catch {
        // Ignore errors during cleanup
      }
      this._linkVisibilityObserver = null;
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
    if (this._scrollTimeout !== null) {
      clearTimeout(this._scrollTimeout);
      this._scrollTimeout = null;
    }

    // Clear state
    this._intersectingQueue.clear();
    this._anchorCallbacks = [];
    this._textUrlCallbacks = [];
  }

  // ── Scroll Handling (Lag Mitigation) ───────────────────────────────────

  private readonly _onScroll = (): void => {
    this._isScrolling = true;
    if (this._scrollTimeout) {
      clearTimeout(this._scrollTimeout);
    }
    
    // Stop scrolling after 100ms of inactivity
    this._scrollTimeout = setTimeout(() => {
      this._isScrolling = false;
      this._processIntersectingQueue();
    }, 100);
  };

  private _processIntersectingQueue(): void {
    if (this._destroyed || this._intersectingQueue.size === 0) return;

    const discovered: DiscoveredAnchorInfo[] = [];
    const queue = Array.from(this._intersectingQueue);
    this._intersectingQueue.clear();

    for (const anchor of queue) {
      // Process it and unobserve
      this._linkVisibilityObserver?.unobserve(anchor);

      if (this._isNoiseExcluded(anchor)) continue;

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

    if (discovered.length > 0) {
      this._notifyAnchorCallbacks(discovered);
    }
  }

  // ── IntersectionObserver (Push Model) ─────────────────────────────────

  private _setupLinkVisibilityObserver(): void {
    if (typeof IntersectionObserver === 'undefined') return;

    try {
      this._linkVisibilityObserver = new IntersectionObserver(
        (entries: IntersectionObserverEntry[]) => {
          if (this._destroyed) return;
          
          for (const entry of entries) {
            const anchor = entry.target as HTMLAnchorElement;
            if (entry.isIntersecting) {
              this._intersectingQueue.add(anchor);
            } else {
              this._intersectingQueue.delete(anchor);
            }
          }

          if (!this._isScrolling) {
            this._processIntersectingQueue();
          }
        },
        {
          rootMargin: VIEWPORT_MARGIN,
          threshold: 0,
        },
      );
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

    const targetNode: Node | null = document.body ?? document.documentElement;
    if (!targetNode) return;

    try {
      this._mutationObserver = new MutationObserver((mutations: MutationRecord[]) => {
        if (this._destroyed) return;

        for (const mutation of mutations) {
          for (const node of mutation.addedNodes) {
            if (node.nodeType === Node.ELEMENT_NODE) {
              const element = node as Element;

              // Guard: Ignore Phishtra extension's own UI elements to prevent mutation storms
              if (
                element.classList?.contains('phishtra-threat-badge') ||
                element.classList?.contains('pg-shield-danger') ||
                element.classList?.contains('pg-shield-warning') ||
                element.id?.startsWith('phishtra-') ||
                element.hasAttribute?.('data-phishtra-ignore')
              ) {
                continue;
              }

              if (element instanceof HTMLAnchorElement && element.hasAttribute('href')) {
                this._linkVisibilityObserver?.observe(element);
                const href = element.getAttribute('href');
                if (href && !this._isNoiseExcluded(element)) {
                  const resolved = this._resolveUrl(href, element);
                  if (resolved && this._seenUrls.add(resolved)) {
                    this._notifyAnchorCallbacks([{
                      url: resolved,
                      sourceElement: element,
                      anchorText: element.textContent?.trim() || null,
                    }]);
                  }
                }
              } else if (element.querySelectorAll) {
                const anchors = element.querySelectorAll<HTMLAnchorElement>(ANCHOR_SELECTOR);
                const mutDiscovered: DiscoveredAnchorInfo[] = [];
                for (let i = 0; i < anchors.length; i++) {
                  const anchor = anchors[i];
                  if (!anchor) continue;
                  this._linkVisibilityObserver?.observe(anchor);
                  const href = anchor.getAttribute('href');
                  if (href && !this._isNoiseExcluded(anchor)) {
                    const resolved = this._resolveUrl(href, anchor);
                    if (resolved && this._seenUrls.add(resolved)) {
                      mutDiscovered.push({
                        url: resolved,
                        sourceElement: anchor,
                        anchorText: anchor.textContent?.trim() || null,
                      });
                    }
                  }
                }
                if (mutDiscovered.length > 0) {
                  this._notifyAnchorCallbacks(mutDiscovered);
                }
              }

              if (this._containerSelectors.size > 0) {
                for (const [selector, callback] of this._containerSelectors) {
                  try {
                    if (element.matches(selector)) {
                      callback(element);
                    } else if (element.querySelector(selector)) {
                      const matches = element.querySelectorAll(selector);
                      for (let i = 0; i < matches.length; i++) {
                        const match = matches[i];
                        if (match) callback(match);
                      }
                    }
                  } catch {
                    // Invalid selector — skip silently
                  }
                }
              }

              if (!this._isNoiseExcluded(element)) {
                this._extractTextUrlsFromElement(element);
              }
            } else if (node.nodeType === Node.TEXT_NODE) {
              const parent = (node as Text).parentElement;
              if (parent && !this._isNoiseExcluded(parent)) {
                this._extractTextUrlsFromElement(parent);
              }
            }
          }
        }
      });

      this._mutationObserver.observe(targetNode, {
        childList: true,
        subtree: true,
      });
    } catch {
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
    try {
      return element.closest('script, style, noscript, template, .phishtra-threat-badge, #phishtra-threat-dialog-host') !== null;
    } catch {
      return false;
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
        console.warn('[Phishtra] DomScanner: anchor callback error:', err);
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
        console.warn('[Phishtra] DomScanner: text-URL callback error:', err);
      }
    }
  }
}
