/**
 * Scan history persistence module.
 *
 * S7-T5: Implement background service worker scanner service
 * S9-T2: Added `setMaxEntries(n)`, `runRetentionCleanup()`, `getHistoryStats()`,
 *        and configurable max entries trimming in `addHistoryEntry`.
 *
 * Manages the in-memory scan history cache and persists entries to
 * chrome.storage.local.  Provides a simple CRUD-like interface:
 *
 * - `loadHistory()` — Load persisted history into the in-memory cache
 * - `getHistory()` — Return all cached entries (newest-first)
 * - `addHistoryEntry(entry)` — Persist a new entry
 * - `clearHistory()` — Clear all history from storage and cache
 * - `buildDedupKey(url, tabId)` — Construct a dedup cache key
 * - `generateEntryId()` — Generate a unique entry ID
 * - `MAX_HISTORY_ENTRIES` — Default maximum number of entries retained
 * - `setMaxEntries(n)` — Update max entries threshold (S9-T2)
 * - `runRetentionCleanup(maxEntryCount, retentionDays)` — Enforce retention
 *   policy (S9-T2)
 * - `getHistoryStats()` — Return count summary of all entries (S9-T2)
 *
 * # Privacy
 *
 * - History is stored exclusively in chrome.storage.local.
 * - No scan history data is ever transmitted to any external server.
 * - Entries contain the original URL for display in the popup/history UI.
 */

// ── Constants ──────────────────────────────────────────────────────────────

/** Default maximum number of scan history entries to retain in storage. */
export const MAX_HISTORY_ENTRIES = 500;

/** Storage key under which the history array is persisted. */
const HISTORY_STORAGE_KEY = 'phishtra_scan_history';

/** Current max entries threshold (mutable, updated from config). */
let _maxEntries = MAX_HISTORY_ENTRIES;

// ── Types ──────────────────────────────────────────────────────────────────

import type { ScanResult } from '../wasm/wasm-types';

/**
 * A single entry in the scan history log.
 */
export interface ScanHistoryEntry {
  /** Unique entry identifier (UUID v4 format string). */
  readonly id: string;
  /** The original input URL that was scanned. */
  readonly inputUrl: string;
  /** Normalized host extracted from the URL (for display). */
  readonly normalizedHost: string;
  /** The tab ID from which the scan originated (0 if unknown). */
  readonly tabId: number;
  /** Deduplication key (url:tabId). */
  readonly dedupKey: string;
  /** ISO 8601 timestamp of when the scan was performed. */
  readonly scannedAt: string;
  /** Duration of the scan in milliseconds. */
  readonly scanDurationMs: number;
  /** Whether the scan completed successfully. */
  readonly success: boolean;
  /** Error message if the scan failed (null on success). */
  readonly error: string | null;
  /** The scan result (null if the scan failed). */
  readonly result: ScanResult | null;
}

/**
 * Summary statistics for the scan history.
 * S9-T2: Used by the settings page to display history stats.
 */
export interface HistoryStats {
  /** Total number of history entries. */
  readonly totalEntries: number;
  /** Number of entries from today. */
  readonly todayEntries: number;
  /** Number of entries that were blocked (high/critical risk). */
  readonly blockedEntries: number;
  /** Number of entries that were warned (medium risk). */
  readonly warnedEntries: number;
  /** Number of entries that were safe (safe/low risk). */
  readonly safeEntries: number;
  /** Number of entries that resulted in scan errors. */
  readonly errorEntries: number;
}

// ── In-Memory Cache ────────────────────────────────────────────────────────

/** In-memory cache of scan history entries (newest-first). */
let _historyCache: ScanHistoryEntry[] = [];

// ── Public API ─────────────────────────────────────────────────────────────

/**
 * Load scan history from chrome.storage.local into the in-memory cache.
 *
 * Should be called once during service worker initialization.
 * Safe to call multiple times — subsequent calls reload from storage.
 */
export async function loadHistory(): Promise<void> {
  try {
    const data = await chrome.storage.local.get(HISTORY_STORAGE_KEY);
    const stored = data[HISTORY_STORAGE_KEY] as ScanHistoryEntry[] | undefined;

    if (Array.isArray(stored) && stored.length > 0) {
      // Validate and filter out malformed entries
      _historyCache = stored
        .filter(isValidHistoryEntry)
        .sort(byNewestFirst);
    } else {
      _historyCache = [];
    }
  } catch {
    // Storage read failed — start with an empty cache
    _historyCache = [];
  }
}

/**
 * Get all cached scan history entries (newest-first).
 *
 * @returns A shallow copy of the current history cache.
 */
export function getHistory(): ScanHistoryEntry[] {
  return [..._historyCache];
}

/**
 * Persist a new scan history entry.
 *
 * The entry is added to the in-memory cache and persisted to
 * chrome.storage.local.  If the cache exceeds `_maxEntries`,
 * the oldest entries are trimmed.
 *
 * @param entry - The scan history entry to persist.
 */
export async function addHistoryEntry(entry: ScanHistoryEntry): Promise<void> {
  // Validate the entry before adding
  if (!isValidHistoryEntry(entry)) {
    console.warn('[Phishtra] Attempted to add invalid history entry:', entry);
    return;
  }

  // Prepend to cache (newest first)
  _historyCache = [entry, ..._historyCache];

  // S9-T2: Trim to configurable max entries
  if (_historyCache.length > _maxEntries) {
    _historyCache = _historyCache.slice(0, _maxEntries);
  }

  // Persist to storage
  try {
    await chrome.storage.local.set({
      [HISTORY_STORAGE_KEY]: _historyCache,
    });
  } catch {
    console.warn('[Phishtra] Failed to persist scan history');
  }
}

/**
 * Persist multiple scan history entries in a single batch.
 *
 * Prepends all valid entries to the cache in one operation and updates
 * storage with a single chrome.storage.local.set call. This avoids
 * throttling and event loop freezes during bulk URL scanning.
 *
 * @param entries - Array of scan history entries to persist.
 */
export async function addHistoryEntries(entries: ScanHistoryEntry[]): Promise<void> {
  if (!entries || entries.length === 0) return;
  const valid = entries.filter(isValidHistoryEntry);
  if (valid.length === 0) return;

  _historyCache = [...valid, ..._historyCache];
  if (_historyCache.length > _maxEntries) {
    _historyCache = _historyCache.slice(0, _maxEntries);
  }

  try {
    await chrome.storage.local.set({
      [HISTORY_STORAGE_KEY]: _historyCache,
    });
  } catch {
    console.warn('[Phishtra] Failed to persist scan history batch');
  }
}

/**
 * Clear all scan history from memory and storage.
 */
export async function clearHistory(): Promise<void> {
  _historyCache = [];

  try {
    await chrome.storage.local.remove(HISTORY_STORAGE_KEY);
  } catch {
    console.warn('[Phishtra] Failed to clear scan history from storage');
  }
}

/**
 * Update the configurable maximum entries threshold.
 *
 * S9-T2: Called from ScannerService when the config changes, so that
 * new entries are trimmed to the user's preferred limit.
 *
 * @param maxEntries - New maximum entries value.
 */
export function setMaxEntries(maxEntries: number): void {
  _maxEntries = maxEntries;

  // Immediately trim the cache if it exceeds the new limit
  if (_historyCache.length > _maxEntries) {
    _historyCache = _historyCache.slice(0, _maxEntries);

    // Persist the trimmed cache asynchronously
    chrome.storage.local.set({
      [HISTORY_STORAGE_KEY]: _historyCache,
    }).catch(() => {
      // Best-effort persistence
    });
  }
}

/**
 * Run retention cleanup: remove entries older than `retentionDays` and
 * trim to at most `maxEntries`.
 *
 * S9-T2: Called on service worker startup and after config changes to
 * enforce the user's retention policy.
 *
 * @param maxEntries - Maximum number of entries to retain.
 * @param retentionDays - Number of days of history to keep (minimum 1).
 * @returns The number of entries removed.
 */
export async function runRetentionCleanup(
  maxEntries: number,
  retentionDays: number,
): Promise<number> {
  const beforeCount = _historyCache.length;

  // 1. Filter by retention days
  const cutoffMs = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
  const cutoffIso = new Date(cutoffMs).toISOString();

  _historyCache = _historyCache.filter((entry) => {
    return entry.scannedAt >= cutoffIso;
  });

  // 2. Trim to max entries
  if (_historyCache.length > maxEntries) {
    _historyCache = _historyCache.slice(0, maxEntries);
  }

  // 3. Update the mutable max entries threshold
  _maxEntries = maxEntries;

  // 4. Persist the cleaned cache
  try {
    await chrome.storage.local.set({
      [HISTORY_STORAGE_KEY]: _historyCache,
    });
  } catch {
    console.warn('[Phishtra] Failed to persist cleaned history');
  }

  const removedCount = beforeCount - _historyCache.length;

  return removedCount;
}

/**
 * Get summary statistics for the scan history cache.
 *
 * S9-T2: Used by the settings page to display history stats without
 * exposing full entry data to the settings UI.
 *
 * @returns A `HistoryStats` summary object.
 */
export function getHistoryStats(): HistoryStats {
  const now = new Date();
  const todayStart = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  ).toISOString();

  let todayEntries = 0;
  let blockedEntries = 0;
  let warnedEntries = 0;
  let safeEntries = 0;
  let errorEntries = 0;

  for (const entry of _historyCache) {
    // Count today's entries
    if (entry.scannedAt >= todayStart) {
      todayEntries++;
    }

    // Categorize by result
    if (!entry.success) {
      errorEntries++;
      continue;
    }

    if (!entry.result) {
      errorEntries++;
      continue;
    }

    const riskLevel = entry.result.decision.risk_level;

    switch (riskLevel) {
      case 'Safe':
      case 'Low':
        safeEntries++;
        break;
      case 'Medium':
        warnedEntries++;
        break;
      case 'High':
      case 'Critical':
        blockedEntries++;
        break;
      default:
        // Unknown risk level — count as error for stats
        errorEntries++;
        break;
    }
  }

  return {
    totalEntries: _historyCache.length,
    todayEntries,
    blockedEntries,
    warnedEntries,
    safeEntries,
    errorEntries,
  };
}

// ── Utility Functions ──────────────────────────────────────────────────────

/**
 * Build a deduplication cache key from a URL and tab ID.
 *
 * @param url - The URL string.
 * @param tabId - The tab ID (0 if no tab context).
 * @returns A dedup key string in the format `url:tabId`.
 */
export function buildDedupKey(url: string, tabId: number): string {
  return `${url}:${tabId}`;
}

/**
 * Generate a unique entry ID.
 *
 * Uses `crypto.randomUUID()` when available (MV3 service worker),
 * with a fallback to Math.random() for environments where crypto is
 * not available (e.g., some test runners).
 *
 * @returns A string unique identifier.
 */
export function generateEntryId(): string {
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
 * Type guard: validates that an unknown value is a `ScanHistoryEntry`.
 */
function isValidHistoryEntry(value: unknown): value is ScanHistoryEntry {
  if (value === null || typeof value !== 'object') return false;

  const entry = value as Record<string, unknown>;

  return (
    typeof entry.id === 'string' &&
    entry.id.length > 0 &&
    typeof entry.inputUrl === 'string' &&
    typeof entry.normalizedHost === 'string' &&
    typeof entry.tabId === 'number' &&
    typeof entry.dedupKey === 'string' &&
    typeof entry.scannedAt === 'string' &&
    typeof entry.scanDurationMs === 'number' &&
    typeof entry.success === 'boolean' &&
    (entry.error === null || typeof entry.error === 'string') &&
    (entry.result === null || typeof entry.result === 'object')
  );
}

/**
 * Sort comparator: newest-first by `scannedAt` timestamp.
 */
function byNewestFirst(a: ScanHistoryEntry, b: ScanHistoryEntry): number {
  return b.scannedAt.localeCompare(a.scannedAt);
}
