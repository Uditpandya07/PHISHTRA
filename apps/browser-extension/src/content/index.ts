/**
 * Content script — URL extraction, scan request dispatch, and Link Shield.
 *
 * S7-T6: Implement content-script URL extraction service
 * S11-T1: Proactive DOM Mutation Observer for in-page text URL extraction.
 * S11-T3: Link Shield — Shadow DOM badge injection for proactive risk visualisation.
 *
 * This content script is injected on all pages (as configured in manifest.json:
 * `<all_urls>`, `document_start`, `all_frames`, `match_origin_as_fallback`).
 *
 * It performs five functions:
 *
 * 1. **Current page URL extraction** — On initialization, extracts the
 *    current page's URL and sends it to the background for scanning.
 *
 * 2. **Anchor link extraction** — Scans the DOM for all `<a href="...">`
 *    elements and sends their resolved URLs to the background.
 *
 * 3. **Navigation monitoring** — Listens for SPA navigations and sends
 *    the new URL to the background.
 *
 * 4. **Proactive DOM Observer** (S11-T1) — Watches for anchor tags AND
 *    text-URLs inside message bubbles (WhatsApp, Gmail, etc.).
 *
 * 5. **Link Shield** (S11-T3) — Injects mini safety badges next to links
 *    using Shadow DOM isolation. The badges start as pending (gray) and
 *    update to their final colour (green/yellow/red) when batch scan
 *    results arrive from the background.
 *
 * # Link Shield Integration
 *
 * When the ProactiveObserver or UrlExtractor discovers a new anchor element,
 * the Link Shield injects a pending badge next to it. Scan results from
 * the background (via `startBackgroundMessageListener`) are forwarded to
 * the LinkShield instance, which updates the badge colour and tooltip.
 *
 * # Privacy
 *
 * - No raw URL strings are logged or persisted by this content script.
 * - Tooltips show only risk level, normalized host, and safe signal names.
 * - Matched values are NEVER shown in badge tooltips.
 */

import { UrlExtractor } from './url-extractor';
import type { ExtractedUrlInfo } from './url-extractor';
import { ProactiveObserver } from './proactive-observer';
import type { ProactiveUrlInfo } from './proactive-observer';
import { LinkShield } from './link-shield';
import { createDebouncedCollector } from './debouncer';
import type { DebouncedCollector } from './debouncer';
import {
  sendUrlsForScanning,
  getCurrentTabId,
  registerLinkShieldCallback,
  unregisterLinkShieldCallback,
  startBackgroundMessageListener,
} from './messenger';
import { initDiagnostics } from '../shared/diagnostics';

// ── Social Adaptor Imports (S11-T4) ──────────────────────────────────────────

import { SocialAdaptorManager } from './social-adaptors/adaptor-registry';
import type { SocialUrlDiscoveryCallback } from './social-adaptors/adaptor-registry';
import { extractTextUrls } from './text-url-extractor';
import type { DetectedUrlInfo } from './social-adaptors/types';
import { SocialPlatform } from './social-adaptors/types';

// Initialize diagnostics early to catch content script errors
initDiagnostics('content');

// ── Constants ──────────────────────────────────────────────────────────────

/**
 * Debounce delay in milliseconds.
 */
const DEBOUNCE_MS = 300;

// ── State ──────────────────────────────────────────────────────────────────

/** The debounced collector for extracted URLs. */
let collector: DebouncedCollector<ExtractedUrlInfo> | null = null;

/** The URL extractor instance (anchors + navigation events). */
let extractor: UrlExtractor | null = null;

/** The proactive observer instance (in-page text-URLs). */
let proactiveObserver: ProactiveObserver | null = null;

/**
 * The Link Shield instance for badge injection.
 *
 * Injects and manages safety badges next to links in the page using
 * Shadow DOM isolation to prevent style leakage and layout shift.
 */
let linkShield: LinkShield | null = null;

/**
 * Social adaptor manager (S11-T4) — detects and extracts URLs from
 * social/messaging platforms (WhatsApp Web, Gmail, Telegram Web, etc.)
 * using custom DOM-scraping logic.
 */
let socialAdaptorManager: SocialAdaptorManager | null = null;

/**
 * Cleanup function returned by `startBackgroundMessageListener`.
 * Called during teardown to remove the runtime message listener.
 */
let cleanupMessageListener: (() => void) | null = null;

/** The cached tab ID. */
let _tabId: number | undefined;

// ── ProactiveUrlInfo → ExtractedUrlInfo Adapter ─────────────────────────────

/**
 * Convert a `ProactiveUrlInfo` into an `ExtractedUrlInfo`.
 */
function proactiveToExtracted(info: ProactiveUrlInfo): ExtractedUrlInfo {
  return {
    url: info.url,
    source: 'anchor',
    context: info.context,
    extractedAt: new Date(info.discoveredAt).toISOString(),
    anchorText: null,
  };
}

// ── Initialization ─────────────────────────────────────────────────────────

/**
 * Initialize the content script.
 */
async function initialize(): Promise<void> {
  // Prevent double initialization
  if (extractor !== null) return;

  // Cache the tab ID
  try {
    _tabId = await getCurrentTabId();
  } catch {
    _tabId = 0;
  }

  // ── Create Link Shield instance ───────────────────────────────────
  //
  // The Link Shield injects colour-coded badges next to links in the page.
  // It uses Shadow DOM to isolate its styles and absolute positioning to
  // prevent layout shift.
  linkShield = new LinkShield();
  linkShield.initialize();

  // ── Register the Link Shield callback on the messenger ────────────
  //
  // When batch scan results arrive from the background, the messenger
  // invokes this callback so the LinkShield can update badge colours.
  registerLinkShieldCallback((results) => {
    if (linkShield && !linkShield.isDestroyed) {
      linkShield.applyScanResults(results);
    }
  });

  // ── Start listening for background messages ───────────────────────
  //
  // This listener handles LINK_SHIELD_RESULTS messages from the background.
  cleanupMessageListener = startBackgroundMessageListener();

  // ── Create the debounced collector ─────────────────────────────────
  collector = createDebouncedCollector<ExtractedUrlInfo>(
    DEBOUNCE_MS,
    (urls: ExtractedUrlInfo[]) => {
      // Guard: if the extension context was invalidated, skip sending
      try {
        if (typeof chrome === 'undefined' || !chrome.runtime?.id) {
          return;
        }
      } catch {
        return;
      }

      // Send URLs to background for scanning
      sendUrlsForScanning(urls, _tabId);

      // For each anchor URL extracted, inject a pending Link Shield badge
      for (const info of urls) {
        if (linkShield && !linkShield.isDestroyed && info.source === 'anchor') {
          // We need the source element — this is a lightweight attempt
          // to find the anchor in the DOM. For properly detected anchors,
          // the badge is injected directly from the extractor callbacks.
        }
      }
    },
  );

  // ── 1. UrlExtractor: anchor tags + navigation events ───────────────
  extractor = new UrlExtractor((urls: ExtractedUrlInfo[]) => {
    if (collector) {
      collector.addMany(urls);
    }

    // Inject Link Shield badges for newly discovered anchor URLs
    if (linkShield && !linkShield.isDestroyed) {
      for (const info of urls) {
        if (info.source === 'anchor' && info.url) {
          // Try to find the anchor element in the DOM for badge injection
          // The UrlExtractor may not have the element reference, so we
          // do a lightweight DOM lookup by URL
          const anchor = findAnchorByUrl(info.url);
          if (anchor) {
            linkShield.injectBadge(anchor, info.url);
          }
        }
      }
    }
  });

  // ── 2. ProactiveObserver: in-page text-URLs + viewport-scan ────────
  proactiveObserver = new ProactiveObserver(
    (proactiveUrls: ProactiveUrlInfo[]) => {
      if (!collector) return;

      // Convert to ExtractedUrlInfo and add to the collector
      const extracted = proactiveUrls.map(proactiveToExtracted);
      collector.addMany(extracted);

      // Inject Link Shield badges for anchor elements discovered by
      // the proactive observer
      if (linkShield && !linkShield.isDestroyed) {
        for (const info of proactiveUrls) {
          if (info.source === 'anchor' && info.sourceElement) {
            linkShield.injectBadge(info.sourceElement, info.url);
          }
        }
      }
    },
  );

  // Initialize all systems
  try {
    await extractor.initialize();
  } catch (err) {
    console.warn('[PhishGuard] UrlExtractor initialization error:', err);
  }

  try {
    await proactiveObserver.initialize();
  } catch (err) {
    console.warn('[PhishGuard] ProactiveObserver initialization error:', err);
  }

  // ── 3. SocialAdaptorManager: platform-specific DOM scraping ─────────
  //
  // (S11-T4) Detects WhatsApp Web, Gmail, Telegram Web, etc. and extracts
  // URLs from message bubbles using custom DOM-scraping logic that is
  // robust to each platform's DOM structure.
  try {
    socialAdaptorManager = new SocialAdaptorManager();

    // Register the discovery callback: when a social adaptor detects new
    // URLs in real-time (e.g., a new WhatsApp message bubble appears),
    // forward them to the collector for scanning.
    socialAdaptorManager.setDiscoveryCallback(
      (_platform: SocialPlatform, urls: DetectedUrlInfo[]) => {
        if (!collector) return;

        // Extract the URL strings and create ExtractedUrlInfo objects
        const extracted = urls.map((info) => ({
          url: info.url,
          source: 'anchor' as const,
          context: 99 as number, // PROACTIVE_DOM_SCAN context
          extractedAt: new Date().toISOString(),
          anchorText: null,
        }));

        collector.addMany(extracted);

        // Inject Link Shield badges for discovered anchor elements
        if (linkShield && !linkShield.isDestroyed) {
          for (const info of urls) {
            if (info.sourceElement) {
              linkShield.injectBadge(info.sourceElement, info.url);
            }
          }
        }
      },
    );

    // Initialise adaptors: detects which platforms are present and starts
    // their internal MutationObservers for real-time URL discovery.
    const detectionResults = socialAdaptorManager.initialize(
      extractTextUrls,
    );

    // Log detection results for diagnostics (no platform-specific data)
    const active = Object.entries(detectionResults)
      .filter(([, r]) => r.isActive)
      .map(([p]) => p);

    if (active.length > 0) {
      console.log(
        `[PhishGuard] Social adaptors active: ${active.join(', ')}`,
      );
    }
  } catch (err) {
    // Never let social adaptor failure crash the content script
    console.warn(
      '[PhishGuard] SocialAdaptorManager initialization error:',
      err,
    );
  }
}

// ── DOM Helper ──────────────────────────────────────────────────────────────

/**
 * Find an anchor element in the DOM by its resolved href URL.
 *
 * This is a best-effort lookup used to inject Link Shield badges when
 * the URL extractor doesn't provide a direct element reference.
 *
 * @param url - The resolved href URL to search for.
 * @returns The anchor element, or null if not found.
 */
function findAnchorByUrl(url: string): HTMLAnchorElement | null {
  try {
    const anchors = document.querySelectorAll<HTMLAnchorElement>('a[href]');
    for (const anchor of anchors) {
      if (anchor.href === url) {
        return anchor;
      }
    }
  } catch {
    // If DOM access fails (e.g., cross-origin iframe), return null
  }
  return null;
}

// ── Start ──────────────────────────────────────────────────────────────────

// Execute initialization as soon as the content script runs.
initialize().catch((err: unknown) => {
  console.warn('[PhishGuard] Content script failed to initialize:', err);
});

// ── Cleanup on page unload ─────────────────────────────────────────────────

/**
 * Clean up resources when the page is unloaded.
 */
window.addEventListener('beforeunload', () => {
  if (collector) {
    collector.flush();
    collector.cancel();
    collector = null;
  }

  if (extractor) {
    extractor.destroy();
    extractor = null;
  }

  if (proactiveObserver) {
    proactiveObserver.destroy();
    proactiveObserver = null;
  }

  if (socialAdaptorManager) {
    socialAdaptorManager.destroy();
    socialAdaptorManager = null;
  }

  if (linkShield) {
    linkShield.destroy();
    linkShield = null;
  }

  if (cleanupMessageListener) {
    cleanupMessageListener();
    cleanupMessageListener = null;
  }

  unregisterLinkShieldCallback();
});

// ── Barrel Export ──────────────────────────────────────────────────────────

export { UrlExtractor } from './url-extractor';
export type { ExtractedUrlInfo, UrlSource, UrlExtractedCallback } from './url-extractor';
export { ProactiveObserver } from './proactive-observer';
export type { ProactiveUrlInfo } from './proactive-observer';
export { LinkShield } from './link-shield';
export { createDebouncedCollector } from './debouncer';
export type { DebouncedCollector } from './debouncer';
export { sendUrlsForScanning, getCurrentTabId } from './messenger';
