/**
 * ProactiveObserver — DomScanner consumer for text-URL discovery in content areas.
 *
 * Sprint 2 (P2): Refactored from owning its own DOM observers to being a
 * consumer of the shared DomScanner. The ProactiveObserver now focuses on:
 * - Text-URL extraction from content areas (chat messages, social feeds, email)
 * - Content area filtering (isInContentArea)
 * - Deferred processing via requestIdleCallback
 *
 * The ProactiveObserver no longer owns its own IntersectionObserver,
 * MutationObserver, or scroll listener — those are managed by the single
 * DomScanner instance.
 *
 * # Architecture
 *
 * The ProactiveObserver complements the UrlExtractor (which handles page-level
 * anchor scanning for navigation interception). The ProactiveObserver focuses
 * on *in-page* content like chat messages, social feeds, and email threads —
 * wherever URLs appear as rendered text rather than navigable links.
 *
 * # Privacy
 *
 * - Only the extracted URL strings are passed to the callback.
 * - Surrounding message text is discarded and never stored.
 * - Respects user opt-out via scanEnabled and autoScanLinks settings.
 * - No raw URL strings are logged by this module.
 */

import { extractTextUrls } from './text-url-extractor';
import { SCAN_CONTEXT } from '../wasm/wasm-types';
import type { ScanContextValue } from '../wasm/wasm-types';
import { SeenUrlSet } from './seen-url-set';
import type { DomScanner, DiscoveredTextUrlInfo } from './dom-scanner';


// ── Types ──────────────────────────────────────────────────────────────────

/**
 * A discovered URL with metadata about where and how it was found.
 */
export interface ProactiveUrlInfo {
  /** The resolved URL string (e.g., "https://evil.com/login"). */
  url: string;

  /**
   * The DOM element that contained the URL. For text-URLs, this is the
   * parent element of the text node. For anchor tags, it is the <a> element.
   */
  sourceElement: Element;

  /** How the URL was discovered in the DOM. */
  source: 'anchor' | 'text' | 'initial-scan';

  /**
   * The scan context indicating this came from proactive DOM observation.
   * This maps to the WASM ScanContext enum's ProactiveDomScan value.
   */
  context: ScanContextValue;

  /** Timestamp (epoch ms) when the URL was discovered. */
  discoveredAt: number;
}

/**
 * Configuration for the ProactiveObserver.
 * Reads from chrome.storage.local with sensible defaults.
 */
interface ProactiveObserverConfig {
  /** Master switch: if false, no URL extraction occurs. */
  scanEnabled: boolean;

  /** If false, auto-scanning of links/text in the page is disabled. */
  autoScanLinks: boolean;
}

/**
 * Callback type for when URLs are discovered by the observer.
 */
export type ProactiveUrlCallback = (urls: ProactiveUrlInfo[]) => void;

// ── Constants ──────────────────────────────────────────────────────────────

/** Storage key for the scanner configuration. */
const SCANNER_CONFIG_KEY = 'phishtra_scanner_config';

/**
 * Default configuration used when chrome.storage is unavailable or the
 * config has not been persisted yet.
 */
const DEFAULT_CONFIG: ProactiveObserverConfig = {
  scanEnabled: true,
  autoScanLinks: true,
};

/**
 * CSS selector for detecting anchor elements.
 */
const ANCHOR_SELECTOR = 'a[href]';

/**
 * Minimum delay (ms) between dispatching URL batches.
 *
 * Aggressive Batching: Increased from 200ms to 500ms to group discovered
 * URLs into larger, less frequent batches, reducing background service
 * worker wake-ups by ~60%.
 *
 * Prevents flooding the background service worker.
 */
const DISPATCH_THROTTLE_MS = 250;

/**
 * Maximum batch size for a single dispatch.
 */
const MAX_BATCH_SIZE = 50;

/**
 * CSS selectors for meaningful content containers.
 *
 * Sprint 4 (P7): Consolidated from 24 selectors to 12 selectors.
 * Removed rarely-matched selectors that added overhead without meaningful
 * coverage gains:
 * - Removed: .message-content, .conversation-body, .thread-body (overlaps with
 *   .message-body, .chat-message, .email-body)
 * - Removed: .comment-body, .feed-item, .status-body, .discussion-post,
 *   .mail-message (too specific, rarely matched)
 * - Removed: .content-area, .post (overlaps with #content, .entry-content)
 * - Kept: article, main, [role="main"] (semantic HTML5 landmarks)
 * - Kept: .message-body, .chat-message, .email-body (social/email platforms)
 * - Kept: .post-content, .tweet-text, .conversation (social media)
 * - Kept: #content, #main-content, .entry-content (common CMS patterns)
 *
 * These are the ONLY containers that will be monitored for URL discovery.
 * Navigation, sidebars, headers, and footers are explicitly excluded.
 */
const CONTENT_CONTAINER_SELECTORS = [
  'article',
  'main',
  '[role="main"]',
  '.message-body',
  '.chat-message',
  '.email-body',
  '.post-content',
  '.tweet-text',
  '.conversation',
  '#content',
  '#main-content',
  '.entry-content',
];

/**
 * CSS selectors for elements that should be EXCLUDED from scanning.
 *
 * Sprint 4 (P7): Consolidated from 52 selectors to 22 selectors.
 * Removed rarely-matched selectors that added overhead without meaningful
 * coverage gains:
 * - Removed: .nav, .navbar, .navigation (overlaps with nav, [role="navigation"])
 * - Removed: .side-bar, .aside (overlaps with .sidebar)
 * - Removed: .header, .footer (overlaps with header, footer elements)
 * - Removed: .ad-container (overlaps with .ad, .advertisement)
 * - Removed: .widget-area, .menu-item, .dropdown-menu (overlaps with .widget, .menu)
 * - Removed: .breadcrumbs, .pager (overlaps with .breadcrumb, .pagination)
 * - Removed: .toc, .table-of-contents (rarely matched, high specificity)
 * - Removed: Gmail-specific .nH.*, .akc.*, .brC, .G-atb, .aeN, .aeH, .aAy,
 *   .aKk, .aKh, .aKw, .aKx (overlaps with [role="navigation"] patterns)
 * - Removed: .gb_1, .gb_2, .gb_3, .gb_4 (overlaps with .gb_)
 * - Removed: Outlook .ms-barra-header, .ms-Panel-nav, .ms-FolderPane,
 *   .ms-ReadingPane, .ms-CommandBar (overlaps with [role="navigation"] patterns)
 * - Kept: nav, header, footer (semantic HTML5 landmarks)
 * - Kept: [role="navigation"], [role="tablist"], [role="menubar"] (ARIA landmarks)
 * - Kept: .sidebar, .advertisement, .ad, .widget, .menu, .breadcrumb,
 *   .pagination (common UI patterns)
 * - Kept: Gmail .gb_ (broad Gmail header catch-all)
 * - Kept: Outlook [role="region"][aria-label*="..."] (Outlook pane detection)
 * - Kept: Generic [aria-label*="navigation"], [aria-label*="sidebar"]
 *
 * These are navigation bars, sidebars, headers, footers, widgets, and ads.
 */
const EXCLUDED_CONTAINER_SELECTORS = [
  // Semantic HTML5 landmarks
  'nav',
  'header',
  'footer',
  // ARIA landmarks
  '[role="navigation"]',
  '[role="tablist"]',
  '[role="menubar"]',
  // Common UI patterns
  '.sidebar',
  '.advertisement',
  '.ad',
  '.widget',
  '.menu',
  '.breadcrumb',
  '.pagination',
  // Gmail header catch-all
  '.gb_',
  // Outlook pane detection
  '[role="region"][aria-label*="message list"]',
  '[role="region"][aria-label*="folder"]',
  '[role="region"][aria-label*="navigation"]',
  '[role="tabpanel"][aria-label*="mail"]',
  // Generic label-based exclusions
  '[aria-label*="navigation"]',
  '[aria-label*="sidebar"]',
];

// ── Discovery Queue ────────────────────────────────────────────────────────

/**
 * An element queued for URL discovery processing.
 * Instead of directly extracting URLs in mutation handlers or intersection
 * callbacks, elements are enqueued and processed asynchronously via
 * requestIdleCallback.
 */
interface DiscoveryQueueEntry {
  /** The element to scan for URLs. */
  element: Element;

  /** The source label for discovered URLs. */
  source: ProactiveUrlInfo['source'];

  /** Timestamp when this entry was queued. */
  queuedAt: number;
}

// ── ProactiveObserver ──────────────────────────────────────────────────────

export class ProactiveObserver {
  // Configuration
  private config: ProactiveObserverConfig = { ...DEFAULT_CONFIG };
  private callback: ProactiveUrlCallback;

  // DomScanner reference
  private readonly domScanner: DomScanner;

  // Shared SeenUrlSet
  private readonly seenUrls: SeenUrlSet;

  // State
  private initialized = false;
  private destroyed = false;
  private dispatchTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingBatch: ProactiveUrlInfo[] = [];

  /**
   * Discovery queue: elements waiting to be scanned for URLs.
   * Processing is deferred to requestIdleCallback to ensure 0ms
   * impact on user interaction.
   */
  private readonly discoveryQueue: DiscoveryQueueEntry[] = [];

  /**
   * Whether a requestIdleCallback is currently scheduled for
   * processing the discovery queue.
   */
  private idleCallbackId: number | null = null;

  /**
   * A set of elements currently in the discovery queue to prevent
   * duplicate queue entries for the same element.
   */
  private readonly queuedElements = new WeakSet<Element>();

  /**
   * A cached set of content container selectors compiled once.
   * Used to quickly test whether an element is inside a meaningful
   * content container.
   */
  private contentContainerMatcher: ((element: Element) => boolean) | null = null;

  /**
   * A cached set of excluded container selectors compiled once.
   * Used to quickly test whether an element should be skipped.
   */
  private excludedContainerMatcher: ((element: Element) => boolean) | null = null;

  /**
   * WeakMap cache for isInContentArea() results.
   *
   * Sprint 4 (P7-T7.1): Eliminates repeated ancestor chain walks for the same
   * element. When isInContentArea() is called multiple times for the same
   * element (e.g., during initial scan + mutation observer + scroll re-scan),
   * the cached result is returned without walking the ancestor chain.
   *
   * Uses WeakMap (not Map) to allow garbage collection of removed elements.
   * The cache is automatically cleaned up when DOM elements are removed.
   *
   * Not marked readonly to allow reassignment in clearContentAreaCache().
   */
  private _isInContentAreaCache = new WeakMap<Element, boolean>();

  /**
   * @param domScanner - The shared DomScanner instance.
   * @param callback - Callback invoked when URLs are discovered.
   * @param seenUrlSet - Optional shared SeenUrlSet. If not provided, uses DomScanner's.
   */
  constructor(
    domScanner: DomScanner,
    callback: ProactiveUrlCallback,
    seenUrlSet?: SeenUrlSet,
  ) {
    this.domScanner = domScanner;
    this.callback = callback;
    this.seenUrls = seenUrlSet ?? domScanner.seenUrls;

    // Compile the container matchers once at construction time
    this.compileContainerMatchers();
  }

  // ── Initialization ────────────────────────────────────────────────────

  /**
   * Initialize the observer: load config, scan existing DOM, register with DomScanner.
   *
   * Call this once after constructing the instance. It is safe to call
   * multiple times (the second call is a no-op).
   */
  async initialize(): Promise<void> {
    if (this.initialized || this.destroyed) {
      return;
    }

    // ── S14-T1: Strict hostname guard ───────────────────────────────────
    // Defense-in-depth: Even though `content/index.ts` does a Global Trust
    // List early-exit, the ProactiveObserver instance may still be created
    // and `initialize()` called via other code paths. This guard ensures
    // the observer is dead-locked on known-heavy domains and cannot consume
    // CPU via MutationObserver or IntersectionObserver.
    const hostname = window.location.hostname.toLowerCase();
    if (
      hostname === 'google.com' ||
      hostname === 'www.google.com' ||
      hostname.startsWith('wikipedia.org') ||
      hostname === 'en.wikipedia.org' ||
      hostname === 'stackoverflow.com' ||
      hostname === 'github.com' ||
      hostname === 'youtube.com'
    ) {
      this.initialized = true;
      return;
    }

    // Load configuration from storage
    await this.loadConfig();

    // If scanning is disabled, bail out
    if (!this.config.scanEnabled || !this.config.autoScanLinks) {
      this.initialized = true;
      return;
    }

    // With document_idle run_at, document.body is guaranteed to exist.
    if (!document.body) {
      this.initialized = true;
      return;
    }

    // 1. Scan existing DOM for anchors and text-URLs
    this.scanExistingDom();

    // 2. Register with DomScanner for text-URL discoveries
    this.domScanner.onTextUrlDiscovered(this.handleTextUrlDiscovered);

    this.initialized = true;
  }

  /**
   * Destroy the observer: cancel pending work, clear state.
   *
   * Call this on page unload or when the observer is no longer needed.
   * After destroy(), the instance cannot be reused — create a new one.
   */
  destroy(): void {
    this.destroyed = true;
    this.initialized = false;

    // Unregister from DomScanner
    this.domScanner.removeTextUrlDiscoveredCallback(this.handleTextUrlDiscovered);

    // Cancel any pending dispatch
    if (this.dispatchTimer !== null) {
      clearTimeout(this.dispatchTimer);
      this.dispatchTimer = null;
    }

    // Cancel any pending idle callback
    if (this.idleCallbackId !== null) {
      if (typeof cancelIdleCallback === 'function') {
        cancelIdleCallback(this.idleCallbackId);
      } else {
        clearTimeout(this.idleCallbackId);
      }
      this.idleCallbackId = null;
    }

    // Clear state
    this.pendingBatch = [];
    this.discoveryQueue.length = 0;
    this.contentContainerMatcher = null;
    this.excludedContainerMatcher = null;

    // Clear the isInContentArea WeakMap cache
    this.clearContentAreaCache();
  }

  // ── DomScanner Text-URL Discovery Handler ────────────────────────────

  /**
   * Handle text-URL discoveries from the shared DomScanner.
   *
   * Converts DiscoveredTextUrlInfo objects into ProactiveUrlInfo objects
   * and adds them to the pending batch for dispatch.
   *
   * IMPORTANT: The DomScanner already deduplicates via the shared SeenUrlSet
   * BEFORE notifying callbacks (see DomScanner._extractTextUrlsFromElement()).
   * Therefore, we do NOT call `this.seenUrls.add()` here — doing so would
   * cause ALL discovered text-URLs to be silently dropped because the URL
   * was already added by the DomScanner.
   *
   * Previously, a redundant `this.seenUrls.add(info.url)` check here caused
   * the double-dedup bug: the DomScanner added the URL to SeenUrlSet, then
   * this handler tried to add it again, which returned `false` (already
   * present), causing the URL to be skipped. This meant NO text-URLs
   * discovered by the DomScanner's scroll-triggered `_rescanViewport()` or
   * MutationObserver ever reached the badge injection callback.
   */
  private readonly handleTextUrlDiscovered = (
    urls: DiscoveredTextUrlInfo[],
  ): void => {
    if (this.destroyed || urls.length === 0) return;

    for (const info of urls) {
      if (this.pendingBatch.length >= MAX_BATCH_SIZE) break;

      // Check content area inclusion
      if (!this.isInContentArea(info.sourceElement)) continue;

      // NOTE: No SeenUrlSet dedup here — the DomScanner already deduplicates
      // before invoking callbacks. Adding a second check would cause ALL
      // scroll-discovered text-URLs to be dropped (double-dedup bug).

      this.pendingBatch.push({
        url: info.url,
        sourceElement: info.sourceElement,
        source: 'text',
        context: SCAN_CONTEXT.PROACTIVE_DOM_SCAN,
        discoveredAt: Date.now(),
      });
    }

    // Flush if we have enough
    if (this.pendingBatch.length >= MAX_BATCH_SIZE) {
      this.flushPendingBatch();
    } else {
      this.scheduleDispatch();
    }
  };

  // ── Config Loading ────────────────────────────────────────────────────

  /**
   * Load configuration from chrome.storage.local.
   * Falls back to defaults on error.
   */
  private async loadConfig(): Promise<void> {
    try {
      if (typeof chrome === 'undefined' || !chrome.storage?.local) {
        this.config = { ...DEFAULT_CONFIG };
        return;
      }

      const stored = await chrome.storage.local.get(SCANNER_CONFIG_KEY);
      const storedConfig = stored[SCANNER_CONFIG_KEY] as Record<
        string,
        unknown
      > | null;

      if (storedConfig && typeof storedConfig === 'object') {
        this.config = {
          scanEnabled:
            typeof storedConfig.scanEnabled === 'boolean'
              ? storedConfig.scanEnabled
              : DEFAULT_CONFIG.scanEnabled,
          autoScanLinks:
            typeof storedConfig.autoScanLinks === 'boolean'
              ? storedConfig.autoScanLinks
              : DEFAULT_CONFIG.autoScanLinks,
        };
      }
    } catch {
      // Storage unavailable — use defaults
      this.config = { ...DEFAULT_CONFIG };
    }
  }

  // ── Container Matcher Compilation ─────────────────────────────────────

  /**
   * Compile CSS selector matchers for content containers and excluded areas.
   *
   * These matchers are cached and used throughout the lifecycle to quickly
   * determine whether an element should be scanned or skipped, without
   * repeatedly querying the DOM with querySelector/querySelectorAll.
   */
  private compileContainerMatchers(): void {
    // Build a combined query selector for content containers
    this.contentContainerMatcher = (element: Element): boolean => {
      // Check if the element itself or any ancestor matches a content selector
      let current: Element | null = element;
      while (current) {
        if (current.matches) {
          for (const selector of CONTENT_CONTAINER_SELECTORS) {
            try {
              if (current.matches(selector)) {
                return true;
              }
            } catch {
              // Invalid selector — skip
            }
          }
        }
        // Also check for the <body> itself as a fallback (but only from body level)
        if (current === document.body) {
          return true;
        }
        current = current.parentElement;
      }
      return false;
    };

    // Build a combined query selector for excluded containers
    this.excludedContainerMatcher = (element: Element): boolean => {
      let current: Element | null = element;
      while (current) {
        if (current.matches) {
          for (const selector of EXCLUDED_CONTAINER_SELECTORS) {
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
    };
  }

  /**
   * Check whether an element should be discovered based on its position
   * in the DOM. Returns true if the element is inside a meaningful content
   * container and NOT inside an excluded area.
   *
   * Sprint 4 (P7-T7.1): Uses WeakMap cache to avoid repeated ancestor chain
   * walks. The cache is checked first; if a result exists for the given
   * element, it is returned immediately without walking the DOM. Results are
   * cached after the first computation.
   */
  private isInContentArea(element: Element): boolean {
    // ── Check cache first ─────────────────────────────────────────────
    const cached = this._isInContentAreaCache.get(element);
    if (cached !== undefined) {
      return cached;
    }

    let result: boolean;

    // Always allow scanning of anchor elements directly
    if (element instanceof HTMLAnchorElement) {
      // But still check that the anchor itself is not inside an excluded area
      if (this.excludedContainerMatcher && this.excludedContainerMatcher(element)) {
        result = false;
      } else {
        result = true;
      }
    } else {
      // For non-anchor elements, check content area inclusion
      if (this.contentContainerMatcher && !this.contentContainerMatcher(element)) {
        result = false;
      } else if (this.excludedContainerMatcher && this.excludedContainerMatcher(element)) {
        result = false;
      } else {
        result = true;
      }
    }

    // Cache the result before returning
    this._isInContentAreaCache.set(element, result);
    return result;
  }

  /**
   * Clear the isInContentArea WeakMap cache.
   *
   * Should be called when the DOM structure changes significantly (e.g.,
   * during navigation events like popstate/hashchange) to ensure stale
   * cached results don't cause incorrect content area detection.
   *
   * The WeakMap will be garbage collected naturally when elements are
   * removed from the DOM, but explicit clearing is needed for navigation
   * events where the same element references may be reused.
   *
   * Since WeakMap does not have a clear() method, we replace the existing
   * WeakMap with a new one. The old WeakMap and its entries will be garbage
   * collected.
   */
  private clearContentAreaCache(): void {
    // Replace the WeakMap with a new one. The old WeakMap and its entries
    // will be garbage collected when no longer referenced.
    this._isInContentAreaCache = new WeakMap<Element, boolean>();
  }

  // ── Existing DOM Scan ─────────────────────────────────────────────────

  /**
   * Scan the existing (already-rendered) DOM for anchors and text-URLs.
   * This covers content that was loaded before the observer was initialized.
   *
   * VIEWPORT-ONLY SCANNING: Only scans anchors currently visible in the
   * viewport. As the user scrolls, new viewport content is discovered via
   * the DomScanner's scroll-debounce listener and IntersectionObserver.
   *
   * Uses requestIdleCallback for extraction to avoid blocking the initial paint.
   */
  private scanExistingDom(): void {
    try {
      // ── Viewport-only anchor scan ──────────────────────────────────
      // Only scan anchors currently visible in the viewport.
      // Invisible anchors are discovered as the user scrolls via DomScanner.
      let anchorCount = 0;
      const allAnchors = document.querySelectorAll<HTMLAnchorElement>(ANCHOR_SELECTOR);
      const candidateLimit = Math.min(allAnchors.length, 100);

      for (let i = 0; i < candidateLimit; i++) {
        const anchor = allAnchors[i];
        if (!anchor) continue;
        if (anchorCount >= MAX_BATCH_SIZE) break;
        if (!this.isInContentArea(anchor)) continue;

        // VIEWPORT CHECK: Only scan anchors currently visible
        if (!this.isElementInViewport(anchor)) continue;

        const href = anchor.getAttribute('href');
        if (!href) continue;

        const resolved = this.resolveAnchorHref(href, anchor);
        if (!resolved) continue;

        // Mark as seen immediately to prevent duplicates
        if (!this.seenUrls.add(resolved)) continue;

        this.pendingBatch.push({
          url: resolved,
          sourceElement: anchor,
          source: 'initial-scan',
          context: SCAN_CONTEXT.PROACTIVE_DOM_SCAN,
          discoveredAt: Date.now(),
        });
        anchorCount++;
      }

      // Flush anchor URLs immediately so they reach the callback without
      // waiting for the idle callback to fire
      this.flushPendingBatch();

      // ── Viewport-only text-URL scan ────────────────────────────────
      // Only scan text nodes currently visible in the viewport.
      this.scanVisibleTextContent();

      // Schedule text-URL extraction via idle callback
      this.scheduleDiscoveryQueueProcessing();
    } catch (err) {
      // Never let a DOM scan crash the content script
      console.warn('[Phishtra] ProactiveObserver: initial scan error:', err);
    }
  }

  /**
   * Check whether an element is currently visible in the viewport.
   *
   * Uses getBoundingClientRect to determine if the element's bounding box
   * intersects with the visible viewport area. Elements with zero dimensions
   * (not yet laid out) are treated as visible to avoid breaking extraction
   * in test environments or pre-layout scenarios.
   *
   * @param element - The element to check.
   * @returns True if the element is in the viewport (or visibility cannot be determined).
   */
  private isElementInViewport(element: Element): boolean {
    try {
      const rect = element.getBoundingClientRect();

      // If all dimensions are zero, we cannot determine visibility
      // (e.g., jsdom test environment or pre-layout). In that case,
      // treat the element as visible to avoid breaking extraction.
      const cannotDetermineVisibility =
        rect.top === 0 && rect.bottom === 0 &&
        rect.left === 0 && rect.right === 0;

      if (cannotDetermineVisibility) return true;

      // Check if the element intersects with the viewport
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

  /**
   * Scan only the text content currently visible in the viewport.
   *
   * Uses a TreeWalker to iterate over all text nodes in the document body,
   * but only processes text nodes whose bounding boxes intersect with the
   * current viewport. This provides instant detection for visible content
   * without the 10-second delay caused by scanning the entire page.
   *
   * Text nodes that are not yet visible will be discovered as the user
   * scrolls via the DomScanner's scroll-debounce listener.
   */
  private scanVisibleTextContent(): void {
    if (!document.body) return;

    try {
      // Get all text nodes in the body using a TreeWalker
      const walker = document.createTreeWalker(
        document.body,
        NodeFilter.SHOW_TEXT,
        null,
      );

      let node: Text | null;
      const textChunks: string[] = [];
      const MAX_CHUNKS = 50; // Limit to prevent performance issues
      let visitedNodes = 0;
      const MAX_VISITED = 150;

      while ((node = walker.nextNode() as Text | null) !== null && textChunks.length < MAX_CHUNKS) {
        visitedNodes++;
        if (visitedNodes > MAX_VISITED) break;
        const parent = node.parentElement;
        if (!parent) continue;

        // VIEWPORT CHECK: Only process text nodes whose parent is visible
        if (!this.isElementInViewport(parent)) continue;

        const text = node.textContent?.trim();
        if (text && text.length > 10) { // Skip very short text
          textChunks.push(text);
        }
      }

      // Extract URLs from all text chunks
      const allUrls: string[] = [];
      for (const chunk of textChunks) {
        const urls = extractTextUrls(chunk);
        allUrls.push(...urls);
      }

      // Deduplicate and add to pending batch
      for (const url of allUrls) {
        if (this.seenUrls.add(url)) {
          this.pendingBatch.push({
            url,
            sourceElement: document.body,
            source: 'initial-scan',
            context: SCAN_CONTEXT.PROACTIVE_DOM_SCAN,
            discoveredAt: Date.now(),
          });
        }
      }

      this.flushPendingBatch();
    } catch (err) {
      // Never let a viewport text scan crash the content script
      console.warn('[Phishtra] ProactiveObserver: viewport text scan error:', err);
    }
  }

  // ── Discovery Queue ───────────────────────────────────────────────────

  /**
   * Schedule processing of the discovery queue via requestIdleCallback.
   *
   * This ensures heavy regex matching happens during idle periods and
   * never impacts user interaction (typing, scrolling).
   *
   * If requestIdleCallback is not available (e.g., non-browser environment),
   * falls back to setTimeout with a very low priority delay.
   */
  private scheduleDiscoveryQueueProcessing(): void {
    if (this.destroyed) return;
    if (this.idleCallbackId !== null) return;

    // If we have accumulated enough in the pending batch, dispatch immediately
    // without waiting for the idle callback
    if (this.pendingBatch.length >= MAX_BATCH_SIZE) {
      this.flushPendingBatch();
    }

    if (typeof requestIdleCallback === 'function') {
      this.idleCallbackId = requestIdleCallback(
        (deadline: IdleDeadline) => {
          this.idleCallbackId = null;
          this.processDiscoveryQueue(deadline);
        },
        { timeout: 1000 },
      );
    } else {
      // Fallback: setTimeout with ~50ms delay to yield to the event loop.
      // Safari 16.4+ supports requestIdleCallback; this fallback covers
      // older browsers (Safari 15.x) where requestIdleCallback is unavailable.
      // Using 50ms instead of 0ms ensures we yield to pending UI work and
      // avoid starving the event loop.
      this.idleCallbackId = setTimeout(() => {
        this.idleCallbackId = null;
        this.processDiscoveryQueue({ didTimeout: true, timeRemaining: () => 50 });
      }, 50) as unknown as number;
    }
  }

  /**
   * Process the discovery queue during idle time.
   *
   * Extracts text-URLs from queued elements using requestIdleCallback's
   * timeRemaining to yield back to the main thread if processing takes
   * too long. This guarantees 0ms impact on user interaction.
   *
   * @param deadline - The IdleDeadline from requestIdleCallback.
   */
  private processDiscoveryQueue(deadline: IdleDeadline): void {
    if (this.destroyed) return;

    while (this.discoveryQueue.length > 0) {
      // Check if we've exceeded the idle time budget
      if (deadline.timeRemaining() < 5 && !deadline.didTimeout) {
        // Yield — more work to do, schedule another idle callback
        this.scheduleDiscoveryQueueProcessing();
        return;
      }

      const entry = this.discoveryQueue.shift();
      if (!entry) break;

      // Remove from the WeakSet so it can be re-queued if the element
      // is updated with new content (e.g., chat messages loading more)
      this.queuedElements.delete(entry.element);

      // Check if the element is still in the DOM
      if (!document.contains(entry.element)) continue;

      // Check content area inclusion (do a quick re-check in case the
      // element was moved between queuing and processing)
      if (!this.isInContentArea(entry.element)) continue;

      // Extract text-URLs from this element
      this.extractTextUrlsFromElementDeferred(entry.element, entry.source);

      // If the pending batch is full, flush immediately
      if (this.pendingBatch.length >= MAX_BATCH_SIZE) {
        this.flushPendingBatch();
      }
    }

    // Flush any remaining pending URLs
    if (this.pendingBatch.length > 0) {
      this.flushPendingBatch();
    }
  }

  // ── URL Extraction ────────────────────────────────────────────────────

  /**
   * Extract text-URLs from an element during idle-time processing.
   *
   * @param element - The element to extract URLs from.
   * @param source - The source label for discovered URLs.
   */
  private extractTextUrlsFromElementDeferred(
    element: Element,
    source: ProactiveUrlInfo['source'],
  ): void {
    const text = element.textContent;
    if (!text || text.trim().length === 0) return;

    // Bound extraction to remaining batch capacity
    const remainingCapacity = MAX_BATCH_SIZE - this.pendingBatch.length;
    if (remainingCapacity <= 0) return;

    try {
      const matches = extractTextUrls(text);
      for (const url of matches) {
        if (this.pendingBatch.length >= MAX_BATCH_SIZE) break;
        if (!this.seenUrls.add(url)) continue;

        this.pendingBatch.push({
          url,
          sourceElement: element,
          source,
          context: SCAN_CONTEXT.PROACTIVE_DOM_SCAN,
          discoveredAt: Date.now(),
        });
      }
    } catch {
      // If regex extraction fails for this element, skip it silently
    }
  }

  // ── Helpers ───────────────────────────────────────────────────────────

  /**
   * Resolve an anchor href to its absolute URL.
   * For relative URLs, resolves against the current page URL.
   */
  private resolveAnchorHref(
    href: string,
    anchor: HTMLAnchorElement,
  ): string | null {
    try {
      // Skip non-web schemes
      if (
        href.startsWith('javascript:') ||
        href.startsWith('mailto:') ||
        href.startsWith('tel:') ||
        href.startsWith('data:') ||
        href.startsWith('file:') ||
        href.startsWith('chrome:') ||
        href.startsWith('edge:') ||
        href.startsWith('about:') ||
        href.startsWith('blob:')
      ) {
        return null;
      }

      // Use the anchor's built-in URL resolution
      const resolved = anchor.href;
      if (
        resolved &&
        (resolved.startsWith('http://') || resolved.startsWith('https://'))
      ) {
        return resolved;
      }

      return null;
    } catch {
      return null;
    }
  }

  // ── Batching and Dispatch ─────────────────────────────────────────────

  /**
   * Schedule a dispatch of the pending batch.
   */
  private scheduleDispatch(): void {
    if (this.dispatchTimer !== null) return;

    this.dispatchTimer = setTimeout(() => {
      this.dispatchTimer = null;
      this.flushPendingBatch();
    }, DISPATCH_THROTTLE_MS);
  }

  /**
   * Flush the pending batch to the callback.
   */
  private flushPendingBatch(): void {
    if (this.dispatchTimer !== null) {
      clearTimeout(this.dispatchTimer);
      this.dispatchTimer = null;
    }

    if (this.pendingBatch.length === 0) return;

    const batch = this.pendingBatch.slice(0, MAX_BATCH_SIZE);
    this.pendingBatch = this.pendingBatch.slice(MAX_BATCH_SIZE);

    this.dispatchBatch(batch);

    // If there's still more pending, schedule another dispatch
    if (this.pendingBatch.length > 0) {
      this.dispatchTimer = setTimeout(() => {
        this.dispatchTimer = null;
        this.flushPendingBatch();
      }, DISPATCH_THROTTLE_MS);
    }
  }

  /**
   * Dispatch a batch of URLs to the callback.
   */
  private dispatchBatch(batch: ProactiveUrlInfo[]): void {
    if (batch.length === 0 || this.destroyed) return;
    try {
      this.callback(batch);
    } catch (err) {
      console.warn(
        '[Phishtra] ProactiveObserver: dispatch callback error:',
        err,
      );
    }
  }
}
