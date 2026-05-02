/**
 * Scan history view — transforms raw scan history entries into display-safe
 * payloads for the settings page history view (S9-T4).
 *
 * S9-T4: Implement scan history view
 *
 * This module provides:
 * - `getHistoryPage(page, pageSize)` — paginated history with truncated URLs,
 *   risk level badges, timestamps, and matched signals summaries.
 * - `getHistoryPageResponse(page, pageSize)` — full response for the settings
 *   page including total count and pagination metadata.
 *
 * # Privacy
 *
 * - URLs are truncated/redacted for display to avoid leaking full URLs into
 *   the settings page unnecessarily.
 * - Normalized host is included for display purposes.
 * - Matched signals are summarized as signal names only — no raw matched values.
 * - Full explanation strings are provided only in expanded detail view.
 * - All data originates from the existing scan-history module which stores data
 *   exclusively in chrome.storage.local.
 */
import { getHistory } from './scan-history';
import type { ScanHistoryEntry } from './scan-history';
import type { HistoryPageEntry, GetHistoryPageResponse } from '../shared/messages';

// ── Constants ──────────────────────────────────────────────────────────────

/** Default number of entries per page. */
export const DEFAULT_PAGE_SIZE = 20;

/** Maximum URL display length before truncation. */
const MAX_URL_DISPLAY_LENGTH = 80;

// ── Public API ─────────────────────────────────────────────────────────────

/**
 * Get a single page of scan history entries for display in the settings page.
 *
 * @param page - Zero-based page index.
 * @param pageSize - Number of entries per page (default 20).
 * @returns A `GetHistoryPageResponse` with paginated, display-safe entries.
 */
export function getHistoryPage(
  page: number,
  pageSize: number = DEFAULT_PAGE_SIZE,
): GetHistoryPageResponse {
  const allEntries = getHistory();

  // Validate pagination parameters
  const safePage = Math.max(0, Math.floor(page));
  const safePageSize = Math.max(1, Math.min(200, Math.floor(pageSize)));

  const totalCount = allEntries.length;
  const totalPages = totalCount === 0 ? 0 : Math.ceil(totalCount / safePageSize);

  // Clamp page to valid range
  const clampedPage = Math.min(safePage, Math.max(0, totalPages - 1));

  // Slice the entries for this page
  const startIndex = clampedPage * safePageSize;
  const endIndex = Math.min(startIndex + safePageSize, totalCount);
  const pageEntries = allEntries.slice(startIndex, endIndex);

  // Transform to display-safe format
  const entries: HistoryPageEntry[] = pageEntries.map(transformEntry);

  return {
    type: 'history:get-page-result',
    version: '1.0',
    success: true,
    entries,
    totalCount,
    page: clampedPage,
    totalPages,
    error: null,
  };
}

/**
 * Get total count of history entries (for quick stats lookup).
 */
export function getHistoryEntryCount(): number {
  return getHistory().length;
}

// ── Display Helpers ─────────────────────────────────────────────────────────

/**
 * Format a risk level string to a display-friendly label.
 */
export function formatRiskLevel(riskLevel: string): string {
  switch (riskLevel) {
    case 'Safe':
      return 'Safe';
    case 'Low':
      return 'Low Risk';
    case 'Medium':
      return 'Medium Risk';
    case 'High':
      return 'High Risk';
    case 'Critical':
      return 'Critical';
    default:
      return riskLevel;
  }
}

/**
 * Get the CSS class suffix for a risk level badge.
 */
export function riskLevelBadgeClass(riskLevel: string): string {
  switch (riskLevel) {
    case 'Safe':
    case 'Low':
      return 'safe';
    case 'Medium':
      return 'warned';
    case 'High':
    case 'Critical':
      return 'blocked';
    default:
      return '';
  }
}

/**
 * Truncate a URL for display, keeping the end visible.
 *
 * @param url - The full URL string.
 * @param maxLength - Maximum display length (default 80).
 * @returns A truncated display string.
 */
export function truncateUrl(url: string, maxLength: number = MAX_URL_DISPLAY_LENGTH): string {
  if (!url || url.length <= maxLength) {
    return url;
  }

  // Keep the beginning (scheme + host) and end (path tail) visible
  const half = Math.floor((maxLength - 3) / 2);
  const start = url.slice(0, half);
  const end = url.slice(url.length - half);
  return `${start}...${end}`;
}

/**
 * Format a timestamp for display in the history view.
 *
 * @param isoString - ISO 8601 timestamp string.
 * @returns A human-readable date/time string.
 */
export function formatTimestamp(isoString: string): string {
  try {
    const date = new Date(isoString);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffHours = diffMs / (1000 * 60 * 60);

    // Show relative time for recent entries
    if (diffHours < 1) {
      const minutes = Math.round(diffMs / (1000 * 60));
      return `${minutes} min ago`;
    }
    if (diffHours < 24) {
      const hours = Math.floor(diffHours);
      return `${hours}h ago`;
    }
    if (diffHours < 48) {
      return 'Yesterday';
    }

    // For older entries, show the date
    return date.toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return isoString;
  }
}

/**
 * Format scan duration for display.
 *
 * @param ms - Duration in milliseconds.
 * @returns A human-readable duration string.
 */
export function formatDuration(ms: number): string {
  if (ms < 1) return '<1ms';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

// ── Internal Transform ──────────────────────────────────────────────────────

/**
 * Transform a single `ScanHistoryEntry` into a display-safe `HistoryPageEntry`.
 *
 * The transformation:
 * - Truncates the input URL to a safe display length
 * - Extracts matched signal names into a summary array
 * - Computes matched rule count from the result
 * - Extracts the explanation string (if available)
 * - Preserves the normalized host, risk level, timestamp, and scan duration
 */
function transformEntry(entry: ScanHistoryEntry): HistoryPageEntry {
  // Build matched signals summary from the scan result
  let matchedSignalsSummary: string[] = [];
  let explanation: string | null = null;
  let matchedRuleCount = 0;

  if (entry.success && entry.result) {
    // Extract signal names from the decision's matched signals
    if (
      entry.result.decision.matched_signals &&
      Array.isArray(entry.result.decision.matched_signals)
    ) {
      matchedSignalsSummary = entry.result.decision.matched_signals.map(
        (s) => s.signal_name,
      );
    }

    // Extract matched rule count
    if (typeof entry.result.rule_match_count === 'number') {
      matchedRuleCount = entry.result.rule_match_count;
    }

    // Build explanation from reasons, falling back to signal descriptions,
    // then to a risk-level-based default if both are empty.
    const reasons = entry.result.decision.reasons;
    const reasonsText = reasons && Array.isArray(reasons)
      ? reasons.map((r) => r.description).filter(Boolean).join('; ')
      : '';
    if (reasonsText) {
      explanation = reasonsText;
    } else {
      const signals = entry.result.decision.matched_signals;
      const signalDescriptions = signals && Array.isArray(signals)
        ? signals.map((s) => s.description).filter(Boolean).join('; ')
        : '';
      if (signalDescriptions) {
        explanation = signalDescriptions;
      } else {
        const level = String(entry.result.decision.risk_level);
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
  }

  return {
    id: entry.id,
    displayUrl: truncateUrl(entry.inputUrl),
    normalizedHost: entry.normalizedHost,
    riskLevel: entry.success && entry.result
      ? String(entry.result.decision.risk_level)
      : 'Error',
    scannedAt: entry.scannedAt,
    scanDurationMs: entry.scanDurationMs,
    success: entry.success,
    error: entry.error,
    matchedSignalsSummary,
    explanation,
    matchedRuleCount,
  };
}
