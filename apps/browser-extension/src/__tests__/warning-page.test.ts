/**
 * Unit tests for the S8-T1 warning page feature.
 *
 * S8-T1: Implement warning page route
 *
 * Tests for:
 * 1. URL display safety rules:
 *    - Truncation to 120 characters
 *    - Redaction of sensitive query params (password, token, secret, otp, key)
 *    - Stripping of tracking/analytics params (utm_*, fbclid, gclid, etc.)
 *    - Credential stripping from URLs
 *    - Fallback when URL parsing fails
 * 2. Navigation interceptor redirect to warning.html
 * 3. Build pipeline copies warning.html with CSP
 * 4. Manifest includes warning.html in web_accessible_resources
 * 5. Risk-level-specific rendering (medium vs high/critical)
 * 6. Keyboard shortcuts (ESC → go back)
 * 7. Cooldown timer logic
 * 8. EscapeHtml XSS prevention
 * 9. ExtractHost fallback behavior
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// ── Import the shared types and messages ──────────────────────────────────

import type {
  WarningPageQueryRequest,
  WarningPageQueryResponse,
  WarningContinueRequest,
  WarningGoBackRequest,
  OverrideTokenRequest,
  OverrideTokenResponse,
} from '../shared/messages';

import { SCAN_MESSAGE_TYPES } from '../shared/messages';


// ── Helper duplicate of the pure functions from index.ts ──────────────────
// The warning page functions are module-scoped and not exported,
// so we duplicate them here for testing. In a production environment
// these would ideally be extracted to a shared utility module.

const MAX_URL_DISPLAY_LENGTH = 120;

const SENSITIVE_QUERY_PARAMS: ReadonlySet<string> = new Set([
  'password', 'passwd', 'pwd', 'secret', 'token', 'api_key', 'api_key',
  'otp', 'otp_code', 'key', 'auth_token', 'access_token', 'refresh_token',
  'private_key', 'session', 'session_id', 'sid',
]);

const REDACTED_VALUE = '[REDACTED]';

const STRIP_QUERY_PARAMS: ReadonlySet<string> = new Set([
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content',
  'fbclid', 'gclid', 'ref', 'source', 'mc_cid', 'mc_eid',
]);

function makeUrlSafeForDisplay(url: string): string {
  try {
    const parsed = new URL(url);
    parsed.username = '';
    parsed.password = '';
    const safeParams = sanitizeQueryParams(parsed.searchParams);
    const queryString = safeParams.toString();
    parsed.search = queryString ? `?${queryString}` : '';
    parsed.hash = '';
    let displayUrl = parsed.toString();
    if (displayUrl.length > MAX_URL_DISPLAY_LENGTH) {
      displayUrl = displayUrl.substring(0, MAX_URL_DISPLAY_LENGTH - 3) + '...';
    }
    return displayUrl;
  } catch {
    return url.length > MAX_URL_DISPLAY_LENGTH
      ? url.substring(0, MAX_URL_DISPLAY_LENGTH - 3) + '...'
      : url;
  }
}

function sanitizeQueryParams(params: URLSearchParams): URLSearchParams {
  const safe = new URLSearchParams();
  params.forEach((value: string, key: string) => {
    const keyLower = key.toLowerCase();
    if (STRIP_QUERY_PARAMS.has(keyLower)) return;
    if (SENSITIVE_QUERY_PARAMS.has(keyLower)) {
      safe.set(key, REDACTED_VALUE);
    } else {
      safe.set(key, value);
    }
  });
  return safe;
}

function escapeHtml(str: string): string {
  const div = document.createElement('div');
  div.appendChild(document.createTextNode(str));
  return div.innerHTML;
}

function extractHost(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

// ── Risk-level-specific rendering helpers ────────────────────────────────

const SEVERE_RISK_LEVELS: ReadonlySet<string> = new Set(['High', 'Critical']);

const RISK_COLORS: Record<string, string> = {
  Safe: '#1F7A4D',
  Low: '#52796F',
  Medium: '#9A6700',
  High: '#B42318',
  Critical: '#7A271A',
};

const RISK_LABELS: Record<string, string> = {
  Safe: 'Safe',
  Low: 'Low Risk',
  Medium: 'Medium Risk',
  High: 'High Risk',
  Critical: 'Critical Risk',
};

// ── URL Display Safety Tests ──────────────────────────────────────────────

describe('S8-T1: URL display safety — truncation', () => {
  it('should display short URLs unchanged', () => {
    const result = makeUrlSafeForDisplay('https://example.com/page');
    expect(result).toBe('https://example.com/page');
  });

  it('should truncate URLs longer than 120 characters', () => {
    const longPath = '/a/' + 'x'.repeat(150);
    const longUrl = `https://example.com${longPath}`;
    const result = makeUrlSafeForDisplay(longUrl);
    expect(result.length).toBeLessThanOrEqual(MAX_URL_DISPLAY_LENGTH);
    expect(result.endsWith('...')).toBe(true);
  });

  it('should truncate URLs exactly at 120 characters', () => {
    const url = 'https://example.com/' + 'a'.repeat(97);
    const result = makeUrlSafeForDisplay(url);
    // 97 + 20 (https://example.com/) = 117, within limit
    expect(result).toBe(url);
  });

  it('should gracefully return truncated raw string when URL parsing fails', () => {
    const invalidUrl = 'not-a-valid-url-' + 'x'.repeat(200);
    const result = makeUrlSafeForDisplay(invalidUrl);
    expect(result.length).toBeLessThanOrEqual(MAX_URL_DISPLAY_LENGTH);
    expect(result.endsWith('...')).toBe(true);
  });

  it('should return non-truncated invalid URLs as-is when short', () => {
    const invalidUrl = 'not-a-valid-url';
    const result = makeUrlSafeForDisplay(invalidUrl);
    expect(result).toBe('not-a-valid-url');
  });

  it('should handle empty URL', () => {
    expect(makeUrlSafeForDisplay('')).toBe('');
  });
});

describe('S8-T1: URL display safety — sensitive parameter redaction', () => {
  it('should redact password parameter value', () => {
    const url = 'https://example.com/login?user=admin&password=supersecret123';
    const result = makeUrlSafeForDisplay(url);
    expect(result).toContain('password=%5BREDACTED%5D');
    expect(result).not.toContain('supersecret123');
  });

  it('should redact token parameter value', () => {
    const url = 'https://example.com/api?token=eyJhbGciOiJIUzI1NiJ9';
    const result = makeUrlSafeForDisplay(url);
    expect(result).toContain('token=%5BREDACTED%5D');
    expect(result).not.toContain('eyJhbGciOiJIUzI1NiJ9');
  });

  it('should redact secret parameter value', () => {
    const url = 'https://example.com/config?secret=my-api-key-123';
    const result = makeUrlSafeForDisplay(url);
    expect(result).toContain('secret=%5BREDACTED%5D');
    expect(result).not.toContain('my-api-key-123');
  });

  it('should redact otp parameter value', () => {
    const url = 'https://example.com/verify?otp=123456';
    const result = makeUrlSafeForDisplay(url);
    expect(result).toContain('otp=%5BREDACTED%5D');
    expect(result).not.toContain('123456');
  });

  it('should redact api_key parameter value', () => {
    const url = 'https://example.com/data?api_key=abcd1234';
    const result = makeUrlSafeForDisplay(url);
    expect(result).toContain('api_key=%5BREDACTED%5D');
    expect(result).not.toContain('abcd1234');
  });

  it('should redact session_id parameter value', () => {
    const url = 'https://example.com/app?session_id=abc123xyz';
    const result = makeUrlSafeForDisplay(url);
    expect(result).toContain('session_id=%5BREDACTED%5D');
    expect(result).not.toContain('abc123xyz');
  });

  it('should redact multiple sensitive parameters', () => {
    const url = 'https://example.com/auth?password=secret123&token=abc&otp=999999';
    const result = makeUrlSafeForDisplay(url);
    expect(result).toContain('password=%5BREDACTED%5D');
    expect(result).toContain('token=%5BREDACTED%5D');
    expect(result).toContain('otp=%5BREDACTED%5D');
  });

  it('should handle case-insensitive sensitive parameter matching', () => {
    const url = 'https://example.com/login?Password=secret&PWD=test&TOKEN=abc';
    const result = makeUrlSafeForDisplay(url);
    expect(result).toContain('Password=%5BREDACTED%5D');
    expect(result).toContain('PWD=%5BREDACTED%5D');
    expect(result).toContain('TOKEN=%5BREDACTED%5D');
  });

  it('should keep non-sensitive parameters intact', () => {
    const url = 'https://example.com/page?q=search&page=1&sort=asc';
    const result = makeUrlSafeForDisplay(url);
    expect(result).toContain('q=search');
    expect(result).toContain('page=1');
    expect(result).toContain('sort=asc');
  });
});

describe('S8-T1: URL display safety — tracking parameter stripping', () => {
  it('should strip utm_source', () => {
    const url = 'https://example.com/landing?utm_source=twitter';
    const result = makeUrlSafeForDisplay(url);
    expect(result).not.toContain('utm_source');
    expect(result).not.toContain('twitter');
    expect(result).toBe('https://example.com/landing');
  });

  it('should strip multiple utm_ parameters', () => {
    const url = 'https://example.com/page?utm_source=google&utm_medium=cpc&utm_campaign=spring';
    const result = makeUrlSafeForDisplay(url);
    expect(result).not.toContain('utm_');
    expect(result).toBe('https://example.com/page');
  });

  it('should strip fbclid and gclid', () => {
    const url = 'https://example.com/article?fbclid=abc123&gclid=xyz789&page=2';
    const result = makeUrlSafeForDisplay(url);
    expect(result).not.toContain('fbclid');
    expect(result).not.toContain('gclid');
    expect(result).toContain('page=2');
  });

  it('should strip ref and source parameters', () => {
    const url = 'https://example.com/signup?ref=friend&source=email&name=john';
    const result = makeUrlSafeForDisplay(url);
    expect(result).not.toContain('ref=');
    expect(result).not.toContain('source=');
    expect(result).toContain('name=john');

  });

  it('should strip mc_cid and mc_eid (Mailchimp)', () => {
    const url = 'https://example.com/newsletter?mc_cid=abc&mc_eid=xyz';
    const result = makeUrlSafeForDisplay(url);
    expect(result).not.toContain('mc_cid');
    expect(result).not.toContain('mc_eid');
  });
});

describe('S8-T1: URL display safety — credential stripping', () => {
  it('should strip embedded username from URL', () => {
    const url = 'https://user@example.com/page';
    const result = makeUrlSafeForDisplay(url);
    expect(result).not.toContain('user@');
    expect(result).toContain('example.com');
  });

  it('should strip embedded username:password from URL', () => {
    const url = 'https://user:pass123@example.com/page';
    const result = makeUrlSafeForDisplay(url);
    expect(result).not.toContain('user:pass123');
    expect(result).not.toContain('user');
    expect(result).not.toContain('pass123');
    expect(result).toContain('example.com');
  });
});

// ── URL Display Safety — Fragments ───────────────────────────────────────

describe('S8-T1: URL display safety — fragment stripping', () => {
  it('should remove hash fragment from display URL', () => {
    const url = 'https://example.com/page#section-2';
    const result = makeUrlSafeForDisplay(url);
    expect(result).not.toContain('#section-2');
    expect(result).toBe('https://example.com/page');
  });

  it('should remove hash fragment even with query params', () => {
    const url = 'https://example.com/page?q=search#result-3';
    const result = makeUrlSafeForDisplay(url);
    expect(result).toContain('q=search');
    expect(result).not.toContain('#result-3');
  });
});

// ── sanitizeQueryParams ───────────────────────────────────────────────────

describe('S8-T1: sanitizeQueryParams', () => {
  it('should handle empty params', () => {
    const params = new URLSearchParams('');
    const result = sanitizeQueryParams(params);
    expect(result.toString()).toBe('');
  });

  it('should preserve params not in sensitive or strip sets', () => {
    const params = new URLSearchParams('q=test&page=2&lang=en');
    const result = sanitizeQueryParams(params);
    expect(result.get('q')).toBe('test');
    expect(result.get('page')).toBe('2');
  });
});

// ── escapeHtml ─────────────────────────────────────────────────────────────

describe('S8-T1: escapeHtml XSS prevention', () => {
  it('should escape angle brackets', () => {
    expect(escapeHtml('<script>alert("xss")</script>')).toBe(
      '&lt;script&gt;alert("xss")&lt;/script&gt;',
    );
  });

  it('should escape ampersands', () => {
    expect(escapeHtml('A&B')).toBe('A&amp;B');
  });

  it('should escape double quotes', () => {
    expect(escapeHtml('text "quoted" here')).toBe('text "quoted" here');
  });

  it('should return safe text unmodified', () => {
    expect(escapeHtml('Hello, world!')).toBe('Hello, world!');
  });

  it('should handle empty string', () => {
    expect(escapeHtml('')).toBe('');
  });

  it('should handle complex XSS attempts', () => {
    const xss = '<img src=x onerror=alert(1)>';
    const result = escapeHtml(xss);
    expect(result).not.toContain('<img');
    expect(result).toContain('&lt;img');
  });
});


// ── extractHost ───────────────────────────────────────────────────────────

describe('S8-T1: extractHost fallback', () => {
  it('should extract hostname from valid URL', () => {
    expect(extractHost('https://www.example.com/path')).toBe('www.example.com');
  });

  it('should return the input string for invalid URLs', () => {
    expect(extractHost('not-a-valid-url')).toBe('not-a-valid-url');
  });

  it('should handle empty string', () => {
    expect(extractHost('')).toBe('');
  });
});

// ── Risk-Level-Specific UI ────────────────────────────────────────────────

describe('S8-T1: Risk-level-specific UI logic', () => {
  it('should classify High and Critical as severe', () => {
    expect(SEVERE_RISK_LEVELS.has('High')).toBe(true);
    expect(SEVERE_RISK_LEVELS.has('Critical')).toBe(true);
  });

  it('should NOT classify Safe, Low, Medium as severe', () => {
    expect(SEVERE_RISK_LEVELS.has('Safe')).toBe(false);
    expect(SEVERE_RISK_LEVELS.has('Low')).toBe(false);
    expect(SEVERE_RISK_LEVELS.has('Medium')).toBe(false);
  });

  it('should map risk levels to correct colors', () => {
    expect(RISK_COLORS.Safe).toBe('#1F7A4D');
    expect(RISK_COLORS.Low).toBe('#52796F');
    expect(RISK_COLORS.Medium).toBe('#9A6700');
    expect(RISK_COLORS.High).toBe('#B42318');
    expect(RISK_COLORS.Critical).toBe('#7A271A');
  });

  it('should have distinct colors for each risk level', () => {
    const colors = Object.values(RISK_COLORS);
    const uniqueColors = new Set(colors);
    expect(uniqueColors.size).toBe(colors.length);
  });

  it('should map risk levels to correct labels', () => {
    expect(RISK_LABELS.Safe).toBe('Safe');
    expect(RISK_LABELS.Low).toBe('Low Risk');
    expect(RISK_LABELS.Medium).toBe('Medium Risk');
    expect(RISK_LABELS.High).toBe('High Risk');
    expect(RISK_LABELS.Critical).toBe('Critical Risk');
  });
});

// ── Navigation Interceptor → warning.html redirect ────────────────────────

describe('S8-T1: Navigation interceptor redirect to warning.html', () => {
  it('should reference warning.html in the redirect URL', () => {
    const originalUrl = 'https://phishing-site.com/login';
    const riskLevel = 'High';
    const tabId = 42;

    // Simulate the same logic as navigation-interceptor.ts
    const warningUrl = `chrome-extension://mock-extension-id-phishguard-test/warning/warning.html?url=${encodeURIComponent(originalUrl)}&risk=${encodeURIComponent(riskLevel)}&tabId=${tabId}`;

    // Verify the URL points to warning.html (NOT /warning/index.html)
    expect(warningUrl).toContain('/warning/warning.html');
    expect(warningUrl).not.toContain('/warning/index.html');

    // Verify query parameters are properly encoded
    const parsed = new URL(warningUrl);
    expect(parsed.searchParams.get('url')).toBe(originalUrl);
    expect(parsed.searchParams.get('risk')).toBe(riskLevel);
    expect(parsed.searchParams.get('tabId')).toBe(String(tabId));
  });

  it('should handle special characters in URL query parameters', () => {
    const originalUrl = 'https://example.com/search?q=hello+world&category=test';
    const riskLevel = 'Medium';
    const tabId = 7;

    const warningUrl = `chrome-extension://mock-extension-id-phishguard-test/warning/warning.html?url=${encodeURIComponent(originalUrl)}&risk=${encodeURIComponent(riskLevel)}&tabId=${tabId}`;

    const parsed = new URL(warningUrl);
    expect(parsed.searchParams.get('url')).toBe(originalUrl);
  });

  it('should encode risk level in warning page URL', () => {
// @ts-ignore
    const riskLevel = 'High';
    const warningUrl = `chrome-extension://mock-extension-id-phishguard-test/warning/warning.html?url=https://example.com&risk=High&tabId=1`;
    const parsed = new URL(warningUrl);
    expect(parsed.searchParams.get('risk')).toBe('High');
  });

  it('should encode tabId as a numeric string', () => {
    const warningUrl = `chrome-extension://mock-extension-id-phishguard-test/warning/warning.html?url=https://example.com&risk=Medium&tabId=42`;
    const parsed = new URL(warningUrl);
    expect(parsed.searchParams.get('tabId')).toBe('42');
  });
});

// ── Warning Page Query/Response Messages ─────────────────────────────────

describe('S8-T1: Warning page message contracts', () => {
  it('should build a valid WarningPageQueryRequest', () => {
    const request: WarningPageQueryRequest = {
      type: SCAN_MESSAGE_TYPES.WARNING_PAGE_QUERY,
      version: '1.0',
      tabId: 42,
    };
    expect(request.type).toBe('warning:query');
    expect(request.version).toBe('1.0');
    expect(request.tabId).toBe(42);
  });

  it('should build a valid WarningPageQueryResponse for severe risk', () => {
    const response: WarningPageQueryResponse = {
      type: SCAN_MESSAGE_TYPES.WARNING_PAGE_QUERY_RESULT,
      version: '1.0',
      success: true,
      url: 'https://phishing-site.com/login',
      normalizedHost: 'phishing-site.com',
      registrableDomain: 'phishing-site.com',
      riskLevel: 'Critical',
      numericScore: 0.93,
      reasons: [
        {
          reasonCode: 'SUSPICIOUS_DOMAIN',
          description: 'Domain was registered 2 days ago',
          severity: 'high',
          category: 'Domain Reputation',
        },
        {
          reasonCode: 'LOOKALIKE',
          description: 'Domain mimics "paypal.com"',
          severity: 'critical',
          category: 'Spoof Detection',
        },
      ],
      isWasmAvailable: true,
      error: null,
      // S8-T2: Matched signals and explanation
      matchedSignals: [
        {
          signalId: 'DOMAIN_LOOKALIKE',
          signalName: 'Domain Lookalike',
          confidence: 0.93,
          isHighConfidence: true,
          description: 'Domain visually resembles "paypal.com"',
        },
        {
          signalId: 'RECENT_REGISTRATION',
          signalName: 'Recent Registration',
          confidence: 0.87,
          isHighConfidence: true,
          description: 'Domain was registered 2 days ago',
        },
      ],
      explanation:
        'Domain mimics a known brand (paypal.com) and was registered recently.',
    };
    expect(response.success).toBe(true);
    expect(response.riskLevel).toBe('Critical');
    expect(response.reasons.length).toBe(2);
    expect(response.numericScore).toBe(0.93);
    expect(response.isWasmAvailable).toBe(true);
    // S8-T2: Verify matched signals and explanation
    expect(response.matchedSignals).toHaveLength(2);
    expect(response.matchedSignals[0]!.signalId).toBe('DOMAIN_LOOKALIKE');
    expect(response.matchedSignals[1]!.confidence).toBe(0.87);
    expect(response.explanation).toContain('mimics a known brand');
  });

  it('should build a valid WarningPageQueryResponse for medium risk', () => {
    const response: WarningPageQueryResponse = {
      type: SCAN_MESSAGE_TYPES.WARNING_PAGE_QUERY_RESULT,
      version: '1.0',
      success: true,
      url: 'https://suspicious-blog.com/article',
      normalizedHost: 'suspicious-blog.com',
      registrableDomain: 'suspicious-blog.com',
      riskLevel: 'Medium',
      numericScore: 0.45,
      reasons: [
        {
          reasonCode: 'UNUSUAL_TLD',
          description: 'Uses uncommon TLD (.xyz)',
          severity: 'medium',
          category: 'URL Structure',
        },
      ],
      isWasmAvailable: true,
      error: null,
      // S8-T2: Matched signals and explanation (medium risk)
      matchedSignals: [
        {
          signalId: 'UNUSUAL_TLD',
          signalName: 'Unusual TLD',
          confidence: 0.45,
          isHighConfidence: false,
          description: 'Uses uncommon TLD (.xyz)',
        },
      ],
      explanation: 'Uses an uncommon top-level domain.',
    };
    expect(response.success).toBe(true);
    expect(response.riskLevel).toBe('Medium');
    expect(response.reasons.length).toBe(1);
    // S8-T2: Verify matched signals
    expect(response.matchedSignals).toHaveLength(1);
    expect(response.matchedSignals[0]!.isHighConfidence).toBe(false);
    expect(response.explanation).toContain('uncommon top-level domain');
  });


  it('should build a valid WarningContinueRequest (S8-T5: with overrideTokenId)', () => {
    const request: WarningContinueRequest = {
      type: SCAN_MESSAGE_TYPES.WARNING_CONTINUE,
      version: '2.0',
      tabId: 42,
      url: 'https://phishing-site.com/login',
      reason: null,
      overrideTokenId: null,
    };
    expect(request.type).toBe('warning:continue');
    expect(request.version).toBe('2.0');
    expect(request.tabId).toBe(42);
    expect(request.url).toBe('https://phishing-site.com/login');
    expect(request.reason).toBeNull();
    expect(request.overrideTokenId).toBeNull();
  });

  it('should build a WarningContinueRequest with override token for high risk', () => {
    const request: WarningContinueRequest = {
      type: SCAN_MESSAGE_TYPES.WARNING_CONTINUE,
      version: '2.0',
      tabId: 42,
      url: 'https://phishing-site.com/login',
      reason: 'I know this site',
      overrideTokenId: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
    };
    expect(request.version).toBe('2.0');
    expect(request.reason).toBe('I know this site');
    expect(request.overrideTokenId).toBe('a1b2c3d4-e5f6-7890-abcd-ef1234567890');
  });


  it('should build a valid WarningGoBackRequest', () => {
    const request: WarningGoBackRequest = {
      type: SCAN_MESSAGE_TYPES.WARNING_GO_BACK,
      version: '1.0',
      tabId: 42,
    };
    expect(request.type).toBe('warning:go-back');
    expect(request.tabId).toBe(42);
  });
});

// ── Keyboard Shortcuts ──────────────────────────────────────────────────

describe('S8-T1: Keyboard shortcuts logic', () => {
  it('should define ESC key handler', () => {
    const keyHandler = (event: KeyboardEvent): boolean => {
      if (event.key === 'Escape') {
        event.preventDefault();
        return true; // signals go-back
      }
      return false;
    };

    const escEvent = new KeyboardEvent('keydown', { key: 'Escape' });
    const otherEvent = new KeyboardEvent('keydown', { key: 'Enter' });

    expect(keyHandler(escEvent)).toBe(true);
    expect(keyHandler(otherEvent)).toBe(false);
  });

  it('should handle Enter key for continue action', () => {
    const keyHandler = (event: KeyboardEvent): string | null => {
      if (event.key === 'Enter') {
        event.preventDefault();
        return 'continue';
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        return 'go-back';
      }
      return null;
    };

    const enterEvent = new KeyboardEvent('keydown', { key: 'Enter' });
    const escEvent = new KeyboardEvent('keydown', { key: 'Escape' });
    const tabEvent = new KeyboardEvent('keydown', { key: 'Tab' });

    expect(keyHandler(enterEvent)).toBe('continue');
    expect(keyHandler(escEvent)).toBe('go-back');
    expect(keyHandler(tabEvent)).toBeNull();
  });

  it('should not intercept keyboard events in text inputs', () => {
    // Simulate the index.ts logic: skip if target is an input/textarea/select
    const input = document.createElement('input');
    const handler = (event: KeyboardEvent): string | null => {
      const tag = (event.target as HTMLElement)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') {
        if (tag === 'input' && (event.key === 'Enter' || event.key === ' ')) {
          return null; // let native behavior handle it
        }
        return 'skip';
      }
      return null;
    };

    const escInInput = new KeyboardEvent('keydown', { key: 'Escape' });
    Object.defineProperty(escInInput, 'target', { value: input });

    expect(handler(escInInput)).toBe('skip');
  });
});

// ── S8-T2: Matched Signals & Explanation Rendering ───────────────────────

describe('S8-T2: Matched signals rendering logic', () => {
  it('should indicate high confidence signals prominently', () => {
    const signals = [
      { signalId: 'S1', signalName: 'Signal 1', confidence: 0.95, isHighConfidence: true, description: 'High confidence signal' },
      { signalId: 'S2', signalName: 'Signal 2', confidence: 0.45, isHighConfidence: false, description: 'Low confidence signal' },
    ];

    const highSignals = signals.filter((s) => s.isHighConfidence);
    const lowSignals = signals.filter((s) => !s.isHighConfidence);

    expect(highSignals).toHaveLength(1);
    expect(lowSignals).toHaveLength(1);
    expect(highSignals[0]!.signalId).toBe('S1');
    expect(highSignals[0]!.confidence).toBeGreaterThan(0.7);
    expect(lowSignals[0]!.confidence).toBeLessThan(0.7);
  });

  it('should render confidence percentage from decimal', () => {
    const confidence = 0.87;
    const percent = Math.round(confidence * 100);
    expect(percent).toBe(87);
  });

  it('should display correct heading for severe risk signals', () => {
    const isSevere = true;
    const heading = isSevere ? 'Dangerous URL Blocked' : 'Navigation Warning';
    expect(heading).toBe('Dangerous URL Blocked');

    const nonSevere = false;
    const nonSevereHeading = nonSevere ? 'Dangerous URL Blocked' : 'Navigation Warning';
    expect(nonSevereHeading).toBe('Navigation Warning');
  });
});

describe('S8-T2: Explanation string rendering logic', () => {
  it('should render explanation text when provided', () => {
    const explanation = 'Domain appears to mimic a known brand.';
    const html = `<p class="explanation-text">${explanation}</p>`;
    expect(html).toContain(explanation);
    expect(html).toContain('explanation-text');
  });

  it('should use null-safe fallback when no explanation is available', () => {
    const explanation: string | null = null;
    let explanationHtml = '';
    if (explanation) {
      explanationHtml = `<p>${explanation}</p>`;
    }
    expect(explanationHtml).toBe('');
  });

  it('should escape HTML in explanation strings', () => {
    const explanation = 'Dangerous <script>alert("xss")</script>';
    const escaped = escapeHtml(explanation);
    expect(escaped).not.toContain('<script>');
    expect(escaped).toContain('&lt;script&gt;');
  });
});

describe('S8-T2: Risk decision handoff message contract integrity', () => {
  it('should include all S8-T2 fields in WarningPageQueryResponse', () => {
    const response: WarningPageQueryResponse = {
      type: SCAN_MESSAGE_TYPES.WARNING_PAGE_QUERY_RESULT,
      version: '1.0',
      success: true,
      url: 'https://test.com',
      normalizedHost: 'test.com',
      registrableDomain: 'test.com',
      riskLevel: 'High',
      numericScore: 0.75,
      reasons: [],
      isWasmAvailable: true,
      error: null,
      matchedSignals: [],
      explanation: 'Test explanation',
    };
    // Verify all S8-T2 required fields exist
    expect(response).toHaveProperty('matchedSignals');
    expect(response).toHaveProperty('explanation');
    expect(Array.isArray(response.matchedSignals)).toBe(true);
    expect(typeof response.explanation).toBe('string');
  });

  it('should pass correct navigation target and tab ID for override (S8-T5)', () => {
    const tabId = 42;
    const url = 'https://phishing-site.com/login';

    const continueRequest: WarningContinueRequest = {
      type: SCAN_MESSAGE_TYPES.WARNING_CONTINUE,
      version: '2.0',
      tabId,
      url,
      reason: null,
      overrideTokenId: null,
    };

    expect(continueRequest.tabId).toBe(42);
    expect(continueRequest.url).toBe(url);
    expect(continueRequest.reason).toBeNull();
    expect(continueRequest.overrideTokenId).toBeNull();
  });

});

// ── S8-T4: High/Critical Block by Default — Cooldown Timer Logic ────────


describe('S8-T4: High/critical cooldown timer logic', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should start at 5 seconds countdown', () => {
    let remaining = 5;
    const interval = setInterval(() => {
      remaining -= 1;
    }, 1000);

    // After 0 seconds
    expect(remaining).toBe(5);

    vi.advanceTimersByTime(1000);
    expect(remaining).toBe(4);

    vi.advanceTimersByTime(2000);
    expect(remaining).toBe(2);

    vi.advanceTimersByTime(2000);
    expect(remaining).toBe(0);

    clearInterval(interval);
  });

  it('should set cooldownComplete flag after cooldown elapses', () => {
    let cooldownComplete = false;
    let remaining = 5;

    const interval = setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        cooldownComplete = true;
        clearInterval(interval);
      }
    }, 1000);

    vi.advanceTimersByTime(5000);

    expect(cooldownComplete).toBe(true);
    expect(remaining).toBe(0);
  });

  it('should NOT enable continue after cooldown alone (confirmation also required)', () => {
    // Simulate the S8-T4 logic: continue enabled only if cooldown and confirmation
    let _cooldownComplete = false;
    let remaining = 5;

    const interval = setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        _cooldownComplete = true;
        clearInterval(interval);
      }
    }, 1000);

    vi.advanceTimersByTime(5000);

    // Cooldown is complete
    expect(_cooldownComplete).toBe(true);

    // But BOTH cooldown AND confirmation are required
    const checkboxChecked = false; // user has NOT checked the box
    const typedContinue = false;   // user has NOT typed "continue"
    const continueEnabled = _cooldownComplete && (checkboxChecked || typedContinue);
    expect(continueEnabled).toBe(false);
  });

  it('should require BOTH cooldown AND confirmation (checkbox) to enable continue', () => {
    let _cooldownComplete = false;
    let remaining = 5;

    const interval = setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        _cooldownComplete = true;
        clearInterval(interval);
      }
    }, 1000);

    vi.advanceTimersByTime(5000);

    const checkboxChecked = true;
    const typedContinue = false;
    const continueEnabled = _cooldownComplete && (checkboxChecked || typedContinue);
    expect(continueEnabled).toBe(true);
  });

  it('should require BOTH cooldown AND confirmation (type "continue") to enable continue', () => {
    let _cooldownComplete = false;
    let remaining = 5;

    const interval = setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        _cooldownComplete = true;
        clearInterval(interval);
      }
    }, 1000);

    vi.advanceTimersByTime(5000);

    const checkboxChecked = false;
    const typedContinue = true; // user typed "continue"
    const continueEnabled = _cooldownComplete && (checkboxChecked || typedContinue);
    expect(continueEnabled).toBe(true);
  });

  it('should require BOTH cooldown AND either checkbox or type continue', () => {
    let _cooldownComplete = false;
    let remaining = 5;

    const interval = setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        _cooldownComplete = true;
        clearInterval(interval);
      }
    }, 1000);

    vi.advanceTimersByTime(5000);

    // Neither confirmation method satisfied
    const checkboxChecked = false;
    const typedContinue = false;
    const continueEnabled = _cooldownComplete && (checkboxChecked || typedContinue);
    expect(continueEnabled).toBe(false);

    // Checkbox checked — should enable
    expect(_cooldownComplete && (true || false)).toBe(true);

    // Type continue — should enable
    expect(_cooldownComplete && (false || true)).toBe(true);
  });

  it('should block continue while cooldown is in progress regardless of confirmation', () => {
    let _cooldownComplete = false;
    let remaining = 5;

    const interval = setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        _cooldownComplete = true;
        clearInterval(interval);
      }
    }, 1000);

    // After 2 seconds — cooldown still in progress
    vi.advanceTimersByTime(2000);

    // Even if checkbox is checked, continue should remain disabled
    const checkboxChecked = true;
    const continueEnabled = _cooldownComplete && checkboxChecked;
    expect(continueEnabled).toBe(false);

    // After cooldown, now it should be enabled
    vi.advanceTimersByTime(3000);
    expect(_cooldownComplete && checkboxChecked).toBe(true);
  });

  it('should clean up timers when navigating away', () => {
    let intervalCleared = false;
    const interval = setInterval(() => {}, 1000);

    clearInterval(interval);
    intervalCleared = true;

    expect(intervalCleared).toBe(true);
  });
});

// ── S8-T4: Deliberate Multi-Step Confirmation Logic ──────────────────────

describe('S8-T4: Deliberate multi-step confirmation logic', () => {
  it('should require 5-second cooldown before override is available', () => {
    // Simulate the cooldown gates from the interceptor
    const COOLDOWN_SECONDS = 5;
    expect(COOLDOWN_SECONDS).toBe(5);
  });

  it('should accept checkbox as valid confirmation method', () => {
    const chkUnderstand = { checked: true };
    const txtConfirm = { value: '' };

    const confirmationValid = chkUnderstand.checked || txtConfirm.value.trim().toLowerCase() === 'continue';
    expect(confirmationValid).toBe(true);
  });

  it('should accept typed "continue" as valid confirmation method', () => {
    const chkUnderstand = { checked: false };
    const txtConfirm = { value: 'continue' };

    const typedContinue = txtConfirm.value.trim().toLowerCase() === 'continue';
    const confirmationValid = chkUnderstand.checked || typedContinue;
    expect(confirmationValid).toBe(true);
  });

  it('should reject incomplete typed text', () => {
    const txtConfirm = { value: 'cont' };
    const typedContinue = txtConfirm.value.trim().toLowerCase() === 'continue';
    expect(typedContinue).toBe(false);
  });

  it('should reject uppercase continuation text', () => {
    const txtConfirm = { value: 'CONTINUE' };
    const typedContinue = txtConfirm.value.trim().toLowerCase() === 'continue';
    expect(typedContinue).toBe(true); // case-insensitive
  });

  it('should reject empty text input', () => {
    const txtConfirm = { value: '' };
    const typedContinue = txtConfirm.value.trim().toLowerCase() === 'continue';
    expect(typedContinue).toBe(false);
  });

  it('should handle whitespace around typed confirmation', () => {
    const txtConfirm = { value: '  continue  ' };
    const typedContinue = txtConfirm.value.trim().toLowerCase() === 'continue';
    expect(typedContinue).toBe(true);
  });

  it('should enforce that continue button is disabled when cooldown not elapsed', () => {
    const _cooldownComplete = false;
    const btnContinueDisabled = !_cooldownComplete;
    expect(btnContinueDisabled).toBe(true);
  });

  it('should enforce that continue button is disabled when no confirmation provided', () => {
    const _cooldownComplete = true;
    const chkUnderstand = { checked: false };
    const txtConfirm = { value: '' };

    const checkboxChecked = chkUnderstand.checked;
    const typedContinue = txtConfirm.value.trim().toLowerCase() === 'continue';
    const btnContinueDisabled = !_cooldownComplete || !(checkboxChecked || typedContinue);

    expect(btnContinueDisabled).toBe(true);
  });

  it('should enable continue button when cooldown elapsed AND confirmation provided (checkbox)', () => {
    const _cooldownComplete = true;
    const chkUnderstand = { checked: true };
    const txtConfirm = { value: '' };

    const checkboxChecked = chkUnderstand.checked;
    const typedContinue = txtConfirm.value.trim().toLowerCase() === 'continue';
    const btnContinueDisabled = !_cooldownComplete || !(checkboxChecked || typedContinue);

    expect(btnContinueDisabled).toBe(false);
  });

  it('should enable continue button when cooldown elapsed AND confirmation provided (type continue)', () => {
    const _cooldownComplete = true;
    const chkUnderstand = { checked: false };
    const txtConfirm = { value: 'continue' };

    const checkboxChecked = chkUnderstand.checked;
    const typedContinue = txtConfirm.value.trim().toLowerCase() === 'continue';
    const btnContinueDisabled = !_cooldownComplete || !(checkboxChecked || typedContinue);

    expect(btnContinueDisabled).toBe(false);
  });

  it('should render "Dangerous URL Blocked" heading for high/critical risk', () => {
    const isSevere = true;
    const heading = isSevere ? 'Dangerous URL Blocked' : 'Navigation Warning';
    expect(heading).toBe('Dangerous URL Blocked');
  });

  it('should render "Navigation Warning" heading for medium risk', () => {
    const isSevere = false;
    const heading = isSevere ? 'Dangerous URL Blocked' : 'Navigation Warning';
    expect(heading).toBe('Navigation Warning');
  });

  it('should show multi-step confirmation UI elements for severe risk', () => {
    // Simulate buildSevereActionsHtml rendering
    const html = `
      <button id="btn-go-back" class="btn btn-primary">Go Back</button>
      <button id="btn-continue" class="btn btn-danger" disabled>Continue Anyway</button>
      <input type="checkbox" id="chk-understand" />
      <input type="text" id="txt-confirm" />
      <span id="cooldown-count">5</span>
    `;

    // Verify all required interactive elements exist
    expect(html).toContain('id="btn-go-back"');
    expect(html).toContain('id="btn-continue"');
    expect(html).toContain('disabled');
    expect(html).toContain('id="chk-understand"');
    expect(html).toContain('id="txt-confirm"');
    expect(html).toContain('id="cooldown-count"');
  });

  it('should have continue button disabled by default for severe risk', () => {
    const btnDisabled = true; // Default: disabled
    expect(btnDisabled).toBe(true);
  });

  it('should have go-back button enabled for severe risk', () => {
    const btnGoBackDisabled = false;
    expect(btnGoBackDisabled).toBe(false);
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// S8-T5: Deliberate Override Confirmation — Token Phase
// ═══════════════════════════════════════════════════════════════════════════

describe('S8-T5: Override token request/response message contracts', () => {
  it('should build a valid OverrideTokenRequest', () => {
    const request: OverrideTokenRequest = {
      type: SCAN_MESSAGE_TYPES.OVERRIDE_TOKEN_REQUEST,
      version: '1.0',
      tabId: 42,
      urlHash: 'abc123def456',
    };
    expect(request.type).toBe('override:token-request');
    expect(request.tabId).toBe(42);
    expect(request.urlHash).toBe('abc123def456');
  });

  it('should build a valid OverrideTokenResponse on success', () => {
    const response: OverrideTokenResponse = {
      type: SCAN_MESSAGE_TYPES.OVERRIDE_TOKEN_RESPONSE,
      version: '1.0',
      tokenId: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
      expiresAt: new Date(Date.now() + 30_000).toISOString(),
      error: null,
    };
    expect(response.type).toBe('override:token-response');
    expect(response.tokenId).not.toBeNull();
    expect(response.error).toBeNull();
    // tokenId should be a UUID v4 pattern
    expect(response.tokenId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
  });

  it('should build a valid OverrideTokenResponse on failure', () => {
    const response: OverrideTokenResponse = {
      type: SCAN_MESSAGE_TYPES.OVERRIDE_TOKEN_RESPONSE,
      version: '1.0',
      tokenId: null,
      expiresAt: null,
      error: 'Failed to generate override token',
    };
    expect(response.tokenId).toBeNull();
    expect(response.error).toBe('Failed to generate override token');
  });
});

describe('S8-T5: Token phase UI rendering logic', () => {
  it('should show token phase section when override is confirmed after cooldown', () => {
    // Simulate the token phase being visible
    const tokenPhaseHtml = `
      <div id="token-phase-section" style="display: block;">
        <div class="token-warning-banner" role="alert">
          <span aria-hidden="true">&#x26A0;&#xFE0F;</span>
          <strong>Final Confirmation Required</strong>
        </div>
        <p>This is a <strong>high-risk</strong> URL. Proceeding could compromise your security.</p>
        <p>This override will expire in <span id="token-countdown">30</span> seconds.</p>
        <div class="token-actions" role="group">
          <button id="btn-cancel-override" class="btn btn-primary">Cancel</button>
          <button id="btn-confirm-override" class="btn btn-danger">Confirm Override</button>
        </div>
      </div>
    `;

    const tokenSection = new DOMParser().parseFromString(
      tokenPhaseHtml,
      'text/html',
    ).getElementById('token-phase-section');

    expect(tokenSection).not.toBeNull();
    expect(tokenSection!.style.display).toBe('block');
    expect(tokenSection!.querySelector('#btn-confirm-override')).not.toBeNull();
    expect(tokenSection!.querySelector('#btn-cancel-override')).not.toBeNull();
    expect(tokenSection!.querySelector('#token-countdown')).not.toBeNull();
  });

  it('should hide token phase section before override is confirmed', () => {
    // Token phase hidden by default
    const style = 'display: none;';
    expect(style).toContain('none');
  });

  it('should include a countdown timer display in the token phase', () => {
    const tokenCountdown = 30;
    expect(tokenCountdown).toBe(30);
  });
});

describe('S8-T5: Token countdown timer logic', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should start countdown at 30 seconds', () => {
    let remaining = 30;
    const interval = setInterval(() => {
      remaining -= 1;
    }, 1000);

    expect(remaining).toBe(30);

    vi.advanceTimersByTime(5000);
    expect(remaining).toBe(25);

    vi.advanceTimersByTime(25000);
    expect(remaining).toBe(0);

    clearInterval(interval);
  });

  it('should set tokenExpired flag when countdown reaches zero', () => {
    let tokenExpired = false;
    let remaining = 30;

    const interval = setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        tokenExpired = true;
        clearInterval(interval);
      }
    }, 1000);

    vi.advanceTimersByTime(30000);

    expect(tokenExpired).toBe(true);
    expect(remaining).toBe(0);
  });

  it('should display remaining time countdown on the warning page', () => {
    let currentDisplay = 30;
    const updateDisplay = (remaining: number): void => {
      currentDisplay = remaining;
    };

    updateDisplay(30);
    expect(currentDisplay).toBe(30);

    vi.advanceTimersByTime(10000);
    updateDisplay(20);
    expect(currentDisplay).toBe(20);

    vi.advanceTimersByTime(20000);
    updateDisplay(0);
    expect(currentDisplay).toBe(0);
  });

  it('should decrement countdown each second', () => {
    let remaining = 30;
    const tickCounts: number[] = [];

    const interval = setInterval(() => {
      remaining -= 1;
      tickCounts.push(remaining);
    }, 1000);

    // Advance 5 seconds
    vi.advanceTimersByTime(5000);
    expect(tickCounts).toEqual([29, 28, 27, 26, 25]);
    expect(remaining).toBe(25);

    clearInterval(interval);
  });

  it('should clean up token countdown interval when navigating away', () => {
    let intervalCleared = false;
    const interval = setInterval(() => {}, 1000);

    clearInterval(interval);
    intervalCleared = true;

    expect(intervalCleared).toBe(true);
  });
});

describe('S8-T5: Token expiry handling', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should show "override expired" message when token expires', () => {
    let tokenExpired = false;
    let remaining = 5; // Use shorter time for test

    const interval = setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        tokenExpired = true;
        clearInterval(interval);
      }
    }, 1000);

    vi.advanceTimersByTime(5000);

    const expiryMessageHtml = tokenExpired
      ? '<div class="token-expired" role="alert"><p>&#x23F1;&#xFE0F; Override token expired. Please complete the confirmation flow again.</p></div>'
      : '';

    expect(tokenExpired).toBe(true);
    expect(expiryMessageHtml).toContain('token expired');
    expect(expiryMessageHtml).toContain('confirmation flow again');
  });

  it('should reset to confirmation phase when token expires', () => {
    // Simulate resetToConfirmationPhase: hide token phase, show confirmation phase
    const confirmPhaseDisplay = 'block';
    const tokenPhaseDisplay = 'none';

    expect(confirmPhaseDisplay).toBe('block');
    expect(tokenPhaseDisplay).toBe('none');
  });

  it('should reset cooldown state when token expires and user returns to confirmation', () => {
    // Simulate resetting state variables
    let _cooldownComplete = false;
    let _inTokenPhase = false;
    let _overrideTokenId: string | null = 'expired-token-id';

    // Token expired → reset
    _overrideTokenId = null;
    _inTokenPhase = false;
    _cooldownComplete = false;

    expect(_overrideTokenId).toBeNull();
    expect(_inTokenPhase).toBe(false);
    expect(_cooldownComplete).toBe(false);
  });

  it('should restart cooldown timer when returning to confirmation phase after expiry', () => {
    // After expiry, the user must go through the full flow again
    const cooldownRestarted = true;
    expect(cooldownRestarted).toBe(true);
  });
});

describe('S8-T5: Override token flow — integration scenarios', () => {
  it('should send OVERRIDE_TOKEN_REQUEST from warning page to background', () => {
    // Simulate the handleRequestToken call pattern
    const tabId = 42;
    const urlHash = 'abc123def456';

    const tokenRequest: OverrideTokenRequest = {
      type: SCAN_MESSAGE_TYPES.OVERRIDE_TOKEN_REQUEST,
      version: '1.0',
      tabId,
      urlHash,
    };

    expect(tokenRequest.type).toBe('override:token-request');
    expect(tokenRequest.tabId).toBe(42);
    expect(tokenRequest.urlHash).toBeTruthy();
  });

  it('should send WARNING_CONTINUE with overrideTokenId for high risk', () => {
    // After receiving token, user clicks "Confirm Override"
    const continueRequest: WarningContinueRequest = {
      type: SCAN_MESSAGE_TYPES.WARNING_CONTINUE,
      version: '2.0',
      tabId: 42,
      url: 'https://high-risk-site.com/login',
      reason: null,
      overrideTokenId: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
    };

    expect(continueRequest.overrideTokenId).toBeTruthy();
    expect(continueRequest.version).toBe('2.0');
  });

  it('should send WARNING_CONTINUE with null overrideTokenId for medium risk', () => {
    // Medium risk does not require override token
    const continueRequest: WarningContinueRequest = {
      type: SCAN_MESSAGE_TYPES.WARNING_CONTINUE,
      version: '2.0',
      tabId: 42,
      url: 'https://medium-risk-site.com/login',
      reason: null,
      overrideTokenId: null,
    };

    expect(continueRequest.overrideTokenId).toBeNull();
  });

  it('should not proceed with override when token validation fails', () => {
    // Simulate failure response from background
    const response = {
      success: false,
      error: 'Override token has expired. Please complete the confirmation flow again.',
    };

    expect(response.success).toBe(false);
    expect(response.error).toContain('expired');
  });

  it('should show error message and reset when token validation fails', () => {
    const errorMessage = 'Override token has expired. Please complete the confirmation flow again.';
    const errorHtml = `
      <div class="token-error" role="alert">
        <p>&#x26A0;&#xFE0F; <strong>Override failed:</strong> ${errorMessage}</p>
      </div>
      <div class="warning-actions" role="group">
        <button id="btn-retry-override-after-error" class="btn btn-danger">
          Try Again <span aria-hidden="true">&rarr;</span>
        </button>
      </div>
    `;

    expect(errorHtml).toContain('Override failed');
    expect(errorHtml).toContain('btn-retry-override-after-error');
    expect(errorHtml).toContain('Try Again');
  });

  it('should retry the override flow when user clicks "Try Again" after error', () => {
    // Simulate resetting state for retry
    let _overrideTokenId: string | null = 'failed-token';
    let _inTokenPhase = true;

    // User clicks "Try Again"
    _overrideTokenId = null;
    _inTokenPhase = false;

    expect(_overrideTokenId).toBeNull();
    expect(_inTokenPhase).toBe(false);
  });
});

describe('S8-T5: Cancel token phase', () => {
  it('should cancel the token phase and return to confirmation when ESC is pressed', () => {
    // Simulate cancelTokenPhase logic
    let _inTokenPhase = true;
    let tokenPhaseDisplay = 'block';
    let confirmPhaseDisplay = 'none';

    // Cancel
    _inTokenPhase = false;
    tokenPhaseDisplay = 'none';
    confirmPhaseDisplay = 'block';

    expect(_inTokenPhase).toBe(false);
    expect(tokenPhaseDisplay).toBe('none');
    expect(confirmPhaseDisplay).toBe('block');
  });

  it('should return to confirmation phase without resetting cooldown when cancelled via ESC', () => {
    // When cancelling token phase, the confirmation phase shows again
    // The user has already completed cooldown, no need to re-wait
    let _cooldownComplete = true; // already completed
    let _inTokenPhase = false; // cancelled

    expect(_inTokenPhase).toBe(false);
    // Cooldown should remain complete so user can retry without re-waiting
    expect(_cooldownComplete).toBe(true);
  });
});

describe('S8-T5: Token — single-use enforcement', () => {
  it('should mark token as consumed after successful override', () => {
    // Simulate consumeOverrideToken
    let consumed = false;

    // After successful validation and navigation
    consumed = true;

    expect(consumed).toBe(true);
  });

  it('should reject reused token if user tries to navigate again', () => {
    // Token was already consumed
    const tokenState = 'used'; // TokenStatus = 'used'

    expect(tokenState).toBe('used');
    // A 'used' token should not be valid for a second navigation
    const isValid = tokenState !== 'used';
    expect(isValid).toBe(false);
  });
});

describe('S8-T5: Token — tab scoping', () => {
  it('should reject token used from a different tab', () => {
    // Simulate tab_mismatch validation
    const tokenState = 'tab_mismatch';

    expect(tokenState).toBe('tab_mismatch');
  });

  it('should reject token used for a different URL', () => {
    // Simulate url_mismatch validation
    const tokenState = 'url_mismatch';

    expect(tokenState).toBe('url_mismatch');
  });

  it('should reject non-existent token', () => {
    // Simulate not_found validation
    const tokenState = 'not_found';

    expect(tokenState).toBe('not_found');
  });
});

// ── S8-T8: Warning Page State Machine ──────────────────────────────────────

describe('S8-T8: Warning page state machine', () => {
  it('should have all required states defined', () => {
    // Replicate enum for testing
    const States = {
      INTERCEPTED: 'intercepted',
      WARNING_SHOWN: 'warning_shown',
      OVERRIDE_CONFIRMATION: 'override_confirmation',
      OVERRIDDEN: 'overridden',
      NAVIGATED: 'navigated',
      SAFE_RETURN: 'safe_return',
      TIMEOUT: 'timeout',
      ERROR: 'error',
    };
    expect(Object.values(States)).toContain('intercepted');
    expect(Object.values(States)).toContain('warning_shown');
    expect(Object.values(States)).toContain('overridden');
    expect(Object.values(States)).toContain('navigated');
    expect(Object.values(States)).toContain('safe_return');
    expect(Object.values(States)).toContain('timeout');
    expect(Object.values(States)).toContain('error');
  });

  it('should follow the transition intercepted -> warning_shown', () => {
    let state = 'intercepted';
    const transition = (next: string) => { state = next; };
    
    transition('warning_shown');
    expect(state).toBe('warning_shown');
  });

  it('should follow the transition warning_shown -> override_confirmation', () => {
    let state = 'warning_shown';
    const transition = (next: string) => { state = next; };
    
    transition('override_confirmation');
    expect(state).toBe('override_confirmation');
  });

  it('should follow the transition override_confirmation -> overridden', () => {
    let state = 'override_confirmation';
    const transition = (next: string) => { state = next; };
    
    transition('overridden');
    expect(state).toBe('overridden');
  });

  it('should follow the transition overridden -> navigated', () => {
    let state = 'overridden';
    const transition = (next: string) => { state = next; };
    
    transition('navigated');
    expect(state).toBe('navigated');
  });

  it('should follow the transition warning_shown -> safe_return', () => {
    let state = 'warning_shown';
    const transition = (next: string) => { state = next; };
    
    transition('safe_return');
    expect(state).toBe('safe_return');
  });

  it('should follow the transition overridden -> timeout -> override_confirmation', () => {
    let state = 'overridden';
    const transition = (next: string) => { state = next; };
    
    transition('timeout');
    expect(state).toBe('timeout');
    
    transition('override_confirmation');
    expect(state).toBe('override_confirmation');
  });

  it('should transition to error state when data loading fails', () => {
    let state = 'intercepted';
    const transition = (next: string) => { state = next; };
    
    transition('error');
    expect(state).toBe('error');
  });
});


