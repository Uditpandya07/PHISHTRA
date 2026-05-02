/**
 * WhatsApp Web social adaptor (S11-T4).
 *
 * Proactive DOM adaptor for WhatsApp Web that detects and extracts URLs from
 * message bubbles as they appear in the chat view. Supports both the standard
 * WhatsApp Web interface (web.whatsapp.com) and WhatsApp Desktop's web-based UI.
 *
 * # Detection Strategy
 *
 * WhatsApp Web renders messages inside a `.message-in` / `.message-out` container
 * hierarchy. Each message bubble has a `.copyable-text` or `span.selectable-text`
 * element containing the message text. The adaptor:
 *
 * 1. Checks for the presence of WhatsApp's distinctive DOM markers:
 *    - `#app > .two` container (main app shell)
 *    - `.message-in` / `.message-out` classes on message elements
 * 2. Scans all visible message bubbles for text-URLs on initialization.
 * 3. Watches the chat panel for new message additions via MutationObserver.
 *
 * # Selector Notes
 *
 * WhatsApp Web periodically changes its class names across updates.
 * The selectors used here are the most stable ones observed across multiple
 * versions. If WhatsApp updates break detection, the fallback detection
 * uses `#app` presence + page URL pattern (`web.whatsapp.com`).
 *
 * # Privacy
 *
 * - Only extracted URL strings are returned — surrounding message text is
 *   discarded and never stored or logged.
 * - The MutationObserver observes only the chat message container, not the
 *   entire document.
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

// Primary selectors for message bubble containers (class-based detection)
const WHATSAPP_APP_SELECTOR = '#app';
const WHATSAPP_MESSAGE_IN_SELECTOR = '.message-in';
const WHATSAPP_MESSAGE_OUT_SELECTOR = '.message-out';

// Combined selector for all message bubbles
const WHATSAPP_ALL_MESSAGES_SELECTOR =
  '.message-in, .message-out';

// Selector for the text content container within a message bubble
// WhatsApp typically wraps message text in span.selectable-text or .copyable-text
const WHATSAPP_TEXT_CONTAINER_SELECTOR =
  'span.selectable-text, span.copyable-text, div.copyable-text';

// The main chat panel container to observe for new messages
const WHATSAPP_CHAT_PANEL_SELECTOR = 'div[tabindex="-1"]';

// ── Class Name Markers ─────────────────────────────────────────────────────

/**
 * CSS class names that WhatsApp Web uses on its app mount element.
 * These are used as fallback detection markers.
 */
const WHATSAPP_KNOWN_CLASSES = ['two', '_akbu', '_alht', '_aliv'];

// ── Whatsapp Adaptor ───────────────────────────────────────────────────────

/**
 * Adaptor for extracting URLs from WhatsApp Web message bubbles.
 */
export class WhatsappAdaptor extends BaseSocialAdaptor {
  public readonly platform = SocialPlatform.WhatsappWeb;

  /**
   * Cached reference to the chat panel container element.
   * Used to scope the MutationObserver to only the message area.
   */
  private _chatPanel: Element | null = null;

  constructor(config: SocialAdaptorConfig, seenUrlSet?: SeenUrlSet) {
    super(config, seenUrlSet);
  }

  // ── Detection ───────────────────────────────────────────────────────────

  /**
   * Detect whether the current page is WhatsApp Web.
   *
   * Checks both DOM markers and URL pattern to handle different
   * WhatsApp Web versions and the WhatsApp Desktop client.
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

    // Check URL pattern (high confidence indicator)
    const hostname = window.location.hostname.toLowerCase();
    if (hostname.includes('whatsapp.com')) {
      score += 0.6;
    } else if (hostname.includes('whatsapp')) {
      score += 0.3;
    }

    // Check for WhatsApp's #app element
    const appElement = document.querySelector(WHATSAPP_APP_SELECTOR);
    if (appElement) {
      score += 0.2;

      // Check for known WhatsApp CSS classes on the app element
      for (const cls of WHATSAPP_KNOWN_CLASSES) {
        if (appElement.classList.contains(cls)) {
          score += 0.1;
        }
      }
    }

    // Check for message bubble elements (very high confidence)
    const inMessages = document.querySelectorAll(WHATSAPP_MESSAGE_IN_SELECTOR);
    const outMessages = document.querySelectorAll(WHATSAPP_MESSAGE_OUT_SELECTOR);

    if (inMessages.length > 0 || outMessages.length > 0) {
      score += 0.3;
    }

    return Math.min(score, 1.0);
  }

  // ── Initialization ──────────────────────────────────────────────────────

  initialize(extractTextUrls: ExtractTextUrlsFn): void {
    if (this._initialized || this._destroyed) return;

    this._extractTextUrls = extractTextUrls;
    this._initialized = true;

    // Perform an initial sweep of existing messages
    void this._performInitialSweep();

    // Sprint 3 Task 3.5: Use shared DomScanner if available, otherwise
    // fall back to creating our own MutationObserver.
    if (this._domScanner) {
      this.useSharedDomScanner();
    } else {
      // Set up a MutationObserver on the chat panel for new messages
      this._setupChatObserver();
    }
  }

  /**
   * Sprint 3 Task 3.5: Register platform-specific container selectors
   * with the shared DomScanner.
   *
   * WhatsApp message containers use `.message-in` and `.message-out` classes.
   * When the DomScanner's single MutationObserver detects new elements
   * matching these selectors, the callback extracts URLs from them.
   *
   * @returns Array of [selector, callback] tuples.
   */
  protected getContainerSelectors(): Array<[string, (element: Element) => void]> {
    return [
      [
        WHATSAPP_ALL_MESSAGES_SELECTOR,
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
   * P5 Task 5.2: Removed the hard 500ms delay (`await this._delay(500)`).
   * Instead, the extraction is deferred to `requestIdleCallback` which
   * runs when the browser is idle. If the message container isn't ready yet,
   * the MutationObserver will catch it when it appears.
   */
  private async _performInitialSweep(): Promise<void> {
    if (!this._config.enabled || !this._config.scanMessageBubbles) return;

    // P5 Task 5.2: Removed hard 500ms delay. Defer extraction to idle time.
    // The MutationObserver will catch any content that isn't ready yet.
    this._scheduleIdleExtraction(() => {
      // Find all message containers
      const messageContainers = Array.from(
        document.querySelectorAll(WHATSAPP_ALL_MESSAGES_SELECTOR),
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
      document.querySelectorAll(WHATSAPP_ALL_MESSAGES_SELECTOR),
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
      // Find the text container within this message bubble
      const textEls = container.querySelectorAll(WHATSAPP_TEXT_CONTAINER_SELECTOR);

      for (const textEl of textEls) {
        const text = textEl.textContent ?? '';
        if (!text) continue;

        const rawUrls = this._extractTextUrls(text);

        for (const rawUrl of rawUrls) {
          if (this._seenUrls.has(rawUrl)) continue;
          this._seenUrls.add(rawUrl);

          result.push({
            url: rawUrl,
            // Use the parent message container as the source element
            // for Link Shield badge placement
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
   * This is called by the MutationObserver when new nodes appear
   * in the chat panel.
   *
   * @param addedNodes - The newly-added DOM nodes.
   * @returns Newly discovered DetectedUrlInfo objects.
   */
  private _extractUrlsFromAddedNodes(addedNodes: Node[]): DetectedUrlInfo[] {
    if (!this._extractTextUrls) return [];

    const result: DetectedUrlInfo[] = [];

    for (const node of addedNodes) {
      if (!(node instanceof Element)) continue;

      // Check if the added node itself is a message container
      if (this._isMessageContainer(node)) {
        const urls = this._extractUrlsFromMessageContainers([node], 'message');
        result.push(...urls);
        continue;
      }

      // Check if the added node contains message containers
      const childMessages = node.querySelectorAll(WHATSAPP_ALL_MESSAGES_SELECTOR);
      if (childMessages.length > 0) {
        const childContainers = Array.from(childMessages);
        const urls = this._extractUrlsFromMessageContainers(childContainers, 'message');
        result.push(...urls);
      }
    }

    return result;
  }

  /**
   * Check if an element is a WhatsApp message container.
   */
  private _isMessageContainer(el: Element): boolean {
    return (
      el.classList.contains('message-in') ||
      el.classList.contains('message-out') ||
      el.matches(WHATSAPP_ALL_MESSAGES_SELECTOR)
    );
  }

  // ── Mutation Observer ──────────────────────────────────────────────────

  /**
   * Set up a MutationObserver on the WhatsApp chat panel.
   *
   * The chat panel in WhatsApp Web is typically a `div[tabindex="-1"]`
   * element that contains the message list. New messages are added as
   * children of this container.
   */
  private _setupChatObserver(): void {
    // Try to find the chat panel immediately; it may not be loaded yet
    const tryObserve = (): void => {
      // First try the standard chat panel selector
      const chatPanel = document.querySelector(WHATSAPP_CHAT_PANEL_SELECTOR);

      if (chatPanel && chatPanel instanceof Node) {
        this._chatPanel = chatPanel;

        this.startMutationObserver(
          chatPanel as Node,
          (addedNodes) => this._extractUrlsFromAddedNodes(addedNodes),
        );
      } else {
        // Fall back to observing the #app element with a broader scope
        const appElement = document.querySelector(WHATSAPP_APP_SELECTOR);
        if (appElement && appElement instanceof Node) {
          this._chatPanel = appElement;

          // When observing #app, we need to be more selective in the callback
          // to avoid processing non-message mutations
          this.startMutationObserver(
            appElement as Node,
            (addedNodes) => this._extractUrlsFromAddedNodes(addedNodes),
          );
        }
      }
    };

    // Try immediately, then retry after a delay if the chat panel isn't ready
    tryObserve();

    if (!this._chatPanel) {
      // Retry after a delay for slower-loading WhatsApp instances
      setTimeout(tryObserve, 2000);
    }
  }

  // ── Destruction ─────────────────────────────────────────────────────────

  destroy(): void {
    if (this._destroyed) return;

    this._destroyed = true;
    this._initialized = false;
    this._chatPanel = null;

    this.stopObserver();
    this.resetSeenUrls();
    this._extractTextUrls = null;
  }

  // ── Helpers ─────────────────────────────────────────────────────────────

  // P5 Task 5.3: Removed `_delay()` helper — no longer needed.
  // All async waiting is now handled by `_scheduleIdleExtraction()` which
  // uses `requestIdleCallback` with a `setTimeout(16)` fallback.
}


