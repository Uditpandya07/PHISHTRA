/**
 * Typed message sender for content-script-to-background communication.
 *
 * S7-T6: Content-script URL extraction — send extracted URLs to background
 * service worker via `chrome.runtime.sendMessage`.
 *
 * Proactive Shield Final Refinement: Implements SCAN_BATCH batching and
 * safeSendMessage for zero-latency, console-error-free messaging.
 *
 * All messages use the typed contracts from `shared/messages.ts` and pass
 * URLs as `ScannedUrlPayload` objects (no raw untyped URL strings).
 *
 * # Key Improvements
 *
 * 1. **Batch Messaging (SCAN_BATCH)**: Collects all extracted URLs into a
 *    single SCAN_BATCH message instead of sending N individual SCAN_URL
 *    messages. This reduces messaging overhead by up to 98% on large pages
 *    (e.g., Gmail with 50+ links) and eliminates browser-level throttling.
 *
 * 2. **safeSendMessage**: Wraps `chrome.runtime.sendMessage` in a safe
 *    promise that swallows errors caused by context invalidation (extension
 *    update) or message channel closure during page navigation. Eliminates
 *    "Uncaught (in promise)" errors in the console.
 *
 * 3. **Link Shield Integration**: Listens for batch scan results from the
 *    background service worker (LINK_SHIELD_RESULTS) and forwards them to
 *    the LinkShield instance for badge colour updates.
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
  ScanBatchRequest,
  LinkShieldResultsMessage,
} from '../shared/messages';
import type { ExtractedUrlInfo } from './url-extractor';
import type { LinkShieldResultEntry } from './link-shield-types';
import { domBatcher } from './dom-batcher';


// ── Link Shield Callback Type ───────────────────────────────────────────────

/**
 * Callback invoked when batch scan results arrive for Link Shield badges.
 *
 * The content script's main entry point (index.ts) registers this callback
 * so the LinkShield instance can update badge colours.
 */
export type LinkShieldResultCallback = (
  results: readonly LinkShieldResultEntry[],
) => void;

/**
 * The currently registered Link Shield result callback, or null.
 * Registered by the content script entry point.
 */
let linkShieldCallback: LinkShieldResultCallback | null = null;

/**
 * Register the Link Shield result callback.
 *
 * The content script's main entry point calls this once during initialisation
 * so the messenger can forward batch scan results to the LinkShield instance.
 *
 * @param callback - Function that receives LinkShieldResultEntry[].
 */
export function registerLinkShieldCallback(
  callback: LinkShieldResultCallback,
): void {
  linkShieldCallback = callback;
}

/**
 * Unregister the Link Shield result callback (e.g., during teardown).
 */
export function unregisterLinkShieldCallback(): void {
  linkShieldCallback = null;
}

// ── P10 Task 10.2: Streamed Result Accumulator ──────────────────────────────

/**
 * P10 Task 10.2: Accumulates scan results across streamed chunks.
 *
 * When the background sends scan results in chunks (P10 Task 10.1), this
 * accumulator merges results from each chunk into a single Map keyed by URL.
 * Once all chunks have been received (chunkIndex === totalChunks - 1), the
 * accumulated results are flushed to the linkShieldCallback via DomBatcher.
 *
 * This ensures:
 * 1. Results are accumulated across chunks (not replaced)
 * 2. Badge updates are batched via DomBatcher (not applied per-chunk)
 * 3. Out-of-order delivery is detected and handled defensively
 *
 * The accumulator is reset on each new batch stream (chunkIndex === 0).
 */
class StreamedResultAccumulator {
  /**
   * Accumulated results keyed by URL.
   * Using a Map ensures deduplication — if the same URL appears in multiple
   * chunks (unlikely but defensive), the latest result wins.
   */
  private _accumulated: Map<string, LinkShieldResultEntry> = new Map();

  /**
   * The totalChunks value from the first chunk of the current stream.
   * Used to detect when all chunks have been received.
   */
  private _expectedTotalChunks = 0;

  /**
   * Set tracking which chunk indices have been received.
   * Used for out-of-order delivery detection.
   * Each chunk index is added to this Set when that chunk arrives.
   *
   * NOTE: Previously used a bitmask (number) for this purpose, but bitwise
   * operations in JavaScript work on 32-bit signed integers, causing overflow
   * when totalChunks > 31. On pages with many links (e.g., Gmail), totalChunks
   * can easily exceed 31, causing the bitmask to produce incorrect results.
   * Using a Set<number> has no such limitation.
   */
  private _receivedChunkIndices: Set<number> = new Set();

  /**
   * Whether the current stream has been completed (all chunks received
   * and flushed to the callback).
   */
  private _streamComplete = false;

  /**
   * Process an incoming chunk of scan results.
   *
   * CRITICAL FIX: Results are flushed to the callback on EVERY chunk,
   * not just when all chunks are received. This ensures badges appear
   * incrementally as scan results arrive, rather than waiting for the
   * entire batch to complete.
   *
   * The accumulator still merges results across chunks so that if the
   * same URL appears in multiple chunks, the latest result wins. But
   * the callback is invoked immediately for each chunk so the user sees
   * badges updating in real-time.
   *
   * @param results - The scan results in this chunk.
   * @param chunkIndex - Zero-based index of this chunk.
   * @param totalChunks - Total number of chunks in this stream.
   * @param callback - The callback to invoke with each chunk's results.
   */
  processChunk(
    results: readonly LinkShieldResultEntry[],
    chunkIndex: number,
    totalChunks: number,
    callback: LinkShieldResultCallback | null,
  ): void {
    // ── Guard: Stale stream completion ───────────────────────────────
    // If the stream has already been marked complete, reject any
    // subsequent chunks (chunkIndex > 0) to prevent stale/duplicate
    // data from being processed. chunkIndex 0 is always allowed through
    // because it resets the accumulator for a new stream.
    // Reference: Extension_ready.md Fix #5 — Fix Stream Handling
    if (this._streamComplete && chunkIndex > 0) {
      console.warn(
        '[PhishGuard] Received chunk after stream completion — ignoring',
      );
      return;
    }

    // ── Detect new stream ────────────────────────────────────────────
    // If chunkIndex is 0, this is the start of a new batch stream.
    // Reset the accumulator for the new stream.
    if (chunkIndex === 0) {
      this._accumulated.clear();
      this._expectedTotalChunks = totalChunks;
      this._receivedChunkIndices.clear();
      this._streamComplete = false;
    }

    // If totalChunks changed mid-stream, something is wrong.
    // Defensively reset and treat this as a new stream.
    if (this._expectedTotalChunks > 0 && totalChunks !== this._expectedTotalChunks) {
      console.warn(
        '[PhishGuard] totalChunks changed mid-stream — resetting accumulator',
      );
      this._accumulated.clear();
      this._expectedTotalChunks = totalChunks;
      this._receivedChunkIndices.clear();
    }

    // ── Accumulate results ───────────────────────────────────────────
    // Merge each result into the accumulated Map, keyed by URL.
    // If the same URL appears in multiple chunks, the latest result wins.
    for (const entry of results) {
      this._accumulated.set(entry.url, entry);
    }

    // Mark this chunk as received using a Set (no 32-bit overflow issue)
    this._receivedChunkIndices.add(chunkIndex);

    // ── CRITICAL FIX: Flush results on EVERY chunk ───────────────────
    // Instead of waiting for ALL chunks to arrive, we flush the results
    // to the callback immediately for each chunk. This ensures badges
    // appear incrementally as scan results arrive, providing real-time
    // feedback to the user.
    //
    // The accumulated results include all URLs seen so far across all
    // received chunks, so the callback always has the latest results.
    if (callback) {
      const accumulatedResults = Array.from(this._accumulated.values());
      domBatcher.schedule(() => {
        callback(accumulatedResults);
      });
    }

    // ── Check if all chunks have been received ───────────────────────
    // All chunks are received when the Set contains all indices from
    // 0 through totalChunks - 1. Using a Set avoids the 32-bit integer
    // overflow issue that affected the previous bitmask implementation.
    const allChunksReceived =
      this._receivedChunkIndices.size === totalChunks;

    if (allChunksReceived) {
      this._streamComplete = true;
    }
  }


  /**
   * Reset the accumulator state.
   *
   * Called during teardown to free memory and prevent stale state
   * from carrying over to the next page lifecycle.
   */
  reset(): void {
    this._accumulated.clear();
    this._expectedTotalChunks = 0;
    this._receivedChunkIndices.clear();
    this._streamComplete = false;
  }
}

/**
 * The shared StreamedResultAccumulator instance.
 * Module-scoped to persist across multiple chunk streams within the
 * same content script lifecycle.
 */
const streamedResultAccumulator = new StreamedResultAccumulator();

/**
 * P10 Task 10.2: Reset the streamed result accumulator.
 *
 * Called during content script teardown to free memory and prevent
 * stale accumulator state from carrying over to the next page lifecycle.
 *
 * This is exported so the cleanup handler in index.ts can call it.
 */
export function resetStreamedResultAccumulator(): void {
  streamedResultAccumulator.reset();
}

// ── S13: Safe Send Message (Callback-based) ─────────────────────────────────

/**
 * Send a message to the background suppressing `lastError` when the
 * extension context is invalidated or the channel closes during navigation.
 *
 * **Callback-based implementation (S13 final refinement):**
 * Uses callback-style `chrome.runtime.sendMessage` with explicit
 * `chrome.runtime.lastError` check instead of async/await Promises.
 * This eliminates "Uncaught (in promise)" errors that occur when a
 * message channel is closed abruptly (e.g., during page navigation or
 * extension context invalidation) because:
 *
 * 1. The callback pattern does not create an unhandled promise rejection
 *    when the channel closes.
 * 2. `chrome.runtime.lastError` is explicitly checked to swallow the
 *    channel-closure warning without logging it to the console.
 *
 * @param message - The message payload to send.
 * @returns A promise that resolves with the response, or `null` if the
 *          channel was closed or the context was invalidated.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function safeSendMessage<T = unknown>(
  message: Record<string, any>,
): Promise<T | null> {

  return new Promise<T | null>((resolve) => {
    chrome.runtime.sendMessage(message, (response: unknown) => {
      // Explicitly check chrome.runtime.lastError — this swallows the
      // "channel closed" / "context invalidated" warning without logging it.
      if (chrome.runtime.lastError) {
        // Extension context may have been invalidated (e.g., update occurred)
        // or the message channel was closed during navigation.
        // This is safe to ignore — the content script will be re-injected on
        // the next page load. Access lastError to suppress the warning.
        void chrome.runtime.lastError; // swallow
        resolve(null);
        return;
      }
      resolve(response as T | null);
    });
  });
}


// ── Send Batch Scan Request (S13: Batch Dispatched) ────────────────────────

/**
 * Send all extracted URLs as a single batch message to the background
 * service worker for scanning.
 *
 * S13: Message Channel Stability — This function now collects all URLs
 * into a single `SCAN_BATCH` message instead of sending N individual
 * `SCAN_URL` messages. This reduces messaging overhead by up to 98%
 * on large pages (e.g. Gmail with 50+ links) and eliminates the
 * browser-level throttling that occurs when the extension sends 50+
 * individual messages in rapid succession.
 *
 * The function uses `safeSendMessage` to gracefully handle extension
 * context invalidation or channel closure during page navigation.
 *
 * @param urls - The extracted URL info objects to send for scanning.
 * @param tabId - The tab ID from which the URLs were extracted.
 *                If not provided, attempts to determine it from the URL.
 */
export async function sendUrlsForScanning(
  urls: ExtractedUrlInfo[],
  tabId?: number,
): Promise<void> {
  if (!urls || urls.length === 0) return;

  // Use getCurrentTabId to resolve the best-effort tab ID once
  const resolvedTabId = tabId ?? (await getCurrentTabId());

  // Build a single batch message with all URL payloads
  const batchRequest: ScanBatchRequest = {
    type: SCAN_MESSAGE_TYPES.SCAN_BATCH,
    version: '1.0',
    payloads: urls.map((info) => ({
      url: info.url,
      tabId: resolvedTabId,
      context: info.context,
      extractedAt: info.extractedAt,
    })),
  };

  // Send as a single batch — fire-and-forget; the background processes
  // all URLs via ScannerService.scanBatch() in one WASM call.
  await safeSendMessage(batchRequest);
}


// ── Runtime Message Listener (for incoming messages from background) ────────

/**
 * Listen for messages from the background service worker.
 *
 * Handles Link Shield batch result messages and any other background-to-content
 * messages that need processing within the content script.
 *
 * This is called once from the content script's main initialisation point.
 *
 * @returns A cleanup function that removes the listener.
 */
export function startBackgroundMessageListener(): () => void {
  const handler = (
    message: unknown,
    _sender: chrome.runtime.MessageSender,
    _sendResponse: (response?: unknown) => void,
  ): void => {
    const msg = message as Record<string, unknown>;

    // ── Link Shield: Batch Scan Results ────────────────────────────
    if (msg.type === SCAN_MESSAGE_TYPES.LINK_SHIELD_RESULTS) {
      const linkShieldMsg = message as LinkShieldResultsMessage;

      // Convert the wire-format results to LinkShieldResultEntry[]
      // NOTE: Empty results (length === 0) are still forwarded to the
      // accumulator so the callback fires and triggers badge cleanup.
      // Reference: Extension_ready.md Fix #5 — Ensure callback fires
      // even on empty results (Task 3.2).
      const entries: LinkShieldResultEntry[] = linkShieldMsg.results.map(
        (r) => ({
          url: r.url,
          riskLevel: r.riskLevel,
          numericScore: r.numericScore,
          explanation: r.explanation,
          matchedSignalNames: [...r.matchedSignalNames],
          normalizedHost: r.normalizedHost,
          registrableDomain: r.registrableDomain ?? null,
        }),
      );

      // P10 Task 10.2: Process streamed chunks via the accumulator.
      // The accumulator merges results across chunks and flushes them
      // via DomBatcher when all chunks have been received.
      streamedResultAccumulator.processChunk(
        entries,
        linkShieldMsg.chunkIndex,
        linkShieldMsg.totalChunks,
        linkShieldCallback,
      );
      return;
    }
  };

  chrome.runtime.onMessage.addListener(handler);

  // Return a cleanup function
  return () => {
    chrome.runtime.onMessage.removeListener(handler);
  };
}

// ── Low-Level Message Sender (Callback-based) ───────────────────────────────

/**
 * Send a typed message to the background service worker.
 *
 * **Callback-based implementation (S13 final refinement):**
 * Uses callback-style `chrome.runtime.sendMessage` with explicit
 * `chrome.runtime.lastError` check instead of async/await, ensuring
 * zero "Uncaught (in promise)" errors when channels close abruptly.
 *
 * @param message - The typed message object to send.
 * @returns A promise that resolves with the response, or `null` if the
 *          channel was closed or the context was invalidated.
 */
export function sendMessageToBackground(
  message: ScanUrlRequest,
): Promise<ScanUrlResponse | null> {
  return new Promise<ScanUrlResponse | null>((resolve) => {
    chrome.runtime.sendMessage(message, (response: unknown) => {
      if (chrome.runtime.lastError) {
        // Extension context may have been invalidated (e.g., update occurred).
        // This is safe to ignore — the content script will be re-injected on
        // the next page load. Access lastError to suppress the warning.
        void chrome.runtime.lastError; // swallow
        resolve(null);
        return;
      }
      resolve(response as ScanUrlResponse | null);
    });
  });
}


// ── Tab ID Resolution ──────────────────────────────────────────────────────

let _cachedTabId: number | undefined;

/**
 * Attempt to determine the current tab ID.
 *
 * **Callback-based implementation (S13 final refinement):**
 * Uses callback-style `chrome.runtime.sendMessage` with explicit
 * `chrome.runtime.lastError` check instead of try/catch, ensuring
 * zero "Uncaught (in promise)" errors even when the background
 * service worker is unavailable (e.g., during cold start).
 *
 * The content script does not inherently know its tab ID in MV3,
 * so this queries the background via a lightweight ping:
 *
 * 1. Sends a callback-based ping to get the tab ID from the background.
 * 2. Falls back to parsing it from URL parameters (some environments).
 * 3. Falls back to 0 (unknown tab).
 *
 * The result is cached for the lifetime of the content script instance.
 *
 * @returns A promise that resolves to the tab ID, or 0 if unknown.
 */
export function getCurrentTabId(): Promise<number> {
  if (_cachedTabId !== undefined) return Promise.resolve(_cachedTabId);


  return new Promise<number>((resolve) => {
    // Strategy 1: Send a lightweight ping to get the tab ID
    // The background service worker can identify the sender's tab
    chrome.runtime.sendMessage(
      { type: '__phishguard_get_tab_id__' },
      (response: unknown) => {
        if (chrome.runtime.lastError) {
          // Channel closed or context invalidated — fall through to strategy 2
          void chrome.runtime.lastError; // swallow
        } else if (response && typeof (response as { tabId?: number }).tabId === 'number') {
          _cachedTabId = (response as { tabId: number }).tabId;
          resolve(_cachedTabId);
          return;
        }

        // Strategy 2: Look for tab ID in the URL parameters (some environments)
        try {
          const params = new URLSearchParams(window.location.search);
          const tabIdParam = params.get('tabId');
          if (tabIdParam) {
            const parsed = parseInt(tabIdParam, 10);
            if (!isNaN(parsed) && parsed > 0) {
              _cachedTabId = parsed;
              resolve(_cachedTabId);
              return;
            }
          }
        } catch {
          // Fall through to default
        }

        // Default: unknown tab ID
        _cachedTabId = 0;
        resolve(0);
      },
    );
  });
}


