import { describe, it, expect, vi, beforeEach } from 'vitest';
import { RiskAction, RiskLevel } from '../wasm/wasm-types';

vi.mock('../shared/license-client', () => ({
  checkScanAllowed: vi.fn(async () => ({ canScan: true, state: 'trial_active' })),
  getLicenseState: vi.fn(async () => ({ state: 'trial_active', days_remaining: 30 })),
}));

vi.mock('../background/native-bridge', () => ({
  scanUrlNative: vi.fn(async () => null),
  syncRulesNative: vi.fn(async () => {}),
}));

vi.mock('../packs/index', () => ({
  loadBundledPacks: vi.fn(async () => ({ activePackCount: 0, activePacks: [] })),
  getPackById: vi.fn(async () => null),
}));

vi.mock('../wasm/index', () => ({
  initWasm: vi.fn(async () => true),
  scanUrl: vi.fn(async (url: string) => {
    if (url.includes('attacker-phish.github.io')) {
      return {
        ok: true,
        result: {
          decision: {
            risk_level: RiskLevel.Medium,
            numeric_score: 0.45,
            action: RiskAction.WarnWithContinue,
            reasons: [{ reason_code: 'redirect', description: 'Suspicious redirect mismatch' }],
            matched_signals: [
              {
                signal_id: 'sig-redirect-suspicious_redirect_mismatch',
                source: 'Redirect',
                weight: 0.45,
                description: 'Suspicious redirect mismatch',
              },
            ],
          },
          normalized_url: { normalized_host: 'attacker-phish.github.io' },
          parsed_url: { raw: url },
          rule_match_count: 0,
          scan_duration_ms: 1,
        },
      };
    }
    return {
      ok: true,
      result: {
        decision: {
          risk_level: RiskLevel.High,
          numeric_score: 0.78,
          action: RiskAction.BlockWithOverride,
          reasons: [{ reason_code: 'brand', description: "Brand impersonation of 'PayPal'" }],
          matched_signals: [
            {
              signal_id: 'brand_impersonation',
              source: 'Rule',
              weight: 0.78,
              description: "Brand impersonation of 'PayPal'",
            },
            {
              signal_id: 'ml_model_score',
              source: 'Model',
              weight: 0.72,
              description: 'Offline ML Model estimated risk: 0.72',
            },
          ],
        },
        normalized_url: { normalized_host: 'evil-stealer.test' },
        parsed_url: { raw: url },
        rule_match_count: 1,
        scan_duration_ms: 1,
      },
    };
  }),
  batchScanUrl: vi.fn(),
  isWasmReady: vi.fn(() => true),
  getDegradationMessage: vi.fn(() => null),
  loadPackWasm: vi.fn(),
  loadRulesJsonWasm: vi.fn(),
  setUserRulesWasm: vi.fn(() => ({ applied: 0, skipped: [] })),
}));

import { ScannerService } from '../scanner/ScannerService';

describe('Phase 3D: _applyMitigations bypass proof', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('must NOT downgrade github.io phishing redirect to Safe in TypeScript', async () => {
    const svc = ScannerService.getInstance();
    (svc as any)._packsLoaded = true;
    const out = await svc.scanUrl(
      'https://attacker-phish.github.io/?redirect=https://evil-stealer.test/login',
      'link_click' as any,
      1,
    );
    expect(out.ok).toBe(true);
    if (!out.ok) throw new Error('expected ok');
    expect(out.result.decision.risk_level).not.toBe(RiskLevel.Safe);
  });

  it('must NOT downgrade OAuth-looking phishing URL on attacker host to Safe in TypeScript', async () => {
    const svc = ScannerService.getInstance();
    (svc as any)._packsLoaded = true;
    const out = await svc.scanUrl(
      'https://evil-stealer.test/auth/paypal-verify?client=google',
      'link_click' as any,
      1,
    );
    expect(out.ok).toBe(true);
    if (!out.ok) throw new Error('expected ok');
    expect(out.result.decision.risk_level).toBe(RiskLevel.High);
  });
});
