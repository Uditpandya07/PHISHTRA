import { describe, it, expect, beforeEach, vi } from 'vitest';
import { PACK_STORAGE_KEYS } from '../packs/pack-types';

const storageBacking = new Map<string, unknown>();
let inMemoryFloors: Record<string, string> = {};
let activePackRef: { id: string; version: string } = { id: 'sample-rules', version: '2.0.0' };

function parseSemver(v: string): [number, number, number] {
  const parts = v.split('.').map((n) => parseInt(n, 10) || 0);
  return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0];
}
function isOlder(a: string, b: string): boolean {
  const [a1, a2, a3] = parseSemver(a);
  const [b1, b2, b3] = parseSemver(b);
  if (a1 !== b1) return a1 < b1;
  if (a2 !== b2) return a2 < b2;
  return a3 < b3;
}

vi.mock('../shared/license-client', () => ({
  LicenseState: { Unlicensed: 'unlicensed', TrialActive: 'trial_active', Licensed: 'licensed', Expired: 'expired', TrialExpired: 'trial_expired', canScan: () => true },
  checkScanAllowed: vi.fn().mockResolvedValue({ canScan: true, state: 'licensed', result: { state: 'licensed', days_remaining: 30, product_tier: 'pro', message: 'OK' } }),
}));

vi.mock('../packs/index', () => ({
  PACK_STORAGE_KEYS: { PACK_VERSION_FLOORS: 'packs:version_floors' },
  BUNDLED_PACK_PUBLIC_KEY_HEX: '00'.repeat(32),
  loadBundledPacks: vi.fn(async () => ({
    loaded: true,
    activePackCount: 1,
    activePacks: [{ pack_id: activePackRef.id, version: activePackRef.version }],
    error: null,
    lastLoadAttempt: new Date().toISOString(),
  })),
  getPackById: vi.fn(async () => ({
    pack_id: activePackRef.id,
    version: activePackRef.version,
    manifest: { pack_type: 'RulePack', signature: 'aa'.repeat(64), compatibility: {} },
    raw_data: JSON.stringify({ pack_id: activePackRef.id, version: activePackRef.version }),
    verified: true,
  })),
}));

vi.mock('../wasm/index', () => ({
  isWasmReady: () => true,
  initWasm: vi.fn().mockResolvedValue(undefined),
  scanUrl: vi.fn(async (url: string) => ({
    ok: true,
    result: {
      decision: {
        risk_level: 'Safe',
        numeric_score: 0.01,
        normalized_host: new URL(url).hostname,
        matched_signals: [],
        reasons: [],
        explanation: 'ok',
        recommended_action: 'Allow',
      },
      scan_duration_ms: 1,
    },
  })),
  batchScanUrl: vi.fn(),
  getDegradationMessage: vi.fn(() => null),
  loadPackWasm: vi.fn(),
  loadRulesJsonWasm: vi.fn(),
  setUserRulesWasm: vi.fn(() => ({ applied: 0, skipped: [] })),
  seedPackVersionsWasm: vi.fn((json: string) => {
    const parsed = JSON.parse(json) as Record<string, string>;
    inMemoryFloors = { ...inMemoryFloors, ...parsed };
    return Object.keys(parsed).length;
  }),
  getPackVersionsWasm: vi.fn(() => JSON.stringify(inMemoryFloors)),
  applySignedPackWasm: vi.fn((bytes: Uint8Array) => {
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as { pack_id: string; version: string };
    const floor = inMemoryFloors[parsed.pack_id];
    if (floor && isOlder(parsed.version, floor)) {
      throw new Error(`rollback rejected for pack '${parsed.pack_id}': ${parsed.version} < active ${floor}`);
    }
    inMemoryFloors[parsed.pack_id] = parsed.version;
    return true;
  }),
}));

import { ScannerService } from '../scanner/ScannerService';
import { applySignedPackWasm, seedPackVersionsWasm } from '../wasm/index';

describe('Signed pack rollback protection persistence across worker restarts', () => {
  beforeEach(() => {
    storageBacking.clear();
    inMemoryFloors = {};
    ScannerService.resetInstance();
    vi.clearAllMocks();

    vi.stubGlobal('chrome', {
      runtime: { getURL: (p: string) => `chrome-extension://test/${p}` },
      storage: {
        local: {
          get: vi.fn(async (key: string) => ({ [key]: storageBacking.get(key) })),
          set: vi.fn(async (obj: Record<string, unknown>) => {
            for (const [k, v] of Object.entries(obj)) storageBacking.set(k, v);
          }),
        },
        sync: { get: vi.fn(async () => ({})), set: vi.fn(async () => {}) },
      },
      tabs: { onUpdated: { addListener: vi.fn() }, onActivated: { addListener: vi.fn() } },
    });
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404 })));
  });

  it('persists v2.0.0 floor in chrome.storage.local and rejects replayed v1.0.0 after worker restart', async () => {
    // 1. Worker session #1: apply v2.0.0 on first scan
    activePackRef = { id: 'sample-rules', version: '2.0.0' };
    const sw1 = ScannerService.getInstance();
    await sw1.initialize();
    await sw1.scanUrl('https://example.com/', 0, 1);

    expect(storageBacking.get(PACK_STORAGE_KEYS.PACK_VERSION_FLOORS)).toEqual({
      'sample-rules': '2.0.0',
    });

    // 2. Simulate full worker restart (in-memory WASM & ScannerService wiped)
    inMemoryFloors = {};
    ScannerService.resetInstance();
    activePackRef = { id: 'sample-rules', version: '1.0.0' };

    const sw2 = ScannerService.getInstance();
    await sw2.initialize();
    await sw2.scanUrl('https://example.com/', 0, 2);

    expect(seedPackVersionsWasm).toHaveBeenCalledWith(JSON.stringify({ 'sample-rules': '2.0.0' }));
    expect(applySignedPackWasm).toHaveBeenCalled();
    // Direct replay after init is also rejected
    expect(() =>
      applySignedPackWasm(new TextEncoder().encode(JSON.stringify({ pack_id: 'sample-rules', version: '1.0.0' })), '00'.repeat(32)),
    ).toThrow(/rollback rejected/);
  });
});
