/**
 * Background service worker.
 *
 * S6_75-T5, T6, T7, T8: Handles license-related messages from popup and
 * settings pages, and enforces the 30-day trial/license gate before
 * allowing scanning.
 *
 * S7-T3: Load WASM detection core — Initializes WASM on startup, handles
 * scan request messages, provides WASM status queries.
 *
 * S7-T5: Implements scan message routing to WASM core.
 * S7-T7: Navigation interception decision flow (delegates to Sprint 8 for UI).
 */

import { checkScanAllowed, activateLicense, regenerateLicense, validateLicense, LICENSE_MESSAGE_TYPES } from '../shared/license-client';
import { LicenseState } from '../shared/license-constants';
import { initDiagnostics } from '../shared/diagnostics';

// Initialize diagnostics early to catch startup errors
initDiagnostics('background');

// S7-T3: WASM detection core
import {
  initWasm,
  getWasmStatus,
  getDegradationMessage,
} from '../wasm/index';

// S7-T4: Pack management
import {
  loadBundledPacks,
  getPackLoadStatus,
} from '../packs/index';
import { SCAN_MESSAGE_TYPES } from '../shared/messages';
import type {
  ScanUrlRequest,
  PackLoadRequest,
} from '../shared/messages';

// S7-T5: Scanner service orchestration
import { ScannerService } from '../scanner/index';
import type {
  GetConfigResponse,
  UpdateConfigRequest,
  UpdateConfigResponse,
  GetHistoryResponse,
  ClearHistoryResponse,
} from '../shared/messages';

// S7-T7: Navigation interception
import { NavigationInterceptor } from './navigation-interceptor';
import { peekPendingNavigation } from '../shared/navigation-storage';
import type {
  WarningPageQueryRequest,
  WarningPageQueryResponse,
  WarningContinueRequest,
  WarningGoBackRequest,
} from '../shared/messages';

// S8-T5: Override token system
import {
  initTokenStore,
  generateOverrideToken,
} from '../shared/override-token';
import type { OverrideTokenRequest, OverrideTokenResponse } from '../shared/messages';

import { addUserRule, initUserRulesSync } from '../storage/user-rules';
import type { WarningAddUserRuleRequest, WarningAddUserRuleResponse } from '../shared/messages';


// ── Service Worker Lifecycle ────────────────────────────────────────────────

/**
 * Initialize the extension on install/update and on service worker startup.
 * This is the main entry point for the background service worker.
 */
async function initializeExtension(): Promise<void> {
  console.log('[PhishGuard] Background service worker starting...');

  // S10-T6: Initialize user rules storage sync listener so that rules
  // added via the popup are immediately visible to the background script.
  initUserRulesSync();

  // S7-T3: Initialize WASM detection core
  // S11-T1: Eagerly pre-warm WASM — await so packs load immediately after.
  const wasmReady = await initWasm();
  if (wasmReady) {
    console.log('[PhishGuard] WASM detection core initialized');
  } else {
    console.warn(
      '[PhishGuard] WASM detection core failed to initialize —',
      getDegradationMessage(),
    );
  }

  // S7-T4: Load signed sample packs from extension storage
  // S11-T1: Eagerly load packs so they're ready before first navigation.
  try {
    const status = await loadBundledPacks();
    if (status.loaded && status.activePackCount > 0) {
      console.log(
        `[PhishGuard] Loaded ${status.activePackCount} pack(s) [eager]`,
        status.activePacks.map((p) => `${p.pack_id}@${p.version}`).join(', '),
      );
    }
    if (status.error) {
      console.warn('[PhishGuard] Pack loading warnings:', status.error);
    }
  } catch (err) {
    console.warn('[PhishGuard] Pack loading failed:', err);
  }

  // S7-T5: Initialize ScannerService (loads config + history from storage)
  const scannerService = ScannerService.getInstance();
  await scannerService.initialize();

  // S8-T5: Initialize the in-memory override token store
  // Starts a periodic cleanup interval for expired tokens.
  initTokenStore();

  // S7-T7: Start navigation interception
  const interceptor = NavigationInterceptor.getInstance();

  // S11-T1: Pre-warm fast-path cache with known-safe brand domains
  // These are the official brand domains in the rule pack. Pre-warming
  // ensures that legitimate navigations to these domains bypass WASM
  // scanning entirely — a zero-ms fast-path hit.
  const KNOWN_SAFE_DOMAINS: string[] = [
    'google.com', 'gmail.com', 'youtube.com', 'drive.google.com',
    'paypal.com', 'paypal.me',
    'facebook.com', 'instagram.com', 'whatsapp.com',
    'microsoft.com', 'live.com', 'outlook.com', 'office.com',
    'apple.com', 'icloud.com',
    'amazon.com', 'amazon.co.uk',
    'twitter.com', 'x.com',
    'linkedin.com',
    'github.com',
    'dropbox.com',
    'netflix.com',
    'spotify.com',
    'reddit.com',
  ];
  for (const domain of KNOWN_SAFE_DOMAINS) {
    interceptor.prewarmCache(domain);
  }
  console.log(`[PhishGuard] Pre-warmed ${KNOWN_SAFE_DOMAINS.length} safe domains in fast-path cache`);

  interceptor.start();
}



// Run initialization
initializeExtension();

// ── Message Router ──────────────────────────────────────────────────────────

chrome.runtime.onMessage.addListener(
  (
    message: { type: string; [key: string]: unknown },
    _sender: chrome.runtime.MessageSender,
    sendResponse: (response: unknown) => void,
  ) => {
    const { type, ...payload } = message;

    switch (type) {
      // ═══════════════════════════════════════════════════════════════
      // S6_75: License message handlers
      // ═══════════════════════════════════════════════════════════════

      // ── T5: Check scan allowed ─────────────────────────────────
      case LICENSE_MESSAGE_TYPES.CHECK_LICENSE: {
        checkScanAllowed()
          .then((result) => sendResponse(result))
          .catch((err) =>
            sendResponse({
              canScan: false,
              state: LicenseState.Invalid,
              result: {
                state: LicenseState.Invalid,
                days_remaining: 0,
                product_tier: null,
                message: err instanceof Error ? err.message : 'License check failed',
              },
            }),
          );
        return true; // Keep channel open for async response
      }

      // ── T6: Activate license ──────────────────────────────────
      case LICENSE_MESSAGE_TYPES.ACTIVATE_LICENSE: {
        const licenseKey = (payload as { license_key?: string }).license_key;
        if (!licenseKey || typeof licenseKey !== 'string') {
          sendResponse({
            success: false,
            license_key: '',
            product_tier: '',
            state: LicenseState.Invalid,
            days_remaining: 0,
            message: 'No license key provided.',
          });
          return false;
        }

        activateLicense(licenseKey)
          .then((result) => sendResponse(result))
          .catch((err) =>
            sendResponse({
              success: false,
              license_key: licenseKey,
              product_tier: '',
              state: LicenseState.Invalid,
              days_remaining: 0,
              message: err instanceof Error ? err.message : 'Activation failed',
            }),
          );
        return true;
      }

      // ── T7: Regenerate license ────────────────────────────────
      case LICENSE_MESSAGE_TYPES.REGENERATE_LICENSE: {
        const { email } = payload as { email?: string };

        regenerateLicense(email)
          .then((result) => sendResponse(result))
          .catch((err) =>
            sendResponse({
              success: false,
              new_license_key: null,
              message: err instanceof Error ? err.message : 'Regeneration failed',
            }),
          );
        return true;
      }

      // ── T8: Get license state ─────────────────────────────────
      case LICENSE_MESSAGE_TYPES.GET_LICENSE_STATE: {
        validateLicense()
          .then((result) => sendResponse(result))
          .catch((err) =>
            sendResponse({
              state: LicenseState.Invalid,
              days_remaining: 0,
              product_tier: null,
              message: err instanceof Error ? err.message : 'Failed to get license state',
            }),
          );
        return true;
      }

      // ═══════════════════════════════════════════════════════════════
      // S7-T3: WASM scan message handlers
      // ═══════════════════════════════════════════════════════════════

      // ── Scan a URL (through ScannerService for history + dedup) ─
      case SCAN_MESSAGE_TYPES.SCAN_URL: {
        const request = message as unknown as ScanUrlRequest;
        const { url, context, tabId } = request.payload;

        // Use ScannerService for scan orchestration (dedup, history, etc.)
        const scanner = ScannerService.getInstance();
        scanner
          .scanUrl(url, context, tabId)
          .then((outcome) => {
            if (outcome.ok) {
              sendResponse({
                type: SCAN_MESSAGE_TYPES.SCAN_URL_RESULT,
                version: '1.0',
                success: true,
                result: outcome.result,
                error: null,
                scanDurationMs: outcome.result.scan_duration_ms,
              });
            } else {
              sendResponse({
                type: SCAN_MESSAGE_TYPES.SCAN_URL_RESULT,
                version: '1.0',
                success: false,
                result: null,
                error: outcome.error,
                scanDurationMs: null,
              });
            }
          })
          .catch((err: unknown) =>
            sendResponse({
              type: SCAN_MESSAGE_TYPES.SCAN_URL_RESULT,
              version: '1.0',
              success: false,
              result: null,
              error: err instanceof Error ? err.message : 'Scan failed',
              scanDurationMs: null,
            }),
          );
        return true;
      }


      // ── Get WASM status ──────────────────────────────────────
      case SCAN_MESSAGE_TYPES.WASM_STATUS: {

        sendResponse({
          type: SCAN_MESSAGE_TYPES.WASM_STATUS_RESULT,
          version: '1.0',
          status: getWasmStatus(),
        });
        return false;
      }

      // ═══════════════════════════════════════════════════════════════
      // S7-T4: Pack load / status message handlers
      // ═══════════════════════════════════════════════════════════════

      // ── Load packs ────────────────────────────────────────────
      case SCAN_MESSAGE_TYPES.PACK_LOAD: {
        const packRequest = message as unknown as PackLoadRequest;

        loadBundledPacks(packRequest.forceReload)
          .then((status) => {
            sendResponse({
              type: SCAN_MESSAGE_TYPES.PACK_LOAD_RESULT,
              version: '1.0',
              success: status.loaded && status.error === null,
              activePackCount: status.activePackCount,
              error: status.error,
              lastLoadAttempt: status.lastLoadAttempt,
            });
          })
          .catch((err) => {
            sendResponse({
              type: SCAN_MESSAGE_TYPES.PACK_LOAD_RESULT,
              version: '1.0',
              success: false,
              activePackCount: 0,
              error: err instanceof Error ? err.message : 'Pack loading failed',
              lastLoadAttempt: null,
            });
          });
        return true;
      }

      // ── Get pack status ──────────────────────────────────────
      case SCAN_MESSAGE_TYPES.PACK_STATUS: {
        const packStatus = getPackLoadStatus();

        sendResponse({
          type: SCAN_MESSAGE_TYPES.PACK_STATUS_RESULT,
          version: '1.0',
          loaded: packStatus.loaded,
          activePackCount: packStatus.activePackCount,
          error: packStatus.error,
        });
        return false;
      }

      // ═══════════════════════════════════════════════════════════════
      // S7-T5: Scanner config / history message handlers
      // ═══════════════════════════════════════════════════════════════

      // ── Get scanner config ───────────────────────────────────
      case SCAN_MESSAGE_TYPES.GET_CONFIG: {
        const scanner = ScannerService.getInstance();
        const config = scanner.getConfig();
        const response: GetConfigResponse = {
          type: SCAN_MESSAGE_TYPES.GET_CONFIG_RESULT,
          version: '1.0',
          success: true,
          config,
          error: null,
        };
        sendResponse(response);
        return false;
      }

      // ── Update scanner config ────────────────────────────────
      case SCAN_MESSAGE_TYPES.UPDATE_CONFIG: {
        const request = message as unknown as UpdateConfigRequest;
        const scanner = ScannerService.getInstance();

        // The message carries config as unknown; cast through the ScannerService
        // which validates all fields internally.
        scanner
          .updateConfig(request.config as Partial<import('../scanner/scanner-config').ScannerConfig>)
          .then(() => {
            const response: UpdateConfigResponse = {
              type: SCAN_MESSAGE_TYPES.UPDATE_CONFIG_RESULT,
              version: '1.0',
              success: true,
              error: null,
            };
            sendResponse(response);
          })
          .catch((err: unknown) => {
            const response: UpdateConfigResponse = {
              type: SCAN_MESSAGE_TYPES.UPDATE_CONFIG_RESULT,
              version: '1.0',
              success: false,
              error: err instanceof Error ? err.message : 'Config update failed',
            };
            sendResponse(response);
          });
        return true;
      }


      // ── Get scan history ─────────────────────────────────────
      case SCAN_MESSAGE_TYPES.GET_HISTORY: {
        const scanner = ScannerService.getInstance();
        const history = scanner.getHistory();
        const response: GetHistoryResponse = {
          type: SCAN_MESSAGE_TYPES.GET_HISTORY_RESULT,
          version: '1.0',
          success: true,
          history,
          totalCount: history.length,
          error: null,
        };
        sendResponse(response);
        return false;
      }

      // ── Clear scan history ───────────────────────────────────
      case SCAN_MESSAGE_TYPES.CLEAR_HISTORY: {
        const scanner = ScannerService.getInstance();
        scanner
          .clearHistory()
          .then(() => {
            const response: ClearHistoryResponse = {
              type: SCAN_MESSAGE_TYPES.CLEAR_HISTORY_RESULT,
              version: '1.0',
              success: true,
              error: null,
            };
            sendResponse(response);
          })
          .catch((err: unknown) => {
            const response: ClearHistoryResponse = {
              type: SCAN_MESSAGE_TYPES.CLEAR_HISTORY_RESULT,
              version: '1.0',
              success: false,
              error: err instanceof Error ? err.message : 'Failed to clear history',
            };
            sendResponse(response);
          });
        return true;
      }

      // ═══════════════════════════════════════════════════════════════════
      // S7-T6: Content script tab ID ping
      // ═══════════════════════════════════════════════════════════════════

      // Content scripts do not inherently know their tab ID in MV3.
      // This handler allows them to ping the background to discover it.
      case '__phishguard_get_tab_id__': {
        const tabId = _sender.tab?.id ?? 0;
        sendResponse({ type: '__phishguard_get_tab_id_result__', tabId });
        return false;
      }

      // ═══════════════════════════════════════════════════════════════════
      // S7-T7: Warning page message handlers
      // ═══════════════════════════════════════════════════════════════════

      // ── Warning page queries for pending navigation data ─────────
      case SCAN_MESSAGE_TYPES.WARNING_PAGE_QUERY: {
        const warningQuery = message as unknown as WarningPageQueryRequest;

        // Retrieve the pending navigation data from the in-memory store
        // S8-T3: Use peekPendingNavigation instead of queryPendingNavigation
        // to preserve the entry for override logging in handleContinue().
        const pending = peekPendingNavigation(warningQuery.tabId);

        if (!pending) {
          const response: WarningPageQueryResponse = {
            type: SCAN_MESSAGE_TYPES.WARNING_PAGE_QUERY_RESULT,
            version: '1.0',
            success: false,
            url: null,
            normalizedHost: null,
            registrableDomain: null,
            riskLevel: null,
            numericScore: null,
            reasons: [],
            isWasmAvailable: false,
            error: 'No pending navigation data found. The warning may have expired.',
            matchedSignals: [],
            explanation: null,
          };
          sendResponse(response);
          return false;
        }

        // S8-T2: Forward matched signals and explanation to the warning page
        const matchedSignals = pending.matchedSignals.map((s) => ({
          signalId: s.signalId,
          signalName: s.signalName,
          confidence: s.confidence,
          isHighConfidence: s.isHighConfidence,
          description: s.description,
        }));

        const response: WarningPageQueryResponse = {
          type: SCAN_MESSAGE_TYPES.WARNING_PAGE_QUERY_RESULT,
          version: '1.0',
          success: true,
          url: pending.url,
          normalizedHost: pending.normalizedHost,
          registrableDomain: pending.registrableDomain,
          riskLevel: pending.riskLevel,
          numericScore: pending.numericScore,
          reasons: pending.reasons.map((r: import('../shared/navigation-storage').WarningReason) => ({
            reasonCode: r.reasonCode,
            description: r.description,
            severity: r.severity,
            category: r.category,
          })),
          isWasmAvailable: pending.isWasmAvailable,
          error: null,
          matchedSignals,
          explanation: pending.explanation,
        };
        sendResponse(response);
        return false;
      }


      // ── User chose to continue to the risky URL ────────────────
      case SCAN_MESSAGE_TYPES.WARNING_CONTINUE: {
        const continueReq = message as unknown as WarningContinueRequest;
        const interceptor = NavigationInterceptor.getInstance();
        // S8-T3: Pass user-provided reason (if any) to handleContinue
        // for override logging.
        // S8-T5: Pass overrideTokenId for token validation on high/critical risk.
        interceptor.handleContinue(
          continueReq.tabId,
          continueReq.url,
          continueReq.reason ?? null,
          continueReq.overrideTokenId ?? null,
        ).then((result) => {
          if (!result.success) {
            // Token validation failed — send error back to warning page
            sendResponse({
              type: 'warning:continue-ack',
              version: '2.0',
              success: false,
              error: result.error,
            });
          } else {
            sendResponse({
              type: 'warning:continue-ack',
              version: '2.0',
              success: true,
              error: null,
            });
          }
        }).catch((err: unknown) => {
          console.warn('[PhishGuard] Failed to handle continue action:', err);
          sendResponse({
            type: 'warning:continue-ack',
            version: '2.0',
            success: false,
            error: err instanceof Error ? err.message : 'Failed to handle continue action',
          });
        });
        return true;
      }

      // ── User chose to go back from the warning page ────────────
      case SCAN_MESSAGE_TYPES.WARNING_GO_BACK: {
        const goBackReq = message as unknown as WarningGoBackRequest;
        const interceptor = NavigationInterceptor.getInstance();
        interceptor.handleGoBack(goBackReq.tabId)
          .catch((err: unknown) => {
            console.warn('[PhishGuard] Failed to handle go-back action:', err);
          });
        sendResponse({ type: SCAN_MESSAGE_TYPES.WARNING_GO_BACK, version: '1.0', success: true });
        return false;
      }

      // ── User chose to add an allow/block rule ──────────────────
      case SCAN_MESSAGE_TYPES.WARNING_ADD_USER_RULE: {
        const addRuleReq = message as unknown as WarningAddUserRuleRequest;
        
        addUserRule(addRuleReq.domain, addRuleReq.action)
          .then(() => {
            sendResponse({
              type: SCAN_MESSAGE_TYPES.WARNING_ADD_USER_RULE_RESULT,
              version: '1.0',
              success: true,
              error: null,
            } satisfies WarningAddUserRuleResponse);
          })
          .catch((err: unknown) => {
            sendResponse({
              type: SCAN_MESSAGE_TYPES.WARNING_ADD_USER_RULE_RESULT,
              version: '1.0',
              success: false,
              error: err instanceof Error ? err.message : 'Failed to add user rule',
            } satisfies WarningAddUserRuleResponse);
          });
        return true;
      }

      // ═══════════════════════════════════════════════════════════════════
      // S8-T5: Override token message handlers
      // ═══════════════════════════════════════════════════════════════════

      // ── Warning page requests an override token ────────────────
      case SCAN_MESSAGE_TYPES.OVERRIDE_TOKEN_REQUEST: {
        const tokenReq = message as unknown as OverrideTokenRequest;

        // Generate a single-use override token for this tab and URL hash
        generateOverrideToken(tokenReq.tabId, tokenReq.urlHash)
          .then((token) => {
            const response: OverrideTokenResponse = {
              type: SCAN_MESSAGE_TYPES.OVERRIDE_TOKEN_RESPONSE,
              version: '1.0',
              tokenId: token.id,
              expiresAt: token.expiresAt,
              error: null,
            };
            sendResponse(response);
          })
          .catch((err: unknown) => {
            const response: OverrideTokenResponse = {
              type: SCAN_MESSAGE_TYPES.OVERRIDE_TOKEN_RESPONSE,
              version: '1.0',
              tokenId: null,
              expiresAt: null,
              error: err instanceof Error ? err.message : 'Failed to generate override token',
            };
            sendResponse(response);
          });
        return true;
      }

      default:
        return false;

    }
  },
);




// ── Extension Lifecycle Events ─────────────────────────────────────────────

/**
 * On extension install or update, log the event, log WASM status,
 * and trigger pack loading for first-run/update scenarios.
 */
chrome.runtime.onInstalled.addListener((details) => {
  console.log(
    `[PhishGuard] Extension ${details.reason}`,
    details.previousVersion
      ? `(from v${details.previousVersion})`
      : '',
  );

  // S7-T3: Log WASM status after install/update
  // WASM init may still be in progress; this is just an informational log.
  const wasmStatus = getWasmStatus();
  console.log('[PhishGuard] WASM status on install:', wasmStatus.status);

  // S7-T4: Trigger pack loading on install/update so that packs are
  // available immediately rather than waiting for first page scan.
  if (details.reason === 'install' || details.reason === 'update') {
    // Fire-and-forget — load fresh packs on install/update.
    loadBundledPacks(details.reason === 'install').then((status) => {
      console.log(
        `[PhishGuard] Pack load on ${details.reason}:`,
        status.loaded ? `${status.activePackCount} pack(s)` : 'failed',
      );
    });
  }

  // S10-T4: Show onboarding screen on fresh install
  if (details.reason === 'install') {
    chrome.tabs.create({ url: chrome.runtime.getURL('onboarding/index.html') });
  }
});
