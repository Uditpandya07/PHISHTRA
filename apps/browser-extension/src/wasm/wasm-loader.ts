/**
 * WASM detection core loader for the browser extension background service worker.
 *
 * Handles loading, initialising, and exposing the WASM-based scan core
 * (`pg-ffi` compiled with the `wasm` feature flag via `wasm-bindgen`).
 *
 * S7-T3: Load WASM detection core
 *
 * # WASM API Contract
 *
 * The WASM module exposes these functions (via `wasm-bindgen`):
 *
 * | Function           | Signature                               | Description                       |
 * |--------------------|-----------------------------------------|-----------------------------------|
 * | `init_panic_hook()`| `() -> void`                             | Initialize panic hook for debug   |
 * | `init_scanner()`   | `() -> Result<(), JsValue>`              | Initialize the scanner singleton   |
 * | `scan_url()`       | `(input: &str, context: u8) -> JsValue`  | Scan a URL, returns JSON string    |
 * | `pg_version()`     | `() -> String`                           | Return semver version string       |
 *
 * # Loading Strategy
 *
 * 1. Preferred path: `WebAssembly.instantiateStreaming()` via the
 *    `wasm-bindgen` JS glue module (`pg_core.js`).
 * 2. Fallback path: `fetch()` the `.wasm` binary + `WebAssembly.instantiate()`.
 * 3. On failure: graceful degradation — WASM status set to `Failed`, scan
 *    operations return a descriptive error, extension continues without crashing.
 *
 * # Privacy
 *
 * - All scanning happens locally in the WASM module — no network calls.
 * - Raw input URLs are processed in-memory and discarded after scanning.
 * - No telemetry, analytics, or crash reporting.
 * - The `normalized_host` is the only URL component returned for non-display
 *   purposes (decision logic).
 */

import type {
  ScanResult,
  ScanOutcome,
  WasmStatus,
  BatchScanResult,
} from './wasm-types';
import { WasmModuleStatus, WasmErrorType } from './wasm-types';
import wasmInit, * as wasmExports from 'wasm-glue';

// ── Constants ───────────────────────────────────────────────────────────────

/** Path to the WASM binary relative to the extension's dist/ directory. */
const WASM_BINARY_PATH = 'wasm/pg_core_bg.wasm';

/** Path to the wasm-bindgen JS glue module relative to the extension's dist/. */


/** How long to wait for WASM initialisation before timing out (ms). */
const WASM_INIT_TIMEOUT_MS = 15_000;

/** Storage key for persisting the WASM module state version. */
const WASM_VERSION_STORAGE_KEY = 'phishtra_wasm_version';

// ── Module State ────────────────────────────────────────────────────────────

export interface UserRulesReport {
  applied: number;
  skipped: number[];
}

interface WasmModuleExports {
  /** Initialize the panic hook for better debug messages. */
  init_panic_hook: () => void;
  /** Initialize the scanner singleton. Returns null on success, error string on failure. */
  init_scanner: () => string | null;
  /** Scan a URL. Takes (input: string, context: number) and returns a JSON string. */
  scan_url: (input: string, context: number) => string;
  /** Scan multiple URLs in a single WASM call. Takes a JSON BatchScanInput string, returns a JSON BatchScanResult string. */
  scan_batch_wasm: (batch_json: string) => string;
  /** Load a rule pack into the scanner. Returns null on success, error string on failure. */
  load_pack: (pack_json: string) => string | null;
  /** Load a raw rules JSON (RulePack format) into the scanner. Returns null on success, error string on failure. */
  load_rules_json: (rules_json: string) => string | null;
  /** Verify and apply a signed rule pack in Rust. Returns null on success, error string on failure. */
  apply_signed_pack: (pack_bytes: Uint8Array, pubkey_hex: string) => string | null;
  /** Restore persisted highest accepted pack versions ({pack_id: version}). */
  seed_pack_versions: (versions_json: string) => number;
  /** Export highest accepted pack versions as JSON ({pack_id: version}). */
  get_pack_versions: () => string;
  /** Replace the user allow/block lists (JSON array). Returns report JSON or error. */
  set_user_rules: (rules_json: string) => { reportJson: string; error: null } | { reportJson: null; error: string };
  /** Return the pg-core API version as a semver string. */
  pg_version: () => string;
}


/**
 * Internal mutable state for the WASM module.
 * This is deliberately NOT exported — consumers interact via the singleton.
 */
let _moduleExports: WasmModuleExports | null = null;
let _moduleStatus: WasmModuleStatus = WasmModuleStatus.Unloaded;
let _moduleVersion: string | null = null;
let _moduleError: string | null = null;
let _initializedAt: number | null = null;
let _initPromise: Promise<boolean> | null = null;

// ── Internal helpers ────────────────────────────────────────────────────────

/**
 * Checks if the current extension context is still valid (not invalidated
 * by extension update or shutdown). In some edge cases, the service worker
 * may be terminated while an async operation is in flight.
 */
function isContextValid(): boolean {
  try {
    // Accessing chrome.runtime.id will throw if the context is invalid
    return !!chrome.runtime?.id;
  } catch {
    return false;
  }
}

/**
 * Extract the WASM exports from the statically imported glue module.
 */
function extractExports(): WasmModuleExports | null {
  const scanUrlFn = wasmExports.scan_url;
  const pgVersionFn = wasmExports.pg_version;
  const initPanicHookFn = wasmExports.init_panic_hook;
  const initScannerFn = wasmExports.init_scanner;
  const loadPackFn = (wasmExports as Record<string, unknown>).load_pack as ((json: string) => void) | undefined;
  const loadRulesJsonFn = (wasmExports as Record<string, unknown>).load_rules_json as ((json: string) => void) | undefined;
  const applySignedPackFn = (wasmExports as Record<string, unknown>).apply_signed_pack as ((bytes: Uint8Array, pubkeyHex: string) => void) | undefined;
  const seedPackVersionsFn = (wasmExports as Record<string, unknown>).seed_pack_versions as ((json: string) => number) | undefined;
  const getPackVersionsFn = (wasmExports as Record<string, unknown>).get_pack_versions as (() => string) | undefined;
  const scanBatchFn = (wasmExports as Record<string, unknown>).scan_batch_wasm as ((json: string) => string) | undefined;
  const setUserRulesFn = (wasmExports as Record<string, unknown>).set_user_rules as ((json: string) => string) | undefined;

  if (typeof scanUrlFn !== 'function' || typeof pgVersionFn !== 'function') {
    return null;
  }

  return {
    init_panic_hook: () => {
      try {
        if (typeof initPanicHookFn === 'function') {
          initPanicHookFn();
        }
      } catch {
        // Panic hook init is best-effort
      }
    },
    init_scanner: () => {
      try {
        if (typeof initScannerFn === 'function') {
          initScannerFn();
          // wasm-bindgen returns undefined on success, throws on failure
          return null;
        }
        return 'init_scanner function not found in WASM module';
      } catch (err) {
        return err instanceof Error ? err.message : String(err);
      }
    },
    scan_url: (input: string, context: number): string => {
      try {
        const raw = scanUrlFn(input, context);
        // wasm-bindgen returns a JsValue that serializes to string
        return String(raw);
      } catch (err) {
        return JSON.stringify({
          error: err instanceof Error ? err.message : 'Unknown scan error',
          error_type: 'Internal',
        });
      }
    },
    scan_batch_wasm: (batch_json: string): string => {
      try {
        if (typeof scanBatchFn === 'function') {
          return String(scanBatchFn(batch_json));
        }
        return JSON.stringify({
          error: 'scan_batch_wasm function not found in WASM module',
          error_type: 'Internal',
        });
      } catch (err) {
        return JSON.stringify({
          error: err instanceof Error ? err.message : 'Unknown batch scan error',
          error_type: 'Internal',
        });
      }
    },
    load_pack: (pack_json: string): string | null => {
      try {
        if (typeof loadPackFn === 'function') {
          loadPackFn(pack_json);
          return null;
        }
        return 'load_pack function not found in WASM module';
      } catch (err) {
        return err instanceof Error ? err.message : String(err);
      }
    },
    load_rules_json: (rules_json: string): string | null => {
      try {
        if (typeof loadRulesJsonFn === 'function') {
          loadRulesJsonFn(rules_json);
          return null;
        }
        return 'load_rules_json function not found in WASM module';
      } catch (err) {
        return err instanceof Error ? err.message : String(err);
      }
    },
    apply_signed_pack: (pack_bytes: Uint8Array, pubkey_hex: string): string | null => {
      try {
        if (typeof applySignedPackFn === 'function') {
          applySignedPackFn(pack_bytes, pubkey_hex);
          return null;
        }
        return 'apply_signed_pack function not found in WASM module';
      } catch (err) {
        return err instanceof Error ? err.message : String(err);
      }
    },
    seed_pack_versions: (versions_json: string): number => {
      try {
        if (typeof seedPackVersionsFn === 'function') {
          return Number(seedPackVersionsFn(versions_json) ?? 0);
        }
      } catch {
        // Older mock/WASM bundle without seed_pack_versions
      }
      return 0;
    },
    get_pack_versions: (): string => {
      try {
        if (typeof getPackVersionsFn === 'function') {
          return String(getPackVersionsFn() ?? '{}');
        }
      } catch {
        // Older mock/WASM bundle without get_pack_versions
      }
      return '{}';
    },
    set_user_rules: (rules_json: string) => {
      try {
        if (typeof setUserRulesFn === 'function') {
          const reportJson = setUserRulesFn(rules_json);
          return { reportJson: typeof reportJson === 'string' ? reportJson : JSON.stringify(reportJson), error: null };
        }
        return { reportJson: null, error: 'set_user_rules function not found in WASM module' };
      } catch (err) {
        return { reportJson: null, error: err instanceof Error ? err.message : String(err) };
      }
    },
    pg_version: (): string => {
      try {
        return String(pgVersionFn());
      } catch {
        return '0.0.0';
      }
    },
  };

}

// ── Initialisation ──────────────────────────────────────────────────────────

/**
 * Initialize the WASM detection core.
 *
 * Loads the WASM binary via the wasm-bindgen JS glue module, initialises
 * the scanner singleton, and stores the module version.
 *
 * This function is safe to call multiple times — subsequent calls return
 * the cached result.
 *
 * @returns `true` if WASM loaded and initialised successfully, `false` otherwise.
 */
export async function initWasm(): Promise<boolean> {
  // Guard: return cached promise if already initialising
  if (_initPromise) {
    return _initPromise;
  }

  // Guard: skip if already initialised
  if (_moduleStatus === WasmModuleStatus.Ready) {
    return true;
  }

  _moduleStatus = WasmModuleStatus.Loading;
  _moduleError = null;

  _initPromise = (async (): Promise<boolean> => {
    const startTime = performance.now();

    try {
      // Step 1: Check extension context is valid
      if (!isContextValid()) {
        throw new Error('Extension context is invalid (service worker may be terminating)');
      }

      // Step 2: Initialize the WASM binary via the glue's init function
      // In MV3 Service Worker, we must fetch the WASM binary and pass it to init.
      try {
        const wasmUrl = chrome.runtime.getURL(WASM_BINARY_PATH);
        // Append a cache-busting timestamp to ensure Chrome loads the latest WASM binary
        const response = await fetch(`${wasmUrl}?t=${Date.now()}`);
        const wasmBytes = await response.arrayBuffer();
        await wasmInit({ module_or_path: wasmBytes });
      } catch (initErr) {
        throw new Error(
          `WASM binary initialization failed: ${initErr instanceof Error ? initErr.message : String(initErr)}`,
        );
      }

      // Step 3: Extract the WASM exports
      const exports = extractExports();
      if (!exports) {
        throw new Error(
          'WASM module loaded but does not expose required functions ' +
            '(scan_url, pg_version). Check the WASM build configuration.',
        );
      }
      _moduleExports = exports;

      // Step 6: Initialize panic hook (best-effort)
      _moduleExports.init_panic_hook();

      // Step 7: Initialize scanner singleton
      const scannerError = _moduleExports.init_scanner();
      if (scannerError !== null) {
        throw new Error(`Scanner initialisation failed: ${scannerError}`);
      }

      // Step 8: Get version
      _moduleVersion = _moduleExports.pg_version();

      // Step 9: Persist version to storage for diagnostics
      try {
        await chrome.storage.local.set({
          [WASM_VERSION_STORAGE_KEY]: _moduleVersion,
        });
      } catch {
        // Storage write failure is non-fatal
      }

      // Step 10: Mark as ready
      _moduleStatus = WasmModuleStatus.Ready;
      _moduleError = null;
      _initializedAt = Date.now();

      const elapsed = Math.round(performance.now() - startTime);
      console.log(
        `[Phishtra] WASM core v${_moduleVersion} loaded in ${elapsed}ms`,
      );

      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error('[Phishtra] WASM load failed:', message);

      _moduleStatus = WasmModuleStatus.Failed;
      _moduleError = message;
      _moduleExports = null;
      _moduleVersion = null;
      _initializedAt = null;

      return false;
    }
  })();

  const result = await _initPromise;
  return result;
}

// ── Reset (for testing) ─────────────────────────────────────────────────────

/**
 * Reset the WASM module state to unloaded. Primarily used for testing.
 * In production, this should NOT be called.
 */
export function resetWasmState(): void {
  _moduleExports = null;
  _moduleStatus = WasmModuleStatus.Unloaded;
  _moduleVersion = null;
  _moduleError = null;
  _initializedAt = null;
  _initPromise = null;
}

// ── Scan API ────────────────────────────────────────────────────────────────

/**
 * Scan a URL through the WASM detection core.
 *
 * @param url - The URL string to scan.
 * @param context - Numeric scan context (see `SCAN_CONTEXT` constants).
 *                   Defaults to `1` (BrowserClick).
 * @returns A `ScanOutcome` discriminated union — either `{ ok: true, result }`
 *          or `{ ok: false, error, errorType }`.
 */
export async function scanUrl(
  url: string,
  context: number = 1,
): Promise<ScanOutcome> {
  // Guard: empty input
  if (!url || url.trim().length === 0) {
    return {
      ok: false,
      error: 'URL string must not be empty',
      errorType: WasmErrorType.InputInvalid,
    };
  }

  // Guard: WASM not loaded
  if (_moduleStatus !== WasmModuleStatus.Ready || !_moduleExports) {
    // If still loading, wait for init
    if (_moduleStatus === WasmModuleStatus.Loading && _initPromise) {
      try {
        const loaded = await Promise.race([
          _initPromise,
          new Promise<boolean>((_, reject) =>
            setTimeout(
              () => reject(new Error('WASM init timed out')),
              WASM_INIT_TIMEOUT_MS,
            ),
          ),
        ]);
        if (!loaded || !_moduleExports) {
          return {
            ok: false,
            error: 'WASM module initialisation timed out',
            errorType: WasmErrorType.Internal,
          };
        }
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'WASM init failed',
          errorType: WasmErrorType.Internal,
        };
      }
    } else {
      // WASM is in a failed/unloaded state — offer graceful degradation message
      return {
        ok: false,
        error: _moduleError ?? 'WASM detection core is not available',
        errorType: WasmErrorType.Internal,
      };
    }
  }

  // At this point, _moduleExports is guaranteed non-null because:
  //   - We already checked _moduleStatus === Ready && !_moduleExports above
  //   - The loading-wait path early-returns on failure
  //   - The failed/unloaded path always early-returns
  // We do a final non-null assertion for TypeScript's control flow analysis.
  const wasmExports: WasmModuleExports = _moduleExports!;

  // Guard: URL too long (matches Rust's MAX_URL_LENGTH = 8192)
  if (url.length > 8192) {
    return {
      ok: false,
      error: `URL length ${url.length} exceeds maximum of 8192`,
      errorType: WasmErrorType.InputInvalid,
    };
  }

  try {
    // Call the WASM scan_url function (use non-null-asserted reference)
    const jsonResult = wasmExports.scan_url(url, context);

    // Parse the JSON result
    const parsed = JSON.parse(jsonResult) as Record<string, unknown>;

    // Check for error response
    if (parsed.error && typeof parsed.error === 'string') {
      return {
        ok: false,
        error: parsed.error as string,
        errorType: (parsed.error_type as WasmErrorType) ?? WasmErrorType.Internal,
      };
    }

    return {
      ok: true,
      result: parsed as unknown as ScanResult,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('[Phishtra] scanUrl error:', message);

    return {
      ok: false,
      error: message,
      errorType: WasmErrorType.Internal,
    };
  }
}



/**
 * Load a rule pack into the WASM detection core.
 *
 * @param packJson - The raw JSON string of the rule pack.
 * @returns true if successful, throws an Error if failed.
 */
export function loadPackWasm(packJson: string): boolean {
  if (_moduleStatus !== WasmModuleStatus.Ready || !_moduleExports) {
    throw new Error('WASM core is not ready to load packs');
  }

  const error = _moduleExports.load_pack(packJson);
  if (error !== null) {
    throw new Error(error);
  }

  return true;
}

/**
 * Load a raw rules JSON (RulePack format) into the WASM detection core.
 *
 * This is the preferred method for loading rules. It accepts the RulePack
 * JSON format directly (without the signed manifest wrapper):
 *
 * ```json
 * {
 *   "pack_id": "sample-rules",
 *   "version": "1.0.0",
 *   "schema_version": "1.0.0",
 *   "rules": [...]
 * }
 * ```
 *
 * @param rulesJson - The raw JSON string of the rule pack in RulePack format.
 * @returns true if successful, throws an Error if failed.
 */
export function loadRulesJsonWasm(rulesJson: string): boolean {
  if (_moduleStatus !== WasmModuleStatus.Ready || !_moduleExports) {
    throw new Error('WASM core is not ready to load rules');
  }

  const error = _moduleExports.load_rules_json(rulesJson);
  if (error !== null) {
    throw new Error(error);
  }

  return true;
}

/**
 * Replace the user allow/block lists inside the WASM detection core.
 *
 * All-or-nothing: invalid input leaves the previous lists in place. The core
 * keeps the lists in memory only and clears them on `init_scanner`, so call
 * this after every `initWasm()`. Precedence (user block > user allow >
 * Critical official block) is decided inside the core.
 *
 * @param rulesJson - JSON array of `{ domain, action, match? }`.
 * @returns `{ applied, skipped }` report on success, throws an Error if failed.
 */
export function setUserRulesWasm(rulesJson: string): UserRulesReport {
  if (_moduleStatus !== WasmModuleStatus.Ready || !_moduleExports) {
    throw new Error('WASM core is not ready to set user rules');
  }

  const res = _moduleExports.set_user_rules(rulesJson);
  if (res.error !== null) {
    throw new Error(res.error);
  }

  return JSON.parse(res.reportJson) as UserRulesReport;
}

/**
 * Verify an Ed25519-signed rule pack inside Rust (`pg-update`) and load it
 * into the WASM detection core.
 */
export function applySignedPackWasm(packBytes: Uint8Array, pubkeyHex: string): boolean {
  if (_moduleStatus !== WasmModuleStatus.Ready || !_moduleExports) {
    throw new Error('WASM core is not ready to apply signed pack');
  }

  const error = _moduleExports.apply_signed_pack(packBytes, pubkeyHex);
  if (error !== null) {
    throw new Error(error);
  }

  return true;
}

/**
 * Restore persisted highest accepted versions per pack_id into Rust rollback protection.
 */
export function seedPackVersionsWasm(versionsJson: string): number {
  if (_moduleStatus !== WasmModuleStatus.Ready || !_moduleExports) {
    return 0;
  }
  return _moduleExports.seed_pack_versions(versionsJson);
}

/**
 * Export highest accepted versions per pack_id from Rust as a JSON object string.
 */
export function getPackVersionsWasm(): string {
  if (_moduleStatus !== WasmModuleStatus.Ready || !_moduleExports) {
    return '{}';
  }
  return _moduleExports.get_pack_versions();
}

// ── Status API ──────────────────────────────────────────────────────────────


/**
 * Get the current status of the WASM detection core.
 */
export function getWasmStatus(): WasmStatus {
  return {
    status: _moduleStatus,
    version: _moduleVersion,
    error: _moduleError,
    initializedAt: _initializedAt,
  };
}

/**
 * Returns true if the WASM core is ready to scan URLs.
 */
export function isWasmReady(): boolean {
  return _moduleStatus === WasmModuleStatus.Ready && _moduleExports !== null;
}

/**
 * Returns the WASM core version string, or null if not loaded.
 */
export function getWasmVersion(): string | null {
  return _moduleVersion;
}

// ── Convenience: Graceful degradation message ───────────────────────────────

/**
 * Returns a user-facing graceful degradation message when WASM is unavailable.
 * This message is shown to the user as a passive notice — the extension does
 * not crash.
 */
export function getDegradationMessage(): string {
  if (_moduleStatus === WasmModuleStatus.Ready) {
    return '';
  }

  if (_moduleStatus === WasmModuleStatus.Loading) {
    return 'Phishtra scanner is starting up. Scans are temporarily unavailable.';
  }

  if (_moduleStatus === WasmModuleStatus.Failed && _moduleError) {
    if (_moduleError.includes('not available')) {
      return 'Phishtra scanner module is not available. URL protection is inactive.';
    }
    if (_moduleError.includes('fetch') || _moduleError.includes('network')) {
      return 'Phishtra scanner could not load its detection module. ' +
        'Please ensure the extension is properly installed.';
    }
    return `Phishtra scanner encountered an error: ${_moduleError}`;
  }

  return 'Phishtra scanner is not initialised. URL protection is inactive.';
}

// ── Batch Scan API ──────────────────────────────────────────────────────────

/**
 * Batch scan multiple URLs in a single WASM call.
 *
 * Scans each URL independently and returns results for all entries.
 * A failure on one URL does NOT abort the batch — remaining URLs are still
 * scanned.
 *
 * This is the primary API for proactive link shielding (S11-T2),
 * enabling the extension to scan 20+ links in a single WASM call
 * with minimal overhead.
 *
 * @param entries - Array of { url: string, context: number } scan entries.
 * @returns A BatchScanResult with results for each entry, timing info,
 *          and success/error counts.
 */
export async function batchScanUrl(
  entries: { url: string; context: number }[],
): Promise<BatchScanResult> {
  // Guard: empty input
  if (!entries || entries.length === 0) {
    return {
      results: [],
      total_duration_ms: 0,
      success_count: 0,
      error_count: 0,
    };
  }

  // Guard: WASM not loaded
  if (_moduleStatus !== WasmModuleStatus.Ready || !_moduleExports) {
    // If still loading, wait for init
    if (_moduleStatus === WasmModuleStatus.Loading && _initPromise) {
      try {
        const loaded = await Promise.race([
          _initPromise,
          new Promise<boolean>((_, reject) =>
            setTimeout(
              () => reject(new Error('WASM init timed out')),
              WASM_INIT_TIMEOUT_MS,
            ),
          ),
        ]);
        if (!loaded || !_moduleExports) {
          return {
            results: entries.map(() => ({
              ok: false as const,
              error: 'WASM module initialisation timed out',
              errorType: WasmErrorType.Internal,
            })),
            total_duration_ms: 0,
            success_count: 0,
            error_count: entries.length,
          };
        }
      } catch (err) {
        return {
          results: entries.map(() => ({
            ok: false as const,
            error: err instanceof Error ? err.message : 'WASM init failed',
            errorType: WasmErrorType.Internal,
          })),
          total_duration_ms: 0,
          success_count: 0,
          error_count: entries.length,
        };
      }
    } else {
      return {
        results: entries.map(() => ({
          ok: false as const,
          error: _moduleError ?? 'WASM detection core is not available',
          errorType: WasmErrorType.Internal,
        })),
        total_duration_ms: 0,
        success_count: 0,
        error_count: entries.length,
      };
    }
  }

  const wasmExports: WasmModuleExports = _moduleExports!;

  // Validate and sanitise entries — reject URLs that are too long
  const validatedEntries: { url: string; context: number }[] = [];
  for (const entry of entries) {
    if (!entry.url || entry.url.trim().length === 0) {
      // Skip empty URLs silently — they will not be included in results
      continue;
    }
    if (entry.url.length > 8192) {
      // Skip URLs that exceed max length — they will not be included in results
      continue;
    }
    validatedEntries.push({
      url: entry.url,
      context: entry.context ?? 1,
    });
  }

  // If all entries were filtered out, return empty results
  if (validatedEntries.length === 0) {
    return {
      results: [],
      total_duration_ms: 0,
      success_count: 0,
      error_count: 0,
    };
  }

  try {
    const batchInput = { entries: validatedEntries };
    const jsonResult = wasmExports.scan_batch_wasm(JSON.stringify(batchInput));
    const parsed = JSON.parse(jsonResult) as Record<string, unknown>;

    // Check for error response
    if (parsed.error && typeof parsed.error === 'string') {
      return {
        results: validatedEntries.map(() => ({
          ok: false as const,
          error: parsed.error as string,
          errorType: (parsed.error_type as WasmErrorType) ?? WasmErrorType.Internal,
        })),
        total_duration_ms: 0,
        success_count: 0,
        error_count: validatedEntries.length,
      };
    }

    return parsed as unknown as BatchScanResult;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('[Phishtra] batchScanUrl error:', message);

    return {
      results: validatedEntries.map(() => ({
        ok: false as const,
        error: message,
        errorType: WasmErrorType.Internal,
      })),
      total_duration_ms: 0,
      success_count: 0,
      error_count: validatedEntries.length,
    };
  }
}
