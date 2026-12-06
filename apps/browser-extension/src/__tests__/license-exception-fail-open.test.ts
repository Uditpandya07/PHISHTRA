import { describe, it, expect, beforeEach, vi } from 'vitest';

const mockCheckScanAllowed = vi.fn();

vi.mock('../shared/license-client', () => ({
  LicenseState: {
    Unlicensed: 'unlicensed',
    TrialActive: 'trial_active',
    TrialExpired: 'trial_expired',
    Licensed: 'licensed',
    Expired: 'expired',
    Invalid: 'invalid',
    canScan: (s: string) => s === 'trial_active' || s === 'licensed',
  },
  checkScanAllowed: (...args: unknown[]) => mockCheckScanAllowed(...args),
  validateLicense: vi.fn(),
  checkTrialState: vi.fn(),
  activateLicense: vi.fn(),
  LICENSE_MESSAGE_TYPES: {},
}));

vi.mock('../wasm/wasm-loader', () => ({
  isWasmReady: () => true,
  initWasm: vi.fn().mockResolvedValue(undefined),
  scanUrl: vi.fn(async (url: string) => ({
    ok: true,
    result: {
      decision: {
        risk_level: url.includes('phish') ? 'High' : 'Safe',
        numeric_score: url.includes('phish') ? 0.92 : 0.05,
        normalized_host: new URL(url).hostname,
        matched_signals: [],
        reasons: [],
        explanation: 'mocked',
        recommended_action: url.includes('phish') ? 'Block' : 'Allow',
      },
      scan_duration_ms: 1,
    },
  })),
  loadRulesJsonWasm: vi.fn(),
  applySignedPackWasm: vi.fn(),
  setUserRulesWasm: vi.fn(() => ({ applied: 0, skipped: [] })),
}));

import { ScannerService } from '../scanner/ScannerService';
import { NavigationInterceptor } from '../background/navigation-interceptor';

describe('License check exception fail-open safety', () => {
  beforeEach(() => {
    ScannerService.resetInstance();
    NavigationInterceptor.resetInstance();
    vi.clearAllMocks();
  });

  it('ScannerService.scanUrl defaults to scanning ON when checkScanAllowed throws with no prior state', async () => {
    mockCheckScanAllowed.mockRejectedValueOnce(new Error('storage failure'));

    const scanner = ScannerService.getInstance();
    const outcome = await scanner.scanUrl('https://phish-login.example.com/', 0, 1);

    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.result.decision.risk_level).toBe('High');
    }
  });

  it('ScannerService.scanUrl preserves last known state (false) when checkScanAllowed throws', async () => {
    mockCheckScanAllowed.mockResolvedValueOnce({
      canScan: false,
      state: 'expired',
      result: { state: 'expired', days_remaining: 0, product_tier: null, message: 'Expired' },
    });

    const scanner = ScannerService.getInstance();
    const first = await scanner.scanUrl('https://phish-login.example.com/', 0, 1);
    expect(first.ok).toBe(false);

    mockCheckScanAllowed.mockRejectedValueOnce(new Error('transient error'));
    const second = await scanner.scanUrl('https://phish-other.example.com/', 0, 2);
    expect(second.ok).toBe(false);
  });

  it('NavigationInterceptor.decideNavigation still blocks phishing URL when checkScanAllowed throws', async () => {
    mockCheckScanAllowed.mockRejectedValue(new Error('license client threw'));

    const interceptor = NavigationInterceptor.getInstance();
    const decision = await interceptor.decideNavigation('https://phish-login.example.com/', 42);

    expect(decision.shouldProceed).toBe(false);
    expect(decision.riskLevel).toBe('High');
    expect(decision.wasmAvailable).toBe(true);
  });
});
