/**
 * Override log — persistent storage for navigation override decisions.
 *
 * S8-T3: Implement medium-risk continue flow
 * S8-T6: Implement local override log
 *
 * When a user overrides a warning (medium-risk continue, or high/critical
 * deliberate override), the override event is logged to chrome.storage.local
 * so that the user can review their override history in the settings page.
 *
 * # Privacy
 *
 * - The original URL is hashed (SHA-256) before storage — the raw URL is
 *   NEVER stored in the override log.
 * - Only the risk level, matched signal names, and a user-provided reason
 *   (optional) are stored alongside the URL hash.
 * - All data is stored exclusively in chrome.storage.local — never transmitted.
 * - Override log entries are automatically trimmed to MAX_OVERRIDE_LOG_ENTRIES.
 *
 * # Storage Format
 *
 * The override log is stored as a JSON array under a single storage key:
 *   phishguard_override_log
 *
 * Entries are ordered newest-first.
 */
import { readFromStorage, writeToStorage, removeFromStorage } from './index';

// ── Constants ──────────────────────────────────────────────────────────────

/** Storage key for the override log array. */
export const OVERRIDE_LOG_STORAGE_KEY = 'phishguard_override_log';

/**
 * Maximum number of override log entries retained in storage.
 * Prevents unbounded storage growth.
 */
export const MAX_OVERRIDE_LOG_ENTRIES = 200;

// ── Types ──────────────────────────────────────────────────────────────────

/**
 * A single matched signal summary stored in the override log.
 * Contains only the signal name and confidence — no raw matched values.
 */
export interface OverrideLogSignal {
  /** Human-readable signal name (e.g., "Domain Lookalike"). */
  readonly signalName: string;
  /** Confidence score (0.0 – 1.0). */
  readonly confidence: number;
  /** Whether this was a high-confidence match. */
  readonly isHighConfidence: boolean;
}

/**
 * A single override log entry.
 */
export interface OverrideLogEntry {
  /** Unique entry identifier (UUID v4). */
  readonly id: string;
  /** ISO 8601 timestamp of the override event. */
  readonly timestamp: string;
  /**
   * SHA-256 hash of the original URL (hex-encoded).
   * The raw URL is never stored — only its hash for dedup/review.
   */
  readonly urlHash: string;
  /** The risk level at the time of override (e.g., "Medium", "High"). */
  readonly riskLevel: string;
  /** Matched signal summaries at the time of override. */
  readonly matchedSignals: ReadonlyArray<OverrideLogSignal>;
  /**
   * Optional user-provided reason for the override.
   * Free-text string entered by the user when overriding.
   */
  readonly reason: string | null;
  /**
   * Whether the override was for a severe (High/Critical) risk.
   * Severe overrides require deliberate multi-step confirmation.
   */
  readonly isSevere: boolean;
  /**
   * ISO 8601 timestamp of when the override token expired/expires.
   * Null if the override did not require a token (e.g., medium risk).
   */
  readonly tokenExpiry: string | null;
}

// ── In-Memory Cache ────────────────────────────────────────────────────────

/** In-memory cache of the override log (newest-first). */
let _overrideCache: OverrideLogEntry[] | null = null;

// ── Public API ─────────────────────────────────────────────────────────────

/**
 * Load the override log from chrome.storage.local into the in-memory cache.
 *
 * Should be called once during service worker initialization.
 * Safe to call multiple times — reloads from storage on each call.
 */
export async function loadOverrideLog(): Promise<void> {
  try {
    const stored = await readFromStorage<OverrideLogEntry[]>(
      OVERRIDE_LOG_STORAGE_KEY,
    );

    if (Array.isArray(stored) && stored.length > 0) {
      _overrideCache = (stored as OverrideLogEntry[])
        .filter(isValidOverrideEntry)
        .sort(byNewestFirst);
    } else {
      _overrideCache = [];
    }
  } catch {
    // Storage read failed — start with an empty cache
    _overrideCache = [];
  }
}

/**
 * Get all cached override log entries (newest-first).
 *
 * Loads from storage first if the cache has not been populated.
 *
 * @returns A shallow copy of the current override log.
 */
export async function getOverrideLog(): Promise<OverrideLogEntry[]> {
  if (_overrideCache === null) {
    await loadOverrideLog();
  }
  return [...(_overrideCache ?? [])];
}

/**
 * Append a new override log entry and persist to storage.
 *
 * The entry is added to the in-memory cache and persisted to
 * chrome.storage.local.  If the cache exceeds MAX_OVERRIDE_LOG_ENTRIES,
 * the oldest entries are trimmed.
 *
 * @param entry - The override log entry to persist.
 */
export async function addOverrideLogEntry(
  entry: OverrideLogEntry,
): Promise<void> {
  // Validate the entry before adding
  if (!isValidOverrideEntry(entry)) {
    console.warn(
      '[PhishGuard] Attempted to add invalid override log entry:',
      (entry as Record<string, unknown>).id ?? '(unknown)',
    );
    return;
  }

  // Ensure cache is loaded
  if (_overrideCache === null) {
    await loadOverrideLog();
  }

  // Prepend to cache (newest-first)
  _overrideCache = [entry, ...(_overrideCache ?? [])];

  // Trim to maximum
  if (_overrideCache.length > MAX_OVERRIDE_LOG_ENTRIES) {
    _overrideCache = _overrideCache.slice(0, MAX_OVERRIDE_LOG_ENTRIES);
  }

  // Persist to storage
  await writeToStorage(OVERRIDE_LOG_STORAGE_KEY, _overrideCache);
}

/**
 * Clear all override log entries from memory and storage.
 */
export async function clearOverrideLog(): Promise<void> {
  _overrideCache = [];
  await removeFromStorage(OVERRIDE_LOG_STORAGE_KEY);
}

/**
 * Get the number of override log entries (for testing/inspection).
 *
 * @returns The count of entries in the cache, or 0 if not loaded.
 */
export function overrideLogCount(): number {
  return _overrideCache?.length ?? 0;
}

// ── URL Hashing ────────────────────────────────────────────────────────────

/**
 * Compute a SHA-256 hash of a URL string for privacy-safe logging.
 *
 * Uses the Web Crypto API (SubtleCrypto) which is available in MV3
 * service workers and extension pages.
 *
 * @param url - The URL string to hash.
 * @returns A hex-encoded SHA-256 digest.
 */
export async function hashUrl(url: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(url.normalize('NFKC'));

  const hashBuffer = await crypto.subtle.digest('SHA-256', data);

  // Convert ArrayBuffer to hex string
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

// ── Entry ID Generation ────────────────────────────────────────────────────

/**
 * Generate a unique entry ID for an override log entry.
 *
 * Uses crypto.randomUUID() when available, with a fallback.
 *
 * @returns A string unique identifier.
 */
export function generateOverrideEntryId(): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return crypto.randomUUID();
  }

  // Fallback: Math.random-based UUID v4
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

// ── Internal Helpers ───────────────────────────────────────────────────────

/**
 * Type guard: validates that an unknown value is a valid OverrideLogEntry.
 */
function isValidOverrideEntry(value: unknown): value is OverrideLogEntry {
  if (value === null || typeof value !== 'object') return false;

  const entry = value as Record<string, unknown>;

  return (
    typeof entry.id === 'string' &&
    entry.id.length > 0 &&
    typeof entry.timestamp === 'string' &&
    entry.timestamp.length > 0 &&
    typeof entry.urlHash === 'string' &&
    entry.urlHash.length > 0 &&
    typeof entry.riskLevel === 'string' &&
    entry.riskLevel.length > 0 &&
    Array.isArray(entry.matchedSignals) &&
    entry.matchedSignals.every(isValidSignal) &&
    (entry.reason === null || typeof entry.reason === 'string') &&
    typeof entry.isSevere === 'boolean' &&
    (entry.tokenExpiry === null || typeof entry.tokenExpiry === 'string')
  );
}

/**
 * Type guard: validates that an unknown value is a valid OverrideLogSignal.
 */
function isValidSignal(value: unknown): value is OverrideLogSignal {
  if (value === null || typeof value !== 'object') return false;

  const signal = value as Record<string, unknown>;

  return (
    typeof signal.signalName === 'string' &&
    typeof signal.confidence === 'number' &&
    signal.confidence >= 0 &&
    signal.confidence <= 1 &&
    typeof signal.isHighConfidence === 'boolean'
  );
}

/**
 * Sort comparator: newest-first by `timestamp`.
 */
function byNewestFirst(a: OverrideLogEntry, b: OverrideLogEntry): number {
  return b.timestamp.localeCompare(a.timestamp);
}
