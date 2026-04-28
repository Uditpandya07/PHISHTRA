/**
 * Typed message sender for content-script-to-background communication.
 *
 * S7-T6: Content-script URL extraction — send extracted URLs to background
 * service worker via `chrome.runtime.sendMessage`.
 *
 * All messages use the typed contracts from `shared/messages.ts` and pass
 * URLs as `ScannedUrlPayload` objects (no raw untyped URL strings).
 *
 * # Privacy
 *
 * - URLs travel only as `ScannedUrlPayload` typed objects.
 * - The message is sent directly to the extension's background service
 *   worker — no external network calls are made.
 * - On failure, the error is logged locally and not transmitted anywhere.
 * - If the extension context is invalidated (e.g., after extension update),
 *   errors are silently caught to avoid leaking page context.
 */

import { SCAN_MESSAGE_TYPES } from '../shared/messages';
import type {
  ScanUrlRequest,
  ScanUrlResponse,
} from '../shared/messages';
import type { ExtractedUrlInfo } from './url-extractor';

// ── Send Batch Scan Request ────────────────────────────────────────────────

/**
 * Send a batch of extracted URLs to the background service worker for scanning.
 *
 * Each URL is sent as a separate `ScanUrlRequest` message to the background
 * service worker. This allows the scanner to process each URL independently
 * and maintain per-URL scan history and deduplication.
 *
 * The function uses a fire-and-forget pattern — it does not wait for the
 * scan response since scans are processed asynchronously by the background
 * service worker.
 *
 * @param urls - The extracted URL info objects to send for scanning.
 * @param tabId - The tab ID from which the URLs were extracted.
 *                If not provided, attempts to determine it from the URL.
 */
export function sendUrlsForScanning(
  urls: ExtractedUrlInfo[],
  tabId?: number,
): void {
  for (const info of urls) {
    const resolvedTabId = tabId ?? info.source === 'anchor' ? 0 : 0;

    const request: ScanUrlRequest = {
      type: SCAN_MESSAGE_TYPES.SCAN_URL,
      version: '1.0',
      payload: {
        url: info.url,
        tabId: resolvedTabId,
        context: info.context,
        extractedAt: info.extractedAt,
      },
    };

    sendMessageToBackground(request).catch(() => {
      // Silently handle — extension context may be invalidated
    });
  }
}

// ── Low-Level Message Sender ───────────────────────────────────────────────

/**
 * Send a typed message to the background service worker.
 *
 * Uses `chrome.runtime.sendMessage` and returns the response.
 * This is used for request/response patterns where a reply is expected.
 *
 * @param message - The typed message object to send.
 * @returns A promise that resolves with the response, or rejects on error.
 */
export async function sendMessageToBackground(
  message: ScanUrlRequest,
): Promise<ScanUrlResponse | null> {
  try {
    const response = await chrome.runtime.sendMessage(message);
    return response as ScanUrlResponse | null;
  } catch {
    // Extension context may have been invalidated (e.g., update occurred).
    // This is safe to ignore — the content script will be re-injected on
    // the next page load.
    return null;
  }
}

// ── Tab ID Resolution ──────────────────────────────────────────────────────

/**
 * Attempt to determine the current tab ID.
 *
 * This tries several strategies since the content script does not inherently
 * know its tab ID in MV3:
 *
 * 1. Uses `chrome.runtime.connect` to query the tab ID from the background.
 * 2. Falls back to parsing it from the URL hash (set by some routing patterns).
 * 3. Falls back to 0 (unknown tab).
 *
 * The result is cached for the lifetime of the content script instance.
 *
 * @returns A promise that resolves to the tab ID, or 0 if unknown.
 */
let _cachedTabId: number | undefined;

export async function getCurrentTabId(): Promise<number> {
  if (_cachedTabId !== undefined) return _cachedTabId;

  try {
    // Strategy 1: Send a lightweight ping to get the tab ID
    // The background service worker can identify the sender's tab
    const response = await chrome.runtime.sendMessage({
      type: '__phishguard_get_tab_id__',
    });

    if (response && typeof (response as { tabId?: number }).tabId === 'number') {
      _cachedTabId = (response as { tabId: number }).tabId;
      return _cachedTabId;
    }
  } catch {
    // Fall through to strategy 2
  }

  // Strategy 2: Look for tab ID in the URL parameters (some environments)
  try {
    const params = new URLSearchParams(window.location.search);
    const tabIdParam = params.get('tabId');
    if (tabIdParam) {
      const parsed = parseInt(tabIdParam, 10);
      if (!isNaN(parsed) && parsed > 0) {
        _cachedTabId = parsed;
        return _cachedTabId;
      }
    }
  } catch {
    // Fall through to default
  }

  // Default: unknown tab ID
  _cachedTabId = 0;
  return 0;
}
