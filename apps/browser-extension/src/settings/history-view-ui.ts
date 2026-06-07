/**
 * Settings page history view UI (S9-T4).
 *
 * Provides a paginated, expandable scan history list within the
 * settings page's Scan History section. Features:
 *
 * - Paginated entries with risk-level badges, timestamps, scan duration
 * - Click-to-expand detail: matched signals list, explanation, matched rule count
 * - Pagination controls (prev / next / page indicator)
 * - Empty state with SVG illustration (S9-T8)
 * - Loading / error states
 *
 * # Accessibility (S9-T7)
 *
 * - All interactive elements have aria-labels
 * - Expand/collapse entries: role="button", tabindex="0", aria-expanded, aria-label
 * - Pagination buttons have aria-labels
 * - Escape key collapses the currently expanded entry
 * - aria-live="polite" on container for screen reader announcements
 * - Empty, loading, and error states include aria-live announcements
 */


import { SCAN_MESSAGE_TYPES } from '../shared/messages';
import type {
  GetHistoryPageResponse,
  HistoryPageEntry,
} from '../shared/messages';
import { announce } from '../shared/a11y-utils';

// ── Constants ──────────────────────────────────────────────────────────────

const DEFAULT_PAGE_SIZE = 20;
const DISPLAY_DATE_OPTIONS: Intl.DateTimeFormatOptions = {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
};

// ── State ──────────────────────────────────────────────────────────────────

interface HistoryViewState {
  currentPage: number;
  totalPages: number;
  totalCount: number;
  entries: HistoryPageEntry[];
  expandedIds: Set<string>;
  loading: boolean;
  error: string | null;
  searchQuery: string;
}

let state: HistoryViewState = {
  currentPage: 0,
  totalPages: 0,
  totalCount: 0,
  entries: [],
  expandedIds: new Set(),
  loading: false,
  error: null,
  searchQuery: '',
};

// ── Public API ─────────────────────────────────────────────────────────────

/**
 * Build the history view panel DOM element and attach event handlers.
 * Call this once when the settings page loads.
 */
export async function buildHistoryViewPanel(): Promise<HTMLElement> {
  const panel = createContainer();
  await loadPage(0);
  render(panel);
  return panel;
}

// ── DOM Construction ───────────────────────────────────────────────────────

function createContainer(): HTMLElement {
  const container = document.createElement('div');
  container.className = 'history-view';
  container.id = 'history-view-panel';
  container.setAttribute('role', 'region');
  container.setAttribute('aria-label', 'Scan history list');
  container.setAttribute('aria-live', 'polite');
  return container;
}

// ── Rendering ──────────────────────────────────────────────────────────────

function render(container: HTMLElement): void {
  container.innerHTML = '';

  if (state.loading) {
    container.appendChild(renderLoading());
    announce('Loading scan history.', 'polite');
    return;
  }

  if (state.error) {
    container.appendChild(renderError());
    attachRetryHandler(container);
    announce('Failed to load scan history. Please try again.', 'assertive');
    return;
  }

  if (state.entries.length === 0) {
    container.appendChild(renderEmpty());
    announce('No scan history available.', 'polite');
    return;
  }

  // ── Search bar ──────────────────────────────────────────────────
  const searchWrapper = document.createElement('div');
  searchWrapper.className = 'settings-search-wrapper';
  
  const searchIcon = document.createElement('span');
  searchIcon.className = 'settings-search-icon';
  searchIcon.textContent = '🔍';
  
  const searchInput = document.createElement('input');
  searchInput.className = 'settings-search-input';
  searchInput.type = 'text';
  searchInput.placeholder = 'Search scan history by domain...';
  searchInput.value = state.searchQuery;
  
  searchInput.addEventListener('input', (e) => {
    state.searchQuery = (e.target as HTMLInputElement).value.toLowerCase();
    const listEl = container.querySelector('.history-view__list');
    if (listEl) {
      const entries = listEl.querySelectorAll('.history-view__entry');
      entries.forEach((el) => {
        const entryEl = el as HTMLElement;
        const host = entryEl.querySelector('.history-view__host')?.textContent?.toLowerCase() ?? '';
        if (host.includes(state.searchQuery)) {
          entryEl.style.display = '';
        } else {
          entryEl.style.display = 'none';
        }
      });
    }
  });
  
  searchWrapper.appendChild(searchIcon);
  searchWrapper.appendChild(searchInput);
  container.appendChild(searchWrapper);

  // ── Entry list ─────────────────────────────────────────────────
  const list = document.createElement('div');
  list.className = 'history-view__list';

  for (const entry of state.entries) {
    const entryEl = renderEntry(entry);
    if (state.searchQuery && !entry.normalizedHost.toLowerCase().includes(state.searchQuery)) {
      entryEl.style.display = 'none';
    }
    list.appendChild(entryEl);
  }

  container.appendChild(list);

  // ── Pagination controls ───────────────────────────────────────
  container.appendChild(renderPagination());
}

// ── Entry Rendering ────────────────────────────────────────────────────────

function renderEntry(entry: HistoryPageEntry): HTMLElement {
  const entryEl = document.createElement('div');
  entryEl.className = 'history-view__entry';
  entryEl.dataset.entryId = entry.id;

  const isExpanded = state.expandedIds.has(entry.id);

  // ── Collapsed summary row (always visible) ──────────────────────
  const summary = document.createElement('div');
  summary.className = 'history-view__summary';
  summary.setAttribute('role', 'button');
  summary.setAttribute('tabindex', '0');
  summary.setAttribute('aria-expanded', String(isExpanded));
  summary.setAttribute('aria-label', `Toggle details for ${entry.displayUrl}`);

  // Risk level badge
  const badge = document.createElement('span');
  badge.className = `history-view__badge history-view__badge--${riskBadgeClass(entry.riskLevel)}`;
  badge.textContent = formatRiskDisplay(entry.riskLevel);
  summary.appendChild(badge);

  // Normalized host
  const host = document.createElement('span');
  host.className = 'history-view__host';
  host.textContent = entry.normalizedHost;
  host.title = entry.displayUrl;
  summary.appendChild(host);

  // Timestamp
  const time = document.createElement('span');
  time.className = 'history-view__time';
  time.textContent = formatTimestamp(entry.scannedAt);
  summary.appendChild(time);

  // Expand indicator
  const expandIcon = document.createElement('span');
  expandIcon.className = `history-view__expand-icon ${isExpanded ? 'history-view__expand-icon--open' : ''}`;
  expandIcon.textContent = isExpanded ? '▾' : '▸';
  summary.appendChild(expandIcon);

  // Toggle expand
  const toggleExpand = () => {
    const expanding = !state.expandedIds.has(entry.id);
    if (expanding) {
      state.expandedIds.add(entry.id);
      announce(`Expanded details for ${entry.normalizedHost}`, 'polite');
    } else {
      state.expandedIds.delete(entry.id);
      announce(`Collapsed details for ${entry.normalizedHost}`, 'polite');
    }
    // Re-render just this entry
    const parent = entryEl.parentElement;
    if (parent) {
      render(parent.parentElement!);
    }
  };

  summary.addEventListener('click', toggleExpand);
  summary.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      toggleExpand();
    }
  });

  // Escape key collapses the entry if it's expanded
  entryEl.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state.expandedIds.has(entry.id)) {
      e.preventDefault();
      state.expandedIds.delete(entry.id);
      announce(`Collapsed details for ${entry.normalizedHost}`, 'polite');
      render(entryEl.parentElement!);
      // Return focus to the summary button
      summary.focus();
    }
  });

  entryEl.appendChild(summary);

  // ── Expanded detail section ────────────────────────────────────
  if (isExpanded) {
    const detail = document.createElement('div');
    detail.className = 'history-view__detail';

    // Matched signals summary
    if (entry.matchedSignalsSummary.length > 0) {
      const signalsSection = document.createElement('div');
      signalsSection.className = 'history-view__detail-section';

      const signalsHeading = document.createElement('h4');
      signalsHeading.className = 'history-view__detail-heading';
      signalsHeading.textContent = 'Matched Signals';
      signalsSection.appendChild(signalsHeading);

      const signalsList = document.createElement('ul');
      signalsList.className = 'history-view__signal-list';
      for (const signalName of entry.matchedSignalsSummary) {
        const item = document.createElement('li');
        item.className = 'history-view__signal-item';
        item.textContent = signalName;
        signalsList.appendChild(item);
      }
      signalsSection.appendChild(signalsList);
      detail.appendChild(signalsSection);
    }

    // Explanation
    if (entry.explanation) {
      const explanationSection = document.createElement('div');
      explanationSection.className = 'history-view__detail-section';

      const explanationHeading = document.createElement('h4');
      explanationHeading.className = 'history-view__detail-heading';
      explanationHeading.textContent = 'Explanation';
      explanationSection.appendChild(explanationHeading);

      const explanationText = document.createElement('p');
      explanationText.className = 'history-view__explanation';
      explanationText.textContent = entry.explanation;
      explanationSection.appendChild(explanationText);
      detail.appendChild(explanationSection);
    }

    // Matched rule count
    if (entry.matchedRuleCount > 0) {
      const ruleCount = document.createElement('div');
      ruleCount.className = 'history-view__rule-count';
      ruleCount.textContent = `${entry.matchedRuleCount} rule${entry.matchedRuleCount !== 1 ? 's' : ''} matched`;
      detail.appendChild(ruleCount);
    }

    // Scan metadata (duration, success, error)
    const meta = document.createElement('div');
    meta.className = 'history-view__meta';

    const duration = document.createElement('span');
    duration.className = 'history-view__meta-item';
    duration.textContent = `Duration: ${formatDuration(entry.scanDurationMs)}`;
    meta.appendChild(duration);

    if (entry.success) {
      const successBadge = document.createElement('span');
      successBadge.className = 'history-view__meta-item history-view__meta-success';
      successBadge.textContent = '✓ Success';
      meta.appendChild(successBadge);
    } else if (entry.error) {
      const errorBadge = document.createElement('span');
      errorBadge.className = 'history-view__meta-item history-view__meta-error';
      errorBadge.textContent = `✗ ${entry.error}`;
      meta.appendChild(errorBadge);
    }

    detail.appendChild(meta);
    entryEl.appendChild(detail);
  }

  return entryEl;
}

// ── Pagination Rendering ───────────────────────────────────────────────────

function renderPagination(): HTMLElement {
  const nav = document.createElement('div');
  nav.className = 'history-view__pagination';

  // Prev button
  const prevBtn = document.createElement('button');
  prevBtn.className = 'history-view__page-btn';
  prevBtn.textContent = '← Prev';
  prevBtn.setAttribute('aria-label', 'Previous page of history');
  prevBtn.disabled = state.currentPage <= 0;
  prevBtn.addEventListener('click', async () => {
    if (state.currentPage > 0) {
      await loadPage(state.currentPage - 1);
      render(document.getElementById('history-view-panel')!);
    }
  });
  nav.appendChild(prevBtn);

  // Page indicator
  const indicator = document.createElement('span');
  indicator.className = 'history-view__page-indicator';
  indicator.textContent = `Page ${state.currentPage + 1} of ${state.totalPages || 1}`;
  nav.appendChild(indicator);

  // Next button
  const nextBtn = document.createElement('button');
  nextBtn.className = 'history-view__page-btn';
  nextBtn.textContent = 'Next →';
  nextBtn.setAttribute('aria-label', 'Next page of history');
  nextBtn.disabled = state.currentPage >= Math.max(0, state.totalPages - 1);
  nextBtn.addEventListener('click', async () => {
    if (state.currentPage < state.totalPages - 1) {
      await loadPage(state.currentPage + 1);
      render(document.getElementById('history-view-panel')!);
    }
  });
  nav.appendChild(nextBtn);

  // Total count
  const totalLabel = document.createElement('span');
  totalLabel.className = 'history-view__total-count';
  totalLabel.textContent = `${state.totalCount} total entr${state.totalCount !== 1 ? 'ies' : 'y'}`;
  nav.appendChild(totalLabel);

  return nav;
}

// ── Empty State ────────────────────────────────────────────────────────────

/**
 * Render the "no scan history" empty state with an SVG illustration.
 * S9-T8: Enhanced empty state with illustration.
 */
function renderEmpty(): HTMLElement {
  const empty = document.createElement('div');
  empty.className = 'history-view__empty';

  // SVG illustration: a shield with a checkmark
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('width', '64');
  svg.setAttribute('height', '64');
  svg.setAttribute('viewBox', '0 0 64 64');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'history-view__empty-icon');

  // Shield body
  const shield = document.createElementNS(svgNS, 'path');
  shield.setAttribute('d', 'M32 4L8 16v12c0 16.6 10.3 32.2 24 36 13.7-3.8 24-19.4 24-36V16L32 4z');
  shield.setAttribute('fill', '#e9ecef');
  svg.appendChild(shield);

  // Checkmark
  const check = document.createElementNS(svgNS, 'path');
  check.setAttribute('d', 'M22 34l8 8 12-16');
  check.setAttribute('stroke', '#9ca3af');
  check.setAttribute('stroke-width', '3');
  check.setAttribute('stroke-linecap', 'round');
  check.setAttribute('stroke-linejoin', 'round');
  check.setAttribute('fill', 'none');
  svg.appendChild(check);

  empty.appendChild(svg);

  const title = document.createElement('p');
  title.className = 'history-view__empty-title';
  title.textContent = 'No scan history yet';
  empty.appendChild(title);

  const desc = document.createElement('p');
  desc.className = 'history-view__empty-desc';
  desc.textContent = 'Scanned URLs will appear here once you start browsing.';
  empty.appendChild(desc);

  return empty;
}


// ── Loading State ──────────────────────────────────────────────────────────

function renderLoading(): HTMLElement {
  const loading = document.createElement('div');
  loading.className = 'history-view__loading';
  loading.textContent = 'Loading history…';
  return loading;
}

// ── Error State ────────────────────────────────────────────────────────────

function renderError(): HTMLElement {
  const error = document.createElement('div');
  error.className = 'history-view__error';
  error.textContent = state.error ? `Failed to load history: ${state.error}` : 'An error occurred while loading history.';
  return error;
}

function attachRetryHandler(container: HTMLElement): void {
  const retryBtn = document.createElement('button');
  retryBtn.className = 'settings-actions__btn settings-actions__btn--secondary';
  retryBtn.textContent = '⟳ Retry';
  retryBtn.setAttribute('aria-label', 'Retry loading history');
  retryBtn.addEventListener('click', async () => {
    state.error = null;
    state.loading = true;
    render(container);
    await loadPage(state.currentPage);
    render(container);
  });
  container.appendChild(retryBtn);
}

// ── Data Loading ───────────────────────────────────────────────────────────

async function loadPage(page: number): Promise<void> {
  state.loading = true;
  state.error = null;

  try {
    const response = await sendMessage<GetHistoryPageResponse>({
      type: SCAN_MESSAGE_TYPES.GET_HISTORY_PAGE,
      version: '1.0',
      page,
      pageSize: DEFAULT_PAGE_SIZE,
    });

    if (!response.success) {
      state.error = response.error ?? 'Unknown error loading history page.';
      state.entries = [];
      state.totalCount = 0;
      state.totalPages = 0;
    } else {
      state.entries = response.entries as HistoryPageEntry[];
      state.totalCount = response.totalCount;
      state.totalPages = response.totalPages;
      state.currentPage = response.page;
    }
  } catch (err) {
    state.error = err instanceof Error ? err.message : 'Failed to load history page.';
    state.entries = [];
    state.totalCount = 0;
    state.totalPages = 0;
  } finally {
    state.loading = false;
  }
}

/**
 * Refresh the history view from the current page.
 * Useful when history has been cleared or updated externally.
 */
export async function refreshHistoryView(): Promise<void> {
  await loadPage(state.currentPage);
  const panel = document.getElementById('history-view-panel');
  if (panel) {
    render(panel);
  }
}

// ── Utility Functions ──────────────────────────────────────────────────────

function sendMessage<T>(msg: Record<string, unknown>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    chrome.runtime.sendMessage(msg, (response: unknown) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
      } else {
        resolve(response as T);
      }
    });
  });
}

function riskBadgeClass(riskLevel: string): string {
  switch (riskLevel) {
    case 'Safe':
    case 'Low':
      return 'safe';
    case 'Medium':
      return 'medium';
    case 'High':
      return 'high';
    case 'Critical':
      return 'critical';
    case 'Error':
      return 'error';
    default:
      return 'unknown';
  }
}

function formatRiskDisplay(riskLevel: string): string {
  switch (riskLevel) {
    case 'Safe':
      return 'Safe';
    case 'Low':
      return 'Low';
    case 'Medium':
      return 'Medium';
    case 'High':
      return 'High';
    case 'Critical':
      return 'Critical';
    case 'Error':
      return 'Error';
    default:
      return riskLevel;
  }
}

function formatTimestamp(isoString: string): string {
  try {
    const date = new Date(isoString);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffHours = diffMs / (1000 * 60 * 60);

    if (diffHours < 1) {
      const minutes = Math.round(diffMs / (1000 * 60));
      return `${minutes}m ago`;
    }
    if (diffHours < 24) {
      const hours = Math.floor(diffHours);
      return `${hours}h ago`;
    }
    if (diffHours < 48) {
      return 'Yesterday';
    }
    return date.toLocaleDateString(undefined, DISPLAY_DATE_OPTIONS);
  } catch {
    return isoString;
  }
}

function formatDuration(ms: number): string {
  if (ms < 1) return '<1ms';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}
