/**
 * License state constants and types for Phishtra Browser Extension.
 *
 * This module mirrors the Rust `pg-license` types so the browser extension
 * can check and display license state without needing the WASM licensing
 * client. The canonical source of truth is `crates/pg-license/src/types.rs`.
 *
 * S6_75-T5, T6, T7, T8: License enforcement, activation, regeneration, and UI indicators.
 */

/**
 * Build-time global injected by esbuild's `define` option.
 * Declared here for strict TypeScript compatibility.
 */
declare const LICENSING_SERVICE_URL_BUILD: string | undefined;

// ── License State ──────────────────────────────────────────────────────────

export enum LicenseState {
  /** No license key has been configured or entered by the user. */
  Unlicensed = 'unlicensed',
  /** License is within the 30-day free trial window and active. */
  TrialActive = 'trial_active',
  /** The 30-day free trial has expired and no paid license was activated. */
  TrialExpired = 'trial_expired',
  /** A valid, paid license is active. */
  Licensed = 'licensed',
  /** License is active but within 7 days of expiry (including 7-day developer trials). */
  ExpiringSoon = 'expiring_soon',
  /** The license has expired after the 30-day period. */
  Expired = 'expired',
  /** The license key is invalid, revoked, or has been regenerated. */
  Invalid = 'invalid',
}

export namespace LicenseState {
  export function canScan(state: LicenseState): boolean {
    return (
      state === LicenseState.TrialActive ||
      state === LicenseState.Licensed ||
      state === LicenseState.ExpiringSoon ||
      (state as string) === 'active'
    );
  }

  export function isLocked(state: LicenseState): boolean {
    return !canScan(state);
  }

  export function label(state: LicenseState): string {
    switch (state) {
      case LicenseState.Unlicensed:
        return 'Unlicensed';
      case LicenseState.TrialActive:
        return 'Trial Active';
      case LicenseState.TrialExpired:
        return 'Trial Expired';
      case LicenseState.Licensed:
        return 'Licensed';
      case LicenseState.ExpiringSoon:
        return 'Active (Expiring Soon)';
      case LicenseState.Expired:
        return 'Expired';
      case LicenseState.Invalid:
        return 'Invalid';
    }
  }

  /** CSS color class to use for each state's badge. */
  export function badgeClass(state: LicenseState): string {
    switch (state) {
      case LicenseState.Licensed:
        return 'badge-success';
      case LicenseState.TrialActive:
      case LicenseState.ExpiringSoon:
        return 'badge-info';
      case LicenseState.Unlicensed:
      case LicenseState.TrialExpired:
      case LicenseState.Expired:
        return 'badge-warning';
      case LicenseState.Invalid:
        return 'badge-error';
    }
  }
}

// ── License Validation Result ──────────────────────────────────────────────

export interface LicenseValidationResult {
  readonly state: LicenseState;
  readonly days_remaining: number;
  readonly product_tier: string | null;
  readonly message: string;
  /**
   * Whether the license/trial is currently valid.
   *
   * This field is populated by the backend's ValidateLicenseResponse.valid
   * field. When false, the message field contains the reason for invalidity.
   * Defaults to true for locally-derived results (e.g., trial state) where
   * the server was not contacted.
   */
  readonly valid?: boolean;
}

// ── Activation / Regeneration Results ──────────────────────────────────────

export interface ActivationResult {
  readonly success: boolean;
  readonly license_key: string;
  readonly product_tier: string;
  readonly state: LicenseState;
  readonly days_remaining: number;
  readonly message: string;
}

export interface RegenerateResult {
  readonly success: boolean;
  readonly new_license_key: string | null;
  readonly message: string;
}

// ── L2.3: Trial API Types ──────────────────────────────────────────────────

/**
 * L2.3.1: Response from POST /api/v1/trials/start.
 *
 * The server creates a trial record and returns a signed JWT token
 * that the extension stores locally for subsequent validation.
 */
export interface TrialStartResponse {
  /** Signed JWT token encoding the trial start/end dates and device fingerprint. */
  readonly trial_token: string;
  /** ISO-8601 timestamp of when the trial expires. */
  readonly expires_at: string;
  /** Number of days remaining in the trial period. */
  readonly days_remaining: number;
}

/**
 * L2.3.1: Response from POST /api/v1/trials/validate.
 *
 * The server validates the signed JWT token and returns the current
 * trial state.
 */
export interface TrialValidateResponse {
  /** Whether the trial token is valid and not expired. */
  readonly valid: boolean;
  /** Number of days remaining in the trial period. */
  readonly days_remaining: number;
  /** Current trial state: "trial_active" or "trial_expired". */
  readonly state: 'trial_active' | 'trial_expired';
  /** Human-readable message describing the trial state. */
  readonly message: string;
}

// ── Storage keys ───────────────────────────────────────────────────────────

export const LICENSE_STORAGE_KEYS = {
  LICENSE_KEY: 'phishtra_license_key',
  CACHED_STATE: 'phishtra_license_cached_state',
  CACHED_RESULT: 'phishtra_license_cached_result',
  CACHE_TIMESTAMP: 'phishtra_license_cache_timestamp',
  DEVICE_FINGERPRINT: 'phishtra_device_fingerprint',
  /** L2.3.1: Signed JWT token returned by the server-side trial start endpoint. */
  TRIAL_TOKEN: 'phishtra_trial_token',
  /** L2.3.1: Local trial start timestamp (fallback when server is unreachable). */
  TRIAL_START: 'phishtra_trial_start',
  /** L2.3.1: HMAC signature of the local trial start timestamp (tamper-resistant). */
  TRIAL_START_SIG: 'phishtra_trial_start_sig',
  /** L2.3.1: HMAC signing key used to protect the local trial timestamp. */
  TRIAL_HMAC_KEY: 'phishtra_trial_hmac_key',
  /**
   * L2.4.4: Flag indicating that a trial was ever started on this device.
   *
   * Used to distinguish between "first offline launch" (no trial ever started)
   * and "tampered timestamp" (trial was started but HMAC verification failed).
   * When this flag is true but getVerifiedTrialStart() returns null, the trial
   * is treated as expired (L2.4.4).
   */
  TRIAL_STARTED: 'phishtra_trial_started',
} as const;


/** Default TTL for cached validation (15 seconds so admin revocations propagate immediately). */
export const CACHE_TTL_MS = 15 * 1000;

/**
 * Licensing service base URL.
 *
 * This value is replaced at build time by esbuild's `define` option.
 * - Development: defaults to empty (no licensing server)
 * - Production: set via `LICENSING_SERVICE_URL` env variable at build time
 *
 * To override at build time:
 *   LICENSING_SERVICE_URL=https://your-server.com npm run build
 *
 * NOTE: Temporarily set to empty string to prevent the browser from
 * showing an HTTP Basic Authentication dialog when no licensing server
 * is running on localhost:8080.
 */
export const LICENSING_SERVICE_URL: string =
  (typeof LICENSING_SERVICE_URL_BUILD !== 'undefined' && LICENSING_SERVICE_URL_BUILD
    ? LICENSING_SERVICE_URL_BUILD
    : 'https://16.178.181.11.sslip.io');


