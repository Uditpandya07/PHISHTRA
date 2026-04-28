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
 *
 * S8-T2: Extended with matchedSignals summary and explanation string
 * for the warning page to render the full risk decision.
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
  /**
   * Safe-for-display summaries of all matched signals that contributed
   * to the risk decision. Each signal includes a human-readable name,
   * confidence score, and description — no raw matched values.
   *
   * S8-T2: Warning page renders matched signal summary.
   */
  readonly matchedSignals: ReadonlyArray<{
    readonly signalId: string;
    readonly signalName: string;
    readonly confidence: number;
    readonly isHighConfidence: boolean;
    readonly description: string;
  }>;
  /**
   * Human-readable explanation string describing why the URL was flagged.
   * This is an aggregate summary of the risk decision.
   *
   * S8-T2: Warning page renders explanation string.
   */
  readonly explanation: string | null;
}


/**
 * User action from warning page: continue to the risky URL.
 *
 * S8-T3: Added optional `reason` field for user-provided override reason text.
 * When non-null, this text is logged alongside the override event for
 * user review in the settings page.
 *
 * S8-T5: Added `overrideTokenId` field for single-use token validation.
 * When the user completes the deliberate override flow for high/critical risk,
 * the warning page requests a token from the background and sends it here.
 * The background validates the token before allowing navigation.
 */
export interface WarningContinueRequest extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.WARNING_CONTINUE;
  readonly version: '2.0';
  readonly tabId: number;
  readonly url: string;
  /**
   * Optional user-provided reason for the override.
   * Free-text string entered by the user when overriding the warning.
   * Set to null if no reason was provided.
   *
   * S8-T3: Added for override logging.
   */
  readonly reason: string | null;
  /**
   * Override token ID for high/critical risk overrides.
   * The token must be validated by the background before navigation proceeds.
   * Set to null for medium-risk overrides (no token required).
   *
   * S8-T5: Single-use token with 30-second expiry.
   */
  readonly overrideTokenId: string | null;
}



/**
 * User action from warning page: go back / abort navigation.
 */
export interface WarningGoBackRequest extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.WARNING_GO_BACK;
  readonly version: '1.0';
  readonly tabId: number;
}

/**
 * User action from warning page: add user rule (allow/block).
 * S8-T7: Always allow / Always block.
 */
export interface WarningAddUserRuleRequest extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.WARNING_ADD_USER_RULE;
  readonly version: '1.0';
  readonly domain: string;
  readonly action: 'allow' | 'block';
}

export interface WarningAddUserRuleResponse extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.WARNING_ADD_USER_RULE_RESULT;
  readonly version: '1.0';
  readonly success: boolean;
  readonly error: string | null;
}

// ── S8-T5: Override Token Messages ──────────────────────────────────────────

/**
 * Request from the warning page to request an override token.
 *
 * After the user completes the cooldown + confirmation on the warning page,
 * the warning page requests a single-use token from the background. The token
 * must be validated before navigation proceeds.
 */
export interface OverrideTokenRequest extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.OVERRIDE_TOKEN_REQUEST;
  readonly version: '1.0';
  /** The tab ID where the warning page is displayed. */
  readonly tabId: number;
  /** SHA-256 hash of the URL the user is overriding (generated on warning page). */
  readonly urlHash: string;
}

/**
 * Response from the background with the override token.
 */
export interface OverrideTokenResponse extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.OVERRIDE_TOKEN_RESPONSE;
  readonly version: '1.0';
  /** The token ID (UUID v4), or null if token generation failed. */
  readonly tokenId: string | null;
  /** ISO 8601 timestamp of when the token expires. */
  readonly expiresAt: string | null;
  /** Error message if token generation failed. */
  readonly error: string | null;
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
  /** Warning page → Background: user chose to add an allow/block rule */
  WARNING_ADD_USER_RULE: 'warning:add-user-rule',
  /** Background → Warning page: add user rule result */
  WARNING_ADD_USER_RULE_RESULT: 'warning:add-user-rule-result',
  // ═══════════════════════════════════════════════════════════════════
  // S8-T5: Override token messages
  // ═══════════════════════════════════════════════════════════════════
  /** Warning page → Background: request an override token */
  OVERRIDE_TOKEN_REQUEST: 'override:token-request',
  /** Background → Warning page: override token response */
  OVERRIDE_TOKEN_RESPONSE: 'override:token-response',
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
  | WarningGoBackRequest
  | WarningAddUserRuleRequest
  | WarningAddUserRuleResponse
  // S8-T5: Override token messages
  | OverrideTokenRequest
  | OverrideTokenResponse;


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
  [SCAN_MESSAGE_TYPES.WARNING_CONTINUE]: '2.0',
  [SCAN_MESSAGE_TYPES.WARNING_GO_BACK]: '1.0',
  [SCAN_MESSAGE_TYPES.WARNING_ADD_USER_RULE]: '1.0',
  [SCAN_MESSAGE_TYPES.WARNING_ADD_USER_RULE_RESULT]: '1.0',
  // S8-T5: Override token messages
  [SCAN_MESSAGE_TYPES.OVERRIDE_TOKEN_REQUEST]: '1.0',
  [SCAN_MESSAGE_TYPES.OVERRIDE_TOKEN_RESPONSE]: '1.0',
} as const;

