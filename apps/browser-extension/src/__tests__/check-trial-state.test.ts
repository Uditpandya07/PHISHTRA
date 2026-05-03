/**
 * L5.3.2: CI Test for Licensing Flow — checkTrialState() Unit Tests
 *
 * Tests for the trial state checking logic in the license client, including:
 * - Server-side trial start and validation
 * - HMAC-signed local trial timestamp fallback (when server is unreachable)
 * - Tamper detection for local trial timestamps
 * - Activation flow integration (generate → activate → validate → regenerate)
 *
 * # Mocking Strategy
 *
 * We mock `chrome.storage.local` to control stored state (trial tokens, HMAC keys,
 * device fingerprints) and mock `globalThis.fetch` to simulate server responses.
 * This allows us to test all code paths in `checkTrialState()` without making
 * real network requests.
 *
 * # Privacy Invariant
 *
 * These tests verify that only license metadata (license key, device fingerprint
 * hash, trial token) is processed. No URLs, browsing history, or user messages
 * appear in any test payload.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { LicenseState } from '../shared/license-constants';
import type { LicenseValidationResult } from '../shared/license-constants';

// ── Mock chrome.storage.local ────────────────────────────────────────────────
// We need fine-grained control over storage values to simulate different states
// (first launch, trial started, tampered timestamp, etc.)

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
  // Record<string, unknown> — return defaults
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
  // Reset modules to get a fresh instance
  vi.resetModules();

  // Re-import with mocks in place
  const mod = await import('../shared/license-client');
  return mod;
}

describe('L5.3.2: checkTrialState() — Server-Side Trial Enforcement', () => {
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

    // Mock fetch
    mockFetch.mockReset();
    vi.stubGlobal('fetch', mockFetch);

    // Import the module
    licenseClient = await importLicenseClient();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  // ── L5.3.2-T1: Server-Side Trial Start (First Launch) ──────────────────

  describe('T1: Server-side trial start (first launch)', () => {
    it('should start a server-side trial on first launch when server is reachable', async () => {
      // Arrange: No stored license key, no trial token
      // The server responds with a valid trial start
      mockFetch.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          trial_token: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.valid-trial-token',
          expires_at: '2026-06-01T00:00:00Z',
          days_remaining: 30,
        }),
      });

      // Act: Check trial state
      const result = await licenseClient.checkTrialState();

      // Assert: Trial is active with 30 days remaining
      expect(result.state).toBe(LicenseState.TrialActive);
      expect(result.days_remaining).toBe(30);
      expect(result.message).toContain('30 day(s) remaining');

      // Verify the server was called with the device fingerprint
      expect(mockFetch).toHaveBeenCalledTimes(1);
      const fetchCall0 = mockFetch.mock.calls[0]!;
      const fetchUrl = fetchCall0[0] as string;
      const fetchBody = JSON.parse(fetchCall0[1].body as string);
      expect(fetchUrl).toContain('/api/v1/trials/start');
      expect(fetchBody).toHaveProperty('device_fingerprint');
      expect(typeof fetchBody.device_fingerprint).toBe('string');
      expect(fetchBody.device_fingerprint.length).toBeGreaterThan(0);

      // Verify the trial token was stored locally
      const storedToken = storageStore.get('phishguard_trial_token');
      expect(storedToken).toBe('eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.valid-trial-token');

      // Verify the HMAC-signed local timestamp was stored (offline fallback)
      const trialStart = storageStore.get('phishguard_trial_start');
      expect(trialStart).toBeGreaterThan(0);
      const trialSig = storageStore.get('phishguard_trial_start_sig');
      expect(trialSig).toBeDefined();
      expect(typeof trialSig).toBe('string');
      expect((trialSig as string).length).toBeGreaterThan(0);

      // Verify the TRIAL_STARTED flag was set
      expect(storageStore.get('phishguard_trial_started')).toBe(true);
    });

    it('should skip trial check when a license key is already stored', async () => {
      // Arrange: Store a license key
      storageStore.set('phishguard_license_key', 'existing-license-key');

      // Act: Check trial state
      const result = await licenseClient.checkTrialState();

      // Assert: Returns Licensed state without contacting server
      expect(result.state).toBe(LicenseState.Licensed);
      expect(result.days_remaining).toBe(0);
      expect(result.message).toContain('License key is configured');
      expect(mockFetch).not.toHaveBeenCalled();
    });
  });

  // ── L5.3.2-T2: Server-Side Trial Validation (Subsequent Launches) ──────

  describe('T2: Server-side trial validation (subsequent launches)', () => {
    it('should validate an existing trial token on subsequent launch', async () => {
      // Arrange: Store a trial token (simulating a previous trial start)
      storageStore.set('phishguard_trial_token', 'eyJhbGciOiJIUzI1NiJ9.existing-trial-token');
      // Also store a device fingerprint
      storageStore.set('phishguard_device_fingerprint', 'test-device-fp-12345');

      // Server responds with trial active
      mockFetch.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          valid: true,
          days_remaining: 25,
          state: 'trial_active',
          message: 'Trial is active with 25 days remaining.',
        }),
      });

      // Act: Check trial state
      const result = await licenseClient.checkTrialState();

      // Assert: Trial is active with 25 days remaining
      expect(result.state).toBe(LicenseState.TrialActive);
      expect(result.days_remaining).toBe(25);
      expect(result.message).toContain('25 day(s) remaining');

      // Verify the server was called with the trial token
      expect(mockFetch).toHaveBeenCalledTimes(1);
      const fetchCall1 = mockFetch.mock.calls[0]!;
      const fetchUrl = fetchCall1[0] as string;
      const fetchBody = JSON.parse(fetchCall1[1].body as string);
      expect(fetchUrl).toContain('/api/v1/trials/validate');
      expect(fetchBody).toHaveProperty('trial_token');
      expect(fetchBody.trial_token).toBe('eyJhbGciOiJIUzI1NiJ9.existing-trial-token');
      expect(fetchBody).toHaveProperty('device_fingerprint');
    });

    it('should return trial expired when server says trial has expired', async () => {
      // Arrange: Store a trial token
      storageStore.set('phishguard_trial_token', 'eyJhbGciOiJIUzI1NiJ9.expired-trial-token');

      // Server responds with trial expired
      mockFetch.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          valid: false,
          days_remaining: 0,
          state: 'trial_expired',
          message: 'Your 30-day free trial has ended. Please purchase a license.',
        }),
      });

      // Act: Check trial state
      const result = await licenseClient.checkTrialState();

      // Assert: Trial is expired
      expect(result.state).toBe(LicenseState.TrialExpired);
      expect(result.days_remaining).toBe(0);
      expect(result.message).toContain('ended');
    });
  });

  // ── L5.3.2-T3: Offline Fallback (Server Unreachable) ───────────────────

  describe('T3: Offline fallback (server unreachable)', () => {
    it('should fall back to HMAC-signed local timestamp when server is unreachable on first launch', async () => {
      // Arrange: No stored trial token, no stored license key
      // Server is unreachable (fetch throws)
      mockFetch.mockRejectedValue(new TypeError('Failed to fetch'));

      // Act: Check trial state
      const result = await licenseClient.checkTrialState();

      // Assert: Trial is active (offline fallback started a new trial)
      expect(result.state).toBe(LicenseState.TrialActive);
      expect(result.days_remaining).toBe(30);
      expect(result.message).toContain('Offline mode');
      expect(result.message).toContain('30 day(s)');

      // Verify the HMAC-signed timestamp was stored
      const trialStart = storageStore.get('phishguard_trial_start');
      expect(trialStart).toBeGreaterThan(0);
      const trialSig = storageStore.get('phishguard_trial_start_sig');
      expect(trialSig).toBeDefined();
      expect(storageStore.get('phishguard_trial_started')).toBe(true);
    });

    it('should fall back to HMAC-signed local timestamp when server is unreachable on subsequent launch', async () => {
      // Arrange: First, start a trial (this generates the HMAC key and signed timestamp)
      mockFetch.mockRejectedValue(new TypeError('Failed to fetch'));
      const firstResult = await licenseClient.checkTrialState();
      expect(firstResult.state).toBe(LicenseState.TrialActive);
      expect(firstResult.days_remaining).toBe(30);

      // Now simulate a subsequent launch by clearing the trial token
      // (so the code path goes through local fallback, not server validation)
      storageStore.delete('phishguard_trial_token');
      // Also move the trial start back by 5 days to simulate time passing.
      // We need to update the HMAC signature to match the new timestamp.
      const fiveDaysAgo = Date.now() - 5 * 24 * 60 * 60 * 1000;
      storageStore.set('phishguard_trial_start', fiveDaysAgo);
      // Re-sign the new timestamp using the stored HMAC key
      const hmacKey = storageStore.get('phishguard_trial_hmac_key') as string;
      const encoder = new TextEncoder();
      const keyBuffer = Uint8Array.from(atob(hmacKey), (c) => c.charCodeAt(0)).buffer;
      const cryptoKey = await crypto.subtle.importKey(
        'raw', keyBuffer, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
      );
      const newSig = await crypto.subtle.sign('HMAC', cryptoKey, encoder.encode(String(fiveDaysAgo)));
      const newSigHex = Array.from(new Uint8Array(newSig))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      storageStore.set('phishguard_trial_start_sig', newSigHex);

      // Server is still unreachable
      mockFetch.mockRejectedValue(new TypeError('Failed to fetch'));

      // Act: Check trial state again (subsequent launch)
      const result = await licenseClient.checkTrialState();

      // Assert: Trial is active with ~25 days remaining (30 - 5 = 25)
      expect(result.state).toBe(LicenseState.TrialActive);
      expect(result.days_remaining).toBeGreaterThanOrEqual(24);
      expect(result.days_remaining).toBeLessThanOrEqual(26);
      expect(result.message).toContain('Offline mode');
    });

    it('should detect tampered local timestamp and treat as trial expired', async () => {
      // Arrange: Store a trial token (server-side trial was started)
      storageStore.set('phishguard_trial_token', 'eyJhbGciOiJIUzI1NiJ9.existing-trial-token');
      // Store a tampered trial start timestamp (modified by user)
      storageStore.set('phishguard_trial_start', Date.now() - 1); // Just 1ms ago (too good to be true)
      // Store an INVALID HMAC signature (doesn't match the timestamp)
      storageStore.set('phishguard_trial_start_sig', 'tampered-signature-that-wont-verify');
      // Mark that a trial was started
      storageStore.set('phishguard_trial_started', true);

      // Server is unreachable
      mockFetch.mockRejectedValue(new TypeError('Failed to fetch'));

      // Act: Check trial state
      const result = await licenseClient.checkTrialState();

      // Assert: Trial is expired (tamper detected)
      expect(result.state).toBe(LicenseState.TrialExpired);
      expect(result.days_remaining).toBe(0);
      expect(result.message).toContain('ended');
    });

    it('should handle server timeout gracefully and fall back to local', async () => {
      // Arrange: No stored trial token
      // Server times out (AbortError)
      mockFetch.mockRejectedValue(new DOMException('The operation was aborted', 'AbortError'));

      // Act: Check trial state
      const result = await licenseClient.checkTrialState();

      // Assert: Falls back to local trial
      expect(result.state).toBe(LicenseState.TrialActive);
      expect(result.days_remaining).toBe(30);
      expect(result.message).toContain('Offline mode');
    });
  });

  // ── L5.3.2-T4: HMAC-Signed Local Timestamp ─────────────────────────────

  describe('T4: HMAC-signed local timestamp', () => {
    it('should generate a valid HMAC key on first use', async () => {
      // Arrange: No stored HMAC key, server unreachable
      mockFetch.mockRejectedValue(new TypeError('Failed to fetch'));

      // Act: Check trial state (triggers HMAC key generation)
      await licenseClient.checkTrialState();

      // Assert: HMAC key was generated and stored
      const hmacKey = storageStore.get('phishguard_trial_hmac_key');
      expect(hmacKey).toBeDefined();
      expect(typeof hmacKey).toBe('string');
      // Base64-encoded 32-byte key should be ~44 characters
      expect((hmacKey as string).length).toBeGreaterThanOrEqual(40);
    });

    it('should reuse an existing HMAC key across calls', async () => {
      // Arrange: Pre-store an HMAC key
      const existingKey = 'QUJDREVGR0hJSktMTU5PUFFSU1RVVldYWVo='; // base64 of "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
      storageStore.set('phishguard_trial_hmac_key', existingKey);
      mockFetch.mockRejectedValue(new TypeError('Failed to fetch'));

      // Act: Check trial state
      await licenseClient.checkTrialState();

      // Assert: The existing key was reused (not overwritten)
      expect(storageStore.get('phishguard_trial_hmac_key')).toBe(existingKey);
    });

    it('should produce a verifiable HMAC signature for the trial start timestamp', async () => {
      // Arrange: Server unreachable — triggers local trial start
      mockFetch.mockRejectedValue(new TypeError('Failed to fetch'));

      // Act: Check trial state (first call — creates signed timestamp)
      const result1 = await licenseClient.checkTrialState();
      expect(result1.state).toBe(LicenseState.TrialActive);

      // Get the stored timestamp and signature
      const storedTimestamp = storageStore.get('phishguard_trial_start') as number;
      const storedSignature = storageStore.get('phishguard_trial_start_sig') as string;
      const hmacKey = storageStore.get('phishguard_trial_hmac_key') as string;

      expect(storedTimestamp).toBeGreaterThan(0);
      expect(storedSignature).toBeDefined();
      expect(hmacKey).toBeDefined();

      // Now simulate a second call (subsequent launch) — should verify the signature
      // and return the same trial state
      mockFetch.mockRejectedValue(new TypeError('Failed to fetch'));

      // Reset modules to get a fresh instance for the second call
      const client2 = await importLicenseClient();

      // Act: Check trial state again
      const result2 = await client2.checkTrialState();

      // Assert: Trial is still active with the correct remaining days
      expect(result2.state).toBe(LicenseState.TrialActive);
      // Days remaining should be 30 or slightly less (time has passed)
      expect(result2.days_remaining).toBeGreaterThanOrEqual(29);
      expect(result2.days_remaining).toBeLessThanOrEqual(30);
    });

    it('should detect when the HMAC signature has been tampered with', async () => {
      // Arrange: Store a valid trial start with a tampered signature
      const validTimestamp = Date.now() - 1 * 24 * 60 * 60 * 1000; // 1 day ago
      storageStore.set('phishguard_trial_start', validTimestamp);
      storageStore.set('phishguard_trial_start_sig', 'this-is-a-tampered-signature');
      storageStore.set('phishguard_trial_started', true);
      // Store a valid HMAC key (the signature won't match)
      storageStore.set('phishguard_trial_hmac_key', 'dGVzdC1obWFjLWtleS0zMi1ieXRlcy0tLS0t'); // 32 bytes base64

      mockFetch.mockRejectedValue(new TypeError('Failed to fetch'));

      // Act: Check trial state
      const result = await licenseClient.checkTrialState();

      // Assert: Trial is expired (tamper detected)
      expect(result.state).toBe(LicenseState.TrialExpired);
      expect(result.days_remaining).toBe(0);
      expect(result.message).toContain('ended');
    });

    it('should detect when the TRIAL_STARTED flag is true but HMAC verification fails', async () => {
      // Arrange: TRIAL_STARTED is true, but no valid HMAC signature exists
      storageStore.set('phishguard_trial_started', true);
      // No trial_start or trial_start_sig stored (simulates data corruption)
      mockFetch.mockRejectedValue(new TypeError('Failed to fetch'));

      // Act: Check trial state
      const result = await licenseClient.checkTrialState();

      // Assert: Trial is expired (tamper detected via L2.4.4 logic)
      expect(result.state).toBe(LicenseState.TrialExpired);
      expect(result.days_remaining).toBe(0);
      expect(result.message).toContain('ended');
    });

    it('should start a fresh offline trial when TRIAL_STARTED flag is absent', async () => {
      // Arrange: No TRIAL_STARTED flag, no trial_start, no trial token
      // This simulates a first-ever offline launch
      mockFetch.mockRejectedValue(new TypeError('Failed to fetch'));

      // Act: Check trial state
      const result = await licenseClient.checkTrialState();

      // Assert: A new offline trial is started
      expect(result.state).toBe(LicenseState.TrialActive);
      expect(result.days_remaining).toBe(30);
      expect(result.message).toContain('Offline mode');

      // Verify the TRIAL_STARTED flag was set
      expect(storageStore.get('phishguard_trial_started')).toBe(true);
    });
  });

  // ── L5.3.2-T5: Activation Flow Integration ─────────────────────────────

  describe('T5: Activation flow integration', () => {
    it('should successfully activate a license key', async () => {
      // Arrange: Server responds with successful activation
      mockFetch.mockResolvedValue({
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
      });

      // Act: Activate the license
      const result = await licenseClient.activateLicense('test-license-key-12345', 'Test Device');

      // Assert: Activation was successful
      expect(result.success).toBe(true);
      expect(result.license_key).toBe('test-license-key-12345');
      expect(result.product_tier).toBe('browser');
      expect(result.state).toBe(LicenseState.Licensed);
      expect(result.days_remaining).toBe(30);

      // Verify the license key was stored
      const storedKey = storageStore.get('phishguard_license_key');
      expect(storedKey).toBe('test-license-key-12345');

      // Verify the result was cached
      const cachedResult = storageStore.get('phishguard_license_cached_result') as LicenseValidationResult;
      expect(cachedResult).toBeDefined();
      expect(cachedResult.state).toBe(LicenseState.Licensed);
      expect(cachedResult.days_remaining).toBe(30);

      // Verify the server was called correctly
      expect(mockFetch).toHaveBeenCalledTimes(1);
      const fetchCallAct = mockFetch.mock.calls[0]!;
      const fetchBody = JSON.parse(fetchCallAct[1].body as string);
      expect(fetchBody.license_key).toBe('test-license-key-12345');
      expect(fetchBody.device_name).toBe('Test Device');
    });

    it('should handle activation failure with user-friendly error message', async () => {
      // Arrange: Server responds with activation failure (device mismatch)
      mockFetch.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          success: false,
          license_key: 'test-license-key-12345',
          product_tier: 'browser',
          state: LicenseState.Invalid,
          days_remaining: 0,
          message: 'Device fingerprint mismatch — license is bound to another device',
        }),
      });

      // Act: Attempt activation
      const result = await licenseClient.activateLicense('test-license-key-12345');

      // Assert: Activation failed with user-friendly message
      expect(result.success).toBe(false);
      expect(result.message).toContain('already activated on another device');
      // The raw server message should be mapped to a user-friendly one
      expect(result.message).not.toContain('fingerprint mismatch');
    });

    it('should handle network error during activation gracefully', async () => {
      // Arrange: Network error
      mockFetch.mockRejectedValue(new Error('Network error'));

      // Act: Attempt activation
      const result = await licenseClient.activateLicense('test-license-key-12345');

      // Assert: Activation failed with user-friendly message
      expect(result.success).toBe(false);
      expect(result.message).toBeDefined();
      expect(result.message.length).toBeGreaterThan(0);
    });

    it('should validate a stored license key successfully', async () => {
      // Arrange: Store a license key
      storageStore.set('phishguard_license_key', 'test-license-key-12345');

      // Server responds with valid license
      mockFetch.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          state: LicenseState.Licensed,
          days_remaining: 25,
          product_tier: 'browser',
          message: 'License is active.',
          valid: true,
        }),
      });

      // Act: Validate the license
      const result = await licenseClient.validateLicense();

      // Assert: License is valid
      expect(result.state).toBe(LicenseState.Licensed);
      expect(result.days_remaining).toBe(25);
      expect(result.valid).toBe(true);

      // Verify the result was cached
      const cachedResult = storageStore.get('phishguard_license_cached_result') as LicenseValidationResult;
      expect(cachedResult).toBeDefined();
      expect(cachedResult.state).toBe(LicenseState.Licensed);
    });

    it('should use cached validation result when available and not expired', async () => {
      // Arrange: Pre-cache a validation result
      const cachedResult: LicenseValidationResult = {
        state: LicenseState.Licensed,
        days_remaining: 20,
        product_tier: 'browser',
        message: 'License is active.',
        valid: true,
      };
      storageStore.set('phishguard_license_cached_result', cachedResult);
      storageStore.set('phishguard_license_cache_timestamp', Date.now()); // Fresh cache

      // Act: Validate the license (should use cache, not contact server)
      const result = await licenseClient.validateLicense();

      // Assert: Returns cached result without contacting server
      expect(result.state).toBe(LicenseState.Licensed);
      expect(result.days_remaining).toBe(20);
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('should regenerate a lost license key successfully', async () => {
      // Arrange: Server responds with successful regeneration
      mockFetch.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          new_license_key: 'new-license-key-67890',
          message: 'License regenerated successfully.',
        }),
      });

      // Act: Regenerate the license
      const result = await licenseClient.regenerateLicense('test@example.com');

      // Assert: Regeneration was successful
      expect(result.success).toBe(true);
      expect(result.new_license_key).toBe('new-license-key-67890');

      // Verify the new key was stored
      const storedKey = storageStore.get('phishguard_license_key');
      expect(storedKey).toBe('new-license-key-67890');

      // Verify the cache was cleared
      expect(storageStore.has('phishguard_license_cached_result')).toBe(false);
      expect(storageStore.has('phishguard_license_cache_timestamp')).toBe(false);
    });

    it('should handle regeneration failure with user-friendly error message', async () => {
      // Arrange: Server responds with regeneration failure
      mockFetch.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          success: false,
          new_license_key: null,
          message: 'Regeneration limit reached. Maximum 3 regenerations per purchase.',
        }),
      });

      // Act: Attempt regeneration
      const result = await licenseClient.regenerateLicense('test@example.com');

      // Assert: Regeneration failed with user-friendly message
      expect(result.success).toBe(false);
      expect(result.new_license_key).toBeNull();
      expect(result.message).toContain('maximum number of regenerations');
    });

    it('should handle network error during regeneration gracefully', async () => {
      // Arrange: Network error
      mockFetch.mockRejectedValue(new Error('Network error'));

      // Act: Attempt regeneration
      const result = await licenseClient.regenerateLicense('test@example.com');

      // Assert: Regeneration failed with user-friendly message
      expect(result.success).toBe(false);
      expect(result.new_license_key).toBeNull();
      expect(result.message).toBeDefined();
    });
  });

  // ── L5.3.2-T6: checkScanAllowed() Enforcement Gate ─────────────────────

  describe('T6: checkScanAllowed() enforcement gate', () => {
    it('should allow scanning when trial is active', async () => {
      // Arrange: Server responds with trial active
      mockFetch.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          trial_token: 'eyJhbGciOiJIUzI1NiJ9.valid-trial-token',
          expires_at: '2026-06-01T00:00:00Z',
          days_remaining: 30,
        }),
      });

      // Act: Check if scanning is allowed
      const result = await licenseClient.checkScanAllowed();

      // Assert: Scanning is allowed
      expect(result.canScan).toBe(true);
      expect(result.state).toBe(LicenseState.TrialActive);
    });

    it('should allow scanning when licensed', async () => {
      // Arrange: Store a license key and cache a valid result
      storageStore.set('phishguard_license_key', 'test-license-key');
      const cachedResult: LicenseValidationResult = {
        state: LicenseState.Licensed,
        days_remaining: 30,
        product_tier: 'browser',
        message: 'License is active.',
        valid: true,
      };
      storageStore.set('phishguard_license_cached_result', cachedResult);
      storageStore.set('phishguard_license_cache_timestamp', Date.now());

      // Act: Check if scanning is allowed
      const result = await licenseClient.checkScanAllowed();

      // Assert: Scanning is allowed
      expect(result.canScan).toBe(true);
      expect(result.state).toBe(LicenseState.Licensed);
    });

    it('should block scanning when trial has expired', async () => {
      // Arrange: Store a trial token that has expired
      storageStore.set('phishguard_trial_token', 'eyJhbGciOiJIUzI1NiJ9.expired-trial-token');
      mockFetch.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          valid: false,
          days_remaining: 0,
          state: 'trial_expired',
          message: 'Your 30-day free trial has ended.',
        }),
      });

      // Act: Check if scanning is allowed
      const result = await licenseClient.checkScanAllowed();

      // Assert: Scanning is blocked
      expect(result.canScan).toBe(false);
      expect(result.state).toBe(LicenseState.TrialExpired);
    });

    it('should block scanning when license is invalid', async () => {
      // Arrange: Store an invalid license key
      storageStore.set('phishguard_license_key', 'invalid-license-key');
      mockFetch.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          state: LicenseState.Invalid,
          days_remaining: 0,
          product_tier: null,
          message: 'License key not found',
          valid: false,
        }),
      });

      // Act: Check if scanning is allowed
      const result = await licenseClient.checkScanAllowed();

      // Assert: Scanning is blocked
      expect(result.canScan).toBe(false);
      expect(result.state).toBe(LicenseState.Invalid);
    });
  });

  // ── L5.3.2-T7: Error Message Mapping ───────────────────────────────────

  describe('T7: User-friendly error message mapping', () => {
    it('should map "License key not found" to a user-friendly message', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          success: false,
          license_key: 'nonexistent-key',
          product_tier: 'browser',
          state: LicenseState.Invalid,
          days_remaining: 0,
          message: 'License key not found',
        }),
      });

      const result = await licenseClient.activateLicense('nonexistent-key');
      expect(result.success).toBe(false);
      expect(result.message).toContain('check for typos');
    });

    it('should map "License has expired" to a user-friendly message', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          success: false,
          license_key: 'expired-key',
          product_tier: 'browser',
          state: LicenseState.Expired,
          days_remaining: 0,
          message: 'License has expired',
        }),
      });

      const result = await licenseClient.activateLicense('expired-key');
      expect(result.success).toBe(false);
      expect(result.message).toContain('purchase a new one');
    });

    it('should map "License key has been revoked" to a user-friendly message', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          success: false,
          license_key: 'revoked-key',
          product_tier: 'browser',
          state: LicenseState.Invalid,
          days_remaining: 0,
          message: 'License key has been revoked',
        }),
      });

      const result = await licenseClient.activateLicense('revoked-key');
      expect(result.success).toBe(false);
      expect(result.message).toContain('contact support');
    });

    it('should provide a fallback message for unknown errors', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          success: false,
          license_key: 'unknown-error-key',
          product_tier: 'browser',
          state: LicenseState.Invalid,
          days_remaining: 0,
          message: 'Some completely unknown error occurred',
        }),
      });

      const result = await licenseClient.activateLicense('unknown-error-key');
      expect(result.success).toBe(false);
      expect(result.message).toContain('unexpected error');
    });
  });
});
