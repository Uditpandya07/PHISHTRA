/**
 * Scanner configuration types, defaults, and storage keys.
 *
 * S7-T5: Implement background service worker scanner service
 * S9-T2: Extended with settings page fields — recordHistory, enableNotifications,
 *        enableContentScript, historyRetentionDays, maxHistoryEntries.
 *
 * Defines the shape of the `ScannerConfig` object that controls how the
 * scanner behaves (auto-scan, thresholds, debugging, deduplication).
 *
 * # Privacy
 *
 * - Config values are only persisted locally via chrome.storage.local.
 * - No configuration data is transmitted to any external server.
 */
import { RiskLevel } from '../wasm/wasm-types';

// ── Constants ──────────────────────────────────────────────────────────────

/** Minimum allowed history retention days. */
export const MIN_RETENTION_DAYS = 1;

/** Maximum allowed history retention days. */
export const MAX_RETENTION_DAYS = 90;

/** Default history retention days. */
export const DEFAULT_RETENTION_DAYS = 30;

/** Minimum allowed max history entries. */
export const MIN_HISTORY_ENTRIES = 10;

/** Maximum allowed max history entries. */
export const MAX_HISTORY_ENTRIES = 2000;

/** Default max history entries. */
export const DEFAULT_MAX_HISTORY_ENTRIES = 500;

// ── ScannerConfig ──────────────────────────────────────────────────────────

/**
 * Configuration options for the URL scanner service.
 */
export interface ScannerConfig {
  /** Master switch — whether URL scanning is enabled at all. */
  readonly scanEnabled: boolean;

  /** Automatically scan pages as they load / navigate. */
  readonly autoScanPages: boolean;

  /** Automatically scan links discovered on pages via content script. */
  readonly autoScanLinks: boolean;

  /**
   * Whether to record scan results in the local history log.
   * S9-T2: Settings page toggle.
   */
  readonly recordHistory: boolean;

  /**
   * Whether to show browser notifications for risky scan results.
   * S9-T2: Settings page toggle.
   */
  readonly enableNotifications: boolean;

  /**
   * Whether content scripts should extract and send URLs from pages
   * for automatic scanning.
   * S9-T2: Settings page toggle.
   */
  readonly enableContentScript: boolean;

  /**
   * The risk level at which the scanner should block navigation.
   * URLs whose risk level meets or exceeds this value will trigger
   * interception.
   */
  readonly blockThreshold: RiskLevel;

  /** Show an interstitial warning page for Medium-risk URLs. */
  readonly warnOnMedium: boolean;

  /** Allow the user to override a blocked warning page. */
  readonly allowOverride: boolean;

  /**
   * Tab-scoped deduplication interval (ms).  The same URL scanned in the
   * same tab within this window will return the cached result without
   * re-scanning.
   */
  readonly dedupIntervalMs: number;

  /** Enable verbose debug console logging. */
  readonly debugMode: boolean;

  /**
   * Number of days to retain scan history entries.
   * Entries older than this are cleaned up on startup and after each scan.
   * Valid range: MIN_RETENTION_DAYS (1) to MAX_RETENTION_DAYS (90).
   * S9-T2: Settings page slider.
   */
  readonly historyRetentionDays: number;

  /**
   * Maximum number of scan history entries to retain.
   * When exceeded, oldest entries are removed first.
   * Valid range: MIN_HISTORY_ENTRIES (10) to MAX_HISTORY_ENTRIES (2000).
   * S9-T2: Settings page dropdown.
   */
  readonly maxHistoryEntries: number;
}

// ── Default Configuration ──────────────────────────────────────────────────

export const DEFAULT_SCANNER_CONFIG: ScannerConfig = {
  scanEnabled: true,
  autoScanPages: true,
  autoScanLinks: true,
  recordHistory: true,
  enableNotifications: false,
  enableContentScript: true,
  blockThreshold: RiskLevel.High,
  warnOnMedium: true,
  allowOverride: true,
  dedupIntervalMs: 30_000, // 30 seconds
  debugMode: false,
  historyRetentionDays: DEFAULT_RETENTION_DAYS,
  maxHistoryEntries: DEFAULT_MAX_HISTORY_ENTRIES,
};

// ── Storage Keys ───────────────────────────────────────────────────────────

/** Key under which the scanner config is persisted in chrome.storage.local. */
export const SCANNER_CONFIG_STORAGE_KEY = 'phishguard_scanner_config';

/** Key under which the last config update timestamp is stored. */
export const SCANNER_CONFIG_UPDATED_KEY = 'phishguard_scanner_config_updated';
