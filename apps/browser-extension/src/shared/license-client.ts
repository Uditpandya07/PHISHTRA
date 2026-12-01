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
 *
 * L2.3: Server-side trial enforcement with offline fallback.
 * - checkTrialState() now contacts the server for trial start/validate.
 * - Falls back to HMAC-signed local timestamp when server is unreachable.
 * - Trial token is stored as a signed JWT from the server.
 */

import {
  LicenseState,
  LicenseValidationResult,
  ActivationResult,
  RegenerateResult,
  TrialStartResponse,
  TrialValidateResponse,
  LICENSE_STORAGE_KEYS,
  CACHE_TTL_MS,
  LICENSING_SERVICE_URL,
} from './license-constants';

// ── Constants ──────────────────────────────────────────────────────────────

/** Duration of the free trial in days. */
const TRIAL_DURATION_DAYS = 30;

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

// In-memory cache for trial state checks to avoid repeated network fetches during batch scans
let inMemoryTrialCache: { result: LicenseValidationResult; timestamp: number } | null = null;
const TRIAL_CACHE_TTL_MS = 60_000; // 60s cache

export function clearInMemoryTrialCache(): void {
  inMemoryTrialCache = null;
}

/**
 * Clears the local license cache.
 */
export async function clearLicenseCache(): Promise<void> {
  inMemoryTrialCache = null;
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

// ── L2.3.4: HMAC-Signed Local Trial Timestamp ──────────────────────────────

/**
 * L2.3.4: Gets or creates a random HMAC signing key stored in chrome.storage.local.
 *
 * The key is generated once on first extension install and persisted for the
 * lifetime of the extension. It is lost on uninstall (acceptable — reinstall
 * resets the trial).
 *
 * Uses the Web Crypto API's SubtleCrypto for HMAC-SHA256 signing.
 *
 * @returns The HMAC key as a base64-encoded string.
 */
async function getOrCreateHmacKey(): Promise<string> {
  const data = await chrome.storage.local.get(LICENSE_STORAGE_KEYS.TRIAL_HMAC_KEY);
  let key = data[LICENSE_STORAGE_KEYS.TRIAL_HMAC_KEY] as string | undefined;
  if (!key) {
    // Generate a random 256-bit key and encode as base64
    const keyBytes = new Uint8Array(32);
    crypto.getRandomValues(keyBytes);
    key = arrayBufferToBase64(keyBytes.buffer);
    await chrome.storage.local.set({ [LICENSE_STORAGE_KEYS.TRIAL_HMAC_KEY]: key });
  }
  return key;
}

/**
 * L2.3.4: Converts an ArrayBuffer to a base64-encoded string.
 *
 * @param buffer - The ArrayBuffer to encode.
 * @returns The base64-encoded string.
 */
function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    const byteVal = bytes[i];
    if (byteVal !== undefined) {
      binary += String.fromCharCode(byteVal);
    }
  }
  return btoa(binary);
}

/**
 * L2.3.4: Converts a base64-encoded string to an ArrayBuffer.
 *
 * @param base64 - The base64-encoded string.
 * @returns The decoded ArrayBuffer.
 */
function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

/**
 * L2.3.4: Computes an HMAC-SHA256 signature of the given data using the
 * provided key.
 *
 * @param data - The string data to sign.
 * @param base64Key - The base64-encoded HMAC key.
 * @returns The hex-encoded HMAC signature.
 */
async function hmacSign(data: string, base64Key: string): Promise<string> {
  const keyBuffer = base64ToArrayBuffer(base64Key);
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    keyBuffer,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const encoder = new TextEncoder();
  const signature = await crypto.subtle.sign('HMAC', cryptoKey, encoder.encode(data));
  return bytesToHex(new Uint8Array(signature));
}

/**
 * L2.3.4: Converts a Uint8Array to a lowercase hex string.
 *
 * @param bytes - The bytes to convert.
 * @returns The hex-encoded string.
 */
function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * L2.3.4: Stores the trial start timestamp with an HMAC signature.
 *
 * The signature prevents tampering — if a user modifies the stored timestamp,
 * the HMAC verification will fail and the trial will be treated as expired.
 *
 * @param timestamp - The trial start timestamp (epoch ms).
 */
async function setSignedTrialStart(timestamp: number): Promise<void> {
  const hmacKey = await getOrCreateHmacKey();
  const signature = await hmacSign(String(timestamp), hmacKey);
  await chrome.storage.local.set({
    [LICENSE_STORAGE_KEYS.TRIAL_START]: timestamp,
    [LICENSE_STORAGE_KEYS.TRIAL_START_SIG]: signature,
  });
}

/**
 * L2.3.4: Reads and verifies the HMAC-signed trial start timestamp.
 *
 * If the signature is missing or does not match, the timestamp is treated
 * as tampered and null is returned.
 *
 * @returns The verified trial start timestamp (epoch ms), or null if
 *          no valid timestamp exists or it has been tampered with.
 */
async function getVerifiedTrialStart(): Promise<number | null> {
  const data = await chrome.storage.local.get([
    LICENSE_STORAGE_KEYS.TRIAL_START,
    LICENSE_STORAGE_KEYS.TRIAL_START_SIG,
  ]);
  const timestamp = data[LICENSE_STORAGE_KEYS.TRIAL_START] as number | undefined;
  const signature = data[LICENSE_STORAGE_KEYS.TRIAL_START_SIG] as string | undefined;

  if (!timestamp || !signature) return null;

  // Verify the HMAC signature
  try {
    const hmacKey = await getOrCreateHmacKey();
    const expectedSig = await hmacSign(String(timestamp), hmacKey);
    if (signature !== expectedSig) {
      // Tampered! Treat as if no trial start exists.
      console.warn('[Phishtra] Trial start timestamp HMAC mismatch — possible tampering detected');
      return null;
    }
  } catch {
    // If HMAC verification fails for any reason, treat as tampered
    return null;
  }

  return timestamp;
}

// ── L2.3.2: Trial API Helpers ──────────────────────────────────────────────

/**
 * L2.3.2: Starts a server-side trial by calling POST /api/v1/trials/start.
 *
 * On success, the server creates a trial record and returns a signed JWT token
 * that the extension stores locally for subsequent validation.
 *
 * @param deviceFingerprint - The device fingerprint to associate with the trial.
 * @returns The trial start response containing the JWT token and expiry info.
 */
async function startTrial(deviceFingerprint: string): Promise<TrialStartResponse> {
  return apiPost<TrialStartResponse>('/api/v1/trials/start', {
    device_fingerprint: deviceFingerprint,
  });
}

/**
 * L2.3.2: Validates a server-side trial token by calling POST /api/v1/trials/validate.
 *
 * The server verifies the JWT signature, checks expiry, and returns the
 * current trial state.
 *
 * @param trialToken - The signed JWT token returned by startTrial().
 * @param deviceFingerprint - The device fingerprint to validate against.
 * @returns The trial validation response with state and days remaining.
 */
async function validateTrialToken(
  trialToken: string,
  deviceFingerprint: string,
): Promise<TrialValidateResponse> {
  return apiPost<TrialValidateResponse>('/api/v1/trials/validate', {
    trial_token: trialToken,
    device_fingerprint: deviceFingerprint,
  });
}

// ── L2.3.3: Modified Trial State ───────────────────────────────────────────

/**
 * L2.3.3: Returns the trial state, using server-side trial enforcement.
 *
 * Behaviour:
 * - On first launch (no stored trial token): calls POST /api/v1/trials/start
 *   with the device fingerprint. Stores the returned JWT token locally.
 * - On subsequent launches: calls POST /api/v1/trials/validate with the
 *   stored JWT token.
 * - If the server is unreachable: falls back to the HMAC-signed local
 *   trial start timestamp (L2.3.4).
 * - If the server returns trial_expired: locks the scanner.
 *
 * @returns A LicenseValidationResult representing the current trial state.
 */
export async function checkTrialState(): Promise<LicenseValidationResult> {
  const now = Date.now();
  if (inMemoryTrialCache && (now - inMemoryTrialCache.timestamp < TRIAL_CACHE_TTL_MS)) {
    return inMemoryTrialCache.result;
  }

  // Check if a license key is already stored — if so, skip trial check
  const storedKey = await getStoredLicenseKey();
  if (storedKey) {
    const res: LicenseValidationResult = {
      state: LicenseState.Licensed,
      days_remaining: 0,
      product_tier: null,
      message: 'License key is configured. Use validateLicense() for full validation.',
    };
    inMemoryTrialCache = { result: res, timestamp: now };
    return res;
  }

  // Try server-side trial first
  const serverResult = await tryServerTrial();
  if (serverResult) {
    inMemoryTrialCache = { result: serverResult, timestamp: now };
    return serverResult;
  }

  // L2.3.4: Server unreachable — fall back to HMAC-signed local timestamp
  const localResult = await checkLocalTrialFallback();
  inMemoryTrialCache = { result: localResult, timestamp: now };
  return localResult;
}

/**
 * Attempts to use the server-side trial endpoints.
 *
 * @returns A LicenseValidationResult if the server responded, or null if
 *          the server was unreachable.
 */
async function tryServerTrial(): Promise<LicenseValidationResult | null> {
  try {
    const fp = await getOrCreateDeviceFingerprint();

    // Check if we already have a stored trial token
    const tokenData = await chrome.storage.local.get(LICENSE_STORAGE_KEYS.TRIAL_TOKEN);
    const storedToken = tokenData[LICENSE_STORAGE_KEYS.TRIAL_TOKEN] as string | undefined;

    if (storedToken) {
      // L2.3.3: Subsequent launch — validate the stored token
      return await validateServerTrial(storedToken, fp);
    }

    // L2.3.3: First launch — start a new trial on the server
    return await startServerTrial(fp);
  } catch (err) {
    // Server unreachable — fall through to local fallback
    const errMsg = err instanceof Error ? err.message : String(err);
    console.warn('[Phishtra] Server trial check failed, falling back to local:', errMsg);
    return null;
  }
}

/**
 * L2.3.3: Starts a new trial on the server and stores the returned JWT token.
 *
 * @param fp - The device fingerprint.
 * @returns A LicenseValidationResult for the active trial.
 */
async function startServerTrial(fp: string): Promise<LicenseValidationResult> {
  const response = await startTrial(fp);

  // Store the JWT token for subsequent validation
  await chrome.storage.local.set({ [LICENSE_STORAGE_KEYS.TRIAL_TOKEN]: response.trial_token });

  // Also store an HMAC-signed local timestamp as offline fallback
  await setSignedTrialStart(Date.now());
  // L2.4.4: Mark that a trial has been started (for tamper detection on subsequent checks)
  await chrome.storage.local.set({ [LICENSE_STORAGE_KEYS.TRIAL_STARTED]: true });

  return {
    state: LicenseState.TrialActive,
    days_remaining: response.days_remaining,
    product_tier: null,
    message: `You have ${response.days_remaining} day(s) remaining in your free trial.`,
  };
}

/**
 * L2.3.3: Validates the stored trial token against the server.
 *
 * @param token - The stored JWT trial token.
 * @param fp - The device fingerprint.
 * @returns A LicenseValidationResult based on the server response.
 */
async function validateServerTrial(
  token: string,
  fp: string,
): Promise<LicenseValidationResult> {
  const response = await validateTrialToken(token, fp);

  if (response.state === 'trial_expired') {
    // L2.3.3: Server says trial expired — lock the scanner
    return {
      state: LicenseState.TrialExpired,
      days_remaining: 0,
      product_tier: null,
      message: response.message || 'Your 30-day free trial has ended. Please purchase a license to continue using Phishtra.',
    };
  }

  // Trial is active
  return {
    state: LicenseState.TrialActive,
    days_remaining: response.days_remaining,
    product_tier: null,
    message: `You have ${response.days_remaining} day(s) remaining in your free trial.`,
  };
}

/**
 * L2.4.4: Falls back to the HMAC-signed local trial start timestamp when
 * the server is unreachable.
 *
 * The local timestamp is HMAC-signed to prevent tampering. If the signature
 * is invalid, the trial is treated as expired (L2.4.4).
 *
 * Behaviour:
 * - If no trial was ever started (TRIAL_STARTED flag absent): start a new
 *   offline trial with an HMAC-signed timestamp.
 * - If a trial was started but the HMAC signature is invalid (tampered):
 *   treat as trial expired (L2.4.4).
 * - If a trial was started and HMAC is valid: calculate remaining days.
 *
 * @returns A LicenseValidationResult based on the local timestamp.
 */
async function checkLocalTrialFallback(): Promise<LicenseValidationResult> {
  // L2.4.4: Check if a trial was ever started (distinguishes "first launch"
  // from "tampered timestamp")
  const startedData = await chrome.storage.local.get(LICENSE_STORAGE_KEYS.TRIAL_STARTED);
  const wasEverStarted = startedData[LICENSE_STORAGE_KEYS.TRIAL_STARTED] === true;

  // L2.3.4: Read the HMAC-verified trial start timestamp
  const trialStart = await getVerifiedTrialStart();

  if (trialStart === null) {
    if (wasEverStarted) {
      // L2.4.4: A trial was started but HMAC verification failed — tampered!
      // Treat as trial expired to prevent timestamp manipulation.
      console.warn(
        '[Phishtra] Local trial timestamp HMAC verification failed and trial was previously started — ' +
        'treating as tampered and expired (L2.4.4)',
      );
      return {
        state: LicenseState.TrialExpired,
        days_remaining: 0,
        product_tier: null,
        message: 'Your 30-day free trial has ended. Please connect to the internet and purchase a license to continue using Phishtra.',
      };
    }

    // No trial was ever started — this is a first offline launch.
    // Start a new offline trial with an HMAC-signed timestamp.
    const now = Date.now();
    await setSignedTrialStart(now);
    // Mark that a trial has been started (for tamper detection on subsequent checks)
    await chrome.storage.local.set({ [LICENSE_STORAGE_KEYS.TRIAL_STARTED]: true });

    return {
      state: LicenseState.TrialActive,
      days_remaining: TRIAL_DURATION_DAYS,
      product_tier: null,
      message: `Offline mode — You have ${TRIAL_DURATION_DAYS} day(s) remaining in your free trial.`,
    };
  }

  // L2.4.4: Ensure the TRIAL_STARTED flag is set (migration for existing users)
  if (!wasEverStarted) {
    await chrome.storage.local.set({ [LICENSE_STORAGE_KEYS.TRIAL_STARTED]: true });
  }

  // Calculate elapsed days from the verified timestamp
  const elapsedMs = Date.now() - trialStart;
  const elapsedDays = elapsedMs / (24 * 60 * 60 * 1000);

  if (elapsedDays >= TRIAL_DURATION_DAYS) {
    return {
      state: LicenseState.TrialExpired,
      days_remaining: 0,
      product_tier: null,
      message: 'Your 30-day free trial has ended. Please connect to the internet and purchase a license to continue using Phishtra.',
    };
  }

  const daysRemaining = Math.ceil(TRIAL_DURATION_DAYS - elapsedDays);

  return {
    state: LicenseState.TrialActive,
    days_remaining: Math.max(0, daysRemaining),
    product_tier: null,
    message: `Offline mode — You have ${daysRemaining} day(s) remaining in your free trial.`,
  };
}

// ── L3.2.1: User-Friendly Error Message Mapping ────────────────────────────

/**
 * L3.2.1: Maps raw server error messages to user-friendly, actionable messages.
 *
 * The backend returns error messages in the `detail` field of error responses
 * or as the `message` field in non-success responses. This mapping translates
 * those technical messages into clear, actionable guidance for the user.
 *
 * Keys are matched case-insensitively against the raw error text.
 * If no match is found, a generic fallback message is used.
 */
const ERROR_MESSAGES: ReadonlyMap<string, string> = new Map([
  // ── Validation errors ──────────────────────────────────────────────────
  ['License key not found', 'The license key you entered was not found. Please check for typos and try again.'],
  ['License has expired', 'This license has expired. Please purchase a new one to continue using Phishtra.'],
  ['License key has been revoked', 'This license has been revoked. Please contact support for assistance.'],
  ['License key has been regenerated (old key is invalid)', 'This license key has been replaced by a new one. Please use your new key or regenerate another.'],
  ['License key has been regenerated', 'This license key has been replaced. Please use your new key or regenerate another.'],

  // ── Activation errors ──────────────────────────────────────────────────
  ['Device fingerprint mismatch — license is bound to another device', 'This license is already activated on another device. Please deactivate it there first, or contact support for help.'],
  ['Device mismatch — this license is already bound to another device', 'This license is already activated on another device. Please deactivate it there first, or contact support for help.'],
  ['does not match the registered license owner', 'The name or email you entered does not match the registered owner of this license key. Please verify your credentials and try again.'],
  ['Failed to fetch', 'Unable to reach the Phishtra licensing server. Please ensure the licensing service is running and try again.'],
  ['NetworkError', 'Network error while contacting the Phishtra licensing server. Please check your connection and try again.'],
  ['timed out', 'The licensing server took too long to respond. Please try again.'],

  // ── Regeneration errors ────────────────────────────────────────────────
  ['No eligible license found for regeneration (limit reached or none exist)', 'No license was found for regeneration. Please check your email or license key and try again.'],
  ['Regeneration limit reached. Maximum 3 regenerations per purchase.', 'You have reached the maximum number of regenerations (3) for this purchase. Please contact support if you need further assistance.'],

  // ── Trial errors ───────────────────────────────────────────────────────
  ['Trial token is invalid or has been tampered with', 'Your trial session could not be verified. Please try again or contact support.'],
  ['Trial token has expired', 'Your free trial has ended. Please purchase a license to continue using Phishtra.'],
  ['Device fingerprint mismatch', 'This trial is linked to a different device. Please use the original device or contact support.'],
]);

/**
 * L3.2.1: Fallback message used when no specific error mapping exists.
 */
const ERROR_MESSAGE_FALLBACK = 'An unexpected error occurred. Please try again or contact support if the issue persists.';

/**
 * L3.2.1: Maps a raw error message string to a user-friendly equivalent.
 *
 * Performs a case-insensitive lookup against the ERROR_MESSAGES map.
 * If the raw message contains a known key as a substring, the friendly
 * message is returned. Otherwise, the fallback message is used.
 *
 * @param rawMessage - The raw error message from the server or exception.
 * @returns A user-friendly, actionable error message.
 */
function mapErrorMessage(rawMessage: string): string {
  if (!rawMessage) return ERROR_MESSAGE_FALLBACK;

  const lowerMessage = rawMessage.toLowerCase();

  for (const [serverKey, friendlyMessage] of ERROR_MESSAGES) {
    if (lowerMessage.includes(serverKey.toLowerCase())) {
      return friendlyMessage;
    }
  }

  return ERROR_MESSAGE_FALLBACK;
}

/**
 * L3.2.1: Attempts to extract a human-readable error message from a caught exception.
 *
 * Handles three cases:
 * 1. An Error with a `message` property (standard JS Error).
 * 2. An object with a `detail` property (FastAPI/backend error response format).
 * 3. Any other thrown value — stringified for safety.
 *
 * @param err - The caught exception value.
 * @returns A user-friendly error message string.
 */
function extractErrorMessage(err: unknown): string {
  if (err instanceof Error) {
    // Check if the error message contains a JSON body with a `detail` field
    // (FastAPI error responses are returned as text in the exception message)
    const msg = err.message;

    // Try to extract a JSON detail field from the error message
    // Format: "Licensing service returned 404: {\"detail\":\"License key not found\"}"
    const jsonMatch = msg.match(/\{"detail":"([^"]+)"\}/);
    if (jsonMatch && jsonMatch[1]) {
      return mapErrorMessage(jsonMatch[1]);
    }

    // Try to extract a JSON detail field with escaped quotes
    // Format: "Licensing service returned 404: {\"detail\":\"License key not found\"}"
    const escapedJsonMatch = msg.match(/\\"detail\\":\\"([^\\]+)\\"}/);
    if (escapedJsonMatch && escapedJsonMatch[1]) {
      return mapErrorMessage(escapedJsonMatch[1]);
    }

    // Try to extract the server message from the error text after the status code
    // Format: "Licensing service returned 404: License key not found"
    const colonMatch = msg.match(/Licensing service returned \d+:\s*(.+)/);
    if (colonMatch && colonMatch[1]) {
      const serverMsg = colonMatch[1].trim();
      // Remove any JSON wrapping
      const cleanMsg = serverMsg.replace(/^\{?"detail":"?/, '').replace(/"?\}$/, '');
      return mapErrorMessage(cleanMsg);
    }

    return mapErrorMessage(msg);
  }

  if (err && typeof err === 'object' && 'detail' in err) {
    return mapErrorMessage(String((err as { detail: unknown }).detail));
  }

  return mapErrorMessage(String(err));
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
 * L3.2.2: Validates the stored or provided license key against the licensing service.
 *
 * Fast path: returns cached result if available and not expired.
 * Slow path: contacts licensing service and caches the result.
 *
 * On failure, the error message is mapped through the user-friendly error
 * message system (L3.2.1) before being returned to the caller.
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
    return {
      state: LicenseState.Unlicensed,
      days_remaining: 0,
      product_tier: null,
      message: 'Extension not activated. Enter your Name and License Key to activate protection.',
      valid: false,
    };
  }

  // Slow path: contact licensing service
  try {
    const fp = await getOrCreateDeviceFingerprint();
    const result = await apiPost<LicenseValidationResult>('/api/v1/licenses/validate', {
      license_key: key,
      device_fingerprint: fp,
    });

    // L3.2.2: If the server returned valid=false, map the message to user-friendly
    if (!result.valid) {
      return {
        ...result,
        message: mapErrorMessage(result.message),
      };
    }

    // Cache the result
    await setCachedLicenseResult(result);
    return result;
  } catch (err) {
    // If validation fails (offline, server down), fall back to cache or trial
    const errMsg = err instanceof Error ? err.message : String(err);
    console.warn('[Phishtra] License validation failed, checking local state:', errMsg);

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
 * L3.2.2: Activates a license key and binds it to the current device.
 *
 * On failure, the error message is mapped through the user-friendly error
 * message system (L3.2.1) before being returned to the caller.
 */
export async function activateLicense(
  licenseKey: string,
  deviceName?: string,
  name?: string,
): Promise<ActivationResult> {
  const fp = await getOrCreateDeviceFingerprint();
  try {
    const result = await apiPost<ActivationResult>('/api/v1/licenses/activate', {
      license_key: licenseKey,
      device_fingerprint: fp,
      device_name: deviceName ?? undefined,
      name: name ?? undefined,
    });

    if (result.success) {
      // Store the key and cache the result
      clearInMemoryTrialCache();
      await setStoredLicenseKey(licenseKey);
      if (name) {
        await chrome.storage.local.set({ phishtra_license_user_name: name });
      }
      await setCachedLicenseResult({
        state: result.state,
        days_remaining: result.days_remaining,
        product_tier: result.product_tier,
        message: result.message,
        valid: true,
      });
    } else {
      // L3.2.2: Server returned success=false with a message — map it to user-friendly
      return {
        ...result,
        message: mapErrorMessage(result.message),
      };
    }

    return result;
  } catch (err) {
    // L3.2.2: Network or unexpected error — extract and map the message
    const friendlyMessage = extractErrorMessage(err);
    console.warn('[Phishtra] License activation failed:', friendlyMessage);
    return {
      success: false,
      license_key: licenseKey,
      product_tier: 'browser',
      state: LicenseState.Invalid,
      days_remaining: 0,
      message: friendlyMessage,
    };
  }
}

// ── Regeneration ───────────────────────────────────────────────────────────

/**
 * L3.2.2: Regenerates a lost/forgotten license key by email or original key.
 *
 * On failure, the error message is mapped through the user-friendly error
 * message system (L3.2.1) before being returned to the caller.
 */
export async function regenerateLicense(
  email?: string,
  oldLicenseKey?: string,
): Promise<RegenerateResult> {
  try {
    const result = await apiPost<RegenerateResult>('/api/v1/licenses/regenerate', {
      license_key: oldLicenseKey ?? null,
      email: email ?? null,
    });

    if (result.success && result.new_license_key) {
      // Store the new key and clear old cache so next validation re-fetches
      await setStoredLicenseKey(result.new_license_key);
      await clearLicenseCache();
    } else {
      // L3.2.2: Server returned success=false with a message — map it to user-friendly
      return {
        ...result,
        message: mapErrorMessage(result.message),
      };
    }

    return result;
  } catch (err) {
    // L3.2.2: Network or unexpected error — extract and map the message
    const friendlyMessage = extractErrorMessage(err);
    console.warn('[Phishtra] License regeneration failed:', friendlyMessage);
    return {
      success: false,
      new_license_key: null,
      message: friendlyMessage,
    };
  }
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
  const canScan = LicenseState.canScan(result.state) && result.state !== LicenseState.Unlicensed;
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
