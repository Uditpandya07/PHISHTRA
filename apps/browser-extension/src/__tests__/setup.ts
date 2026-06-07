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
    sendMessage: vi.fn(() => Promise.resolve({})),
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
    onChanged: {
      addListener: vi.fn(),
      removeListener: vi.fn(),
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
    setTitle: vi.fn(),
    openPopup: vi.fn(),
    onClicked: {
      addListener: vi.fn(),
      removeListener: vi.fn(),
    },
  },

  downloads: {
    onCreated: {
      addListener: vi.fn(),
      removeListener: vi.fn(),
    },
    cancel: vi.fn(() => Promise.resolve()),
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
  alarms: {
    create: vi.fn(),
    get: vi.fn((_name: string, callback?: (alarm: chrome.alarms.Alarm | null) => void) => {
      if (callback) callback(null);
    }),
    clear: vi.fn(() => Promise.resolve(true)),
    clearAll: vi.fn(() => Promise.resolve(true)),
    onAlarm: {
      addListener: vi.fn(),
      removeListener: vi.fn(),
    },
  },
  notifications: {
    create: vi.fn(),
    clear: vi.fn(() => Promise.resolve(true)),
    getAll: vi.fn(() => Promise.resolve([])),
    onButtonClicked: {
      addListener: vi.fn(),
      removeListener: vi.fn(),
    },
    onClicked: {
      addListener: vi.fn(),
      removeListener: vi.fn(),
    },
    onClosed: {
      addListener: vi.fn(),
      removeListener: vi.fn(),
    },
  },
});


// ── WASM Mock ─────────────────────────────────────────────────────────────
// NOTE: The 'wasm-glue' mock is NOT defined globally in setup.ts.
// Each test file that needs it defines its own vi.mock('wasm-glue') call.
// This avoids vitest's "Cannot mock a module multiple times" restriction,
// since only one vi.mock per module can exist across all files in a run.
// The resolve.alias in vitest.config.ts ensures the bare specifier resolves.


// ── Fetch Stub ──────────────────────────────────────────────────────────────

(globalThis as any).fetch = vi.fn(async () => {
  return Promise.resolve({
    arrayBuffer: async () => new ArrayBuffer(0),
    json: async () => ({}),
    text: async () => '',
    ok: true,
  });
});


vi.stubGlobal('LICENSING_SERVICE_URL_BUILD', 'http://localhost:8080');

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
