/**
 * Shared types for social app adaptors (S11-T4).
 *
 * Defines the common data structures used by platform-specific adaptors
 * for WhatsApp Web, Gmail, and Telegram Web.
 *
 * # Purpose
 *
 * Social app adaptors provide custom DOM-scraping logic to extract URLs
 * from message bubbles, email threads, and chat messages in a way that
 * is robust to each platform's DOM structure. They supplement the general-
 * purpose `ProactiveObserver` with targeted extraction for "as-received"
 * message content before the user interacts with links.
 *
 * # Privacy
 *
 * - Only extracted URL strings are returned — surrounding message text is
 *   discarded and never stored or logged.
 * - The `sourceElement` is only used for Link Shield badge injection and
 *   is not persisted.
 * - No raw message content is exposed outside the adaptor pipeline.
 */

// ── Social Platform Enum ────────────────────────────────────────────────────

/**
 * Supported social/messaging platforms for proactive link scanning.
 */
export enum SocialPlatform {
  WhatsappWeb = 'whatsapp-web',
  Gmail = 'gmail',
  TelegramWeb = 'telegram-web',
  Unknown = 'unknown',
}

// ── Detected Url Info ───────────────────────────────────────────────────────

/**
 * A URL discovered by a social app adaptor.
 *
 * Contains the URL string and the DOM element it was found in,
 * for Link Shield badge injection.
 */
export interface DetectedUrlInfo {
  /** The resolved HTTP/HTTPS URL string. */
  readonly url: string;

  /**
   * The DOM element that contained the URL.
   * For text-URLs in message bubbles, this is the parent element of the
   * message container. Used for Link Shield badge injection.
   */
  readonly sourceElement: Element;

  /**
   * How the URL was discovered.
   * - 'message': extracted from a message bubble or email body
   * - 'initial-scan': extracted during the initial DOM scan
   */
  readonly source: 'message' | 'initial-scan';
}

// ── Adaptor Detection Result ────────────────────────────────────────────────

/**
 * Result of a platform detection check.
 */
export interface DetectionResult {
  /** Whether this adaptor applies to the current page. */
  readonly isActive: boolean;

  /**
   * Confidence level (0.0 - 1.0).
   * Multiple adaptors with >0 confidence may be active simultaneously
   * (e.g., if a page embeds multiple services).
   */
  readonly confidence: number;
}

// ── Adaptor Extraction Result ───────────────────────────────────────────────

/**
 * Result from extracting URLs from the DOM.
 */
export interface ExtractionResult {
  /** The URLs that were discovered. */
  readonly urls: DetectedUrlInfo[];

  /**
   * Whether the extraction is considered "complete" for the current
   * state of the DOM. If true, the caller may skip scheduling a re-scan
   * of the same elements. If false, the caller should re-scan when new
   * content arrives (e.g., via MutationObserver).
   */
  readonly isComplete: boolean;

  /** Number of message-like containers scanned. */
  readonly containersScanned: number;
}

// ── Adaptor Config ──────────────────────────────────────────────────────────

/**
 * Configuration for a social app adaptor.
 * Each adaptor can be individually enabled/disabled.
 */
export interface SocialAdaptorConfig {
  /** Master switch: if false, no adaptor extraction occurs. */
  readonly enabled: boolean;

  /** Whether to scan message bubbles for text-URLs. */
  readonly scanMessageBubbles: boolean;

  /** Whether to inject Link Shield badges on discovered links. */
  readonly injectBadges: boolean;
}

// ── Defaults ────────────────────────────────────────────────────────────────

/**
 * Default configuration for social adaptors.
 */
export const DEFAULT_SOCIAL_ADAPTOR_CONFIG: SocialAdaptorConfig = {
  enabled: true,
  scanMessageBubbles: true,
  injectBadges: true,
};
