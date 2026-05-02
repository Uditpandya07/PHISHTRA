/**
 * Social adaptor registry — lifecycle manager for platform-specific adaptors.
 *
 * S11-T4: Proactive Social App Adaptors — manages discovery, initialisation,
 * URL extraction, and destruction of all social/messaging platform adaptors.
 *
 * # Architecture
 *
 * The registry acts as a central coordinator:
 * 1. On `initialize()`, it detects which social platforms are present in the
 *    current page by calling `detect()` on each registered adaptor.
 * 2. Adaptors with `isActive: true` are initialised with the shared
 *    `extractTextUrls()` function.
 * 3. On `extractUrls()`, all active adaptors are polled for newly discovered
 *    URLs. Results are collected into a unified `ExtractionResult`.
 * 4. On `destroy()`, all active adaptors are torn down.
 *
 * # Extensibility
 *
 * New adaptors are added by extending `BaseSocialAdaptor` and registering
 * them in the `adaptors` array in the constructor. No other changes are needed.
 *
 * # Privacy
 *
 * - Only extracted URL strings are returned — surrounding message text is
 *   discarded.
 * - No raw message content is logged or persisted.
 * - Each adaptor is destroyed when the registry is destroyed.
 */

import { BaseSocialAdaptor, type ExtractTextUrlsFn } from './base-adaptor';
import { WhatsappAdaptor } from './whatsapp-adaptor';
import { GmailAdaptor } from './gmail-adaptor';
import { TelegramAdaptor } from './telegram-adaptor';
import {
  SocialPlatform,
  type DetectionResult,
  type ExtractionResult,
  type DetectedUrlInfo,
  type SocialAdaptorConfig,
  DEFAULT_SOCIAL_ADAPTOR_CONFIG,
} from './types';
import { SeenUrlSet } from '../seen-url-set';
import { DomScanner } from '../dom-scanner';

// ── URL Discovery Callback ──────────────────────────────────────────────────

/**
 * Callback type invoked when social adaptors discover new URLs.
 *
 * @param platform - Which platform discovered the URLs.
 * @param urls - The newly-discovered DetectedUrlInfo objects.
 */
export type SocialUrlDiscoveryCallback = (
  platform: SocialPlatform,
  urls: DetectedUrlInfo[],
) => void;

// ── Social Adaptor Manager ─────────────────────────────────────────────────

/**
 * Manages the lifecycle of all social/messaging platform adaptors.
 *
 * Usage:
 * ```ts
 * const manager = new SocialAdaptorManager(extractTextUrls);
 *
 * // Detect and initialise relevant adaptors for this page
 * const platformStates = manager.initialize();
 *
 * // Periodically or on user action, extract URLs from active adaptors
 * const result = manager.extractAllUrls();
 *
 * // On page unload
 * manager.destroy();
 * ```
 */
export class SocialAdaptorManager {
  /**
   * All registered adaptors, whether active or not.
   */
  private readonly _adaptors: BaseSocialAdaptor[];

  /**
   * Subset of adaptors that are currently active on this page.
   */
  private readonly _activeAdaptors: Map<SocialPlatform, BaseSocialAdaptor> =
    new Map();

  /**
   * Whether the manager has been initialised.
   */
  private _initialized = false;

  /**
   * Whether the manager has been destroyed.
   */
  private _destroyed = false;

  /**
   * Callback invoked when URLs are discovered by an adaptor's
   * MutationObserver (i.e., real-time discovery).
   */
  private _discoveryCallback: SocialUrlDiscoveryCallback | null = null;

  /**
   * Current configuration for all adaptors.
   */
  private _config: SocialAdaptorConfig;

  /**
   * Sprint 3 Task 3.5: Shared DomScanner instance.
   *
   * When set, active adaptors use the DomScanner's single MutationObserver
   * instead of creating their own. This reduces the total number of
   * MutationObservers from N+1 to exactly 1.
   *
   * Set via `setDomScanner()` before calling `initialize()`.
   */
  private _domScanner: DomScanner | null = null;

  constructor(config?: Partial<SocialAdaptorConfig>, seenUrlSet?: SeenUrlSet) {
    this._config = { ...DEFAULT_SOCIAL_ADAPTOR_CONFIG, ...config };

    // Register all adaptors here.
    // To add a new platform adaptor, import it above and add to this array.
    // Sprint 2 (P9): Pass the shared SeenUrlSet to each adaptor for
    // cross-module deduplication.
    this._adaptors = [
      new WhatsappAdaptor(this._config, seenUrlSet),
      new GmailAdaptor(this._config, seenUrlSet),
      new TelegramAdaptor(this._config, seenUrlSet),
    ];
  }

  // ── Properties ──────────────────────────────────────────────────────────

  /**
   * Whether the manager has been initialised and is usable.
   */
  get isInitialized(): boolean {
    return this._initialized && !this._destroyed;
  }

  /**
   * Whether the manager has been destroyed.
   */
  get isDestroyed(): boolean {
    return this._destroyed;
  }

  /**
   * The set of platform adaptors that are active on the current page.
   */
  get activePlatforms(): readonly SocialPlatform[] {
    return Array.from(this._activeAdaptors.keys());
  }

  /**
   * The set of platforms that were detected but did NOT activate.
   */
  get inactivePlatforms(): SocialPlatform[] {
    return this._adaptors
      .filter((a) => !this._activeAdaptors.has(a.platform))
      .map((a) => a.platform);
  }

  /**
   * Sprint 3 Task 3.5: Set the shared DomScanner instance.
   *
   * When set, active adaptors use the DomScanner's single MutationObserver
   * instead of creating their own. This reduces the total number of
   * MutationObservers from N+1 to exactly 1.
   *
   * Call this BEFORE `initialize()` so the DomScanner is available when
   * adaptors are initialized.
   *
   * @param domScanner - The shared DomScanner instance.
   */
  setDomScanner(domScanner: DomScanner): void {
    this._domScanner = domScanner;
  }

  /**
   * Register a callback for real-time URL discovery.
   *
   * This is called when an adaptor's MutationObserver detects new URLs
   * appearing in the DOM (e.g., a new message bubble arrives).
   *
   * @param callback - The callback to invoke with discovered URLs.
   */
  setDiscoveryCallback(callback: SocialUrlDiscoveryCallback): void {
    this._discoveryCallback = callback;
  }

  /**
   * Update the configuration for all adaptors at runtime.
   *
   * @param config - Partial configuration to merge.
   */
  updateConfig(config: Partial<SocialAdaptorConfig>): void {
    this._config = { ...this._config, ...config };

    for (const adaptor of this._activeAdaptors.values()) {
      adaptor.updateConfig(this._config);
    }
  }

  // ── Detection ───────────────────────────────────────────────────────────

  /**
   * Detect which platforms are active on the current page.
   *
   * Returns a map of platform → DetectionResult for all registered adaptors.
   * This is called by `initialize()` and can also be called independently
   * for diagnostics.
   *
   * @returns Record of detection results per platform.
   */
  detectPlatforms(): Record<SocialPlatform, DetectionResult> {
    const results: Partial<Record<SocialPlatform, DetectionResult>> = {};

    for (const adaptor of this._adaptors) {
      results[adaptor.platform] = adaptor.detect();
    }

    return results as Record<SocialPlatform, DetectionResult>;
  }

  // ── Initialization ──────────────────────────────────────────────────────

  /**
   * Detect and initialise adaptors for the current page.
   *
   * Step 1: Run `detect()` on every registered adaptor.
   * Step 2: For adaptors where `isActive: true`, call `initialize()`.
   * Step 3: Store active adaptors in `_activeAdaptors` Map.
   *
   * @param extractTextUrls - The shared URL extraction function.
   * @returns A record with detection results for all platforms.
   */
  initialize(extractTextUrls: ExtractTextUrlsFn): Record<
    SocialPlatform,
    DetectionResult
  > {
    if (this._initialized || this._destroyed) {
      // Return a copy of the current state
      return this._buildDetectionResultRecord();
    }

    this._initialized = true;

    const detectionResults: Partial<Record<SocialPlatform, DetectionResult>> = {};

    for (const adaptor of this._adaptors) {
      const result = adaptor.detect();
      detectionResults[adaptor.platform] = result;

      if (result.isActive && result.confidence >= 0.5) {
        // Wire the adaptor's discovery callback to the manager's callback.
        // When the adaptor detects new URLs via MutationObserver, the
        // manager's callback is invoked with the platform tag.
        if (this._discoveryCallback) {
          const platform = adaptor.platform;
          const callback = this._discoveryCallback;
          adaptor.setDiscoveryCallback((urls) => {
            callback(platform, urls);
          });
        }

        // Sprint 3 Task 3.5: Pass the shared DomScanner to the adaptor
        // before initialization. If a DomScanner is available, the adaptor
        // will register its platform-specific container selectors with the
        // DomScanner's single MutationObserver instead of creating its own.
        if (this._domScanner) {
          adaptor.setDomScanner(this._domScanner);
        }

        adaptor.initialize(extractTextUrls);
        this._activeAdaptors.set(adaptor.platform, adaptor);
      }
    }

    return detectionResults as Record<SocialPlatform, DetectionResult>;
  }

  // ── URL Extraction ──────────────────────────────────────────────────────

  /**
   * Extract URLs from all active adaptors.
   *
   * Each adaptor is polled once. Results are aggregated into a single
   * `ExtractionResult` with a merged URL list.
   *
   * @param sourceLabel - Label to assign to all extracted URLs ('message' or 'initial-scan').
   * @returns Aggregated extraction result.
   */
  extractAllUrls(_sourceLabel: 'message' | 'initial-scan'): ExtractionResult {
    if (this._destroyed || !this._initialized) {
      return { urls: [], isComplete: true, containersScanned: 0 };
    }

    if (!this._config.enabled || this._activeAdaptors.size === 0) {
      return { urls: [], isComplete: true, containersScanned: 0 };
    }

    const allUrls: DetectedUrlInfo[] = [];
    let totalContainersScanned = 0;
    let allComplete = true;

    for (const [platform, adaptor] of this._activeAdaptors) {
      try {
        if (!adaptor.isInitialized) continue;

        const result = adaptor.extractUrls();
        allUrls.push(...result.urls);
        totalContainersScanned += result.containersScanned;

        if (!result.isComplete) {
          allComplete = false;
        }
      } catch (err) {
        // Log and continue with other adaptors
        console.warn(
          `[PhishGuard] SocialAdaptorManager: error extracting URLs from ${platform}:`,
          err,
        );
      }
    }

    return {
      urls: allUrls,
      isComplete: allComplete,
      containersScanned: totalContainersScanned,
    };
  }

  /**
   * Extract URLs from a specific platform adaptor.
   *
   * @param platform - The platform to extract URLs from.
   * @returns Extraction result for that platform, or null if not active.
   */
  extractUrlsForPlatform(
    platform: SocialPlatform,
  ): ExtractionResult | null {
    if (this._destroyed || !this._initialized) return null;

    const adaptor = this._activeAdaptors.get(platform);
    if (!adaptor || !adaptor.isInitialized) return null;

    try {
      return adaptor.extractUrls();
    } catch (err) {
      console.warn(
        `[PhishGuard] SocialAdaptorManager: error extracting URLs from ${platform}:`,
        err,
      );
      return null;
    }
  }

  // ── Re-initialization ───────────────────────────────────────────────────

  /**
   * Re-initialize adaptors (e.g., on SPA navigation to a different page).
   *
   * Destroys all active adaptors and re-runs detection.
   *
   * @param extractTextUrls - The shared URL extraction function.
   * @returns Detection results for the newly-detected platforms.
   */
  reinitialize(extractTextUrls: ExtractTextUrlsFn): Record<
    SocialPlatform,
    DetectionResult
  > {
    // Destroy all current adaptors
    this._destroyActiveAdaptors();

    // Reset state
    this._activeAdaptors.clear();
    this._initialized = false;

    // Re-initialize
    return this.initialize(extractTextUrls);
  }

  // ── Destruction ─────────────────────────────────────────────────────────

  /**
   * Destroy the manager and all active adaptors.
   *
   * Call this on page unload. The instance should not be reused after
   * destroy() — create a new one if needed.
   */
  destroy(): void {
    if (this._destroyed) return;

    this._destroyed = true;
    this._initialized = false;

    this._destroyActiveAdaptors();
    this._activeAdaptors.clear();
    this._discoveryCallback = null;
  }

  /**
   * Internal: destroy all active adaptors.
   */
  private _destroyActiveAdaptors(): void {
    for (const [platform, adaptor] of this._activeAdaptors) {
      try {
        adaptor.destroy();
      } catch (err) {
        console.warn(
          `[PhishGuard] SocialAdaptorManager: error destroying ${platform}:`,
          err,
        );
      }
    }
  }

  // ── Helpers ─────────────────────────────────────────────────────────────

  /**
   * Build a detection result record reflecting the current state.
   */
  private _buildDetectionResultRecord(): Record<
    SocialPlatform,
    DetectionResult
  > {
    const results: Partial<Record<SocialPlatform, DetectionResult>> = {};

    for (const adaptor of this._adaptors) {
      const isActive = this._activeAdaptors.has(adaptor.platform);
      results[adaptor.platform] = {
        isActive,
        confidence: isActive ? 1.0 : 0.0,
      };
    }

    return results as Record<SocialPlatform, DetectionResult>;
  }
}
