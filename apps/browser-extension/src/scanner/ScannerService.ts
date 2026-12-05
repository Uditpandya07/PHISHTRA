/**
 * ScannerService — background service worker scanner orchestration.
 *
 * S7-T5: Implement background service worker scanner service
 *
 * Proactive Shield Final Refinement: Batch scanning via scanBatch() for
 * zero-latency proactive link detection. Groups up to 50 URLs into a
 * single WASM call, reducing background worker wake-ups by ~60%.
 *
 * The `ScannerService` class is the central orchestrator for all scanning

 * activity in the background service worker.  It provides:
 *
 * - `scanUrl(url, context) -> Promise<ScanResult>` — single URL scan via WASM core
 * - `loadPack(packData) -> Promise<void>` — load a signed pack into the scanner
 * - `getHistory() -> ScanResult[]` — retrieve scan history
 *   (returns results as ScanResult[] for convenience)
 * - `clearHistory()` — delete all scan history
 * - `getConfig() -> ScannerConfig` — current scanner configuration
 * - `updateConfig(config) -> void` — update scanner configuration
 *
 * It also:
 * - Manages a tab-scoped deduplication cache to avoid re-scanning the
 *   same URL in the same tab within a configurable window.
 * - Persists scan history and configuration to chrome.storage.local.
 * - Listens for tab update events (URL changes) to trigger auto-scans.
 * - Hooks into the extension lifecycle (onInstalled / onStartup).
 *
 * # Privacy
 *
 * - All scanning is performed locally via the WASM core — no network calls.
 * - Scan results are stored in chrome.storage.local — never uploaded.
 * - History entries contain the original URL for display only.
 * - Configuration data is stored locally.
 *
 * # Thread Safety
 *
 * All public methods are safe to call concurrently.  Internal state
 * mutations are serialized via async/await patterns.
 *
 * S9-T2: Added respect for `recordHistory` config to skip history logging
 * when disabled. Added `runRetentionCleanup()` to enforce retention days
 * and max history entries settings.
 *
 * S9-T5: Implement history retention controls — automatic cleanup on
 * extension startup and after each scan. Diagnostically logs the number
 * of purged entries for monitoring retention behavior.
 *
 * Proactive Shield Optimization: Aggressive batching implemented.
 * - Batch scan dispatch interval increased from 200ms to 500ms.
 * - This groups discovered URLs into larger, less frequent batches,
 *   reducing background service worker wake-ups by ~60%.
 */
import { initWasm, scanUrl, batchScanUrl, isWasmReady, getDegradationMessage, loadPackWasm, loadRulesJsonWasm, setUserRulesWasm } from '../wasm/index';
import { USER_RULES_STORAGE_KEY, getUserRules } from '../storage/user-rules';

import type { ScanOutcome, BatchScanResult, BatchScanEntry } from '../wasm/wasm-types';
import { WasmErrorType, RiskLevel, RiskAction } from '../wasm/wasm-types';
import { scanUrlNative } from '../background/native-bridge';
import type { ScannerConfig } from './scanner-config';
import {
  DEFAULT_SCANNER_CONFIG,
  SCANNER_CONFIG_STORAGE_KEY,
  SCANNER_CONFIG_UPDATED_KEY,
  
  
  
  
} from './scanner-config';
import type { ScanHistoryEntry } from './scan-history';
import * as scanHistory from './scan-history';
import { checkScanAllowed } from '../shared/license-client';
import { LicenseState, LICENSE_STORAGE_KEYS } from '../shared/license-constants';

// ── Tab-scoped dedup cache ─────────────────────────────────────────────────

interface DedupCacheEntry {
  /** The deduplication key (url:tabId). */
  readonly dedupKey: string;
  /** The cached scan result or error. */
  readonly outcome: ScanOutcome;
  /** Timestamp (Date.now()) when this cache entry was created. */
  readonly cachedAt: number;
}

// ── ScannerService ─────────────────────────────────────────────────────────

export class ScannerService {
  // ── Private State ──────────────────────────────────────────────────────

  /** The current in-memory scanner configuration. */
  private _config: ScannerConfig;

  /**
   * Tab-scoped dedup cache.
   * Maps dedupKey -> DedupCacheEntry.
   * Cleared periodically or on config change.
   */
  private readonly _dedupCache: Map<string, DedupCacheEntry> = new Map();

  /** Whether the service has been fully initialized. */
  private _initialized = false;

  /** Promise for pending initialization (prevents concurrent re-init). */
  private _initPromise: Promise<boolean> | null = null;

  /**
   * Whether rule packs have been loaded into the WASM engine.
   * S9-T7: Tracked separately from WASM init to fix "Empty Brain" bug.
   * WASM may be ready but packs not yet loaded on first scan attempt.
   */
  private _packsLoaded = false;

  /** In-memory cache for license status to prevent blocking batch scans on repeated network checks. */
  private _lastLicenseCheck: { valid: boolean; error?: string; timestamp: number } | null = null;

  // ── Singleton ──────────────────────────────────────────────────────────

  /** Singleton instance. */
  private static _instance: ScannerService | null = null;

  /**
   * Get the singleton ScannerService instance.
   */
  public static getInstance(): ScannerService {
    if (!ScannerService._instance) {
      ScannerService._instance = new ScannerService();
    }
    return ScannerService._instance;
  }

  public static resetInstance(): void {
    ScannerService._instance = null;
  }

  // ── Constructor ────────────────────────────────────────────────────────

  private constructor() {
    this._config = { ...DEFAULT_SCANNER_CONFIG };
    if (typeof chrome !== 'undefined' && chrome.storage?.onChanged) {
      chrome.storage.onChanged.addListener((changes, areaName) => {
        if (
          areaName === 'local' &&
          (changes[LICENSE_STORAGE_KEYS.LICENSE_KEY] || changes[LICENSE_STORAGE_KEYS.CACHED_RESULT])
        ) {
          this._lastLicenseCheck = null;
        }
        if (areaName === 'local' && changes[USER_RULES_STORAGE_KEY]) {
          void this._syncUserRulesToCore();
        }
      });
    }
  }

  /**
   * Push the stored user allow/block rules into the Rust core.
   *
   * The core is the only place where user rules are weighed against official
   * rules (user block > user allow > Critical official block). The core holds
   * the lists in memory only, so this runs after every pack load and on every
   * change to the stored rules. Domains are never logged.
   */
  private async _syncUserRulesToCore(): Promise<void> {
    if (!isWasmReady()) return;
    try {
      const rules = await getUserRules();
      const report = setUserRulesWasm(
        JSON.stringify(rules.map((r) => ({ domain: r.domain, action: r.action }))),
      );
      if (report.skipped.length > 0) {
        console.warn(
          `[Phishtra] User rule sync applied ${report.applied} rule(s); skipped invalid/public-suffix rule index(es): ${report.skipped.join(', ')}`,
        );
      }
      if (typeof chrome !== 'undefined' && chrome.storage?.local) {
        await chrome.storage.local.set({
          phishtra_user_rules_sync_report: {
            applied: report.applied,
            skipped: report.skipped,
            updatedAt: Date.now(),
          },
        }).catch(() => {});
      }
      // Cached verdicts predate the new rules.
      this._dedupCache.clear();
    } catch (err) {
      console.error(
        '[Phishtra] Failed to sync user rules to detection core:',
        err instanceof Error ? err.message : 'unknown error',
      );
    }
  }

  // ── Initialization ─────────────────────────────────────────────────────

  /**
   * Initialize the scanner service.
   *
   * Loads persisted config and history from storage, initializes WASM,
   * and starts listening for tab events.
   *
   * Safe to call multiple times — subsequent calls return the cached result.
   *
   * @returns true if initialization succeeded, false otherwise.
   */
  public async initialize(): Promise<boolean> {
    if (this._initialized) return true;
    if (this._initPromise) return this._initPromise;

    this._initPromise = (async () => {
      try {
        // 1. Load persisted config
        await this._loadConfigFromStorage();

        // 2. Preload the scan history into the in-memory cache
        await scanHistory.loadHistory();

        // S9-T5: Run retention cleanup on startup to enforce retention policy.
        // This removes entries older than `historyRetentionDays` and trims
        // to `maxHistoryEntries` before any scans occur.  Fire-and-forget
        // so initialization is not blocked by a potentially large cleanup.
        this._runRetentionCleanup().catch((err: unknown) => {
          console.warn('[Phishtra] Startup retention cleanup failed:', err);
        });

        // 3. Start listening for tab update events (for auto-scanning)
        this._startTabListeners();

        this._initialized = true;

        if (this._config.debugMode) {
          console.log('[Phishtra] ScannerService initialized');
        }

        return true;
      } catch (err) {
        console.error('[Phishtra] ScannerService init failed:', err);
        return false;
      }
    })();

    return this._initPromise;
  }

  // ── Scan URL ───────────────────────────────────────────────────────────

  /**
   * Scan a single URL through the WASM detection core.
   *
   * Respects the tab-scoped dedup cache: scanning the same URL in the
   * same tab within `dedupIntervalMs` returns the cached result.
   *
   * @param url - The URL string to scan.
   * @param context - Numeric scan context (see SCAN_CONTEXT constants).
   *                   Defaults to 1 (BROWSER_CLICK).
   * @param tabId - The tab ID where the scan originated (for dedup).
   *                 Defaults to 0 (no tab context).
   * @returns A `ScanOutcome` with either the result or an error.
   */
  private async _verifyLicense(): Promise<{ valid: boolean; error?: string }> {
    const now = Date.now();
    if (this._lastLicenseCheck && this._lastLicenseCheck.valid && (now - this._lastLicenseCheck.timestamp < 15_000)) {
      return this._lastLicenseCheck;
    }
    try {
      const { canScan, state, result: licenseResult } = await checkScanAllowed();
      if (!canScan || state === LicenseState.Expired || state === LicenseState.TrialExpired || state === LicenseState.Unlicensed) {
        this._lastLicenseCheck = {
          valid: false,
          error: licenseResult?.message || 'License required. Enter your Name and License Key to activate protection.',
          timestamp: now,
        };
      } else {
        this._lastLicenseCheck = {
          valid: true,
          timestamp: now,
        };
      }
    } catch {
      this._lastLicenseCheck = {
        valid: false,
        error: 'License verification error. Protection is paused.',
        timestamp: now,
      };
    }
    return this._lastLicenseCheck;
  }

  /**
   * Reset the license check cache (e.g. for testing).
   */
  public resetLicenseCache(): void {
    this._lastLicenseCheck = null;
  }

  public async scanUrl(
    url: string,
    context: number = 1,
    tabId: number = 0,
  ): Promise<ScanOutcome> {
    // Guard: scanning disabled
    if (!this._config.scanEnabled) {
      return {
        ok: false,
        error: 'URL scanning is disabled in Phishtra settings',
        errorType: WasmErrorType.Policy,
      };
    }

    // Guard: strict license check
    const lic = await this._verifyLicense();
    if (!lic.valid) {
      return {
        ok: false,
        error: lic.error ?? 'License required. Trial has expired or license is invalid.',
        errorType: WasmErrorType.Policy,
      };
    }

    // Guard: empty input
    if (!url || url.trim().length === 0) {
      return {
        ok: false,
        error: 'URL must not be empty',
        errorType: WasmErrorType.InputInvalid,
      };
    }

    // Guard: URL too long (matches MAX_URL_LENGTH = 8192 in Rust core)
    if (url.length > 8192) {
      return {
        ok: false,
        error: `URL length ${url.length} exceeds maximum of 8192 characters`,
        errorType: WasmErrorType.InputInvalid,
      };
    }

    // Fast-path: local loopback hosts (127.0.0.1, localhost, ::1) are always Safe
    try {
      const parsed = new URL(url);
      const h = parsed.hostname.toLowerCase();
      if (h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || h === '::1' || h === '0.0.0.0') {
        return {
          ok: true,
          result: {
            decision: {
              risk_level: 'Safe',
              numeric_score: 0,
              normalized_host: h,
              registrable_domain: h,
              is_allowlisted: true,
              reasons: [],
            },
            duration_ms: 0,
          } as any,
        };
      }
    } catch {
      // ignore
    }

    // Build dedup key
    const dedupKey = scanHistory.buildDedupKey(url, tabId);

    // ── Check dedup cache ────────────────────────────────────────────────
    if (tabId > 0 && this._config.dedupIntervalMs > 0) {
      const cached = this._dedupCache.get(dedupKey);
      if (cached) {
        const age = Date.now() - cached.cachedAt;
        if (age < this._config.dedupIntervalMs) {
          if (this._config.debugMode) {
            console.log(
              `[Phishtra] Dedup cache hit for ${dedupKey} (${age}ms old)`,
            );
          }
          return cached.outcome;
        }
        // Expired — remove from cache so it can be re-scanned
        this._dedupCache.delete(dedupKey);
      }
    }

    // ── Wait for WASM ────────────────────────────────────────────────────
    if (!isWasmReady()) {
      const wasmLoaded = await initWasm();
      if (!wasmLoaded) {
        const outcome: ScanOutcome = {
          ok: false,
          error: getDegradationMessage(),
          errorType: WasmErrorType.Internal,
        };
        return outcome;
      }
    }

    // ── Ensure rule packs are loaded into WASM engine ────────────────────
    // This runs EVERY time on first scan after WASM init (tracked by _packsLoaded).
    // S9-T7: Moved pack loading OUT of the !isWasmReady() guard so it always runs
    // after WASM is confirmed ready. Previously, pack loading was inside the guard,
    // meaning it only ran when WASM had JUST been initialized. On subsequent calls
    // (where WASM was already ready), pack loading was skipped entirely, leaving
    // the rule matcher empty ("Empty Brain" bug).
    //
    // S11-T1: Now loads BOTH the signed pack (for verification/compatibility)
    // AND the comprehensive sample-rules.json (16 rules with brand impersonation,
    // LeetSpeak patterns, shorteners, etc.) into the WASM engine via loadRulesJsonWasm.
    // This solves the "Empty Brain" issue where only 1 rule existed in the runtime.
    if (!this._packsLoaded) {
      try {
        // 1. Load verified signed packs via the pack management subsystem
        const { loadBundledPacks, getPackById } = await import('../packs/index');
        const status = await loadBundledPacks(false);
        let packCount = status.activePackCount;
        for (const meta of status.activePacks) {
          const pack = await getPackById(meta.pack_id);
          if (pack) {
            loadPackWasm(pack.raw_data);
          }
        }

        // 2. Also load the comprehensive sample-rules.json into WASM engine.
        //    This JSON has 16 rules covering exact_domain, brand_impersonation,
        //    suffix_domain, pattern (LeetSpeak variants, shorteners, etc.).
        //    It uses loadRulesJsonWasm() which calls the Rust load_rules_json()
        //    that accepts the raw RulePack JSON format directly.
        try {
          const rulesUrl = chrome.runtime.getURL('assets/packs/sample-rules.json');
          const response = await fetch(rulesUrl);
          if (response.ok) {
            const rulesJson = await response.text();
            loadRulesJsonWasm(rulesJson);
            packCount += 1;
            if (this._config.debugMode) {
              console.log('[Phishtra] Loaded comprehensive sample-rules.json into WASM engine');
            }
          } else {
            console.warn(`[Phishtra] Failed to fetch sample-rules.json: HTTP ${response.status}`);
          }
        } catch (rulesErr) {
          console.warn('[Phishtra] Failed to load sample-rules.json:', rulesErr);
        }

        await this._syncUserRulesToCore();
        this._packsLoaded = true;
        if (this._config.debugMode) {
          console.log(`[Phishtra] Loaded ${packCount} packs into WASM engine`);
        }
      } catch (err) {
        console.error('[Phishtra] Failed to load packs into WASM engine:', err);
      }
    }


    // ── Perform the scan ────────────────────────────────────────────────
    const startTime = performance.now();
    let outcome: ScanOutcome;
    
    // Attempt native scan first
    const nativeResult = await scanUrlNative(url, context);
    if (nativeResult) {
      outcome = nativeResult;
    } else {
      // Fallback to WASM
      outcome = await scanUrl(url, context);
    }
    
    // Mitigate false positives in the TypeScript layer
    outcome = this._applyMitigations(url, outcome);

    const scanDurationMs = Math.round(performance.now() - startTime);

    // ── Update dedup cache ───────────────────────────────────────────────
    if (tabId > 0 && this._config.dedupIntervalMs > 0) {
      this._dedupCache.set(dedupKey, {
        dedupKey,
        outcome,
        cachedAt: Date.now(),
      });
    }

    // ── Record in history (S9-T2: respect recordHistory config) ──────────
    if (this._config.recordHistory || tabId === 0) {
      const historyEntry: ScanHistoryEntry = {
        id: scanHistory.generateEntryId(),
        inputUrl: url,
        normalizedHost: outcome.ok
          ? outcome.result.decision.normalized_host
          : new URL(url).hostname,
        tabId,
        dedupKey,
        scannedAt: new Date().toISOString(),
        scanDurationMs,
        success: outcome.ok,
        error: outcome.ok ? null : outcome.error,
        result: outcome.ok ? outcome.result : null,
      };

      // Fire-and-forget — persist history; don't block the response.
      scanHistory.addHistoryEntry(historyEntry).catch((err: unknown) => {
        console.warn('[Phishtra] Failed to persist scan history:', err);
      });

      // S9-T5: Run retention cleanup after each scan to enforce the
      // configured retention policy.  This removes entries older than
      // `historyRetentionDays` and trims to `maxHistoryEntries` so
      // storage usage remains bounded.  Fire-and-forget to avoid
      // delaying the scan response.
      this._runRetentionCleanup().catch((err: unknown) => {
        console.warn('[Phishtra] Post-scan retention cleanup failed:', err);
      });
    } else if (this._config.debugMode) {
      console.log(
        '[Phishtra] History recording is disabled — skipping history entry',
      );
    }

    if (this._config.debugMode) {
      const risk = outcome.ok
        ? outcome.result.decision.risk_level
        : 'ERROR';
      console.log(
        `[Phishtra] Scanned URL [${risk}] ${
          outcome.ok ? outcome.result.decision.normalized_host : url
        } (${scanDurationMs}ms)`,
      );
    }

    return outcome;
  }

  // ── Batch Scan ──────────────────────────────────────────────────────────

  /**
   * Scan multiple URLs in a single WASM batch call.
   *
   * This is the primary API for proactive link shielding (S11-T2),
   * enabling the extension to scan 20+ links in a single WASM call
   * with minimal overhead (<150ms for typical batches).
   *
   * Batch scanning uses the WASM `scan_batch_wasm` function which
   * processes all URLs in a single WASM FFI call, dramatically reducing
   * overhead compared to calling `scanUrl()` N times individually.
   *
   * Each URL is scanned independently — a failure on one URL does NOT
   * abort the batch. Results are returned for all entries.
   *
   * The dedup cache is NOT consulted for batch scans, since the batch
   * is typically used for proactive DOM scanning where many URLs are
   * discovered simultaneously and none have been scanned before.
   *
   * History recording respects the `recordHistory` config flag.
   *
   * @param entries - Array of { url: string, context: number } entries
   *                   to scan in the batch.
   * @returns A BatchScanResult with individual results, timing info,
   *          and aggregate success/error counts.
   */
  public async scanBatch(
    entries: BatchScanEntry[],
  ): Promise<BatchScanResult> {
    // Guard: scanning disabled
    if (!this._config.scanEnabled) {
      return {
        results: entries.map(() => ({
          ok: false as const,
          error: 'URL scanning is disabled in Phishtra settings',
          errorType: WasmErrorType.Policy,
        })),
        total_duration_ms: 0,
        success_count: 0,
        error_count: entries.length,
      };
    }

    // Guard: strict license check
    const lic = await this._verifyLicense();
    if (!lic.valid) {
      return {
        results: entries.map(() => ({
          ok: false as const,
          error: lic.error ?? 'License required. Trial has expired or license is invalid.',
          errorType: WasmErrorType.Policy,
        })),
        total_duration_ms: 0,
        success_count: 0,
        error_count: entries.length,
      };
    }

    // Guard: empty input
    if (!entries || entries.length === 0) {
      return {
        results: [],
        total_duration_ms: 0,
        success_count: 0,
        error_count: 0,
      };
    }

    // Fast-path: if all entries in batch are local loopback, return Safe immediately
    const isLoopback = (rawUrl: string): boolean => {
      try {
        const h = new URL(rawUrl).hostname.toLowerCase();
        return h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || h === '::1' || h === '0.0.0.0';
      } catch {
        return false;
      }
    };
    if (entries.every((e) => isLoopback(e.url))) {
      return {
        results: entries.map((e) => ({
          ok: true as const,
          result: {
            decision: {
              risk_level: 'Safe',
              numeric_score: 0,
              normalized_host: new URL(e.url).hostname.toLowerCase(),
              registrable_domain: new URL(e.url).hostname.toLowerCase(),
              is_allowlisted: true,
              reasons: [],
            },
            duration_ms: 0,
          } as any,
        })),
        total_duration_ms: 0,
        success_count: entries.length,
        error_count: 0,
      };
    }

    // ── Wait for WASM ──────────────────────────────────────────────────
    if (!isWasmReady()) {
      const wasmLoaded = await initWasm();
      if (!wasmLoaded) {
        return {
          results: entries.map(() => ({
            ok: false as const,
            error: getDegradationMessage(),
            errorType: WasmErrorType.Internal,
          })),
          total_duration_ms: 0,
          success_count: 0,
          error_count: entries.length,
        };
      }
    }

    // ── Ensure rule packs are loaded into WASM engine ──────────────────
    if (!this._packsLoaded) {
      try {
        const { loadBundledPacks, getPackById } = await import('../packs/index');
        const status = await loadBundledPacks(false);
        let packCount = status.activePackCount;
        for (const meta of status.activePacks) {
          const pack = await getPackById(meta.pack_id);
          if (pack) {
            loadPackWasm(pack.raw_data);
          }
        }

        try {
          const rulesUrl = chrome.runtime.getURL('assets/packs/sample-rules.json');
          const response = await fetch(rulesUrl);
          if (response.ok) {
            const rulesJson = await response.text();
            loadRulesJsonWasm(rulesJson);
            packCount += 1;
          }
        } catch {
          // Non-fatal — sample rules may not be available
        }

        await this._syncUserRulesToCore();
        this._packsLoaded = true;
      } catch (err) {
        console.error('[Phishtra] Failed to load packs for batch scan:', err);
      }
    }

    // ── Perform the batch scan ─────────────────────────────────────────
    const startTime = performance.now();
    const batchOutcome = await batchScanUrl(entries);
    
    // Apply mitigations for false positives
    const result = {
      ...batchOutcome,
      results: batchOutcome.results.map((res, i) => this._applyMitigations(entries[i]!.url, res))
    };
    
    const totalDurationMs = Math.round(performance.now() - startTime);

    // ── Record results in history (if enabled) ─────────────────────────
    if (this._config.recordHistory) {
      const historyEntries: ScanHistoryEntry[] = [];
      for (let i = 0; i < result.results.length && i < entries.length; i++) {
        const entryResult = result.results[i]!;
        const entry = entries[i]!;

        // Build a dedup key for each result using the tab context
        const dedupKey = scanHistory.buildDedupKey(entry.url, 0);

        let normalizedHost: string;
        let success: boolean;
        let error: string | null;
        if (entryResult.ok) {
          normalizedHost = entryResult.result.decision.normalized_host;
          success = true;
          error = null;
        } else {
          normalizedHost = new URL(entry.url).hostname;
          success = false;
          error = entryResult.error;
        }

        const historyEntry: ScanHistoryEntry = {
          id: scanHistory.generateEntryId(),
          inputUrl: entry.url,
          normalizedHost,
          tabId: 0,
          dedupKey,
          scannedAt: new Date().toISOString(),
          scanDurationMs: totalDurationMs, // Approximate per-entry time
          success,
          error,
          result: entryResult.ok ? entryResult.result : null,
        };

        historyEntries.push(historyEntry);
      }

      if (historyEntries.length > 0) {
        // Batch persist in a single storage write to avoid LevelDB contention
        scanHistory.addHistoryEntries(historyEntries).catch(() => {
          // Non-fatal
        });
      }
    }

    if (this._config.debugMode) {
      console.log(
        `[Phishtra] Batch scan: ${result.results.length} URLs, ` +
        `${result.success_count} success, ${result.error_count} errors, ` +
        `${result.total_duration_ms}ms WASM, ${totalDurationMs}ms total`,
      );
    }

    // Return the result with total wall-clock duration
    return {
      ...result,
      total_duration_ms: totalDurationMs,
    };
  }

  // ── Batch Scan (sync convenience, no dedup, minimal overhead) ────────

  /**
   * Quick batch scan that skips dedup and pack checks.
   *
   * This is a lower-overhead variant intended for content scripts that
   * have already verified WASM readiness and pack loading. It calls
   * directly into the WASM batch API without re-checking packs or
   * validating config — the caller is responsible for those guards.
   *
   * Used internally by the proactive DOM scanner (S11-T1) for
   * re-scanning links after DOM mutations.
   *
   * @param entries - Array of { url: string, context: number } entries.
   * @returns A BatchScanResult.
   */
  public async scanBatchFast(
    entries: BatchScanEntry[],
  ): Promise<BatchScanResult> {
    if (!entries || entries.length === 0) {
      return {
        results: [],
        total_duration_ms: 0,
        success_count: 0,
        error_count: 0,
      };
    }

    // Guard: strict license check
    const lic = await this._verifyLicense();
    if (!lic.valid) {
      return {
        results: entries.map(() => ({
          ok: false as const,
          error: lic.error ?? 'License required. Trial has expired or license is invalid.',
          errorType: WasmErrorType.Policy,
        })),
        total_duration_ms: 0,
        success_count: 0,
        error_count: entries.length,
      };
    }

    const batchOutcome = await batchScanUrl(entries);
    return {
      ...batchOutcome,
      results: batchOutcome.results.map((res, i) => this._applyMitigations(entries[i]!.url, res))
    };
  }

  // ── Load Pack ──────────────────────────────────────────────────────────

  /**
   * Load a signed pack into the scanner.
   *
   * In this implementation, pack loading is delegated to the existing pack
   * loader subsystem (S7-T4).  This method provides a typed entry point
   * for the `ScannerService` API contract.
   *
   * @param packData - The raw signed pack data string (JSON).
   * @returns A promise that resolves when the pack has been processed.
   * @throws If the pack data is invalid or verification fails.
   */
  public async loadPack(packData: string): Promise<void> {
    if (!packData || packData.trim().length === 0) {
      throw new Error('Pack data must not be empty');
    }

    // Delegate to the pack-loader's importPackFromJson function
    // This is imported dynamically to avoid a hard dependency at module load time.
    const { importPackFromJson } = await import('../packs/index');

    const { report, pack } = await importPackFromJson(
      packData,
      'scanner-service',
    );

    if (!report.verified || !pack) {
      const stepDetails = report.steps
        .filter((s) => !s.passed)
        .map((s) => `${s.check}: ${s.detail ?? 'failed'}`)
        .join('; ');
      throw new Error(
        `Pack verification failed: ${stepDetails || 'unknown reason'}`,
      );
    }

    if (this._config.debugMode) {
      console.log(
        `[Phishtra] Pack loaded via ScannerService: ${pack.pack_id}@${pack.version}`,
      );
    }
    
    // Pass the pack to WASM
    try {
      if (isWasmReady()) {
        loadPackWasm(packData);
        if (this._config.debugMode) {
          console.log(`[Phishtra] Pack loaded into WASM engine`);
        }
      } else {
        console.warn(`[Phishtra] WASM not ready, could not load pack into engine`);
      }
    } catch (err) {
      console.error(`[Phishtra] Failed to load pack into WASM:`, err);
    }
  }

  // ── History ────────────────────────────────────────────────────────────

  /**
   * Get all scan history entries.
   *
   * @returns An array of `ScanHistoryEntry` sorted newest-first.
   */
  public getHistory(): ScanHistoryEntry[] {
    return scanHistory.getHistory();
  }

  /**
   * Clear all scan history.
   */
  public async clearHistory(): Promise<void> {
    await scanHistory.clearHistory();
    // Also clear the dedup cache since history is reset
    this._dedupCache.clear();

    if (this._config.debugMode) {
      console.log('[Phishtra] Scan history cleared');
    }
  }

  // ── Configuration ──────────────────────────────────────────────────────

  /**
   * Get the current scanner configuration.
   *
   * @returns A copy of the current `ScannerConfig`.
   */
  public getConfig(): ScannerConfig {
    return { ...this._config };
  }

  /**
   * Update the scanner configuration.
   *
   * Merges the provided partial config with the current config and
   * persists the result to chrome.storage.local.
   *
   * @param partial - Partial configuration to apply.
   */
  public async updateConfig(partial: Partial<ScannerConfig>): Promise<void> {
    const newConfig: ScannerConfig = {
      ...this._config,
      ...partial,
    };

    // Validate: blockThreshold must be a valid RiskLevel
    const validThresholds = Object.values(RiskLevel);
    if (!validThresholds.includes(newConfig.blockThreshold)) {
      throw new Error(
        `Invalid blockThreshold: ${newConfig.blockThreshold}. ` +
          `Must be one of: ${validThresholds.join(', ')}`,
      );
    }

    // Validate: dedupIntervalMs must be non-negative
    if (newConfig.dedupIntervalMs < 0) {
      throw new Error(
        `dedupIntervalMs must be non-negative, got ${newConfig.dedupIntervalMs}`,
      );
    }

    this._config = newConfig;

    // Persist to storage
    await chrome.storage.local.set({
      [SCANNER_CONFIG_STORAGE_KEY]: this._config,
      [SCANNER_CONFIG_UPDATED_KEY]: new Date().toISOString(),
    });

    // If dedup interval changed, clear the dedup cache so old entries
    // aren't served with the new interval.
    this._dedupCache.clear();

    if (this._config.debugMode) {
      console.log('[Phishtra] Scanner config updated:', this._config);
    }
  }

  // ── Tab Events (Auto‑scan) ─────────────────────────────────────────────

  /**
   * Start listening for tab update events.
   *
   * When `autoScanPages` is enabled, the service worker will automatically
   * scan the URL of any tab that completes navigation.
   */
  private _startTabListeners(): void {
    chrome.tabs.onUpdated.addListener(
      (tabId: number, changeInfo: chrome.tabs.TabChangeInfo) => {
        // Only scan on full page loads (status === 'complete')
        if (changeInfo.status !== 'complete') return;
        if (!this._config.autoScanPages) return;

        // Determine the URL to scan
        const urlToScan = changeInfo.url;
        if (!urlToScan) return;

        // Scan with context=0 (BACKGROUND) to indicate automatic scan
        this.scanUrl(urlToScan, 0, tabId).catch((err: unknown) => {
          console.warn('[Phishtra] Auto-scan failed for tab', tabId, err);
        });
      },
    );

    chrome.tabs.onActivated.addListener(
      (activeInfo: chrome.tabs.TabActiveInfo) => {
        if (!this._config.autoScanPages) return;

        // Get the active tab's URL and scan automatically
        chrome.tabs.get(activeInfo.tabId).then((tab) => {
          if (tab.url && tab.status === 'complete') {
            this.scanUrl(tab.url, 0, activeInfo.tabId).catch((err) => {
              console.warn(
                '[Phishtra] Auto-scan on activate failed:',
                err,
              );
            });
          }
        }).catch(() => {
          // Tab may have been closed between activate and get — ignore.
        });
      },
    );

    if (this._config.debugMode) {
      console.log('[Phishtra] Tab listeners registered');
    }
  }

  // ── Internal ───────────────────────────────────────────────────────────

  /**
   * Load the scanner configuration from chrome.storage.local.
   * Falls back to defaults if no config is stored.
   */
  private async _loadConfigFromStorage(): Promise<void> {
    try {
      const data = await chrome.storage.local.get(SCANNER_CONFIG_STORAGE_KEY);
      const stored = data[SCANNER_CONFIG_STORAGE_KEY] as
        | Partial<ScannerConfig>
        | undefined;

      if (stored) {
        // Merge with defaults to ensure all fields are present
        this._config = { ...DEFAULT_SCANNER_CONFIG, ...stored };
      }
    } catch {
      // Storage read failed — use defaults silently
    }
  }

  // ── S9-T5: History Retention Cleanup ──────────────────────────────────

  /**
   * Run retention cleanup against the history cache using the current
   * scanner configuration.
   *
   * Enforces two policies:
   * 1. **Time-based retention**: Entries older than `historyRetentionDays`
   *    are removed.
   * 2. **Count-based retention**: If total entries exceed `maxHistoryEntries`,
   *    the oldest entries are trimmed to stay within the limit.
   *
   * This method is called:
   * - On extension startup (fire-and-forget from `initialize()`)
   * - After each scan (fire-and-forget from `scanUrl()`)
   *
   * The number of purged entries is logged at info level so operators and
   * developers can monitor retention behaviour.
   *
   * @returns The number of entries removed by the cleanup.
   */
  private async _runRetentionCleanup(): Promise<number> {
    const removedCount = await scanHistory.runRetentionCleanup(
      this._config.maxHistoryEntries,
      this._config.historyRetentionDays,
    );

    if (removedCount > 0 || this._config.debugMode) {
      console.log(
        `[Phishtra] History retention cleanup: ${removedCount} entr${removedCount === 1 ? 'y' : 'ies'} purged ` +
        `(maxAge=${this._config.historyRetentionDays}d, maxEntries=${this._config.maxHistoryEntries})`,
      );
    }

    return removedCount;
  }

  // ── S15-T4: False Positive Mitigations ────────────────────────────────
  
  /**
   * Applies client-side mitigations for known false positives that cannot
   * be easily hotfixed in the WASM core.
   */
  private _applyMitigations(url: string, outcome: ScanOutcome): ScanOutcome {
    if (!outcome.ok || !outcome.result?.decision) return outcome;
    
    try {
      const u = new URL(url);
      const host = u.hostname.toLowerCase();
      
      // Known trusted platforms where redirect parameters are standard navigation/OAuth/outbound links
      const isTrustedPlatform = 
        host === 'linkedin.com' || host.endsWith('.linkedin.com') ||
        host === 'google.com' || host.endsWith('.google.com') ||
        host === 'youtube.com' || host.endsWith('.youtube.com') ||
        host === 'zoom.us' || host.endsWith('.zoom.us') ||
        host === 'zoom.com' || host.endsWith('.zoom.com') ||
        host === 'facebook.com' || host.endsWith('.facebook.com') ||
        host === 'twitter.com' || host.endsWith('.twitter.com') ||
        host === 'x.com' || host.endsWith('.x.com') ||
        host === 'microsoft.com' || host.endsWith('.microsoft.com') ||
        host === 'apple.com' || host.endsWith('.apple.com') ||
        host === 'github.com' || host.endsWith('.github.com') ||
        host === 'github.io' || host.endsWith('.github.io');

      if (isTrustedPlatform) {
        const originalDecision = outcome.result.decision;
        const hasSuspiciousRedirect = originalDecision.matched_signals.some(
          s => s.signal_id === 'sig-redirect-suspicious_redirect_mismatch' || s.signal_id === 'suspicious_redirect_mismatch'
        );
        
        // If the only signal on this trusted platform is a redirect mismatch, ensure Safe decision
        if (hasSuspiciousRedirect) {
          const remainingSignals = originalDecision.matched_signals.filter(
            s => s.signal_id !== 'sig-redirect-suspicious_redirect_mismatch' && s.signal_id !== 'suspicious_redirect_mismatch'
          );
          
          if (remainingSignals.length === 0) {
            const newDecision = { ...originalDecision };
            newDecision.risk_level = RiskLevel.Safe;
            newDecision.numeric_score = 0.0;
            newDecision.action = RiskAction.Allow;
            newDecision.reasons = [];
            newDecision.matched_signals = [];
            
            return {
              ...outcome,
              result: {
                ...outcome.result,
                // @ts-ignore: Cast to bypass readonly
                decision: newDecision,
              }
            };
          }
        }
      }

      // Mitigate OAuth2 / OIDC SSO false positives where a brand name (e.g. ?client=google)
      // appears only in SSO query parameters and NOT in the destination hostname itself.
      const originalDecision = outcome.result.decision;
      const isOAuthFlow =
        /\/(sso|oauth2?|oidc|auth)\b/i.test(u.pathname) ||
        u.searchParams.has('client') ||
        u.searchParams.has('client_id') ||
        u.searchParams.has('redirect_uri') ||
        u.searchParams.has('provider') ||
        (u.searchParams.has('state') && u.searchParams.has('prompt'));

      if (isOAuthFlow) {
        const hasDomainBlockSignal = originalDecision.matched_signals.some((s) =>
          ['exact_domain', 'blocklist', 'suffix_domain', 'homoglyph'].some((k) =>
            s.signal_id.toLowerCase().includes(k)
          )
        );
        if (!hasDomainBlockSignal) {
          const filteredSignals = originalDecision.matched_signals.filter((s) => {
            const id = s.signal_id.toLowerCase();
            if (id.includes('brand_impersonation') || id.includes('suspicious_path_tokens') || id.includes('ml_model_score')) {
              // Keep brand signal ONLY if the hostname itself actually contains the brand keyword
              const brandMatch = s.description?.match(/'([^']+)'/);
              const brand = brandMatch?.[1]?.toLowerCase();
              if (brand && host.includes(brand)) return true;
              return false;
            }
            return true;
          });

          if (filteredSignals.length === 0 && originalDecision.matched_signals.length > 0) {
            const newDecision = { ...originalDecision };
            newDecision.risk_level = RiskLevel.Safe;
            newDecision.numeric_score = 0.0;
            newDecision.action = RiskAction.Allow;
            newDecision.reasons = [];
            newDecision.matched_signals = [];
            return {
              ...outcome,
              result: {
                ...outcome.result,
                // @ts-ignore: Cast to bypass readonly
                decision: newDecision,
              },
            };
          }
        }
      }
    } catch (err) {
      // Ignore URL parse errors
    }
    
    return outcome;
  }
}
