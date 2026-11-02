/**
 * Scanner subsystem barrel export.
 *
 * S7-T5: Implement background service worker scanner service
 *
 * Re-exports all public types, functions, and the ScannerService class
 * from the scanner subsystem for convenient consumption by the background
 * service worker and other modules.
 */

export { ScannerService } from './ScannerService';

export type { ScannerConfig } from './scanner-config';
export { DEFAULT_SCANNER_CONFIG, SCANNER_CONFIG_STORAGE_KEY } from './scanner-config';

export type { ScanHistoryEntry, HistoryStats } from './scan-history';
export {
  loadHistory,
  addHistoryEntry,
  addHistoryEntries,
  clearHistory,
  buildDedupKey,
  generateEntryId,
  MAX_HISTORY_ENTRIES,
  setMaxEntries,
  runRetentionCleanup,
  getHistoryStats,
} from './scan-history';

// S9-T4: Scan history view — paginated history view module
export { getHistoryPage, getHistoryEntryCount } from './history-view';
export type { HistoryPageEntry } from '../shared/messages';
