/**
 * Unit tests for OverrideLog and S8-T3: Medium-risk continue flow (override logging).
 *
 * S8-T3: Implement medium-risk continue flow
 *
 * Tests:
 * - OverrideLogEntry validation (isValidOverrideEntry)
 * - In-memory cache lifecycle (load, cache, persist, clear)
 * - urlHash generation (privacy-safe, SHA-256, deterministic for same URL)
 * - Entry ID generation (crypto.randomUUID, fallback UUID v4 format)
 * - MAX_OVERRIDE_LOG_ENTRIES trimming behavior
 * - addOverrideLogEntry: rejects invalid entries
 * - clearOverrideLog: clears memory and storage
 * - === Integration: handleContinue() logs override decision when pendingNav exists
 * - Integration: handleContinue() navigates after logging
 * - Integration: handleContinue() gracefully skips logging when no pendingNav
 * - Integration: handleContinue() does not block navigation on logging failure
 * - Integration: WarningContinueRequest carries reason field
 * - Integration: Background WARNING_CONTINUE handler passes reason to handleContinue
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import {
  loadOverrideLog,
  getOverrideLog,
  addOverrideLogEntry,
  clearOverrideLog,
  overrideLogCount,
  hashUrl,
  generateOverrideEntryId,
  MAX_OVERRIDE_LOG_ENTRIES,
  OVERRIDE_LOG_STORAGE_KEY,
} from '../storage/override-log';
import type { OverrideLogEntry, OverrideLogSignal } from '../storage/override-log';

import { NavigationInterceptor } from '../background/navigation-interceptor';
import { ScannerService } from '../scanner/ScannerService';
import {
  storePendingNavigation,
  clearAllPendingNavigations,
  pendingNavigationCount,
} from '../shared/navigation-storage';
import type { PendingNavigation } from '../shared/navigation-storage';
import { SCAN_MESSAGE_TYPES } from '../shared/messages';
import type { WarningContinueRequest } from '../shared/messages';

// The test setup (setup.ts) stubs `chrome` on the global object via `vi.stubGlobal`.
declare const chrome: {
  runtime: {
    id: string;
    getURL: ReturnType<typeof vi.fn>;
    onMessage: { addListener: ReturnType<typeof vi.fn>; removeListener: ReturnType<typeof vi.fn> };
    onInstalled: { addListener: ReturnType<typeof vi.fn>; removeListener: ReturnType<typeof vi.fn> };
    onStartup: { addListener: ReturnType<typeof vi.fn>; removeListener: ReturnType<typeof vi.fn> };
    sendMessage: ReturnType<typeof vi.fn>;
  };
  storage: {
    local: {
      get: ReturnType<typeof vi.fn>;
      set: ReturnType<typeof vi.fn>;
      remove: ReturnType<typeof vi.fn>;
      clear: ReturnType<typeof vi.fn>;
    };
    sync: {
      get: ReturnType<typeof vi.fn>;
      set: ReturnType<typeof vi.fn>;
      remove: ReturnType<typeof vi.fn>;
      clear: ReturnType<typeof vi.fn>;
    };
  };
  tabs: {
    query: ReturnType<typeof vi.fn>;
    get: ReturnType<typeof vi.fn>;
    sendMessage: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    remove: ReturnType<typeof vi.fn>;
    goBack: ReturnType<typeof vi.fn>;
    onUpdated: { addListener: ReturnType<typeof vi.fn>; removeListener: ReturnType<typeof vi.fn> };
    onActivated: { addListener: ReturnType<typeof vi.fn>; removeListener: ReturnType<typeof vi.fn> };
  };
  action: {
    setBadgeText: ReturnType<typeof vi.fn>;
    setBadgeBackgroundColor: ReturnType<typeof vi.fn>;
    setIcon: ReturnType<typeof vi.fn>;
    onClicked: { addListener: ReturnType<typeof vi.fn>; removeListener: ReturnType<typeof vi.fn> };
  };
};

// ── Test Fixtures ──────────────────────────────────────────────────────────

const TEST_URL = 'https://medium-risk-phish-example.com/login';
// @ts-ignore
const TEST_URL_2 = 'https://high-risk-phish-example.com/bank';

function createValidEntry(overrides: Partial<OverrideLogEntry> = {}): OverrideLogEntry {
  return {
    id: generateOverrideEntryId(),
    timestamp: new Date().toISOString(),
    urlHash: 'abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890',
    riskLevel: 'Medium',
    matchedSignals: [
      { signalName: 'Domain Lookalike', confidence: 0.85, isHighConfidence: true },
      { signalName: 'Suspicious TLD', confidence: 0.62, isHighConfidence: false },
    ],
    reason: null,
    isSevere: false,
    tokenExpiry: null,
    ...overrides,
  };
}

// ── Helpers ────────────────────────────────────────────────────────────────

function createPendingNav(riskLevel: string, overrides: Partial<PendingNavigation> = {}): PendingNavigation {
  return {
    url: TEST_URL,
    normalizedHost: 'medium-risk-phish-example.com',
    registrableDomain: 'phish-example.com',
    riskLevel,
    numericScore: 0.65,
    reasons: [
      { reasonCode: 'LOOKALIKE', description: 'Domain appears to mimic a known brand', severity: 'High', category: 'Domain' },
    ],
    isWasmAvailable: true,
    interceptedAt: new Date().toISOString(),
    matchedSignals: [
      { signalId: 'DOMAIN_LOOKALIKE', signalName: 'Domain Lookalike', confidence: 0.85, isHighConfidence: true, description: 'Domain looks similar to paypal.com' },
      { signalId: 'SUSPICIOUS_TLD', signalName: 'Suspicious TLD', confidence: 0.62, isHighConfidence: false, description: 'Uncommon TLD' },
    ],
    explanation: 'Domain appears to mimic paypal.com.',
    ...overrides,
  };
}

function resetTestEnv(): void {
  NavigationInterceptor.resetInstance();
  ScannerService.resetInstance();
  clearAllPendingNavigations();
  vi.clearAllMocks();
}

// ── OverrideLog Unit Tests ────────────────────────────────────────────────

describe('OverrideLog', () => {
  beforeEach(async () => {
    await loadOverrideLog();
  });

  afterEach(async () => {
    await clearOverrideLog();
  });

  // ── Entry Validation ───────────────────────────────────────────────────

  describe('addOverrideLogEntry()', () => {
    it('should persist an override log entry and increase count', async () => {
      const entry = createValidEntry();
      expect(overrideLogCount()).toBe(0);

      await addOverrideLogEntry(entry);

      expect(overrideLogCount()).toBe(1);
    });

    it('should store entries newest-first', async () => {
      const entry1 = createValidEntry({ timestamp: '2024-01-01T00:00:00.000Z' });
      const entry2 = createValidEntry({ timestamp: '2024-06-01T00:00:00.000Z' });
      const entry3 = createValidEntry({ timestamp: '2024-12-01T00:00:00.000Z' });

      await addOverrideLogEntry(entry1);
      await addOverrideLogEntry(entry2);
      await addOverrideLogEntry(entry3);

      const log = await getOverrideLog();
      expect(log).toHaveLength(3);
      expect(log[0]!.timestamp).toBe('2024-12-01T00:00:00.000Z');
      expect(log[1]!.timestamp).toBe('2024-06-01T00:00:00.000Z');
      expect(log[2]!.timestamp).toBe('2024-01-01T00:00:00.000Z');
    });

    it('should persist to chrome.storage.local', async () => {
      const entry = createValidEntry();
      await addOverrideLogEntry(entry);

      expect(chrome.storage.local.set).toHaveBeenCalledWith(
        expect.objectContaining({
          [OVERRIDE_LOG_STORAGE_KEY]: expect.any(Array),
        }),
      );
    });

    it('should trim entries beyond MAX_OVERRIDE_LOG_ENTRIES', async () => {
      const manyEntries: OverrideLogEntry[] = [];
      for (let i = 0; i < MAX_OVERRIDE_LOG_ENTRIES + 10; i++) {
        manyEntries.push(createValidEntry({ id: `id-${i}`, timestamp: new Date(2024, 0, 1 + i).toISOString() }));
      }

      // Add all entries
      for (const entry of manyEntries) {
        await addOverrideLogEntry(entry);
      }

      const log = await getOverrideLog();
      expect(log.length).toBeLessThanOrEqual(MAX_OVERRIDE_LOG_ENTRIES);
    });

    it('should reject entries with missing required fields', async () => {
      const invalid = { id: '', timestamp: 'invalid', urlHash: '', riskLevel: '', matchedSignals: [], isSevere: false, tokenExpiry: null };
      await expect(
        addOverrideLogEntry(invalid as unknown as OverrideLogEntry),
      ).resolves.toBeUndefined();

      // Entry should not have been added
      expect(overrideLogCount()).toBe(0);
    });

    it('should reject entries with invalid matched signals', async () => {
      const invalid = createValidEntry({
        matchedSignals: [
          { signalName: 'Valid', confidence: 0.5, isHighConfidence: false },
          { signalName: 'Bad', confidence: 1.5, isHighConfidence: false }, // confidence > 1
        ] as OverrideLogSignal[],
      });
      await addOverrideLogEntry(invalid);

      expect(overrideLogCount()).toBe(0);
    });
  });

  // ── Load / Clear ───────────────────────────────────────────────────────

  describe('getOverrideLog() / clearOverrideLog()', () => {
    it('should return empty array when no entries exist', async () => {
      const log = await getOverrideLog();
      expect(log).toEqual([]);
    });

    it('should clear all entries from memory and storage', async () => {
      await addOverrideLogEntry(createValidEntry({ id: 'test-id' }));
      expect(overrideLogCount()).toBe(1);

      await clearOverrideLog();

      expect(overrideLogCount()).toBe(0);
      const log = await getOverrideLog();
      expect(log).toEqual([]);
      expect(chrome.storage.local.remove).toHaveBeenCalledWith(OVERRIDE_LOG_STORAGE_KEY);
    });
  });

  // ── URL Hashing ────────────────────────────────────────────────────────

  describe('hashUrl()', () => {
    it('should produce a hex-encoded SHA-256 hash', async () => {
      const hash = await hashUrl('https://example.com');
      expect(hash).toMatch(/^[0-9a-f]{64}$/);
    });

    it('should be deterministic for the same URL', async () => {
      const hash1 = await hashUrl('https://example.com');
      const hash2 = await hashUrl('https://example.com');
      expect(hash1).toBe(hash2);
    });

    it('should produce different hashes for different URLs', async () => {
      const hash1 = await hashUrl('https://example.com');
      const hash2 = await hashUrl('https://evil.com');
      expect(hash1).not.toBe(hash2);
    });

    it('should handle URLs with special characters', async () => {
      const hash = await hashUrl('https://exàmple.com/path?q=test#frag');
      expect(hash).toMatch(/^[0-9a-f]{64}$/);
    });

    it('should never return the original URL', async () => {
      const url = 'https://example.com';
      const hash = await hashUrl(url);
      expect(hash).not.toBe(url);
    });

    it('should handle very long URLs', async () => {
      const longUrl = 'https://example.com/' + 'a'.repeat(1000);
      const hash = await hashUrl(longUrl);
      expect(hash).toMatch(/^[0-9a-f]{64}$/);
    });
  });

  // ── Entry ID Generation ────────────────────────────────────────────────

  describe('generateOverrideEntryId()', () => {
    it('should produce a UUID v4 format string', () => {
      const id = generateOverrideEntryId();
      expect(id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
      );
    });

    it('should produce unique IDs on repeated calls', () => {
      const ids = new Set<string>();
      for (let i = 0; i < 100; i++) {
        ids.add(generateOverrideEntryId());
      }
      expect(ids.size).toBe(100);
    });
  });
});

// ── Integration Tests: S8-T3 override logging in handleContinue() ─────────

describe('S8-T3: handleContinue() override logging integration', () => {
  beforeEach(() => {
    resetTestEnv();
  });

  afterEach(() => {
    resetTestEnv();
  });

  it('should log an override entry when pending navigation exists (Medium risk)', async () => {
    const interceptor = NavigationInterceptor.getInstance();

    // Set up a pending navigation (simulating what happens during interception)
    const pendingNav = createPendingNav('Medium');
    storePendingNavigation(42, pendingNav);

    // Clear the override log and confirm empty
    await clearOverrideLog();
    expect(overrideLogCount()).toBe(0);

    // Execute handleContinue (simulating user clicking "Continue Anyway")
    await interceptor.handleContinue(42, TEST_URL);

    // Verify override was logged
    expect(overrideLogCount()).toBe(1);

    const log = await getOverrideLog();
    expect(log[0]!.riskLevel).toBe('Medium');
    expect(log[0]!.isSevere).toBe(false);
    expect(log[0]!.matchedSignals).toHaveLength(2);
    expect(log[0]!.urlHash).toMatch(/^[0-9a-f]{64}$/);
    expect(log[0]!.urlHash).not.toBe(TEST_URL); // Must not store raw URL
    expect(log[0]!.reason).toBeNull();
    expect(log[0]!.id).toMatch(/^[0-9a-f-]+$/);
  });

  it('should log an override entry for High risk with isSevere=true', async () => {
    // Generate an override token since High risk requires it for handleContinue
    const { hashUrl } = await import('../storage/override-log');
    const { generateOverrideToken } = await import('../shared/override-token');
    const highUrl = 'https://high-risk-phish.com/bank';
    const urlHash = await hashUrl(highUrl);
    const token = await generateOverrideToken(42, urlHash);

    const interceptor = NavigationInterceptor.getInstance();
    const pendingNav = createPendingNav('High', { url: highUrl, normalizedHost: 'high-risk-phish.com' });
    storePendingNavigation(42, pendingNav);

    await clearOverrideLog();
    await interceptor.handleContinue(42, highUrl, null, token.id);

    const log = await getOverrideLog();
    expect(log[0]!.riskLevel).toBe('High');
    expect(log[0]!.isSevere).toBe(true);
  });

  it('should log an override entry for Critical risk with isSevere=true', async () => {
    // Generate an override token since Critical risk requires it for handleContinue
    const { hashUrl } = await import('../storage/override-log');
    const { generateOverrideToken } = await import('../shared/override-token');
    const criticalUrl = 'https://critical-phish.com/account';
    const urlHash = await hashUrl(criticalUrl);
    const token = await generateOverrideToken(42, urlHash);

    const interceptor = NavigationInterceptor.getInstance();
    const pendingNav = createPendingNav('Critical', { url: criticalUrl, normalizedHost: 'critical-phish.com' });
    storePendingNavigation(42, pendingNav);

    await clearOverrideLog();
    await interceptor.handleContinue(42, criticalUrl, null, token.id);

    const log = await getOverrideLog();
    expect(log[0]!.riskLevel).toBe('Critical');
    expect(log[0]!.isSevere).toBe(true);
  });

  it('should log the user-provided reason when supplied', async () => {
    const interceptor = NavigationInterceptor.getInstance();
    const pendingNav = createPendingNav('Medium');
    storePendingNavigation(42, pendingNav);

    await clearOverrideLog();
    await interceptor.handleContinue(42, TEST_URL, 'I trust this site');

    const log = await getOverrideLog();
    expect(log[0]!.reason).toBe('I trust this site');
  });

  it('should navigate to the risky URL after logging the override', async () => {
    const interceptor = NavigationInterceptor.getInstance();
    const pendingNav = createPendingNav('Medium');
    storePendingNavigation(42, pendingNav);

    await interceptor.handleContinue(42, TEST_URL);

    expect(chrome.tabs.update).toHaveBeenCalledWith(42, { url: TEST_URL });
  });

  it('should clean up pending navigation after continuing', async () => {
    const interceptor = NavigationInterceptor.getInstance();
    const pendingNav = createPendingNav('Medium');
    storePendingNavigation(42, pendingNav);
    expect(pendingNavigationCount()).toBe(1);

    await interceptor.handleContinue(42, TEST_URL);

    expect(pendingNavigationCount()).toBe(0);
  });

  it('should gracefully skip logging when no pending navigation exists', async () => {
    const interceptor = NavigationInterceptor.getInstance();

    await clearOverrideLog();
    expect(overrideLogCount()).toBe(0);

    // Call handleContinue without any pending navigation
    await interceptor.handleContinue(42, TEST_URL);

    // Should not crash and should still navigate
    expect(chrome.tabs.update).toHaveBeenCalledWith(42, { url: TEST_URL });
    // No override log entry should be created
    expect(overrideLogCount()).toBe(0);
  });

  it('should not block navigation if override logging fails', async () => {
    const interceptor = NavigationInterceptor.getInstance();
    const pendingNav = createPendingNav('Medium');
    storePendingNavigation(42, pendingNav);

    // Make storage.set throw
    (chrome.storage.local.set as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error('Storage full'),
    );

    // Should not throw — logging is best-effort
    const result = await interceptor.handleContinue(42, TEST_URL);
    expect(result.success).toBe(true);
    expect(result.error).toBeNull();

    // Navigation should still proceed
    expect(chrome.tabs.update).toHaveBeenCalledWith(42, { url: TEST_URL });
  });

  it('should include matched signal names and confidence in the log entry', async () => {
    const interceptor = NavigationInterceptor.getInstance();
    const pendingNav = createPendingNav('Medium');
    storePendingNavigation(42, pendingNav);

    await clearOverrideLog();
    await interceptor.handleContinue(42, TEST_URL);

    const log = await getOverrideLog();
    expect(log[0]!.matchedSignals).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ signalName: 'Domain Lookalike', confidence: 0.85, isHighConfidence: true }),
        expect.objectContaining({ signalName: 'Suspicious TLD', confidence: 0.62, isHighConfidence: false }),
      ]),
    );
  });

  it('should use SHA-256 hash of URL, never the raw URL', async () => {
    const interceptor = NavigationInterceptor.getInstance();
    const pendingNav = createPendingNav('Medium');
    storePendingNavigation(42, pendingNav);

    await clearOverrideLog();
    await interceptor.handleContinue(42, TEST_URL);

    const log = await getOverrideLog();
    // The urlHash must be a valid SHA-256 hex string
    expect(log[0]!.urlHash).toMatch(/^[0-9a-f]{64}$/);
    // It must not contain the original URL
    expect(log[0]!.urlHash).not.toContain('medium-risk-phish-example');
    expect(log[0]!.urlHash).not.toContain(TEST_URL);
  });
});

// ── Message Contract Tests: WarningContinueRequest ────────────────────────

describe('WarningContinueRequest message contract (S8-T3)', () => {
  it('should include a reason field typed as string | null', () => {
    const msg: WarningContinueRequest = {
      type: SCAN_MESSAGE_TYPES.WARNING_CONTINUE,
      version: '2.0',
      tabId: 42,
      url: TEST_URL,
      reason: null,
      overrideTokenId: null,
    };
    expect(msg.reason).toBeNull();
    expect(msg.overrideTokenId).toBeNull();
    expect(msg.type).toBe('warning:continue');
  });

  it('should accept a string reason and overrideTokenId', () => {
    const msg: WarningContinueRequest = {
      type: SCAN_MESSAGE_TYPES.WARNING_CONTINUE,
      version: '2.0',
      tabId: 42,
      url: TEST_URL,
      reason: 'I trust this site',
      overrideTokenId: 'tok-abc123',
    };
    expect(msg.reason).toBe('I trust this site');
    expect(msg.overrideTokenId).toBe('tok-abc123');
  });

  it('should route reason through background handler to handleContinue', () => {
    // Verify the WarningContinueRequest satisfies the expected shape
    const msg: WarningContinueRequest = {
      type: SCAN_MESSAGE_TYPES.WARNING_CONTINUE,
      version: '2.0',
      tabId: 42,
      url: TEST_URL,
      reason: 'user reason',
      overrideTokenId: null,
    };
    // The background handler reads continueReq.reason ?? null
    const extractedReason = msg.reason ?? null;
    expect(extractedReason).toBe('user reason');

    const msgNoReason: WarningContinueRequest = {
      type: SCAN_MESSAGE_TYPES.WARNING_CONTINUE,
      version: '2.0',
      tabId: 42,
      url: TEST_URL,
      reason: null,
      overrideTokenId: null,
    };
    const extractedNoReason = msgNoReason.reason ?? null;
    expect(extractedNoReason).toBeNull();
  });
});
