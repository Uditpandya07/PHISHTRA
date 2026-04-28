/**
 * Scanner configuration types, defaults, and storage keys.
 *
 * S7-T5: Implement background service worker scanner service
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
}

// ── Default Configuration ──────────────────────────────────────────────────

export const DEFAULT_SCANNER_CONFIG: ScannerConfig = {
  scanEnabled: true,
  autoScanPages: true,
  autoScanLinks: true,
  blockThreshold: RiskLevel.High,
  warnOnMedium: true,
  allowOverride: true,
  dedupIntervalMs: 30_000, // 30 seconds
  debugMode: false,
};

// ── Storage Keys ───────────────────────────────────────────────────────────

/** Key under which the scanner config is persisted in chrome.storage.local. */
export const SCANNER_CONFIG_STORAGE_KEY = 'phishguard_scanner_config';

/** Key under which the last config update timestamp is stored. */
export const SCANNER_CONFIG_UPDATED_KEY = 'phishguard_scanner_config_updated';
