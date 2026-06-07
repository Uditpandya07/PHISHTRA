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

/**
 * S13: Message Channel Stability — Batch scan request.
 *
 * Sends multiple URLs in a single message to reduce messaging overhead
 * by up to 98% on large pages (e.g. Gmail with 50+ links).
 */
export interface ScanBatchRequest extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.SCAN_BATCH;
  readonly version: '1.0';
  /** Array of URL payloads to scan in one batch. */
  readonly payloads: readonly ScannedUrlPayload[];
}

/**
 * S13: Message Channel Stability — Batch scan response.
 *
 * Summarises the batch outcome. Individual scan errors are handled
 * internally; the overall `success` flag is true unless the batch
 * itself failed (e.g. WASM unavailable).
 */
export interface ScanBatchResponse extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.SCAN_BATCH_RESULT;
  readonly version: '1.0';
  /** True if the batch was processed (even if individual URLs failed). */
  readonly success: boolean;
  /** Total wall-clock time for the batch scan in milliseconds. */
  readonly totalDurationMs: number;
  /** Number of URLs that scanned successfully. */
  readonly successCount: number;
  /** Number of URLs that failed to scan. */
  readonly errorCount: number;
  /** Error message if the entire batch failed (null on success). */
  readonly error: string | null;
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

// ── S11-T3: Link Shield Messages ────────────────────────────────────────────

/**
 * S11-T3: Link Shield — Batch scan result broadcast.
 *
 * The background service worker sends this message to a content script
 * tab after batch scanning completes, so the LinkShield can update badges
 * from pending (gray) to their final colour.
 *
 * P10 Task 10.1: Results are now streamed in chunks. Each message includes
 * `chunkIndex` and `totalChunks` for progress tracking and out-of-order
 * delivery detection. The content script accumulates results across chunks
 * rather than replacing previous results.
 */
export interface LinkShieldResultsMessage extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.LINK_SHIELD_RESULTS;
  readonly version: '1.0';
  /** The tab ID that should receive these results. */
  readonly tabId: number;
  /** Array of scan result entries for badge colouring. */
  readonly results: ReadonlyArray<{
    readonly url: string;
    readonly riskLevel: string;
    readonly numericScore: number;
    readonly explanation: string;
    readonly matchedSignalNames: ReadonlyArray<string>;
    readonly normalizedHost: string;
    readonly registrableDomain: string | null;
  }>;
  /**
   * P10 Task 10.1: Zero-based index of this chunk in the sequence of chunks.
   *
   * Used by the content script to:
   * - Track progress across multiple result messages
   * - Detect out-of-order delivery (unlikely but defensive)
   * - Know when all chunks have been received (chunkIndex === totalChunks - 1)
   */
  readonly chunkIndex: number;
  /**
   * P10 Task 10.1: Total number of chunks in this result stream.
   *
   * Together with chunkIndex, allows the content script to determine
   * when all results have been received and trigger any completion
   * callbacks (e.g., final badge sweep, performance metrics).
   */
  readonly totalChunks: number;
}

/**
 * S11-T3: Link Shield — Individual badge result notification.
 *
 * Alternative to the batch message: sent for a single URL scan completion
 * so the badge can be updated immediately without waiting for a batch.
 */
export interface LinkShieldResultSingleMessage extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.LINK_SHIELD_RESULT_SINGLE;
  readonly version: '1.0';
  /** The tab ID that should receive this result. */
  readonly tabId: number;
  /** The scan result entry for badge colouring. */
  readonly result: {
    readonly url: string;
    readonly riskLevel: string;
    readonly numericScore: number;
    readonly explanation: string;
    readonly matchedSignalNames: ReadonlyArray<string>;
    readonly normalizedHost: string;
    readonly registrableDomain: string | null;
  };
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

// ── S9-T2: History Stats Messages ────────────────────────────────────────────

/**
 * Request to get scan history statistics for the settings page.
 * Returns counts broken down by risk category without exposing full URLs.
 */
export interface GetHistoryStatsRequest extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.GET_HISTORY_STATS;
  readonly version: '1.0';
}

/**
 * Response with scan history statistics.
 * Contains aggregated counts only — no full URL data.
 */
export interface GetHistoryStatsResponse extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.GET_HISTORY_STATS_RESULT;
  readonly version: '1.0';
  readonly success: boolean;
  readonly totalEntries: number;
  readonly todayEntries: number;
  readonly blockedEntries: number;
  readonly warnedEntries: number;
  readonly safeEntries: number;
  readonly errorEntries: number;
  readonly error: string | null;
}

// ── S9-T4: Paginated History View Messages ────────────────────────────────────

/**
 * Request to get a page of scan history entries for the settings page.
 * Supports pagination, URL truncation/redaction, and includes risk
 * level, timestamp, and matched signals summary per entry.
 */
export interface GetHistoryPageRequest extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.GET_HISTORY_PAGE;
  readonly version: '1.0';
  /** Zero-based page index. */
  readonly page: number;
  /** Number of entries per page (default 20). */
  readonly pageSize: number;
}

/**
 * A single scan history entry for display in the settings page history view.
 * URLs are truncated/redacted for display — the full URL is never exposed
 * to the settings page unnecessarily.
 */
export interface HistoryPageEntry {
  /** Unique entry identifier. */
  readonly id: string;
  /** URL truncated for display (max ~80 chars with ellipsis). */
  readonly displayUrl: string;
  /** Normalized host extracted from the URL. */
  readonly normalizedHost: string;
  /** The risk level string (e.g. "Safe", "Low", "Medium", "High", "Critical"). */
  readonly riskLevel: string;
  /** ISO 8601 timestamp of when the scan was performed. */
  readonly scannedAt: string;
  /** Duration of the scan in milliseconds. */
  readonly scanDurationMs: number;
  /** Whether the scan completed successfully. */
  readonly success: boolean;
  /** Error message if the scan failed (null on success). */
  readonly error: string | null;
  /** Summary of matched signal names (for display in collapsed view). */
  readonly matchedSignalsSummary: ReadonlyArray<string>;
  /** Full explanation string (shown in expanded details). */
  readonly explanation: string | null;
  /** Number of matched rules (shown in expanded details). */
  readonly matchedRuleCount: number;
}

/**
 * Response with a page of scan history entries.
 */
export interface GetHistoryPageResponse extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.GET_HISTORY_PAGE_RESULT;
  readonly version: '1.0';
  readonly success: boolean;
  /** The entries for this page (ordered newest-first). */
  readonly entries: ReadonlyArray<HistoryPageEntry>;
  /** Total number of entries across all pages. */
  readonly totalCount: number;
  /** Current page number. */
  readonly page: number;
  /** Total number of pages. */
  readonly totalPages: number;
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

// ── S9-T6: Pack Import Messages (Dev-Only) ────────────────────────────────────

/**
 * Request from settings page to import a signed pack file.
 * Carries the raw JSON content of a `.signed.pack` file selected
 * by the user via a file picker. This is a dev-only feature.
 *
 * The background worker verifies the pack signature and activates it
 * if verification succeeds.
 */
export interface PackImportRequest extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.PACK_IMPORT;
  readonly version: '1.0';
  /** The raw JSON string content of the .signed.pack file. */
  readonly rawJson: string;
  /** Optional human-readable source identifier (defaults to 'manual-import'). */
  readonly source?: string;
}

/**
 * Response from the background after importing a signed pack.
 * Contains the verification report and pack metadata if successful.
 */
export interface PackImportResponse extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.PACK_IMPORT_RESULT;
  readonly version: '1.0';
  readonly success: boolean;
  /** Pack metadata displayed to the user after successful import. */
  readonly packMetadata: PackImportMetadata | null;
  /** Human-readable list of verification step outcomes. */
  readonly verificationSteps: ReadonlyArray<{
    readonly check: string;
    readonly passed: boolean;
    readonly detail: string | null;
  }>;
  readonly error: string | null;
}

/**
 * Pack metadata displayed in the import UI after successful verification.
 * Excludes sensitive fields like raw_data and signature.
 */
export interface PackImportMetadata {
  /** Unique pack identifier. */
  readonly pack_id: string;
  /** Human-readable pack name (from manifest.author). */
  readonly author: string;
  /** Semantic version of the pack. */
  readonly version: string;
  /** Pack type (rule, model, policy, localization). */
  readonly pack_type: string;
  /** ISO-8601 timestamp from the manifest. */
  readonly created_at: string;
  /** Human-readable description of the pack. */
  readonly description: string | null;
  /** Source identifier (e.g., 'manual-import', file name). */
  readonly source: string;
}

// ── S9-T3: User Rules (Allowlist/Blocklist) Management Messages ──────────────

/**
 * Request to get all user rules (allowlist + blocklist entries).
 * Used by the settings page to display and manage user rules.
 */
export interface GetUserRulesRequest extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.GET_USER_RULES;
  readonly version: '1.0';
}

/**
 * Response with all current user rules.
 */
export interface GetUserRulesResponse extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.GET_USER_RULES_RESULT;
  readonly version: '1.0';
  readonly success: boolean;
  readonly rules: ReadonlyArray<{
    readonly domain: string;
    readonly action: 'allow' | 'block';
    readonly createdAt: string;
  }>;
  readonly error: string | null;
}

/**
 * Request to add a user rule for a domain.
 * Used by the settings page to manually add domains to allowlist/blocklist.
 */
export interface AddUserRuleRequest extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.ADD_USER_RULE;
  readonly version: '1.0';
  readonly domain: string;
  readonly action: 'allow' | 'block';
}

/**
 * Response after adding a user rule.
 */
export interface AddUserRuleResponse extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.ADD_USER_RULE_RESULT;
  readonly version: '1.0';
  readonly success: boolean;
  readonly error: string | null;
}

/**
 * Request to remove a user rule for a domain.
 * Used by the settings page to remove domains from allowlist/blocklist.
 */
export interface RemoveUserRuleRequest extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.REMOVE_USER_RULE;
  readonly version: '1.0';
  readonly domain: string;
}

/**
 * Response after removing a user rule.
 */
export interface RemoveUserRuleResponse extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.REMOVE_USER_RULE_RESULT;
  readonly version: '1.0';
  readonly success: boolean;
  readonly error: string | null;
}

/**
 * Request to clear all user rules.
 * Used by the settings page to reset allowlist + blocklist.
 */
export interface ClearUserRulesRequest extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.CLEAR_USER_RULES;
  readonly version: '1.0';
}

/**
 * Response after clearing all user rules.
 */
export interface ClearUserRulesResponse extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.CLEAR_USER_RULES_RESULT;
  readonly version: '1.0';
  readonly success: boolean;
  readonly error: string | null;
}

/**
 * Request to validate a domain format before adding to allowlist/blocklist.
 * Used by the settings page to validate the "Add domain" text input.
 */
export interface ValidateDomainRequest extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.VALIDATE_DOMAIN;
  readonly version: '1.0';
  readonly domain: string;
}

/**
 * Response after domain validation.
 */
export interface ValidateDomainResponse extends BrowserMessage {
  readonly type: typeof SCAN_MESSAGE_TYPES.VALIDATE_DOMAIN_RESULT;
  readonly version: '1.0';
  readonly valid: boolean;
  readonly error: string | null;
  /** Whether this domain already exists in either list. */
  readonly exists: boolean;
  /** The existing rule action if domain already exists, or null. */
  readonly existingAction: 'allow' | 'block' | null;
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
  /**
   * S13: Message Channel Stability — Batch scan request.
   * Content script → Background: scan multiple URLs in a single message.
   */
  SCAN_BATCH: 'scan:batch',
  /** S13: Background → Content script: batch scan result */
  SCAN_BATCH_RESULT: 'scan:batch-result',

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
  // ═══════════════════════════════════════════════════════════════════
  // S9-T6: Pack import messages (dev-only)
  // ═══════════════════════════════════════════════════════════════════
  /** Settings → Background: import a signed pack from raw JSON */
  PACK_IMPORT: 'pack:import',
  /** Background → Settings: pack import result */
  PACK_IMPORT_RESULT: 'pack:import-result',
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
  /** S9-T2: History stats — Get history statistics */
  GET_HISTORY_STATS: 'history:stats',
  /** S9-T2: History stats — Get history statistics result */
  GET_HISTORY_STATS_RESULT: 'history:stats-result',
  // ═══════════════════════════════════════════════════════════════════
  // S9-T4: Paginated history view messages
  // ═══════════════════════════════════════════════════════════════════
  /** Settings → Background: get paginated scan history entries */
  GET_HISTORY_PAGE: 'history:get-page',
  /** Background → Settings: paginated scan history entries result */
  GET_HISTORY_PAGE_RESULT: 'history:get-page-result',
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
  // ═══════════════════════════════════════════════════════════════════
  // S9-T3: User rules (Allowlist/Blocklist) management messages
  // ═══════════════════════════════════════════════════════════════════
  /** Settings → Background: get all user rules */
  GET_USER_RULES: 'user-rules:get',
  /** Background → Settings: get all user rules result */
  GET_USER_RULES_RESULT: 'user-rules:get-result',
  /** Settings → Background: add a user rule */
  ADD_USER_RULE: 'user-rules:add',
  /** Background → Settings: add a user rule result */
  ADD_USER_RULE_RESULT: 'user-rules:add-result',
  /** Settings → Background: remove a user rule */
  REMOVE_USER_RULE: 'user-rules:remove',
  /** Background → Settings: remove a user rule result */
  REMOVE_USER_RULE_RESULT: 'user-rules:remove-result',
  /** Settings → Background: clear all user rules */
  CLEAR_USER_RULES: 'user-rules:clear',
  /** Background → Settings: clear all user rules result */
  CLEAR_USER_RULES_RESULT: 'user-rules:clear-result',
  /** Settings → Background: validate a domain format */
  VALIDATE_DOMAIN: 'user-rules:validate-domain',
  /** Background → Settings: validate domain result */
  VALIDATE_DOMAIN_RESULT: 'user-rules:validate-domain-result',
  // ═══════════════════════════════════════════════════════════════════
  // S11-T3: Link Shield messages
  // ═══════════════════════════════════════════════════════════════════
  /** Background → Content script: batch scan results for badge colour update */
  LINK_SHIELD_RESULTS: 'link-shield:results',
  /** Background → Content script: single scan result for badge colour update */
  LINK_SHIELD_RESULT_SINGLE: 'link-shield:result-single',

  // ═══════════════════════════════════════════════════════════════════
  // Proactive Alert messages (browser_content_read.md §5.1, §5.5, §5.6)
  // ═══════════════════════════════════════════════════════════════════
  /** Content script → Background: request to open the extension popup */
  OPEN_POPUP: '__phishguard_open_popup__',
  /** Background → Content script: proactive alert with threat details */
  PROACTIVE_ALERT: 'proactive:alert',
} as const;

// ── Risk Level Constants ──────────────────────────────────────────────────────

/**
 * S11-T3: Risk level string constants used by Link Shield and elsewhere.
 *
 * These are plain string values that correspond to the RiskLevel enum in
 * the Rust core (pg-core::RiskLevel), mapped through WASM glue.
 */
export const RISK_LEVEL = {
  SAFE: 'safe',
  LOW: 'low',
  MEDIUM: 'medium',
  HIGH: 'high',
  CRITICAL: 'critical',
} as const;

export type RiskLevelValue = (typeof RISK_LEVEL)[keyof typeof RISK_LEVEL];

// ── Message Type Union ──────────────────────────────────────────────────────

export type ExtensionMessage =
  | ScanUrlRequest
  | ScanUrlResponse
  // S13: Message Channel Stability — Batch scan messages
  | ScanBatchRequest
  | ScanBatchResponse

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
  // S9-T2: History stats messages
  | GetHistoryStatsRequest
  | GetHistoryStatsResponse
  // S9-T4: Paginated history view messages
  | GetHistoryPageRequest
  | GetHistoryPageResponse
  // S7-T7: Warning page messages
  | WarningPageQueryRequest
  | WarningPageQueryResponse
  | WarningContinueRequest
  | WarningGoBackRequest
  | WarningAddUserRuleRequest
  | WarningAddUserRuleResponse
  // S8-T5: Override token messages
  | OverrideTokenRequest
  | OverrideTokenResponse
  // S9-T3: User rules (Allowlist/Blocklist) management messages
  | GetUserRulesRequest
  | GetUserRulesResponse
  | AddUserRuleRequest
  | AddUserRuleResponse
  | RemoveUserRuleRequest
  | RemoveUserRuleResponse
  | ClearUserRulesRequest
  | ClearUserRulesResponse
  | ValidateDomainRequest
  | ValidateDomainResponse
  // S9-T6: Pack import messages (dev-only)
  | PackImportRequest
  | PackImportResponse
  // S11-T3: Link Shield messages
  | LinkShieldResultsMessage
  | LinkShieldResultSingleMessage;


// ── Message Type Version Map ────────────────────────────────────────────────

/** Maps message types to their current version for validation. */
export const MESSAGE_TYPE_VERSIONS: Record<string, string> = {
  [SCAN_MESSAGE_TYPES.SCAN_URL]: '1.0',
  [SCAN_MESSAGE_TYPES.SCAN_URL_RESULT]: '1.0',
  // S13: Message Channel Stability — Batch scan messages
  [SCAN_MESSAGE_TYPES.SCAN_BATCH]: '1.0',
  [SCAN_MESSAGE_TYPES.SCAN_BATCH_RESULT]: '1.0',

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
  // S9-T2: History stats
  [SCAN_MESSAGE_TYPES.GET_HISTORY_STATS]: '1.0',
  [SCAN_MESSAGE_TYPES.GET_HISTORY_STATS_RESULT]: '1.0',
  // S9-T4: Paginated history view
  [SCAN_MESSAGE_TYPES.GET_HISTORY_PAGE]: '1.0',
  [SCAN_MESSAGE_TYPES.GET_HISTORY_PAGE_RESULT]: '1.0',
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
  // S9-T3: User rules (Allowlist/Blocklist) management messages
  [SCAN_MESSAGE_TYPES.GET_USER_RULES]: '1.0',
  [SCAN_MESSAGE_TYPES.GET_USER_RULES_RESULT]: '1.0',
  [SCAN_MESSAGE_TYPES.ADD_USER_RULE]: '1.0',
  [SCAN_MESSAGE_TYPES.ADD_USER_RULE_RESULT]: '1.0',
  [SCAN_MESSAGE_TYPES.REMOVE_USER_RULE]: '1.0',
  [SCAN_MESSAGE_TYPES.REMOVE_USER_RULE_RESULT]: '1.0',
  [SCAN_MESSAGE_TYPES.CLEAR_USER_RULES]: '1.0',
  [SCAN_MESSAGE_TYPES.CLEAR_USER_RULES_RESULT]: '1.0',
  [SCAN_MESSAGE_TYPES.VALIDATE_DOMAIN]: '1.0',
  [SCAN_MESSAGE_TYPES.VALIDATE_DOMAIN_RESULT]: '1.0',
  // S9-T6: Pack import messages (dev-only)
  [SCAN_MESSAGE_TYPES.PACK_IMPORT]: '1.0',
  [SCAN_MESSAGE_TYPES.PACK_IMPORT_RESULT]: '1.0',
  // S11-T3: Link Shield messages
  [SCAN_MESSAGE_TYPES.LINK_SHIELD_RESULTS]: '1.0',
  [SCAN_MESSAGE_TYPES.LINK_SHIELD_RESULT_SINGLE]: '1.0',
  // Proactive Alert messages
  [SCAN_MESSAGE_TYPES.OPEN_POPUP]: '1.0',
  [SCAN_MESSAGE_TYPES.PROACTIVE_ALERT]: '1.0',
} as const;
