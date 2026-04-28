/**
 * Scan history persistence module.
 *
 * S7-T5: Implement background service worker scanner service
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
 * - `MAX_HISTORY_ENTRIES` — Maximum number of entries retained
 *
 * # Privacy
 *
 * - History is stored exclusively in chrome.storage.local.
 * - No scan history data is ever transmitted to any external server.
 * - Entries contain the original URL for display in the popup/history UI.
 */

// ── Constants ──────────────────────────────────────────────────────────────

/** Maximum number of scan history entries to retain in storage. */
export const MAX_HISTORY_ENTRIES = 500;

/** Storage key under which the history array is persisted. */
const HISTORY_STORAGE_KEY = 'phishguard_scan_history';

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
 * chrome.storage.local.  If the cache exceeds `MAX_HISTORY_ENTRIES`,
 * the oldest entries are trimmed.
 *
 * @param entry - The scan history entry to persist.
 */
export async function addHistoryEntry(entry: ScanHistoryEntry): Promise<void> {
  // Validate the entry before adding
  if (!isValidHistoryEntry(entry)) {
    console.warn('[PhishGuard] Attempted to add invalid history entry:', entry);
    return;
  }

  // Prepend to cache (newest first)
  _historyCache = [entry, ..._historyCache];

  // Trim to maximum
  if (_historyCache.length > MAX_HISTORY_ENTRIES) {
    _historyCache = _historyCache.slice(0, MAX_HISTORY_ENTRIES);
  }

  // Persist to storage
  try {
    await chrome.storage.local.set({
      [HISTORY_STORAGE_KEY]: _historyCache,
    });
  } catch {
    console.warn('[PhishGuard] Failed to persist scan history');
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
    console.warn('[PhishGuard] Failed to clear scan history from storage');
  }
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
