import { describe, it, expect, vi, beforeEach } from 'vitest';

const { applySignedPackMock, loadPackMock, loadRulesJsonMock } = vi.hoisted(() => ({
  applySignedPackMock: vi.fn(),
  loadPackMock: vi.fn(),
  loadRulesJsonMock: vi.fn(),
}));

vi.mock('../shared/license-client', () => ({
  checkScanAllowed: vi.fn(async () => ({ canScan: true, state: 'trial_active' })),
  getLicenseState: vi.fn(async () => ({ state: 'trial_active', days_remaining: 30 })),
}));

vi.mock('../background/native-bridge', () => ({
  scanUrlNative: vi.fn(async () => null),
  syncRulesNative: vi.fn(async () => {}),
}));

vi.mock('../packs/index', () => ({
  PACK_STORAGE_KEYS: { PACK_VERSION_FLOORS: 'packs:version_floors' },
  BUNDLED_PACK_PUBLIC_KEY_HEX: '40d30dc96bd9314a84031d22ae7b06aa6757494f1eb8b66759e1d222c224a1fc',
  loadBundledPacks: vi.fn(async () => ({
    activePackCount: 1,
    activePacks: [{ pack_id: 'signed-pack' }],
  })),
  getPackById: vi.fn(async () => ({
    pack_id: 'signed-pack',
    manifest: { signature: 'bad-sig' },
    raw_data: '{"manifest":{"signature":"bad-sig"},"rules":[]}',
  })),
}));

vi.mock('../wasm/index', () => ({
  initWasm: vi.fn(async () => true),
  scanUrl: vi.fn(async () => ({ ok: true, result: { decision: { risk_level: 'Safe', numeric_score: 0, reasons: [], matched_signals: [] }, normalized_url: { normalized_host: 'example.com' }, rule_match_count: 0, scan_duration_ms: 1 } })),
  batchScanUrl: vi.fn(),
  isWasmReady: vi.fn(() => true),
  getDegradationMessage: vi.fn(() => null),
  loadPackWasm: loadPackMock,
  loadRulesJsonWasm: loadRulesJsonMock,
  applySignedPackWasm: applySignedPackMock,
  seedPackVersionsWasm: vi.fn(() => 0),
  getPackVersionsWasm: vi.fn(() => '{}'),
  setUserRulesWasm: vi.fn(() => ({ applied: 0, skipped: [] })),
}));

import { ScannerService } from '../scanner/ScannerService';

describe('Phase 3E: signed pack verification fail-closed', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('does NOT fall back to unsigned loadPackWasm when applySignedPackWasm fails signature verification', async () => {
    applySignedPackMock.mockImplementationOnce(() => {
      throw new Error('SignatureInvalid: signature verification failed');
    });

    const svc = ScannerService.getInstance();
    (svc as any)._packsLoaded = false;

    await svc.scanUrl('https://example.com/', 'link_click' as any, 1);

    expect(applySignedPackMock).toHaveBeenCalledTimes(1);
    expect(loadPackMock).not.toHaveBeenCalled();
  });
});
