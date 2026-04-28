/**
 * Global test setup for PhishGuard Browser Extension tests.
 *
 * Provides Chrome API stubs and global mocks for the test environment.
 * WASM detection core tests use these stubs to simulate the extension
 * runtime environment without loading a real browser.
 *
 * S7-T3: Load WASM detection core — Test infrastructure.
 *
 * # Mocking Philosophy
 *
 * - Only mock what you own: We stub `chrome.runtime.*`, `chrome.storage.*`,
 *   `chrome.tabs.*` and a few other extension-specific APIs.
 * - WASM execution is NOT mocked: The unit tests validate the loading
 *   logic, status transitions, error handling, and graceful degradation.
 * - WASM loading methods (dynamic import via `chrome.runtime.getURL`) ARE
 *   stubbed since there is no real WASM binary in the unit test environment.
 */

import { vi } from 'vitest';

// ── Chrome Runtime API Stubs ──────────────────────────────────────────────

const mockId = 'mock-extension-id-phishguard-test';

vi.stubGlobal('chrome', {
  runtime: {
    id: mockId,
    getURL: vi.fn((path: string) => `chrome-extension://${mockId}/${path}`),
    onMessage: {
      addListener: vi.fn(),
      removeListener: vi.fn(),
    },
    onInstalled: {
      addListener: vi.fn(),
      removeListener: vi.fn(),
    },
    onStartup: {
      addListener: vi.fn(),
      removeListener: vi.fn(),
    },
  },
  storage: {
    local: {
      get: vi.fn(() => Promise.resolve({})),
      set: vi.fn(() => Promise.resolve()),
      remove: vi.fn(() => Promise.resolve()),
      clear: vi.fn(() => Promise.resolve()),
    },
    sync: {
      get: vi.fn(() => Promise.resolve({})),
      set: vi.fn(() => Promise.resolve()),
      remove: vi.fn(() => Promise.resolve()),
      clear: vi.fn(() => Promise.resolve()),
    },
  },
  tabs: {
    query: vi.fn(() => Promise.resolve([])),
    get: vi.fn(() => Promise.resolve({ id: 1, url: 'about:blank' })),
    sendMessage: vi.fn(() => Promise.resolve({})),
    create: vi.fn(() => Promise.resolve({ id: 1 })),
    update: vi.fn(() => Promise.resolve({ id: 1 })),
    goBack: vi.fn(() => Promise.resolve()),
    remove: vi.fn(() => Promise.resolve()),
    onUpdated: {
      addListener: vi.fn(),
      removeListener: vi.fn(),
    },
    onActivated: {
      addListener: vi.fn(),
      removeListener: vi.fn(),
    },
  },
  webNavigation: {
    onBeforeNavigate: {
      addListener: vi.fn(),
      removeListener: vi.fn(),
    },
    onCommitted: {
      addListener: vi.fn(),
      removeListener: vi.fn(),
    },
  },
  declarativeNetRequest: {
    updateDynamicRules: vi.fn(() => Promise.resolve()),
    getDynamicRules: vi.fn(() => Promise.resolve([])),
  },
  action: {
    setBadgeText: vi.fn(),
    setBadgeBackgroundColor: vi.fn(),
    setIcon: vi.fn(),
    onClicked: {
      addListener: vi.fn(),
      removeListener: vi.fn(),
    },
  },
  contextMenus: {
    create: vi.fn(() => 1),
    removeAll: vi.fn(() => Promise.resolve()),
    onClicked: {
      addListener: vi.fn(),
      removeListener: vi.fn(),
    },
  },
  permissions: {
    contains: vi.fn(() => Promise.resolve(true)),
    request: vi.fn(() => Promise.resolve(true)),
    remove: vi.fn(() => Promise.resolve(true)),
  },
});

// ── WASM Dynamic Import Stub ──────────────────────────────────────────────

/**
 * Stub for the wasm-bindgen JS glue module.
 *
 * In production, the WASM glue module is dynamically imported via
 * `import(chrome.runtime.getURL('wasm/pg_core.js'))`. In unit tests, we
 * mock this import to return a fake WASM module that simulates the
 * real API contract without loading actual WASM.
 */
vi.mock('chrome-extension://mock-extension-id-phishguard-test/wasm/pg_core.js', () => ({
  default: vi.fn(async () => {
    // Simulate wasm-bindgen init — resolves successfully
    return Promise.resolve();
  }),
  init_panic_hook: vi.fn(),
  init_scanner: vi.fn(() => {
    // Return undefined (success) — wasm-bindgen convention
    return undefined;
  }),
  scan_url: vi.fn((_input: string, _context: number): string => {
    // Return a mock scan result as JSON
    return JSON.stringify({
      decision: {
        input_url: 'https://example.com/test',
        normalized_host: 'example.com',
        registrable_domain: 'example.com',
        risk_level: 'Safe',
        numeric_score: 0.02,
        action: 'Allow',
        reasons: [],
        matched_signals: [],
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
      rule_match_count: 0,
      scan_duration_ms: 2,
    });
  }),
  pg_version: vi.fn(() => '0.1.0-test'),
}));

// ── Performance API ───────────────────────────────────────────────────────

if (typeof performance === 'undefined') {
  vi.stubGlobal('performance', {
    now: vi.fn(() => Date.now()),
  });
}

// ── Console Suppression ───────────────────────────────────────────────────
// Uncomment the following lines to suppress console output during tests:
// vi.spyOn(console, 'log').mockImplementation(() => {});
// vi.spyOn(console, 'warn').mockImplementation(() => {});
// vi.spyOn(console, 'error').mockImplementation(() => {});
