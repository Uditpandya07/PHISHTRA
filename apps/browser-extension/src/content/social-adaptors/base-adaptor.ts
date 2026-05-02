/**
 * Base social app adaptor interface and abstract class (S11-T4).
 *
 * All platform-specific social adaptors (WhatsApp Web, Gmail, Telegram Web)
 * extend this abstract class to provide custom DOM-scraping logic for
 * "as-received" message content before the user interacts with links.
 *
 * # Lifecycle
 *
 * 1. `detect()` — Called once per page load (or URL change) to check if the
 *    adaptor's platform is present in the DOM.
 * 2. `initialize()` — Called if detect() returns `isActive: true`. Sets up
 *    MutationObservers and performs the initial URL extraction sweep.
 * 3. `extractUrls()` — Called periodically by the ProactiveObserver or on DOM
 *    mutations. Returns all discovered URLs from the current DOM state.
 * 4. `destroy()` — Tears down observers and cleans up any injected elements.
 *
 * # Design Principles
 *
 * - Each adaptor is self-contained: it owns its DOM selectors, observers,
 *   and extraction logic. No platform-specific CSS selectors leak into the
 *   main content script.
 * - Adaptors use the shared `extractTextUrls()` utility from the parent
 *   content script for URL regex matching.
 * - Adaptors never fetch or mutate page state beyond injecting Link Shield
 *   badges (delegated to the caller).
 *
 * # Privacy
 *
 * - Only extracted URL strings are returned — message text is discarded.
 * - No raw message content is logged or persisted.
 * - DOM observation is scoped to contain message/email containers only.
 */

import type { SocialPlatform, DetectionResult, ExtractionResult, DetectedUrlInfo, SocialAdaptorConfig } from './types';
import { SeenUrlSet } from '../seen-url-set';
import { DomScanner } from '../dom-scanner';

// ── External Extract Callback ───────────────────────────────────────────────

/**
 * Callback used to extract plain-text URLs from a raw string.
 *
 * This is provided by the caller (ProactiveObserver) and wraps the shared
 * `extractTextUrls()` function, keeping URL regex logic unified.
 */
export type ExtractTextUrlsFn = (text: string) => string[];

// ── Abstract Base Adaptor ───────────────────────────────────────────────────

/**
 * Abstract base class for all social app adaptors.
 *
 * Subclasses must implement:
 * - `platform` — The SocialPlatform enum value.
 * - `detect()` — Synchronous DOM check for platform presence.
 * - `initialize()` — Set up observers and perform initial extraction.
 * - `extractUrls()` — Run extraction on current DOM state.
 * - `destroy()` — Teardown.
 *
 * Sprint 2 (P9): Uses the shared SeenUrlSet for cross-module deduplication
 * instead of an individual per-instance Set<string>.
 */
export abstract class BaseSocialAdaptor {
  /** The platform this adaptor targets. */
  public abstract readonly platform: SocialPlatform;

  /** Whether the adaptor has been initialized. */
  protected _initialized = false;

  /** Whether the adaptor has been destroyed. */
  protected _destroyed = false;

  /** The current configuration for this adaptor. */
  protected _config: SocialAdaptorConfig;

  /** The URL extraction function, provided at initialization time. */
  protected _extractTextUrls: ExtractTextUrlsFn | null = null;

  /**
   * Discovery callback — called whenever new previously-unseen URLs are
   * detected (from MutationObserver mutations or periodic extraction).
   * Set by the adaptor registry to forward URLs to the collector + Link Shield.
   */
  protected _onDiscovery: ((urls: DetectedUrlInfo[]) => void) | null = null;

  /**
   * Shared SeenUrlSet for cross-module deduplication (P9).
   * Replaces the individual per-instance Set<string>.
   */
  protected _seenUrls: SeenUrlSet;

  /**
   * Whether this adaptor owns its SeenUrlSet (true) or received a shared
   * one from the caller (false). When false, destroy() must NOT clear the
   * set, as doing so would affect other systems using the same shared set.
   *
   * P9 Task 9.5: Individual dedup sets are removed when a shared set is
   * provided. The shared set is owned by the content script's module scope
   * and cleared only on page unload.
   */
  private _ownsSeenUrlSet: boolean;

  /** The MutationObserver instance used to watch for new content. */
  protected _observer: MutationObserver | null = null;

  /**
   * Sprint 3 Task 3.5: Reference to the shared DomScanner instance.
   * When set, the adaptor registers its platform-specific container selectors
   * with the DomScanner instead of creating its own MutationObserver.
   * This reduces the total number of MutationObservers from N+1 to exactly 1.
   */
  protected _domScanner: DomScanner | null = null;

  /** Constructor. */
  constructor(config: SocialAdaptorConfig, seenUrlSet?: SeenUrlSet) {
    this._config = config;
    this._ownsSeenUrlSet = seenUrlSet === undefined;
    this._seenUrls = seenUrlSet ?? new SeenUrlSet();
  }


  // ── Abstract Methods ──────────────────────────────────────────────────────

  /**
   * Detect whether this adaptor's platform is present in the current page.
   *
   * This is a synchronous check — it examines `document.body` or known DOM
   * markers to determine if the platform is loaded.
   *
   * @returns A `DetectionResult` indicating whether the adaptor is active.
   */
  abstract detect(): DetectionResult;

  /**
   * Initialize the adaptor.
   *
   * Called immediately after `detect()` returns `isActive: true`.
   * Responsibility: set up MutationObservers and perform the initial
   * URL extraction sweep on the current DOM.
   *
   * @param extractTextUrls - The URL extraction callback to use.
   */
  abstract initialize(extractTextUrls: ExtractTextUrlsFn): void;

  /**
   * Extract all currently-discoverable URLs from the DOM.
   *
   * This is called by the ProactiveObserver on a schedule and/or after
   * DOM mutations. Implementations typically query specific CSS selectors
   * for message/email containers, extract their text content, and run
   * the URL regex on it.
   *
   * @returns An `ExtractionResult` with the discovered URLs.
   */
  abstract extractUrls(): ExtractionResult;

  /**
   * Destroy the adaptor.
   *
   * Tears down MutationObservers, clears internal state, and removes
   * any injected elements from the DOM.
   */
  abstract destroy(): void;

  // ── Shared Helpers ────────────────────────────────────────────────────────

  /**
   * Check if the adaptor is in a usable state.
   */
  get isInitialized(): boolean {
    return this._initialized && !this._destroyed;
  }

  /**
   * Check if the adaptor has been destroyed.
   */
  get isDestroyed(): boolean {
    return this._destroyed;
  }

  /**
   * Update the adaptor's configuration at runtime.
   */
  updateConfig(config: Partial<SocialAdaptorConfig>): void {
    this._config = { ...this._config, ...config };
  }

  /**
   * Set the discovery callback invoked whenever new previously-unseen URLs
   * are detected by this adaptor (MutationObserver mutations, periodic
   * extraction, initial sweep).
   *
   * The callback is called once per batch of newly-discovered URLs with the
   * full array of `DetectedUrlInfo` objects. This allows the caller (the
   * SocialAdaptorManager registry) to forward URLs immediately to the
   * debounced collector and Link Shield badge injector.
   *
   * @param callback - Called with newly discovered DetectedUrlInfo[].
   */
  setDiscoveryCallback(callback: (urls: DetectedUrlInfo[]) => void): void {
    this._onDiscovery = callback;
  }

  /**
   * Sprint 3 Task 3.5: Set the shared DomScanner instance.
   *
   * When set, the adaptor registers its platform-specific container selectors
   * with the DomScanner via `registerContainerSelectors()` instead of creating
   * its own MutationObserver. This reduces the total number of MutationObservers
   * from N+1 (one per adaptor + one for DomScanner) to exactly 1.
   *
   * Call this BEFORE `initialize()` so the selectors are registered before
   * the DomScanner's MutationObserver starts processing mutations.
   *
   * @param domScanner - The shared DomScanner instance.
   */
  setDomScanner(domScanner: DomScanner): void {
    this._domScanner = domScanner;
  }

  /**
   * Sprint 3 Task 3.5: Register platform-specific container selectors with
   * the shared DomScanner.
   *
   * Subclasses override this to register their platform-specific CSS selectors
   * (e.g., `.message-in` for WhatsApp, `.gs` for Gmail) with the DomScanner.
   * When the DomScanner's single MutationObserver detects new elements matching
   * these selectors, the provided callback is invoked with the matching element.
   *
   * This is called automatically by `useSharedDomScanner()` during initialization.
   * Subclasses should call `useSharedDomScanner()` instead of `startMutationObserver()`
   * when a DomScanner is available.
   *
   * @returns An array of [selector, callback] tuples to register.
   */
  protected abstract getContainerSelectors(): Array<[string, (element: Element) => void]>;

  /**
   * Sprint 3 Task 3.5: Use the shared DomScanner instead of creating a
   * private MutationObserver.
   *
   * Registers the adaptor's platform-specific container selectors with the
   * DomScanner. When the DomScanner's single MutationObserver detects new
   * elements matching these selectors, the adaptor's onContainerMutation()
   * method is invoked.
   *
   * Call this in `initialize()` when `this._domScanner` is available, instead
   * of calling `startMutationObserver()`.
   */
  protected useSharedDomScanner(): void {
    if (!this._domScanner || !this._config.enabled) return;

    const selectors = this.getContainerSelectors();
    for (const [selector, callback] of selectors) {
      this._domScanner.registerContainerSelector(selector, callback);
    }
  }

  /**
   * Extract URLs from the text content of a set of DOM elements.
   *
   * Filters out already-seen URLs and returns `DetectedUrlInfo` objects
   * with the source element attached.
   *
   * @param elements - The DOM elements whose text to scan.
   * @param sourceLabel - Label for the source type (e.g. 'message' or 'initial-scan').
   * @returns Array of previously-unseen `DetectedUrlInfo` objects.
   */
  protected extractUrlsFromElements(
    elements: Element[],
    sourceLabel: 'message' | 'initial-scan',
  ): DetectedUrlInfo[] {
    if (!this._extractTextUrls) return [];

    const result: DetectedUrlInfo[] = [];

    for (const el of elements) {
      const text = el.textContent ?? '';
      if (!text) continue;

      const rawUrls = this._extractTextUrls(text);

      for (const rawUrl of rawUrls) {
        // Deduplicate: skip if we have already reported this URL
        if (this._seenUrls.has(rawUrl)) continue;
        this._seenUrls.add(rawUrl);

        result.push({
          url: rawUrl,
          sourceElement: el,
          source: sourceLabel,
        });
      }
    }

    return result;
  }

  /**
   * Extract URLs from the text content of elements matching a CSS selector.
   *
   * Convenience wrapper around `extractUrlsFromElements`.
   *
   * @param containerSelector - CSS selector for message/email containers.
   * @param sourceLabel - Label for the source type.
   * @returns Array of previously-unseen `DetectedUrlInfo` objects.
   */
  protected extractUrlsFromSelector(
    containerSelector: string,
    sourceLabel: 'message' | 'initial-scan',
  ): DetectedUrlInfo[] {
    const elements = Array.from(document.querySelectorAll(containerSelector));
    return this.extractUrlsFromElements(elements, sourceLabel);
  }

  /**
   * Start a MutationObserver on a target container element.
   *
   * The observer calls `onMutation`, which should read the new nodes,
   * extract URLs, and return them. The returned URLs are then reported
   * through the adaptor's own extraction result.
   *
   * @param containerNode - The DOM node to observe.
   * @param onMutation - Callback receiving added Nodes, returning extracted URLs.
   */
  protected startMutationObserver(
    containerNode: Node,
    onMutation: (addedNodes: Node[]) => DetectedUrlInfo[],
  ): void {
    if (this._observer) {
      this._observer.disconnect();
    }

    this._observer = new MutationObserver((mutations) => {
      if (this._destroyed || !this._config.enabled) return;

      const allAdded: Node[] = [];

      for (const mutation of mutations) {
        if (mutation.type === 'childList' && mutation.addedNodes.length > 0) {
      for (let i = 0; i < mutation.addedNodes.length; i++) {
        const node = mutation.addedNodes[i];
        if (node) {
          allAdded.push(node);
        }
      }
        }
      }

      if (allAdded.length === 0) return;

      const newUrls = onMutation(allAdded);

      if (newUrls.length > 0) {
        // Register discovered URLs with the dedup set
        for (const info of newUrls) {
          this._seenUrls.add(info.url);
        }

        // Emit the newly discovered URLs through the discovery callback
        // (wired by SocialAdaptorManager) so they can be forwarded to the
        // debounced collector and Link Shield badge injector in real time.
        if (this._onDiscovery) {
          this._onDiscovery(newUrls);
        }
      }
    });

    this._observer.observe(containerNode, {
      childList: true,
      subtree: true,
    });
  }

  /**
   * Tear down the MutationObserver.
   */
  protected stopObserver(): void {
    if (this._observer) {
      this._observer.disconnect();
      this._observer = null;
    }
  }

  /**
   * P5 Task 5.2: Schedule extraction work during browser idle periods.
   *
   * Chunks the work into `requestIdleCallback` with a fallback to
   * `setTimeout(fn, 16)` for browsers that don't support it (Safari 15.x).
   *
   * This replaces hard delays (`await this._delay(800)`) with idle-time
   * processing. If the DOM content isn't ready yet, the MutationObserver
   * will catch it when it appears.
   *
   * @param extractFn - The extraction function returning newly discovered URLs.
   *                    Should return an empty array if no content is ready yet.
   */
  protected _scheduleIdleExtraction(
    extractFn: () => DetectedUrlInfo[],
  ): void {
    if (this._destroyed) return;

    const doExtract = (): void => {
      if (this._destroyed) return;
      const urls = extractFn();
      if (urls.length > 0 && this._onDiscovery) {
        this._onDiscovery(urls);
      }
    };

    if (typeof (window as unknown as { requestIdleCallback?: unknown }).requestIdleCallback === 'function') {
      (window as unknown as {
        requestIdleCallback: (cb: IdleRequestCallback, opts?: IdleRequestOptions) => number;
      }).requestIdleCallback(
        (deadline: IdleDeadline) => {
          if (deadline.timeRemaining() > 0 || deadline.didTimeout) {
            doExtract();
          } else {
            // Not enough idle time — retry on next idle period
            this._scheduleIdleExtraction(extractFn);
          }
        },
        { timeout: 300 },
      );
    } else {
      // Fallback for browsers without requestIdleCallback
      setTimeout(doExtract, 16);
    }
  }


  /**
   * Reset the seen-URLs set (e.g., on re-initialization).
   *
   * P9 Task 9.5: Only clears the set if this adaptor OWNS it (i.e., it
   * created its own instance rather than receiving a shared one). When a
   * shared SeenUrlSet is provided, clearing it would affect all other
   * systems (UrlExtractor, ProactiveObserver, DomScanner) that share the
   * same set. The shared set is owned by the content script's module scope
   * and is cleared only on page unload.
   */
  protected resetSeenUrls(): void {
    if (this._ownsSeenUrlSet) {
      this._seenUrls.clear();
    }
  }

}
