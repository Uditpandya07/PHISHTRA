/**
 * Unit tests for scan-history module.
 *
 * S7-T5: Implement background service worker scanner service
 *
 * Covers:
 * - Entry ID generation (UUID format)
 * - Dedup key construction
 * - Loading history from chrome.storage.local
 * - Adding entries (persistence + cache)
 * - History trimming (MAX_HISTORY_ENTRIES)
 * - Clearing history
 * - Entry validation (guard against malformed entries)
 * - Edge cases: empty storage, corrupted data
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  loadHistory,
  getHistory,
  addHistoryEntry,
  clearHistory,
  buildDedupKey,
  generateEntryId,
  MAX_HISTORY_ENTRIES,
} from '../scanner/scan-history';
import type { ScanHistoryEntry } from '../scanner/scan-history';

// ── Helpers ────────────────────────────────────────────────────────────────

/** Create a minimal valid scan history entry for testing. */
function createTestEntry(overrides: Partial<ScanHistoryEntry> = {}): ScanHistoryEntry {
  return {
    id: generateEntryId(),
    inputUrl: 'https://example.com/page',
    normalizedHost: 'example.com',
    tabId: 42,
    dedupKey: 'https://example.com/page:42',
    scannedAt: new Date().toISOString(),
    scanDurationMs: 100,
    success: true,
    error: null,
    result: null,
    ...overrides,
  };
}

/** Reset all state between tests. */
async function resetHistory(): Promise<void> {
  await clearHistory();
  vi.clearAllMocks();
}

// The test setup stubs chrome globally on the window object.
declare const chrome: {
  storage: {
    local: {
      get: ReturnType<typeof vi.fn>;
      set: ReturnType<typeof vi.fn>;
      remove: ReturnType<typeof vi.fn>;
    };
  };
};

// ── Suite ──────────────────────────────────────────────────────────────────

describe('scan-history', () => {
  beforeEach(async () => {
    await resetHistory();
  });

  afterEach(async () => {
    await resetHistory();
  });

  // ── generateEntryId ──────────────────────────────────────────────────

  describe('generateEntryId()', () => {
    it('should produce a string of non-zero length', () => {
      const id = generateEntryId();
      expect(typeof id).toBe('string');
      expect(id.length).toBeGreaterThan(0);
    });

    it('should produce unique values on successive calls', () => {
      const a = generateEntryId();
      const b = generateEntryId();
      expect(a).not.toBe(b);
    });

    it('should produce a UUID-v4-like format', () => {
      const id = generateEntryId();
      // UUID v4 pattern: 8-4-4-4-12 hex digits
      expect(id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
      );
    });
  });

  // ── buildDedupKey ────────────────────────────────────────────────────

  describe('buildDedupKey()', () => {
    it('should combine url and tabId with a colon separator', () => {
      const key = buildDedupKey('https://example.com', 42);
      expect(key).toBe('https://example.com:42');
    });

    it('should handle tabId of 0', () => {
      const key = buildDedupKey('https://example.com', 0);
      expect(key).toBe('https://example.com:0');
    });

    it('should work with empty url string', () => {
      const key = buildDedupKey('', 1);
      expect(key).toBe(':1');
    });
  });

  // ── loadHistory ──────────────────────────────────────────────────────

  describe('loadHistory()', () => {
    it('should start with empty cache after loading empty storage', async () => {
      // The default mock returns {}
      await loadHistory();
      expect(getHistory()).toEqual([]);
    });

    it('should load persisted entries from storage', async () => {
      const entry = createTestEntry({ id: 'test-id-1' });
      const chromeGet = chrome.storage.local.get as ReturnType<typeof vi.fn>;
      chromeGet.mockResolvedValueOnce({
        phishguard_scan_history: [entry],
      });

      await loadHistory();
      const history = getHistory();
      expect(history.length).toBe(1);
// @ts-ignore
      expect(history[0].id).toBe('test-id-1');
    });

    it('should filter out malformed entries during load', async () => {
      const validEntry = createTestEntry({ id: 'valid-1' });
      const malformedEntry = { not: 'a valid entry' };
      const chromeGet = chrome.storage.local.get as ReturnType<typeof vi.fn>;
      chromeGet.mockResolvedValueOnce({
        phishguard_scan_history: [validEntry, malformedEntry],
      });

      await loadHistory();
      const history = getHistory();
      expect(history.length).toBe(1);
// @ts-ignore
      expect(history[0].id).toBe('valid-1');
    });

    it('should sort loaded entries newest-first', async () => {
      const older = createTestEntry({
        id: 'older',
        scannedAt: '2020-01-01T00:00:00.000Z',
      });
      const newer = createTestEntry({
        id: 'newer',
        scannedAt: '2023-01-01T00:00:00.000Z',
      });
      const chromeGet = chrome.storage.local.get as ReturnType<typeof vi.fn>;
      chromeGet.mockResolvedValueOnce({
        phishguard_scan_history: [older, newer],
      });

      await loadHistory();
      const history = getHistory();
// @ts-ignore
      expect(history[0].id).toBe('newer');
// @ts-ignore
      expect(history[1].id).toBe('older');
    });
  });

  // ── addHistoryEntry ──────────────────────────────────────────────────

  describe('addHistoryEntry()', () => {
    it('should add entry to the history cache', async () => {
      const entry = createTestEntry();
      await addHistoryEntry(entry);
      const history = getHistory();
      expect(history.length).toBe(1);
// @ts-ignore
      expect(history[0].id).toBe(entry.id);
    });

    it('should persist to chrome.storage.local', async () => {
      const entry = createTestEntry();
      await addHistoryEntry(entry);

      expect(chrome.storage.local.set).toHaveBeenCalledWith(
        expect.objectContaining({
          phishguard_scan_history: expect.arrayContaining([
            expect.objectContaining({ id: entry.id }),
          ]),
        }),
      );
    });

    it('should retain newest-first ordering', async () => {
      const oldEntry = createTestEntry({
        id: 'old',
        scannedAt: '2020-06-15T12:00:00.000Z',
      });
      const newEntry = createTestEntry({
        id: 'new',
        scannedAt: '2023-12-01T08:30:00.000Z',
      });

      await addHistoryEntry(oldEntry);
      await addHistoryEntry(newEntry);

      const history = getHistory();
// @ts-ignore
      expect(history[0].id).toBe('new');
// @ts-ignore
      expect(history[1].id).toBe('old');
    });

    it('should silently discard invalid entries', async () => {
      const invalidEntry = { id: '' } as unknown as ScanHistoryEntry;
      const addSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      await addHistoryEntry(invalidEntry);
      expect(getHistory().length).toBe(0);
      expect(addSpy).toHaveBeenCalled();

      addSpy.mockRestore();
    });

    it('should trim history when exceeding MAX_HISTORY_ENTRIES', async () => {
      // Add MAX_HISTORY_ENTRIES + 10 entries
      const entries: ScanHistoryEntry[] = [];
      for (let i = 0; i < MAX_HISTORY_ENTRIES + 10; i++) {
        entries.push(
          createTestEntry({
            id: `entry-${i}`,
            scannedAt: new Date(2023, 0, 1, 0, 0, i).toISOString(),
          }),
        );
      }

      // Add them in order
      for (const entry of entries) {
        await addHistoryEntry(entry);
      }

      const history = getHistory();
      expect(history.length).toBe(MAX_HISTORY_ENTRIES);

      // The 10 oldest entries should have been trimmed
      const ids = history.map((e) => e.id);
      expect(ids).not.toContain('entry-0');
      expect(ids).not.toContain('entry-9');
      // The newer entries should still be present
      expect(ids).toContain(`entry-${MAX_HISTORY_ENTRIES + 9}`);
    });
  });

  // ── clearHistory ─────────────────────────────────────────────────────

  describe('clearHistory()', () => {
    it('should remove all entries from the cache', async () => {
      await addHistoryEntry(createTestEntry());
      await addHistoryEntry(createTestEntry());
      expect(getHistory().length).toBe(2);

      await clearHistory();
      expect(getHistory().length).toBe(0);
    });

    it('should remove the storage key from chrome.storage.local', async () => {
      await clearHistory();

      expect(chrome.storage.local.remove).toHaveBeenCalledWith(
        'phishguard_scan_history',
      );
    });

    it('should be safe to call on an already empty history', async () => {
      await clearHistory();
      expect(getHistory().length).toBe(0);
    });
  });
});
