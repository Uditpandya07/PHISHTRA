/**
 * TypeScript types mirroring the WASM scan result JSON contract.
 *
 * These types match the serialized output of `pg-core`'s `ScanResult`,
 * `RiskDecision`, `RiskLevel`, and related types, as returned by the
 * WASM `scanUrl()` function.
 *
 * S7-T3: Load WASM detection core — Type definitions for scan results.
 *
 * # Privacy
 *
 * - `input_url` is included only for display purposes and MUST NOT be
 *   logged, transmitted, or persisted beyond user-facing UI.
 * - `matched_value` fields in signals are redacted by the scanner if
 *   they contain sensitive content.
 */

// ── Risk Level ──────────────────────────────────────────────────────────────

/** Matches `pg_policy::decision::RiskLevel` */
export enum RiskLevel {
  Safe = 'Safe',
  Low = 'Low',
  Medium = 'Medium',
  High = 'High',
  Critical = 'Critical',
}

// ── Risk Action ─────────────────────────────────────────────────────────────

/** Matches `pg_policy::decision::RiskAction` */
export enum RiskAction {
  Allow = 'Allow',
  PassiveNotice = 'PassiveNotice',
  WarnWithContinue = 'WarnWithContinue',
  BlockWithOverride = 'BlockWithOverride',
  BlockNoOverride = 'BlockNoOverride',
}

// ── Confirmation Type ───────────────────────────────────────────────────────

/** Matches `pg_policy::decision::ConfirmationType` */
export enum ConfirmationType {
  Simple = 'Simple',
  Deliberate = 'Deliberate',
  Timeout = 'Timeout',
}

// ── Override Requirement ────────────────────────────────────────────────────

/** Matches `pg_policy::decision::OverrideRequirement` */
export interface OverrideRequirement {
  readonly confirmation_type: ConfirmationType;
  readonly timeout_seconds: number | null;
  readonly require_local_log: boolean;
  readonly explanation: string;
}

// ── Decision Reason ─────────────────────────────────────────────────────────

/** Matches `pg_policy::decision::DecisionReason` */
export interface DecisionReason {
  readonly reason_code: string;
  readonly description: string;
  readonly severity: RiskLevel;
  readonly category: string;
  readonly matched_field: string | null;
}

// ── Signal Source ───────────────────────────────────────────────────────────

/** Matches `pg_policy::decision::SignalSource` */
export enum SignalSource {
  Parser = 'Parser',
  Domain = 'Domain',
  Lexical = 'Lexical',
  Token = 'Token',
  Security = 'Security',
  Redirect = 'Redirect',
  Homograph = 'Homograph',
  Context = 'Context',
  Rule = 'Rule',
  Model = 'Model',
  Policy = 'Policy',
}

// ── Risk Signal ─────────────────────────────────────────────────────────────

/** Matches `pg_policy::decision::RiskSignal` */
export interface RiskSignal {
  readonly signal_id: string;
  readonly source: SignalSource;
  readonly signal_name: string;
  readonly confidence: number;
  readonly is_high_confidence: boolean;
  readonly matched_value: string | null;
  readonly description: string;
}

// ── Risk Decision ───────────────────────────────────────────────────────────

/** Matches `pg_policy::decision::RiskDecision` */
export interface RiskDecision {
  readonly input_url: string;
  readonly normalized_host: string;
  readonly registrable_domain: string | null;
  readonly risk_level: RiskLevel;
  readonly numeric_score: number;
  readonly action: RiskAction;
  readonly reasons: DecisionReason[];
  readonly matched_signals: RiskSignal[];
  readonly override_requirement: OverrideRequirement | null;
  readonly policy_version: string;
  readonly pack_versions: string[];
}

// ── Normalized URL ──────────────────────────────────────────────────────────

/** Matches `pg_url::models::NormalizedUrl` */
export interface NormalizedUrl {
  readonly original: string;
  readonly scheme: string;
  readonly normalized_host: string;
  readonly display_host: string;
  readonly port: number | null;
  readonly normalized_path: string;
  readonly original_path: string;
  readonly normalized_query: string | null;
  readonly original_query: string | null;
  readonly fragment: string | null;
  readonly is_https: boolean;
  readonly has_credentials: boolean;
  readonly unicode_host: string | null;
}

// ── Parsed URL ──────────────────────────────────────────────────────────────

/** Matches `pg_url::models::ParsedUrl` */
export interface ParsedUrl {
  readonly original: string;
  readonly scheme: string;
  readonly username: string | null;
  readonly has_password: boolean;
  readonly host: string;
  readonly port: number | null;
  readonly path: string;
  readonly query: string | null;
  readonly fragment: string | null;
}

// ── Scan Result ─────────────────────────────────────────────────────────────

/** Matches `pg_core::models::ScanResult` */
export interface ScanResult {
  readonly decision: RiskDecision;
  readonly normalized_url: NormalizedUrl;
  readonly parsed_url: ParsedUrl;
  readonly rule_match_count: number;
  readonly scan_duration_ms: number | null;
}

// ── Scan Error ──────────────────────────────────────────────────────────────

/** Error shape returned by the WASM scan function on failure. */
export interface WasmScanError {
  readonly error: string;
  readonly error_type: WasmErrorType;
}

/** Error type classification from the WASM error response. */
export enum WasmErrorType {
  InputInvalid = 'InputInvalid',
  UrlParse = 'UrlParse',
  RuleEngine = 'RuleEngine',
  ModelScore = 'ModelScore',
  Policy = 'Policy',
  Explanation = 'Explanation',
  Internal = 'Internal',
}

/** Discriminated union of scan outcomes. */
export type ScanOutcome =
  | { readonly ok: true; readonly result: ScanResult }
  | { readonly ok: false; readonly error: string; readonly errorType: WasmErrorType };

// ── Batch Scan Types ─────────────────────────────────────────────────────────

/** A single entry in a batch scan request. */
export interface BatchScanEntry {
  readonly url: string;
  readonly context: number;
}

/** Input to the batch scan API. */
export interface BatchScanInput {
  readonly entries: BatchScanEntry[];
}

/** A single result entry in a batch scan response. */
export type BatchScanEntryResult =
  | { readonly ok: true; readonly result: ScanResult }
  | { readonly ok: false; readonly error: string; readonly errorType: WasmErrorType };

/** Result from a batch scan operation. */
export interface BatchScanResult {
  readonly results: BatchScanEntryResult[];
  readonly total_duration_ms: number;
  readonly success_count: number;
  readonly error_count: number;
}

// ── WASM Module Status ──────────────────────────────────────────────────────

/** Tracks the lifecycle state of the WASM core module. */
export enum WasmModuleStatus {
  /** WASM has not been loaded yet. */
  Unloaded = 'unloaded',
  /** WASM module is currently being loaded/initialized. */
  Loading = 'loading',
  /** WASM module loaded and scanner initialized successfully. */
  Ready = 'ready',
  /** WASM module failed to load and is unavailable. */
  Failed = 'failed',
}

/** Provides status information about the WASM module. */
export interface WasmStatus {
  readonly status: WasmModuleStatus;
  readonly version: string | null;
  readonly error: string | null;
  readonly initializedAt: number | null;
}

// ── Scan Context Constants ──────────────────────────────────────────────────

/**
 * Numeric scan context values matching the Rust `ScanContext` enum.
 * These are sent as integer `u8` values to the WASM `scanUrl()` function.
 *
 * | Value | Context          | Description                              |
 * |-------|------------------|------------------------------------------|
 * | 0     | Background       | Automatic scan, no direct user action    |
 * | 1     | BrowserClick     | User clicked a link                      |
 * | 2     | Clipboard        | User pasted a URL                        |
 * | 3     | QrCode           | Scanned from a QR code                   |
 * | 4     | Notification     | From an OS notification                  |
 * | 5     | Sms              | From an SMS/MMS message                  |
 * | 6     | Share            | Shared from another app                  |
 * | 7     | ManualEntry      | Manually typed/entered URL               |
 * | 8     | ProactiveDomScan | Discovered by proactive DOM observation  |
 * | 255   | Unknown          | Context not specified                    |
 * |       |                  |                                          |
 * | Note: Value 8 (ProactiveDomScan) was added for Sprint 11 proactive     |
 * |       link shielding — the extension's content script detects URLs in   |
 * |       rendered DOM (WhatsApp, Gmail, etc.) BEFORE user interaction.     |
 */
export const SCAN_CONTEXT = {
  BACKGROUND: 0,
  BROWSER_CLICK: 1,
  CLIPBOARD_PASTE: 2,
  QR_CODE: 3,
  NOTIFICATION: 4,
  SMS: 5,
  SHARE: 6,
  MANUAL_ENTRY: 7,
  PROACTIVE_DOM_SCAN: 8,
  UNKNOWN: 255,
} as const;

/**
 * Numeric union type representing all valid scan context values.
 * Use this for type-safe passing of context values to scan functions.
 */
export type ScanContextValue = (typeof SCAN_CONTEXT)[keyof typeof SCAN_CONTEXT];
