/**
 * Popup URL scanner UI component.
 *
 * S9-T1: Implement popup URL scanner
 *
 * Provides the full scan experience within the extension popup:
 * - Text input for manual URL entry with inline validation
 *   (accepts any valid URL scheme supported by the WASM core)
 * - "Scan" button triggers background scan via chrome.runtime.sendMessage
 *   using the existing SCAN_MESSAGE_TYPES.SCAN_URL contract
 * - Result display showing color-coded risk level badge, matched signals,
 *   explanation text, and action buttons (allow/block domain)
 * - Loading spinner during scan
 * - Error state for invalid input or scan failures
 * - "Scan Again" button to reset and re-scan
 * - Keyboard navigation: Enter to submit, Escape to reset, Tab to cycle
 *
 * # Privacy (RULE-P1, RULE-P3)
 *
 * - No scanned URLs or browsing history are uploaded to external servers.
 * - The scan is performed entirely locally via the WASM core.
 * - Only the normalized host/domain is passed to user-rules for allow/block actions.
 * - Matched signal data displayed includes only safe-for-display summaries
 *   (signal name, confidence, description) — never raw matched values.
 */

import { SCAN_MESSAGE_TYPES } from '../shared/messages';
import { SCAN_CONTEXT } from '../wasm/wasm-types';
import type { ScanUrlResponse, ScanUrlRequest, ScannedUrlPayload } from '../shared/messages';
import { addUserRule, removeUserRule, getUserRuleForDomain } from '../storage/user-rules';

// ── Constants ──────────────────────────────────────────────────────────────

/** Maximum allowed URL length for scanning (matches the subtask spec). */
const MAX_URL_LENGTH = 2048;

/**
 * Valid URL scheme patterns for scanning.
 * Accepts any scheme that the WASM core can parse — http, https, ftp, ftps, etc.
 * The WASM scanner handles URL normalization internally regardless of scheme.
 * If no scheme is provided, the URL constructor will reject it, and the
 * validation will return a meaningful error.
 */
const VALID_URL_PATTERN = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//i;

// ── Types ──────────────────────────────────────────────────────────────────

export interface PopupScannerState {
  /** Whether a scan is currently in progress. */
  readonly scanning: boolean;
  /** The raw scan response from the background, or null. */
  readonly scanResponse: ScanUrlResponse | null;
  /** The last scanned URL string. */
  readonly lastScannedUrl: string;
  /** Validation error message for the URL input. */
  readonly validationError: string | null;
  /** Error message from a failed scan. */
  readonly scanError: string | null;
  /** Current popup view state. */
  readonly view: 'input' | 'loading' | 'result' | 'error';
  /** Feedback message after an allow/block action. */
  readonly actionFeedback: string | null;
  /** Whether the current domain is already allowlisted. */
  readonly isAllowed: boolean;
  /** Whether the current domain is already blocklisted. */
  readonly isBlocked: boolean;
}

// ── Helper Functions ───────────────────────────────────────────────────────

/**
 * Validate a URL for scanning.
 *
 * Rules:
 * - Must be non-empty after trimming
 * - Must have a valid URI scheme (e.g., http://, https://, ftp://, etc.)
 * - Must not exceed MAX_URL_LENGTH (2048) characters
 * - Must be a parseable URL
 *
 * @param url - The URL string to validate.
 * @returns A validation error message, or null if valid.
 */
export function validateScanUrl(url: string): string | null {
  const trimmed = url.trim();

  if (trimmed.length === 0) {
    return 'Please enter a URL to scan.';
  }

  if (!VALID_URL_PATTERN.test(trimmed)) {
    return 'Please enter a full URL starting with a scheme (e.g., http:// or https://).';
  }

  if (trimmed.length > MAX_URL_LENGTH) {
    return `URL must not exceed ${MAX_URL_LENGTH} characters (current: ${trimmed.length}).`;
  }

  try {
    new URL(trimmed);
  } catch {
    return 'The entered text is not a valid URL.';
  }

  return null;
}

/**
 * Extract the normalized host/domain from a URL for display/action purposes.
 * Returns null if the URL is invalid.
 */
export function extractDomain(url: string): string | null {
  try {
    const parsed = new URL(url);
    return parsed.hostname.toLowerCase();
  } catch {
    return null;
  }
}

/**
 * Build a human-readable risk icon from the risk level.
 */
export function riskIcon(riskLevel: string): string {
  switch (riskLevel) {
    case 'Safe':
    case 'Low':
      return `<svg class="custom-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>`;
    case 'Medium':
      return `<svg class="custom-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>`;
    case 'High':
    case 'Critical':
      return `<svg class="custom-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>`;
    default:
      return `<svg class="custom-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>`;
  }
}

/**
 * Get the CSS class suffix for a risk level badge.
 */
export function riskBadgeClass(riskLevel: string): string {
  return riskLevel.toLowerCase();
}

/**
 * Check whether a risk level is considered "safe" for display styling.
 */
export function isSafeLevel(riskLevel: string): boolean {
  return riskLevel === 'Safe' || riskLevel === 'Low';
}

/**
 * Check whether a risk level is considered "dangerous" for display styling.
 */
export function isDangerLevel(riskLevel: string): boolean {
  return riskLevel === 'High' || riskLevel === 'Critical';
}

// ── DOM Builder ────────────────────────────────────────────────────────────

function createElement<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  ...children: (HTMLElement | string)[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [key, val] of Object.entries(attrs)) {
    el.setAttribute(key, val);
  }
  for (const child of children) {
    if (typeof child === 'string') {
      if (child.trim().startsWith('<svg')) {
        el.insertAdjacentHTML('beforeend', child);
      } else {
        el.appendChild(document.createTextNode(child));
      }
    } else {
      el.appendChild(child);
    }
  }
  return el;
}

// ── Render Functions ───────────────────────────────────────────────────────

/**
 * Render the scanner input area.
 *
 * @param container - The container to render into.
 * @param state - Current scanner state.
 * @param onScan - Callback when the user initiates a scan.
 * @param resetValidation - Callback to clear the validation error.
 */
export function renderScannerInput(
  container: HTMLElement,
  state: PopupScannerState,
  onScan: (url: string) => void,
  resetValidation: () => void,
): void {
  // Quick Action Bar with "Scan Current Tab" button
  const quickActionBar = createElement('div', { class: 'popup-scanner__quick-action-bar' });
  const scanCurrentTabBtn = createElement('button', {
    class: 'popup-scanner__scan-current-btn',
    type: 'button',
    'aria-label': 'Scan current open tab',
    'title': 'Scan the URL currently active in this window',
  }, `<svg class="custom-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg> Scan Current Tab`);

  scanCurrentTabBtn.addEventListener('click', () => {
    if (typeof chrome !== 'undefined' && chrome.tabs && chrome.tabs.query) {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        const activeTab = tabs && tabs[0];
        if (activeTab && activeTab.url) {
          const inputEl = container.querySelector('.popup-scanner__input') as HTMLInputElement;
          if (inputEl) {
            inputEl.value = activeTab.url;
            onScan(activeTab.url);
          }
        }
      });
    }
  });

  quickActionBar.appendChild(scanCurrentTabBtn);
  container.appendChild(quickActionBar);

  const inputArea = createElement('div', { class: 'popup-scanner__input-area' });

  const inputWrapper = createElement('div', { class: 'popup-scanner__input-wrapper' });

  const input = createElement('input', {
    type: 'text',
    class: `popup-scanner__input${state.validationError ? ' popup-scanner__input--error' : ''}`,
    placeholder: 'Enter a URL to scan…',
    'aria-label': 'URL to scan',
    'aria-describedby': 'url-validation-error',
    autocomplete: 'url',
    spellcheck: 'false',
  }) as HTMLInputElement;

  // Restore the input value if we have a previous scan
  if (state.lastScannedUrl) {
    input.value = state.lastScannedUrl;
  }

  const errorEl = createElement('p', {
    id: 'url-validation-error',
    class: 'popup-scanner__input-error',
    role: 'alert',
    'aria-live': 'assertive',
  }, state.validationError || '');

  const scanBtn = createElement('button', {
    class: 'popup-scanner__scan-btn',
    'aria-label': 'Scan URL',
    disabled: state.scanning ? 'true' : '',
  }, state.scanning ? 'Scanning…' : 'Scan');

  // Enable scan button only when input is non-empty (without validation)
  scanBtn.disabled = state.scanning || !input.value.trim();

  // ── Event Handlers ─────────────────────────────────────────────────────

  // Update button state and clear validation on input
  input.addEventListener('input', () => {
    scanBtn.disabled = !input.value.trim() || state.scanning;
    if (state.validationError) {
      resetValidation();
    }
  });

  // Enter key submits
  input.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.key === 'Enter' && !scanBtn.disabled) {
      e.preventDefault();
      scanBtn.click();
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      input.value = '';
      input.blur();
      scanBtn.disabled = true;
      if (state.validationError) {
        resetValidation();
      }
    }
  });

  // Scan button click
  scanBtn.addEventListener('click', () => {
    if (scanBtn.disabled) return;
    const url = input.value.trim();
    onScan(url);
  });

  // Assemble DOM
  inputWrapper.appendChild(input);
  inputWrapper.appendChild(errorEl);
  inputArea.appendChild(inputWrapper);
  inputArea.appendChild(scanBtn);
  container.appendChild(inputArea);

  // Focus the input on render
  requestAnimationFrame(() => {
    input.focus();
  });
}

/**
 * Render the loading spinner during a scan.
 *
 * @param container - The container to render into.
 */
export function renderScannerLoading(container: HTMLElement): void {
  const loadingEl = createElement('div', {
    class: 'popup-scanner__loading',
    role: 'status',
    'aria-label': 'Scanning URL',
  });

  const radarContainer = createElement('div', { class: 'popup-scanner__radar-container' });
  const ring1 = createElement('div', { class: 'popup-scanner__radar-ring' });
  const ring2 = createElement('div', { class: 'popup-scanner__radar-ring' });
  const ring3 = createElement('div', { class: 'popup-scanner__radar-ring' });
  const spinner = createElement('div', { class: 'popup-scanner__spinner' });

  radarContainer.appendChild(ring1);
  radarContainer.appendChild(ring2);
  radarContainer.appendChild(ring3);
  radarContainer.appendChild(spinner);

  const text = createElement('p', {
    class: 'popup-scanner__loading-text',
  }, 'Analyzing URL Threat Heuristics…');

  loadingEl.appendChild(radarContainer);
  loadingEl.appendChild(text);
  container.appendChild(loadingEl);
}

/**
 * Render the scan result display.
 *
 * Shows the risk level badge (color-coded), numeric score, matched signals,
 * explanation text, and action buttons (allow/block domain).
 *
 * @param container - The container to render into.
 * @param state - Current scanner state.
 * @param onAllow - Callback when user clicks "Allow Domain".
 * @param onBlock - Callback when user clicks "Block Domain".
 * @param onScanAgain - Callback when user clicks "Scan Again".
 */
export function renderScannerResult(
  container: HTMLElement,
  state: PopupScannerState,
  onAllow: () => void,
  onBlock: () => void,
  onScanAgain: () => void,
): void {
  const response = state.scanResponse;
  if (!response || !response.result) return;

  const decision = response.result.decision;
  const riskLevel = decision.risk_level;
  const numericScore = decision.numeric_score;
  const matchedSignals = decision.matched_signals ?? [];
  const reasons = decision.reasons ?? [];
  const normalizedHost = decision.normalized_host;
  const registrableDomain = decision.registrable_domain;
  const isSafe = isSafeLevel(riskLevel);
  const isDanger = isDangerLevel(riskLevel);

  // Build explanation from reasons, falling back to signal descriptions,
  // then to a risk-level-based default if both are empty.
  let explanationText: string | null = null;
  const reasonsText = reasons
    .map((r) => r.description)
    .filter(Boolean)
    .join('; ');
  if (reasonsText) {
    explanationText = reasonsText;
  } else {
    const signalDescriptions = matchedSignals
      .map((s) => s.description)
      .filter(Boolean)
      .join('; ');
    if (signalDescriptions) {
      explanationText = signalDescriptions;
    } else if (isSafe) {
      explanationText = 'This URL appears safe based on local analysis.';
    } else if (isDanger) {
      explanationText = 'This URL exhibits strong indicators of a phishing or malicious site.';
    } else {
      explanationText = 'This URL displays some suspicious characteristics. Please review carefully.';
    }
  }

  const resultEl = createElement('div', {
    class: 'popup-scanner__result',
    role: 'region',
    'aria-label': 'Scan result',
  });

  // ── Header with risk badge ────────────────────────────────────────────
  const headerClass = `popup-scanner__result-header popup-scanner__result-header--${riskBadgeClass(riskLevel)}`;
  const header = createElement('div', { class: headerClass });

  const iconSpan = createElement('span', {
    class: 'popup-scanner__risk-icon',
    'aria-hidden': 'true',
  }, riskIcon(riskLevel));

  const badgeSpan = createElement('span', {
    class: `popup-scanner__risk-badge popup-scanner__risk-badge--${riskBadgeClass(riskLevel)}`,
    role: 'status',
  }, riskLevel);

  const scorePercentage = Math.round(numericScore * 100);
  const scoreSpan = createElement('span', {
    class: 'popup-scanner__risk-score',
    'aria-label': `Numeric risk score: ${scorePercentage}%`,
  }, `${scorePercentage}% risk score`);

  header.appendChild(iconSpan);
  header.appendChild(badgeSpan);
  header.appendChild(scoreSpan);
  resultEl.appendChild(header);

  // ── Threat Gauge Meter Bar ─────────────────────────────────────────────
  const gaugeContainer = createElement('div', { class: 'popup-scanner__gauge-container' });
  const gaugeFill = createElement('div', {
    class: `popup-scanner__gauge-fill popup-scanner__gauge-fill--${riskBadgeClass(riskLevel)}`,
    style: `width: ${Math.max(5, scorePercentage)}%;`,
  });
  gaugeContainer.appendChild(gaugeFill);
  resultEl.appendChild(gaugeContainer);

  // ── Normalized host display ───────────────────────────────────────────
  const hostEl = createElement('p', {
    style: 'font-size: 11.5px; font-weight: 500; color: #64748b; margin: 0; padding: 2px 2px 0 2px;',
  }, `Domain: ${normalizedHost}`);
  resultEl.appendChild(hostEl);

  // ── Matched Signals Section ───────────────────────────────────────────
  if (matchedSignals.length > 0) {
    const signalsSection = createElement('div', { class: 'popup-scanner__signals-section' });

    const signalsTitle = createElement('h3', {
      class: 'popup-scanner__signals-title',
      id: 'matched-signals-title',
    }, `Matched Signals (${matchedSignals.length})`);

    const signalsList = createElement('ul', {
      class: 'popup-scanner__signals-list',
      'aria-labelledby': 'matched-signals-title',
    });

    for (const signal of matchedSignals) {
      const signalItem = createElement('li', { class: 'popup-scanner__signal-item' });

      if (signal.is_high_confidence) {
        const hcBadge = createElement('span', {
          class: 'popup-scanner__signal-high-confidence',
          'aria-label': 'High confidence signal',
        }, 'HIGH');
        signalItem.appendChild(hcBadge);
      }

      const nameSpan = createElement('span', {
        class: 'popup-scanner__signal-name',
      }, signal.signal_name);

      const descSpan = createElement('span', {
        class: 'popup-scanner__signal-desc',
      }, `— ${signal.description}`);

      signalItem.appendChild(nameSpan);
      signalItem.appendChild(descSpan);
      signalsList.appendChild(signalItem);
    }

    signalsSection.appendChild(signalsTitle);
    signalsSection.appendChild(signalsList);
    resultEl.appendChild(signalsSection);
  }

  // ── Explanation Text ──────────────────────────────────────────────────
  if (explanationText) {
    const explanationClass = isDanger
      ? 'popup-scanner__explanation popup-scanner__explanation--danger'
      : isSafe
        ? 'popup-scanner__explanation'
        : 'popup-scanner__explanation popup-scanner__explanation--warning';

    const explanationEl = createElement('p', {
      class: explanationClass,
      role: isDanger ? 'alert' : 'status',
    }, explanationText);

    resultEl.appendChild(explanationEl);
  }

  // ── Action Buttons (allow/block domain) ───────────────────────────────
  const domainForAction = registrableDomain || normalizedHost;

  if (domainForAction) {
    const actionsEl = createElement('div', { class: 'popup-scanner__actions' });

    let allowBtn: HTMLElement;
    let blockBtn: HTMLElement;

    if (state.isAllowed) {
      allowBtn = createElement('button', {
        class: 'popup-scanner__action-btn popup-scanner__action-btn--allow-remove',
        'aria-label': `Remove ${domainForAction} from allowlist`,
      }, 'Remove Allow');
      allowBtn.addEventListener('click', onAllow); // Pass through — the handler knows to remove
    } else {
      allowBtn = createElement('button', {
        class: 'popup-scanner__action-btn popup-scanner__action-btn--allow',
        'aria-label': `Always allow ${domainForAction}`,
      }, 'Allow Domain');
      allowBtn.addEventListener('click', onAllow);
    }

    if (state.isBlocked) {
      blockBtn = createElement('button', {
        class: 'popup-scanner__action-btn popup-scanner__action-btn--block-remove',
        'aria-label': `Remove ${domainForAction} from blocklist`,
      }, 'Remove Block');
      blockBtn.addEventListener('click', onBlock);
    } else {
      blockBtn = createElement('button', {
        class: 'popup-scanner__action-btn popup-scanner__action-btn--block',
        'aria-label': `Always block ${domainForAction}`,
      }, 'Block Domain');
      blockBtn.addEventListener('click', onBlock);
    }

    actionsEl.appendChild(allowBtn);
    actionsEl.appendChild(blockBtn);
    resultEl.appendChild(actionsEl);
  }

  // ── Action Feedback ───────────────────────────────────────────────────
  if (state.actionFeedback) {
    const feedbackClass = state.actionFeedback.includes('failed') || state.actionFeedback.includes('Error')
      ? 'popup-scanner__action-feedback popup-scanner__action-feedback--error'
      : 'popup-scanner__action-feedback';

    const feedbackEl = createElement('p', {
      class: feedbackClass,
      role: 'status',
      'aria-live': 'polite',
    }, state.actionFeedback);

    resultEl.appendChild(feedbackEl);
  }

  // ── Scan Again Button ─────────────────────────────────────────────────
  const scanAgainBtn = createElement('button', {
    class: 'popup-scanner__scan-again-btn',
    'aria-label': 'Scan another URL',
  }, '← Scan Another URL');
  scanAgainBtn.addEventListener('click', onScanAgain);
  resultEl.appendChild(scanAgainBtn);

  container.appendChild(resultEl);
}

/**
 * Render the error state for a failed scan.
 *
 * @param container - The container to render into.
 * @param errorMessage - The error description to display.
 * @param onRetry - Callback when user clicks "Try Again".
 * @param onScanAgain - Callback when user clicks "Scan Another URL".
 */
export function renderScannerError(
  container: HTMLElement,
  errorMessage: string,
  onRetry: () => void,
  onScanAgain: () => void,
): void {
  const errorEl = createElement('div', {
    class: 'popup-scanner__error',
    role: 'alert',
    'aria-live': 'assertive',
  });

  const icon = createElement('div', {
    class: 'popup-scanner__error-icon',
    'aria-hidden': 'true',
  }, '❌');

  const heading = createElement('h3', {
    class: 'popup-scanner__error-heading',
  }, 'Scan Failed');

  const message = createElement('p', {
    class: 'popup-scanner__error-message',
  }, errorMessage);

  const retryBtn = createElement('button', {
    class: 'popup-scanner__error-retry-btn',
    'aria-label': 'Retry scan',
  }, 'Try Again');
  retryBtn.addEventListener('click', onRetry);

  const scanAgainBtn = createElement('button', {
    class: 'popup-scanner__scan-again-btn',
    'aria-label': 'Scan a different URL',
  }, '← Scan Another URL');
  scanAgainBtn.addEventListener('click', onScanAgain);

  errorEl.appendChild(icon);
  errorEl.appendChild(heading);
  errorEl.appendChild(message);
  errorEl.appendChild(retryBtn);
  errorEl.appendChild(scanAgainBtn);
  container.appendChild(errorEl);
}

// ── Scanner Orchestration ──────────────────────────────────────────────────

/**
 * Create a new empty scanner state.
 */
export function createInitialScannerState(): PopupScannerState {
  return {
    scanning: false,
    scanResponse: null,
    lastScannedUrl: '',
    validationError: null,
    scanError: null,
    view: 'input',
    actionFeedback: null,
    isAllowed: false,
    isBlocked: false,
  };
}

/**
 * Full popup scanner UI component.
 *
 * Manages the complete scanner experience: input, loading, result, error states,
 * allow/block actions, and scan lifecycle.
 */
export class PopupScanner {
  private readonly _container: HTMLElement;
  private _state: PopupScannerState;

  constructor(container: HTMLElement) {
    this._container = container;
    this._state = createInitialScannerState();
  }

  /**
   * Get the current scanner state (for testing).
   */
  public get state(): Readonly<PopupScannerState> {
    return { ...this._state };
  }

  /**
   * Render the current state of the scanner.
   */
  public render(): void {
    this._container.innerHTML = '';

    switch (this._state.view) {
      case 'input':
        this._renderInput();
        break;
      case 'loading':
        this._renderInput();
        renderScannerLoading(this._container);
        break;
      case 'result':
        this._renderInput();
        renderScannerResult(
          this._container,
          this._state,
          () => this._handleAllow(),
          () => this._handleBlock(),
          () => this._handleScanAgain(),
        );
        break;
      case 'error':
        this._renderInput();
        renderScannerError(
          this._container,
          this._state.scanError || 'An unexpected error occurred.',
          () => this._handleRetry(),
          () => this._handleScanAgain(),
        );
        break;
    }
  }

  /**
   * Reset the scanner to the initial state for scanning a new URL.
   */
  public reset(): void {
    this._state = createInitialScannerState();
    this.render();
  }

  /**
   * Programmatically initiate a scan. Used for testing.
   */
  public async scanUrl(url: string): Promise<void> {
    await this._initiateScan(url);
  }

  // ── Private ────────────────────────────────────────────────────────────

  private _renderInput(): void {
    renderScannerInput(
      this._container,
      this._state,
      (url: string) => this._initiateScan(url),
      () => this._clearValidation(),
    );
  }

  private async _initiateScan(url: string): Promise<void> {
    // Validate before scanning
    const validationError = validateScanUrl(url);
    if (validationError) {
      this._state = {
        ...this._state,
        validationError,
        view: 'input',
      };
      this.render();
      return;
    }

    this._state = {
      ...this._state,
      scanning: true,
      lastScannedUrl: url.trim(),
      validationError: null,
      scanResponse: null,
      scanError: null,
      view: 'loading',
      actionFeedback: null,
    };
    this.render();

    try {
      const response = await this._performScan(url.trim());

      if (response.success && response.result) {
        // Check current allow/block status for the domain
        const domain = response.result.decision.registrable_domain
          || response.result.decision.normalized_host;
        let isAllowed = false;
        let isBlocked = false;
        if (domain) {
          const userRule = await getUserRuleForDomain(domain);
          isAllowed = userRule === 'allow';
          isBlocked = userRule === 'block';
        }

        this._state = {
          ...this._state,
          scanning: false,
          scanResponse: response,
          view: 'result',
          scanError: null,
          isAllowed,
          isBlocked,
        };
      } else {
        this._state = {
          ...this._state,
          scanning: false,
          scanResponse: null,
          view: 'error',
          scanError: response.error || 'The scan returned no result.',
        };
      }
    } catch (err) {
      this._state = {
        ...this._state,
        scanning: false,
        view: 'error',
        scanError: err instanceof Error ? err.message : 'Scan failed unexpectedly.',
      };
    }

    this.render();
  }

  private async _performScan(url: string): Promise<ScanUrlResponse> {
    const payload: ScannedUrlPayload = {
      url,
      tabId: 0, // Popup scans don't have a specific tab context
      context: SCAN_CONTEXT.MANUAL_ENTRY,
      extractedAt: new Date().toISOString(),
    };

    const request: ScanUrlRequest = {
      type: SCAN_MESSAGE_TYPES.SCAN_URL,
      version: '1.0',
      payload,
    };

    return new Promise<ScanUrlResponse>((resolve, reject) => {
      chrome.runtime.sendMessage(request, (response: unknown) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message || 'Failed to communicate with background service worker.'));
          return;
        }

        if (!response) {
          reject(new Error('No response from background service worker.'));
          return;
        }

        resolve(response as ScanUrlResponse);
      });
    });
  }

  private _clearValidation(): void {
    this._state = {
      ...this._state,
      validationError: null,
    };
    this.render();
  }

  private async _handleAllow(): Promise<void> {
    const response = this._state.scanResponse;
    if (!response?.result) return;

    const domain = response.result.decision.registrable_domain
      || response.result.decision.normalized_host;
    if (!domain) return;

    try {
      if (this._state.isAllowed) {
        // Remove from allowlist
        await removeUserRule(domain);
        this._state = {
          ...this._state,
          isAllowed: false,
          actionFeedback: `Removed ${domain} from allowlist.`,
        };
      } else {
        // Add to allowlist
        await addUserRule(domain, 'allow');
        this._state = {
          ...this._state,
          isAllowed: true,
          isBlocked: false,
          actionFeedback: `${domain} has been added to your allowlist. Future scans will skip warnings for this domain.`,
        };
      }
    } catch (err) {
      this._state = {
        ...this._state,
        actionFeedback: `Action failed: ${err instanceof Error ? err.message : 'Unknown error'}`,
      };
    }

    this.render();
  }

  private async _handleBlock(): Promise<void> {
    const response = this._state.scanResponse;
    if (!response?.result) return;

    const domain = response.result.decision.registrable_domain
      || response.result.decision.normalized_host;
    if (!domain) return;

    try {
      if (this._state.isBlocked) {
        // Remove from blocklist
        await removeUserRule(domain);
        this._state = {
          ...this._state,
          isBlocked: false,
          actionFeedback: `Removed ${domain} from blocklist.`,
        };
      } else {
        // Add to blocklist
        await addUserRule(domain, 'block');
        this._state = {
          ...this._state,
          isBlocked: true,
          isAllowed: false,
          actionFeedback: `${domain} has been added to your blocklist. Future navigations to this domain will be blocked.`,
        };
      }
    } catch (err) {
      this._state = {
        ...this._state,
        actionFeedback: `Action failed: ${err instanceof Error ? err.message : 'Unknown error'}`,
      };
    }

    this.render();
  }

  private _handleRetry(): void {
    this._state = {
      ...this._state,
      scanning: false,
      view: 'input',
      scanError: null,
      validationError: null,
    };
    this.render();

    // Auto-trigger scan if we have a previous URL
    if (this._state.lastScannedUrl) {
      requestAnimationFrame(() => {
        this._initiateScan(this._state.lastScannedUrl);
      });
    }
  }

  private _handleScanAgain(): void {
    this._state = {
      ...createInitialScannerState(),
      lastScannedUrl: this._state.lastScannedUrl,
    };
    this.render();
  }
}
