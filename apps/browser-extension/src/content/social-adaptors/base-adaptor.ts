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
   * Set of previously-seen URL strings, used for deduplication.
   * This prevents re-reporting the same URL on successive extraction calls.
   */
  protected _seenUrls: Set<string> = new Set();

  /** The MutationObserver instance used to watch for new content. */
  protected _observer: MutationObserver | null = null;

  /** Constructor. */
  constructor(config: SocialAdaptorConfig) {
    this._config = config;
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
   * Reset the seen-URLs set (e.g., on re-initialization).
   */
  protected resetSeenUrls(): void {
    this._seenUrls.clear();
  }
}
