/**
 * Content script — URL extraction and scan request dispatch.
 *
 * S7-T6: Implement content-script URL extraction service
 *
 * This content script is injected on all pages (as configured in manifest.json:
 * `<all_urls>`, `document_start`, `all_frames`, `match_origin_as_fallback`).
 *
 * It performs three functions:
 *
 * 1. **Current page URL extraction** — On initialization, extracts the
 *    current page's URL (`document.URL`, `window.location.href`) and sends
 *    it to the background service worker for scanning.
 *
 * 2. **Anchor link extraction** — Scans the DOM for all `<a href="...">`
 *    elements and sends their resolved URLs to the background. A
 *    MutationObserver watches for dynamically added anchors.
 *
 * 3. **Navigation monitoring** — Listens for popstate, hashchange, and
 *    patched history.pushState/replaceState to detect SPA navigations and
 *    sends the new URL to the background.
 *
 * # Debouncing
 *
 * All extracted URLs are debounced through a `DebouncedCollector` that waits
 * for 300ms of inactivity before dispatching the batch. This prevents
 * flooding the background service worker with rapid-fire scan requests
 * (e.g., when a page with hundreds of links loads all at once).
 *
 * # Privacy
 *
 * - URL extraction respects the user's opt-out via scanner config settings
 *   (`scanEnabled` and `autoScanLinks`) stored in chrome.storage.local.
 * - Extracted URLs are sent only to the extension's background service worker
 *   via typed message contracts — never to external servers.
 * - No raw URL strings are logged or persisted by this content script.
 * - If the extension context is invalidated, all errors are silently caught.
 *
 * # Manifest Compliance
 *
 * - Uses `chrome.runtime.sendMessage` for all background communication.
 * - No network calls are made directly from the content script.
 * - All messages are typed via the contracts in `shared/messages.ts`.
 */

import { UrlExtractor } from './url-extractor';
import type { ExtractedUrlInfo } from './url-extractor';
import { createDebouncedCollector } from './debouncer';
import type { DebouncedCollector } from './debouncer';
import { sendUrlsForScanning, getCurrentTabId } from './messenger';

// ── Constants ──────────────────────────────────────────────────────────────

/**
 * Debounce delay in milliseconds.
 *
 * URLs extracted from the DOM are buffered for this duration before being
 * sent to the background service worker. 300ms provides a good balance
 * between responsiveness and batching — enough to collect burst activity
 * (e.g., page load with many anchors) without introducing noticeable lag.
 */
const DEBOUNCE_MS = 300;

// ── State ──────────────────────────────────────────────────────────────────

/** The debounced collector for extracted URLs. */
let collector: DebouncedCollector<ExtractedUrlInfo> | null = null;

/** The URL extractor instance. */
let extractor: UrlExtractor | null = null;

/** The cached tab ID. */
let _tabId: number | undefined;

// ── Initialization ─────────────────────────────────────────────────────────

/**
 * Initialize the content script.
 *
 * Called once when the content script is injected into the page context.
 * Sets up the debounced collector and the URL extractor.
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

  // Create the debounced collector that batches extracted URLs
  // and dispatches them to the background service worker.
  collector = createDebouncedCollector<ExtractedUrlInfo>(
    DEBOUNCE_MS,
    (urls: ExtractedUrlInfo[]) => {
      // Guard: if the extension context was invalidated, skip sending
      try {
        if (typeof chrome === 'undefined' || !chrome.runtime?.id) {
          return;
        }
      } catch {
        // chrome.runtime.id may throw if the extension context is gone
        return;
      }

      sendUrlsForScanning(urls, _tabId);
    },
  );

  // Create the URL extractor that discovers URLs from the page context
  // and pushes them into the debounced collector.
  extractor = new UrlExtractor((urls: ExtractedUrlInfo[]) => {
    if (collector) {
      collector.addMany(urls);
    }
  });

  // Initialize the extractor (reads config, extracts current URL & anchors,
  // sets up observers). Errors are caught to ensure the content script never
  // crashes the host page.
  try {
    await extractor.initialize();
  } catch (err) {
    console.warn('[PhishGuard] Content script initialization error:', err);
  }
}

// ── Start ──────────────────────────────────────────────────────────────────

// Execute initialization as soon as the content script runs.
// The manifest declares `run_at: document_start`, so this executes early.
initialize().catch((err: unknown) => {
  console.warn('[PhishGuard] Content script failed to initialize:', err);
});

// ── Cleanup on page unload ─────────────────────────────────────────────────

/**
 * Clean up resources when the page is unloaded.
 *
 * This is important for the MutationObserver and event listeners to ensure
 * they don't leak across page navigations within a tab.
 */
window.addEventListener('beforeunload', () => {
  if (collector) {
    // Flush any remaining buffered URLs before the page goes away
    collector.flush();
    collector.cancel();
    collector = null;
  }

  if (extractor) {
    extractor.destroy();
    extractor = null;
  }
});

// ── Barrel Export ──────────────────────────────────────────────────────────

export { UrlExtractor } from './url-extractor';
export type { ExtractedUrlInfo, UrlSource, UrlExtractedCallback } from './url-extractor';
export { createDebouncedCollector } from './debouncer';
export type { DebouncedCollector } from './debouncer';
export { sendUrlsForScanning, getCurrentTabId } from './messenger';
