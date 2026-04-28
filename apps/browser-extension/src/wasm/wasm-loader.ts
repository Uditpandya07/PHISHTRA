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
} from './wasm-types';
import { WasmModuleStatus, WasmErrorType } from './wasm-types';

// ── Constants ───────────────────────────────────────────────────────────────

/** Path to the WASM binary relative to the extension's dist/ directory. */
const WASM_BINARY_PATH = 'wasm/pg_core_bg.wasm';

/** Path to the wasm-bindgen JS glue module relative to the extension's dist/. */
const WASM_GLUE_PATH = 'wasm/pg_core.js';

/** How long to wait for WASM initialisation before timing out (ms). */
const WASM_INIT_TIMEOUT_MS = 15_000;

/** Storage key for persisting the WASM module state version. */
const WASM_VERSION_STORAGE_KEY = 'phishguard_wasm_version';

// ── Module State ────────────────────────────────────────────────────────────

interface WasmModuleExports {
  /** Initialize the panic hook for better debug messages. */
  init_panic_hook: () => void;
  /** Initialize the scanner singleton. Returns null on success, error string on failure. */
  init_scanner: () => string | null;
  /** Scan a URL. Takes (input: string, context: number) and returns a JSON string. */
  scan_url: (input: string, context: number) => string;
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
 * Attempts to dynamically import the wasm-bindgen JS glue module.
 * This module is bundled with the extension and loaded from the extension's
 * `wasm/` directory at runtime.
 *
 * The glue module exports an `init` function and the WASM functions.
 */
async function tryLoadGlueModule(): Promise<{
  default: (module_or_path?: unknown) => Promise<unknown>;
  scan_url?: (input: string, context: number) => string;
  pg_version?: () => string;
  init_panic_hook?: () => void;
  init_scanner?: () => unknown;
} | null> {
  try {
    // The glue module path relative to the background service worker script
    const glueUrl = chrome.runtime.getURL(WASM_GLUE_PATH);
    const glueModule = await import(/* @vite-ignore */ glueUrl);
    return glueModule as unknown as {
      default: (module_or_path?: unknown) => Promise<unknown>;
      scan_url?: (input: string, context: number) => string;
      pg_version?: () => string;
      init_panic_hook?: () => void;
      init_scanner?: () => unknown;
    };
  } catch (err) {
    console.warn(
      '[PhishGuard] WASM glue module not available at',
      WASM_GLUE_PATH,
      err instanceof Error ? err.message : String(err),
    );
    return null;
  }
}

/**
 * Fallback: Load the WASM binary directly via fetch + instantiate,
 * bypassing the wasm-bindgen glue module. This is used when the glue
 * module cannot be loaded (e.g., during testing or if the glue module
 * is not bundled).
 */
async function tryLoadWasmDirect(): Promise<WasmModuleExports | null> {
  try {
    const wasmUrl = chrome.runtime.getURL(WASM_BINARY_PATH);
    const response = await fetch(wasmUrl);

    if (!response.ok) {
      throw new Error(
        `Failed to fetch WASM binary: HTTP ${response.status} ${response.statusText}`,
      );
    }

    const wasmBytes = await response.arrayBuffer();
    const wasmModule = await WebAssembly.instantiate(wasmBytes, {
      // wasm-bindgen expects certain imports from the environment
      // If the glue module is missing, we may not have the correct imports
      // This fallback is best-effort
    });

    const instance = wasmModule.instance;
    const exports = instance.exports as Record<string, unknown>;

    // Check if the expected exports exist
    const scanUrlFn = exports.scan_url as
      | ((input: number, context: number) => number)
      | undefined;
    const pgVersionFn = exports.pg_version as (() => number) | undefined;
    const memory = exports.memory as WebAssembly.Memory | undefined;

    if (!scanUrlFn || !pgVersionFn || !memory) {
      throw new Error(
        'WASM binary does not expose expected exports (scan_url, pg_version, memory). ' +
          'The binary may need the wasm-bindgen JS glue module to function correctly.',
      );
    }

    // When loading directly (without wasm-bindgen glue), we need to handle
    // string passing manually. Since this is complex and fragile, we prefer
    // the glue module path. For now, this fallback reports the limitation.
    throw new Error(
      'Direct WASM loading requires the wasm-bindgen JS glue module for ' +
        'string marshalling. Ensure pg_core.js is available in the wasm/ directory.',
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn('[PhishGuard] Direct WASM load failed:', message);
    return null;
  }
}

/**
 * Extract the WASM exports from a successfully loaded glue module.
 * The glue module's `default()` init function resolves to the module instance,
 * and the top-level exports are the WASM functions.
 */
function extractExports(
  glueModule: NonNullable<Awaited<ReturnType<typeof tryLoadGlueModule>>>,
): WasmModuleExports | null {
  const scanUrlFn = glueModule.scan_url;
  const pgVersionFn = glueModule.pg_version;
  const initPanicHookFn = glueModule.init_panic_hook;
  const initScannerFn = glueModule.init_scanner;
  // Use default function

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

      // Step 2: Try loading the wasm-bindgen glue module
      const glueModule = await tryLoadGlueModule();

      if (!glueModule) {
        // Step 3: Fallback — try direct WASM load
        const directExports = await tryLoadWasmDirect();
        if (!directExports) {
          throw new Error(
            'WASM core could not be loaded. Ensure pg_core.js and pg_core_bg.wasm ' +
              'are present in the wasm/ directory of the extension package.',
          );
        }
        _moduleExports = directExports;
      } else {
        // Step 4: Run the wasm-bindgen init function (default export)
        // This function fetches and instantiates the WASM binary
        try {
          await glueModule.default();
        } catch (initErr) {
          throw new Error(
            `WASM glue module init failed: ${initErr instanceof Error ? initErr.message : String(initErr)}`,
          );
        }

        // Step 5: Extract the WASM exports
        const exports = extractExports(glueModule);
        if (!exports) {
          throw new Error(
            'WASM module loaded but does not expose required functions ' +
              '(scan_url, pg_version). Check the WASM build configuration.',
          );
        }
        _moduleExports = exports;
      }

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
        `[PhishGuard] WASM core v${_moduleVersion} loaded in ${elapsed}ms`,
      );

      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error('[PhishGuard] WASM load failed:', message);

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
    console.error('[PhishGuard] scanUrl error:', message);

    return {
      ok: false,
      error: message,
      errorType: WasmErrorType.Internal,
    };
  }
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
    return 'PhishGuard scanner is starting up. Scans are temporarily unavailable.';
  }

  if (_moduleStatus === WasmModuleStatus.Failed && _moduleError) {
    if (_moduleError.includes('not available')) {
      return 'PhishGuard scanner module is not available. URL protection is inactive.';
    }
    if (_moduleError.includes('fetch') || _moduleError.includes('network')) {
      return 'PhishGuard scanner could not load its detection module. ' +
        'Please ensure the extension is properly installed.';
    }
    return `PhishGuard scanner encountered an error: ${_moduleError}`;
  }

  return 'PhishGuard scanner is not initialised. URL protection is inactive.';
}
