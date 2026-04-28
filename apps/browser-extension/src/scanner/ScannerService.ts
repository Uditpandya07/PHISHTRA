/**
 * ScannerService — background service worker scanner orchestration.
 *
 * S7-T5: Implement background service worker scanner service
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
 */
import { initWasm, scanUrl, isWasmReady, getDegradationMessage } from '../wasm/index';
import type { ScanOutcome } from '../wasm/wasm-types';
import { WasmErrorType, RiskLevel } from '../wasm/wasm-types';
import type { ScannerConfig } from './scanner-config';
import { DEFAULT_SCANNER_CONFIG, SCANNER_CONFIG_STORAGE_KEY, SCANNER_CONFIG_UPDATED_KEY } from './scanner-config';
import type { ScanHistoryEntry } from './scan-history';
import * as scanHistory from './scan-history';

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

  /**
   * Reset the singleton instance (for testing only).
   */
  public static resetInstance(): void {
    ScannerService._instance = null;
  }

  // ── Constructor ────────────────────────────────────────────────────────

  private constructor() {
    this._config = { ...DEFAULT_SCANNER_CONFIG };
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

        // 3. Start listening for tab update events (for auto-scanning)
        this._startTabListeners();

        this._initialized = true;

        if (this._config.debugMode) {
          console.log('[PhishGuard] ScannerService initialized');
        }

        return true;
      } catch (err) {
        console.error('[PhishGuard] ScannerService init failed:', err);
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
  public async scanUrl(
    url: string,
    context: number = 1,
    tabId: number = 0,
  ): Promise<ScanOutcome> {
    // Guard: scanning disabled
    if (!this._config.scanEnabled) {
      return {
        ok: false,
        error: 'URL scanning is disabled in PhishGuard settings',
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
              `[PhishGuard] Dedup cache hit for ${dedupKey} (${age}ms old)`,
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

    // ── Perform the scan ────────────────────────────────────────────────
    const startTime = performance.now();
    const outcome = await scanUrl(url, context);
    const scanDurationMs = Math.round(performance.now() - startTime);

    // ── Update dedup cache ───────────────────────────────────────────────
    if (tabId > 0 && this._config.dedupIntervalMs > 0) {
      this._dedupCache.set(dedupKey, {
        dedupKey,
        outcome,
        cachedAt: Date.now(),
      });
    }

    // ── Record in history ────────────────────────────────────────────────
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
      console.warn('[PhishGuard] Failed to persist scan history:', err);
    });

    if (this._config.debugMode) {
      const risk = outcome.ok
        ? outcome.result.decision.risk_level
        : 'ERROR';
      console.log(
        `[PhishGuard] Scanned URL [${risk}] ${
          outcome.ok ? outcome.result.decision.normalized_host : url
        } (${scanDurationMs}ms)`,
      );
    }

    return outcome;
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
        `[PhishGuard] Pack loaded via ScannerService: ${pack.pack_id}@${pack.version}`,
      );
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
      console.log('[PhishGuard] Scan history cleared');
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
      console.log('[PhishGuard] Scanner config updated:', this._config);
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
          console.warn('[PhishGuard] Auto-scan failed for tab', tabId, err);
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
                '[PhishGuard] Auto-scan on activate failed:',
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
      console.log('[PhishGuard] Tab listeners registered');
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
}
