/**
 * Message contract types for PhishGuard Browser Extension.
 *
 * All messages between content script, background service worker, popup,
 * warning page, and settings page MUST be typed using these contracts.
 *
 * S7-T3: Load WASM detection core — Added scan request/response message types.
 * S7-T6: Content-script URL extraction — Uses these types for URL payloads.
 * S7-T7: Navigation interception — Added warning page message types.
 *
 * # Privacy
 *
 * - No raw URL string may be passed untyped.
 * - All URLs travel as `ScannedUrlPayload` or `RiskDecision` types.
 * - Never pass full `RiskDecision` objects with sensitive matched signals
 *   to content scripts that inject into page context.
 */

import type {
  ScanResult,
  WasmStatus,
} from '../wasm/wasm-types';

// ── Base Message ────────────────────────────────────────────────────────────

export interface BrowserMessage {
  readonly type: string;
  readonly version?: string;
}

// ── Scan Messages ───────────────────────────────────────────────────────────

/** Payload for URL scan requests from content scripts. */
export interface ScannedUrlPayload {
  /** The original URL string from the page context. */
  readonly url: string;
  /** The tab ID where the URL was extracted. */
  readonly tabId: number;
  /** Numeric scan context (see `SCAN_CONTEXT` constants). */
  readonly context: number;
  /** ISO 8601 timestamp of when the URL was extracted. */
  readonly extractedAt: string;
}

/** Request to scan a URL. */
export interface ScanUrlRequest extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.SCAN_URL;
  readonly version: '1.0';
  readonly payload: ScannedUrlPayload;
}

/** Result of a URL scan. */
export interface ScanUrlResponse extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.SCAN_URL_RESULT;
  readonly version: '1.0';
  readonly success: boolean;
  readonly result: ScanResult | null;
  readonly error: string | null;
  readonly scanDurationMs: number | null;
}

/** Request to get the WASM module status. */
export interface WasmStatusRequest extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.WASM_STATUS;
  readonly version: '1.0';
}

/** Response with WASM module status. */
export interface WasmStatusResponse extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.WASM_STATUS_RESULT;
  readonly version: '1.0';
  readonly status: WasmStatus;
}

/** Passive notice message broadcast when WASM is unavailable. */
export interface ScannerUnavailableMessage extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.SCANNER_UNAVAILABLE;
  readonly version: '1.0';
  readonly degradationMessage: string;
}

// ── Navigation Interception Messages ────────────────────────────────────────

/** Request to check if navigation to a URL should be allowed. */
export interface NavigationCheckRequest extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.NAVIGATION_CHECK;
  readonly version: '1.0';
  readonly url: string;
  readonly tabId: number;
}

/** Response indicating whether navigation should proceed. */
export interface NavigationCheckResponse extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.NAVIGATION_CHECK_RESULT;
  readonly version: '1.0';
  readonly url: string;
  readonly shouldProceed: boolean;
  readonly riskLevel: string | null;
  readonly error: string | null;
}

// ── S7-T4: Pack load / status messages ────────────────────────────────────

/** Request to trigger pack loading. */
export interface PackLoadRequest extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.PACK_LOAD;
  readonly version: '1.0';
  readonly forceReload?: boolean;
}

/** Response with pack load status. */
export interface PackLoadResponse extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.PACK_LOAD_RESULT;
  readonly version: '1.0';
  readonly success: boolean;
  readonly activePackCount: number;
  readonly error: string | null;
  readonly lastLoadAttempt: string | null;
}

/** Request to get current pack status. */
export interface PackStatusRequest extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.PACK_STATUS;
  readonly version: '1.0';
}

/** Response with pack status. */
export interface PackStatusResponse extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.PACK_STATUS_RESULT;
  readonly version: '1.0';
  readonly loaded: boolean;
  readonly activePackCount: number;
  readonly error: string | null;
}

// ── S7-T5: Scanner Config Messages ──────────────────────────────────────────

/** Request to get the current scanner config. */
export interface GetConfigRequest extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.GET_CONFIG;
  readonly version: '1.0';
}

/** Response with the current scanner config. */
export interface GetConfigResponse extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.GET_CONFIG_RESULT;
  readonly version: '1.0';
  readonly success: boolean;
  readonly config: unknown; // ScannerConfig — typed via import on consumer side
  readonly error: string | null;
}

/** Request to update the scanner config. */
export interface UpdateConfigRequest extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.UPDATE_CONFIG;
  readonly version: '1.0';
  readonly config: Partial<unknown>; // Partial<ScannerConfig>
}

/** Response after updating the scanner config. */
export interface UpdateConfigResponse extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.UPDATE_CONFIG_RESULT;
  readonly version: '1.0';
  readonly success: boolean;
  readonly error: string | null;
}

// ── S7-T5: Scan History Messages ────────────────────────────────────────────

/** Request to get scan history. */
export interface GetHistoryRequest extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.GET_HISTORY;
  readonly version: '1.0';
}

/** Response with scan history entries (limited to latest N entries). */
export interface GetHistoryResponse extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.GET_HISTORY_RESULT;
  readonly version: '1.0';
  readonly success: boolean;
  readonly history: unknown[]; // ScanHistoryEntry[]
  readonly totalCount: number;
  readonly error: string | null;
}

/** Request to clear scan history. */
export interface ClearHistoryRequest extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.CLEAR_HISTORY;
  readonly version: '1.0';
}

/** Response after clearing scan history. */
export interface ClearHistoryResponse extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.CLEAR_HISTORY_RESULT;
  readonly version: '1.0';
  readonly success: boolean;
  readonly error: string | null;
}

// ── S7-T7: Warning Page Messages ────────────────────────────────────────────

/**
 * Query from the warning page to retrieve pending navigation data.
 * The warning page sends this on load to get the intercepted URL and scan decision.
 */
export interface WarningPageQueryRequest extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.WARNING_PAGE_QUERY;
  readonly version: '1.0';
  /** The tab ID in which the warning page is shown. */
  readonly tabId: number;
}

/**
 * Response from the background with the pending navigation data.
 */
export interface WarningPageQueryResponse extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.WARNING_PAGE_QUERY_RESULT;
  readonly version: '1.0';
  readonly success: boolean;
  readonly url: string | null;
  readonly normalizedHost: string | null;
  readonly registrableDomain: string | null;
  readonly riskLevel: string | null;
  readonly numericScore: number | null;
  readonly reasons: ReadonlyArray<{
    readonly reasonCode: string;
    readonly description: string;
    readonly severity: string;
    readonly category: string;
  }>;
  readonly isWasmAvailable: boolean;
  readonly error: string | null;
}

/**
 * User action from warning page: continue to the risky URL.
 */
export interface WarningContinueRequest extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.WARNING_CONTINUE;
  readonly version: '1.0';
  readonly tabId: number;
  readonly url: string;
}

/**
 * User action from warning page: go back / abort navigation.
 */
export interface WarningGoBackRequest extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.WARNING_GO_BACK;
  readonly version: '1.0';
  readonly tabId: number;
}

// ── Message Type Constants ──────────────────────────────────────────────────

export const SCAN_MESSAGE_TYPES = {
  /** Content script → Background: scan a URL */
  SCAN_URL: 'scan:url',
  /** Background → Content script: scan result */
  SCAN_URL_RESULT: 'scan:url-result',
  /** Popup/Settings → Background: get WASM status */
  WASM_STATUS: 'wasm:status',
  /** Background → Popup/Settings: WASM status result */
  WASM_STATUS_RESULT: 'wasm:status-result',
  /** Background → Content script: scanner unavailable */
  SCANNER_UNAVAILABLE: 'scan:unavailable',
  /** Background → Navigation interceptor: check navigation */
  NAVIGATION_CHECK: 'nav:check',
  /** Navigation interceptor → Background: navigation check result */
  NAVIGATION_CHECK_RESULT: 'nav:check-result',
  /** S7-T4: Load packs — Trigger pack loading */
  PACK_LOAD: 'pack:load',
  /** S7-T4: Load packs — Pack load result */
  PACK_LOAD_RESULT: 'pack:load-result',
  /** S7-T4: Load packs — Pack status request */
  PACK_STATUS: 'pack:status',
  /** S7-T4: Load packs — Pack status response */
  PACK_STATUS_RESULT: 'pack:status-result',
  /** S7-T5: Scanner config — Get config */
  GET_CONFIG: 'config:get',
  /** S7-T5: Scanner config — Get config result */
  GET_CONFIG_RESULT: 'config:get-result',
  /** S7-T5: Scanner config — Update config */
  UPDATE_CONFIG: 'config:update',
  /** S7-T5: Scanner config — Update config result */
  UPDATE_CONFIG_RESULT: 'config:update-result',
  /** S7-T5: Scan history — Get history */
  GET_HISTORY: 'history:get',
  /** S7-T5: Scan history — Get history result */
  GET_HISTORY_RESULT: 'history:get-result',
  /** S7-T5: Scan history — Clear history */
  CLEAR_HISTORY: 'history:clear',
  /** S7-T5: Scan history — Clear history result */
  CLEAR_HISTORY_RESULT: 'history:clear-result',
  /** S7-T6: Content script → Background: get tab ID for the sender */
  GET_TAB_ID: '__phishguard_get_tab_id__',
  /** Background → Content script: tab ID result */
  GET_TAB_ID_RESULT: '__phishguard_get_tab_id_result__',
  // ═══════════════════════════════════════════════════════════════════
  // S7-T7: Navigation interception — Warning page messages
  // ═══════════════════════════════════════════════════════════════════
  /** Warning page → Background: query pending navigation data */
  WARNING_PAGE_QUERY: 'warning:query',
  /** Background → Warning page: pending navigation data result */
  WARNING_PAGE_QUERY_RESULT: 'warning:query-result',
  /** Warning page → Background: user chose to continue to the risky URL */
  WARNING_CONTINUE: 'warning:continue',
  /** Warning page → Background: user chose to go back / abort */
  WARNING_GO_BACK: 'warning:go-back',
} as const;


// ── Message Type Union ──────────────────────────────────────────────────────

export type ExtensionMessage =
  | ScanUrlRequest
  | ScanUrlResponse
  | WasmStatusRequest
  | WasmStatusResponse
  | ScannerUnavailableMessage
  | NavigationCheckRequest
  | NavigationCheckResponse
  | PackLoadRequest
  | PackLoadResponse
  | PackStatusRequest
  | PackStatusResponse
  // S7-T5: Scanner config messages
  | GetConfigRequest
  | GetConfigResponse
  | UpdateConfigRequest
  | UpdateConfigResponse
  // S7-T5: Scan history messages
  | GetHistoryRequest
  | GetHistoryResponse
  | ClearHistoryRequest
  | ClearHistoryResponse
  // S7-T7: Warning page messages
  | WarningPageQueryRequest
  | WarningPageQueryResponse
  | WarningContinueRequest
  | WarningGoBackRequest;

// ── Message Type Version Map ────────────────────────────────────────────────

/** Maps message types to their current version for validation. */
export const MESSAGE_TYPE_VERSIONS: Record<string, string> = {
  [SCAN_MESSAGE_TYPES.SCAN_URL]: '1.0',
  [SCAN_MESSAGE_TYPES.SCAN_URL_RESULT]: '1.0',
  [SCAN_MESSAGE_TYPES.WASM_STATUS]: '1.0',
  [SCAN_MESSAGE_TYPES.WASM_STATUS_RESULT]: '1.0',
  [SCAN_MESSAGE_TYPES.SCANNER_UNAVAILABLE]: '1.0',
  [SCAN_MESSAGE_TYPES.NAVIGATION_CHECK]: '1.0',
  [SCAN_MESSAGE_TYPES.NAVIGATION_CHECK_RESULT]: '1.0',
  [SCAN_MESSAGE_TYPES.PACK_LOAD]: '1.0',
  [SCAN_MESSAGE_TYPES.PACK_LOAD_RESULT]: '1.0',
  [SCAN_MESSAGE_TYPES.PACK_STATUS]: '1.0',
  [SCAN_MESSAGE_TYPES.PACK_STATUS_RESULT]: '1.0',
  // S7-T5: Scanner config
  [SCAN_MESSAGE_TYPES.GET_CONFIG]: '1.0',
  [SCAN_MESSAGE_TYPES.GET_CONFIG_RESULT]: '1.0',
  [SCAN_MESSAGE_TYPES.UPDATE_CONFIG]: '1.0',
  [SCAN_MESSAGE_TYPES.UPDATE_CONFIG_RESULT]: '1.0',
  // S7-T5: Scan history
  [SCAN_MESSAGE_TYPES.GET_HISTORY]: '1.0',
  [SCAN_MESSAGE_TYPES.GET_HISTORY_RESULT]: '1.0',
  [SCAN_MESSAGE_TYPES.CLEAR_HISTORY]: '1.0',
  [SCAN_MESSAGE_TYPES.CLEAR_HISTORY_RESULT]: '1.0',
  // S7-T6: Tab ID ping (no version — ad-hoc content script discovery)
  [SCAN_MESSAGE_TYPES.GET_TAB_ID]: '1.0',
  [SCAN_MESSAGE_TYPES.GET_TAB_ID_RESULT]: '1.0',
  // S7-T7: Warning page messages
  [SCAN_MESSAGE_TYPES.WARNING_PAGE_QUERY]: '1.0',
  [SCAN_MESSAGE_TYPES.WARNING_PAGE_QUERY_RESULT]: '1.0',
  [SCAN_MESSAGE_TYPES.WARNING_CONTINUE]: '1.0',
  [SCAN_MESSAGE_TYPES.WARNING_GO_BACK]: '1.0',
} as const;
