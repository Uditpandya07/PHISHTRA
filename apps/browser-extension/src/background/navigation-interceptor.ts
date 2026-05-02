/**
 * NavigationInterceptor — intercepts tab navigations and makes scan-based
 * decisions to allow, warn, or block navigation to URLs.
 *
 * S7-T7: Navigation interception decision flow
 *
 * # Flow
 *
 * ```
 * chrome.webNavigation.onBeforeNavigate
 *         │
 *         ├─ [1] Check dedup: skip re-scanning same URL within window
 *         │
 *         ├─ [2] Call ScannerService.scanUrl()
 *         │       │
 *         │       ├── Safe / Low ─────────────► Allow (no action)
 *         │       ├── Medium ─────────────────► Redirect to warning page
 *         │       ├── High / Critical ────────► Redirect to warning page
 *         │       └── WASM unavailable ───────► Allow with passive notice
 *         │
 *         └─ [3] If interception required:
 *               • Store PendingNavigation in navigation-storage
 *               • Redirect tab to warning/index.html via chrome.tabs.update
 *               • Update badge to show risk level
 * ```
 *
 * # Privacy
 *
 * - The intercepted URL is scanned locally via WASM — no network calls.
 * - Only the user-facing summary (risk level, host, reasons) is stored
 *   in the pending navigation store for the warning page to display.
 * - Full `RiskDecision` objects with matched signals are never exposed
 *   to the warning page or content scripts.
 *
 * # Architecture Notes
 *
 * - Uses `chrome.webNavigation.onBeforeNavigate` as the interception hook
 *   (requires `webNavigation` permission in manifest.json).
 * - Since MV3 service workers cannot truly cancel a navigation in-flight,
 *   risky navigations are handled by redirecting the tab to the extension's
 *   warning page instead. The warning page acts as an interstitial.
 * - The `NavigationCheckRequest`/`NavigationCheckResponse` message types
 *   exist for other consumers (e.g., popup) to query navigation decisions
 *   synchronously.
 *
 * # Edge Cases Handled
 *
 * - Extension-originated navigations (e.g., the warning page itself): skipped.
 * - URL schemes other than http/https: allowed without scanning.
 * - Same URL re-navigation within dedup window: skipped.
 * - WASM loading failure: allowed with degradation message.
 * - Tab closed between beforeNavigate and redirect: gracefully handled.
 */

import { ScannerService } from '../scanner/index';

import { RiskLevel, RiskAction, SignalSource } from '../wasm/wasm-types';
import type { ScanOutcome } from '../wasm/wasm-types';
import { isWasmReady } from '../wasm/index';

import {
  storePendingNavigation,
  removePendingNavigation,
  peekPendingNavigation,
} from '../shared/navigation-storage';

import type { PendingNavigation, WarningReason, MatchedSignalSummary } from '../shared/navigation-storage';

// S8-T3: Override logging
import {
  addOverrideLogEntry,
  hashUrl,
  generateOverrideEntryId,
} from '../storage/override-log';
import type { OverrideLogSignal } from '../storage/override-log';
import { loadUserRules, getUserRuleForDomain } from '../storage/user-rules';

// S8-T5: Override token system
import {
  validateOverrideToken,
  consumeOverrideToken,
  revokeTokensForTab,
  getOverrideToken,
} from '../shared/override-token';
import type { TokenStatus } from '../shared/override-token';
import { unwrapRedirectorUrl } from '../shared/url-utils';

// ── Environment Declaration ─────────────────────────────────────────────────
// Declare `process.env.NODE_ENV` for the test mode trigger below.
// At build time, esbuild replaces `process.env.NODE_ENV` with the literal
// string "development" or "production" via its `define` configuration,
// so `process` is never accessed at runtime in the extension context.
declare const process: {
  env: {
    NODE_ENV: string;
  };
};

// ── Constants ──────────────────────────────────────────────────────────────

/**
 * Extension URL prefix — navigations to the extension's own pages are skipped
 * by the interceptor to prevent infinite interception loops.
 * In production, this would be something like `chrome-extension://<id>/`.
 * We check against a pattern rather than the specific origin.
 */
const EXTENSION_PROTOCOLS = ['chrome-extension:', 'about:', 'data:', 'blob:', 'file:', 'moz-extension:'];

/**
 * Badge colors for different risk levels.
 */
const BADGE_COLORS: Record<string, [number, number, number, number]> = {
  Safe: [31, 122, 77, 255],       // green
  Low: [82, 121, 111, 255],       // muted green
  Medium: [154, 103, 0, 255],     // amber
  High: [180, 35, 24, 255],       // red
  Critical: [122, 39, 26, 255],   // dark red
};

// ── Types ──────────────────────────────────────────────────────────────────

/**
 * Result of a navigation decision.
 */
export interface NavigationDecision {
  /** Whether the navigation should be allowed to proceed normally. */
  readonly shouldProceed: boolean;
  /** The risk level as a string (e.g., "Safe", "Medium", "High"). */
  readonly riskLevel: string | null;
  /** Error message if the scan failed or WASM was unavailable. */
  readonly error: string | null;
  /** Whether the scanner (WASM) was available for this decision. */
  readonly wasmAvailable: boolean;
}

// ── NavigationInterceptor ──────────────────────────────────────────────────

export class NavigationInterceptor {
  // ── Private State ──────────────────────────────────────────────────────

  /** Whether the interceptor has been started. */
  private _started = false;

  /** Whether the interceptor is in debug logging mode. */
  private _debugMode = false;

  /** Set of tab IDs currently being intercepted (to prevent re-entry). */
  private readonly _inFlightInterceptions = new Set<number>();

  /**
   * Set of domain hostnames pre-warmed as safe on startup.
   * Legitimate navigations to these famous brand domains bypass WASM scanning
   * entirely — a zero-ms fast-path hit. Populated by the background init.
   * S11-T1: Domain-aware cache pre-warming.
   * S13: Hardcoded global safety list for critical infrastructure.
   */
  private readonly _prewarmedSafeDomains = new Set<string>([
    'google.com',
    'bing.com',
    'duckduckgo.com',
    'wikipedia.org',
    'github.com',
    'microsoft.com',
    'apple.com',
    'amazon.com',
    'netflix.com',
    'youtube.com',
    'twitter.com',
    'facebook.com',
    'linkedin.com',
    'w3schools.com',
    'google.co.in',
  ]);

  /**
   * Set of tab IDs for which we have already shown a warning page.
   * Prevents showing multiple warning pages for the same tab in quick succession.
   */
  private readonly _warnedTabs = new Set<number>();

  /**
   * S8-T5: Map of tab ID to URL that has been successfully overridden.
   * This allows the final redirect after an override to proceed without
   * being re-intercepted. The entry is removed once the navigation starts.
   */
  private readonly _overrideBypass = new Map<number, string>();

  // ── Singleton ──────────────────────────────────────────────────────────

  private static _instance: NavigationInterceptor | null = null;

  /**
   * Get the singleton NavigationInterceptor instance.
   */
  public static getInstance(): NavigationInterceptor {
    if (!NavigationInterceptor._instance) {
      NavigationInterceptor._instance = new NavigationInterceptor();
    }
    return NavigationInterceptor._instance;
  }

  /**
   * Reset the singleton instance (for testing only).
   */
  public static resetInstance(): void {
    NavigationInterceptor._instance = null;
  }

  // ── Constructor ────────────────────────────────────────────────────────

  private constructor() {
    // Private constructor — use getInstance()
  }

  // ── Lifecycle ──────────────────────────────────────────────────────────

  /**
   * Start listening for navigation events.
   *
   * Registers a `chrome.webNavigation.onBeforeNavigate` listener that
   * intercepts tab navigations and applies scan-based decisions.
   *
   * Safe to call multiple times — subsequent calls are no-ops.
   */
  public start(): void {
    if (this._started) return;

    const scanner = ScannerService.getInstance();
    this._debugMode = scanner.getConfig().debugMode;

    chrome.webNavigation.onBeforeNavigate.addListener(
      this._onBeforeNavigateHandler,
    );

    this._started = true;

    if (this._debugMode) {
      console.log('[PhishGuard] NavigationInterceptor started');
    }
  }

  /**
   * Stop listening for navigation events and clean up state.
   */
  public stop(): void {
    if (!this._started) return;

    chrome.webNavigation.onBeforeNavigate.removeListener(
      this._onBeforeNavigateHandler,
    );

    this._inFlightInterceptions.clear();
    this._prewarmedSafeDomains.clear();
    this._warnedTabs.clear();
    this._started = false;

    if (this._debugMode) {
      console.log('[PhishGuard] NavigationInterceptor stopped');
    }
  }

  /**
   * Whether the interceptor is currently active.
   */
  public get isStarted(): boolean {
    return this._started;
  }

  /**
   * Pre-warm the fast-path cache with a known-safe domain.
   * Called on startup for official brand domains to ensure
   * legitimate navigations bypass scanning entirely.
   *
   * S11-T1: Domain-aware cache pre-warming.
   *
   * @param hostname - The domain hostname to cache as safe.
   */
  public prewarmCache(hostname: string): void {
    this._prewarmedSafeDomains.add(hostname);
  }

  // ── Public API ─────────────────────────────────────────────────────────


  /**
   * Make a navigation decision for a URL.
   *
   * This is the core decision method. It:
   * 1. Scans the URL via ScannerService
   * 2. Compares the risk level against the configured block threshold
   * 3. Returns a NavigationDecision indicating whether to proceed
   *
   * This method can be called directly by other parts of the extension
   * (e.g., the popup) without going through the webNavigation listener.
   *
   * @param url - The URL to evaluate.
   * @param tabId - The tab ID where the navigation is occurring.
   * @returns A NavigationDecision.
   */
  public async decideNavigation(
    url: string,
    tabId: number,
  ): Promise<NavigationDecision> {
    const scanner = ScannerService.getInstance();

    // ── S15-T3: Fail-Open Safety ────────────────────────────────────────
    // If WASM is not ready (not loaded/failed/loading), allow navigation
    // immediately. This prevents the "Background Death" (lf error in sw.js)
    // that causes the extension to "Panic Block" sites like W3Schools.
    // The scanner would fail anyway if WASM is unavailable; this check
    // short-circuits before any scan attempt and returns a safe default.
    if (!isWasmReady()) {
      this._logDebug(
        `[PhishGuard] WASM not ready — allowing navigation to ${url.slice(0, 80)} (fail-open)`,
      );
      return {
        shouldProceed: true,
        riskLevel: null,
        error: 'WASM detection core is not available',
        wasmAvailable: false,
      };
    }

    // ── TEST MODE TRIGGER ────────────────────────────────────────────────
    // This allows manual verification of the warning page flow without
    // needing a live phishing URL or a working rules pack.
    // Removed from production builds via esbuild dead-code elimination.
    if (process.env.NODE_ENV !== 'production') {
      if (url.includes('test-phish.com')) {
        console.log('[PhishGuard] TEST MODE: Mocking High Risk for test-phish.com');

        const mockResult: import('../wasm/wasm-types').ScanResult = {
          decision: {
            input_url: url,
            normalized_host: 'test-phish.com',
            registrable_domain: 'test-phish.com',
            risk_level: RiskLevel.High,
            numeric_score: 0.95,
            action: RiskAction.BlockWithOverride,
            reasons: [
              {
                reason_code: 'MOCK_PHISH',
                description: 'This is a simulated phishing detection for testing the PhishGuard warning flow.',
                severity: RiskLevel.High,
                category: 'General',
                matched_field: null,
              }
            ],
            matched_signals: [
              {
                signal_id: 'MOCK_SIGNAL',
                signal_name: 'Test Phishing Signal',
                source: SignalSource.Rule,
                confidence: 1.0,
                is_high_confidence: true,
                description: 'Simulated high-confidence signal for testing purposes.',
                matched_value: url,
              }
            ],
            override_requirement: null,
            policy_version: '1.0.0',
            pack_versions: [],
          },
        } as unknown as import('../wasm/wasm-types').ScanResult;

        storePendingNavigation(tabId, this._buildPendingNavigation(mockResult));
        return {
          shouldProceed: false,
          riskLevel: 'High',
          error: null,
          wasmAvailable: true,
        };
      }
    }
    // ─────────────────────────────────────────────────────────────────────

    // S15-T3: Fail-Open Timeout — if the scan takes more than 1000ms,
    // allow navigation by default. This prevents a slow/crashed WASM
    // scan from blocking the user experience entirely.
    const SCAN_TIMEOUT_MS = 1000;
    const outcome = await Promise.race<ScanOutcome | null>([

      scanner.scanUrl(url, 0, tabId),
      new Promise<null>((resolve) => {
        setTimeout(() => {
          this._logDebug(
            `[PhishGuard] Scan TIMEOUT for ${url.slice(0, 80)} — allowing navigation (fail-open)`,
          );
          resolve(null);
        }, SCAN_TIMEOUT_MS);
      }),
    ]);

    // If the scan failed or timed out, allow navigation with an error notice
    if (!outcome) {
      this._logDebug(
        `[PhishGuard] Scan timed out (>${SCAN_TIMEOUT_MS}ms) for ${url.slice(0, 80)} — allowing navigation (fail-open)`,
      );
      return {
        shouldProceed: true,
        riskLevel: null,
        error: 'Scan timed out',
        wasmAvailable: isWasmReady(),
      };
    }

    if (!outcome.ok) {
      this._logDebug(
        `[PhishGuard] Scan failed for ${url.slice(0, 80)}: ${outcome.error}`,
      );
      return {
        shouldProceed: true,
        riskLevel: null,
        error: outcome.error,
        wasmAvailable: isWasmReady(),
      };
    }


    const decision = outcome.result.decision;
    const riskLevel = decision.risk_level;
    const config = scanner.getConfig();

    await loadUserRules();
    const userRule = await getUserRuleForDomain(decision.normalized_host);

    let shouldIntercept = false;
    if (userRule === 'block') {
      shouldIntercept = true;
    } else if (userRule === 'allow') {
      shouldIntercept = false;
    } else {
      shouldIntercept = this._riskMeetsOrExceedsThreshold(
        riskLevel,
        config.blockThreshold,
      );
    }

    if (!shouldIntercept) {
      // Safe or below threshold — allow navigation
      if (this._debugMode) {
        console.log(
          `[PhishGuard] Allowing navigation to ${decision.normalized_host} [${riskLevel}]`,
        );
      }
      return {
        shouldProceed: true,
        riskLevel,
        error: null,
        wasmAvailable: true,
      };
    }

    // Risk meets or exceeds threshold — intercept
    if (this._debugMode) {
      console.log(
        `[PhishGuard] Intercepting navigation to ${decision.normalized_host} [${riskLevel}] (score: ${decision.numeric_score})`,
      );
    }

    // Store the pending navigation data for the warning page
    storePendingNavigation(tabId, this._buildPendingNavigation(outcome.result));

    return {
      shouldProceed: false,
      riskLevel,
      error: null,
      wasmAvailable: isWasmReady(),
    };
  }

  /**
   * Handle user "continue" action from the warning page.
   *
   * S8-T3: Extended to log the override decision locally before navigating.
   * The override log stores a hashed URL (not the raw URL), the risk level,
   * and the matched signal names — never the full URL or sensitive data.
   *
   * S8-T5: Extended to accept and validate override token for high/critical
   * risk overrides. If the risk is severe (High/Critical), the caller must
   * provide a valid, non-expired, non-consumed token. The token is consumed
   * (single-use) after successful validation. Medium-risk overrides do not
   * require a token.
   *
   * Navigates the tab to the risky URL after the user has acknowledged
   * the warning and the token (if required) has been validated.
   *
   * @param tabId - The tab ID to navigate.
   * @param url - The URL the user chose to continue to.
   * @param reason - Optional user-provided reason for the override.
   * @param overrideTokenId - Override token ID for high/critical risk,
   *   or null for medium-risk overrides.
   * @returns A result indicating success or the token validation failure reason.
   */
  public async handleContinue(
    tabId: number,
    url: string,
    reason: string | null = null,
    overrideTokenId: string | null = null,
  ): Promise<{ success: boolean; error: string | null }> {
    // ── S8-T5: Validate override token for severe risk ────────────────
    const pendingNav = peekPendingNavigation(tabId);
    const riskLevel = pendingNav?.riskLevel ?? null;
    const isSevere = riskLevel === 'High' || riskLevel === 'Critical';

    let tokenExpiry: string | null = null;

    if (isSevere) {
      // S8-T6: Check if the user just allowed this domain.
      // If it's in the allowlist, we can bypass the token requirement entirely.
      const domain = pendingNav?.registrableDomain ?? null;
      let isUserAllowed = false;
      if (domain) {
        const userRule = await getUserRuleForDomain(domain);
        if (userRule === 'allow') {
          isUserAllowed = true;
          if (this._debugMode) {
            console.log(`[PhishGuard] Bypassing token for user-allowed domain: ${domain}`);
          }
        }
      }

      if (!isUserAllowed) {
        // Token is required for non-user-allowed severe risk navigations
        if (!overrideTokenId) {
          const error = 'Override token is required for high/critical risk navigation.';
          this._logDebug(`[PhishGuard] ${error} tab=${tabId}`);
          return { success: false, error };
        }

        // Hash the URL for token validation
        const urlHash = (await hashUrl(url)) ?? '';

        const token = getOverrideToken(overrideTokenId);
        if (token) {
          tokenExpiry = token.expiresAt;
        }

        const tokenStatus: TokenStatus = validateOverrideToken(overrideTokenId, tabId, urlHash);

        switch (tokenStatus) {
          case 'valid': {
            // Token is valid — consume it (single-use enforcement)
            consumeOverrideToken(overrideTokenId);
            if (this._debugMode) {
              console.log(
                `[PhishGuard] Override token validated and consumed: ${overrideTokenId.slice(0, 8)}..., tab=${tabId}`,
              );
            }
            break;
          }
          case 'expired': {
            const error = 'Override token has expired. Please complete the confirmation flow again.';
            this._logDebug(`[PhishGuard] ${error} tab=${tabId}`);
            return { success: false, error };
          }
          case 'used': {
            const error = 'Override token has already been used. Please complete the confirmation flow again.';
            this._logDebug(`[PhishGuard] ${error} tab=${tabId}`);
            return { success: false, error };
          }
          case 'not_found': {
            const error = 'Override token not found. Please complete the confirmation flow again.';
            this._logDebug(`[PhishGuard] ${error} tab=${tabId}`);
            return { success: false, error };
          }
          case 'tab_mismatch': {
            const error = 'Override token tab mismatch. Please complete the confirmation flow again.';
            this._logDebug(`[PhishGuard] ${error} tab=${tabId}`);
            return { success: false, error };
          }
          case 'url_mismatch': {
            const error = 'Override token URL mismatch. Please complete the confirmation flow again.';
            console.warn(`[PhishGuard] Token URL mismatch: expected hash for "${url}", status: ${tokenStatus}`);
            this._logDebug(`[PhishGuard] ${error} tab=${tabId}`);
            return { success: false, error };
          }
        }
      }
    }

    // ── S8-T3: Log the override decision ──────────────────────────────
    if (pendingNav) {
      try {
        const urlHash = await hashUrl(url);

        // Build OverrideLogSignal array from the safe matched signal summaries
        const matchedSignals: OverrideLogSignal[] =
          pendingNav.matchedSignals.map((s) => ({
            signalName: s.signalName,
            confidence: s.confidence,
            isHighConfidence: s.isHighConfidence,
          }));

        await addOverrideLogEntry({
          id: generateOverrideEntryId(),
          timestamp: new Date().toISOString(),
          urlHash,
          riskLevel: riskLevel ?? 'Unknown',
          matchedSignals,
          reason,
          isSevere,
          tokenExpiry,
        });

        if (this._debugMode) {
          console.log(
            `[PhishGuard] Override logged: ${riskLevel} risk, ${matchedSignals.length} signals, ` +
            `hash=${urlHash.slice(0, 12)}..., tab=${tabId}`,
          );
        }
      } catch (err) {
        // Override logging is best-effort — never block navigation
        this._logDebug('[PhishGuard] Override log write failed:', err);
      }
    } else {
      this._logDebug(
        `[PhishGuard] No pending navigation found for tab ${tabId} — cannot log override`,
      );
    }

    // ── Clean up pending navigation and navigate ─────────────────────
    revokeTokensForTab(tabId);
    removePendingNavigation(tabId);
    this._warnedTabs.delete(tabId);

    // S8-T5: Set temporary bypass for the final redirect
    this._overrideBypass.set(tabId, url);

    try {
      await chrome.tabs.update(tabId, { url });
    } catch {
      // Tab may have been closed — safe to ignore
    }

    if (this._debugMode) {
      console.log(
        `[PhishGuard] User continued to ${url.slice(0, 80)} in tab ${tabId}${reason ? ` (reason: ${reason})` : ''}`,
      );
    }

    return { success: true, error: null };
  }


  /**
   * Handle user "go back" action from the warning page.
   *
   * Navigates the tab to a safe page or closes it.
   *
   * @param tabId - The tab ID to navigate back.
   */
  public async handleGoBack(tabId: number): Promise<void> {
    removePendingNavigation(tabId);
    this._warnedTabs.delete(tabId);

    try {
      // Try to go back in history; if that fails, navigate to a safe page
      await chrome.tabs.goBack(tabId);
    } catch {
      try {
        // Fallback: If no history exists (e.g. new tab), close the tab
        // to return to safety without a "black screen".
        await chrome.tabs.remove(tabId);
      } catch {
        // Tab may have been closed — safe to ignore
      }
    }

    if (this._debugMode) {
      console.log(`[PhishGuard] User went back from warning in tab ${tabId}`);
    }
  }

  // ── Private Methods ────────────────────────────────────────────────────

  /**
   * Handle `chrome.webNavigation.onBeforeNavigate` events.
   *
   * This is the main entry point for navigation interception.
   * It is bound to the instance and registered as a listener.
   */
  private _onBeforeNavigateHandler = async (
    details: chrome.webNavigation.WebNavigationParentedCallbackDetails,
  ): Promise<void> => {
    let { url } = details;
    const { tabId, frameId } = details;

    // S11-T4: Unwrap redirectors (Gmail, Outlook, etc.) to reveal the actual target.
    // This prevents "google.com" from acting as a bypass cloak for phishing links.
    const unwrappedUrl = unwrapRedirectorUrl(url);
    if (unwrappedUrl !== url) {
      if (this._debugMode) {
        console.log(`[PhishGuard] Unwrapped redirector: ${url.slice(0, 50)}... -> ${unwrappedUrl.slice(0, 50)}...`);
      }
      url = unwrappedUrl;
    }

    // [RULE 1] Skip non-tab navigations (e.g., iframe/subframe navigations
    // that are not top-level). Only intercept top-frame navigations.
    if (frameId !== 0) return;

    // [RULE 2] Skip extension-originated URLs
    if (this._isExtensionUrl(url)) return;

    // [RULE 3] Skip non-http protocols
    if (!url.startsWith('http:') && !url.startsWith('https:')) return;

    /**
     * [RULE 3.5] S11-T1: Fast-path — skip scanning for pre-warmed safe brands.
     * Extracts the hostname from the URL and checks against the pre-warmed
     * safe domain set. This ensures legitimate navigations to major brand
     * domains (google.com, paypal.com, etc.) bypass WASM scanning entirely.
     */
    try {
      const hostname = new URL(url).hostname;
      // Check exact match and subdomain match
      if (this._prewarmedSafeDomains.has(hostname)) {
        return; // Skip scanning — known safe brand
      }
      // Check parent domain for subdomains (e.g., drive.google.com → google.com)
      const parts = hostname.split('.');
      if (parts.length > 2) {
        const parent = parts.slice(-2).join('.');
        if (this._prewarmedSafeDomains.has(parent)) {
          return; // Subdomain of a pre-warmed safe brand
        }
      }
    } catch {
      // URL parsing failed — continue with normal interception
    }

    // [RULE 4] Skip tabs that already have a pending/warning state
    if (this._inFlightInterceptions.has(tabId)) return;
    if (this._warnedTabs.has(tabId)) return;

    // [RULE 6] S8-T5 Check for override bypass
    const bypassedUrl = this._overrideBypass.get(tabId);
    if (bypassedUrl === url) {
      this._overrideBypass.delete(tabId); // Consume the bypass
      if (this._debugMode) {
        console.log(`[PhishGuard] Allowing bypassed navigation to ${url.slice(0, 80)}`);
      }
      return;
    }
    // If a different URL is navigated to, clear the bypass
    if (bypassedUrl) {
      this._overrideBypass.delete(tabId);
    }

    // [RULE 7] Check scanner config — if scanning is disabled, allow all
    const scanner = ScannerService.getInstance();
    const config = scanner.getConfig();
    if (!config.scanEnabled) return;

    this._inFlightInterceptions.add(tabId);

    try {
      const decision = await this.decideNavigation(url, tabId);

      if (decision.shouldProceed) {
        // Allow navigation — update badge to reflect risk if available
        if (decision.riskLevel) {
          this._updateBadge(tabId, decision.riskLevel);
        } else if (!decision.wasmAvailable) {
          // WASM not available — show a neutral badge
          this._updateBadge(tabId, null);
        }
        return;
      }

      // Intercept — redirect to warning page
      await this._redirectToWarningPage(tabId, url, decision.riskLevel!);
    } catch (err) {
      // On any unexpected error, allow navigation to proceed
      this._logDebug(
        `[PhishGuard] Navigation interceptor error for tab ${tabId}:`,
        err,
      );
    } finally {
      this._inFlightInterceptions.delete(tabId);
    }
  };

  /**
   * Redirect a tab to the warning page.
   *
   * @param tabId - The tab to redirect.
   * @param originalUrl - The original URL that was intercepted.
   * @param riskLevel - The risk level that triggered interception.
   */
  private async _redirectToWarningPage(
    tabId: number,
    originalUrl: string,
    riskLevel: string,
  ): Promise<void> {
    // Mark as warned to prevent re-entry
    this._warnedTabs.add(tabId);

    try {
      // S8-T1: Redirect to warning.html with locked-down CSP
      const warningUrl = chrome.runtime.getURL(
        `warning/warning.html?url=${encodeURIComponent(originalUrl)}&risk=${encodeURIComponent(riskLevel)}&tabId=${tabId}`,
      );

      await chrome.tabs.update(tabId, { url: warningUrl });

      // Update badge with risk level
      this._updateBadge(tabId, riskLevel);
    } catch {
      // Tab may have been closed between beforeNavigate and redirect
      this._warnedTabs.delete(tabId);
    }
  }

  /**
   * Build a PendingNavigation object from a scan result.
   *
   * Only user-facing fields are included — no sensitive matched signals.
   * Matched signals are distilled into safe-for-display summaries that
   * include only the signal name, confidence, and description — never
   * the raw matched values or input URL data.
   *
   * The explanation string is built from the reasons array if the
   * scan result doesn't provide an explicit explanation.
   *
   * S8-T2: Risk decision handoff — includes matched signals and
   * explanation for the warning page to render.
   *
   * @param scanResult - The full scan result from ScannerService.
   * @returns A PendingNavigation suitable for warning page display.
   */
  private _buildPendingNavigation(
    scanResult: import('../wasm/wasm-types').ScanResult,
  ): PendingNavigation {
    const decision = scanResult.decision;

    const reasons: WarningReason[] = decision.reasons.map((r) => ({
      reasonCode: r.reason_code,
      description: r.description,
      severity: r.severity,
      category: r.category,
    }));

    // Build safe-for-display matched signal summaries
    // Only include user-facing fields — never the raw matched_value
    const matchedSignals: MatchedSignalSummary[] = decision.matched_signals.map((s) => ({
      signalId: s.signal_id,
      signalName: s.signal_name,
      confidence: s.confidence,
      isHighConfidence: s.is_high_confidence,
      description: s.description,
    }));

    // Build a human-readable explanation from the reasons,
    // falling back to signal descriptions, then to a risk-level-based default.
    let explanation: string | null = null;
    const reasonsText = decision.reasons
      .map((r) => r.description)
      .filter(Boolean)
      .join('; ');
    if (reasonsText) {
      explanation = reasonsText;
    } else {
      const signalDescriptions = decision.matched_signals
        .map((s) => s.description)
        .filter(Boolean)
        .join('; ');
      if (signalDescriptions) {
        explanation = signalDescriptions;
      } else {
        const level = String(decision.risk_level);
        switch (level) {
          case 'Critical':
            explanation = 'This URL has been identified as a critical phishing threat. It exhibits strong indicators of a malicious site designed to steal sensitive information. Do not proceed.';
            break;
          case 'High':
            explanation = 'This URL shows strong signs of being a phishing or malicious site. It is highly recommended that you do not visit this page.';
            break;
          case 'Medium':
            explanation = 'This URL displays some suspicious characteristics. Please review carefully before proceeding.';
            break;
          case 'Low':
            explanation = 'This URL has minor suspicious indicators but appears generally safe.';
            break;
          default:
            explanation = 'This URL has been flagged by the PhishGuard security scanner. Please exercise caution.';
            break;
        }
      }
    }

    return {
      url: decision.input_url,
      normalizedHost: decision.normalized_host,
      registrableDomain: decision.registrable_domain,
      riskLevel: decision.risk_level,
      numericScore: decision.numeric_score,
      reasons,
      isWasmAvailable: true,
      interceptedAt: new Date().toISOString(),
      matchedSignals,
      explanation,
    };
  }


  /**
   * Check whether a URL is an extension-internal URL that should be skipped.
   *
   * @param url - The URL to check.
   * @returns true if the URL is an extension-internal URL.
   */
  private _isExtensionUrl(url: string): boolean {
    for (const protocol of EXTENSION_PROTOCOLS) {
      if (url.startsWith(protocol)) return true;
    }
    return false;
  }

  /**
   * Compare a risk level against a configured threshold.
   *
   * Returns true if the URL's risk level meets or exceeds the threshold,
   * meaning the navigation should be intercepted.
   *
   * @param riskLevel - The URL's risk level.
   * @param threshold - The configured block threshold.
   * @returns true if interception is needed.
   */
  private _riskMeetsOrExceedsThreshold(
    riskLevel: string,
    threshold: RiskLevel,
  ): boolean {
    const riskOrder: Record<string, number> = {
      Safe: 0,
      Low: 1,
      Medium: 2,
      High: 3,
      Critical: 4,
    };

    const riskValue = riskOrder[riskLevel] ?? 0;
    const thresholdValue = riskOrder[threshold] ?? 2; // Default to Medium

    return riskValue >= thresholdValue;
  }

  /**
   * Update the extension icon badge for a tab to reflect risk level.
   *
   * @param tabId - The tab ID to update.
   * @param riskLevel - The risk level string, or null to clear.
   */
  private _updateBadge(tabId: number, riskLevel: string | null): void {
    try {
      if (riskLevel && BADGE_COLORS[riskLevel]) {
        const label = riskLevel === 'Critical' ? '!' : riskLevel.charAt(0);
        chrome.action.setBadgeText({ tabId, text: label });
        chrome.action.setBadgeBackgroundColor({
          tabId,
          color: BADGE_COLORS[riskLevel]!,
        });
      } else {
        // Clear badge for safe/unknown
        chrome.action.setBadgeText({ tabId, text: '' });
      }
    } catch {
      // Badge APIs may fail if the tab is no longer active
    }
  }

  /**
   * Log debug messages if debug mode is enabled.
   */
  private _logDebug(...args: unknown[]): void {
    if (this._debugMode) {
      console.log('[PhishGuard][Interceptor]', ...args);
    }
  }
}
