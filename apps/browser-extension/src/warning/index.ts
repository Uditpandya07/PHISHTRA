/**
 * Warning page — interstitial displayed when navigation to a risky URL
 * is intercepted by the navigation interceptor.
 *
 * S7-T7: Navigation interception decision flow
 *
 * # Flow
 *
 * 1. The warning page loads with query parameters (`url`, `risk`, `tabId`).
 * 2. On load, it sends a WarningPageQueryRequest to the background service
 *    worker to retrieve the full pending navigation data (risk level,
 *    reasons, host, score).
 * 3. The warning page renders the risk decision with:
 *    - The destination domain
 *    - The risk level badge
 *    - Explanation of why the URL is considered risky
 *    - "Continue anyway" button (if override is allowed)
 *    - "Go back / Safe return" button
 * 4. On user action, it sends a WarningContinueRequest or WarningGoBackRequest
 *    to the background service worker.
 *
 * # Privacy
 *
 * - Only user-facing summary data is displayed (host, risk level, reasons).
 * - Full RiskDecision objects with matched signals are never exposed here.
 * - No data is persisted or transmitted externally.
 * - The warning page is a local extension page — no network requests.
 *
 * # Sprint 8 Delegation
 *
 * The warning UI is intentionally basic for S7-T7. Sprint 8 will add:
 * - Polished visual design with risk color tokens
 * - Deliberate confirmation (hold-to-continue)
 * - Local override log entry creation
 * - Accessibility (WCAG AA) compliance
 */

import { SCAN_MESSAGE_TYPES } from '../shared/messages';
import type {
  WarningPageQueryRequest,
  WarningPageQueryResponse,
  WarningContinueRequest,
  WarningGoBackRequest,
} from '../shared/messages';

// ── Constants ──────────────────────────────────────────────────────────────

/**
 * Risk-to-color mapping for the warning page UI.
 */
const RISK_COLORS: Record<string, string> = {
  Safe: '#1F7A4D',
  Low: '#52796F',
  Medium: '#9A6700',
  High: '#B42318',
  Critical: '#7A271A',
};

/**
 * Risk label text.
 */
const RISK_LABELS: Record<string, string> = {
  Safe: 'Safe',
  Low: 'Low Risk',
  Medium: 'Medium Risk',
  High: 'High Risk',
  Critical: 'Critical Risk',
};

// ── DOM References ─────────────────────────────────────────────────────────

/** Get a DOM element by ID with type assertion. */
function getEl(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Element #${id} not found`);
  return el;
}

/** Get an HTMLElement and assert it's an HTMLButtonElement. */
function getButton(id: string): HTMLButtonElement {
  return getEl(id) as HTMLButtonElement;
}

// ── Page State ─────────────────────────────────────────────────────────────

interface WarningPageState {
  url: string;
  tabId: number;
  riskLevel: string;
}

let _state: WarningPageState | null = null;

// ── Initialization ─────────────────────────────────────────────────────────

/**
 * Initialize the warning page.
 *
 * Parses query parameters, queries the background for pending navigation
 * data, and renders the warning UI.
 */
async function initialize(): Promise<void> {
  try {
    // Parse query parameters
    const params = new URLSearchParams(window.location.search);
    const url = params.get('url') ?? '';
    const riskLevel = params.get('risk') ?? 'Unknown';
    const tabIdStr = params.get('tabId') ?? '0';
    const tabId = parseInt(tabIdStr, 10);

    if (!url) {
      renderNoData('No URL information available.');
      return;
    }

    _state = { url, tabId, riskLevel };

    // Query background for full pending navigation data
    const queryMsg: WarningPageQueryRequest = {
      type: SCAN_MESSAGE_TYPES.WARNING_PAGE_QUERY,
      version: '1.0',
      tabId,
    };

    const response = await chrome.runtime.sendMessage(queryMsg);
    const data = response as WarningPageQueryResponse;

    if (!data || !data.success || !data.url) {
      renderNoData(
        data?.error ?? 'Unable to retrieve warning details. The warning may have expired.',
      );
      return;
    }

    // Render the warning page with the pending navigation data
    renderWarning(data);
  } catch (err) {
    console.warn('[PhishGuard] Warning page initialization error:', err);
    renderNoData('An error occurred while loading the warning page.');
  }
}

// ── Rendering ──────────────────────────────────────────────────────────────

/**
 * Render the warning page with the intercepted navigation data.
 *
 * @param data - The pending navigation data from the background.
 */
function renderWarning(data: WarningPageQueryResponse): void {
  const app = getEl('app');
  const riskColor = RISK_COLORS[data.riskLevel ?? ''] ?? '#666';
  const riskLabel = RISK_LABELS[data.riskLevel ?? ''] ?? data.riskLevel ?? 'Unknown';

  // Determine the display host
  const displayHost = data.normalizedHost ?? data.registrableDomain ?? extractHost(data.url ?? '');

  // Build reasons HTML
  let reasonsHtml = '';
  if (data.reasons && data.reasons.length > 0) {
    reasonsHtml = `
      <div class="warning-reasons">
        <h3>Why this page is flagged</h3>
        <ul>
          ${data.reasons.map((r) => `
            <li>
              <strong>${escapeHtml(r.category)}:</strong>
              ${escapeHtml(r.description)}
            </li>
          `).join('')}
        </ul>
      </div>
    `;
  }

  // Build score display
  const scorePercent = data.numericScore != null
    ? Math.round(data.numericScore * 100)
    : null;

  app.innerHTML = `
    <div class="warning-container" style="border-top: 4px solid ${riskColor};">
      <!-- Header -->
      <div class="warning-header">
        <div class="risk-badge" style="background-color: ${riskColor};">
          ${escapeHtml(riskLabel)}
        </div>
        <h1>Navigation Warning</h1>
      </div>

      <!-- Destination -->
      <div class="warning-destination">
        <p class="destination-label">You are about to visit:</p>
        <p class="destination-host">${escapeHtml(displayHost)}</p>
        <p class="destination-url">${escapeHtml(data.url ?? '')}</p>
      </div>

      <!-- Risk Score -->
      <div class="warning-score">
        <p>
          <strong>Phishing Risk Score:</strong>
          <span style="color: ${riskColor}; font-weight: bold;">
            ${scorePercent != null ? `${scorePercent}%` : 'N/A'}
          </span>
        </p>
      </div>

      <!-- Reasons -->
      ${reasonsHtml}

      <!-- WASM Notice -->
      ${!data.isWasmAvailable ? `
        <div class="wasm-notice">
          <p>⚠️ Scanner engine unavailable. The risk assessment may be incomplete.</p>
        </div>
      ` : ''}

      <!-- Actions -->
      <div class="warning-actions">
        <button id="btn-go-back" class="btn btn-primary">
          ← Go Back (Safe)
        </button>
        <button id="btn-continue" class="btn btn-danger">
          Continue Anyway →
        </button>
      </div>

      <p class="warning-footer">
        PhishGuard AI detected this URL may be a phishing attempt.
        Exercise caution if you choose to proceed.
      </p>
    </div>
  `;

  // Attach event handlers
  const btnGoBack = getButton('btn-go-back');
  const btnContinue = getButton('btn-continue');

  btnGoBack.addEventListener('click', handleGoBack);
  btnContinue.addEventListener('click', handleContinue);
}

/**
 * Render a fallback message when no navigation data is available.
 *
 * @param message - The message to display.
 */
function renderNoData(message: string): void {
  const app = getEl('app');
  app.innerHTML = `
    <div class="warning-container warning-container--error">
      <h1>Warning Unavailable</h1>
      <p>${escapeHtml(message)}</p>
      <button id="btn-go-back" class="btn btn-primary">
        ← Return
      </button>
    </div>
  `;

  const btnGoBack = getButton('btn-go-back');
  btnGoBack.addEventListener('click', () => {
    // Navigate to a safe page
    chrome.runtime.sendMessage({
      type: SCAN_MESSAGE_TYPES.WARNING_GO_BACK,
      version: '1.0',
      tabId: _state?.tabId ?? 0,
    } satisfies WarningGoBackRequest).catch(() => {
      // If messaging fails, try to navigate directly
      window.location.href = 'about:blank';
    });
  });
}

// ── Event Handlers ─────────────────────────────────────────────────────────

/**
 * Handle the "Go Back" button click.
 *
 * Sends a WarningGoBackRequest to the background service worker,
 * which will navigate the tab to a safe page.
 */
function handleGoBack(): void {
  if (!_state) return;

  // Disable buttons to prevent double-clicks
  disableButtons();

  chrome.runtime.sendMessage({
    type: SCAN_MESSAGE_TYPES.WARNING_GO_BACK,
    version: '1.0',
    tabId: _state.tabId,
  } satisfies WarningGoBackRequest).catch((err: unknown) => {
    console.warn('[PhishGuard] Go-back message failed:', err);
  });
}

/**
 * Handle the "Continue Anyway" button click.
 *
 * Sends a WarningContinueRequest to the background service worker,
 * which will navigate the tab to the risky URL.
 */
function handleContinue(): void {
  if (!_state) return;

  // Disable buttons to prevent double-clicks
  disableButtons();

  chrome.runtime.sendMessage({
    type: SCAN_MESSAGE_TYPES.WARNING_CONTINUE,
    version: '1.0',
    tabId: _state.tabId,
    url: _state.url,
  } satisfies WarningContinueRequest).catch((err: unknown) => {
    console.warn('[PhishGuard] Continue message failed:', err);
  });
}

// ── Helpers ────────────────────────────────────────────────────────────────

/**
 * Disable all action buttons to prevent double-clicks.
 */
function disableButtons(): void {
  const buttons = document.querySelectorAll('.btn');
  buttons.forEach((btn) => {
    (btn as HTMLButtonElement).disabled = true;
  });
}

/**
 * Escape HTML special characters in a string to prevent XSS.
 *
 * @param str - The string to escape.
 * @returns The escaped string safe for innerHTML.
 */
function escapeHtml(str: string): string {
  const div = document.createElement('div');
  div.appendChild(document.createTextNode(str));
  return div.innerHTML;
}

/**
 * Extract the hostname from a URL string.
 *
 * @param url - The URL to parse.
 * @returns The hostname, or the original string if parsing fails.
 */
function extractHost(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

// ── Start ──────────────────────────────────────────────────────────────────

// Execute initialization when the DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initialize);
} else {
  initialize();
}
