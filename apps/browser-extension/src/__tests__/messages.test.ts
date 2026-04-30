/**
 * Unit tests for extension message contracts.
 *
 * S7-T3: Load WASM detection core — Message types for scan requests/responses.
 *
 * Validates:
 * - Message type constants are correctly defined
 * - Scan URL request/response shapes
 * - WASM status request/response shapes
 * - Navigation check message shapes
 * - Scanner unavailable messages
 * - Message type versioning
 */
import { describe, it, expect } from 'vitest';
import { RiskLevel, RiskAction, WasmModuleStatus } from '../wasm/wasm-types';
import {
  SCAN_MESSAGE_TYPES,
  MESSAGE_TYPE_VERSIONS,
} from '../shared/messages';
import type {
  ScanUrlRequest,
  ScanUrlResponse,
  WasmStatusRequest,
  WasmStatusResponse,
  ScannerUnavailableMessage,
  NavigationCheckRequest,
  NavigationCheckResponse,
} from '../shared/messages';

describe('SCAN_MESSAGE_TYPES', () => {
  it('defines all required message types', () => {
    expect(SCAN_MESSAGE_TYPES.SCAN_URL).toBe('scan:url');
    expect(SCAN_MESSAGE_TYPES.SCAN_URL_RESULT).toBe('scan:url-result');
    expect(SCAN_MESSAGE_TYPES.WASM_STATUS).toBe('wasm:status');
    expect(SCAN_MESSAGE_TYPES.WASM_STATUS_RESULT).toBe('wasm:status-result');
    expect(SCAN_MESSAGE_TYPES.SCANNER_UNAVAILABLE).toBe('scan:unavailable');
    expect(SCAN_MESSAGE_TYPES.NAVIGATION_CHECK).toBe('nav:check');
    expect(SCAN_MESSAGE_TYPES.NAVIGATION_CHECK_RESULT).toBe('nav:check-result');
  });

  it('has the correct count of message types', () => {
    const types = Object.keys(SCAN_MESSAGE_TYPES);
    // 7 (S7-T3 scan/WASM/navigation) + 4 (S7-T4 pack) + 8 (S7-T5 config/history)
    // + 2 (S7-T6 tab ID) + 6 (S7-T7 warning page) + 2 (S8-T5 override token)
    // + 10 (S9-T3 user rules) + 4 (S9-T6 pack import) + 2 (S11-T3 Link Shield)
    // + 2 (S13 batch scan) + 2 (S11-T3 Link Shield result single) = 49
    // Count = 7+4+8+2+6+2+10+4+2+2+2 = 49
    expect(types).toHaveLength(49);
  });

  it('has exactly 49 entries', () => {
    const entries = Object.keys(MESSAGE_TYPE_VERSIONS);
    // 49 values in SCAN_MESSAGE_TYPES → 49 version entries
    // (S13 added SCAN_BATCH + SCAN_BATCH_RESULT = +2)
    expect(entries).toHaveLength(49);
  });

});

describe('MESSAGE_TYPE_VERSIONS', () => {
  it('has version entries for all message types', () => {
    const messageTypes = Object.values(SCAN_MESSAGE_TYPES);
    for (const type of messageTypes) {
      // WARNING_CONTINUE is v2.0; all others are v1.0
      const expected = type === SCAN_MESSAGE_TYPES.WARNING_CONTINUE ? '2.0' : '1.0';
      expect(MESSAGE_TYPE_VERSIONS[type]).toBe(expected);
    }
  });

  it('has exactly 49 entries', () => {
    const entries = Object.keys(MESSAGE_TYPE_VERSIONS);
    // 49 values in SCAN_MESSAGE_TYPES → 49 version entries
    expect(entries).toHaveLength(49);
  });
});

describe('ScanUrlRequest', () => {
  it('has the correct shape and type', () => {
    const request: ScanUrlRequest = {
      type: SCAN_MESSAGE_TYPES.SCAN_URL,
      version: '1.0',
      payload: {
        url: 'https://example.com/malicious',
        tabId: 42,
        context: 1,
        extractedAt: '2026-04-28T12:00:00.000Z',
      },
    };

    expect(request.type).toBe('scan:url');
    expect(request.version).toBe('1.0');
    expect(request.payload.url).toBe('https://example.com/malicious');
    expect(request.payload.tabId).toBe(42);
    expect(request.payload.context).toBe(1);
    expect(request.payload.extractedAt).toBe('2026-04-28T12:00:00.000Z');
  });

  it('requires all payload fields', () => {
    // Compile-time check: these properties must exist
    const payload = {
      url: '',
      tabId: 0,
      context: 0,
      extractedAt: '',
    };

    const request: ScanUrlRequest = {
      type: 'scan:url',
      version: '1.0',
      payload,
    };

    expect(request.payload.url).toBeDefined();
    expect(request.payload.tabId).toBeDefined();
    expect(request.payload.context).toBeDefined();
    expect(request.payload.extractedAt).toBeDefined();
  });
});

describe('ScanUrlResponse', () => {
  it('has the correct shape for success', () => {
    const response: ScanUrlResponse = {
      type: SCAN_MESSAGE_TYPES.SCAN_URL_RESULT,
      version: '1.0',
      success: true,
      result: {
        decision: {
          input_url: 'https://example.com',
          normalized_host: 'example.com',
          registrable_domain: 'example.com',
          risk_level: RiskLevel.Safe,
          numeric_score: 0.02,
          action: RiskAction.Allow,
          reasons: [],
          matched_signals: [],
          override_requirement: null,
          policy_version: '1.0.0',
          pack_versions: [],
        },
        normalized_url: {
          original: 'https://example.com',
          scheme: 'https',
          normalized_host: 'example.com',
          display_host: 'example.com',
          port: null,
          normalized_path: '/',
          original_path: '/',
          normalized_query: null,
          original_query: null,
          fragment: null,
          is_https: true,
          has_credentials: false,
          unicode_host: null,
        },
        parsed_url: {
          original: 'https://example.com',
          scheme: 'https',
          username: null,
          has_password: false,
          host: 'example.com',
          port: null,
          path: '/',
          query: null,
          fragment: null,
        },
        rule_match_count: 0,
        scan_duration_ms: 5,
      },
      error: null,
      scanDurationMs: 5,
    };

    expect(response.success).toBe(true);
    expect(response.result).not.toBeNull();
    expect(response.error).toBeNull();
    expect(response.scanDurationMs).toBe(5);
    if (response.result) {
      expect(response.result.decision.risk_level).toBe('Safe');
    }
  });

  it('has the correct shape for failure', () => {
    const response: ScanUrlResponse = {
      type: SCAN_MESSAGE_TYPES.SCAN_URL_RESULT,
      version: '1.0',
      success: false,
      result: null,
      error: 'WASM detection core is not available',
      scanDurationMs: null,
    };

    expect(response.success).toBe(false);
    expect(response.result).toBeNull();
    expect(response.error).toBe('WASM detection core is not available');
    expect(response.scanDurationMs).toBeNull();
  });
});

describe('WasmStatusRequest', () => {
  it('has the correct shape', () => {
    const request: WasmStatusRequest = {
      type: SCAN_MESSAGE_TYPES.WASM_STATUS,
      version: '1.0',
    };

    expect(request.type).toBe('wasm:status');
    expect(request.version).toBe('1.0');
  });
});

describe('WasmStatusResponse', () => {
  it('has the correct shape', () => {
    const response: WasmStatusResponse = {
      type: SCAN_MESSAGE_TYPES.WASM_STATUS_RESULT,
      version: '1.0',
      status: {
        status: WasmModuleStatus.Ready,
        version: '0.1.0',
        error: null,
        initializedAt: 1744890000000,
      },
    };

    expect(response.type).toBe('wasm:status-result');
    expect(response.status.status).toBe(WasmModuleStatus.Ready);
    expect(response.status.version).toBe('0.1.0');
    expect(response.status.error).toBeNull();
    expect(response.status.initializedAt).toBeGreaterThan(0);
  });

  it('supports failed status', () => {
    const response: WasmStatusResponse = {
      type: SCAN_MESSAGE_TYPES.WASM_STATUS_RESULT,
      version: '1.0',
      status: {
        status: WasmModuleStatus.Failed,
        version: null,
        error: 'WASM binary not found',
        initializedAt: null,
      },
    };

    expect(response.status.status).toBe(WasmModuleStatus.Failed);
    expect(response.status.error).toContain('not found');
  });
});

describe('ScannerUnavailableMessage', () => {
  it('has the correct shape', () => {
    const message: ScannerUnavailableMessage = {
      type: SCAN_MESSAGE_TYPES.SCANNER_UNAVAILABLE,
      version: '1.0',
      degradationMessage: 'PhishGuard scanner module is not available.',
    };

    expect(message.type).toBe('scan:unavailable');
    expect(message.degradationMessage).toContain('not available');
  });
});

describe('NavigationCheckRequest', () => {
  it('has the correct shape', () => {
    const request: NavigationCheckRequest = {
      type: SCAN_MESSAGE_TYPES.NAVIGATION_CHECK,
      version: '1.0',
      url: 'https://suspicious.example.com',
      tabId: 42,
    };

    expect(request.type).toBe('nav:check');
    expect(request.url).toBe('https://suspicious.example.com');
    expect(request.tabId).toBe(42);
  });
});

describe('NavigationCheckResponse', () => {
  it('has the correct shape for allowed navigation', () => {
    const response: NavigationCheckResponse = {
      type: SCAN_MESSAGE_TYPES.NAVIGATION_CHECK_RESULT,
      version: '1.0',
      url: 'https://safe.example.com',
      shouldProceed: true,
      riskLevel: 'Safe',
      error: null,
    };

    expect(response.shouldProceed).toBe(true);
    expect(response.riskLevel).toBe('Safe');
    expect(response.error).toBeNull();
  });

  it('has the correct shape for blocked navigation', () => {
    const response: NavigationCheckResponse = {
      type: SCAN_MESSAGE_TYPES.NAVIGATION_CHECK_RESULT,
      version: '1.0',
      url: 'https://phishing.example.com',
      shouldProceed: false,
      riskLevel: 'Critical',
      error: null,
    };

    expect(response.shouldProceed).toBe(false);
    expect(response.riskLevel).toBe('Critical');
  });

  it('has the correct shape for error case', () => {
    const response: NavigationCheckResponse = {
      type: SCAN_MESSAGE_TYPES.NAVIGATION_CHECK_RESULT,
      version: '1.0',
      url: 'https://error.example.com',
      shouldProceed: true, // Allow through on error (fail open)
      riskLevel: null,
      error: 'WASM not available',
    };

    expect(response.shouldProceed).toBe(true);
    expect(response.riskLevel).toBeNull();
    expect(response.error).toBe('WASM not available');
  });
});
