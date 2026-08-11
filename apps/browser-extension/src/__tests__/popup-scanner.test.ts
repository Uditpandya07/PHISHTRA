/**
 * Unit tests for the popup scanner UI component.
 *
 * S9-T1: Implement popup URL scanner
 *
 * Validates:
 * - URL validation logic (valid, invalid, empty, too long, non-http)
 * - Helper functions (riskIcon, riskBadgeClass, isSafeLevel, isDangerLevel)
 * - createInitialScannerState default state
 * - PopupScanner construction and state management
 * - DOM rendering of scanner input, loading, result, and error states
 * - Action button callbacks for allow/block domain
 * - Scan lifecycle orchestration (input → loading → result/error)
 *
 * Uses the existing test setup (jsdom + chrome API stubs).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  validateScanUrl,
  extractDomain,
  riskIcon,
  riskBadgeClass,
  isSafeLevel,
  isDangerLevel,
  createInitialScannerState,
  PopupScanner,
  renderScannerInput,
  renderScannerLoading,
  renderScannerResult,
  renderScannerError,
  type PopupScannerState,
} from '../popup/popup-scanner';
import { RiskLevel, RiskAction, SignalSource } from '../wasm/wasm-types';
import type { ScanUrlResponse } from '../shared/messages';

// ── Helpers ─────────────────────────────────────────────────────────────────

function createMockContainer(): HTMLElement {
  return document.createElement('div');
}

/**
 * Build a minimal ScanUrlResponse for a given risk level.
 */
function buildMockResponse(
  riskLevel: string,
  signals: number = 0,
  reasons: number = 0,
): ScanUrlResponse {
  const mockSignals = [];
  for (let i = 0; i < signals; i++) {
    mockSignals.push({
      signal_id: `sig-${i}`,
      source: SignalSource.Rule,
      signal_name: `Signal ${i}`,
      confidence: 0.85,
      is_high_confidence: i === 0,
      matched_value: null,
      description: `Signal ${i} detected suspicious pattern`,
    });
  }

  const mockReasons = [];
  for (let i = 0; i < reasons; i++) {
    mockReasons.push({
      reason_code: `RC-${i}`,
      description: `Reason ${i}: suspicious indicators found`,
      severity: riskLevel as RiskLevel,
      category: 'lexical',
      matched_field: null,
    });
  }

  return {
    type: 'scan:url-result',
    version: '1.0',
    success: true,
    result: {
      decision: {
        input_url: 'https://example.com/test',
        normalized_host: 'example.com',
        registrable_domain: 'example.com',
        risk_level: riskLevel as RiskLevel,
        numeric_score: riskLevel === 'Safe' ? 0.02 : 0.85,
        action: (riskLevel === 'Safe' ? RiskAction.Allow : riskLevel === 'Medium' ? RiskAction.WarnWithContinue : RiskAction.BlockWithOverride) as RiskAction,
        reasons: mockReasons,
        matched_signals: mockSignals,
        override_requirement: null,
        policy_version: '1.0.0',
        pack_versions: ['builtin-rules@1.0.0'],
      },
      normalized_url: {
        original: 'https://example.com/test',
        scheme: 'https',
        normalized_host: 'example.com',
        display_host: 'example.com',
        port: null,
        normalized_path: '/test',
        original_path: '/test',
        normalized_query: null,
        original_query: null,
        fragment: null,
        is_https: true,
        has_credentials: false,
        unicode_host: null,
      },
      parsed_url: {
        original: 'https://example.com/test',
        scheme: 'https',
        username: null,
        has_password: false,
        host: 'example.com',
        port: null,
        path: '/test',
        query: null,
        fragment: null,
      },
      rule_match_count: signals,
      scan_duration_ms: 5,
    },
    error: null,
    scanDurationMs: 5,
  };
}

// ── validateScanUrl Tests ───────────────────────────────────────────────────

describe('validateScanUrl', () => {
  it('returns null for a valid https URL', () => {
    expect(validateScanUrl('https://example.com')).toBeNull();
  });

  it('returns null for a valid http URL', () => {
    expect(validateScanUrl('http://example.com/path?q=1')).toBeNull();
  });

  it('returns null for URL with subdomain and path', () => {
    expect(validateScanUrl('https://sub.example.com/path/to/page')).toBeNull();
  });

  it('returns null for URL with port', () => {
    expect(validateScanUrl('https://example.com:8080/path')).toBeNull();
  });

  it('trims whitespace and validates', () => {
    expect(validateScanUrl('  https://example.com  ')).toBeNull();
  });

  it('rejects empty string', () => {
    const err = validateScanUrl('');
    expect(err).not.toBeNull();
    expect(err).toContain('Please enter a URL');
  });

  it('rejects whitespace-only string', () => {
    const err = validateScanUrl('   ');
    expect(err).not.toBeNull();
    expect(err).toContain('Please enter a URL');
  });

  it('accepts ftp:// URLs (any valid scheme is supported)', () => {
    expect(validateScanUrl('ftp://example.com')).toBeNull();
  });

  it('accepts ftps:// URLs', () => {
    expect(validateScanUrl('ftps://example.com')).toBeNull();
  });

  it('rejects javascript: URLs', () => {
    const err = validateScanUrl('javascript:alert(1)');
    expect(err).not.toBeNull();
    expect(err).toContain('Please enter a full URL starting with a scheme');
  });

  it('rejects URLs without scheme', () => {
    const err = validateScanUrl('example.com');
    expect(err).not.toBeNull();
    expect(err).toContain('Please enter a full URL starting with a scheme');
  });

  it('rejects URLs longer than MAX_URL_LENGTH', () => {
    const base = 'https://example.com/';
    const longPath = 'x'.repeat(2050);
    const longUrl = base + longPath;
    const err = validateScanUrl(longUrl);
    expect(err).not.toBeNull();
    expect(err).toContain('2048');
  });

  it('rejects malformed URL', () => {
    const err = validateScanUrl('https://');
    expect(err).not.toBeNull();
    expect(err).toContain('not a valid URL');
  });
});

// ── extractDomain Tests ─────────────────────────────────────────────────────

describe('extractDomain', () => {
  it('extracts hostname from https URL', () => {
    expect(extractDomain('https://example.com/path')).toBe('example.com');
  });

  it('extracts hostname from http URL', () => {
    expect(extractDomain('http://sub.example.com/page')).toBe('sub.example.com');
  });

  it('extracts hostname from URL with port', () => {
    expect(extractDomain('https://example.com:8080/path')).toBe('example.com');
  });

  it('returns null for invalid URL', () => {
    expect(extractDomain('not-a-url')).toBeNull();
  });

  it('returns null for empty string', () => {
    expect(extractDomain('')).toBeNull();
  });
});

// ── Helper Function Tests ───────────────────────────────────────────────────

describe('riskIcon', () => {
  it('returns checkmark for Safe', () => {
    expect(riskIcon('Safe')).toContain('<svg');
  });

  it('returns checkmark for Low', () => {
    expect(riskIcon('Low')).toContain('<svg');
  });

  it('returns warning for Medium', () => {
    expect(riskIcon('Medium')).toContain('<svg');
  });

  it('returns prohibitory for High', () => {
    expect(riskIcon('High')).toContain('<svg');
  });

  it('returns stop for Critical', () => {
    expect(riskIcon('Critical')).toContain('<svg');
  });

  it('returns question mark for unknown level', () => {
    expect(riskIcon('Unknown')).toContain('<svg');
  });
});

describe('riskBadgeClass', () => {
  it('returns lowercase version of risk level', () => {
    expect(riskBadgeClass('Safe')).toBe('safe');
    expect(riskBadgeClass('Critical')).toBe('critical');
    expect(riskBadgeClass('Medium')).toBe('medium');
  });
});

describe('isSafeLevel', () => {
  it('returns true for Safe', () => {
    expect(isSafeLevel('Safe')).toBe(true);
  });

  it('returns true for Low', () => {
    expect(isSafeLevel('Low')).toBe(true);
  });

  it('returns false for Medium', () => {
    expect(isSafeLevel('Medium')).toBe(false);
  });

  it('returns false for High', () => {
    expect(isSafeLevel('High')).toBe(false);
  });

  it('returns false for Critical', () => {
    expect(isSafeLevel('Critical')).toBe(false);
  });
});

describe('isDangerLevel', () => {
  it('returns false for Safe', () => {
    expect(isDangerLevel('Safe')).toBe(false);
  });

  it('returns false for Low', () => {
    expect(isDangerLevel('Low')).toBe(false);
  });

  it('returns false for Medium', () => {
    expect(isDangerLevel('Medium')).toBe(false);
  });

  it('returns true for High', () => {
    expect(isDangerLevel('High')).toBe(true);
  });

  it('returns true for Critical', () => {
    expect(isDangerLevel('Critical')).toBe(true);
  });
});

// ── createInitialScannerState Tests ─────────────────────────────────────────

describe('createInitialScannerState', () => {
  it('returns a state in input view', () => {
    const state = createInitialScannerState();
    expect(state.view).toBe('input');
  });

  it('has scanning set to false', () => {
    const state = createInitialScannerState();
    expect(state.scanning).toBe(false);
  });

  it('has no validation errors', () => {
    const state = createInitialScannerState();
    expect(state.validationError).toBeNull();
  });

  it('has no scan error', () => {
    const state = createInitialScannerState();
    expect(state.scanError).toBeNull();
  });

  it('has scanResponse set to null', () => {
    const state = createInitialScannerState();
    expect(state.scanResponse).toBeNull();
  });

  it('has empty lastScannedUrl', () => {
    const state = createInitialScannerState();
    expect(state.lastScannedUrl).toBe('');
  });

  it('has no actionFeedback', () => {
    const state = createInitialScannerState();
    expect(state.actionFeedback).toBeNull();
  });

  it('isAllowed defaults to false', () => {
    const state = createInitialScannerState();
    expect(state.isAllowed).toBe(false);
  });

  it('isBlocked defaults to false', () => {
    const state = createInitialScannerState();
    expect(state.isBlocked).toBe(false);
  });
});

// ── PopupScanner Construction Tests ─────────────────────────────────────────

describe('PopupScanner', () => {
  let container: HTMLElement;

  beforeEach(() => {
    container = createMockContainer();
    // Ensure chrome.runtime.sendMessage is mocked
    vi.mocked(chrome.runtime.sendMessage).mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('constructs without throwing', () => {
    expect(() => new PopupScanner(container)).not.toThrow();
  });

  it('starts in input view', () => {
    const scanner = new PopupScanner(container);
    expect(scanner.state.view).toBe('input');
  });

  it('renders initial state without throwing', () => {
    const scanner = new PopupScanner(container);
    expect(() => scanner.render()).not.toThrow();
  });

  it('renders input elements into the container', () => {
    const scanner = new PopupScanner(container);
    scanner.render();
    expect(container.querySelector('input')).not.toBeNull();
    expect(container.querySelector('button.popup-scanner__scan-btn')).not.toBeNull();
  });

  it('exposes state as readonly snapshot', () => {
    const scanner = new PopupScanner(container);
    const state = scanner.state;
    expect(state.view).toBe('input');
    // Ensure mutations don't affect internal state
    (state as { view: string }).view = 'error';
    expect(scanner.state.view).toBe('input');
  });

  it('can reset to initial state', () => {
    const scanner = new PopupScanner(container);
    scanner.reset();
    expect(scanner.state.view).toBe('input');
    expect(scanner.state.lastScannedUrl).toBe('');
  });
});

// ── DOM Rendering Tests ─────────────────────────────────────────────────────

describe('renderScannerInput', () => {
  let container: HTMLElement;
  let state: PopupScannerState;
  let onScan: (url: string) => void;
  let resetValidation: () => void;

  beforeEach(() => {
    container = createMockContainer();
    state = createInitialScannerState();
    onScan = vi.fn<(url: string) => void>();
    resetValidation = vi.fn<() => void>();
  });

  it('renders input element with placeholder', () => {
    renderScannerInput(container, state, onScan, resetValidation);
    const input = container.querySelector('input');
    expect(input).not.toBeNull();
    expect(input?.getAttribute('placeholder')).toBe('Enter a URL to scan…');
  });

  it('renders scan button', () => {
    renderScannerInput(container, state, onScan, resetValidation);
    const btn = container.querySelector('.popup-scanner__scan-btn');
    expect(btn).not.toBeNull();
    expect(btn?.textContent).toBe('Scan');
  });

  it('renders validation error when present', () => {
    state = { ...state, validationError: 'Invalid URL' };
    renderScannerInput(container, state, onScan, resetValidation);
    const errorEl = container.querySelector('.popup-scanner__input-error');
    expect(errorEl).not.toBeNull();
    expect(errorEl?.textContent).toBe('Invalid URL');
  });

  it('applies error class to input when validation error', () => {
    state = { ...state, validationError: 'Invalid URL' };
    renderScannerInput(container, state, onScan, resetValidation);
    const input = container.querySelector('.popup-scanner__input--error');
    expect(input).not.toBeNull();
  });

  it('sets input value from lastScannedUrl', () => {
    state = { ...state, lastScannedUrl: 'https://example.com' };
    renderScannerInput(container, state, onScan, resetValidation);
    const input = container.querySelector('input') as HTMLInputElement;
    expect(input.value).toBe('https://example.com');
  });

  it('input has aria-label for accessibility', () => {
    renderScannerInput(container, state, onScan, resetValidation);
    const input = container.querySelector('input');
    expect(input?.getAttribute('aria-label')).toBe('URL to scan');
  });

  it('calls onScan when scan button is clicked with non-empty input', () => {
    renderScannerInput(container, state, onScan, resetValidation);
    const input = container.querySelector('input') as HTMLInputElement;
    const btn = container.querySelector('.popup-scanner__scan-btn') as HTMLButtonElement;

    input.value = 'https://example.com';
    // Simulate input event to enable button
    input.dispatchEvent(new Event('input'));
    btn.click();

    expect(onScan).toHaveBeenCalledWith('https://example.com');
  });
});

describe('renderScannerLoading', () => {
  it('renders spinner and loading text', () => {
    const container = createMockContainer();
    renderScannerLoading(container);
    expect(container.querySelector('.popup-scanner__spinner')).not.toBeNull();
    expect(container.querySelector('.popup-scanner__loading-text')).not.toBeNull();
    expect(container.querySelector('.popup-scanner__loading-text')?.textContent).toBe('Analyzing URL Threat Heuristics…');
  });

  it('has role="status" for accessibility', () => {
    const container = createMockContainer();
    renderScannerLoading(container);
    const loadingEl = container.querySelector('[role="status"]');
    expect(loadingEl).not.toBeNull();
  });
});

describe('renderScannerResult', () => {
  let container: HTMLElement;
  let state: PopupScannerState;
  let onAllow: () => void;
  let onBlock: () => void;
  let onScanAgain: () => void;

  beforeEach(() => {
    container = createMockContainer();
    state = {
      ...createInitialScannerState(),
      view: 'result',
      scanResponse: buildMockResponse('Safe', 0, 0),
    };
    onAllow = vi.fn<() => void>();
    onBlock = vi.fn<() => void>();
    onScanAgain = vi.fn<() => void>();
  });

  it('renders risk level badge for safe result', () => {
    renderScannerResult(container, state, onAllow, onBlock, onScanAgain);
    const badge = container.querySelector('.popup-scanner__risk-badge');
    expect(badge).not.toBeNull();
    expect(badge?.textContent).toBe('Safe');
  });

  it('renders risk badge for critical result', () => {
    state = {
      ...state,
      scanResponse: buildMockResponse('Critical', 2, 1),
    };
    renderScannerResult(container, state, onAllow, onBlock, onScanAgain);
    const badge = container.querySelector('.popup-scanner__risk-badge--critical');
    expect(badge).not.toBeNull();
    expect(badge?.textContent).toBe('Critical');
  });

  it('renders confidence score', () => {
    renderScannerResult(container, state, onAllow, onBlock, onScanAgain);
    const score = container.querySelector('.popup-scanner__risk-score');
    expect(score).not.toBeNull();
    expect(score?.textContent).toContain('%');
  });

  it('renders domain name', () => {
    renderScannerResult(container, state, onAllow, onBlock, onScanAgain);
    expect(container.textContent).toContain('example.com');
  });

  it('renders matched signals section when signals present', () => {
    state = {
      ...state,
      scanResponse: buildMockResponse('Medium', 3, 2),
    };
    renderScannerResult(container, state, onAllow, onBlock, onScanAgain);
    expect(container.querySelector('.popup-scanner__signals-section')).not.toBeNull();
    expect(container.querySelector('.popup-scanner__signals-title')?.textContent).toContain('3');
  });

  it('renders high-confidence badges for high confidence signals', () => {
    state = {
      ...state,
      scanResponse: buildMockResponse('High', 2, 1),
    };
    renderScannerResult(container, state, onAllow, onBlock, onScanAgain);
    const hcBadges = container.querySelectorAll('.popup-scanner__signal-high-confidence');
    expect(hcBadges.length).toBeGreaterThan(0);
  });

  it('renders explanation text', () => {
    renderScannerResult(container, state, onAllow, onBlock, onScanAgain);
    const explanation = container.querySelector('.popup-scanner__explanation');
    expect(explanation).not.toBeNull();
    expect(explanation?.textContent).toContain('safe');
  });

  it('renders danger explanation for high risk', () => {
    state = {
      ...state,
      scanResponse: buildMockResponse('High', 3, 2),
    };
    renderScannerResult(container, state, onAllow, onBlock, onScanAgain);
    const explanation = container.querySelector('.popup-scanner__explanation--danger');
    expect(explanation).not.toBeNull();
  });

  it('renders allow and block action buttons', () => {
    renderScannerResult(container, state, onAllow, onBlock, onScanAgain);
    expect(container.textContent).toContain('Allow Domain');
    expect(container.textContent).toContain('Block Domain');
  });

  it('shows "Remove Allow" when domain is already allowed', () => {
    state = { ...state, isAllowed: true };
    renderScannerResult(container, state, onAllow, onBlock, onScanAgain);
    expect(container.textContent).toContain('Remove Allow');
    expect(container.textContent).not.toContain('Allow Domain');
  });

  it('shows "Remove Block" when domain is already blocked', () => {
    state = { ...state, isBlocked: true };
    renderScannerResult(container, state, onAllow, onBlock, onScanAgain);
    expect(container.textContent).toContain('Remove Block');
    expect(container.textContent).not.toContain('Block Domain');
  });

  it('calls onAllow when allow button is clicked', () => {
    renderScannerResult(container, state, onAllow, onBlock, onScanAgain);
    const allowBtn = container.querySelector('.popup-scanner__action-btn--allow') as HTMLButtonElement;
    allowBtn.click();
    expect(onAllow).toHaveBeenCalledOnce();
  });

  it('calls onBlock when block button is clicked', () => {
    renderScannerResult(container, state, onAllow, onBlock, onScanAgain);
    const blockBtn = container.querySelector('.popup-scanner__action-btn--block') as HTMLButtonElement;
    blockBtn.click();
    expect(onBlock).toHaveBeenCalledOnce();
  });

  it('calls onScanAgain when scan again button is clicked', () => {
    renderScannerResult(container, state, onAllow, onBlock, onScanAgain);
    const scanAgainBtn = container.querySelector('.popup-scanner__scan-again-btn') as HTMLButtonElement;
    scanAgainBtn.click();
    expect(onScanAgain).toHaveBeenCalledOnce();
  });

  it('renders action feedback when present', () => {
    state = { ...state, actionFeedback: 'Domain added to allowlist.' };
    renderScannerResult(container, state, onAllow, onBlock, onScanAgain);
    const feedback = container.querySelector('.popup-scanner__action-feedback');
    expect(feedback).not.toBeNull();
    expect(feedback?.textContent).toContain('allowlist');
  });

  it('does not render anything when scanResponse is null', () => {
    state = { ...state, scanResponse: null };
    renderScannerResult(container, state, onAllow, onBlock, onScanAgain);
    expect(container.children.length).toBe(0);
  });
});

describe('renderScannerError', () => {
  let container: HTMLElement;
  let onRetry: () => void;
  let onScanAgain: () => void;

  beforeEach(() => {
    container = createMockContainer();
    onRetry = vi.fn<() => void>();
    onScanAgain = vi.fn<() => void>();
  });

  it('renders error heading and message', () => {
    renderScannerError(container, 'WASM not available', onRetry, onScanAgain);
    expect(container.textContent).toContain('Scan Failed');
    expect(container.textContent).toContain('WASM not available');
  });

  it('renders retry button', () => {
    renderScannerError(container, 'Error', onRetry, onScanAgain);
    const retryBtn = container.querySelector('.popup-scanner__error-retry-btn');
    expect(retryBtn).not.toBeNull();
    expect(retryBtn?.textContent).toBe('Try Again');
  });

  it('renders scan another URL button', () => {
    renderScannerError(container, 'Error', onRetry, onScanAgain);
    expect(container.textContent).toContain('Scan Another URL');
  });

  it('calls onRetry when retry button is clicked', () => {
    renderScannerError(container, 'Error', onRetry, onScanAgain);
    const retryBtn = container.querySelector('.popup-scanner__error-retry-btn') as HTMLButtonElement;
    retryBtn.click();
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it('calls onScanAgain when scan another URL button is clicked', () => {
    renderScannerError(container, 'Error', onRetry, onScanAgain);
    const scanAgainBtn = container.querySelector('.popup-scanner__scan-again-btn') as HTMLButtonElement;
    scanAgainBtn.click();
    expect(onScanAgain).toHaveBeenCalledOnce();
  });

  it('has role="alert" for accessibility', () => {
    renderScannerError(container, 'Error', onRetry, onScanAgain);
    const alertEl = container.querySelector('[role="alert"]');
    expect(alertEl).not.toBeNull();
  });
});

// ── Scan Lifecycle Tests ────────────────────────────────────────────────────

describe('PopupScanner scan lifecycle', () => {
  let container: HTMLElement;

  beforeEach(() => {
    container = createMockContainer();
    vi.mocked(chrome.runtime.sendMessage).mockReset();
    // Default: successful mock response
    vi.mocked(chrome.runtime.sendMessage).mockImplementation(
      (_msg: unknown, _cb?: unknown) => {
        // Handle callback-style sendMessage
        if (typeof _cb === 'function') {
          (_cb as (response: unknown) => void)(buildMockResponse('Safe'));
        }
        return undefined as unknown as Promise<unknown>;
      },
    );
  });

  it('shows validation error for invalid URL', async () => {
    const scanner = new PopupScanner(container);
    scanner.render();
    await scanner.scanUrl('invalid');
    expect(scanner.state.validationError).not.toBeNull();
    expect(scanner.state.view).toBe('input');
  });

  it('shows loading state during scan', async () => {
    const scanner = new PopupScanner(container);
    scanner.render();

    // Capture the callback to defer the response and keep loading state visible
    let capturedCallback: ((response: unknown) => void) | null = null;
    vi.mocked(chrome.runtime.sendMessage).mockImplementation(
      (_msg: unknown, cb?: unknown) => {
        capturedCallback = cb as (response: unknown) => void;
        return undefined as unknown as Promise<unknown>;
      },
    );

    // Initiate scan without awaiting (to capture intermediate state)
    const scanPromise = scanner.scanUrl('https://example.com');

    // After a microtask, the loading state should be set
    await vi.waitFor(() => {
      expect(scanner.state.view).toBe('loading');
      expect(scanner.state.scanning).toBe(true);
    });

    // Complete the scan by invoking the captured callback
    capturedCallback!(buildMockResponse('Safe'));
    await scanPromise;
  });

  it('renders result view after successful scan', async () => {
    const scanner = new PopupScanner(container);
    scanner.render();

    // Simulate successful scan response
    vi.mocked(chrome.runtime.sendMessage).mockImplementation(
      (_msg: unknown, cb?: unknown) => {
        if (typeof cb === 'function') {
          setTimeout(() => (cb as (r: unknown) => void)(buildMockResponse('Safe')), 0);
        }
        return undefined as unknown as Promise<unknown>;
      },
    );

    await scanner.scanUrl('https://example.com');

    expect(scanner.state.view).toBe('result');
    expect(scanner.state.scanning).toBe(false);
    expect(scanner.state.scanResponse?.success).toBe(true);
  });

  it('renders error state when scan fails', async () => {
    const scanner = new PopupScanner(container);
    scanner.render();

    // Simulate runtime error
    vi.mocked(chrome.runtime.sendMessage).mockImplementation(() => {
      throw new Error('WASM not available');
    });

    await scanner.scanUrl('https://example.com');

    expect(scanner.state.view).toBe('error');
    expect(scanner.state.scanning).toBe(false);
    expect(scanner.state.scanError).not.toBeNull();
  });

  it('renders error state when response has success=false', async () => {
    const scanner = new PopupScanner(container);
    scanner.render();

    // Simulate error response
    vi.mocked(chrome.runtime.sendMessage).mockImplementation(
      (_msg: unknown, cb?: unknown) => {
        if (typeof cb === 'function') {
          setTimeout(() => (cb as (r: unknown) => void)({
            type: 'scan:url-result',
            version: '1.0',
            success: false,
            result: null,
            error: 'Scanner engine unavailable',
            scanDurationMs: null,
          }), 0);
        }
        return undefined as unknown as Promise<unknown>;
      },
    );

    await scanner.scanUrl('https://example.com');

    expect(scanner.state.view).toBe('error');
    expect(scanner.state.scanError).toContain('Scanner engine');
  });

  it('resets to input view on scan again', async () => {
    const scanner = new PopupScanner(container);
    scanner.render();

    vi.mocked(chrome.runtime.sendMessage).mockImplementation(
      (_msg: unknown, cb?: unknown) => {
        if (typeof cb === 'function') {
          setTimeout(() => (cb as (r: unknown) => void)(buildMockResponse('Safe')), 0);
        }
        return undefined as unknown as Promise<unknown>;
      },
    );

    await scanner.scanUrl('https://example.com');
    expect(scanner.state.view).toBe('result');

    scanner.reset();
    expect(scanner.state.view).toBe('input');
  });

  it('clears validation error on input change', async () => {
    const scanner = new PopupScanner(container);
    scanner.render();

    // First trigger a validation error
    await scanner.scanUrl('');
    expect(scanner.state.validationError).not.toBeNull();

    // Reset clears it
    scanner.reset();
    expect(scanner.state.validationError).toBeNull();
  });
});

// ── Action Button Handler Tests ─────────────────────────────────────────────

describe('PopupScanner action handlers', () => {
  let container: HTMLElement;

  beforeEach(() => {
    container = createMockContainer();
    vi.mocked(chrome.runtime.sendMessage).mockReset();
    // Mock storage (user-rules internally uses chrome.storage.local)
    vi.mocked(chrome.storage.local.get).mockResolvedValue({} as never);
    vi.mocked(chrome.storage.local.set).mockResolvedValue();

    // Mock successful scan
    vi.mocked(chrome.runtime.sendMessage).mockImplementation(
      (_msg: unknown, cb?: unknown) => {
        if (typeof cb === 'function') {
          setTimeout(() => (cb as (r: unknown) => void)(buildMockResponse('Medium', 2, 1)), 0);
        }
        return undefined as unknown as Promise<unknown>;
      },
    );
  });

  it('registers allow action in feedback', async () => {
    const scanner = new PopupScanner(container);
    scanner.render();
    await scanner.scanUrl('https://example.com');

    // Wait for result render
    await vi.waitFor(() => {
      expect(scanner.state.view).toBe('result');
    });

    // Click allow via DOM
    const allowBtn = container.querySelector('.popup-scanner__action-btn--allow') as HTMLButtonElement;
    if (allowBtn) {
      allowBtn.click();
    }

    // Allow action should succeed (storage mock returns successful)
    await vi.waitFor(() => {
      expect(scanner.state.actionFeedback).not.toBeNull();
    });
  });
});
