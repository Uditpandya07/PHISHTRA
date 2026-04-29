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
const GMAIL_BODY_SELECTOR = '.a3s, .a3s.aiL';

// Selector for direct anchor elements with HTTP/HTTPS href in email bodies
const GMAIL_BODY_ANCHOR_SELECTOR = '.a3s a[href^="http"]';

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
   */
  private async _performInitialSweep(): Promise<void> {
    if (!this._config.enabled || !this._config.scanMessageBubbles) return;

    // Wait for dynamic content to fully render
    await this._delay(800);

    const urls = this._extractFromOpenEmails();
    for (const info of urls) {
      this._seenUrls.add(info.url);
    }

    // Emit through the discovery callback so the collector and
    // Link Shield badge injector receive these URLs in real time.
    if (this._onDiscovery && urls.length > 0) {
      this._onDiscovery(urls);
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
   * Extract URLs from all currently-open email bodies.
   *
   * Uses two strategies:
   * 1. Find all `<a href="http...">` anchors directly in the email body
   *    (handles rendered links).
   * 2. Extract text content from the body and run URL regex
   *    (handles plain-text URLs not wrapped in anchors).
   *
   * @returns Newly discovered DetectedUrlInfo objects.
   */
  private _extractFromOpenEmails(): DetectedUrlInfo[] {
    if (!this._extractTextUrls) return [];

    const result: DetectedUrlInfo[] = [];

    // Strategy 1: Extract from email body text (plain text URLs, hidden links)
    const bodyElements = Array.from(
      document.querySelectorAll(GMAIL_BODY_SELECTOR),
    );

    for (const bodyEl of bodyElements) {
      const textUrls = this._extractTextUrls(bodyEl.textContent ?? '');

      for (const rawUrl of textUrls) {
        if (this._seenUrls.has(rawUrl)) continue;
        this._seenUrls.add(rawUrl);

        result.push({
          url: rawUrl,
          sourceElement: bodyEl,
          source: 'message',
        });
      }
    }

    // Strategy 2: Extract href from anchor elements within the email body
    const anchors = Array.from(
      document.querySelectorAll(GMAIL_BODY_ANCHOR_SELECTOR),
    ) as HTMLAnchorElement[];

    for (const anchor of anchors) {
      const href = anchor.href;
      if (!href) continue;
      if (!href.startsWith('http://') && !href.startsWith('https://')) continue;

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

      // Check if the added node itself is an email body
      if (this._isEmailBody(node)) {
        const textUrls = this._extractTextUrls(node.textContent ?? '');
        for (const rawUrl of textUrls) {
          if (this._seenUrls.has(rawUrl)) continue;
          this._seenUrls.add(rawUrl);
          result.push({ url: rawUrl, sourceElement: node, source: 'message' });
        }
        continue;
      }

      // Check for anchor elements within the added node
      const anchors = Array.from(
        node.querySelectorAll('a[href^="http"]'),
      ) as HTMLAnchorElement[];

      for (const anchor of anchors) {
        const href = anchor.href;
        if (!href) continue;
        if (this._seenUrls.has(href)) continue;
        this._seenUrls.add(href);
        result.push({ url: href, sourceElement: anchor, source: 'message' });
      }

      // Check for email body containers within the added node
      const childBodies = node.querySelectorAll(GMAIL_BODY_SELECTOR);
      for (const bodyEl of childBodies) {
        const textUrls = this._extractTextUrls(bodyEl.textContent ?? '');
        for (const rawUrl of textUrls) {
          if (this._seenUrls.has(rawUrl)) continue;
          this._seenUrls.add(rawUrl);
          result.push({ url: rawUrl, sourceElement: bodyEl, source: 'message' });
        }
      }
    }

    return result;
  }

  /**
   * Check if an element is a Gmail email body container.
   */
  private _isEmailBody(el: Element): boolean {
    return el.matches(GMAIL_BODY_SELECTOR) || el.classList.contains('a3s');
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
