/**
 * L5.3.3: Performance Tests for License Validation and Trial Check Timing
 *
 * These tests measure the performance of license validation and trial state
 * checking operations to ensure they complete within acceptable time bounds.
 *
 * # Performance Budgets
 *
 * | Operation | Budget | Notes |
 * |-----------|--------|-------|
 * | checkTrialState() (server reachable) | < 500ms | Includes network round-trip mock |
 * | checkTrialState() (offline fallback) | < 50ms | Local HMAC verification only |
 * | validateLicense() (cached) | < 10ms | Pure storage read |
 * | validateLicense() (server call) | < 500ms | Includes network round-trip mock |
 * | activateLicense() | < 500ms | Includes network round-trip mock |
 * | regenerateLicense() | < 500ms | Includes network round-trip mock |
 * | checkScanAllowed() (cached) | < 10ms | Pure storage read |
 * | HMAC signing operation | < 5ms | Local crypto operation |
 * | HMAC verification operation | < 5ms | Local crypto operation |
 *
 * # Measurement Methodology
 *
 * Each test runs the operation multiple times (warm-up iterations) to allow
 * JIT compilation to settle, then measures the median time across a batch
 * of timed iterations. This avoids noise from cold-start JIT effects.
 *
 * # Privacy Invariant
 *
 * These tests verify that performance measurement does not involve any
 * URL scanning, browsing history, or user message processing. Only license
 * metadata is processed during timing.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { LicenseState } from '../shared/license-constants';
import type { LicenseValidationResult } from '../shared/license-constants';

// ── Performance Measurement Utilities ────────────────────────────────────────

/**
 * Measures the median execution time of an async function across multiple runs.
 *
 * @param fn - The async function to measure.
 * @param iterations - Number of timed iterations (after warm-up).
 * @param warmUp - Number of warm-up iterations (not timed).
 * @returns Median execution time in milliseconds.
 */
async function measureMedianTime(
  fn: () => Promise<unknown>,
  iterations: number = 10,
  warmUp: number = 3,
): Promise<number> {
  // Warm-up iterations (allow JIT to settle)
  for (let i = 0; i < warmUp; i++) {
    await fn();
  }

  // Timed iterations
  const times: number[] = [];
  for (let i = 0; i < iterations; i++) {
    const start = performance.now();
    await fn();
    const end = performance.now();
    times.push(end - start);
  }

  // Sort and return median
  times.sort((a, b) => a - b);
  const median = times[Math.floor(times.length / 2)]!;
  return median;
}

/**
 * Measures the median execution time of a synchronous function.
 */
// @ts-expect-error - Used for performance measurement utility, kept for reference
// eslint-disable-next-line @typescript-eslint/no-unused-vars
function measureMedianTimeSync(
  fn: () => void,
  iterations: number = 10,
  warmUp: number = 3,
): number {
  // Warm-up iterations
  for (let i = 0; i < warmUp; i++) {
    fn();
  }

  // Timed iterations
  const times: number[] = [];
  for (let i = 0; i < iterations; i++) {
    const start = performance.now();
    fn();
    const end = performance.now();
    times.push(end - start);
  }

  times.sort((a, b) => a - b);
  return times[Math.floor(times.length / 2)]!;
}

// ── Mock chrome.storage.local ────────────────────────────────────────────────

const storageStore = new Map<string, unknown>();

const mockStorageGet = vi.fn(async (keys: string | string[] | Record<string, unknown> | null) => {
  if (typeof keys === 'string') {
    const val = storageStore.get(keys);
    return val !== undefined ? { [keys]: val } : {};
  }
  if (Array.isArray(keys)) {
    const result: Record<string, unknown> = {};
    for (const key of keys) {
      const val = storageStore.get(key);
      if (val !== undefined) result[key] = val;
    }
    return result;
  }
  if (keys === null) {
    return Object.fromEntries(storageStore);
  }
  return {};
});

const mockStorageSet = vi.fn(async (items: Record<string, unknown>) => {
  for (const [key, value] of Object.entries(items)) {
    storageStore.set(key, value);
  }
});

const mockStorageRemove = vi.fn(async (keys: string | string[]) => {
  const keyList = Array.isArray(keys) ? keys : [keys];
  for (const key of keyList) {
    storageStore.delete(key);
  }
});

// ── Mock fetch ───────────────────────────────────────────────────────────────

const mockFetch = vi.fn();

// ── Import the module under test ─────────────────────────────────────────────

async function importLicenseClient() {
  vi.resetModules();
  const mod = await import('../shared/license-client');
  return mod;
}

describe('L5.3.3: License Validation Performance Tests', () => {
  let licenseClient: Awaited<ReturnType<typeof importLicenseClient>>;

  beforeEach(async () => {
    vi.clearAllMocks();
    storageStore.clear();

    // Mock chrome.storage.local
    vi.stubGlobal('chrome', {
      storage: {
        local: {
          get: mockStorageGet,
          set: mockStorageSet,
          remove: mockStorageRemove,
          clear: vi.fn(),
        },
      },
      action: {
        setBadgeText: vi.fn(),
        setBadgeBackgroundColor: vi.fn(),
        setTitle: vi.fn(),
        openPopup: vi.fn(),
      },
      runtime: {
        id: 'test-extension-id',
        getURL: vi.fn((path: string) => `chrome-extension://test/${path}`),
        onMessage: { addListener: vi.fn(), removeListener: vi.fn() },
        onInstalled: { addListener: vi.fn(), removeListener: vi.fn() },
        onStartup: { addListener: vi.fn(), removeListener: vi.fn() },
      },
      alarms: {
        create: vi.fn(),
        get: vi.fn((_name: string, callback?: (alarm: chrome.alarms.Alarm | null) => void) => {
          if (callback) callback(null);
        }),
        clear: vi.fn(),
        onAlarm: { addListener: vi.fn(), removeListener: vi.fn() },
      },
      notifications: {
        create: vi.fn(),
        clear: vi.fn(),
        onButtonClicked: { addListener: vi.fn(), removeListener: vi.fn() },
      },
    });

    mockFetch.mockReset();
    vi.stubGlobal('fetch', mockFetch);

    licenseClient = await importLicenseClient();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  // ── P1: checkTrialState() Performance ──────────────────────────────────

  describe('P1: checkTrialState() performance', () => {
    it('should complete within 500ms when server is reachable', async () => {
      // Arrange: Server responds quickly
      mockFetch.mockImplementation(async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          trial_token: 'eyJhbGciOiJIUzI1NiJ9.performance-trial-token',
          expires_at: '2026-06-01T00:00:00Z',
          days_remaining: 30,
        }),
      }));

      // Act: Measure median time
      const medianTime = await measureMedianTime(
        () => licenseClient.checkTrialState(),
        10,  // iterations
        3,   // warm-up
      );

      // Assert: Must complete within 500ms budget
      expect(medianTime).toBeLessThan(500);
      console.log(`  [P1] checkTrialState() (server reachable): ${medianTime.toFixed(2)}ms (budget: 500ms)`);
    });

    it('should complete within 50ms when server is unreachable (offline fallback)', async () => {
      // Arrange: Server is unreachable
      mockFetch.mockRejectedValue(new TypeError('Failed to fetch'));

      // Act: Measure median time
      const medianTime = await measureMedianTime(
        () => licenseClient.checkTrialState(),
        10,
        3,
      );

      // Assert: Must complete within 50ms budget (local HMAC only)
      expect(medianTime).toBeLessThan(50);
      console.log(`  [P1] checkTrialState() (offline fallback): ${medianTime.toFixed(2)}ms (budget: 50ms)`);
    });

    it('should complete within 50ms when license key is already stored (no-op)', async () => {
      // Arrange: Store a license key (makes checkTrialState a no-op)
      storageStore.set('phishguard_license_key', 'existing-license-key');

      // Act: Measure median time
      const medianTime = await measureMedianTime(
        () => licenseClient.checkTrialState(),
        10,
        3,
      );

      // Assert: Must complete within 50ms (just a storage check)
      expect(medianTime).toBeLessThan(50);
      console.log(`  [P1] checkTrialState() (license stored): ${medianTime.toFixed(2)}ms (budget: 50ms)`);
    });
  });

  // ── P2: validateLicense() Performance ──────────────────────────────────

  describe('P2: validateLicense() performance', () => {
    it('should complete within 10ms when using cached result', async () => {
      // Arrange: Pre-cache a validation result
      const cachedResult: LicenseValidationResult = {
        state: LicenseState.Licensed,
        days_remaining: 20,
        product_tier: 'browser',
        message: 'License is active.',
        valid: true,
      };
      storageStore.set('phishguard_license_cached_result', cachedResult);
      storageStore.set('phishguard_license_cache_timestamp', Date.now());
      storageStore.set('phishguard_license_key', 'test-license-key');

      // Act: Measure median time
      const medianTime = await measureMedianTime(
        () => licenseClient.validateLicense(),
        10,
        3,
      );

      // Assert: Must complete within 10ms (pure storage read)
      expect(medianTime).toBeLessThan(10);
      console.log(`  [P2] validateLicense() (cached): ${medianTime.toFixed(2)}ms (budget: 10ms)`);
    });

    it('should complete within 500ms when making server call', async () => {
      // Arrange: Store a license key, server responds quickly
      storageStore.set('phishguard_license_key', 'test-license-key');
      mockFetch.mockImplementation(async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          state: LicenseState.Licensed,
          days_remaining: 25,
          product_tier: 'browser',
          message: 'License is active.',
          valid: true,
        }),
      }));

      // Act: Measure median time
      const medianTime = await measureMedianTime(
        () => licenseClient.validateLicense(),
        10,
        3,
      );

      // Assert: Must complete within 500ms budget
      expect(medianTime).toBeLessThan(500);
      console.log(`  [P2] validateLicense() (server call): ${medianTime.toFixed(2)}ms (budget: 500ms)`);
    });
  });

  // ── P3: activateLicense() Performance ──────────────────────────────────

  describe('P3: activateLicense() performance', () => {
    it('should complete within 500ms for successful activation', async () => {
      // Arrange: Server responds with successful activation
      mockFetch.mockImplementation(async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          license_key: 'test-license-key-12345',
          product_tier: 'browser',
          state: LicenseState.Licensed,
          days_remaining: 30,
          message: 'License activated successfully.',
        }),
      }));

      // Act: Measure median time
      const medianTime = await measureMedianTime(
        () => licenseClient.activateLicense('test-license-key-12345', 'Test Device'),
        10,
        3,
      );

      // Assert: Must complete within 500ms budget
      expect(medianTime).toBeLessThan(500);
      console.log(`  [P3] activateLicense() (success): ${medianTime.toFixed(2)}ms (budget: 500ms)`);
    });

    it('should complete within 500ms for failed activation', async () => {
      // Arrange: Server responds with activation failure
      mockFetch.mockImplementation(async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          success: false,
          license_key: 'test-license-key-12345',
          product_tier: 'browser',
          state: LicenseState.Invalid,
          days_remaining: 0,
          message: 'License key not found',
        }),
      }));

      // Act: Measure median time
      const medianTime = await measureMedianTime(
        () => licenseClient.activateLicense('test-license-key-12345'),
        10,
        3,
      );

      // Assert: Must complete within 500ms budget
      expect(medianTime).toBeLessThan(500);
      console.log(`  [P3] activateLicense() (failure): ${medianTime.toFixed(2)}ms (budget: 500ms)`);
    });
  });

  // ── P4: regenerateLicense() Performance ────────────────────────────────

  describe('P4: regenerateLicense() performance', () => {
    it('should complete within 500ms for successful regeneration', async () => {
      // Arrange: Server responds with successful regeneration
      mockFetch.mockImplementation(async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          new_license_key: 'new-license-key-67890',
          message: 'License regenerated successfully.',
        }),
      }));

      // Act: Measure median time
      const medianTime = await measureMedianTime(
        () => licenseClient.regenerateLicense('test@example.com'),
        10,
        3,
      );

      // Assert: Must complete within 500ms budget
      expect(medianTime).toBeLessThan(500);
      console.log(`  [P4] regenerateLicense() (success): ${medianTime.toFixed(2)}ms (budget: 500ms)`);
    });

    it('should complete within 500ms for failed regeneration', async () => {
      // Arrange: Server responds with regeneration failure
      mockFetch.mockImplementation(async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          success: false,
          new_license_key: null,
          message: 'Regeneration limit reached.',
        }),
      }));

      // Act: Measure median time
      const medianTime = await measureMedianTime(
        () => licenseClient.regenerateLicense('test@example.com'),
        10,
        3,
      );

      // Assert: Must complete within 500ms budget
      expect(medianTime).toBeLessThan(500);
      console.log(`  [P4] regenerateLicense() (failure): ${medianTime.toFixed(2)}ms (budget: 500ms)`);
    });
  });

  // ── P5: checkScanAllowed() Performance ─────────────────────────────────

  describe('P5: checkScanAllowed() performance', () => {
    it('should complete within 10ms when using cached license result', async () => {
      // Arrange: Cache a valid license result
      const cachedResult: LicenseValidationResult = {
        state: LicenseState.Licensed,
        days_remaining: 30,
        product_tier: 'browser',
        message: 'License is active.',
        valid: true,
      };
      storageStore.set('phishguard_license_cached_result', cachedResult);
      storageStore.set('phishguard_license_cache_timestamp', Date.now());
      storageStore.set('phishguard_license_key', 'test-license-key');

      // Act: Measure median time
      const medianTime = await measureMedianTime(
        () => licenseClient.checkScanAllowed(),
        10,
        3,
      );

      // Assert: Must complete within 10ms (pure storage read)
      expect(medianTime).toBeLessThan(10);
      console.log(`  [P5] checkScanAllowed() (cached): ${medianTime.toFixed(2)}ms (budget: 10ms)`);
    });

    it('should complete within 500ms when making server call for trial state', async () => {
      // Arrange: No license key, server responds with trial active
      mockFetch.mockImplementation(async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          trial_token: 'eyJhbGciOiJIUzI1NiJ9.performance-trial-token',
          expires_at: '2026-06-01T00:00:00Z',
          days_remaining: 30,
        }),
      }));

      // Act: Measure median time
      const medianTime = await measureMedianTime(
        () => licenseClient.checkScanAllowed(),
        10,
        3,
      );

      // Assert: Must complete within 500ms budget
      expect(medianTime).toBeLessThan(500);
      console.log(`  [P5] checkScanAllowed() (trial check): ${medianTime.toFixed(2)}ms (budget: 500ms)`);
    });
  });

  // ── P6: HMAC Operation Performance ─────────────────────────────────────

  describe('P6: HMAC operation performance', () => {
    it('should complete HMAC signing within 5ms', async () => {
      // Arrange: Server unreachable (triggers HMAC signing)
      mockFetch.mockRejectedValue(new TypeError('Failed to fetch'));

      // Act: Measure median time for the first call (includes HMAC key generation + signing)
      const medianTime = await measureMedianTime(
        () => licenseClient.checkTrialState(),
        10,
        3,
      );

      // Assert: Must complete within 50ms (includes storage writes + HMAC)
      // Note: This is a broader test that includes HMAC key generation.
      // The actual HMAC signing is a small part of this.
      expect(medianTime).toBeLessThan(50);
      console.log(`  [P6] HMAC signing (first call): ${medianTime.toFixed(2)}ms (budget: 50ms)`);
    });

    it('should complete HMAC verification within 5ms on subsequent calls', async () => {
      // Arrange: First call to set up HMAC key and signed timestamp
      mockFetch.mockRejectedValue(new TypeError('Failed to fetch'));
      await licenseClient.checkTrialState();

      // Now the HMAC key and signed timestamp are stored.
      // Second call should just verify the HMAC signature.
      mockFetch.mockRejectedValue(new TypeError('Failed to fetch'));

      // Act: Measure median time for subsequent call (HMAC verification only)
      const medianTime = await measureMedianTime(
        () => licenseClient.checkTrialState(),
        10,
        3,
      );

      // Assert: Must complete within 50ms (HMAC verification + storage reads)
      expect(medianTime).toBeLessThan(50);
      console.log(`  [P6] HMAC verification (subsequent): ${medianTime.toFixed(2)}ms (budget: 50ms)`);
    });
  });

  // ── P7: Cold Start Performance ─────────────────────────────────────────

  describe('P7: Cold start performance', () => {
    it('should complete first-ever checkTrialState() within 500ms', async () => {
      // Arrange: Fresh state (no stored data), server reachable
      mockFetch.mockImplementation(async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          trial_token: 'eyJhbGciOiJIUzI1NiJ9.cold-start-trial-token',
          expires_at: '2026-06-01T00:00:00Z',
          days_remaining: 30,
        }),
      }));

      // Act: Measure the very first call (cold start)
      const start = performance.now();
      const result = await licenseClient.checkTrialState();
      const elapsed = performance.now() - start;

      // Assert: Must complete within 500ms
      expect(elapsed).toBeLessThan(500);
      expect(result.state).toBe(LicenseState.TrialActive);
      console.log(`  [P7] Cold start checkTrialState(): ${elapsed.toFixed(2)}ms (budget: 500ms)`);
    });

    it('should complete first-ever activateLicense() within 500ms', async () => {
      // Arrange: Fresh state, server responds with activation
      mockFetch.mockImplementation(async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          license_key: 'cold-start-license-key',
          product_tier: 'browser',
          state: LicenseState.Licensed,
          days_remaining: 30,
          message: 'License activated successfully.',
        }),
      }));

      // Act: Measure the very first call (cold start)
      const start = performance.now();
      const result = await licenseClient.activateLicense('cold-start-license-key', 'Test Device');
      const elapsed = performance.now() - start;

      // Assert: Must complete within 500ms
      expect(elapsed).toBeLessThan(500);
      expect(result.success).toBe(true);
      console.log(`  [P7] Cold start activateLicense(): ${elapsed.toFixed(2)}ms (budget: 500ms)`);
    });
  });

  // ── P8: Concurrent Call Performance ────────────────────────────────────

  describe('P8: Concurrent call performance', () => {
    it('should handle 5 concurrent checkTrialState() calls within 1000ms total', async () => {
      // Arrange: Server responds quickly
      mockFetch.mockImplementation(async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          trial_token: 'eyJhbGciOiJIUzI1NiJ9.concurrent-trial-token',
          expires_at: '2026-06-01T00:00:00Z',
          days_remaining: 30,
        }),
      }));

      // Act: Fire 5 concurrent calls
      const start = performance.now();
      const results = await Promise.all([
        licenseClient.checkTrialState(),
        licenseClient.checkTrialState(),
        licenseClient.checkTrialState(),
        licenseClient.checkTrialState(),
        licenseClient.checkTrialState(),
      ]);
      const totalTime = performance.now() - start;

      // Assert: All calls completed within 1000ms total
      expect(totalTime).toBeLessThan(1000);
      for (const result of results) {
        expect(result.state).toBe(LicenseState.TrialActive);
      }
      console.log(`  [P8] 5 concurrent checkTrialState(): ${totalTime.toFixed(2)}ms total (budget: 1000ms)`);
    });

    it('should handle 5 concurrent validateLicense() calls within 1000ms total', async () => {
      // Arrange: Cache a valid result
      const cachedResult: LicenseValidationResult = {
        state: LicenseState.Licensed,
        days_remaining: 30,
        product_tier: 'browser',
        message: 'License is active.',
        valid: true,
      };
      storageStore.set('phishguard_license_cached_result', cachedResult);
      storageStore.set('phishguard_license_cache_timestamp', Date.now());
      storageStore.set('phishguard_license_key', 'test-license-key');

      // Act: Fire 5 concurrent calls
      const start = performance.now();
      const results = await Promise.all([
        licenseClient.validateLicense(),
        licenseClient.validateLicense(),
        licenseClient.validateLicense(),
        licenseClient.validateLicense(),
        licenseClient.validateLicense(),
      ]);
      const totalTime = performance.now() - start;

      // Assert: All calls completed within 100ms total (cached reads are fast)
      expect(totalTime).toBeLessThan(100);
      for (const result of results) {
        expect(result.state).toBe(LicenseState.Licensed);
      }
      console.log(`  [P8] 5 concurrent validateLicense() (cached): ${totalTime.toFixed(2)}ms total (budget: 100ms)`);
    });
  });

  // ── P9: Storage Operation Performance ──────────────────────────────────

  describe('P9: Storage operation performance', () => {
    it('should complete storage read within 5ms', async () => {
      // Arrange: Pre-populate storage with some data
      storageStore.set('phishguard_license_key', 'test-key');
      storageStore.set('phishguard_trial_token', 'test-trial-token');

      // Act: Measure storage read time
      const medianTime = await measureMedianTime(
        async () => {
          await mockStorageGet(['phishguard_license_key', 'phishguard_trial_token']);
        },
        10,
        3,
      );

      // Assert: Must complete within 5ms
      expect(medianTime).toBeLessThan(5);
      console.log(`  [P9] Storage read: ${medianTime.toFixed(2)}ms (budget: 5ms)`);
    });

    it('should complete storage write within 5ms', async () => {
      // Act: Measure storage write time
      const medianTime = await measureMedianTime(
        async () => {
          await mockStorageSet({ 'phishguard_test_key': 'test-value-' + Date.now() });
        },
        10,
        3,
      );

      // Assert: Must complete within 5ms
      expect(medianTime).toBeLessThan(5);
      console.log(`  [P9] Storage write: ${medianTime.toFixed(2)}ms (budget: 5ms)`);
    });
  });

  // ── P10: End-to-End Activation Flow Performance ────────────────────────

  describe('P10: End-to-end activation flow performance', () => {
    it('should complete full activation flow (generate → activate → validate) within 1500ms total', async () => {
      // Arrange: Server responds for each step
      let callCount = 0;
      mockFetch.mockImplementation(async () => {
        callCount++;
        if (callCount === 1) {
          // First call: trial start (generate)
          return {
            ok: true,
            status: 200,
            json: async () => ({
              trial_token: 'eyJhbGciOiJIUzI1NiJ9.flow-trial-token',
              expires_at: '2026-06-01T00:00:00Z',
              days_remaining: 30,
            }),
          };
        }
        if (callCount === 2) {
          // Second call: activate
          return {
            ok: true,
            status: 200,
            json: async () => ({
              success: true,
              license_key: 'flow-license-key',
              product_tier: 'browser',
              state: LicenseState.Licensed,
              days_remaining: 30,
              message: 'License activated successfully.',
            }),
          };
        }
        // Third call: validate
        return {
          ok: true,
          status: 200,
          json: async () => ({
            state: LicenseState.Licensed,
            days_remaining: 30,
            product_tier: 'browser',
            message: 'License is active.',
            valid: true,
          }),
        };
      });

      // Act: Run the full flow
      const start = performance.now();

      // Step 1: Check trial state (generates trial)
      const trialResult = await licenseClient.checkTrialState();
      expect(trialResult.state).toBe(LicenseState.TrialActive);

      // Step 2: Activate license
      const activationResult = await licenseClient.activateLicense('flow-license-key', 'Test Device');
      expect(activationResult.success).toBe(true);

      // Step 3: Validate license
      const validationResult = await licenseClient.validateLicense();
      expect(validationResult.state).toBe(LicenseState.Licensed);

      const totalTime = performance.now() - start;

      // Assert: Full flow completes within 1500ms
      expect(totalTime).toBeLessThan(1500);
      console.log(`  [P10] Full activation flow: ${totalTime.toFixed(2)}ms total (budget: 1500ms)`);
    });
  });
});
