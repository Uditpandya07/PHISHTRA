/**
 * License client for the browser extension.
 *
 * Handles license validation, activation, regeneration, device fingerprinting,
 * local caching, and the 30-day trial enforcement gate.
 *
 * S6_75-T5: Trial enforcement gate
 * S6_75-T6: Activation flow
 * S6_75-T7: Regeneration flow
 * S6_75-T8: License state indicators
 */

import {
  LicenseState,
  LicenseValidationResult,
  ActivationResult,
  RegenerateResult,
  LICENSE_STORAGE_KEYS,
  CACHE_TTL_MS,
  LICENSING_SERVICE_URL,
} from './license-constants';

// ── Device Fingerprint ─────────────────────────────────────────────────────

/**
 * Gets or creates a stable device fingerprint stored in chrome.storage.local.
 *
 * The fingerprint is a UUID v4, generated once on first use and persisted
 * across extension updates. It is cleared when the extension is uninstalled.
 *
 * Privacy: This is an opaque random UUID — not a raw hardware identifier.
 */
export async function getOrCreateDeviceFingerprint(): Promise<string> {
  const result = await chrome.storage.local.get(LICENSE_STORAGE_KEYS.DEVICE_FINGERPRINT);
  let fp = result[LICENSE_STORAGE_KEYS.DEVICE_FINGERPRINT];
  if (!fp) {
    fp = crypto.randomUUID();
    await chrome.storage.local.set({ [LICENSE_STORAGE_KEYS.DEVICE_FINGERPRINT]: fp });
  }
  return fp;
}

// ── Cache ──────────────────────────────────────────────────────────────────

interface CachedEntry {
  result: LicenseValidationResult;
  timestamp: number; // Date.now() when cached
}

/**
 * Reads the cached license result from chrome.storage.local.
 * Returns null if no valid cache entry exists or TTL has expired.
 */
export async function getCachedLicenseResult(): Promise<LicenseValidationResult | null> {
  const data = await chrome.storage.local.get([
    LICENSE_STORAGE_KEYS.CACHED_RESULT,
    LICENSE_STORAGE_KEYS.CACHE_TIMESTAMP,
  ]);
  const result = data[LICENSE_STORAGE_KEYS.CACHED_RESULT] as LicenseValidationResult | undefined;
  const timestamp = data[LICENSE_STORAGE_KEYS.CACHE_TIMESTAMP] as number | undefined;

  if (!result || !timestamp) return null;
  if (Date.now() - timestamp > CACHE_TTL_MS) {
    await clearLicenseCache();
    return null;
  }
  return result;
}

/**
 * Stores a license validation result in the local cache.
 */
export async function setCachedLicenseResult(result: LicenseValidationResult): Promise<void> {
  await chrome.storage.local.set({
    [LICENSE_STORAGE_KEYS.CACHED_RESULT]: result,
    [LICENSE_STORAGE_KEYS.CACHE_TIMESTAMP]: Date.now(),
  });
}

/**
 * Clears the local license cache.
 */
export async function clearLicenseCache(): Promise<void> {
  await chrome.storage.local.remove([
    LICENSE_STORAGE_KEYS.CACHED_RESULT,
    LICENSE_STORAGE_KEYS.CACHE_TIMESTAMP,
  ]);
}

// ── Stored License Key ─────────────────────────────────────────────────────

export async function getStoredLicenseKey(): Promise<string | null> {
  const data = await chrome.storage.local.get(LICENSE_STORAGE_KEYS.LICENSE_KEY);
  return (data[LICENSE_STORAGE_KEYS.LICENSE_KEY] as string) ?? null;
}

export async function setStoredLicenseKey(key: string): Promise<void> {
  await chrome.storage.local.set({ [LICENSE_STORAGE_KEYS.LICENSE_KEY]: key });
}

export async function removeStoredLicenseKey(): Promise<void> {
  await chrome.storage.local.remove(LICENSE_STORAGE_KEYS.LICENSE_KEY);
}

// ── Trial State ────────────────────────────────────────────────────────────

/** Key used to track the 30-day trial start timestamp. */
const TRIAL_START_KEY = 'phishguard_trial_start';
const TRIAL_DURATION_DAYS = 30;

/**
 * Returns the trial state if no license key has been entered.
 * On first call, starts the 30-day trial.
 */
export async function checkTrialState(): Promise<LicenseValidationResult> {
  const data = await chrome.storage.local.get(TRIAL_START_KEY);
  let trialStart = data[TRIAL_START_KEY] as number | undefined;

  if (!trialStart) {
    // First launch — start the 30-day trial
    trialStart = Date.now();
    await chrome.storage.local.set({ [TRIAL_START_KEY]: trialStart });
  }

  const elapsedMs = Date.now() - trialStart;
  const elapsedDays = elapsedMs / (24 * 60 * 60 * 1000);

  if (elapsedDays >= TRIAL_DURATION_DAYS) {
    return {
      state: LicenseState.TrialExpired,
      days_remaining: 0,
      product_tier: null,
      message: 'Your 30-day free trial has ended. Please purchase a license to continue using PhishGuard.',
    };
  }

  const daysRemaining = Math.ceil(TRIAL_DURATION_DAYS - elapsedDays);

  return {
    state: LicenseState.TrialActive,
    days_remaining: Math.max(0, daysRemaining),
    product_tier: null,
    message: `You have ${daysRemaining} day(s) remaining in your free trial.`,
  };
}

// ── HTTP helpers ───────────────────────────────────────────────────────────

async function apiPost<T>(path: string, body: unknown): Promise<T> {
  const url = `${LICENSING_SERVICE_URL}${path}`;
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });

  if (!response.ok) {
    const text = await response.text().catch(() => 'Unknown error');
    throw new Error(`Licensing service returned ${response.status}: ${text}`);
  }

  return response.json() as Promise<T>;
}

// ── Validation ─────────────────────────────────────────────────────────────

/**
 * Validates the stored or provided license key against the licensing service.
 *
 * Fast path: returns cached result if available and not expired.
 * Slow path: contacts licensing service and caches the result.
 */
export async function validateLicense(
  licenseKey?: string,
): Promise<LicenseValidationResult> {
  // Fast path: check cache
  const cached = await getCachedLicenseResult();
  if (cached) return cached;

  // Determine which key to use
  const key = licenseKey ?? (await getStoredLicenseKey());

  if (!key) {
    // No key configured — check trial state
    return checkTrialState();
  }

  // Slow path: contact licensing service
  try {
    const fp = await getOrCreateDeviceFingerprint();
    const result = await apiPost<LicenseValidationResult>('/api/v1/licenses/validate', {
      license_key: key,
      device_fingerprint: fp,
    });

    // Cache the result
    await setCachedLicenseResult(result);
    return result;
  } catch (err) {
    // If validation fails (offline, server down), fall back to cache or trial
    const errMsg = err instanceof Error ? err.message : String(err);
    console.warn('[PhishGuard] License validation failed, checking local state:', errMsg);

    // Check if we have a stored key and cached result that's expired
    const staleData = await chrome.storage.local.get(LICENSE_STORAGE_KEYS.CACHED_RESULT);
    if (staleData[LICENSE_STORAGE_KEYS.CACHED_RESULT]) {
      const staleResult = staleData[LICENSE_STORAGE_KEYS.CACHED_RESULT] as LicenseValidationResult;
      // Even expired cache is better than nothing for offline scenarios
      if (staleResult.state === LicenseState.Licensed || staleResult.state === LicenseState.TrialActive) {
        return {
          ...staleResult,
          message: `Offline mode — last known state: ${staleResult.message}`,
        };
      }
    }

    return checkTrialState();
  }
}

// ── Activation ─────────────────────────────────────────────────────────────

/**
 * Activates a license key and binds it to the current device.
 */
export async function activateLicense(
  licenseKey: string,
  deviceName?: string,
): Promise<ActivationResult> {
  const fp = await getOrCreateDeviceFingerprint();
  const result = await apiPost<ActivationResult>('/api/v1/licenses/activate', {
    license_key: licenseKey,
    device_fingerprint: fp,
    device_name: deviceName ?? undefined,
  });

  if (result.success) {
    // Store the key and cache the result
    await setStoredLicenseKey(licenseKey);
    await setCachedLicenseResult({
      state: result.state,
      days_remaining: result.days_remaining,
      product_tier: result.product_tier,
      message: result.message,
    });
  }

  return result;
}

// ── Regeneration ───────────────────────────────────────────────────────────

/**
 * Regenerates a lost/forgotten license key by email or original key.
 */
export async function regenerateLicense(
  email?: string,
  oldLicenseKey?: string,
): Promise<RegenerateResult> {
  const result = await apiPost<RegenerateResult>('/api/v1/licenses/regenerate', {
    license_key: oldLicenseKey ?? null,
    email: email ?? null,
  });

  if (result.success && result.new_license_key) {
    // Store the new key and clear old cache so next validation re-fetches
    await setStoredLicenseKey(result.new_license_key);
    await clearLicenseCache();
  }

  return result;
}

// ── Enforcement Gate (T5) ──────────────────────────────────────────────────

/**
 * Checks whether the scanner is allowed to run.
 *
 * Returns an object with:
 * - `canScan`: whether scanning should be enabled
 * - `state`: the current license state
 * - `result`: the full validation result (for UI display)
 *
 * This is the enforcement gate that all scanning code paths must call.
 */
export async function checkScanAllowed(): Promise<{
  canScan: boolean;
  state: LicenseState;
  result: LicenseValidationResult;
}> {
  const result = await validateLicense();
  const canScan = LicenseState.canScan(result.state);
  return { canScan, state: result.state, result };
}

// ── Helper: Sync messages for popup / settings ─────────────────────────────

/**
 * Message types for license-related communication between extension pages.
 */
export const LICENSE_MESSAGE_TYPES = {
  CHECK_LICENSE: 'license:check',
  ACTIVATE_LICENSE: 'license:activate',
  REGENERATE_LICENSE: 'license:regenerate',
  GET_LICENSE_STATE: 'license:get-state',
  OPEN_SETTINGS: 'license:open-settings',
} as const;
