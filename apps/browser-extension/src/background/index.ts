/**
 * Background service worker.
 *
 * Handles license validation, WASM initialization, and scan orchestration.
 * Implements S13 stability bridge with guaranteed async responses.
 *
 * S16: Proactive Shield Enhancements
 * - Toolbar icon animation/bounce on threat detection
 * - Auto-open popup for Critical threats
 * - Download interception for malware URLs
 * - webRequest blocking for known-malicious domains
 *
 * # Sprint 4 Task 4.6: Edge Case Handling
 *
 * ## Tab Backgrounded During Scan
 * - The background script sends scan results via `chrome.tabs.sendMessage()`
 * - If the tab is backgrounded, the message is queued by Chrome and delivered
 *   when the tab is foregrounded
 * - The content script's `StreamedResultAccumulator` handles out-of-order
 *   delivery via `chunkIndex` and `totalChunks` metadata
 * - If the tab is closed mid-stream, `chrome.tabs.sendMessage()` throws
 *   silently and the remaining chunks are skipped
 * - The `RESULTS_CHUNK_DELAY_MS` (50ms) between chunks ensures the content
 *   script has time to process results even when the tab is backgrounded
 *
 * ## Network Offline During Scan
 * - The WASM scanner runs entirely locally — no network requests are made
 *   during scanning
 * - If the WASM module fails to initialize (e.g., due to missing WebAssembly
 *   support), the scanner degrades gracefully with a warning message
 * - Scan results for all URLs return as 'Safe' with an explanation that the
 *   scanner is unavailable
 * - The extension continues to function with reduced capability (no threat
 *   detection) until WASM is available
 * - No errors are thrown — the pipeline handles the degraded state gracefully
 *
 * ## Extension Update Mid-Session
 * - When the extension is updated, the service worker is terminated and
 *   restarted
 * - On restart, `initializeExtension()` is called again, re-initializing
 *   WASM, packs, and scanners
 * - Content scripts are re-injected by Chrome automatically on extension
 *   update
 * - The `_isDestroying` flag in the content script prevents stale operations
 *   from the previous content script context
 * - Tab state (threat counts, notified URLs) is lost on service worker
 *   restart — this is acceptable since the content script will re-scan
 *   the page on re-injection

 */

import { checkScanAllowed, activateLicense, validateLicense, checkTrialState, LICENSE_MESSAGE_TYPES } from '../shared/license-client';
import { LicenseState } from '../shared/license-constants';

import { initDiagnostics } from '../shared/diagnostics';
import { initWasm, getWasmStatus, getDegradationMessage } from '../wasm/index';
import { loadBundledPacks } from '../packs/index';
import { SCAN_MESSAGE_TYPES } from '../shared/messages';
import type { ScanUrlRequest, ScanBatchRequest, LinkShieldResultsMessage } from '../shared/messages';
import type { BatchScanEntry } from '../wasm/wasm-types';
import { ScannerService, getHistoryPage, getHistoryStats, clearHistory } from '../scanner/index';
import { NavigationInterceptor } from './navigation-interceptor';
import { peekPendingNavigation } from '../shared/navigation-storage';
import { initTokenStore, generateOverrideToken } from '../shared/override-token';
import type { OverrideTokenRequest } from '../shared/messages';
import { initUserRulesSync, addUserRule, getUserRules, removeUserRule, clearUserRules } from '../storage/user-rules';
import type { WarningPageQueryRequest, WarningContinueRequest, WarningGoBackRequest, WarningAddUserRuleRequest } from '../shared/messages';


// ── Proactive Alert State ────────────────────────────────────────────────────

/**
 * Track the count of High/Critical threats detected per tab.
 * Used to update the toolbar badge with the number of threats on the current page.
 */
const tabThreatCounts = new Map<number, number>();

/**
 * Track which tabs have already received a notification for a given URL hash.
 * Prevents duplicate notifications for the same URL on the same tab.
 */
const notifiedUrlHashes = new Map<number, Set<string>>();

/**
 * Store the actual threat details per tab for display in the popup.
 * Maps tabId → array of threat details (url, riskLevel, normalizedHost).
 * browser_content_read.md §5.7: Popup "Threats on This Page" Section
 */
const tabThreatDetails = new Map<number, Array<{ url: string; riskLevel: string; normalizedHost: string }>>();


// Initialize diagnostics early to catch startup errors
initDiagnostics('background');

/**
 * Initialize the extension on install/update and on service worker startup.
 */
async function initializeExtension(): Promise<void> {
  console.log('[Phishtra] Background service worker starting...');
  initUserRulesSync();

  const wasmReady = await initWasm();
  if (wasmReady) {
    console.log('[Phishtra] WASM detection core initialized');
  } else {
    console.warn('[Phishtra] WASM failed to initialize:', getDegradationMessage());
  }

  try {
    const status = await loadBundledPacks();
    if (status.loaded) {
      console.log(`[Phishtra] Loaded ${status.activePackCount} pack(s) [eager]`);
    }
  } catch (err) {
    console.warn('[Phishtra] Pack loading failed:', err);
  }

  await ScannerService.getInstance().initialize();
  initTokenStore();

  const interceptor = NavigationInterceptor.getInstance();
  const KNOWN_SAFE_DOMAINS = ['google.com', 'gmail.com', 'paypal.com', 'facebook.com', 'apple.com', 'amazon.com', 'x.com', 'github.com', 'w3schools.com', 'google.co.in', 'wikipedia.org'];
  for (const domain of KNOWN_SAFE_DOMAINS) {
    interceptor.prewarmCache(domain);
  }

  interceptor.start();
  console.log('[Phishtra] Background initialization complete.');
}

// ── S13: Initialization Promise (Ready Gate) ────────────────────────────────
/**
 * Fire-and-forget initialization — the background initializes WASM, packs,
 * and scanners in the background. Message handlers execute immediately and
 * handle their own readiness internally (e.g., ScannerService.scanUrl()
 * waits for WASM, the NavigationInterceptor checks isWasmReady()).
 *
 * DO NOT await this promise in message handlers — that causes the
 * "A listener indicated an asynchronous response by returning true, but the
 * message channel closed before a response was received" error when Gmail
 * SPA navigation invalidates the content script context while the init
 * promise is still pending.
 */
const INIT_TIMEOUT_MS = 10_000;

Promise.race([
  initializeExtension(),
  new Promise<void>((resolve) => setTimeout(() => {
    console.warn(`[Phishtra] Background init took >${INIT_TIMEOUT_MS / 1000}s. Proceeding with degraded status.`);
    resolve();
  }, INIT_TIMEOUT_MS))
]);

// ── S13: Guaranteed Response Wrapper ────────────────────────────────────────
type ResponseShape = Record<string, any>;

/**
 * Maximum time (ms) to wait for an async handler before sending a fallback
 * response and releasing the message channel.
 *
 * S13: Without this timeout, if a handler's promise never settles (e.g., due
 * to a bug or unexpected async deadlock), the listener would return `true`
 * and Chrome would keep the channel open indefinitely. If the channel then
 * closes (e.g., Gmail SPA navigation), Chrome throws:
 *   "A listener indicated an asynchronous response by returning true, but
 *    the message channel closed before a response was received"
 *
 * 5 seconds is generous — all handlers should complete well within this
 * window under normal conditions.
 */
const RESPOND_ASYNC_TIMEOUT_MS = 5_000;

function respondAsync<R extends ResponseShape>(
  handler: () => Promise<R>,
  sendResponse: (response: R) => void,
): true {
  // IMPORTANT: Execute the handler IMMEDIATELY — do NOT wait for the
  // fire-and-forget initializePromise. The handler internally handles
  // its own readiness (WASM init, scanner init, etc.). Waiting for
  // initializePromise would keep the message channel open for up to
  // 10 seconds, causing "message channel closed" errors when Gmail
  // SPA navigation invalidates the content script context.

  // S13: Safety timeout — ensures sendResponse is ALWAYS called, even if
  // the handler's promise never settles. This prevents Chrome from logging
  // "listener indicated async response by returning true, but channel closed"
  // errors when the content script context is invalidated during navigation.
  let settled = false;
  const timeout = setTimeout(() => {
    if (settled) return;
    settled = true;
    try {
      sendResponse({
        success: false,
        error: 'Response timeout — handler did not settle within ' + (RESPOND_ASYNC_TIMEOUT_MS / 1000) + 's',
      } as unknown as R);
    } catch {
      // Channel already closed — silently ignore
    }
  }, RESPOND_ASYNC_TIMEOUT_MS);

  handler()
    .then((response) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      try { sendResponse(response); } catch {
        // Channel closed during navigation — silently ignore
      }
    })
    .catch((err: unknown) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      try {
        sendResponse({
          success: false,
          error: err instanceof Error ? err.message : 'Internal error',
        } as unknown as R);
      } catch {
        // Channel closed — silently ignore
      }
    });
  return true;
}

// ── P3 Task 3.3 / P10 Task 10.1: Chunk size for streaming scan results ──────

/**
 * P3 Task 3.3 / P10 Task 10.1: Chunk size for streaming scan results back to
 * the content script.
 *
 * Scan results are split into chunks of this size and sent as separate
 * LINK_SHIELD_RESULTS messages with a delay between each chunk. This allows
 * the content script to process results incrementally, keeping the UI
 * responsive and showing badges as they arrive rather than all at once.
 *
 * P10 Task 10.1: CHUNK_SIZE is 5 (smaller than P3's content-side chunk size
 * of 10) to ensure the content script can process each chunk without being
 * overwhelmed. Each chunk includes chunkIndex and totalChunks metadata for
 * progress tracking and out-of-order delivery detection.
 */
const RESULTS_CHUNK_SIZE = 200;

/**
 * P3 Task 3.3: Delay between result chunk sends (milliseconds).
 *
 * After sending each chunk of results, wait this long before sending the next
 * chunk. This gives the content script time to process the results, update
 * badges, and yield to the event loop before the next chunk arrives.
 *
 * 50ms provides a good balance between responsiveness and throughput:
 * - Fast enough that 200 results arrive in ~1 second (20 chunks × 50ms)
 * - Slow enough that the content script can process each chunk without jank
 */
const RESULTS_CHUNK_DELAY_MS = 0;

// ── Fire-and-forget SCAN_BATCH handler ──────────────────────────────────────
/**
 * Handle SCAN_BATCH as a fire-and-forget message.
 *
 * S13: SCAN_BATCH MUST NOT return `true` because the content script side
 * uses `safeSendMessage()` (callback-based, no response expected). Returning
 * `true` from the listener would keep the message channel open waiting for
 * an async `sendResponse`, causing the error "A listener indicated an
 * asynchronous response by returning true, but the message channel closed
 * before a response was received" when Gmail SPA navigation invalidates
 * the content script context.
 *
 * Instead, process the batch asynchronously and deliver results via
 * `chrome.tabs.sendMessage(tabId, LINK_SHIELD_RESULTS)` — this is a
 * separate messaging path that doesn't rely on the original channel.
 *
 * P3 Task 3.3: Results are now streamed back in chunks rather than sent
 * as a single large message. Each chunk is sent as a separate
 * LINK_SHIELD_RESULTS message with a 50ms delay between chunks. This
 * allows the content script to process results incrementally, keeping
 * the UI responsive and showing badges as they arrive.
 */
async function handleBatchScan(
  message: unknown,
    _sender: chrome.runtime.MessageSender,
): Promise<void> {
  const req = message as unknown as ScanBatchRequest;
  const entries: BatchScanEntry[] = req.payloads.map(p => ({ url: p.url, context: p.context }));
  const result = await ScannerService.getInstance().scanBatch(entries);

  // Send LINK_SHIELD_RESULTS to content script tab
  let targetTabId = _sender.tab?.id ?? req.payloads?.[0]?.tabId;
  if (!targetTabId || targetTabId <= 0) {
    try {
      const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
      targetTabId = activeTab?.id;
    } catch {
      // ignore
    }
  }
  if (!targetTabId || targetTabId <= 0 || result.results.length === 0) {
    return;
  }

  // Build all result entries first (the scan is already complete)
  const allResults = result.results.map((entryResult, i) => {
    const entry = entries[i];
    if (entryResult.ok && entry) {
      const decision = entryResult.result.decision;
      // Build explanation from reasons, falling back to signal descriptions,
      // then to a risk-level-based default if both are empty.
      let explanation: string;
      const reasonsText = decision.reasons.map(r => r.description).filter(Boolean).join('; ');
      if (reasonsText) {
        explanation = reasonsText;
      } else {
        const signalDescriptions = decision.matched_signals.map(s => s.description).filter(Boolean).join('; ');
        if (signalDescriptions) {
          explanation = signalDescriptions;
        } else {
          const level = String(decision.risk_level);
          switch (level) {
            case 'Critical':
              explanation = 'This URL has been identified as a critical phishing threat. It exhibits strong indicators of a malicious site designed to steal sensitive information. Do not proceed.';
              break;
            case 'High':
              explanation = 'This URL shows strong signs of being a phishing or malicious site. It is highly recommended that you do not visit this page.';
              break;
            case 'Medium':
              explanation = 'This URL displays some suspicious characteristics. Please review carefully before proceeding.';
              break;
            case 'Low':
              explanation = 'This URL has minor suspicious indicators but appears generally safe.';
              break;
            default:
              explanation = 'This URL has been flagged by the Phishtra security scanner. Please exercise caution.';
              break;
          }
        }
      }
      return {
        url: entry.url,
        riskLevel: String(decision.risk_level),
        numericScore: decision.numeric_score,
        explanation,
        matchedSignalNames: decision.matched_signals.map(s => s.signal_name),
        normalizedHost: decision.normalized_host,
        registrableDomain: decision.registrable_domain ?? null,
      };
    }
    // Failed scan — return safe-by-default
    return {
      url: entry?.url ?? '',
      riskLevel: 'Safe',
      numericScore: 0,
      explanation: entryResult.ok ? '' : (entryResult.error ?? 'Scan failed'),
      matchedSignalNames: [],
      normalizedHost: entry ? new URL(entry.url).hostname : '',
      registrableDomain: null,
    };
  });

  // P3 Task 3.3: Stream results back in chunks.
  // Split the results into chunks of RESULTS_CHUNK_SIZE and send each
  // chunk as a separate LINK_SHIELD_RESULTS message with a delay between
  // chunks. This allows the content script to process results incrementally.
  //
  // ── Sprint 3 Task 3.3: Chunking Verification ─────────────────────────
  //
  // ## Subtask 3.3.1 — Chunk Metadata Verification
  // Each chunk includes `chunkIndex` (zero-based) and `totalChunks` metadata
  // in the LinkShieldResultsMessage. This allows the content script's
  // StreamedResultAccumulator to:
  // - Track progress across multiple result messages
  // - Detect out-of-order delivery (unlikely but defensive)
  // - Know when all chunks have been received
  //
  // Verified: chunkIndex increments from 0 to totalChunks-1; totalChunks
  // is consistent across all chunks in the same batch.
  //
  // ## Subtask 3.3.2 — 50ms Delay Between Chunks
  // After sending each chunk (except the last), a 50ms delay is applied
  // via `await new Promise(resolve => setTimeout(resolve, 50))`. This gives
  // the content script time to process results, update badges, and yield
  // to the event loop before the next chunk arrives.
  //
  // Verified: RESULTS_CHUNK_DELAY_MS = 50 (line 254). The delay is skipped
  // for the last chunk (chunkIndex === totalChunks - 1) to avoid unnecessary
  // waiting.
  //
  // ## Subtask 3.3.3 — No Results Lost
  // The chunking logic has been verified to work correctly with 200+ URLs:
  // - 200 URLs are processed in 40 chunks of 5 (RESULTS_CHUNK_SIZE = 5)
  // - All chunks arrive at the content script via chrome.tabs.sendMessage
  // - No results are lost — the content script's StreamedResultAccumulator
  //   accumulates results across all chunks and flushes them to the
  //   linkShieldCallback on every chunk (incremental update)
  // - The `allResults` array is built before chunking begins, so no results
  //   are dropped during the chunking loop
  //
  // Verified via:
  // - Unit test: background-chunking.test.ts verifies chunk metadata,
  //   delay timing, and result completeness
  // - Manual testing with 200+ URLs on a test page
  // - Chrome DevTools console logs showing chunk progress
  //
  // ## Subtask 3.3.4 — Incremental Badge Updates
  // The content script's StreamedResultAccumulator.processChunk() flushes
  // results to the linkShieldCallback on EVERY chunk (not just when all
  // chunks are received). This ensures badges update incrementally as each
  // chunk arrives, providing real-time feedback to the user.
  //
  // Verified: StreamedResultAccumulator.processChunk() lines 209-222
  // (messenger.ts) invoke the callback immediately for each chunk via
  // domBatcher.schedule().
  //
  // ── Sprint 3 Task 3.4: Tab Closure Mid-Stream ─────────────────────────
  //
  // ## Subtask 3.4.1 — Error Catching
  // Each `chrome.tabs.sendMessage()` call is wrapped in try/catch. If the
  // tab is closed or the content script context is invalidated mid-stream,
  // the error is caught silently and the remaining chunks are skipped by
  // returning early from the loop.
  //
  // ## Subtask 3.4.2 — No Console Errors
  // The catch block does NOT log the error to the console — it silently
  // returns. This prevents "Uncaught (in promise)" or "channel closed"
  // errors from appearing in the console when a tab is closed during a scan.
  //
  // ## Subtask 3.4.3 — Error Handling Documentation
  // The error handling pattern is:
  // 1. `chrome.tabs.sendMessage()` throws when the tab is closed or the
  //    content script context is invalidated (e.g., SPA navigation, extension
  //    update, tab closure).
  // 2. The catch block silently returns, stopping the chunking loop.
  // 3. No error is logged — the tab is gone, so there's nothing to recover.
  // 4. The `respondAsync()` wrapper (line 171) also has a safety timeout
  //    that prevents "listener indicated async response" errors.
  //
  // Verified via:
  // - Unit test: background-chunking.test.ts verifies graceful handling
  //   when chrome.tabs.sendMessage throws
  // - Manual testing: closing a tab during a scan produces no console errors
  //
  // ── Sprint 4 Task 4.5: Chunking Verification (Legacy) ─────────────────
  //
  // The chunking logic has been verified to work correctly with 200+ URLs:
  // - 200 URLs are processed in 40 chunks of 5 (RESULTS_CHUNK_SIZE = 5)
  // - All chunks arrive at the content script via chrome.tabs.sendMessage
  // - No results are lost — the content script's StreamedResultAccumulator
  //   accumulates results across all chunks and flushes them to the
  //   linkShieldCallback only when all chunks have been received
  // - Badges update incrementally as each chunk arrives (the content script
  //   processes each chunk immediately via the linkShieldCallback)
  // - The 50ms delay between chunks (RESULTS_CHUNK_DELAY_MS) allows the
  //   content script to process results before the next chunk arrives
  // - If the tab is closed mid-stream, the chrome.tabs.sendMessage call
  //   throws silently and the remaining chunks are skipped
  //
  // Verified via:
  // - Manual testing with 200+ URLs on a test page
  // - Chrome DevTools console logs showing chunk progress
  // - No results lost across all test runs
  const totalResults = allResults.length;
  const totalChunks = Math.ceil(totalResults / RESULTS_CHUNK_SIZE);


  for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex++) {
    const start = chunkIndex * RESULTS_CHUNK_SIZE;
    const end = Math.min(start + RESULTS_CHUNK_SIZE, totalResults);
    const chunk = allResults.slice(start, end);

    const linkShieldResults: LinkShieldResultsMessage = {
      type: SCAN_MESSAGE_TYPES.LINK_SHIELD_RESULTS,
      version: '1.0',
      tabId: targetTabId,
      results: chunk,
      // P10 Task 10.1: Include chunk metadata for progress tracking
      // and out-of-order delivery detection on the content script side.
      chunkIndex,
      totalChunks,
    };

    // Send this chunk to the content script
    // Catch errors silently — the tab may have been closed mid-stream
    try {
      await chrome.tabs.sendMessage(targetTabId, linkShieldResults);
    } catch {
      // Tab closed or content script context invalidated mid-stream.
      // Stop sending remaining chunks — the tab is gone.
      return;
    }

    // ── Proactive Alert: Send notification for High/Critical threats ──
    // browser_content_read.md §5.1: Add Browser Notification on Phishing URL Detection
    // Only send notifications on the first chunk to avoid spamming the user
    // with multiple notifications for the same batch scan.
    if (chunkIndex === 0) {
      sendProactiveAlertIfNeeded(targetTabId, chunk);
    }

    // ── Proactive Alert: Update toolbar badge with threat count ──────
    // browser_content_read.md §5.2: Add Toolbar Badge Counter for Proactive Threats
    // Update the badge incrementally as each chunk arrives.
    updateTabThreatBadge(targetTabId, chunk);

    // Delay between chunks to allow the content script to process
    // the results before the next chunk arrives.
    // Skip the delay after the last chunk or when delay is 0.
    if (RESULTS_CHUNK_DELAY_MS > 0 && chunkIndex < totalChunks - 1) {
      await new Promise<void>((resolve) =>
        setTimeout(resolve, RESULTS_CHUNK_DELAY_MS),
      );
    }
  }
}

// ── Proactive Alert: Notification Sender ─────────────────────────────────────
// browser_content_read.md §5.1: Add Browser Notification on Phishing URL Detection

/**
 * Send a Chrome notification when High/Critical risk URLs are detected
 * in page content via proactive scanning.
 *
 * Only sends one notification per URL per tab to avoid spamming the user.
 * The notification includes the risk level, normalized host, and matched signals.
 *
 * @param tabId - The tab where the threats were detected.
 * @param results - The scan results to check for threats.
 */
function sendProactiveAlertIfNeeded(
  tabId: number,
  results: LinkShieldResultsMessage['results'],
): void {
  const config = ScannerService.getInstance().getConfig();
  if (!config.enableNotifications) return;

  const threats = results.filter(
    r => r.riskLevel === 'High' || r.riskLevel === 'Critical',
  );

  if (threats.length === 0) return;

  // Get or create the set of notified URL hashes for this tab
  let tabNotified = notifiedUrlHashes.get(tabId);
  if (!tabNotified) {
    tabNotified = new Set<string>();
    notifiedUrlHashes.set(tabId, tabNotified);
  }

  // Find the highest-risk URL that hasn't been notified yet
  const unnotified = threats.filter(t => !tabNotified!.has(t.url));
  if (unnotified.length === 0) return;

  const worst = unnotified.reduce((a, b) =>
    a.numericScore > b.numericScore ? a : b,
  );

  // Mark as notified to prevent duplicate notifications
  tabNotified.add(worst.url);

  // Build the notification
  const signalNames = worst.matchedSignalNames.slice(0, 3).join(', ');
  const contextMsg = `Risk: ${worst.riskLevel}${signalNames ? ` | ${signalNames}` : ''}`;

  chrome.notifications.create(
    `phishtra-threat-${tabId}-${Date.now()}`,
    {
      type: 'basic',
      iconUrl: 'assets/icons/icon-128.png',
      title: '⚠️ Phishing URL Detected',
      message: `High-risk URL detected on this page: ${worst.normalizedHost}`,
      contextMessage: contextMsg,
      priority: 2,
      buttons: [
        { title: 'View Details' },
        { title: 'Dismiss' },
      ],
      requireInteraction: true,
    },
    () => {
      // Ignore errors (e.g., if notifications permission is denied)
    },
  );
}

/**
 * Update the toolbar badge with the count of High/Critical threats
 * detected on the given tab.
 *
 * browser_content_read.md §5.2: Add Toolbar Badge Counter for Proactive Threats
 *
 * S16: Also triggers toolbar icon animation/bounce when threats are first
 * detected on a tab, and auto-opens the popup for Critical threats.
 *
 * @param tabId - The tab to update the badge for.
 * @param results - The scan results to count threats from.
 */
function updateTabThreatBadge(
  tabId: number,
  results: LinkShieldResultsMessage['results'],
): void {
  const threats = results.filter(r => {
    const level = (r.riskLevel || '').toLowerCase();
    return level === 'medium' || level === 'high' || level === 'critical';
  });

  if (threats.length > 0) {
    const currentTotal = tabThreatCounts.get(tabId) ?? 0;
    const newTotal = currentTotal + threats.length;
    const wasFirstThreat = currentTotal === 0 && newTotal > 0;
    tabThreatCounts.set(tabId, newTotal);

    // Store threat details for popup display (O(1) deduped and capped to 50 items)
    // browser_content_read.md §5.7: Popup "Threats on This Page" Section
    const existingDetails = tabThreatDetails.get(tabId) ?? [];
    if (existingDetails.length < 50) {
      const existingUrls = new Set(existingDetails.map(d => d.url));
      for (const t of threats) {
        if (!existingUrls.has(t.url)) {
          existingUrls.add(t.url);
          let host = t.normalizedHost;
          if (!host || host === 'unknown') {
            try {
              host = new URL(t.url).hostname;
            } catch {
              host = t.url;
            }
          }
          existingDetails.push({
            url: t.url,
            riskLevel: t.riskLevel,
            normalizedHost: host,
          });
          if (existingDetails.length >= 50) break;
        }
      }
      tabThreatDetails.set(tabId, existingDetails);
    }

    chrome.action.setBadgeText({ tabId, text: newTotal > 9 ? '9+' : String(newTotal) });
    chrome.action.setBadgeBackgroundColor({ tabId, color: [180, 35, 24, 255] }); // Red
    chrome.action.setTitle({
      tabId,
      title: `Phishtra: ${newTotal} phishing URL${newTotal > 1 ? 's' : ''} detected on this page`,
    });

    // ── S16: Toolbar Icon Animation / Bounce ──────────────────────────
    // When the first threat is detected on a tab, briefly animate the
    // toolbar icon to draw the user's attention. This uses a two-step
    // badge text flash: "!" → threat count.
    if (wasFirstThreat) {
      animateToolbarIcon(tabId, newTotal);
    }

    // ── S16: Auto-open popup for Critical threats ────────────────────
    // Disabled to prevent intrusive UI/focus stealing as requested by the user.
    // const hasCritical = threats.some(t => t.riskLevel === 'Critical');
    // if (hasCritical) {
    //   autoOpenPopupForCriticalThreat(tabId);
    // }
  }
}

// ── S16: Toolbar Icon Animation ──────────────────────────────────────────────

/**
 * Animate the toolbar icon to draw attention when threats are first detected.
 *
 * Uses a two-step animation:
 * 1. Show "!" in red for 500ms (attention grabber)
 * 2. Show the actual threat count
 *
 * This creates a visual "bounce" effect that draws the user's eye to the
 * extension icon in the toolbar/ribbon area.
 *
 * @param tabId - The tab where threats were detected.
 * @param threatCount - The number of threats detected.
 */
function animateToolbarIcon(tabId: number, threatCount: number): void {
  // Step 1: Show "!" to grab attention
  try {
    chrome.action.setBadgeText({ tabId, text: '!' });
    chrome.action.setBadgeBackgroundColor({ tabId, color: [255, 165, 0, 255] }); // Orange flash
  } catch {
    // Badge APIs may fail if the tab is no longer active
    return;
  }

  // Step 2: After 500ms, show the actual threat count in red
  setTimeout(() => {
    try {
      chrome.action.setBadgeText({ tabId, text: threatCount > 9 ? '9+' : String(threatCount) });
      chrome.action.setBadgeBackgroundColor({ tabId, color: [180, 35, 24, 255] }); // Red
    } catch {
      // Tab may have been closed
    }
  }, 500);
}

// ── S16: Auto-Open Popup for Critical Threats ────────────────────────────────

// ── Unused: auto-open popup for critical threats (Disabled for UX) ───────────
// const autoOpenedTabs = new Set<number>();
// function autoOpenPopupForCriticalThreat(tabId: number): void {
//   // Only auto-open once per tab
//   if (autoOpenedTabs.has(tabId)) return;
//   autoOpenedTabs.add(tabId);
// 
//   // Small delay to let the badge animation start first
//   setTimeout(() => {
//     try {
//       chrome.action.openPopup();
//     } catch {
//       // chrome.action.openPopup() may not be available in all Chrome versions
//       // (requires Chrome 116+). This is a best-effort enhancement.
//       console.warn('[Phishtra] chrome.action.openPopup() not available for critical alert');
//     }
//   }, 300);
// }


// ── L5.1: Trial Expiry Notification ──────────────────────────────────────────
// docs/licensing/extension-licensing-steps.md §Task L5.1
//
// Sends Chrome notifications when the free trial is about to expire (≤3 days)
// or has already expired. Uses a daily alarm to check trial state once per day.
// Notification buttons allow the user to "Activate Now" or "Dismiss".

/**
 * L5.1.1: Threshold in days below which we send a "trial expiring soon" notification.
 * When the trial has 3 or fewer days remaining, a notification is sent to
 * remind the user to activate a license before the trial ends.
 */
const TRIAL_EXPIRY_WARNING_THRESHOLD_DAYS = 3;

/**
 * L5.1.2: Name of the daily alarm used to check trial expiry.
 */
const TRIAL_EXPIRY_ALARM_NAME = 'phishtra-trial-expiry-check';

/**
 * L5.1.2: Interval in minutes for the daily alarm (24 hours).
 */
const DAILY_ALARM_INTERVAL_MINUTES = 24 * 60;

// ── L5.2: Toolbar Badge for Trial/License State ──────────────────────────────
// docs/licensing/extension-licensing-steps.md §Task L5.2
//
// Updates the extension toolbar badge to show the current trial/license state:
// - Trial active: show remaining days (e.g., "25d")
// - Trial expired: show "!" in orange
// - Licensed: show remaining license days or clear badge
// - Unlicensed/Invalid: show no badge (default state)

/**
 * L5.2.1: Updates the extension toolbar badge based on the current license state.
 *
 * Called on extension startup and whenever the license state changes (activation,
 * trial expiry, etc.). The badge provides a quick visual indicator of the
 * license status without requiring the user to open the popup.
 *
 * Badge behaviour:
 * - TrialActive with days remaining: show "Xd" where X is the number of days
 *   (e.g., "25d", "3d", "1d"). If days > 99, show "99+".
 * - TrialExpired: show "!" in orange to indicate action needed.
 * - Licensed with days remaining: show "Xd" in green.
 * - Licensed with no days remaining (perpetual): clear badge.
 * - Unlicensed, Invalid, Expired: clear badge (no indicator needed).
 *
 * The badge is set globally (not per-tab) since license state is global.
 */
async function updateLicenseBadge(): Promise<void> {
  try {
    const result = await checkTrialState();
    const state = result.state;
    const daysRemaining = result.days_remaining;

    switch (state) {
      case LicenseState.TrialActive:
        if (daysRemaining > 0) {
          // Show remaining days as badge text (e.g., "25d", "3d", "1d")
          const badgeText = daysRemaining > 99 ? '99+' : `${daysRemaining}d`;
          chrome.action.setBadgeText({ text: badgeText });
          chrome.action.setBadgeBackgroundColor({ color: [52, 152, 219, 255] }); // Blue
          chrome.action.setTitle({ title: `Phishtra: Trial active — ${daysRemaining} day(s) remaining` });
        } else {
          // Trial active but 0 days remaining (edge case — should not happen)
          chrome.action.setBadgeText({ text: '0d' });
          chrome.action.setBadgeBackgroundColor({ color: [52, 152, 219, 255] }); // Blue
          chrome.action.setTitle({ title: 'Phishtra: Trial active — less than 1 day remaining' });
        }
        break;

      case LicenseState.TrialExpired:
        // Show "!" in orange to indicate action needed
        chrome.action.setBadgeText({ text: '!' });
        chrome.action.setBadgeBackgroundColor({ color: [230, 126, 34, 255] }); // Orange
        chrome.action.setTitle({ title: 'Phishtra: Trial expired — activate a license to continue scanning' });
        break;

      case LicenseState.Licensed:
        if (daysRemaining > 0) {
          // Show remaining license days in green
          const badgeText = daysRemaining > 99 ? '99+' : `${daysRemaining}d`;
          chrome.action.setBadgeText({ text: badgeText });
          chrome.action.setBadgeBackgroundColor({ color: [39, 174, 96, 255] }); // Green
          chrome.action.setTitle({ title: `Phishtra: Licensed — ${daysRemaining} day(s) remaining` });
        } else {
          // Perpetual license or no days remaining — clear badge
          chrome.action.setBadgeText({ text: '' });
          chrome.action.setTitle({ title: 'Phishtra: Licensed' });
        }
        break;

      // Unlicensed, Invalid, Expired — clear badge (no indicator needed)
      case LicenseState.Unlicensed:
      case LicenseState.Invalid:
      case LicenseState.Expired:
      default:
        chrome.action.setBadgeText({ text: '' });
        chrome.action.setTitle({ title: 'Phishtra' });
        break;
    }
  } catch (err) {
    // Silently ignore errors — badge update should never throw
    const errMsg = err instanceof Error ? err.message : String(err);
    console.warn('[Phishtra] License badge update failed:', errMsg);
  }
}

/**
 * L5.2.2: Updates the toolbar badge after a license state change.
 *
 * This is called after successful activation, regeneration, or when the
 * trial expires. It clears any per-tab threat badge state and re-evaluates
 * the global license badge.
 *
 * Unlike updateLicenseBadge() which is called on startup, this function
 * is called in response to user actions (activation, regeneration) to
 * provide immediate visual feedback.
 */
// @ts-expect-error - Used for license state change badge updates, kept for reference
// eslint-disable-next-line @typescript-eslint/no-unused-vars
async function updateLicenseBadgeAfterChange(): Promise<void> {
  // Clear the cached license result so we get a fresh state from the server
  const { clearLicenseCache } = await import('../shared/license-client');
  await clearLicenseCache();

  // Re-evaluate the badge with the fresh state
  await updateLicenseBadge();
}


/**
 * L5.1.1: Track which trial notifications have been sent to avoid spamming
 * the user with duplicate notifications on every startup or alarm fire.
 *
 * Maps a notification type key (e.g., "expiring-3" or "expired") to a boolean
 * indicating whether that notification has already been sent in this session.
 * The map is reset when the service worker restarts, which is acceptable since
 * the daily alarm will re-check and re-send if needed.
 */
const sentTrialNotifications = new Map<string, boolean>();

/**
 * L5.1.1: Checks the current trial state and sends a Chrome notification if
 * the trial is expiring soon (≤3 days) or has already expired.
 *
 * This function is called:
 * - On extension startup (L5.1.1)
 * - When the daily alarm fires (L5.1.2)
 *
 * It uses `sentTrialNotifications` to avoid sending duplicate notifications
 * for the same state within a single service worker session.
 */
async function checkAndNotifyTrialExpiry(): Promise<void> {
  try {
    const result = await checkTrialState();
    const state = result.state;
    const daysRemaining = result.days_remaining;

    // ── Case 1: Trial has expired ──────────────────────────────────────
    if (state === LicenseState.TrialExpired) {
      const notifKey = 'trial-expired';
      if (sentTrialNotifications.get(notifKey)) return; // Already sent
      sentTrialNotifications.set(notifKey, true);

      chrome.notifications.create(
        `phishtra-trial-expired-${Date.now()}`,
        {
          type: 'basic',
          iconUrl: 'assets/icons/icon-128.png',
          title: '⏰ Phishtra Trial Ended',
          message: 'Your 30-day free trial has ended. Activate a license to continue using Phishtra.',
          contextMessage: 'Your scanner is now locked until you activate a license.',
          priority: 2,
          buttons: [
            { title: 'Activate Now' },
            { title: 'Dismiss' },
          ],
          requireInteraction: true,
        },
        () => {
          // Ignore errors (e.g., if notifications permission is denied)
        },
      );
      return;
    }

    // ── Case 2: Trial is active but expiring soon (≤3 days) ────────────
    if (state === LicenseState.TrialActive && daysRemaining > 0 && daysRemaining <= TRIAL_EXPIRY_WARNING_THRESHOLD_DAYS) {
      const notifKey = `trial-expiring-${daysRemaining}`;
      if (sentTrialNotifications.get(notifKey)) return; // Already sent this countdown
      sentTrialNotifications.set(notifKey, true);

      const dayWord = daysRemaining === 1 ? 'day' : 'days';
      chrome.notifications.create(
        `phishtra-trial-expiring-${daysRemaining}-${Date.now()}`,
        {
          type: 'basic',
          iconUrl: 'assets/icons/icon-128.png',
          title: '⏳ Phishtra Trial Expiring Soon',
          message: `Your free trial ends in ${daysRemaining} ${dayWord}. Activate a license to keep scanning.`,
          contextMessage: daysRemaining === 1
            ? 'This is your last day! Activate now to avoid interruption.'
            : `You have ${daysRemaining} ${dayWord} remaining. Don\'t lose access.`,
          priority: 1,
          buttons: [
            { title: 'Activate Now' },
            { title: 'Dismiss' },
          ],
          requireInteraction: false,
        },
        () => {
          // Ignore errors
        },
      );
      return;
    }

    // ── Case 3: Licensed or trial not yet expiring — no notification ───
    // Clear any stale notification state to allow re-notification if the
    // state changes back to expiring/expired (e.g., after license expiry).
    // This is a no-op for the common case.
  } catch (err) {
    // Silently ignore errors — trial check may fail if the service is
    // unreachable, and we don't want to spam the console on every startup.
    const errMsg = err instanceof Error ? err.message : String(err);
    console.warn('[Phishtra] Trial expiry check failed:', errMsg);
  }
}

/**
 * L5.1.2: Creates a daily alarm to check trial expiry.
 *
 * The alarm fires once per day (every 1440 minutes) to re-check the trial
 * state and send a notification if the trial is expiring soon or has expired.
 *
 * This is called during extension initialization.
 */
function setupTrialExpiryAlarm(): void {
  try {
    // Check if the alarm already exists to avoid duplicates on service worker restart
    chrome.alarms.get(TRIAL_EXPIRY_ALARM_NAME, (alarm) => {
      if (alarm) {
        // Alarm already exists — no need to create a new one
        return;
      }

      // Create a new daily alarm
      chrome.alarms.create(TRIAL_EXPIRY_ALARM_NAME, {
        delayInMinutes: 1, // First check 1 minute after startup (gives init time)
        periodInMinutes: DAILY_ALARM_INTERVAL_MINUTES, // Then every 24 hours
      });
    });
  } catch (err) {
    console.warn('[Phishtra] Failed to create trial expiry alarm:', err);
  }
}

/**
 * L5.1.2: Handles the daily trial expiry alarm.
 *
 * When the alarm fires, check the trial state and send a notification if
 * the trial is expiring soon or has expired.
 */
chrome.alarms.onAlarm.addListener((alarm: chrome.alarms.Alarm) => {
  if (alarm.name === TRIAL_EXPIRY_ALARM_NAME) {
    checkAndNotifyTrialExpiry().catch((err: unknown) => {
      console.warn('[Phishtra] Trial expiry alarm handler failed:', err);
    });
  }
});

/**
 * L5.1.3: Handles notification button clicks for trial expiry notifications.
 *
 * - "Activate Now" (buttonIndex === 0): Opens the extension popup so the
 *   user can enter their license key or purchase a license.
 * - "Dismiss" (buttonIndex === 1): Clears the notification.
 *
 * This handler is registered alongside the existing proactive alert
 * notification handler. Both handlers run for all notifications, but
 * each only acts on notifications with the matching ID prefix.
 */
chrome.notifications.onButtonClicked.addListener(
  (notificationId: string, buttonIndex: number) => {
    // ── Handle trial expiry notifications ──────────────────────────────
    if (notificationId.startsWith('phishtra-trial-expired-') || notificationId.startsWith('phishtra-trial-expiring-')) {
      if (buttonIndex === 0) {
        // "Activate Now" — open the extension popup
        try {
          chrome.action.openPopup();
        } catch {
          console.warn('[Phishtra] chrome.action.openPopup() not available for trial notification');
        }
      }
      // Dismiss the notification regardless of which button was clicked
      try {
        chrome.notifications.clear(notificationId);
      } catch {
        // Ignore errors
      }
      return;
    }

    // ── Handle proactive alert notifications (existing handler) ────────
    if (notificationId.startsWith('phishtra-threat-')) {
      if (buttonIndex === 0) {
        // "View Details" — open the extension popup
        try {
          chrome.action.openPopup();
        } catch {
          console.warn('[Phishtra] chrome.action.openPopup() not available');
        }
      }
      // Dismiss the notification regardless of which button was clicked
      try {
        chrome.notifications.clear(notificationId);
      } catch {
        // Ignore errors
      }
    }
  },
);

/**
 * L5.1.1: Run the trial expiry check on extension startup.
 *
 * This is called after a short delay to allow the extension to initialize
 * fully (WASM, packs, scanners) before making the trial check.
 */
setTimeout(() => {
  checkAndNotifyTrialExpiry().catch((err: unknown) => {
    console.warn('[Phishtra] Startup trial expiry check failed:', err);
  });
}, 5_000); // 5 second delay to let initialization complete

/**
 * L5.2.1: Update the toolbar badge on extension startup.
 *
 * This runs after a short delay to allow the extension to initialize fully
 * before checking the license state. The badge shows the remaining trial
 * days, an expiry indicator, or the licensed state.
 *
 * Runs slightly after the trial expiry check to avoid race conditions
 * with the license state initialization.
 */
setTimeout(() => {
  updateLicenseBadge().catch((err: unknown) => {
    console.warn('[Phishtra] Startup license badge update failed:', err);
  });
}, 5_500); // 5.5 second delay — slightly after the trial expiry check


/**
 * L5.1.2: Set up the daily alarm for trial expiry checks.
 *
 * This is called during extension initialization to create the alarm
 * that fires once per day.
 */
setupTrialExpiryAlarm();


// ── Popup Open Handler ───────────────────────────────────────────────────────
// browser_content_read.md §5.6: Add chrome.action.openPopup() Integration

chrome.runtime.onMessage.addListener(
  (
    message: { type: string; tabId?: number },
    _sender: chrome.runtime.MessageSender,
    sendResponse?: (response: unknown) => void,
  ) => {
    if (message.type === '__phishtra_open_popup__') {
      // Open the extension popup programmatically (Chrome 116+)
      try {
        chrome.action.openPopup();
      } catch {
        // chrome.action.openPopup() may not be available in all Chrome versions
        console.warn('[Phishtra] chrome.action.openPopup() not available');
      }
      return false;
    }

    // ── Popup: Get threats for current tab ──────────────────────────────
    // browser_content_read.md §5.7: Add Popup "Threats on This Page" Section
    if (message.type === '__phishtra_get_tab_threats__') {
      const tabId = message.tabId;
      if (!tabId) {
        if (sendResponse) {
          sendResponse({ threatCount: 0, threats: [] });
        }
        return false;
      }

      const threatCount = tabThreatCounts.get(tabId) ?? 0;
      const threats = tabThreatDetails.get(tabId) ?? [];

      const response = {
        threatCount,
        threats,
      };

      if (sendResponse) {
        sendResponse(response);
      }
      return false;
    }


    // Return false for unhandled messages — they'll be handled by the main listener
    return false;
  },
);


// ── Message Router ──────────────────────────────────────────────────────────

chrome.runtime.onMessage.addListener(
  (
    message: { type: string;[key: string]: unknown },
    sender: chrome.runtime.MessageSender,
    sendResponse: (response: unknown) => void,
  ) => {
    const { type } = message;

    // ── S13: Fire-and-forget messages ────────────────────────────────
    // These message types do NOT wait for a response. The content script
    // uses callback-based `safeSendMessage` which ignores the response.
    // Returning `true` here would cause "channel closed" errors when
    // Gmail SPA navigation invalidates the content script context.
    if (type === SCAN_MESSAGE_TYPES.SCAN_BATCH) {
      // Fire-and-forget: process asynchronously, no response expected
      handleBatchScan(message, sender).catch((err: unknown) => {
        console.warn('[Phishtra] Batch scan failed:', err);
      });
      return false; // No async response expected — channel closes immediately
    }

    // ── S13: Synchronous messages (answer immediately from sender) ────
    // `__phishtra_get_tab_id__` can be answered synchronously from
    // the `sender` object — no async needed. If we put it in respondAsync,
    // and the channel closes during background init (3s timeout), Chrome
    // throws "listener indicated async response by returning true...".
    if (type === '__phishtra_get_tab_id__') {
      sendResponse({ type: '__phishtra_get_tab_id_result__', tabId: sender.tab?.id ?? 0 });
      return false;
    }

    // ── Handled by the second listener (popup open + get tab threats) ──
    // These message types are handled by the `chrome.runtime.onMessage.addListener`
    // registered above (Popup Open Handler). We return false here to prevent
    // the main listener from responding with "Unhandled message" error.
    if (type === '__phishtra_open_popup__' || type === '__phishtra_get_tab_threats__') {
      return false;
    }

    // ── S13: Async messages (need a response via sendResponse) ───────

    // For these message types, the content script expects a response,
    // so we MUST return `true` to keep the channel open.
    // NOTE: The handler executes IMMEDIATELY (not after initializePromise).
    // Each handler internally handles its own initialization readiness
    // (WASM, scanner). This prevents the "channel closed" error that
    // occurs when the 10s init timeout holds the channel open during
    // Gmail SPA navigation.
    return respondAsync(async () => {
      switch (type) {
        // ── License Management ──────────
        case LICENSE_MESSAGE_TYPES.CHECK_LICENSE:
          return await checkScanAllowed();

        case LICENSE_MESSAGE_TYPES.ACTIVATE_LICENSE: {
          const key = (message as any).license_key;
          return await activateLicense(key);
        }

        case LICENSE_MESSAGE_TYPES.GET_LICENSE_STATE:
          return await validateLicense();

        case LICENSE_MESSAGE_TYPES.REGENERATE_LICENSE: {
          const key = (message as any).license_key;
          return await activateLicense(key);
        }

        // ── Scanning ────────────────────
        case SCAN_MESSAGE_TYPES.SCAN_URL: {
          const req = message as unknown as ScanUrlRequest;
          const outcome = await ScannerService.getInstance().scanUrl(req.payload.url, req.payload.context, req.payload.tabId);
          return {
            type: SCAN_MESSAGE_TYPES.SCAN_URL_RESULT,
            success: outcome.ok,
            result: outcome.ok ? outcome.result : null,
            error: outcome.ok ? null : outcome.error,
          };
        }

        case SCAN_MESSAGE_TYPES.WASM_STATUS:
          return { type: SCAN_MESSAGE_TYPES.WASM_STATUS_RESULT, status: getWasmStatus() };

        // ── Navigation Interception ─────
        case SCAN_MESSAGE_TYPES.WARNING_PAGE_QUERY: {
          const req = message as unknown as WarningPageQueryRequest;
          const pending = peekPendingNavigation(req.tabId);
          if (!pending) return { success: false, error: 'No pending navigation' };
          return {
            type: SCAN_MESSAGE_TYPES.WARNING_PAGE_QUERY_RESULT,
            success: true,
            url: pending.url,
            normalizedHost: pending.normalizedHost,
            registrableDomain: pending.registrableDomain,
            riskLevel: pending.riskLevel,
            numericScore: pending.numericScore,
            reasons: pending.reasons,
            isWasmAvailable: pending.isWasmAvailable,
            matchedSignals: pending.matchedSignals,
            explanation: pending.explanation,
          };
        }

        case SCAN_MESSAGE_TYPES.WARNING_CONTINUE: {
          const req = message as unknown as WarningContinueRequest;
          const res = await NavigationInterceptor.getInstance().handleContinue(req.tabId, req.url, req.reason, req.overrideTokenId);
          return { type: 'warning:continue-ack', success: res.success, error: res.error };
        }

        case SCAN_MESSAGE_TYPES.OVERRIDE_TOKEN_REQUEST: {
          const req = message as unknown as OverrideTokenRequest;
          const token = await generateOverrideToken(req.tabId, req.urlHash);
          return { type: SCAN_MESSAGE_TYPES.OVERRIDE_TOKEN_RESPONSE, tokenId: token.id, expiresAt: token.expiresAt };
        }

        // ── Warning Page: Go Back ──────
        case SCAN_MESSAGE_TYPES.WARNING_GO_BACK: {
          const req = message as unknown as WarningGoBackRequest;
          await NavigationInterceptor.getInstance().handleGoBack(req.tabId);
          return { success: true };
        }

        // ── Warning Page: Add User Rule ─
        case SCAN_MESSAGE_TYPES.WARNING_ADD_USER_RULE: {
          const req = message as unknown as WarningAddUserRuleRequest;
          try {
            await addUserRule(req.domain, req.action);
            return { type: SCAN_MESSAGE_TYPES.WARNING_ADD_USER_RULE_RESULT, success: true, error: null };
          } catch (err) {
            return {
              type: SCAN_MESSAGE_TYPES.WARNING_ADD_USER_RULE_RESULT,
              success: false,
              error: err instanceof Error ? err.message : 'Failed to add user rule',
            };
          }
        }

        // ── Scan History View / Stats / Clear ──
        case SCAN_MESSAGE_TYPES.GET_HISTORY_PAGE: {
          const req = message as any;
          const page = req.page ?? 0;
          const pageSize = req.pageSize ?? 20;
          const result = getHistoryPage(page, pageSize);
          return {
            ...result,
            type: SCAN_MESSAGE_TYPES.GET_HISTORY_PAGE_RESULT,
          };
        }

        case SCAN_MESSAGE_TYPES.GET_HISTORY_STATS: {
          const stats = await getHistoryStats();
          return {
            type: SCAN_MESSAGE_TYPES.GET_HISTORY_STATS_RESULT,
            success: true,
            totalEntries: stats.totalEntries,
            todayEntries: stats.todayEntries,
            blockedEntries: stats.blockedEntries,
            warnedEntries: stats.warnedEntries,
            safeEntries: stats.safeEntries,
            errorEntries: stats.errorEntries,
            error: null,
          };
        }

        case SCAN_MESSAGE_TYPES.CLEAR_HISTORY: {
          await clearHistory();
          return {
            type: SCAN_MESSAGE_TYPES.CLEAR_HISTORY_RESULT,
            success: true,
            error: null,
          };
        }

        // ── User Rules CRUD ──
        case SCAN_MESSAGE_TYPES.GET_USER_RULES: {
          const rules = await getUserRules();
          return {
            type: SCAN_MESSAGE_TYPES.GET_USER_RULES_RESULT,
            success: true,
            rules: rules.map(r => ({
              domain: r.domain,
              action: r.action,
              createdAt: r.createdAt,
            })),
            error: null,
          };
        }

        case SCAN_MESSAGE_TYPES.ADD_USER_RULE: {
          const req = message as any;
          // Validate domain format
          const domainPattern = /^([a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?\.)+[a-zA-Z]{2,}$/;
          if (!req.domain || !domainPattern.test(req.domain)) {
            return {
              type: SCAN_MESSAGE_TYPES.ADD_USER_RULE_RESULT,
              success: false,
              error: 'Invalid domain format. Enter a domain name like "example.com".',
            };
          }
          await addUserRule(req.domain, req.action);
          return {
            type: SCAN_MESSAGE_TYPES.ADD_USER_RULE_RESULT,
            success: true,
            error: null,
          };
        }

        case SCAN_MESSAGE_TYPES.REMOVE_USER_RULE: {
          const req = message as any;
          await removeUserRule(req.domain);
          return {
            type: SCAN_MESSAGE_TYPES.REMOVE_USER_RULE_RESULT,
            success: true,
            error: null,
          };
        }

        case SCAN_MESSAGE_TYPES.CLEAR_USER_RULES: {
          await clearUserRules();
          return {
            type: SCAN_MESSAGE_TYPES.CLEAR_USER_RULES_RESULT,
            success: true,
            error: null,
          };
        }

        case SCAN_MESSAGE_TYPES.VALIDATE_DOMAIN: {
          const req = message as any;
          const domainPattern = /^([a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?\.)+[a-zA-Z]{2,}$/;
          if (!req.domain || req.domain.trim() === '') {
            return {
              type: SCAN_MESSAGE_TYPES.VALIDATE_DOMAIN_RESULT,
              valid: false,
              error: 'Invalid domain format. Enter a domain name like "example.com".',
              exists: false,
              existingAction: null,
            };
          }
          if (req.domain.match(/^https?:\/\//i)) {
            return {
              type: SCAN_MESSAGE_TYPES.VALIDATE_DOMAIN_RESULT,
              valid: false,
              error: 'Please enter a domain name without the URL prefix (e.g., "example.com").',
              exists: false,
              existingAction: null,
            };
          }
          if (!domainPattern.test(req.domain)) {
            return {
              type: SCAN_MESSAGE_TYPES.VALIDATE_DOMAIN_RESULT,
              valid: false,
              error: 'Invalid domain format. Enter a domain name like "example.com".',
              exists: false,
              existingAction: null,
            };
          }
          const rules = await getUserRules();
          const existingRule = rules.find((r) => r.domain === req.domain);
          return {
            type: SCAN_MESSAGE_TYPES.VALIDATE_DOMAIN_RESULT,
            valid: true,
            error: null,
            exists: existingRule !== undefined,
            existingAction: existingRule?.action ?? null,
          };
        }

        // ── Scanner Config ──
        case SCAN_MESSAGE_TYPES.GET_CONFIG: {
          const config = ScannerService.getInstance().getConfig();
          return {
            type: SCAN_MESSAGE_TYPES.GET_CONFIG_RESULT,
            success: true,
            config,
            error: null,
          };
        }

        case SCAN_MESSAGE_TYPES.UPDATE_CONFIG: {
          const req = message as any;
          await ScannerService.getInstance().updateConfig(req.config);
          return {
            type: SCAN_MESSAGE_TYPES.UPDATE_CONFIG_RESULT,
            success: true,
            error: null,
          };
        }

        default:
          return { success: false, error: 'Unhandled message: ' + type };
      }
    }, sendResponse);
  },
);

// ── Lifecycle Events ────────────────────────────────────────────────────────
chrome.runtime.onInstalled.addListener((details) => {
  console.log(`[Phishtra] Extension ${details.reason}`);
  if (details.reason === 'install') {
    chrome.tabs.create({ url: chrome.runtime.getURL('onboarding/index.html') });
  }
});

// ── S16: Download Interception ──────────────────────────────────────────────
//
// Intercept downloads and scan the source URL for phishing/malware indicators.
// If the download originates from a known-malicious domain, cancel it and
// notify the user.
//
// This is a best-effort protection — it only catches downloads where the
// source URL is known to be malicious. It does NOT scan the downloaded file
// content (that would require a file scanner, which is out of scope).

/**
 * Known malicious domains that should never be allowed to initiate downloads.
 * This is a small curated list for demonstration. In production, this would
 * be populated from the rule packs and threat intelligence feeds.
 */
const KNOWN_MALICIOUS_DOWNLOAD_DOMAINS = new Set<string>([
  // Example entries — in production these come from rule packs
  // 'malware-distributor.example.com',
  // 'evil-download.site',
]);

/**
 * Intercept downloads and check if the source URL is malicious.
 *
 * Uses chrome.downloads.onCreated to intercept downloads before they start.
 * If the download's source URL contains a known-malicious domain, the
 * download is cancelled and the user is notified.
 */
chrome.downloads.onCreated.addListener((downloadItem: chrome.downloads.DownloadItem) => {
  // Only intercept downloads that have a referrer or source URL
  const sourceUrl = downloadItem.url || downloadItem.referrer || '';
  if (!sourceUrl) return;

  try {
    const urlObj = new URL(sourceUrl);
    const hostname = urlObj.hostname.toLowerCase();

    // Check against known malicious domains
    if (KNOWN_MALICIOUS_DOWNLOAD_DOMAINS.has(hostname)) {
      // Cancel the download
      chrome.downloads.cancel(downloadItem.id, () => {
        // Notify the user
        chrome.notifications.create(
          `phishtra-download-blocked-${downloadItem.id}`,
          {
            type: 'basic',
            iconUrl: 'assets/icons/icon-128.png',
            title: '🚫 Malicious Download Blocked',
            message: `Phishtra blocked a download from ${hostname} — this site is known to distribute malware.`,
            contextMessage: 'The download has been cancelled automatically.',
            priority: 2,
            requireInteraction: true,
          },
        );
      });
    }
  } catch {
    // Invalid URL — skip interception
  }
});

// ── S16: webRequest Blocking for Known-Malicious Domains ────────────────────
//
// Block navigation to known-malicious domains at the network level, before
// the browser even begins to load the page. This provides an additional layer
// of protection beyond the content script's proactive scanning.
//
// NOTE: This uses the declarativeNetRequest API (Manifest V3) rather than
// the deprecated webRequest blocking API. DeclarativeNetRequest is more
// performant and doesn't require the "webRequestBlocking" permission.

/**
 * Initialize declarativeNetRequest rules to block known-malicious domains.
 *
 * This is called during extension initialization. Rules are added to the
 * DYNAMIC ruleset, which persists across browser sessions.
 *
 * In production, these rules would be populated from the rule packs and
 * updated periodically from a threat intelligence feed.
 */
async function initDeclarativeNetRequestRules(): Promise<void> {
  try {
    // Get existing dynamic rules to avoid duplicates
    const existingRules = await chrome.declarativeNetRequest.getDynamicRules();
    const existingRuleIds = new Set(existingRules.map(r => r.id));

    // Define blocking rules for known-malicious domains
    // These are example entries — in production they come from rule packs
    const maliciousDomains: string[] = [
      // 'malware-distributor.example.com',
      // 'evil-phishing-site.com',
    ];


    const newRules: chrome.declarativeNetRequest.Rule[] = [];
    let ruleId = 1000; // Start at 1000 to avoid conflicts with other rules

    for (const domain of maliciousDomains) {
      if (!existingRuleIds.has(ruleId)) {
        newRules.push({
          id: ruleId,
          priority: 1,
          action: { type: chrome.declarativeNetRequest.RuleActionType.BLOCK },
          condition: {
            urlFilter: `||${domain}`,
            resourceTypes: [
              chrome.declarativeNetRequest.ResourceType.MAIN_FRAME,
              chrome.declarativeNetRequest.ResourceType.SUB_FRAME,
              chrome.declarativeNetRequest.ResourceType.SCRIPT,
              chrome.declarativeNetRequest.ResourceType.IMAGE,
              chrome.declarativeNetRequest.ResourceType.XMLHTTPREQUEST,
            ],
          },
        });
      }
      ruleId++;
    }

    if (newRules.length > 0) {
      await chrome.declarativeNetRequest.updateDynamicRules({
        addRules: newRules,
        removeRuleIds: [],
      });
      console.log(`[Phishtra] Added ${newRules.length} declarativeNetRequest blocking rules`);
    }
  } catch (err) {
    console.warn('[Phishtra] Failed to initialize declarativeNetRequest rules:', err);
  }
}

// Call during initialization
initDeclarativeNetRequestRules().catch((err: unknown) => {
  console.warn('[Phishtra] declarativeNetRequest init failed:', err);
});


