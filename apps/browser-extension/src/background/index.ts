/**
 * Background service worker.
 *
 * Handles license validation, WASM initialization, and scan orchestration.
 * Implements S13 stability bridge with guaranteed async responses.
 */

import { checkScanAllowed, activateLicense, validateLicense, LICENSE_MESSAGE_TYPES } from '../shared/license-client';
import { initDiagnostics } from '../shared/diagnostics';
import { initWasm, getWasmStatus, getDegradationMessage } from '../wasm/index';
import { loadBundledPacks } from '../packs/index';
import { SCAN_MESSAGE_TYPES } from '../shared/messages';
import type { ScanUrlRequest, ScanBatchRequest, LinkShieldResultsMessage } from '../shared/messages';
import type { BatchScanEntry } from '../wasm/wasm-types';
import { ScannerService } from '../scanner/index';
import { NavigationInterceptor } from './navigation-interceptor';
import { peekPendingNavigation } from '../shared/navigation-storage';
import { initTokenStore, generateOverrideToken } from '../shared/override-token';
import type { OverrideTokenRequest } from '../shared/messages';
import { initUserRulesSync, addUserRule } from '../storage/user-rules';
import type { WarningPageQueryRequest, WarningContinueRequest, WarningGoBackRequest, WarningAddUserRuleRequest } from '../shared/messages';

// Initialize diagnostics early to catch startup errors
initDiagnostics('background');

/**
 * Initialize the extension on install/update and on service worker startup.
 */
async function initializeExtension(): Promise<void> {
  console.log('[PhishGuard] Background service worker starting...');
  initUserRulesSync();

  const wasmReady = await initWasm();
  if (wasmReady) {
    console.log('[PhishGuard] WASM detection core initialized');
  } else {
    console.warn('[PhishGuard] WASM failed to initialize:', getDegradationMessage());
  }

  try {
    const status = await loadBundledPacks();
    if (status.loaded) {
      console.log(`[PhishGuard] Loaded ${status.activePackCount} pack(s) [eager]`);
    }
  } catch (err) {
    console.warn('[PhishGuard] Pack loading failed:', err);
  }

  await ScannerService.getInstance().initialize();
  initTokenStore();

  const interceptor = NavigationInterceptor.getInstance();
  const KNOWN_SAFE_DOMAINS = ['google.com', 'gmail.com', 'paypal.com', 'facebook.com', 'apple.com', 'amazon.com', 'x.com', 'github.com', 'w3schools.com', 'google.co.in', 'wikipedia.org'];
  for (const domain of KNOWN_SAFE_DOMAINS) {
    interceptor.prewarmCache(domain);
  }

  interceptor.start();
  console.log('[PhishGuard] Background initialization complete.');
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
    console.warn(`[PhishGuard] Background init took >${INIT_TIMEOUT_MS / 1000}s. Proceeding with degraded status.`);
    resolve();
  }, INIT_TIMEOUT_MS))
]);

// ── S13: Guaranteed Response Wrapper ────────────────────────────────────────
type ResponseShape = Record<string, any>;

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
  handler()
    .then((response) => {
      try { sendResponse(response); } catch {
        // Channel closed during navigation — silently ignore
      }
    })
    .catch((err: unknown) => {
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
 */
async function handleBatchScan(
  message: unknown,
  sender: chrome.runtime.MessageSender,
): Promise<void> {
  const req = message as unknown as ScanBatchRequest;
  const entries: BatchScanEntry[] = req.payloads.map(p => ({ url: p.url, context: p.context }));
  const result = await ScannerService.getInstance().scanBatch(entries);

  // Send LINK_SHIELD_RESULTS to content script tab
  const senderTabId = sender.tab?.id;
  if (senderTabId !== undefined && senderTabId > 0 && result.results.length > 0) {
    const linkShieldResults: LinkShieldResultsMessage = {
      type: SCAN_MESSAGE_TYPES.LINK_SHIELD_RESULTS,
      version: '1.0',
      tabId: senderTabId,
      results: result.results.map((entryResult, i) => {
        const entry = entries[i];
        if (entryResult.ok && entry) {
          const decision = entryResult.result.decision;
          return {
            url: entry.url,
            riskLevel: String(decision.risk_level),
            numericScore: decision.numeric_score,
            explanation: decision.reasons.map(r => r.description).join('; '),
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
      }),
    };
    chrome.tabs.sendMessage(senderTabId, linkShieldResults).catch(() => {
      // Content script context invalidated — silently ignore
    });
  }
}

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
        console.warn('[PhishGuard] Batch scan failed:', err);
      });
      return false; // No async response expected — channel closes immediately
    }

    // ── S13: Synchronous messages (answer immediately from sender) ────
    // `__phishguard_get_tab_id__` can be answered synchronously from
    // the `sender` object — no async needed. If we put it in respondAsync,
    // and the channel closes during background init (3s timeout), Chrome
    // throws "listener indicated async response by returning true...".
    if (type === '__phishguard_get_tab_id__') {
      sendResponse({ type: '__phishguard_get_tab_id_result__', tabId: sender.tab?.id ?? 0 });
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
            riskLevel: pending.riskLevel,
            explanation: pending.explanation,
            matchedSignals: pending.matchedSignals,
            reasons: pending.reasons,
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

        default:
          return { success: false, error: 'Unhandled message: ' + type };
      }
    }, sendResponse);
  },
);

// ── Lifecycle Events ────────────────────────────────────────────────────────
chrome.runtime.onInstalled.addListener((details) => {
  console.log(`[PhishGuard] Extension ${details.reason}`);
  if (details.reason === 'install') {
    chrome.tabs.create({ url: chrome.runtime.getURL('onboarding/index.html') });
  }
});
