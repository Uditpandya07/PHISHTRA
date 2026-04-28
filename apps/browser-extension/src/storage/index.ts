/**
 * Browser extension storage adapter.
 *
 * S7-T5: Implement background service worker scanner service
 *
 * Provides typed wrappers around chrome.storage.local for scan history,
 * scanner configuration, and general extension storage needs.
 *
 * All wrappers use chrome.storage.local exclusively — no data is ever
 * transmitted to external servers.
 */

import type { ScannerConfig } from '../scanner/scanner-config';
import { SCANNER_CONFIG_STORAGE_KEY } from '../scanner/scanner-config';

// ── Generic Storage Helpers ────────────────────────────────────────────────

/**
 * Read a typed value from chrome.storage.local.
 *
 * @param key - The storage key to read.
 * @returns The deserialized value, or undefined if not found.
 */
export async function readFromStorage<T>(key: string): Promise<T | undefined> {
  try {
    const data = await chrome.storage.local.get(key);
    return data[key] as T | undefined;
  } catch {
    return undefined;
  }
}

/**
 * Write a typed value to chrome.storage.local.
 *
 * @param key - The storage key to write.
 * @param value - The value to serialize and store.
 */
export async function writeToStorage<T>(key: string, value: T): Promise<void> {
  try {
    await chrome.storage.local.set({ [key]: value });
  } catch {
    console.warn(`[PhishGuard] Failed to write storage key: ${key}`);
  }
}

/**
 * Remove a key from chrome.storage.local.
 *
 * @param key - The storage key to remove.
 */
export async function removeFromStorage(key: string): Promise<void> {
  try {
    await chrome.storage.local.remove(key);
  } catch {
    console.warn(`[PhishGuard] Failed to remove storage key: ${key}`);
  }
}

// ── Scanner Config Adapter ─────────────────────────────────────────────────

/**
 * Read the persisted scanner configuration.
 *
 * @returns The stored config, or undefined if none exists.
 */
export async function readScannerConfig(): Promise<ScannerConfig | undefined> {
  return readFromStorage<ScannerConfig>(SCANNER_CONFIG_STORAGE_KEY);
}

/**
 * Persist scanner configuration to storage.
 *
 * @param config - The full scanner configuration to store.
 */
export async function writeScannerConfig(config: ScannerConfig): Promise<void> {
  return writeToStorage(SCANNER_CONFIG_STORAGE_KEY, config);
}

// ── Scan History Storage Key ───────────────────────────────────────────────

/** Storage key for scan history (re-exported for convenience). */
export const HISTORY_STORAGE_KEY = 'phishguard_scan_history';

// ── User Rules ─────────────────────────────────────────────────────────────

export * from './user-rules';
