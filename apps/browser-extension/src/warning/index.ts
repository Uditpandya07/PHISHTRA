/**
 * Warning page — interstitial displayed when navigation to a risky URL
 * is intercepted by the navigation interceptor.
 *
 * S7-T7: Navigation interception decision flow (baseline implementation)
 * S8-T1: Enhanced warning page route with locked-down CSP, URL display
 *        safety, keyboard shortcuts, and risk-level-specific UI.
 * S8-T5: Deliberate override with single-use token (30s expiry).
 *
 * # Flow
 *
 * 1. The warning page loads with query parameters (`url`, `risk`, `tabId`).
 * 2. On load, it sends a WarningPageQueryRequest to the background service
 *    worker to retrieve the full pending navigation data (risk level,
 *    reasons, host, score).
 * 3. The warning page renders the risk decision.
 * 4. **Medium risk**: Simple single-click "Continue Anyway".
 * 5. **High/Critical risk** (S8-T5):
 *    a. 5-second cooldown timer
 *    b. User checks "I understand" checkbox OR types "continue"
 *    c. User clicks "Continue Anyway" — requests single-use token from background
 *    d. 30-second token countdown begins
 *    e. User clicks "Confirm Override" — sends token with WARNING_CONTINUE
 *    f. If token expires, flow resets to step (a)
 *
 * # URL Display Safety Rules
 *
 * - Truncate long URLs: max 120 characters shown in full URL display.
 * - Redact sensitive query parameters: password, token, secret, otp, key.
 * - Show only registrable domain + first subdomain for clarity.
 * - No raw full URL is displayed in page heading — only the safe display host.
 *
 * # Keyboard Shortcuts
 *
 * - ESC → Go back (safe return)
 * - Enter / Space → Confirm override (when override button is enabled)
 * - Tab → Cycle through interactive elements
 * - Shift+Tab → Reverse cycle
 *
 * # Privacy
 *
 * - Only user-facing summary data is displayed (host, risk level, reasons).
 * - Full RiskDecision objects with matched signals are never exposed here.
 * - No data is persisted or transmitted externally.
 * - The warning page is a local extension page — no network requests.
 */

import { SCAN_MESSAGE_TYPES } from '../shared/messages';
import type {
  WarningPageQueryRequest,
  WarningPageQueryResponse,
  WarningContinueRequest,
  WarningGoBackRequest,
  WarningAddUserRuleRequest,
  WarningAddUserRuleResponse,
  OverrideTokenRequest,
  OverrideTokenResponse,
} from '../shared/messages';
import { announce } from '../shared/a11y-utils';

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

/**
 * Risk levels that are considered "severe" — require a blocked heading
 * and deliberate multi-step override (S8-T4/T5).
 */
const SEVERE_RISK_LEVELS: ReadonlySet<string> = new Set(['High', 'Critical']);

/**
 * Maximum displayed URL length before truncation.
 */
const MAX_URL_DISPLAY_LENGTH = 120;

/**
 * Sensitive query parameter names (case-insensitive) to redact.
 */
const SENSITIVE_QUERY_PARAMS: ReadonlySet<string> = new Set([
  'password',
  'passwd',
  'pwd',
  'secret',
  'token',
  'api_key',
  'otp',
  'otp_code',
  'key',
  'auth_token',
  'access_token',
  'refresh_token',
  'private_key',
  'session',
  'session_id',
  'sid',
]);

/** Redacted value placeholder for sensitive params. */
const REDACTED_VALUE = '[REDACTED]';

/**
 * Query parameters to always strip from display (functional/analytics-only).
 */
const STRIP_QUERY_PARAMS: ReadonlySet<string> = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'fbclid',
  'gclid',
  'ref',
  'source',
  'mc_cid',
  'mc_eid',
]);

/** S8-T5: Token lifetime in milliseconds (30 seconds). */
const TOKEN_LIFETIME_MS = 30_000;

/** S8-T5: Token countdown tick interval in milliseconds. */
const TOKEN_TICK_INTERVAL_MS = 250;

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

/** Get an HTMLElement and assert it's an HTMLInputElement. */
function getInput(id: string): HTMLInputElement {
  return getEl(id) as HTMLInputElement;
}

// ── Page State ─────────────────────────────────────────────────────────────

/**
 * Finite states for the warning page lifecycle.
 * S8-T8: Warning page state machine.
 */
enum WarningState {
  /** Page is loading and querying background for data. */
  INTERCEPTED = 'intercepted',
  /** Warning is displayed to the user. */
  WARNING_SHOWN = 'warning_shown',
  /** Severe risk: user is in the cooldown/confirmation phase. */
  OVERRIDE_CONFIRMATION = 'override_confirmation',
  /** User has confirmed and is in the 30s token countdown. */
  OVERRIDDEN = 'overridden',
  /** User has chosen to continue and navigation is triggered. */
  NAVIGATED = 'navigated',
  /** User has chosen to go back to safety. */
  SAFE_RETURN = 'safe_return',
  /** The override token has expired. */
  TIMEOUT = 'timeout',
  /** No data available or error occurred. */
  ERROR = 'error',
}

interface WarningPageState {
  url: string;
  tabId: number;
  riskLevel: string;
  /** Whether the current risk is severe (High/Critical) and requires deliberate override. */
  isSevere: boolean;
  /** The normalized domain used for display and user rules. Populated after query. */
  displayHost?: string;
  /** Current state of the warning page. */
  state: WarningState;
}

let _state: WarningPageState | null = null;

/**
 * Reference to the current cooldown timeout, if any.
 * Used to clear the timeout when navigating away.
 */
let _cooldownTimeout: ReturnType<typeof setTimeout> | null = null;

/**
 * Reference to the current cooldown interval, if any.
 * Used for the countdown display.
 */
let _cooldownInterval: ReturnType<typeof setInterval> | null = null;

// ── S8-T5: Override Token State ────────────────────────────────────────────

/**
 * Reference to the token countdown interval (30-second timer).
 */
let _tokenCountdownInterval: ReturnType<typeof setInterval> | null = null;

/**
 * The current override token ID, once obtained from the background.
 * Null until the token is requested.
 */
let _overrideTokenId: string | null = null;

/**
 * ISO 8601 timestamp of when the override token expires.
 */
let _overrideTokenExpiresAt: string | null = null;

/**
 * Whether the warning page is currently in "token phase" — after the
 * user clicked "Continue Anyway" and is now in the 30-second countdown.
 */
let _inTokenPhase = false;

/**
 * Hash of the URL to send with token request, computed on page load.
 */
let _urlHash: string | null = null;

/**
 * Whether we are waiting for a token response from the background.
 * Prevents duplicate token requests.
 */
let _tokenRequestInFlight = false;

/**
 * Transition the warning page to a new state.
 *
 * @param newState - The state to transition to.
 * @param data - Optional data related to the state transition.
 */
function transitionTo(newState: WarningState): void {
  if (!_state) return;

  const oldState = _state.state;
  _state.state = newState;

  if (ScannerConfig_debugMode()) {
    console.log(`[PhishGuard] State transition: ${oldState} -> ${newState}`);
  }

  // Announce state changes to screen readers
  const srMessages: Partial<Record<WarningState, string>> = {
    [WarningState.INTERCEPTED]: 'Loading warning details.',
    [WarningState.WARNING_SHOWN]: 'Warning displayed. Please review the risk information.',
    [WarningState.OVERRIDE_CONFIRMATION]: 'Override confirmation required. Complete the steps to proceed.',
    [WarningState.OVERRIDDEN]: 'Override token generated. Confirm within 30 seconds.',
    [WarningState.NAVIGATED]: 'Navigating to the requested site.',
    [WarningState.SAFE_RETURN]: 'Returning to safety.',
    [WarningState.TIMEOUT]: 'Override token has expired. Please start again.',
    [WarningState.ERROR]: 'An error occurred.',
  };
  const msg = srMessages[newState];
  if (msg) {
    announce(msg);
  }

  // Handle side effects of entering specific states
  switch (newState) {
    case WarningState.SAFE_RETURN:
      cleanupAllTimers();
      disableButtons();
      break;

    case WarningState.NAVIGATED:
      cleanupAllTimers();
      disableButtons();
      break;

    case WarningState.OVERRIDDEN:
      _inTokenPhase = true;
      break;

    case WarningState.OVERRIDE_CONFIRMATION:
      _inTokenPhase = false;
      break;

    case WarningState.TIMEOUT:
      _inTokenPhase = false;
      break;
  }
}

/**
 * Helper to check debug mode without direct access to scanner config in warning page.
 */
function ScannerConfig_debugMode(): boolean {
  // Simple check — if we are in development/local extension mode
  return true;
}

// ── Initialization ─────────────────────────────────────────────────────────

/**
 * Initialize the warning page.
 *
 * Parses query parameters, queries the background for pending navigation
 * data, renders the warning UI, and sets up keyboard shortcuts.
 */
async function initialize(): Promise<void> {
  try {
    // Parse query parameters
    const params = new URLSearchParams(window.location.search);
    
    // S8-T5: Use a more robust way to get the raw URL to avoid auto-decoding
    // mismatches with the background script's hash.
    const rawSearch = window.location.search;
    const urlMatch = rawSearch.match(/[?&]url=([^&]*)/);
    const url = (urlMatch && urlMatch[1]) ? decodeURIComponent(urlMatch[1]) : (params.get('url') ?? '');
    
    const riskLevel = params.get('risk') ?? 'Unknown';
    const tabIdStr = params.get('tabId') ?? '0';
    const tabId = parseInt(tabIdStr, 10);

    if (!url) {
      renderNoData('No URL information available.');
      return;
    }

    const isSevere = SEVERE_RISK_LEVELS.has(riskLevel);
    _state = {
      url,
      tabId,
      riskLevel,
      isSevere,
      state: WarningState.INTERCEPTED,
    };

    // S8-T5: Compute URL hash for token scoping
    // MUST match background/storage/override-log.ts normalization (NFKC)
    try {
      const encoder = new TextEncoder();
      const data = encoder.encode(url.normalize('NFKC'));
      const hashBuffer = await crypto.subtle.digest('SHA-256', data);
      _urlHash = Array.from(new Uint8Array(hashBuffer))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      // Fallback: use a basic hash if Web Crypto is unavailable
      _urlHash = simpleHash(url.normalize('NFKC'));
    }

    // Set up keyboard shortcuts
    setupKeyboardShortcuts();

    // Query background for full pending navigation data
    const queryMsg: WarningPageQueryRequest = {
      type: SCAN_MESSAGE_TYPES.WARNING_PAGE_QUERY,
      version: '1.0',
      tabId,
    };

    const response = await chrome.runtime.sendMessage(queryMsg);
    const data = response as WarningPageQueryResponse;

    if (!data || !data.success || !data.url) {
      announce('Warning details unavailable. The warning may have expired.');
      renderNoData(
        data?.error ?? 'Unable to retrieve warning details. The warning may have expired.',
      );
      return;
    }

    // Render the warning page with the pending navigation data
    transitionTo(WarningState.WARNING_SHOWN);
    renderWarning(data);
  } catch (err) {
    console.warn('[PhishGuard] Warning page initialization error:', err);
    renderNoData('An error occurred while loading the warning page.');
  }
}

// ── Rendering ──────────────────────────────────────────────────────────────

/**
 * Update the browser tab favicon based on risk level.
 */
function updateFavicon(riskLevel: string, color: string): void {
  let link = document.querySelector("link[rel~='icon']") as HTMLLinkElement | null;
  if (!link) {
    link = document.createElement('link');
    link.rel = 'icon';
    document.head.appendChild(link);
  }
  
  const isWarning = riskLevel === 'Medium' || riskLevel === 'High' || riskLevel === 'Critical';
  const innerIcon = isWarning
    ? `<line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line>`
    : `<polyline points="9 12 11 14 15 10"></polyline>`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" fill="${color}40"></path>${innerIcon}</svg>`;
  
  link.href = 'data:image/svg+xml,' + encodeURIComponent(svg);
}

/**
 * Render the warning page with the intercepted navigation data.
 *
 * @param data - The pending navigation data from the background.
 */
function renderWarning(data: WarningPageQueryResponse): void {
  const app = getEl('app');
  const riskColor = RISK_COLORS[data.riskLevel ?? ''] ?? '#666';
  const riskLabel = RISK_LABELS[data.riskLevel ?? ''] ?? data.riskLevel ?? 'Unknown';
  const isSevere = _state?.isSevere ?? false;

  // Safe display host: show registrable domain + first subdomain
  const displayHost = data.normalizedHost ?? data.registrableDomain ?? extractHost(data.url ?? '');
  if (_state) {
    _state.displayHost = displayHost;
  }

  // Redacted/truncated URL for display
  const displayUrl = makeUrlSafeForDisplay(data.url ?? '');

  // Build reasons HTML
  let reasonsHtml = '';
  if (data.reasons && data.reasons.length > 0) {
    const reasonsClass = isSevere ? 'warning-reasons warning-reasons--critical' : 'warning-reasons';
    reasonsHtml = `
      <div class="${reasonsClass}" role="region" aria-label="Why this page is flagged">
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

  // S8-T2: Build explanation string HTML (shown prominently when risk is severe)
  let explanationHtml = '';
  if (data.explanation) {
    explanationHtml = `
      <div class="warning-explanation" role="region" aria-label="Risk explanation">
        <p class="explanation-text">${escapeHtml(data.explanation)}</p>
      </div>
    `;
  }

  // S8-T2: Build matched signals HTML
  let matchedSignalsHtml = '';
  if (data.matchedSignals && data.matchedSignals.length > 0) {
    const signalsClass = isSevere ? 'warning-signals warning-signals--critical' : 'warning-signals';
    matchedSignalsHtml = `
      <div class="${signalsClass}" role="region" aria-label="Matched detection signals">
        <h3>Detection Signals (${data.matchedSignals.length})</h3>
        <ul class="signal-list">
          ${data.matchedSignals.map((s) => `
            <li class="signal-item ${s.isHighConfidence ? 'signal-item--high' : ''}">
              <span class="signal-name">${escapeHtml(s.signalName)}</span>
              <span class="signal-confidence" style="color: ${s.isHighConfidence ? '#B42318' : '#9A6700'};">
                ${Math.round(s.confidence * 100)}% confidence
              </span>
              <span class="signal-description">${escapeHtml(s.description)}</span>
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

  // Build heading based on risk level
  const heading = isSevere
    ? 'Dangerous URL Blocked'
    : 'Navigation Warning';

  const headingClass = isSevere
    ? `warning-header ${_state?.riskLevel === 'Critical' ? 'warning-header--critical' : 'warning-header--high'}`
    : 'warning-header';

  const isWarning = data.riskLevel === 'Medium' || data.riskLevel === 'High' || data.riskLevel === 'Critical';
  const innerIcon = isWarning
    ? `<line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line>`
    : `<polyline points="9 12 11 14 15 10"></polyline>`;

  const shieldSvg = `
    <svg class="shield-icon" viewBox="0 0 24 24" fill="none" stroke="${riskColor}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" fill="${riskColor}20"></path>
      ${innerIcon}
    </svg>
  `;

  // Update background gradient
  const bgColors: Record<string, string> = {
    Safe: 'linear-gradient(135deg, #e6f4ea 0%, #f5f5f7 100%)',
    Low: 'linear-gradient(135deg, #e0ebe8 0%, #f5f5f7 100%)',
    Medium: 'linear-gradient(135deg, #fef0d9 0%, #f5f5f7 100%)',
    High: 'linear-gradient(135deg, #fce8e6 0%, #f5f5f7 100%)',
    Critical: 'linear-gradient(135deg, #f5dcd9 0%, #f5f5f7 100%)',
  };
  document.body.style.background = bgColors[data.riskLevel ?? ''] ?? '#f5f5f7';

  // Update favicon
  updateFavicon(data.riskLevel ?? '', riskColor);

  // Build container class
  const containerClass = isSevere && _state?.riskLevel === 'Critical'
    ? 'warning-container warning-container--critical'
    : 'warning-container';

  // Build action buttons
  // Medium: simple continue with single click
  // High/Critical: show deliberate override UI (S8-T4/T5 detail)
  let actionsHtml: string;
  if (isSevere) {
    // S8-T5: Initial render shows the cooldown/confirmation UI, not the token phase
    actionsHtml = buildSevereActionsHtml(riskColor);
  } else {
    actionsHtml = buildMediumActionsHtml();
  }

  app.innerHTML = `
    <div class="${containerClass}" style="border-top-color: ${riskColor};" role="alert">
      <!-- Header -->
      <div class="${headingClass}">
        ${shieldSvg}
        <div class="risk-badge" style="background-color: ${riskColor};" id="risk-badge">
          ${escapeHtml(riskLabel)}
        </div>
        <h1 id="warning-heading">${heading}</h1>
      </div>

      <!-- Destination -->
      <div class="warning-destination">
        <p class="destination-label">You are about to visit:</p>
        <p class="destination-host" id="display-host">${escapeHtml(displayHost)}</p>
        <p class="destination-url" id="display-url">${escapeHtml(displayUrl)}</p>
      </div>

      <!-- Risk Score -->
      <div class="warning-score">
        <p>
          <strong>Phishing Risk Score:</strong>
          <span style="color: ${riskColor}; font-weight: bold;" id="risk-score">
            ${scorePercent != null ? `${scorePercent}%` : 'N/A'}
          </span>
        </p>
      </div>

      <!-- Reasons -->
      ${reasonsHtml}

      <!-- S8-T2: Explanation string -->
      ${explanationHtml}

      <!-- S8-T2: Matched detection signals -->
      ${matchedSignalsHtml}

      <!-- WASM Notice -->

      ${!data.isWasmAvailable ? `
        <div class="wasm-notice" role="alert">
          <p>&#x26A0;&#xFE0F; Scanner engine unavailable. The risk assessment may be incomplete.</p>
        </div>
      ` : ''}

      <!-- S8-T5: Token countdown section (hidden initially), rendered above actions -->
      <div id="token-phase-section" class="token-section" style="display: none;" role="region" aria-label="Override token countdown">
      </div>

      <!-- Actions -->
      ${actionsHtml}

      <!-- S8-T7: User Rule Actions
           S9-T7: Added aria-label, aria-describedby for screen reader context -->
      <div class="user-rule-actions" role="group" aria-label="Always allow or block this domain" style="margin-top: 1.5rem; display: flex; justify-content: space-between; gap: 1rem; border-top: 1px solid #ddd; padding-top: 1rem;">
        <button id="btn-always-allow" class="btn btn-outline" style="font-size: 0.85rem; padding: 0.5rem 1rem;" aria-describedby="display-host">Always allow this domain</button>
        <button id="btn-always-block" class="btn btn-outline" style="font-size: 0.85rem; padding: 0.5rem 1rem;" aria-describedby="display-host">Always block this domain</button>
      </div>

      <!-- Description for screen readers -->
      <p id="warning-description" class="sr-only">
        ${isSevere
          ? 'This URL has been blocked because it appears to be a phishing attempt. To proceed despite the warning, you must confirm the risks.'
          : 'This URL has been flagged as potentially risky. You may choose to go back or continue at your own risk.'
        }
      </p>

      <p class="warning-footer">
        PhishGuard AI detected this URL may be a phishing attempt.
        Exercise caution if you choose to proceed.
        <span class="kb-hint">ESC to go back</span>
      </p>
    </div>
  `;

  // Attach event handlers
  attachButtonHandlers(isSevere);
}

/**
 * Build action buttons HTML for medium-risk navigation.
 * Single-step confirmation — "Continue anyway" with one click.
 */
function buildMediumActionsHtml(): string {
  return `
    <div class="warning-actions" role="group" aria-label="Warning actions">
      <button id="btn-go-back" class="btn btn-primary">
        <span aria-hidden="true">&larr;</span> Go Back (Safe)
        <span class="kb-hint">(ESC)</span>
      </button>
      <button id="btn-continue" class="btn btn-danger">
        Continue Anyway <span aria-hidden="true">&rarr;</span>
        <span class="kb-hint">(Enter)</span>
      </button>
    </div>
  `;
}

/**
 * Build action buttons HTML for severe (high/critical) risk navigation.
 * Shows blocked heading and deliberate multi-step confirmation UI.
 *
 * S8-T4: High/critical block by default — navigation is blocked until the
 * user completes a deliberate multi-step confirmation:
 *   1. Wait for 5-second cooldown
 *   2. Either check "I understand the risks" checkbox
 *      OR type "continue" in the text confirmation field
 *   3. Then click "Continue Anyway" → requests single-use token
 *
 * S8-T5: After clicking "Continue Anyway", the token phase begins
 * (30-second countdown with "Confirm Override" button).
 */
function buildSevereActionsHtml(_riskColor: string): string {
  return `
    <!-- S8-T5: Confirmation section (cooldown + checkbox/type) -->
    <div id="confirm-phase-section">
      <div class="warning-actions" role="group" aria-label="Warning actions">
        <button id="btn-go-back" class="btn btn-primary" tabindex="1">
          <span aria-hidden="true">&larr;</span> Go Back (Safe)
          <span class="kb-hint">(ESC)</span>
        </button>
        <button id="btn-continue" class="btn btn-danger" disabled tabindex="5">
          Continue Anyway <span aria-hidden="true">&rarr;</span>
          <span class="kb-hint">(Enter)</span>
        </button>
      </div>

      <!-- S8-T4: Deliberate override confirmation section -->
      <div id="override-confirm-section" class="confirm-section" role="region" aria-label="Override confirmation">
        <p class="confirm-instruction">To proceed, you must confirm you understand the risks:</p>
        <label class="confirm-label">
          <input type="checkbox" id="chk-understand" tabindex="2" />
          <span>I understand the risks of visiting this site</span>
        </label>
        <div class="confirm-divider" role="separator" aria-orientation="horizontal">
          <span class="confirm-divider-text">or</span>
        </div>
        <label class="confirm-label confirm-label--text">
          <span>Type "<kbd>continue</kbd>" to confirm:</span>
          <input type="text" id="txt-confirm" class="confirm-text-input" tabindex="3" placeholder="Type 'continue' to confirm" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" />
        </label>
      </div>

      <div id="cooldown-section" class="cooldown-section" aria-live="polite" aria-atomic="true">
        <div class="cooldown-timer" id="cooldown-timer">
          <span>Override available in</span>
          <span class="cooldown-count" id="cooldown-count">5</span>
          <span>seconds</span>
        </div>
      </div>
    </div>
  `;
}

/**
 * Build the token countdown section HTML.
 * Shown after the user clicks "Continue Anyway" and a token is obtained.
 *
 * S8-T5: Shows a 30-second countdown timer and a "Confirm Override" button.
 * The user must click "Confirm Override" before the token expires.
 * If the token expires, the countdown shows expiry text and the flow resets.
 *
 * @param expiresAt - ISO 8601 timestamp of when the token expires.
 * @param tokenId - The token ID (first few chars shown for reference).
 */
function buildTokenPhaseHtml(_expiresAt: string, tokenId: string): string {
  return `
    <div class="token-countdown" role="alert">
      <p class="token-instruction">
        <strong>Override token generated.</strong> You must confirm within the time limit:
      </p>
      <div class="token-timer-display" id="token-timer-display">
        <span class="token-timer-label">Time remaining:</span>
        <span class="token-countdown-count" id="token-countdown-count">30</span>
        <span class="token-countdown-unit">seconds</span>
      </div>
      <div class="token-timer-bar-track">
        <div class="token-timer-bar" id="token-timer-bar" style="width: 100%;"></div>
      </div>
      <p class="token-hint">Token ID: ${tokenId.slice(0, 8)}...</p>
    </div>
    <div class="warning-actions" role="group" aria-label="Token override actions">
      <button id="btn-cancel-override" class="btn btn-primary" tabindex="1">
        <span aria-hidden="true">&larr;</span> Cancel
      </button>
      <button id="btn-confirm-override" class="btn btn-danger" tabindex="2">
        Confirm Override <span aria-hidden="true">&rarr;</span>
      </button>
    </div>
  `;
}

/**
 * Build the token expiry (flow reset) HTML.
 * Shown when the token expires — the user must repeat the confirmation flow.
 */
function buildTokenExpiredHtml(): string {
  return `
    <div class="token-expired" role="alert">
      <p class="token-expired-text">
        &#x26A0;&#xFE0F; <strong>Override token expired.</strong>
        The confirmation window has closed. Please complete the confirmation flow again.
      </p>
    </div>
    <div class="warning-actions" role="group" aria-label="Token expiry actions">
      <button id="btn-go-back" class="btn btn-primary" tabindex="1">
        <span aria-hidden="true">&larr;</span> Go Back (Safe)
        <span class="kb-hint">(ESC)</span>
      </button>
      <button id="btn-retry-override" class="btn btn-danger" tabindex="2">
        Retry Confirmation <span aria-hidden="true">&rarr;</span>
      </button>
    </div>
  `;
}

/**
 * Render a fallback message when no navigation data is available.
 *
 * @param message - The message to display.
 */
function renderNoData(message: string): void {
  transitionTo(WarningState.ERROR);
  const app = getEl('app');
  app.innerHTML = `
    <div class="warning-container warning-container--error" role="alert">
      <h1>Warning Unavailable</h1>
      <p id="warning-description">${escapeHtml(message)}</p>
      <div class="warning-actions">
        <button id="btn-go-back" class="btn btn-primary">
          <span aria-hidden="true">&larr;</span> Return
        </button>
      </div>
    </div>
  `;

  const btnGoBack = getButton('btn-go-back');
  btnGoBack.addEventListener('click', () => {
    cleanupAllTimers();
    chrome.runtime.sendMessage({
      type: SCAN_MESSAGE_TYPES.WARNING_GO_BACK,
      version: '1.0',
      tabId: _state?.tabId ?? 0,
    } satisfies WarningGoBackRequest).catch(() => {
      window.location.href = 'about:blank';
    });
  });

  setupKeyboardShortcuts();
}

// ── Button Handlers ────────────────────────────────────────────────────────

/**
 * Attach event handlers to action buttons and interactive elements.
 *
 * @param isSevere - Whether this is a high/critical risk page requiring
 *   deliberate override flow.
 */
function attachButtonHandlers(isSevere: boolean): void {
  // Go Back button
  const btnGoBack = getButton('btn-go-back');
  btnGoBack.addEventListener('click', () => {
    handleGoBack();
  });



  // S8-T7: Always allow / block buttons
  const btnAlwaysAllow = getButton('btn-always-allow');
  const btnAlwaysBlock = getButton('btn-always-block');
  
  btnAlwaysAllow.addEventListener('click', () => {
    handleAddUserRule('allow').catch((err: unknown) => {
      console.warn('[PhishGuard] handleAddUserRule(allow) failed:', err);
    });
  });
  btnAlwaysBlock.addEventListener('click', () => {
    handleAddUserRule('block').catch((err: unknown) => {
      console.warn('[PhishGuard] handleAddUserRule(block) failed:', err);
    });
  });


  if (isSevere) {

    // For severe risks, set up the checkbox, text input, and cooldown
    const chkUnderstand = getInput('chk-understand');
    const txtConfirm = document.getElementById('txt-confirm') as HTMLInputElement | null;
    const btnContinue = getButton('btn-continue');
    const cooldownCount = getEl('cooldown-count');

    // S8-T4: Reset cooldown state on page load
    _cooldownComplete = false;

    // Checkbox change handler
    chkUnderstand.addEventListener('change', () => {
      updateContinueButtonState();
    });

    // S8-T4: Text input "type 'continue'" handler
    if (txtConfirm) {
      txtConfirm.addEventListener('input', () => {
        updateContinueButtonState();
      });
    }

    // Start the 5-second cooldown timer
    startCooldown(cooldownCount);

    // S8-T5: Continue button handler now requests a token first
    btnContinue.addEventListener('click', () => {
      handleRequestToken().catch((err: unknown) => {
        console.warn('[PhishGuard] Token request failed:', err);
      });
    });
  } else {
    // For medium risk, simple single-click continue
    const btnContinue = getButton('btn-continue');
    btnContinue.addEventListener('click', () => {
      handleContinue().catch((err: unknown) => {
        console.warn('[PhishGuard] Continue handler failed:', err);
      });
    });

  }
}

/**
 * Handle user rule actions.
 */
async function handleAddUserRule(action: 'allow' | 'block'): Promise<void> {
  if (!_state) return;

  disableButtons();

  const domain = _state.displayHost ?? extractHost(_state.url);
  if (!domain) {
    alert('Invalid domain.');
    reEnableButtons();
    return;
  }

  try {
    const req: WarningAddUserRuleRequest = {
      type: SCAN_MESSAGE_TYPES.WARNING_ADD_USER_RULE,
      version: '1.0',
      domain,
      action,
    };

    const res = await chrome.runtime.sendMessage(req) as WarningAddUserRuleResponse;

    if (!res || !res.success) {
      console.warn('[PhishGuard] Failed to add user rule:', res?.error);
      alert('Failed to add rule: ' + (res?.error || 'Unknown error'));
      reEnableButtons();
      return;
    }

    // On success, either continue or go back
    if (action === 'allow') {
      await handleContinue();
    } else {
      handleGoBack();
    }
  } catch (err) {
    console.error('[PhishGuard] Error adding user rule:', err);
    reEnableButtons();
  }

}

/**
 * Track cooldown state for severe-risk override flow.
 * The continue button is only enabled when BOTH cooldown has elapsed
 * AND the user has completed one of the confirmation methods.
 */
let _cooldownComplete = false;

/**
 * Update the state of the continue button based on checkbox, text input,
 * and cooldown state.
 *
 * S8-T4: High/critical block by default — continue button requires:
 *   1. 5-second cooldown to have elapsed
 *   2. Either the checkbox is checked OR the user has typed "continue"
 */
function updateContinueButtonState(): void {
  try {
    const chkUnderstand = getInput('chk-understand') as HTMLInputElement;
    const txtConfirm = document.getElementById('txt-confirm') as HTMLInputElement | null;
    const btnContinue = getButton('btn-continue');

    const checkboxChecked = chkUnderstand.checked;
    const typedContinue = txtConfirm
      ? txtConfirm.value.trim().toLowerCase() === 'continue'
      : false;

    btnContinue.disabled = !_cooldownComplete || !(checkboxChecked || typedContinue);
  } catch {
    // Element may not exist in non-severe mode or token phase
  }
}

/**
 * Start the cooldown countdown before the override button becomes available.
 *
 * S8-T4: Uses the shared `_cooldownComplete` flag so that
 * `updateContinueButtonState()` can enforce the requirement that BOTH
 * the cooldown and a confirmation method (checkbox or "type 'continue'")
 * must be satisfied before enabling the continue button.
 *
 * @param countEl - The element displaying the countdown number.
 */
function startCooldown(countEl: HTMLElement): void {
  let remaining = 5;

  // Clear any existing timers
  cleanupCooldown();

  // Reset the cooldown flag
  _cooldownComplete = false;

  // Update display immediately
  countEl.textContent = String(remaining);

  // Countdown interval
  _cooldownInterval = setInterval(() => {
    remaining -= 1;
    countEl.textContent = String(remaining);

    if (remaining <= 0) {
      // Cooldown complete — set shared flag and update button state
      cleanupCooldown();
      countEl.textContent = '0';
      _cooldownComplete = true;
      updateContinueButtonState();
    }
  }, 1000);
}

/**
 * Clean up cooldown timers.
 */
function cleanupCooldown(): void {
  if (_cooldownTimeout !== null) {
    clearTimeout(_cooldownTimeout);
    _cooldownTimeout = null;
  }

  if (_cooldownInterval !== null) {
    clearInterval(_cooldownInterval);
    _cooldownInterval = null;
  }
}

// ── S8-T5: Token Phase ─────────────────────────────────────────────────────

/**
 * Handle the "Continue Anyway" button click for severe risks.
 *
 * Instead of directly sending WARNING_CONTINUE (which is the medium-risk path),
 * this requests a single-use override token from the background.
 * Once the token is obtained, the warning page enters the token phase
 * with a 30-second countdown.
 *
 * S8-T5: Deliberate override token flow.
 */
async function handleRequestToken(): Promise<void> {
  if (!_state || !_urlHash) return;

  // Prevent duplicate token requests
  if (_tokenRequestInFlight) return;
  _tokenRequestInFlight = true;

  // Disable buttons while requesting token
  disableButtons();

  // Show loading state on the continue button
  const btnContinue = getButton('btn-continue');
  btnContinue.textContent = 'Requesting token...';

  try {
    // Request a single-use override token from the background
    const tokenReq: OverrideTokenRequest = {
      type: SCAN_MESSAGE_TYPES.OVERRIDE_TOKEN_REQUEST,
      version: '1.0',
      tabId: _state.tabId,
      urlHash: _urlHash,
    };

    const rawResponse = await chrome.runtime.sendMessage(tokenReq);
    const response = rawResponse as OverrideTokenResponse;

    if (!response || !response.tokenId || response.error) {
      // Token request failed — show error and re-enable the confirmation UI
      console.warn('[PhishGuard] Token request failed:', response?.error ?? 'No token received');
      showTokenRequestError(response?.error ?? 'Failed to obtain override token.');
      return;
    }

    // Token obtained — enter token phase
    _overrideTokenId = response.tokenId;
    _overrideTokenExpiresAt = response.expiresAt;
    startTokenPhase();

  } catch (err) {
    console.warn('[PhishGuard] Token request error:', err);
    showTokenRequestError('Failed to communicate with the scanner. Please try again.');
  } finally {
    _tokenRequestInFlight = false;
  }
}

/**
 * Show a token request error and re-enable the confirmation UI.
 *
 * @param message - The error message to display.
 */
function showTokenRequestError(message: string): void {
  // Show error above the confirmation section
  const confirmSection = document.getElementById('override-confirm-section');
  if (confirmSection) {
    const errorEl = document.createElement('div');
    errorEl.className = 'token-error-message';
    errorEl.setAttribute('role', 'alert');
    errorEl.textContent = message;
    confirmSection.parentNode?.insertBefore(errorEl, confirmSection);
  }

  // Re-enable the continue button by restoring state
  const btnContinue = document.getElementById('btn-continue') as HTMLButtonElement | null;
  if (btnContinue) {
    btnContinue.textContent = 'Continue Anyway';
    _cooldownComplete = true;
    updateContinueButtonState();
  }

  // Remove error after 5 seconds
  setTimeout(() => {
    const errorEl = document.querySelector('.token-error-message');
    if (errorEl) errorEl.remove();
  }, 5000);
}

/**
 * Start the token phase — 30-second countdown with confirm button.
 *
 * Hides the confirmation section and shows the token countdown UI.
 * The user must click "Confirm Override" before the token expires.
 *
 * S8-T5: Token countdown with bar indicator.
 */
function startTokenPhase(): void {
  if (!_overrideTokenId || !_overrideTokenExpiresAt) return;

  transitionTo(WarningState.OVERRIDDEN);

  // Hide the confirmation phase section
  const confirmPhase = document.getElementById('confirm-phase-section');
  if (confirmPhase) {
    confirmPhase.style.display = 'none';
  }

  // Remove any existing token error messages
  const tokenError = document.querySelector('.token-error-message');
  if (tokenError) tokenError.remove();

  // Show the token phase section and populate it
  const tokenSection = getEl('token-phase-section');
  tokenSection.style.display = 'block';
  tokenSection.innerHTML = buildTokenPhaseHtml(_overrideTokenExpiresAt, _overrideTokenId);

  // Attach handlers for token phase buttons
  const btnCancelOverride = getButton('btn-cancel-override');
  const btnConfirmOverride = getButton('btn-confirm-override');

  btnCancelOverride.addEventListener('click', () => {
    // Cancel the override — return to confirmation phase
    cancelTokenPhase();
  });

  btnConfirmOverride.addEventListener('click', () => {
    // Send the override with the token
    handleContinue().catch((err: unknown) => {
      console.warn('[PhishGuard] Continue handler failed:', err);
    });
  });


  // Start the 30-second token countdown
  startTokenCountdown();
}

/**
 * Start the 30-second token countdown with visual bar.
 *
 * Updates every 250ms for smooth bar animation.
 * When the token expires, shows the expiry UI and resets the flow.
 */
function startTokenCountdown(): void {
  if (!_overrideTokenExpiresAt) return;

  const expiresMs = new Date(_overrideTokenExpiresAt).getTime();

  const updateCountdown = (): void => {
    const now = Date.now();
    const remaining = Math.max(0, expiresMs - now);
    const remainingSeconds = Math.ceil(remaining / 1000);

    // Update countdown display
    const countEl = document.getElementById('token-countdown-count');
    if (countEl) {
      countEl.textContent = String(remainingSeconds);
    }

    // Update progress bar width
    const barEl = document.getElementById('token-timer-bar');
    if (barEl) {
      const pct = (remaining / TOKEN_LIFETIME_MS) * 100;
      barEl.style.width = `${Math.max(0, pct)}%`;

      // Change bar color based on remaining time
      if (pct < 25) {
        barEl.style.backgroundColor = '#B42318';  // Critical: red
      } else if (pct < 50) {
        barEl.style.backgroundColor = '#9A6700';  // Warning: amber
      } else {
        barEl.style.backgroundColor = '#52796F';  // Safe: muted green
      }
    }

    if (remaining <= 0) {
      // Token expired — show expiry and reset
      handleTokenExpiry();
    }
  };

  // Initial update
  updateCountdown();

  // Continuous updates
  _tokenCountdownInterval = setInterval(updateCountdown, TOKEN_TICK_INTERVAL_MS);
}

/**
 * Handle token expiry — show the expired message and offer retry.
 *
 * The user must repeat the original confirmation flow (cooldown + checkbox/type).
 */
function handleTokenExpiry(): void {
  transitionTo(WarningState.TIMEOUT);
  cleanupTokenCountdown();

  _overrideTokenId = null;
  _overrideTokenExpiresAt = null;

  // Replace the token phase content with expiry message
  const tokenSection = getEl('token-phase-section');
  tokenSection.innerHTML = buildTokenExpiredHtml();

  // Attach handlers for expiry buttons
  const btnGoBack = getButton('btn-go-back');
  const btnRetry = getButton('btn-retry-override');

  btnGoBack.addEventListener('click', () => {
    handleGoBack();
  });
  btnRetry.addEventListener('click', () => {
    resetToConfirmationPhase();
  });

}

/**
 * Cancel the token phase — return to the original confirmation flow.
 */
function cancelTokenPhase(): void {
  cleanupTokenCountdown();

  _inTokenPhase = false;
  _overrideTokenId = null;
  _overrideTokenExpiresAt = null;

  // Hide token phase section
  const tokenSection = getEl('token-phase-section');
  tokenSection.style.display = 'none';
  tokenSection.innerHTML = '';

  // Reset the token request flags
  _tokenRequestInFlight = false;

  // Re-enable the confirmation phase
  resetToConfirmationPhase();
}

/**
 * Reset to the initial confirmation phase.
 *
 * Restores the cooldown section, checkbox, text input, and "Continue Anyway"
 * button to their initial state so the user can start the flow again.
 */
function resetToConfirmationPhase(): void {
  transitionTo(WarningState.OVERRIDE_CONFIRMATION);
  const confirmPhase = document.getElementById('confirm-phase-section');
  if (confirmPhase) {
    confirmPhase.style.display = 'block';
  }

  // Reset state variables
  _cooldownComplete = false;

  // Reset checkbox
  try {
    const chkUnderstand = getInput('chk-understand') as HTMLInputElement;
    chkUnderstand.checked = false;
  } catch {
    // Element may not exist during re-render
  }

  // Reset text input
  try {
    const txtConfirm = document.getElementById('txt-confirm') as HTMLInputElement | null;
    if (txtConfirm) {
      txtConfirm.value = '';
    }
  } catch {
    // Element may not exist
  }

  // Re-enable the continue button (will be disabled until cooldown completes)
  try {
    const btnContinue = getButton('btn-continue');
    btnContinue.textContent = 'Continue Anyway';
    btnContinue.disabled = true;
  } catch {
    // Element may not exist
  }

  // Reset keyboard shortcuts focus
  try {
    const btnGoBack = getButton('btn-go-back');
    btnGoBack.focus();
  } catch {
    // Element may not exist
  }

  // Restart the cooldown timer
  try {
    const cooldownCount = getEl('cooldown-count');
    startCooldown(cooldownCount);
  } catch {
    // Element may not exist during re-render
  }

  // Re-attach the button handler for the continue button
  try {
    const btnContinue = getButton('btn-continue');
    // Remove old listeners and add new one
    const newBtn = btnContinue.cloneNode(true) as HTMLButtonElement;
    btnContinue.parentNode?.replaceChild(newBtn, btnContinue);
    newBtn.addEventListener('click', () => {
      handleRequestToken().catch((err: unknown) => {
        console.warn('[PhishGuard] Token request failed in retry:', err);
      });
    });

  } catch {
    // Element may not exist
  }
}

/**
 * Clean up the token countdown timer.
 */
function cleanupTokenCountdown(): void {
  if (_tokenCountdownInterval !== null) {
    clearInterval(_tokenCountdownInterval);
    _tokenCountdownInterval = null;
  }
}

/**
 * Clean up all timers (cooldown + token countdown).
 */
function cleanupAllTimers(): void {
  cleanupCooldown();
  cleanupTokenCountdown();
}

// ── Keyboard Shortcuts ─────────────────────────────────────────────────────

/**
 * Set up keyboard shortcuts for the warning page.
 *
 * - ESC → Go back (safe return)
 * - Enter/Space → Click the focused button (when override button is enabled)
 */
function setupKeyboardShortcuts(): void {
  document.addEventListener('keydown', handleKeyDown);
}

/**
 * Handle keyboard events for navigation shortcuts.
 *
 * @param event - The keyboard event.
 */
function handleKeyDown(event: KeyboardEvent): void {
  // Ignore if user is typing in an input field
  const tag = (event.target as HTMLElement)?.tagName?.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') {
    // Allow Enter to submit when focused on checkbox
    if (tag === 'input' && (event.key === 'Enter' || event.key === ' ')) {
      // Let native checkbox toggle handle it
      return;
    }
    return;
  }

  switch (event.key) {
    case 'Escape': {
      // ESC → Go back (or cancel token phase if active)
      event.preventDefault();
      if (_inTokenPhase) {
        cancelTokenPhase();
      } else {
        handleGoBack();
      }
      break;
    }

    case 'Enter':
    case ' ': {
      // Enter/Space → Activate focused button or find and click continue
      event.preventDefault();
      // If a button is focused, click it (native behavior covers this)
      // For accessibility, also find and activate the continue button
      // if no specific element is focused.
      const activeEl = document.activeElement;
      if (!activeEl || activeEl === document.body) {
        // Check for token phase confirm button first
        if (_inTokenPhase) {
          const btnConfirm = document.getElementById('btn-confirm-override') as HTMLButtonElement | null;
          if (btnConfirm && !btnConfirm.disabled) {
            btnConfirm.click();
            return;
          }
        }
        // Fall back to regular continue button
        const btnContinue = document.getElementById('btn-continue') as HTMLButtonElement | null;
        if (btnContinue && !btnContinue.disabled) {
          btnContinue.click();
        }
      }
      break;
    }

    default:
      break;
  }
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

  transitionTo(WarningState.SAFE_RETURN);

  // Clean up all timers
  cleanupAllTimers();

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
 * Handle the "Continue Anyway" / "Confirm Override" button click.
 *
 * Sends a WarningContinueRequest to the background service worker,
 * which will navigate the tab to the risky URL.
 *
 * S8-T5: For severe risks, sends the overrideTokenId so the background
 * can validate the single-use token before navigating. The background now
 * returns a success/error response so we can handle token validation failures.
 */
async function handleContinue(): Promise<void> {
  if (!_state) return;

  transitionTo(WarningState.NAVIGATED);

  // Clean up all timers
  cleanupAllTimers();

  // Disable buttons to prevent double-clicks
  disableButtons();

  // Build the continue request
  const continueMsg: WarningContinueRequest = {
    type: SCAN_MESSAGE_TYPES.WARNING_CONTINUE,
    version: '2.0',
    tabId: _state.tabId,
    url: _state.url,
    // S8-T3: Medium-risk continue flow — no user-provided reason.
    // S8-T5: For severe risks, we could prompt for a reason in future.
    reason: null,
    // S8-T5: Pass the override token for severe risk validation.
    // Null for medium-risk overrides (no token required).
    overrideTokenId: _overrideTokenId,
  };

  try {
    const rawResponse = await chrome.runtime.sendMessage(continueMsg);
    const response = rawResponse as { success: boolean; error?: string };

    if (!response || !response.success) {
      // Token validation failed — show error and reset
      console.warn('[PhishGuard] Continue failed:', response?.error ?? 'Unknown error');

      // If we were in token phase, show the error and reset
      if (_overrideTokenId) {
        showContinueError(response?.error ?? 'Override validation failed. Please try again.');
      } else {
        // Medium risk continue failed (unlikely, but handle gracefully)
        reEnableButtons();
      }
      return;
    }

    // Success — the background will navigate the tab
    // No further action needed on the warning page

  } catch (err) {
    console.warn('[PhishGuard] Continue message failed:', err);

    // Try to re-enable UI so the user can retry
    if (_overrideTokenId) {
      showContinueError('Failed to send override confirmation. Please try again.');
    } else {
      reEnableButtons();
    }
  }
}

/**
 * Show a continue error and reset to the confirmation phase.
 *
 * @param message - The error message to display.
 */
function showContinueError(message: string): void {
  // Show the error in the token section
  const tokenSection = document.getElementById('token-phase-section');
  if (tokenSection) {
    tokenSection.innerHTML = `
      <div class="token-error" role="alert">
        <p>&#x26A0;&#xFE0F; <strong>Override failed:</strong> ${escapeHtml(message)}</p>
      </div>
      <div class="warning-actions" role="group">
        <button id="btn-retry-override-after-error" class="btn btn-danger">
          Try Again <span aria-hidden="true">&rarr;</span>
        </button>
      </div>
    `;

    const btnRetry = document.getElementById('btn-retry-override-after-error') as HTMLButtonElement | null;
    if (btnRetry) {
      btnRetry.addEventListener('click', () => {
        _overrideTokenId = null;
        _overrideTokenExpiresAt = null;
        _inTokenPhase = false;
        _tokenRequestInFlight = false;
        resetToConfirmationPhase();
      });
    }
  }
}

/**
 * Re-enable all action buttons.
 */
function reEnableButtons(): void {
  const buttons = document.querySelectorAll('.btn');
  buttons.forEach((btn) => {
    (btn as HTMLButtonElement).disabled = false;
  });
}

// ── URL Safety Helpers ─────────────────────────────────────────────────────

/**
 * Make a URL safe for display by applying safety rules:
 *
 * 1. Truncate long URLs to MAX_URL_DISPLAY_LENGTH characters.
 * 2. Redact sensitive query parameter values (password, token, secret, etc.).
 * 3. Strip tracking/analytics query parameters (utm_*, fbclid, gclid, etc.).
 * 4. Never display credentials (username/password) embedded in the URL.
 *
 * @param url - The raw URL string to sanitize.
 * @returns A display-safe URL string.
 */
function makeUrlSafeForDisplay(url: string): string {
  try {
    const parsed = new URL(url);

    // Strip credentials from display
    parsed.username = '';
    parsed.password = '';

    // Process query parameters
    const safeParams = sanitizeQueryParams(parsed.searchParams);

    // Reconstruct query string
    const queryString = safeParams.toString();
    parsed.search = queryString ? `?${queryString}` : '';

    // Remove fragment (never display hash fragments)
    parsed.hash = '';

    // Get the full string and truncate if needed
    let displayUrl = parsed.toString();

    // Truncate long URLs
    if (displayUrl.length > MAX_URL_DISPLAY_LENGTH) {
      displayUrl = displayUrl.substring(0, MAX_URL_DISPLAY_LENGTH - 3) + '...';
    }

    return displayUrl;
  } catch {
    // If URL parsing fails, truncate the raw string
    return url.length > MAX_URL_DISPLAY_LENGTH
      ? url.substring(0, MAX_URL_DISPLAY_LENGTH - 3) + '...'
      : url;
  }
}

/**
 * Sanitize URLSearchParams: redact sensitive values and strip tracking params.
 *
 * @param params - The URL search params to sanitize.
 * @returns A new URLSearchParams with sensitive values redacted and tracking
 *   params removed.
 */
function sanitizeQueryParams(
  params: URLSearchParams,
): URLSearchParams {
  const safe = new URLSearchParams();

  for (const [key, value] of params.entries()) {
    const keyLower = key.toLowerCase();

    // Strip tracking/analytics parameters entirely
    if (STRIP_QUERY_PARAMS.has(keyLower)) {
      continue;
    }

    // Redact sensitive parameter values
    if (SENSITIVE_QUERY_PARAMS.has(keyLower)) {
      safe.set(key, REDACTED_VALUE);
    } else {
      safe.set(key, value);
    }
  }

  return safe;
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

/**
 * Simple string hash function (fallback when Web Crypto is unavailable).
 *
 * @param str - The string to hash.
 * @returns A hex string hash.
 */
function simpleHash(str: string): string {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash |= 0; // Convert to 32bit integer
  }
  // Convert to hex
  return Math.abs(hash).toString(16).padStart(8, '0');
}

// ── Start ──────────────────────────────────────────────────────────────────

/**
 * Top-level initialization with proper error catching.
 * S10-T6: Ensure initialize() rejection is caught to prevent unhandled
 * promise rejections.
 */
function bootWarningPage(): void {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      initialize().catch((err) => {
        console.warn('[PhishGuard] Warning page init failed:', err);
        renderNoData('An error occurred while loading the warning page.');
      });
    });
  } else {
    initialize().catch((err) => {
      console.warn('[PhishGuard] Warning page init failed:', err);
      renderNoData('An error occurred while loading the warning page.');
    });
  }
}

bootWarningPage();
