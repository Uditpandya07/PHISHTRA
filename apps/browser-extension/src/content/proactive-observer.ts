/**
 * Proactive Observer — Real-time DOM Mutation Observer for Link Shield.
 *
 * S11-T1: Implement Real-time DOM Mutation Observer
 *
 * Monitors the DOM for both `<a>` anchor tags AND text-URLs embedded inside
 * message bubbles (WhatsApp Web, Gmail, Slack, Telegram, etc.). Uses an
 * IntersectionObserver to detect when elements enter the viewport, so URLs
 * are extracted "instantly as they are rendered" — without delay.
 *
 * # How It Works
 *
 * 1. On initialization, scans existing DOM content for anchor tags and text
 *    nodes containing URLs.
 * 2. Sets up a MutationObserver that watches for newly added nodes (via
 *    dynamic content loading in SPA-style messaging apps) and detects both
 *    new `<a>` elements and text node additions in specific containers.
 * 3. Sets up an IntersectionObserver that observes elements only when they
 *    are actually in the viewport. This prevents wasteful scanning of
 *    off-screen content that the user hasn't seen yet.
 * 4. Deduplicates URLs across batches to avoid re-scanning.
 * 5. Dispatches discovered URLs to the provided callback (which should
 *    forward them to the background scanner service).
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
 * Prevents flooding the background service worker.
 */
const DISPATCH_THROTTLE_MS = 200;

/**
 * Maximum batch size for a single dispatch.
 */
const MAX_BATCH_SIZE = 50;

/**
 * IntersectionObserver root margin: start scanning slightly before the
 * element enters the viewport (100px top/bottom, 50px left/right).
 */
const INTERSECTION_MARGIN = '100px 50px';

// ── URL Deduplication ──────────────────────────────────────────────────────

/**
 * Simple in-memory deduplication set.
 * Tracks which URLs have been seen during the current session.
 * Cleared when the observer is destroyed.
 */
class SeenUrlSet {
  private readonly seen = new Set<string>();

  /** Returns true if the URL was already seen. */
  has(url: string): boolean {
    return this.seen.has(url);
  }

  /** Marks a URL as seen. */
  add(url: string): void {
    this.seen.add(url);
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

  // Bound handlers for cleanup
  private readonly boundMutationHandler: MutationCallback;
  private readonly boundIntersectionHandler: IntersectionObserverCallback;

  constructor(callback: ProactiveUrlCallback) {
    this.callback = callback;

    // Bind handlers once so we can remove them on destroy
    this.boundMutationHandler = this.handleMutations.bind(this);
    this.boundIntersectionHandler = this.handleIntersections.bind(this);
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

    // Load configuration from storage
    await this.loadConfig();

    // If scanning is disabled, bail out
    if (!this.config.scanEnabled || !this.config.autoScanLinks) {
      // Still mark as initialized so we don't re-attempt
      this.initialized = true;
      return;
    }

    // 1. Scan existing DOM for anchors and text-URLs
    this.scanExistingDom();

    // 2. Set up MutationObserver for dynamic content
    this.startMutationObserver();

    // 3. Set up IntersectionObserver for viewport-aware detection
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

  // ── Existing DOM Scan ─────────────────────────────────────────────────

  /**
   * Scan the existing (already-rendered) DOM for anchors and text-URLs.
   * This covers content that was loaded before the observer was initialized.
   */
  private scanExistingDom(): void {
    try {
      const batch: ProactiveUrlInfo[] = [];

      // 1. Extract from anchor elements
      const anchors = document.querySelectorAll<HTMLAnchorElement>(
        ANCHOR_SELECTOR,
      );
      for (const anchor of anchors) {
        if (batch.length >= MAX_BATCH_SIZE) break;
        const href = anchor.getAttribute('href');
        if (!href) continue;

        const resolved = this.resolveAnchorHref(href, anchor);
        if (!resolved || !this.isNewUrl(resolved)) continue;

        batch.push({
          url: resolved,
          sourceElement: anchor,
          source: 'initial-scan',
          context: SCAN_CONTEXT.PROACTIVE_DOM_SCAN,
          discoveredAt: Date.now(),
        });
      }

      // 2. Extract text-URLs from visible text nodes
      const textUrls = this.extractTextUrlsFromDom(
        document.body,
        MAX_BATCH_SIZE - batch.length,
        'initial-scan',
      );
      batch.push(...textUrls);

      if (batch.length > 0) {
        this.dispatchBatch(batch);
      }
    } catch (err) {
      // Never let a DOM scan crash the content script
      console.warn('[PhishGuard] ProactiveObserver: initial scan error:', err);
    }
  }

  // ── MutationObserver ──────────────────────────────────────────────────

  /**
   * Start the MutationObserver to detect dynamically added content.
   * Watches the entire document body for added nodes.
   */
  private startMutationObserver(): void {
    try {
      this.mutationObserver = new MutationObserver(this.boundMutationHandler);

      this.mutationObserver.observe(document.body, {
        childList: true, // Watch for added/removed child nodes
        subtree: true, // Watch the entire subtree
        characterData: false, // We don't need character-level changes
      });
    } catch (err) {
      console.warn(
        '[PhishGuard] ProactiveObserver: failed to start MutationObserver:',
        err,
      );
    }
  }

  /**
   * Handle mutations: extract URLs from added nodes.
   */
  private handleMutations(mutations: MutationRecord[]): void {
    if (this.destroyed) return;

    const batch: ProactiveUrlInfo[] = [];

    for (const mutation of mutations) {
      if (this.destroyed) return;

      for (const node of mutation.addedNodes) {
        if (batch.length >= MAX_BATCH_SIZE) break;

        // Case 1: Added element node — check for anchors and text content
        if (node.nodeType === Node.ELEMENT_NODE) {
          const element = node as Element;

          // Extract from anchor elements inside the added subtree
          const anchors = element.querySelectorAll<HTMLAnchorElement>(
            ANCHOR_SELECTOR,
          );
          for (const anchor of anchors) {
            if (batch.length >= MAX_BATCH_SIZE) break;
            const href = anchor.getAttribute('href');
            if (!href) continue;

            const resolved = this.resolveAnchorHref(href, anchor);
            if (!resolved || !this.isNewUrl(resolved)) continue;

            batch.push({
              url: resolved,
              sourceElement: anchor,
              source: 'anchor',
              context: SCAN_CONTEXT.PROACTIVE_DOM_SCAN,
              discoveredAt: Date.now(),
            });
          }

          // Extract text-URLs from the element's text content
          if (batch.length < MAX_BATCH_SIZE) {
            const textUrls = this.extractTextUrlsFromElement(
              element,
              MAX_BATCH_SIZE - batch.length,
              'anchor',
            );
            batch.push(...textUrls);
          }
        }

        // Case 2: Added text node — extract URLs directly
        if (node.nodeType === Node.TEXT_NODE) {
          if (batch.length < MAX_BATCH_SIZE) {
            const textUrls = this.extractTextUrlsFromTextNode(
              node as Text,
              MAX_BATCH_SIZE - batch.length,
              'text',
            );
            batch.push(...textUrls);
          }
        }
      }
    }

    if (batch.length > 0) {
      this.addToPendingBatch(batch);
    }
  }

  // ── IntersectionObserver ──────────────────────────────────────────────

  /**
   * Start the IntersectionObserver to detect viewport-rendered content.
   * Observes elements as they enter the viewport to scan their text URLs.
   */
  private startIntersectionObserver(): void {
    try {
      if (typeof IntersectionObserver === 'undefined') {
        // Not all environments (e.g., some test runners) have IntersectionObserver
        return;
      }

      this.intersectionObserver = new IntersectionObserver(
        this.boundIntersectionHandler,
        {
          rootMargin: INTERSECTION_MARGIN,
          threshold: 0,
        },
      );

      // Observe all existing text-containing elements in the viewport
      this.observeVisibleElements();
    } catch (err) {
      console.warn(
        '[PhishGuard] ProactiveObserver: failed to start IntersectionObserver:',
        err,
      );
    }
  }

  /**
   * Handle intersection entries: when elements enter the viewport,
   * extract text-URLs from them.
   */
  private handleIntersections(
    entries: IntersectionObserverEntry[],
  ): void {
    if (this.destroyed) return;

    const batch: ProactiveUrlInfo[] = [];

    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      if (batch.length >= MAX_BATCH_SIZE) break;

      const element = entry.target;

      // For anchor elements, check href
      if (
        element instanceof HTMLAnchorElement &&
        element.getAttribute('href')
      ) {
        const href = element.getAttribute('href')!;
        const resolved = this.resolveAnchorHref(href, element);
        if (resolved && this.isNewUrl(resolved)) {
          batch.push({
            url: resolved,
            sourceElement: element,
            source: 'text',
            context: SCAN_CONTEXT.PROACTIVE_DOM_SCAN,
            discoveredAt: Date.now(),
          });
        }
      }

      // Extract text-URLs from the element
      if (batch.length < MAX_BATCH_SIZE) {
        const textUrls = this.extractTextUrlsFromElement(
          element,
          MAX_BATCH_SIZE - batch.length,
          'text',
        );
        batch.push(...textUrls);
      }

      // Stop observing this element once it has been scanned
      this.intersectionObserver?.unobserve(element);
    }

    if (batch.length > 0) {
      this.addToPendingBatch(batch);
    }
  }

  /**
   * Find elements that likely contain text content and observe them.
   * Skips elements that are already observed.
   */
  private observeVisibleElements(): void {
    if (!this.intersectionObserver) return;

    // Observe elements that commonly contain text content
    const textContainerSelectors = [
      'div', 'span', 'p', 'li', 'td', 'th', 'blockquote',
      'section', 'article', 'pre', 'code',
    ];

    for (const selector of textContainerSelectors) {
      try {
        const elements = document.querySelectorAll(selector);
        for (const el of elements) {
          // Skip empty elements and script/style elements
          if (
            !el.textContent ||
            el.textContent.trim().length === 0 ||
            el.tagName === 'SCRIPT' ||
            el.tagName === 'STYLE'
          ) {
            continue;
          }

          this.intersectionObserver.observe(el);
        }
      } catch {
        // If a selector fails, skip it
      }
    }
  }

  // ── Text URL Extraction from DOM ──────────────────────────────────────

  /**
   * Extract text-URLs from the DOM by walking text nodes.
   *
   * @param root - The root element to scan.
   * @param limit - Maximum number of URLs to extract.
   * @param source - The source label for the extracted URLs.
   * @returns Array of ProactiveUrlInfo with text-URLs.
   */
  private extractTextUrlsFromDom(
    root: Element,
    limit: number,
    source: ProactiveUrlInfo['source'],
  ): ProactiveUrlInfo[] {
    if (limit <= 0 || !root) return [];

    const result: ProactiveUrlInfo[] = [];
    const walker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_TEXT,
      null,
    );

    let node: Text | null;
    while ((node = walker.nextNode() as Text | null) !== null) {
      if (result.length >= limit) break;

      const parent = node.parentElement;
      if (!parent || this.shouldSkipTextNode(parent)) continue;

      const textUrls = this.extractTextUrlsFromTextNode(node, limit - result.length, source);
      result.push(...textUrls);
    }

    return result;
  }

  /**
   * Extract text-URLs from a single text node.
   */
  private extractTextUrlsFromTextNode(
    textNode: Text,
    limit: number,
    source: ProactiveUrlInfo['source'],
  ): ProactiveUrlInfo[] {
    if (limit <= 0 || !textNode.textContent) return [];

    const parent = textNode.parentElement;
    if (!parent) return [];

    const matches = extractTextUrls(textNode.textContent);
    if (matches.length === 0) return [];

    const result: ProactiveUrlInfo[] = [];
    for (const url of matches) {
      if (result.length >= limit) break;
      if (!this.isNewUrl(url)) continue;

      result.push({
        url,
        sourceElement: parent,
        source,
        context: SCAN_CONTEXT.PROACTIVE_DOM_SCAN,
        discoveredAt: Date.now(),
      });
    }

    return result;
  }

  /**
   * Extract text-URLs from an element's text content.
   * Different from extractTextUrlsFromDom because it uses element.textContent
   * rather than walking child text nodes.
   */
  private extractTextUrlsFromElement(
    element: Element,
    limit: number,
    source: ProactiveUrlInfo['source'],
  ): ProactiveUrlInfo[] {
    if (limit <= 0) return [];

    const text = element.textContent;
    if (!text || text.trim().length === 0) return [];

    const matches = extractTextUrls(text);
    if (matches.length === 0) return [];

    const result: ProactiveUrlInfo[] = [];
    for (const url of matches) {
      if (result.length >= limit) break;
      if (!this.isNewUrl(url)) continue;

      result.push({
        url,
        sourceElement: element,
        source,
        context: SCAN_CONTEXT.PROACTIVE_DOM_SCAN,
        discoveredAt: Date.now(),
      });
    }

    return result;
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

  /**
   * Check whether a URL is new (not seen before in this session).
   * Also marks it as seen if it is new.
   */
  private isNewUrl(url: string): boolean {
    if (this.seenUrls.has(url)) {
      return false;
    }
    this.seenUrls.add(url);
    return true;
  }

  /**
   * Determine whether a text node's parent should be skipped.
   * Skips script, style, SVG, and other non-content elements.
   */
  private shouldSkipTextNode(parent: Element): boolean {
    const tag = parent.tagName;
    return (
      tag === 'SCRIPT' ||
      tag === 'STYLE' ||
      tag === 'SVG' ||
      tag === 'NOSCRIPT' ||
      tag === 'IFRAME' ||
      tag === 'TEMPLATE' ||
      tag === 'META' ||
      tag === 'LINK'
    );
  }

  // ── Batching and Dispatch ─────────────────────────────────────────────

  /**
   * Add URLs to the pending batch and schedule a dispatch.
   */
  private addToPendingBatch(urls: ProactiveUrlInfo[]): void {
    this.pendingBatch.push(...urls);

    // If we exceed MAX_BATCH_SIZE, dispatch immediately
    if (this.pendingBatch.length >= MAX_BATCH_SIZE) {
      this.flushPendingBatch();
      return;
    }

    // Schedule a throttled dispatch
    if (this.dispatchTimer === null) {
      this.dispatchTimer = setTimeout(() => {
        this.dispatchTimer = null;
        this.flushPendingBatch();
      }, DISPATCH_THROTTLE_MS);
    }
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
