/**
 * Gmail social adaptor (S11-T4).
 *
 * Proactive DOM adaptor for Gmail that detects and extracts URLs from
 * email bodies as they are opened in the reading pane. Supports both
 * the standard Gmail web interface (mail.google.com) and Google Inbox
 * (legacy) patterns.
 *
 * # Detection Strategy
 *
 * Gmail renders email bodies inside iframes with specific class markers.
 * The adaptor:
 *
 * 1. Checks for Gmail's distinctive DOM markers:
 *    - `div[role="main"]` containing Gmail's toolbar
 *    - `.nH` (email content container class)
 *    - `div[role="listbox"]` (message list)
 * 2. When an email is opened, scans the email body for URLs.
 * 3. Watches the email content area for new emails being opened
 *    via MutationObserver on the email thread container.
 *
 * # Selector Notes
 *
 * Gmail uses a complex DOM structure with dynamic CSS class names.
 * The selectors used here target role-based attributes rather than
 * class names where possible, as roles are more stable across Gmail
 * updates. Key zones:
 *
 * - Email thread container: `div[role="main"]`
 * - Individual email cards: `.gs` or `.h7`
 * - Email body content: `.a3s` (letter-spacing class on message body)
 * - Anchors in email: `a[href^="http"]` within the body area
 * - Deep-nested content (S13 refinement):
 *   - `.gmail_quote` — quoted/forwarded text in replies
 *   - `.im` — inline message content within threads
 *   - `.ADm` — expanded email detail areas
 *   - `div[dir="ltr"]` within body containers — inline text blocks
 *   - `[data-message-id]` — individual message sections
 *
 * # Performance (S13 refinement)
 *
 * Text-URL extraction is chunked across `requestIdleCallback` idle
 * periods to avoid blocking the main thread during large email thread
 * scans. The MutationObserver handler also defers heavy extraction to
 * idle time.
 *
 * # Privacy
 *
 * - Only extracted URL strings are returned — email subject lines and
 *   body text are discarded and never stored or logged.
 * - The MutationObserver observes only the email content container,
 *   not the entire document (e.g., search results, contacts sidebar).
 * - No raw email content is exposed outside the adaptor pipeline.
 */

import { BaseSocialAdaptor, type ExtractTextUrlsFn } from './base-adaptor';
import {
  SocialPlatform,
  type DetectionResult,
  type ExtractionResult,
  type DetectedUrlInfo,
  type SocialAdaptorConfig,
} from './types';

// ── CSS Selectors ──────────────────────────────────────────────────────────

// Gmail's main content area selector (stable role-based attribute)
const GMAIL_MAIN_SELECTOR = 'div[role="main"]';

// Selector for the email thread container (holds all messages in a thread)
const GMAIL_THREAD_SELECTOR = 'div[role="main"]';

// Selector for individual email cards within a thread
// .gs and .h7 are common Gmail email card selectors
const GMAIL_EMAIL_CARD_SELECTOR = '.gs, .h7';

// Selector for the email body content area
// .a3s is a well-known Gmail CSS class for message body content
// .a3s.aiL targets Gmail's modern email body rendering
// .ii.gt targets Gmail's newer email body wrapper (2024+ UI refresh)
// S13 final refinement: add .ii.gt for modern Gmail DOM structure support.
// Gmail's 2024+ UI uses .ii.gt as the primary email body container in
// some rendering paths, replacing or supplementing the traditional .a3s.
const GMAIL_BODY_SELECTOR = '.a3s, .a3s.aiL, .ii.gt, div[role="article"]';
const GMAIL_DEEP_BODY_SELECTOR =
  '.a3s, .a3s.aiL, .ii.gt, div[role="article"], ' +
  '.a3s .gmail_quote, .a3s .im, .a3s .ADm, .a3s div[dir="ltr"], ' +
  '.ii.gt .gmail_quote, .ii.gt .im, .ii.gt .ADm, .ii.gt div[dir="ltr"]';

// Selector for direct anchor elements with HTTP/HTTPS href in email bodies
const GMAIL_BODY_ANCHOR_SELECTOR = '.a3s a[href^="http"], .ii.gt a[href^="http"], div[role="article"] a[href^="http"]';
const GMAIL_DEEP_BODY_ANCHOR_SELECTOR =
  '.a3s a[href^="http"], .a3s .gmail_quote a[href^="http"], ' +
  '.a3s .im a[href^="http"], .a3s .ADm a[href^="http"], ' +
  '.a3s [data-message-id] a[href^="http"], ' +
  '.ii.gt a[href^="http"], .ii.gt .gmail_quote a[href^="http"], ' +
  '.ii.gt .im a[href^="http"], .ii.gt .ADm a[href^="http"], ' +
  '.ii.gt [data-message-id] a[href^="http"]';


// Selector for individual message sections identified by data attribute
const GMAIL_MESSAGE_SECTION_SELECTOR = '[data-message-id]';

// Selector for Gmail's message list (inbox list)
const GMAIL_MESSAGE_LIST_SELECTOR = 'div[role="listbox"]';


// ── Fallback Detection ─────────────────────────────────────────────────────

// Gmail's URL pattern
const GMAIL_URL_PATTERN = 'mail.google.com';

// ── Known Class Name Markers ───────────────────────────────────────────────

/**
 * CSS classes that indicate Gmail's content area.
 */
const GMAIL_KNOWN_CLASSES = ['nH', 'bkK'];

// ── Gmail Adaptor ─────────────────────────────────────────────────────────

/**
 * Adaptor for extracting URLs from Gmail email bodies.
 */
export class GmailAdaptor extends BaseSocialAdaptor {
  public readonly platform = SocialPlatform.Gmail;

  /**
   * Cached reference to the email content container.
   */
  private _emailContainer: Element | null = null;

  /**
   * Pending idle callback handle for chunked extraction cleanup.
   */
  private _idleCallbackId: number | null = null;

  /**
   * Abort controller for cancelling in-flight chunked extraction.
   */
  private _extractionAbortController: AbortController | null = null;

  constructor(config: SocialAdaptorConfig) {
    super(config);
  }


  // ── Detection ───────────────────────────────────────────────────────────

  /**
   * Detect whether the current page is Gmail.
   *
   * Checks both DOM markers and the page URL.
   */
  detect(): DetectionResult {
    const confidence = this._detectConfidence();

    return {
      isActive: confidence > 0.5,
      confidence,
    };
  }

  /**
   * Calculate detection confidence (0.0 - 1.0).
   */
  private _detectConfidence(): number {
    let score = 0;

    // Check URL pattern
    const hostname = window.location.hostname.toLowerCase();
    if (hostname === 'mail.google.com') {
      score += 0.5;
    } else if (hostname.includes('google.com')) {
      score += 0.2;

      // Check path for mail indicator
      const path = window.location.pathname.toLowerCase();
      if (path.includes('mail') || path.includes('inbox')) {
        score += 0.1;
      }
    }

    // Check for Gmail's main content area
    const mainArea = document.querySelector(GMAIL_MAIN_SELECTOR);
    if (mainArea) {
      score += 0.2;

      // Check for known Gmail CSS classes
      for (const cls of GMAIL_KNOWN_CLASSES) {
        if (mainArea.classList.contains(cls)) {
          score += 0.15;
        }
      }
    }

    // Check for Gmail's message list
    const messageList = document.querySelector(GMAIL_MESSAGE_LIST_SELECTOR);
    if (messageList) {
      score += 0.2;
    }

    // Check for email body elements (very high confidence)
    const emailBodies = document.querySelectorAll(GMAIL_BODY_SELECTOR);
    if (emailBodies.length > 0) {
      score += 0.3;
    }

    return Math.min(score, 1.0);
  }

  // ── Initialization ──────────────────────────────────────────────────────

  initialize(extractTextUrls: ExtractTextUrlsFn): void {
    if (this._initialized || this._destroyed) return;

    this._extractTextUrls = extractTextUrls;
    this._initialized = true;

    // Perform an initial sweep of any already-open emails
    void this._performInitialSweep();

    // Set up a MutationObserver on the email thread area
    this._setupEmailObserver();
  }

  /**
   * Perform the initial URL extraction sweep of any currently open email.
   *
   * Uses `requestIdleCallback` to process the heavy text-URL extraction
   * across idle periods, ensuring the main thread stays responsive during
   * large email thread scans (S13 refinement).
   */
  private async _performInitialSweep(): Promise<void> {
    if (!this._config.enabled || !this._config.scanMessageBubbles) return;

    // Wait for dynamic content to fully render
    await this._delay(800);

    // S13: Defer heavy extraction to idle time to avoid blocking FPS
    // during initial page load with multiple open emails.
    this._scheduleIdleExtraction(() => {
      const urls = this._extractFromOpenEmails();
      for (const info of urls) {
        this._seenUrls.add(info.url);
      }
      return urls;
    });
  }

  /**
   * Schedule extraction work during browser idle periods.
   *
   * Chunks the work into `requestIdleCallback` with a fallback to
   * `setTimeout(fn, 0)` for browsers that don't support it (Safari).
   *
   * @param extractFn - The extraction function returning newly discovered URLs.
   */
  private _scheduleIdleExtraction(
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
      this._idleCallbackId = (window as unknown as {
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
      setTimeout(doExtract, 0);
    }
  }


  // ── URL Extraction ──────────────────────────────────────────────────────

  extractUrls(): ExtractionResult {
    if (this._destroyed || !this._initialized) {
      return { urls: [], isComplete: true, containersScanned: 0 };
    }

    if (!this._config.enabled || !this._config.scanMessageBubbles) {
      return { urls: [], isComplete: true, containersScanned: 0 };
    }

    const urls = this._extractFromOpenEmails();

    // Count how many email cards we scanned
    const emailCards = document.querySelectorAll(GMAIL_EMAIL_CARD_SELECTOR);

    return {
      urls,
      isComplete: true,
      containersScanned: emailCards.length,
    };
  }

  /**
   * Extract URLs from all currently-open email bodies, including those
   * contained within sandboxed iframes.
   *
   * S13 final refinement: Gmail often isolates message bodies in iframes.
   * This function now iterates through all iframes on the page and
   * attempts to extract URLs from their content documents if accessible.
   *
   * @returns Newly discovered DetectedUrlInfo objects.
   */
  private _extractFromOpenEmails(): DetectedUrlInfo[] {
    if (!this._extractTextUrls) return [];

    const result: DetectedUrlInfo[] = [];

    // 1. Extract from the main document
    result.push(...this._extractFromDocument(document));

    // 2. Extract from all iframes (S13 refinement for modern Gmail)
    const iframes = Array.from(document.querySelectorAll('iframe'));
    for (const iframe of iframes) {
      try {
        // Attempt to access the internal document of the iframe.
        // This will only work if the iframe is same-origin (e.g. mail.google.com/data...).
        const doc = iframe.contentDocument || (iframe.contentWindow?.document);
        if (doc) {
          const iframeUrls = this._extractFromDocument(doc);
          result.push(...iframeUrls);
        }
      } catch (err) {
        // Cross-origin iframes will throw — this is expected and safe to skip
        // as the content script running inside those frames will handle them.
      }
    }

    return result;
  }

  /**
   * Helper to extract URLs from a specific Document or ShadowRoot.
   *
   * @param root - The document or shadow root to scan.
   * @returns Newly discovered DetectedUrlInfo objects.
   */
  private _extractFromDocument(root: Document | ShadowRoot | HTMLDocument): DetectedUrlInfo[] {
    if (!this._extractTextUrls) return [];
    const result: DetectedUrlInfo[] = [];

    // Strategy 1: Extract from email body text
    const bodyElements = Array.from(
      root.querySelectorAll(GMAIL_DEEP_BODY_SELECTOR),
    );

    for (const bodyEl of bodyElements) {
      if (bodyEl.matches('.a3s, .a3s.aiL') && this._hasDeepChildProcessed(bodyEl)) {
        continue;
      }

      const textUrls = this._extractTextUrls(bodyEl.textContent ?? '');
      for (const rawUrl of textUrls) {
        if (this._seenUrls.has(rawUrl)) continue;
        this._seenUrls.add(rawUrl);
        console.log(`[PhishGuard] Gmail Discovery Pulse: Found potential threat URL: ${rawUrl}`);
        result.push({
          url: rawUrl,
          sourceElement: bodyEl,
          source: 'message',
        });
      }
    }

    // Strategy 2: Extract href from anchor elements
    const anchors = Array.from(
      root.querySelectorAll(GMAIL_DEEP_BODY_ANCHOR_SELECTOR),
    ) as HTMLAnchorElement[];

    for (const anchor of anchors) {
      const href = anchor.href;
      if (!href || (!href.startsWith('http://') && !href.startsWith('https://'))) continue;

      if (this._seenUrls.has(href)) continue;
      this._seenUrls.add(href);
      result.push({
        url: href,
        sourceElement: anchor,
        source: 'message',
      });
    }

    return result;
  }

  /**
   * Check if a top-level body element (`a3s`) has already had its content
   * captured through deep-nested child selectors (`.gmail_quote`, `.im`,
   * `.ADm`, `div[dir="ltr"]`).
   *
   * This prevents double-counting URLs that appear in both the parent
   * `.a3s` text and in the deep child text.
   *
   * @param bodyEl - A `.a3s` or `.a3s.aiL` element.
   * @returns `true` if at least one deep child selector matches within
   *          the element, indicating child-level extraction is sufficient.
   */
  private _hasDeepChildProcessed(bodyEl: Element): boolean {
    return (
      bodyEl.querySelector('.gmail_quote') !== null ||
      bodyEl.querySelector('.im') !== null ||
      bodyEl.querySelector('.ADm') !== null ||
      bodyEl.querySelector('div[dir="ltr"]') !== null
    );
  }


  /**
   * Extract URLs from newly-added DOM nodes (email opened or loaded).
   *
   * Called by the MutationObserver when new content appears in the
   * email thread area.
   *
   * @param addedNodes - The newly-added DOM nodes.
   * @returns Newly discovered DetectedUrlInfo objects.
   */
  private _extractUrlsFromAddedNodes(addedNodes: Node[]): DetectedUrlInfo[] {
    if (!this._extractTextUrls) return [];

    const result: DetectedUrlInfo[] = [];

    for (const node of addedNodes) {
      if (!(node instanceof Element)) continue;

      // 1. If the element itself is a document-like structure (e.g. iframe content)
      // we scan it. But usually nodes are added to our main document.

      // 2. Scan the node itself and its children in the current document
      // We wrap the node in a temporary fragment if it's not a document
      // or just use it as a query root.
      const nodeUrls = this._extractFromDocument(node as unknown as Document);
      result.push(...nodeUrls);

      // 3. If the added node is an iframe, attempt to scan its content
      if (node instanceof HTMLIFrameElement) {
        try {
          const doc = node.contentDocument || node.contentWindow?.document;
          if (doc) {
            result.push(...this._extractFromDocument(doc));
          }
        } catch {
          // Cross-origin
        }
      }

      // 4. Also scan for any child iframes within the added node
      const childIframes = node.querySelectorAll('iframe');
      for (const iframe of Array.from(childIframes)) {
        try {
          const doc = iframe.contentDocument || iframe.contentWindow?.document;
          if (doc) {
            result.push(...this._extractFromDocument(doc));
          }
        } catch {
          // Cross-origin
        }
      }
    }

    return result;
  }

  /**
   * Check if an element is a Gmail email body container.
   *
   * S13: Also recognizes deep-nested containers for mutation observation.
   */
  private _isEmailBody(el: Element): boolean {
    return (
      el.matches(GMAIL_BODY_SELECTOR) ||
      el.matches(GMAIL_DEEP_BODY_SELECTOR) ||
      el.classList.contains('a3s')
    );
  }


  // ── Mutation Observer ──────────────────────────────────────────────────

  /**
   * Set up a MutationObserver on the Gmail thread container.
   *
   * Gmail updates the thread container when a new email is opened
   * or when additional messages load in a thread. We observe the
   * `div[role="main"]` area for new email body elements.
   */
  private _setupEmailObserver(): void {
    const tryObserve = (): void => {
      const mainArea = document.querySelector(GMAIL_MAIN_SELECTOR);

      if (mainArea && mainArea instanceof Node) {
        this._emailContainer = mainArea;

        this.startMutationObserver(
          mainArea as Node,
          (addedNodes) => this._extractUrlsFromAddedNodes(addedNodes),
        );
      }
    };

    // Try immediately
    tryObserve();

    // Retry after a delay for slower-loading Gmail instances
    if (!this._emailContainer) {
      setTimeout(tryObserve, 2000);
    }
  }

  // ── Destruction ─────────────────────────────────────────────────────────

  destroy(): void {
    if (this._destroyed) return;

    this._destroyed = true;
    this._initialized = false;
    this._emailContainer = null;

    // Cancel any pending idle callback to avoid processing after teardown
    if (this._idleCallbackId !== null) {
      if (typeof (window as unknown as { cancelIdleCallback?: unknown }).cancelIdleCallback === 'function') {
        (window as unknown as {
          cancelIdleCallback: (id: number) => void;
        }).cancelIdleCallback(this._idleCallbackId);
      }
      this._idleCallbackId = null;
    }

    // Abort any in-flight chunked extraction
    if (this._extractionAbortController) {
      this._extractionAbortController.abort();
      this._extractionAbortController = null;
    }

    this.stopObserver();
    this.resetSeenUrls();
    this._extractTextUrls = null;
  }


  // ── Helpers ─────────────────────────────────────────────────────────────

  /**
   * Utility delay for waiting on async DOM rendering.
   */
  private _delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
