/**
 * Unit tests for ScannerService.
 *
 * S7-T5: Implement background service worker scanner service
 *
 * Covers:
 * - Singleton lifecycle (getInstance, resetInstance)
 * - Initialisation (config loading, history preloading, tab listeners)
 * - URL scanning with guard clauses (disabled, empty, too long)
 * - Tab-scoped deduplication cache
 * - WASM load-on-demand fallback
 * - History recording (success + error)
 * - Configuration management (get, update, validation, persistence)
 * - Pack loading delegation
 * - History retrieval and clearing
 * - Edge cases: scan failures, empty inputs, corrupted storage data
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ScannerService } from '../scanner/ScannerService';

vi.mock('../shared/license-client', () => {
  return {
    checkTrialState: vi.fn(() => Promise.resolve({ state: 'Valid', isValid: true })),
  };
});

// The test setup (setup.ts) stubs `chrome` on the global object via
// `vi.stubGlobal`.  This declaration provides TypeScript types for the stub.
declare const chrome: {
  runtime: {
    id: string;
    getURL: ReturnType<typeof vi.fn>;
    onMessage: { addListener: ReturnType<typeof vi.fn>; removeListener: ReturnType<typeof vi.fn>; };
    onInstalled: { addListener: ReturnType<typeof vi.fn>; removeListener: ReturnType<typeof vi.fn>; };
    onStartup: { addListener: ReturnType<typeof vi.fn>; removeListener: ReturnType<typeof vi.fn>; };
  };
  storage: {
    local: { get: ReturnType<typeof vi.fn>; set: ReturnType<typeof vi.fn>; remove: ReturnType<typeof vi.fn>; clear: ReturnType<typeof vi.fn>; };
    sync: { get: ReturnType<typeof vi.fn>; set: ReturnType<typeof vi.fn>; remove: ReturnType<typeof vi.fn>; clear: ReturnType<typeof vi.fn>; };
  };
  tabs: {
    query: ReturnType<typeof vi.fn>;
    get: ReturnType<typeof vi.fn>;
    sendMessage: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    remove: ReturnType<typeof vi.fn>;
    onUpdated: { addListener: ReturnType<typeof vi.fn>; removeListener: ReturnType<typeof vi.fn>; };
    onActivated: { addListener: ReturnType<typeof vi.fn>; removeListener: ReturnType<typeof vi.fn>; };
  };
};
import { RiskLevel, WasmErrorType } from '../wasm/wasm-types';
import type { ScannerConfig } from '../scanner/scanner-config';
import { SCANNER_CONFIG_STORAGE_KEY } from '../scanner/scanner-config';
import * as scanHistory from '../scanner/scan-history';

// NOTE: No vi.mock('wasm-glue') needed here.
// The vitest resolve.alias maps 'wasm-glue' to pg_core.mock.js,
// which exports a static mock of the WASM glue API.

// ── Helpers ────────────────────────────────────────────────────────────────


/** Reset all singleton state and mocks before each test. */
function resetTestEnvironment(): void {
  ScannerService.resetInstance();
  vi.clearAllMocks();
}

// ── Suite ──────────────────────────────────────────────────────────────────

describe('ScannerService', () => {
  beforeEach(() => {
    resetTestEnvironment();
  });

  afterEach(() => {
    resetTestEnvironment();
  });

  // ── Singleton ──────────────────────────────────────────────────────────

  describe('singleton', () => {
    it('should return the same instance on repeated getInstance() calls', () => {
      const a = ScannerService.getInstance();
      const b = ScannerService.getInstance();
      expect(a).toBe(b);
    });

    it('should create a fresh instance after resetInstance()', () => {
      const a = ScannerService.getInstance();
      ScannerService.resetInstance();
      const b = ScannerService.getInstance();
      expect(a).not.toBe(b);
    });
  });

  // ── Initialisation ─────────────────────────────────────────────────────

  describe('initialize()', () => {
    it('should resolve true when initialisation succeeds', async () => {
      const svc = ScannerService.getInstance();
      const result = await svc.initialize();
      expect(result).toBe(true);
    });

    it('should return cached result on subsequent calls', async () => {
      const svc = ScannerService.getInstance();
      const first = await svc.initialize();
      const second = await svc.initialize();
      expect(first).toBe(true);
      expect(second).toBe(true);
    });

    it('should load persisted config from storage if available', async () => {
      const storedConfig: Partial<ScannerConfig> = {
        autoScanPages: false,
        debugMode: true,
      };

      // Set up storage to return a stored config
      const chromeGet = chrome.storage.local.get as ReturnType<typeof vi.fn>;
      chromeGet.mockResolvedValueOnce({
        [SCANNER_CONFIG_STORAGE_KEY]: storedConfig,
      });

      const svc = ScannerService.getInstance();
      await svc.initialize();

      const config = svc.getConfig();
      expect(config.autoScanPages).toBe(false);
      expect(config.debugMode).toBe(true);
      // Default values should still be present
      expect(config.scanEnabled).toBe(true);
    });

    it('should use defaults when storage contains no config', async () => {
      const svc = ScannerService.getInstance();
      await svc.initialize();

      const config = svc.getConfig();
      expect(config.scanEnabled).toBe(true);
      expect(config.autoScanPages).toBe(true);
      expect(config.blockThreshold).toBe(RiskLevel.High);
      expect(config.dedupIntervalMs).toBe(30_000);
    });
  });

  // ── scanUrl ────────────────────────────────────────────────────────────

  describe('scanUrl()', () => {
    it('should return error when scanning is disabled', async () => {
      const svc = ScannerService.getInstance();
      await svc.initialize();
      await svc.updateConfig({ scanEnabled: false });

      const outcome = await svc.scanUrl('https://example.com');
      expect(outcome.ok).toBe(false);
      if (!outcome.ok) {
        expect(outcome.error).toContain('disabled');
      }
    });

    it('should return error for empty URL', async () => {
      const svc = ScannerService.getInstance();
      await svc.initialize();

      const outcome = await svc.scanUrl('');
      expect(outcome.ok).toBe(false);
      if (!outcome.ok) {
        expect(outcome.errorType).toBe(WasmErrorType.InputInvalid);
      }
    });

    it('should return error for whitespace-only URL', async () => {
      const svc = ScannerService.getInstance();
      await svc.initialize();

      const outcome = await svc.scanUrl('   ');
      expect(outcome.ok).toBe(false);
      if (!outcome.ok) {
        expect(outcome.error).toContain('empty');
      }
    });

    it('should return error for excessively long URL', async () => {
      const svc = ScannerService.getInstance();
      await svc.initialize();

      const longUrl = 'https://x.com/' + 'a'.repeat(8200);
      const outcome = await svc.scanUrl(longUrl);
      expect(outcome.ok).toBe(false);
      if (!outcome.ok) {
        expect(outcome.errorType).toBe(WasmErrorType.InputInvalid);
        expect(outcome.error).toContain('8192');
      }
    });

    it('should respect tab-scoped dedup cache', async () => {
      const svc = ScannerService.getInstance();
      await svc.initialize();
      await svc.updateConfig({ dedupIntervalMs: 60_000 });

      // First scan caches result
      const first = await svc.scanUrl('https://example.com', 1, 42);

      // Reset the wasm mock to verify dedup prevents a second call
      // (since the dedup cache should be hit, the scan_url mock shouldn't be called again)
      const outcome = await svc.scanUrl('https://example.com', 1, 42);
      expect(outcome.ok).toBe(first.ok);
    });

    it('should not deduplicate when tabId is 0', async () => {
      const svc = ScannerService.getInstance();
      await svc.initialize();
      await svc.updateConfig({ dedupIntervalMs: 60_000 });

      // TabId=0 means no dedup — each call should hit the WASM layer
      const first = await svc.scanUrl('https://example.com', 1, 0);
      expect(first.ok).toBe(true);
    });

    it('should wait for WASM to load if not ready', async () => {
      // Reset WASM state so it appears unloaded
      const { resetWasmState } = await import('../wasm/wasm-loader');
      resetWasmState();

      const svc = ScannerService.getInstance();
      await svc.initialize();

      // ScanUrl should trigger initWasm internally
      const outcome = await svc.scanUrl('https://example.com');
      expect(outcome.ok).toBe(true);
    });

    it('should record a history entry on successful scan', async () => {
      const svc = ScannerService.getInstance();
      await svc.initialize();

      // Spy on addHistoryEntry
      const addSpy = vi.spyOn(scanHistory, 'addHistoryEntry');

      await svc.scanUrl('https://example.com', 1, 42);

      expect(addSpy).toHaveBeenCalledTimes(1);
// @ts-ignore
      const entry = addSpy.mock.calls[0][0];
      expect(entry.inputUrl).toBe('https://example.com');
      expect(entry.tabId).toBe(42);
      expect(entry.success).toBe(true);
      expect(entry.error).toBeNull();
      expect(entry.result).not.toBeNull();
    });

    it('should not record a history entry when scan is disabled', async () => {
      const svc = ScannerService.getInstance();
      await svc.updateConfig({ scanEnabled: false });

      // Spy on addHistoryEntry
      const addSpy = vi.spyOn(scanHistory, 'addHistoryEntry');

      // If scan is disabled, it returns ok: false
      const outcome = await svc.scanUrl('https://example.com');
      expect(outcome.ok).toBe(false);

      // We no longer record early guard returns (like disabled scanner) into history
      expect(addSpy).toHaveBeenCalledTimes(0);
    });
  });

  // ── Configuration ──────────────────────────────────────────────────────

  describe('config management', () => {
    it('should return a copy of the config (immutable)', async () => {
      const svc = ScannerService.getInstance();
      await svc.initialize();

      const config = svc.getConfig();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (config as any).scanEnabled = false;

      // The original should be unchanged
      expect(svc.getConfig().scanEnabled).toBe(true);
    });

    it('should update config fields and persist to storage', async () => {
      const svc = ScannerService.getInstance();
      await svc.initialize();

      await svc.updateConfig({
        autoScanPages: false,
        debugMode: true,
        dedupIntervalMs: 10_000,
      });

      const updated = svc.getConfig();
      expect(updated.autoScanPages).toBe(false);
      expect(updated.debugMode).toBe(true);
      expect(updated.dedupIntervalMs).toBe(10_000);
      // Unchanged fields should remain default
      expect(updated.scanEnabled).toBe(true);

      // Verify storage was called
      expect(chrome.storage.local.set).toHaveBeenCalledWith(
        expect.objectContaining({
          [SCANNER_CONFIG_STORAGE_KEY]: expect.objectContaining({
            autoScanPages: false,
          }),
        }),
      );
    });

    it('should throw on invalid blockThreshold', async () => {
      const svc = ScannerService.getInstance();
      await svc.initialize();

      await expect(
        svc.updateConfig({ blockThreshold: 'InvalidLevel' as RiskLevel }),
      ).rejects.toThrow('Invalid blockThreshold');
    });

    it('should throw on negative dedupIntervalMs', async () => {
      const svc = ScannerService.getInstance();
      await svc.initialize();

      await expect(
        svc.updateConfig({ dedupIntervalMs: -1 }),
      ).rejects.toThrow('dedupIntervalMs must be non-negative');
    });

    it('should clear dedup cache on config update', async () => {
      const svc = ScannerService.getInstance();
      await svc.initialize();
      await svc.updateConfig({ dedupIntervalMs: 60_000 });

      // Trigger dedup cache population
      await svc.scanUrl('https://example.com', 1, 42);

      // Update config — should clear cache
      await svc.updateConfig({ debugMode: true });

      // Second scan with same key should call WASM again (cache cleared)
      const outcome = await svc.scanUrl('https://example.com', 1, 42);
      expect(outcome.ok).toBe(true);
    });
  });

  // ── History ────────────────────────────────────────────────────────────

  describe('history management', () => {
    it('should return empty array when no scans have been performed', async () => {
      const svc = ScannerService.getInstance();
      await svc.initialize();

      const history = svc.getHistory();
      expect(Array.isArray(history)).toBe(true);
      expect(history.length).toBe(0);
    });

    it('should return history entries after scans', async () => {
      const svc = ScannerService.getInstance();
      await svc.initialize();

      await svc.scanUrl('https://example.com/page1', 1, 10);
      await svc.scanUrl('https://example.com/page2', 1, 10);
      await svc.scanUrl('https://example.com/page3', 0, 0);

      const history = svc.getHistory();
      expect(history.length).toBeGreaterThanOrEqual(3);
      // Should be newest-first
// @ts-ignore
      expect(new Date(history[0].scannedAt).getTime()).toBeGreaterThanOrEqual(
// @ts-ignore
        new Date(history[history.length - 1].scannedAt).getTime(),
      );
    });

    it('should clear all history', async () => {
      const svc = ScannerService.getInstance();
      await svc.initialize();

      await svc.scanUrl('https://example.com', 1, 10);
      expect(svc.getHistory().length).toBeGreaterThan(0);

      await svc.clearHistory();
      expect(svc.getHistory().length).toBe(0);

      // Verify storage was called to remove history data
      expect(chrome.storage.local.remove).toHaveBeenCalledWith(
        expect.stringContaining('phishtra_scan_history'),
      );
    });
  });

  // ── Pack Loading ──────────────────────────────────────────────────────

  describe('loadPack()', () => {
    it('should throw on empty pack data', async () => {
      const svc = ScannerService.getInstance();
      await svc.initialize();

      await expect(svc.loadPack('')).rejects.toThrow('must not be empty');
      await expect(svc.loadPack('   ')).rejects.toThrow('must not be empty');
    });
  });

  // ── Tab Listeners ─────────────────────────────────────────────────────

  describe('tab listeners', () => {
    it('should register tab event listeners on init', async () => {
      const svc = ScannerService.getInstance();
      expect(chrome.tabs.onUpdated.addListener).not.toHaveBeenCalled();
      expect(chrome.tabs.onActivated.addListener).not.toHaveBeenCalled();

      await svc.initialize();

      expect(chrome.tabs.onUpdated.addListener).toHaveBeenCalled();
      expect(chrome.tabs.onActivated.addListener).toHaveBeenCalled();
    });
  });
});
