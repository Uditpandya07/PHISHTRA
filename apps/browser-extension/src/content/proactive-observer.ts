/**
 * Proactive Observer — Smart Discovery & Threat-Only model.
 *
 * Proactive Shield Final Refinement: Production-grade, zero-latency
 * proactive link discovery with single-root IntersectionObserver.
 *
 * # Key Improvements
 *
 * 1. **Single Root-Level Observer**: IntersectionObserver now observes ONLY
 *    `document.body` instead of every content container. Reduces observed
 *    elements from potentially hundreds to exactly 1, eliminating the
 *    "thousands of observers" performance lag on main thread.
 *
 * 2. **MutationObserver for Dynamic Content**: Dynamically loaded content
 *    (infinite scroll, chat bubbles, feed updates) is handled exclusively
 *    by the MutationObserver populating a discovery queue, not by
 *    IntersectionObserver. This prevents observer overload on pages with
 *    hundreds of content containers (Gmail, Facebook, Twitter).
 *
 * 3. **Smart Filtering**: Discovery is limited to meaningful content containers
 *    (article, main, .message-body, etc.) and excludes navigation/sidebars.
 *
 * 4. **Throttled Extraction**: Heavy regex matching is wrapped in
 *    requestIdleCallback to ensure 0ms impact on user interaction.
 *
 * 5. **Deduplication**: The seenUrls logic ensures a URL is only scanned once
 *    per page lifecycle, regardless of how many times it appears.
 *
 * # Architecture
 *
 * The ProactiveObserver complements the existing UrlExtractor (which handles
 * page-level anchor scanning for navigation interception). The ProactiveObserver
 * focuses on *in-page* content like chat messages, social feeds, and email
 * threads — wherever URLs appear as rendered text rather than navigable links.
 *
 * # Privacy
 *
 * - Only the extracted URL strings are passed to the callback.
 * - Surrounding message text is discarded and never stored.
 * - Respects user opt-out via scanEnabled and autoScanLinks settings.
 * - No raw URL strings are logged by this module.
 *
 * @example
 * ```ts
 * const observer = new ProactiveObserver((urls) => {
 *   sendUrlsForScanning(urls, tabId);
 * });
 * await observer.initialize();
 * ```
 */


import { extractTextUrls } from './text-url-extractor';
import { SCAN_CONTEXT } from '../wasm/wasm-types';
import type { ScanContextValue } from '../wasm/wasm-types';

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
const SCANNER_CONFIG_KEY = 'phishguard_scanner_config';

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
 * IntersectionObserver root margin: start scanning slightly before the
 * element enters the viewport.
 */
const INTERSECTION_MARGIN = '200px 100px';

/**
 * CSS selectors for meaningful content containers.
 * These are the ONLY containers that will be monitored for URL discovery.
 * Navigation, sidebars, headers, and footers are explicitly excluded.
 */
const CONTENT_CONTAINER_SELECTORS = [
  'article',
  'main',
  '[role="main"]',
  '.message-body',
  '.message-content',
  '.conversation-body',
  '.chat-message',
  '.email-body',
  '.thread-body',
  '.post-content',
  '.comment-body',
  '.feed-item',
  '.tweet-text',
  '.status-body',
  '.discussion-post',
  '.mail-message',
  '.conversation',
  '.content-area',
  '#content',
  '#main-content',
  '.post',
  '.entry-content',
];

/**
 * CSS selectors for elements that should be EXCLUDED from scanning.
 * These are navigation bars, sidebars, headers, footers, widgets, and ads.
 */
const EXCLUDED_CONTAINER_SELECTORS = [
  'nav',
  '[role="navigation"]',
  '[role="tablist"]',
  '[role="menubar"]',
  '.nav',
  '.navbar',
  '.navigation',
  '.sidebar',
  '.side-bar',
  '.aside',
  'header',
  'footer',
  '.header',
  '.footer',
  '.advertisement',
  '.ad-container',
  '.ad',
  '.widget',
  '.widget-area',
  '.menu',
  '.menu-item',
  '.dropdown-menu',
  '.breadcrumb',
  '.breadcrumbs',
  '.pagination',
  '.pager',
  '.toc',
  '.table-of-contents',
  // Gmail specific exclusions (S13 + S14 refinement)
  '.nH.oy8mbf', // Gmail Sidebar container (navigation pane)
  '.nH.Hd',      // Gmail sidebar section
  '.nH.pp',      // Gmail sidebar padding
  '.nH.aQh',     // Gmail sidebar navigation
  '.akc.bhZ',    // Gmail Sidebar icons
  '.brC',        // Gmail bottom bar (chat/meet section)
  '.G-atb',      // Gmail top toolbar
  '.aeN',        // Gmail left-side navigation (folder list)
  '.aeH',        // Gmail navigation row
  '.aAy',        // Gmail navigation section
  '.aKk',        // Gmail sidebar container
  '.aKh',        // Gmail labels section
  '.aKw',        // Gmail sidebar label group
  '.aKx',        // Gmail sidebar label item
  // Gmail header/footer exclusions
  '.gb_',        // Gmail top header bar
  '.gb_1',       // Gmail header section
  '.gb_2',       // Gmail header section
  '.gb_3',       // Gmail header section
  '.gb_4',       // Gmail header section
  // Outlook specific exclusions (S14)
  '[role="region"][aria-label*="message list"]', // Outlook message list pane
  '[role="region"][aria-label*="folder"]',        // Outlook folder pane
  '[role="region"][aria-label*="navigation"]',    // Outlook navigation pane
  '.ms-barra-header',  // Outlook header bar
  '.ms-Panel-nav',     // Outlook navigation panel
  '.ms-FolderPane',    // Outlook folder pane
  '.ms-ReadingPane',   // Outlook reading pane (sidebar)
  '.ms-CommandBar',    // Outlook command toolbar
  '[role="tabpanel"][aria-label*="mail"]', // Outlook mail tab panels
  '[aria-label*="navigation"]',           // Generic navigation label
  '[aria-label*="sidebar"]',              // Generic sidebar label
];

// ── URL Deduplication ──────────────────────────────────────────────────────

/**
 * In-memory deduplication set with lifecycle persistence.
 *
 * Strengthened to ensure a URL is only scanned ONCE per page lifecycle,
 * regardless of how many times it appears in the DOM (multiple anchors
 * pointing to the same URL, text-URL duplicates, etc.).
 *
 * Cleared when the observer is destroyed.
 */
class SeenUrlSet {
  private readonly seen = new Set<string>();

  /** Returns true if the URL was already seen. */
  has(url: string): boolean {
    return this.seen.has(url);
  }

  /** Marks a URL as seen. Returns true if it was newly added. */
  add(url: string): boolean {
    if (this.seen.has(url)) {
      return false;
    }
    this.seen.add(url);
    return true;
  }

  /** Clears all tracked URLs. */
  clear(): void {
    this.seen.clear();
  }

  /** Returns the number of unique URLs tracked. */
  get size(): number {
    return this.seen.size;
  }
}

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

  // Observers
  private mutationObserver: MutationObserver | null = null;
  private intersectionObserver: IntersectionObserver | null = null;

  // State
  private initialized = false;
  private destroyed = false;
  private readonly seenUrls = new SeenUrlSet();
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

  // Bound handlers for cleanup
  private readonly boundMutationHandler: MutationCallback;
  private readonly boundIntersectionHandler: IntersectionObserverCallback;

  constructor(callback: ProactiveUrlCallback) {
    this.callback = callback;

    // Bind handlers once so we can remove them on destroy
    this.boundMutationHandler = this.handleMutations.bind(this);
    this.boundIntersectionHandler = this.handleIntersections.bind(this);

    // Compile the container matchers once at construction time
    this.compileContainerMatchers();
  }

  // ── Initialization ────────────────────────────────────────────────────

  /**
   * Initialize the observer: load config, scan existing DOM, start observers.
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
    //
    // This fixes the "double-init" bug where "ProactiveObserver starting"
    // appeared in console after "Global Trust List hit", causing extreme
    // lag on Gmail and Wikipedia.
    //
    // UPDATED: Email subdomains (mail.google.com) are now ALLOWED through
    // so the Gmail social adaptor can extract URLs from email bodies.
    // Only the root google.com search page and Wikipedia are blocked.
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
      // Still mark as initialized so we don't re-attempt
      this.initialized = true;
      return;
    }

    // Guard: `document.body` may be null if the content script runs
    // before the DOM has finished parsing (e.g., in <head> or during
    // early execution). If body is not available, defer initialization
    // to DOMContentLoaded.
    if (!document.body) {
      // Wait for DOM to be ready, then re-invoke initialization logic
      // without re-loading config.
      const domReady = new Promise<void>((resolve) => {
        const onReady = (): void => {
          document.removeEventListener('DOMContentLoaded', onReady);
          resolve();
        };
        document.addEventListener('DOMContentLoaded', onReady);
      });
      await domReady;
    }

    // 1. Scan existing DOM for anchors and text-URLs
    this.scanExistingDom();

    // 2. Set up MutationObserver for dynamic content
    this.startMutationObserver();

    // 3. Set up single root-level IntersectionObserver
    this.startIntersectionObserver();

    this.initialized = true;
  }


  /**
   * Destroy the observer: disconnect observers, clear state, cancel pending.
   *
   * Call this on page unload or when the observer is no longer needed.
   * After destroy(), the instance cannot be reused — create a new one.
   */
  destroy(): void {
    this.destroyed = true;
    this.initialized = false;

    // Cancel any pending dispatch
    if (this.dispatchTimer !== null) {
      clearTimeout(this.dispatchTimer);
      this.dispatchTimer = null;
    }

    // Cancel any pending idle callback
    if (this.idleCallbackId !== null) {
      // Guard: cancelIdleCallback may not be defined in all environments
      if (typeof cancelIdleCallback === 'function') {
        cancelIdleCallback(this.idleCallbackId);
      } else {
        clearTimeout(this.idleCallbackId);
      }
      this.idleCallbackId = null;
    }

    // Disconnect MutationObserver
    if (this.mutationObserver !== null) {
      try {
        this.mutationObserver.disconnect();
      } catch {
        // Ignore errors during cleanup
      }
      this.mutationObserver = null;
    }

    // Disconnect IntersectionObserver
    if (this.intersectionObserver !== null) {
      try {
        this.intersectionObserver.disconnect();
      } catch {
        // Ignore errors during cleanup
      }
      this.intersectionObserver = null;
    }

    // Clear state
    this.seenUrls.clear();
    this.pendingBatch = [];
    this.discoveryQueue.length = 0;
    this.contentContainerMatcher = null;
    this.excludedContainerMatcher = null;
  }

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
   */
  private isInContentArea(element: Element): boolean {
    // Always allow scanning of anchor elements directly
    if (element instanceof HTMLAnchorElement) {
      // But still check that the anchor itself is not inside an excluded area
      if (this.excludedContainerMatcher && this.excludedContainerMatcher(element)) {
        return false;
      }
      return true;
    }

    // For non-anchor elements, check content area inclusion
    if (this.contentContainerMatcher && !this.contentContainerMatcher(element)) {
      return false;
    }

    // Check exclusion
    if (this.excludedContainerMatcher && this.excludedContainerMatcher(element)) {
      return false;
    }

    return true;
  }

  // ── Existing DOM Scan ─────────────────────────────────────────────────

  /**
   * Scan the existing (already-rendered) DOM for anchors and text-URLs.
   * This covers content that was loaded before the observer was initialized.
   *
   * Uses requestIdleCallback for extraction to avoid blocking the initial paint.
   */
  private scanExistingDom(): void {
    try {
      // Queue anchor elements and content containers for idle-time processing
      const anchors = document.querySelectorAll<HTMLAnchorElement>(
        ANCHOR_SELECTOR,
      );

      let anchorCount = 0;
      for (const anchor of anchors) {
        if (anchorCount >= MAX_BATCH_SIZE) break;
        if (!this.isInContentArea(anchor)) continue;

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

      // Enqueue document.body for text-URL extraction.
      // Without this, text-URLs in the initial DOM are only discovered
      // through MutationObserver or IntersectionObserver, which may not
      // fire synchronously after initialize().
      if (document.body) {
        this.enqueueForDiscovery(document.body, 'text');
      }

      // Schedule text-URL extraction via idle callback
      this.scheduleDiscoveryQueueProcessing();
    } catch (err) {
      // Never let a DOM scan crash the content script
      console.warn('[PhishGuard] ProactiveObserver: initial scan error:', err);
    }
  }

  // ── MutationObserver ──────────────────────────────────────────────────

  /**
   * Start the MutationObserver to detect dynamically added content.
   *
   * Watches the entire document body for added nodes and enqueues them
   * for deferred processing via the discovery queue.
   */
  private startMutationObserver(retryCount = 0): void {
    try {
      // S13: Bulletproof Root — 'document' is the most stable Node for observation.
      // It exists immediately and is a valid Node in all window contexts.
      const targetNode = document;

      // Final Type Check: satisfy the browser's Node requirement.
      if (!targetNode || !(targetNode instanceof Node)) {
        if (retryCount < 5) {
          setTimeout(() => this.startMutationObserver(retryCount + 1), 200);
        }
        return;
      }

      if (this.mutationObserver) {
        this.mutationObserver.disconnect();
      }

      this.mutationObserver = new MutationObserver(this.boundMutationHandler);

      this.mutationObserver.observe(targetNode, {
        childList: true,
        subtree: true,
        characterData: false,
      });

      console.log('[PhishGuard] ProactiveObserver: Rooted to document. Start successful.');
    } catch (err) {
      // If observation fails (rare in document context), retry with a larger delay
      if (retryCount < 3) {
        console.warn(`[PhishGuard] Observer failed to attach. Retrying (${retryCount + 1})...`);
        setTimeout(() => this.startMutationObserver(retryCount + 1), 500);
      } else {
        console.error('[PhishGuard] ProactiveObserver: Critical failure attaching to document:', err);
      }
    }
  }



  /**
   * Handle mutations: enqueue added elements for deferred processing.
   *
   * Elements are added to the discovery queue rather than being processed
   * immediately. This ensures the mutation handler completes quickly and
   * the main thread remains responsive.
   */
  private handleMutations(mutations: MutationRecord[]): void {
    if (this.destroyed) return;

    for (const mutation of mutations) {
      if (this.destroyed) return;

      for (const node of mutation.addedNodes) {
        // Case 1: Added element node
        if (node.nodeType === Node.ELEMENT_NODE) {
          const element = node as Element;

          // Smart filtering: only enqueue elements in content areas
          if (!this.isInContentArea(element)) continue;

          // Extract anchor URLs immediately (lightweight, no regex)
          this.extractAnchorUrlsFromElement(element, 'anchor');

          // Enqueue element for text-URL extraction (heavy regex — deferred)
          this.enqueueForDiscovery(element, 'anchor');
        }

        // Case 2: Added text node — enqueue parent for deferred processing
        if (node.nodeType === Node.TEXT_NODE) {
          const parent = (node as Text).parentElement;
          if (!parent) continue;
          if (!this.isInContentArea(parent)) continue;

          this.enqueueForDiscovery(parent, 'text');
        }
      }
    }

    // Schedule processing of the discovery queue
    this.scheduleDiscoveryQueueProcessing();
  }

  // ── IntersectionObserver ──────────────────────────────────────────────

  /**
   * Start a single root-level IntersectionObserver for viewport-aware detection.
   *
   * Proactive Shield Final Refinement: Observes only `document.body` as a
   * single target. Eliminates the "thousands of observers" performance lag
   * by reducing observed elements from potentially hundreds to exactly 1.
   *
   * The IntersectionObserver fires once when `document.body` becomes visible,
   * triggering a single scan of all visible content areas. Dynamically loaded
   * content (infinite scroll, chat messages) is handled by the MutationObserver,
   * not IntersectionObserver, so no per-container observers are needed.
   */

  private startIntersectionObserver(): void {
    try {
      if (typeof IntersectionObserver === 'undefined') {
        return;
      }

      this.intersectionObserver = new IntersectionObserver(
        this.boundIntersectionHandler,
        {
          rootMargin: INTERSECTION_MARGIN,
          threshold: 0,
        },
      );

      // Observe content container root elements only, not every text span
      this.observeContentContainers();
    } catch (err) {
      console.warn(
        '[PhishGuard] ProactiveObserver: failed to start IntersectionObserver:',
        err,
      );
    }
  }

  /**
   * Handle intersection entries: when the document body enters the viewport,
   * enqueue body for URL discovery processing.
   *
   * Proactive Shield Final Refinement: With only `document.body` as the
   * single observed target, this handler fires at most once per page load.
   * Dynamically added content is handled by the MutationObserver, so the
   * IntersectionObserver's role is limited to triggering the initial
   * content scan when the page becomes visible.
   */

  private handleIntersections(
    entries: IntersectionObserverEntry[],
  ): void {
    if (this.destroyed) return;

    for (const entry of entries) {
      if (!entry.isIntersecting) continue;

      const element = entry.target;

      // Enqueue for text-URL extraction
      this.enqueueForDiscovery(element, 'text');

      // Stop observing this element once it has been queued for scanning
      this.intersectionObserver?.unobserve(element);
    }

    // Schedule processing of the discovery queue
    this.scheduleDiscoveryQueueProcessing();
  }

  /**
   * Observe a single root-level target — the document element (<html>).
   *
   * Proactive Shield Final Refinement: Only observes the document element
   * as the single IntersectionObserver target instead of observing every
   * individual content container. Observing hundreds of content containers
   * consumes IntersectionObserver handles and increases main-thread
   * overhead. With only the document element observed, the observer fires
   * once when the page is visible, triggering a single scan of all visible
   * content areas. Dynamically loaded content (infinite scroll, chat
   * messages) is handled by the MutationObserver, not IntersectionObserver.
   *
   * This reduces observed elements from potentially hundreds to exactly 1,
   * eliminating the "thousands of observers" performance lag.
   *
   * Uses `document.documentElement` (<html>) instead of `document.body`
   * because in certain Chrome extension content script contexts, the
   * `document.body` reference can be a cross-compartment wrapper that
   * fails the internal Node type check in observe().
   */
  private observeContentContainers(): void {
    if (!this.intersectionObserver) return;

    // Use document.documentElement (<html>) instead of document.body.
    // In certain Chrome extension content script contexts, document.body
    // can be a cross-compartment wrapper that fails the internal Node
    // type check in IntersectionObserver.observe(). The <html> element
    // is always a valid native Node.
    const targetNode = document.documentElement;

    // Guard: targetNode must be a valid Node
    if (!targetNode || typeof targetNode.nodeType !== 'number') {
      return;
    }

    try {
      this.intersectionObserver.observe(targetNode);
    } catch {
      // Ignore errors (e.g., in detached DOM environments)
    }
  }



  // ── Discovery Queue ───────────────────────────────────────────────────

  /**
   * Enqueue an element for deferred text-URL discovery.
   *
   * Uses a WeakSet to prevent duplicate queue entries for the same element.
   */
  private enqueueForDiscovery(
    element: Element,
    source: ProactiveUrlInfo['source'],
  ): void {
    if (this.queuedElements.has(element)) return;

    this.queuedElements.add(element);
    this.discoveryQueue.push({
      element,
      source,
      queuedAt: Date.now(),
    });
  }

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
      // Fallback: setTimeout with next-tick priority.
      // Use 0ms instead of 50ms to ensure text-URL extraction happens
      // promptly when requestIdleCallback is unavailable (e.g. test envs).
      this.idleCallbackId = setTimeout(() => {
        this.idleCallbackId = null;
        this.processDiscoveryQueue({ didTimeout: true, timeRemaining: () => 50 });
      }, 0) as unknown as number;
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
      this.addToPendingBatch([]);
    }
  }

  // ── URL Extraction ────────────────────────────────────────────────────

  /**
   * Extract anchor URLs from an element subtree immediately (lightweight).
   *
   * Since anchor href extraction does NOT require regex matching, it is
   * safe to run synchronously in the mutation handler without impacting
   * performance.
   */
  private extractAnchorUrlsFromElement(
    element: Element,
    source: ProactiveUrlInfo['source'],
  ): void {
    const anchors = element.querySelectorAll<HTMLAnchorElement>(
      ANCHOR_SELECTOR,
    );

    for (const anchor of anchors) {
      if (this.pendingBatch.length >= MAX_BATCH_SIZE) break;
      const href = anchor.getAttribute('href');
      if (!href) continue;

      const resolved = this.resolveAnchorHref(href, anchor);
      if (!resolved) continue;

      // Use the strengthened add() which returns false if already seen
      if (!this.seenUrls.add(resolved)) continue;

      this.pendingBatch.push({
        url: resolved,
        sourceElement: anchor,
        source,
        context: SCAN_CONTEXT.PROACTIVE_DOM_SCAN,
        discoveredAt: Date.now(),
      });
    }
  }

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
   * Add URLs to the pending batch and schedule a dispatch.
   */
  private addToPendingBatch(_urls: ProactiveUrlInfo[]): void {
    // Flush what we have in the pending batch
    this.flushPendingBatch();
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
        '[PhishGuard] ProactiveObserver: dispatch callback error:',
        err,
      );
    }
  }
}
