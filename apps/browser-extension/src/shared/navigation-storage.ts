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
 * Retrieve and remove a pending navigation for a given tab.
 *
 * This is a consume-once operation — after the warning page retrieves
 * the data, the entry is removed to prevent replay.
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
