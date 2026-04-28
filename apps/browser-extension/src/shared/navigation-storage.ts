/**
 * Navigation storage — in-memory store for pending intercepted navigation data.
 *
 * S7-T7: Navigation interception decision flow
 *
 * When the navigation interceptor intercepts a navigation to a risky URL,
 * it stores the scan decision in this module so that the warning page
 * can retrieve it when it loads. This provides a clean separation between
 * the background service worker (which performs the interception) and the
 * warning page (which displays the decision).
 *
 * # Architecture
 *
 * ```
 * [Navigation Interceptor]              [Warning Page]
 *         │                                    │
 *         ├─ storePendingNavigation() ─────────► (data stored in memory)
 *         │                                    │
 *         │                                    ├─ queryPendingNavigation() ◄─── on page load
 *         │                                    │
 *         ├─ removePendingNavigation() ────────► (data removed after retrieval or timeout)
 * ```
 *
 * # Lifespan
 *
 * Entries persist only in memory in the background service worker.
 * They are automatically cleared:
 * 1. After the warning page successfully retrieves them.
 * 2. After a configurable timeout (30 seconds) to prevent stale entries.
 * 3. When the user explicitly continues or goes back from the warning page.
 *
 * # Privacy
 *
 * - Store only the fields needed for warning page display.
 * - The full `ScanResult` / `RiskDecision` with all matched signals is NOT
 *   stored here — only the user-facing summary (risk level, reasons, host).
 * - No data is persisted to disk or transmitted externally.
 * - Entries are automatically evicted after the timeout.
 */

// ── Types ──────────────────────────────────────────────────────────────────

/**
 * A single reason entry for the warning page display.
 * This is a lightweight version of `DecisionReason` with no sensitive matched values.
 */
export interface WarningReason {
  readonly reasonCode: string;
  readonly description: string;
  readonly severity: string;
  readonly category: string;
}

/**
 * A safe-for-display summary of a matched signal from the scan result.
 * Contains only user-facing fields — no raw matched values that could
 * contain sensitive data.
 *
 * S8-T2: Risk decision handoff — warning page renders matched signal summary.
 */
export interface MatchedSignalSummary {
  /** The signal identifier (e.g., "DOMAIN_LOOKALIKE", "SUSPICIOUS_TLD"). */
  readonly signalId: string;
  /** Human-readable signal name. */
  readonly signalName: string;
  /** Confidence score (0.0 – 1.0). */
  readonly confidence: number;
  /** Whether this is a high-confidence match. */
  readonly isHighConfidence: boolean;
  /** Human-readable description of what was detected. */
  readonly description: string;
}

/**
 * Pending navigation data stored for the warning page.
 * Contains only the fields needed for display — no sensitive matched signals.
 */
export interface PendingNavigation {
  /** The original URL that was intercepted. */
  readonly url: string;
  /** The normalized host from the scan result (for display). */
  readonly normalizedHost: string;
  /** The registrable domain, if available. */
  readonly registrableDomain: string | null;
  /** The risk level determined by the scanner. */
  readonly riskLevel: string;
  /** The numeric score (0.0 – 1.0). */
  readonly numericScore: number;
  /** Human-readable reasons for the risk classification. */
  readonly reasons: ReadonlyArray<WarningReason>;
  /** Whether the WASM scanner was available at decision time. */
  readonly isWasmAvailable: boolean;
  /** ISO 8601 timestamp of when the navigation was intercepted. */
  readonly interceptedAt: string;
  /**
   * Safe-for-display summaries of all matched signals that contributed
   * to the risk decision. Each signal includes a human-readable name,
   * confidence score, and description — no raw matched values.
   *
   * S8-T2: Risk decision handoff — warning page renders matched signals.
   */
  readonly matchedSignals: ReadonlyArray<MatchedSignalSummary>;
  /**
   * Human-readable explanation string describing why the URL was flagged.
   * This is an aggregate summary (e.g., "Domain appears to mimic paypal.com
   * and was registered recently").
   *
   * S8-T2: Risk decision handoff — warning page renders explanation.
   */
  readonly explanation: string | null;
}

// ── Constants ──────────────────────────────────────────────────────────────


/**
 * Maximum time (in milliseconds) that a pending navigation entry can live
 * before being automatically evicted. 30 seconds allows ample time for the
 * warning page to load and query the data.
 */
const PENDING_NAVIGATION_TIMEOUT_MS = 30_000;

// ── In-Memory Store ────────────────────────────────────────────────────────

/**
 * Map of tabId → PendingNavigation.
 *
 * There can be at most one pending intercepted navigation per tab at a time
 * because navigation interception serializes per-tab (a tab cannot navigate
 * to two URLs simultaneously).
 */
const _pendingNavigations = new Map<number, PendingNavigation>();

/**
 * Map of tabId → timeout handle for automatic eviction.
 */
const _evictionTimers = new Map<number, ReturnType<typeof setTimeout>>();

// ── Public API ─────────────────────────────────────────────────────────────

/**
 * Store a pending navigation for a given tab.
 *
 * If there is already a pending navigation for this tab, it is replaced
 * (the old entry is removed, and its eviction timer is cleared).
 *
 * @param tabId - The tab ID that was intercepted.
 * @param data - The pending navigation data to store.
 */
export function storePendingNavigation(
  tabId: number,
  data: PendingNavigation,
): void {
  // Clear any existing entry for this tab
  if (_pendingNavigations.has(tabId)) {
    removePendingNavigation(tabId);
  }

  _pendingNavigations.set(tabId, data);

  // Set automatic eviction timeout
  const timer = setTimeout(() => {
    _pendingNavigations.delete(tabId);
    _evictionTimers.delete(tabId);
  }, PENDING_NAVIGATION_TIMEOUT_MS);

  _evictionTimers.set(tabId, timer);
}

/**
 * Retrieve a pending navigation for a given tab WITHOUT consuming it.
 *
 * Unlike `queryPendingNavigation`, this does NOT remove the entry.
 * The entry remains available for subsequent queries and will be
 * cleaned up by the eviction timer or an explicit remove.
 *
 * S8-T3: Used to preserve pending navigation data so that the
 * override logging logic in `handleContinue()` can access the
 * risk level and matched signals when the user chooses to continue.
 *
 * @param tabId - The tab ID to peek.
 * @returns The pending navigation data, or null if none exists.
 */
export function peekPendingNavigation(
  tabId: number,
): PendingNavigation | null {
  return _pendingNavigations.get(tabId) ?? null;
}

/**
 * Retrieve and remove a pending navigation for a given tab.
 *
 * This is a consume-once operation — after the warning page retrieves
 * the data, the entry is removed to prevent replay.
 *
 * S8-T3: The `WARNING_PAGE_QUERY` handler now uses `peekPendingNavigation`
 * instead of this, so that override logging can still access the data.
 * This function is still used for final cleanup after the user continues
 * or goes back.
 *
 * @param tabId - The tab ID to query.
 * @returns The pending navigation data, or null if none exists.
 */
export function queryPendingNavigation(
  tabId: number,
): PendingNavigation | null {
  const data = _pendingNavigations.get(tabId) ?? null;
  if (data) {
    // Clear the eviction timer and remove the entry
    removePendingNavigation(tabId);
  }
  return data;
}

/**
 * Check whether there is a pending navigation for the given tab.
 *
 * @param tabId - The tab ID to check.
 * @returns true if a pending navigation exists.
 */
export function hasPendingNavigation(tabId: number): boolean {
  return _pendingNavigations.has(tabId);
}

/**
 * Remove a pending navigation for the given tab without consuming it.
 *
 * Used when:
 * - The user chooses to go back from the warning page.
 * - The user chooses to continue (we still clean up to release memory).
 * - The eviction timeout fires.
 *
 * @param tabId - The tab ID to remove.
 */
export function removePendingNavigation(tabId: number): void {
  _pendingNavigations.delete(tabId);

  const timer = _evictionTimers.get(tabId);
  if (timer !== undefined) {
    clearTimeout(timer);
    _evictionTimers.delete(tabId);
  }
}

/**
 * Clear all pending navigations and timers.
 *
 * Used primarily for testing and extension lifecycle events (e.g., on unload).
 */
export function clearAllPendingNavigations(): void {
  _pendingNavigations.clear();

  for (const timer of _evictionTimers.values()) {
    clearTimeout(timer);
  }
  _evictionTimers.clear();
}

/**
 * Get the number of pending navigation entries (for testing/inspection).
 *
 * @returns The count of entries in the store.
 */
export function pendingNavigationCount(): number {
  return _pendingNavigations.size;
}
