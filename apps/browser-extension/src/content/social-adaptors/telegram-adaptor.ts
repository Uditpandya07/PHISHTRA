/**
 * Telegram Web social adaptor (S11-T4).
 *
 * Proactive DOM adaptor for Telegram Web (web.telegram.org and Telegram
 * WebK) that detects and extracts URLs from message bubbles as they
 * appear in the chat view.
 *
 * # Detection Strategy
 *
 * Telegram Web renders messages inside a chat list container with each
 * message as a `.message` element. Each message bubble has a `.text`
 * or `div.message-content` element containing the message text.
 *
 * The adaptor:
 * 1. Checks for Telegram's distinctive DOM markers:
 *    - The `#tg-app` container or `.tg-main` wrapper
 *    - `.messages-container` or `.chat-container` for the message list
 *    - `.message` elements within the chat
 * 2. Scans all visible message bubbles for text-URLs on initialization.
 * 3. Watches the messages container for new message additions via
 *    MutationObserver.
 *
 * # Selector Notes
 *
 * Telegram Web has two main variants:
 * - **Telegram Web A (web.telegram.org/a/):** The newer, fully-featured
 *   client. Uses `.Message`, `.message`, `.bubble` selectors.
 * - **Telegram Web K (web.telegram.org/k/):** The legacy client. Uses
 *   `.im_message_body`, `.im_message_outer_wrap` selectors.
 *
 * This adaptor supports both variants by trying multiple selector sets.
 *
 * # Privacy
 *
 * - Only extracted URL strings are returned — surrounding message text is
 *   discarded and never stored or logged.
 * - The MutationObserver observes only the messages container, not the
 *   entire document (e.g., contact list, side panels).
 * - No raw message content is exposed outside the adaptor pipeline.
 */

import { BaseSocialAdaptor, type ExtractTextUrlsFn } from './base-adaptor';
import {
  SocialPlatform,
  type DetectionResult,
  type ExtractionResult,
  type DetectedUrlInfo,
  type SocialAdaptorConfig,
} from './types';
import { SeenUrlSet } from '../seen-url-set';

// ── CSS Selectors ──────────────────────────────────────────────────────────

// ── Telegram Web A (new client) Selectors ─────────────────────────────────

/** Telegram Web A app container */
const TGA_APP_SELECTOR = '.tg-main, #tg-app';

/** Telegram Web A message bubble selector */
const TGA_MESSAGE_SELECTOR = '.Message, .bubble, .message';

/** Telegram Web A text content selector within a message */
const TGA_TEXT_SELECTOR = '.text, .message-content, .bubble-content';

/** Telegram Web A messages container */
const TGA_MESSAGES_CONTAINER_SELECTOR = '.chat-container, .messages-container';

// ── Telegram Web K (legacy client) Selectors ───────────────────────────────

/** Telegram Web K message body selector */
const TGK_MESSAGE_SELECTOR = '.im_message_outer_wrap, .im_message_body';

/** Telegram Web K text content selector */
const TGK_TEXT_SELECTOR = '.im_message_text, .im_message_body_text';

/** Telegram Web K messages container */
const TGK_MESSAGES_CONTAINER_SELECTOR = '.im_history, .im_history_messages';

// ── Combined Selectors ────────────────────────────────────────────────────

/** Combined selector for all message elements across both clients */
const ALL_MESSAGE_SELECTOR = [
  TGA_MESSAGE_SELECTOR,
  TGK_MESSAGE_SELECTOR,
].join(', ');

/** Combined text content selector across both clients */
const ALL_TEXT_SELECTOR = [
  TGA_TEXT_SELECTOR,
  TGK_TEXT_SELECTOR,
].join(', ');

/** Combined messages container selector across both clients */
const ALL_CONTAINER_SELECTOR = [
  TGA_MESSAGES_CONTAINER_SELECTOR,
  TGK_MESSAGES_CONTAINER_SELECTOR,
].join(', ');

// ── Telegram Adaptor ──────────────────────────────────────────────────────

/**
 * Adaptor for extracting URLs from Telegram Web message bubbles.
 *
 * Supports both Telegram Web A (new client) and Telegram Web K (legacy).
 */
export class TelegramAdaptor extends BaseSocialAdaptor {
  public readonly platform = SocialPlatform.TelegramWeb;

  /**
   * Which Telegram client variant was detected: 'a' (new), 'k' (legacy),
   * or null if not yet determined.
   */
  private _variant: 'a' | 'k' | null = null;

  /**
   * Cached reference to the messages container element.
   */
  private _messagesContainer: Element | null = null;

  constructor(config: SocialAdaptorConfig, seenUrlSet?: SeenUrlSet) {
    super(config, seenUrlSet);
  }

  // ── Detection ───────────────────────────────────────────────────────────

  /**
   * Detect whether the current page is Telegram Web.
   *
   * Checks both URL pattern and DOM markers for the Telegram client.
   * Determines which variant (A or K) is loaded.
   */
  detect(): DetectionResult {
    const { confidence } = this._detectConfidence();

    return {
      isActive: confidence > 0.5,
      confidence,
    };
  }

  /**
   * Calculate detection confidence (0.0 - 1.0) and determine variant.
   */
  private _detectConfidence(): { confidence: number; variant: 'a' | 'k' | null } {
    let score = 0;
    let variant: 'a' | 'k' | null = null;

    // Check URL pattern (high confidence indicator)
    const hostname = window.location.hostname.toLowerCase();
    if (hostname.includes('web.telegram.org')) {
      score += 0.5;
    } else if (hostname.includes('telegram.org')) {
      score += 0.3;
    }

    // Check for Telegram Web A app container
    const appContainer = document.querySelector(TGA_APP_SELECTOR);
    if (appContainer) {
      score += 0.2;
    }

    // Check for Telegram Web K messages container
    const tgkContainer = document.querySelector(TGK_MESSAGES_CONTAINER_SELECTOR);
    if (tgkContainer) {
      score += 0.2;
      if (!variant) variant = 'k';
    }

    // Check for Telegram Web A messages container
    const tgaContainer = document.querySelector(TGA_MESSAGES_CONTAINER_SELECTOR);
    if (tgaContainer) {
      score += 0.2;
      if (!variant) variant = 'a';
    }

    // Check for Telegram Web K message elements
    const tgkMessages = document.querySelectorAll(TGK_MESSAGE_SELECTOR);
    if (tgkMessages.length > 0) {
      score += 0.3;
      variant = 'k';
    }

    // Check for Telegram Web A message elements
    const tgaMessages = document.querySelectorAll(TGA_MESSAGE_SELECTOR);
    if (tgaMessages.length > 0) {
      score += 0.3;
      if (!variant) variant = 'a';
    }

    return { confidence: Math.min(score, 1.0), variant };
  }

  // ── Initialization ──────────────────────────────────────────────────────

  initialize(extractTextUrls: ExtractTextUrlsFn): void {
    if (this._initialized || this._destroyed) return;

    this._extractTextUrls = extractTextUrls;
    this._initialized = true;

    // Determine the variant if not already detected
    if (!this._variant) {
      const { variant } = this._detectConfidence();
      this._variant = variant;
    }

    // Perform an initial sweep of existing messages
    void this._performInitialSweep();

    // Sprint 3 Task 3.5: Use shared DomScanner if available, otherwise
    // fall back to creating our own MutationObserver.
    if (this._domScanner) {
      this.useSharedDomScanner();
    } else {
      // Set up a MutationObserver on the messages container
      this._setupMessagesObserver();
    }
  }

  /**
   * Sprint 3 Task 3.5: Register platform-specific container selectors
   * with the shared DomScanner.
   *
   * Telegram message containers use different selectors depending on the
   * client variant (Web A or Web K). The combined selector covers both.
   * When the DomScanner's single MutationObserver detects new elements
   * matching these selectors, the callback extracts URLs from them.
   *
   * @returns Array of [selector, callback] tuples.
   */
  protected getContainerSelectors(): Array<[string, (element: Element) => void]> {
    return [
      [
        ALL_MESSAGE_SELECTOR,
        (element: Element) => {
          if (this._destroyed || !this._config.enabled) return;
          const urls = this._extractUrlsFromMessageContainers([element], 'message');
          if (urls.length > 0 && this._onDiscovery) {
            this._onDiscovery(urls);
          }
        },
      ],
    ];
  }

  /**
   * Perform the initial URL extraction sweep of all currently visible messages.
   *
   * P5 Task 5.4: Removed the hard 500ms delay (`await this._delay(500)`).
   * Instead, the extraction is deferred to `requestIdleCallback` which
   * runs when the browser is idle. If the message container isn't ready yet,
   * the MutationObserver will catch it when it appears.
   */
  private async _performInitialSweep(): Promise<void> {
    if (!this._config.enabled || !this._config.scanMessageBubbles) return;

    // P5 Task 5.4: Removed hard 500ms delay. Defer extraction to idle time.
    // The MutationObserver will catch any content that isn't ready yet.
    this._scheduleIdleExtraction(() => {
      // Find all message containers
      const messageContainers = Array.from(
        document.querySelectorAll(ALL_MESSAGE_SELECTOR),
      );

      if (messageContainers.length === 0) {
        return [];
      }

      // Extract text from each message and find URLs
      const newUrls = this._extractUrlsFromMessageContainers(
        messageContainers,
        'initial-scan',
      );

      if (newUrls.length > 0) {
        // Register them in the seen set
        for (const info of newUrls) {
          this._seenUrls.add(info.url);
        }
      }

      return newUrls;
    });
  }

  // ── URL Extraction ──────────────────────────────────────────────────────

  extractUrls(): ExtractionResult {
    if (this._destroyed || !this._initialized) {
      return { urls: [], isComplete: true, containersScanned: 0 };
    }

    if (!this._config.enabled || !this._config.scanMessageBubbles) {
      return { urls: [], isComplete: true, containersScanned: 0 };
    }

    const messageContainers = Array.from(
      document.querySelectorAll(ALL_MESSAGE_SELECTOR),
    );

    const urls = this._extractUrlsFromMessageContainers(messageContainers, 'message');

    return {
      urls,
      isComplete: true,
      containersScanned: messageContainers.length,
    };
  }

  /**
   * Extract URLs from a list of message container elements.
   *
   * For each message container, finds the text child element and
   * extracts URLs from its text content.
   *
   * @param containers - The message container elements.
   * @param source - Source label for the extraction.
   * @returns Newly discovered DetectedUrlInfo objects.
   */
  private _extractUrlsFromMessageContainers(
    containers: Element[],
    source: 'message' | 'initial-scan',
  ): DetectedUrlInfo[] {
    if (!this._extractTextUrls) return [];

    const result: DetectedUrlInfo[] = [];

    for (const container of containers) {
      // Find the text element within this message bubble using
      // the combined selector for both Telegram variants
      const textEls = container.querySelectorAll(ALL_TEXT_SELECTOR);

      // If no text elements found with the combined selector,
      // try direct textContent as a fallback
      if (textEls.length === 0) {
        const text = container.textContent ?? '';
        if (!text) continue;

        const rawUrls = this._extractTextUrls(text);
        for (const rawUrl of rawUrls) {
          if (this._seenUrls.has(rawUrl)) continue;
          this._seenUrls.add(rawUrl);

          result.push({
            url: rawUrl,
            sourceElement: container,
            source,
          });
        }
        continue;
      }

      for (const textEl of textEls) {
        const text = textEl.textContent ?? '';
        if (!text) continue;

        const rawUrls = this._extractTextUrls(text);

        for (const rawUrl of rawUrls) {
          if (this._seenUrls.has(rawUrl)) continue;
          this._seenUrls.add(rawUrl);

          result.push({
            url: rawUrl,
            sourceElement: container,
            source,
          });
        }
      }
    }

    return result;
  }

  /**
   * Extract URLs from a set of newly-added DOM nodes.
   *
   * This is called by the MutationObserver when new messages appear.
   *
   * @param addedNodes - The newly-added DOM nodes.
   * @returns Newly discovered DetectedUrlInfo objects.
   */
  private _extractUrlsFromAddedNodes(addedNodes: Node[]): DetectedUrlInfo[] {
    if (!this._extractTextUrls) return [];

    const result: DetectedUrlInfo[] = [];

    for (const node of addedNodes) {
      if (!(node instanceof Element)) continue;

      // Check if the added node itself is a message
      if (this._isMessage(node)) {
        const urls = this._extractUrlsFromMessageContainers([node], 'message');
        result.push(...urls);
        continue;
      }

      // Check if the added node contains message elements
      const childMessages = node.querySelectorAll(ALL_MESSAGE_SELECTOR);
      if (childMessages.length > 0) {
        const childContainers = Array.from(childMessages);
        const urls = this._extractUrlsFromMessageContainers(childContainers, 'message');
        result.push(...urls);
      }
    }

    return result;
  }

  /**
   * Check if an element is a Telegram message container.
   */
  private _isMessage(el: Element): boolean {
    return el.matches(ALL_MESSAGE_SELECTOR);
  }

  // ── Mutation Observer ──────────────────────────────────────────────────

  /**
   * Set up a MutationObserver on the Telegram messages container.
   *
   * Telegram adds new messages to the messages container as the user
   * receives them or scrolls up to load history.
   */
  private _setupMessagesObserver(): void {
    const tryObserve = (): void => {
      // Try to find the messages container
      const container = document.querySelector(ALL_CONTAINER_SELECTOR);

      if (container && container instanceof Node) {
        this._messagesContainer = container;

        this.startMutationObserver(
          container as Node,
          (addedNodes) => this._extractUrlsFromAddedNodes(addedNodes),
        );
      } else {
        // Fall back to observing the app root for new message areas
        const appRoot = document.querySelector(TGA_APP_SELECTOR) ?? document.body;
        if (appRoot instanceof Node) {
          this._messagesContainer = appRoot;

          this.startMutationObserver(
            appRoot as Node,
            (addedNodes) => this._extractUrlsFromAddedNodes(addedNodes),
          );
        }
      }
    };

    // Try immediately
    tryObserve();

    // Retry after a delay if the messages container isn't ready
    if (!this._messagesContainer) {
      setTimeout(tryObserve, 2000);
    }
  }

  // ── Destruction ─────────────────────────────────────────────────────────

  destroy(): void {
    if (this._destroyed) return;

    this._destroyed = true;
    this._initialized = false;
    this._variant = null;
    this._messagesContainer = null;

    this.stopObserver();
    this.resetSeenUrls();
    this._extractTextUrls = null;
  }

  // ── Helpers ─────────────────────────────────────────────────────────────

  // P5 Task 5.4: Removed `_delay()` helper — no longer needed.
  // All async waiting is now handled by `_scheduleIdleExtraction()` which
  // uses `requestIdleCallback` with a `setTimeout(16)` fallback.
}


