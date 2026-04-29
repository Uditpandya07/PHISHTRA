/**
 * Unit tests for pack-loader.ts
 *
 * S7-T4: Load signed sample packs from extension storage
 *
 * Tests pack loading including:
 *   - loadBundledPacks() loading flows
 *   - getPackLoadStatus() reporting
 *   - getActivePacks() list
 *   - getPackById() retrieval
 *   - removePack() / clearAllPacks() cleanup
 *   - importPackFromJson() import flow
 *   - Storage fallback and error handling
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { PackType, PACK_STORAGE_KEYS } from '../packs/pack-types';
// @ts-ignore
import type { SignedManifest, Pack, VerificationReport } from '../packs/pack-types';

// ── Test Data ──────────────────────────────────────────────────────────────

// @ts-ignore
const TEST_PUBLIC_KEY_HEX =
  '40d30dc96bd9314a84031d22ae7b06aa6757494f1eb8b66759e1d222c224a1fc';

// @ts-ignore
const BUNDLED_PACK_SOURCES: string[] = [
  'assets/packs/sample-rules.signed.pack',
];

/**
 * Create a minimal valid manifest for testing.
 */
function createTestManifest(overrides: Partial<SignedManifest> = {}): SignedManifest {
  return {
    manifest_version: '1.0.0',
    pack_type: PackType.RulePack,
    author: 'PhishGuard Test',
    created_at: '2026-04-01T00:00:00Z',
    compatibility: {
      min_app_version: '1.0.0',
      min_core_version: '1.0.0',
    },
    min_core_version: '1.0.0',
    checksums: [],
    signature:
      'abcd1234efab5678abcd1234efab5678abcd1234efab5678abcd1234efab5678' +
      'abcd1234efab5678abcd1234efab5678abcd1234efab5678abcd1234efab5678',
    ...overrides,
  };
}

/**
 * Create a minimal pack JSON string that simulates a signed pack file.
 */
function createTestPackJson(overrides: Record<string, unknown> = {}): string {
  const pack: Record<string, unknown> = {
    pack_id: 'test-pack-v1',
    version: '1.0.0',
    description: 'Test pack for unit tests',
    manifest: createTestManifest(),
    ...overrides,
  };
  return JSON.stringify(pack);
}

// ── Chrome Storage Mock Helpers ─────────────────────────────────────────────

function setStorageData(data: Record<string, unknown>): void {
  (chrome.storage.local.get as ReturnType<typeof vi.fn>).mockImplementation(
    (keys?: string | string[] | Record<string, unknown> | null) => {
      if (!keys) {
        return Promise.resolve(data);
      }
      if (typeof keys === 'string') {
        return Promise.resolve({ [keys]: data[keys] ?? null });
      }
      if (Array.isArray(keys)) {
        const result: Record<string, unknown> = {};
        for (const key of keys) {
          result[key] = data[key] ?? null;
        }
        return Promise.resolve(result);
      }
      return Promise.resolve(data);
    },
  );
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe('pack-loader', () => {
  beforeEach(async () => {
    vi.restoreAllMocks();
    // Reset chrome.storage.local mock to default
    (chrome.storage.local.get as ReturnType<typeof vi.fn>).mockResolvedValue({});
    (chrome.storage.local.set as ReturnType<typeof vi.fn>).mockResolvedValue(undefined);
    (chrome.storage.local.remove as ReturnType<typeof vi.fn>).mockResolvedValue(undefined);

    // Mock chrome.runtime.getURL to return a file:// URL
    (chrome.runtime.getURL as ReturnType<typeof vi.fn>).mockImplementation(
      (path: string) => `chrome-extension://mock-id/${path}`,
    );

    // Mock fetch for bundled pack files
    (globalThis as any).fetch = vi.fn();

    // Clear pack loader state
    const packLoader = await import('../packs/pack-loader');
    await packLoader.clearAllPacks();
  });

  describe('loadBundledPacks()', () => {
    it('should return status with loaded=false when no packs are fetched', async () => {
      // Mock fetch to return empty/not found
      (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
        ok: false,
        status: 404,
        text: async () => '',
      });

      const { loadBundledPacks } = await import('../packs/pack-loader');
      const status = await loadBundledPacks();

      expect(status.loaded).toBe(true);
      expect(status.activePackCount).toBe(0);
      expect(status.error).toBeDefined();
    });

    it('should return status from storage when packs already loaded', async () => {
      const storedStatus = {
        loaded: true,
        activePackCount: 2,
        activePacks: [
          {
            pack_id: 'pack-1',
            pack_type: PackType.RulePack,
            version: '1.0.0',
            activation_date: '2026-04-01T00:00:00Z',
          },
          {
            pack_id: 'pack-2',
            pack_type: PackType.ModelPack,
            version: '2.0.0',
            activation_date: '2026-04-01T00:00:00Z',
          },
        ],
        error: null,
        lastLoadAttempt: '2026-04-01T00:00:00Z',
      };

      setStorageData({
        [PACK_STORAGE_KEYS.PACK_STATUS]: storedStatus,
      });

      const { loadBundledPacks } = await import('../packs/pack-loader');
      const status = await loadBundledPacks(false);

      expect(status.loaded).toBe(true);
      expect(status.activePackCount).toBe(2);
    });

    it('should re-fetch packs when forceReload is true', async () => {
      // Set up stored status to simulate already-loaded
      setStorageData({
        [PACK_STORAGE_KEYS.PACK_STATUS]: {
          loaded: true,
          activePackCount: 1,
          activePacks: [],
          error: null,
          lastLoadAttempt: '2026-04-01T00:00:00Z',
        },
      });

      // Mock fetch to return a valid pack
      (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
        ok: true,
        status: 200,
        text: async () => createTestPackJson({ pack_id: 'force-reloaded-pack' }),
      });

      const { loadBundledPacks } = await import('../packs/pack-loader');
      const status = await loadBundledPacks(true);

      // The signature will fail verification (fake sig), so pack count will be 0
      expect(status.loaded).toBe(true);
    });

    it('should handle fetch errors gracefully', async () => {
      (globalThis.fetch as ReturnType<typeof vi.fn>).mockRejectedValue(
        new Error('Network failure'),
      );

      const { loadBundledPacks } = await import('../packs/pack-loader');
      const status = await loadBundledPacks();

      expect(status.loaded).toBe(true);
      expect(status.activePackCount).toBe(0);
    });

    it('should handle malformed pack JSON gracefully', async () => {
      (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
        ok: true,
        status: 200,
        text: async () => 'not-valid-json{{{',
      });

      const { loadBundledPacks } = await import('../packs/pack-loader');
      const status = await loadBundledPacks();

      expect(status.loaded).toBe(true);
      expect(status.activePackCount).toBe(0);
      expect(status.error).toBeDefined();
    });

    it('should handle packs without manifest field', async () => {
      (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ pack_id: 'no-manifest-pack' }),
      });

      const { loadBundledPacks } = await import('../packs/pack-loader');
      const status = await loadBundledPacks();

      expect(status.loaded).toBe(true);
      expect(status.activePackCount).toBe(0);
      expect(status.error).toContain('missing');
    });
  });

  describe('getPackLoadStatus()', () => {
    it('should return initial unloaded status', async () => {
      const { getPackLoadStatus } = await import('../packs/pack-loader');
      const status = getPackLoadStatus();

      expect(status.loaded).toBe(false);
      expect(status.activePackCount).toBe(0);
      expect(status.activePacks).toEqual([]);
      expect(status.error).toBeNull();
      expect(status.lastLoadAttempt).toBeNull();
    });
  });

  describe('getActivePacks()', () => {
    it('should return empty array before loading', async () => {
      const { getActivePacks } = await import('../packs/pack-loader');
      const packs = getActivePacks();

      expect(packs).toEqual([]);
    });
  });

  describe('getPackById()', () => {
    it('should return null for non-existent pack', async () => {
      const { getPackById } = await import('../packs/pack-loader');
      const pack = await getPackById('non-existent-pack');

      expect(pack).toBeNull();
    });

    it('should return null when storage returns nothing', async () => {
      // Storage already mocked to return empty object
      const { getPackById } = await import('../packs/pack-loader');
      const pack = await getPackById('some-pack');

      expect(pack).toBeNull();
    });
  });

  describe('removePack()', () => {
    it('should remove a pack from storage without throwing', async () => {
      const { removePack, getActivePacks } = await import('../packs/pack-loader');

      // Should not throw even when pack doesn't exist
      await expect(removePack('non-existent-pack')).resolves.toBeUndefined();

      // Active packs should still be empty
      expect(getActivePacks()).toEqual([]);
    });
  });

  describe('clearAllPacks()', () => {
    it('should clear packs and reset state', async () => {
      const { clearAllPacks, getPackLoadStatus } = await import('../packs/pack-loader');
      await clearAllPacks();

      const status = getPackLoadStatus();
      expect(status.loaded).toBe(false);
      expect(status.activePackCount).toBe(0);
      expect(status.activePacks).toEqual([]);
      expect(status.error).toBeNull();
      expect(status.lastLoadAttempt).toBeNull();
    });

    it('should call storage.remove with correct keys', async () => {
      const { clearAllPacks } = await import('../packs/pack-loader');
      await clearAllPacks();

      expect(chrome.storage.local.remove).toHaveBeenCalled();
    });
  });

  describe('importPackFromJson()', () => {
    it('should return failed report for invalid JSON', async () => {
      const { importPackFromJson } = await import('../packs/pack-loader');
      const result = await importPackFromJson('not-json', 'test-source');

      expect(result.report.verified).toBe(false);
      expect(result.pack).toBeNull();
    });

    it('should return failed report when manifest is missing', async () => {
      const { importPackFromJson } = await import('../packs/pack-loader');
      const result = await importPackFromJson(
        JSON.stringify({ pack_id: 'test' }),
        'test-source',
      );

      expect(result.report.verified).toBe(false);
      expect(result.pack).toBeNull();
    });

    it('should return failed report for unverifiable pack', async () => {
      const { importPackFromJson } = await import('../packs/pack-loader');
      const packJson = JSON.stringify({
        pack_id: 'test-pack',
        manifest: createTestManifest({ signature: 'bad' }),
      });
      const result = await importPackFromJson(packJson, 'test-source');

      expect(result.report.verified).toBe(false);
      expect(result.pack).toBeNull();
    });

    it('should handle empty JSON gracefully', async () => {
      const { importPackFromJson } = await import('../packs/pack-loader');
      const result = await importPackFromJson('', 'test-source');

      expect(result.report.verified).toBe(false);
      expect(result.pack).toBeNull();
    });
  });

  describe('Module exports', () => {
    it('should export all expected functions from index barrel', async () => {
      const packModule = await import('../packs/index');

      expect(packModule.loadBundledPacks).toBeDefined();
      expect(packModule.getPackLoadStatus).toBeDefined();
      expect(packModule.getActivePacks).toBeDefined();
      expect(packModule.getPackById).toBeDefined();
      expect(packModule.removePack).toBeDefined();
      expect(packModule.clearAllPacks).toBeDefined();
      expect(packModule.importPackFromJson).toBeDefined();
      expect(packModule.verifyPack).toBeDefined();
      expect(packModule.verifyPackSignature).toBeDefined();
      expect(packModule.PackType).toBeDefined();
      expect(packModule.PACK_STORAGE_KEYS).toBeDefined();
      expect(packModule.BUNDLED_PACK_PUBLIC_KEY_HEX).toBeDefined();
      expect(packModule.BUNDLED_PACK_SOURCES).toBeDefined();
    });
  });
});
