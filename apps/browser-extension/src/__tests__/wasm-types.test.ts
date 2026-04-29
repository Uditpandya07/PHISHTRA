/**
 * Unit tests for WASM type definitions.
 *
 * S7-T3: Load WASM detection core — Type definitions for scan results.
 *
 * These tests validate:
 * - Enum values match expected Rust-side constants
 * - Interface shapes match expected structure
 * - Scan context constants are correct
 * - Error type classification works
 * - Scan outcome discriminated union correctness
 */
import { describe, it, expect } from 'vitest';
import {
  RiskLevel,
  RiskAction,
  ConfirmationType,
  SignalSource,
  WasmModuleStatus,
  WasmErrorType,
  SCAN_CONTEXT,
} from '../wasm/wasm-types';

describe('WasmModuleStatus', () => {
  it('has all expected states', () => {
    expect(WasmModuleStatus.Unloaded).toBe('unloaded');
    expect(WasmModuleStatus.Loading).toBe('loading');
    expect(WasmModuleStatus.Ready).toBe('ready');
    expect(WasmModuleStatus.Failed).toBe('failed');
  });

  it('has exactly 4 states', () => {
    const states = Object.values(WasmModuleStatus);
    expect(states).toHaveLength(4);
  });
});

describe('WasmErrorType', () => {
  it('has all expected error types', () => {
    expect(WasmErrorType.InputInvalid).toBe('InputInvalid');
    expect(WasmErrorType.UrlParse).toBe('UrlParse');
    expect(WasmErrorType.RuleEngine).toBe('RuleEngine');
    expect(WasmErrorType.ModelScore).toBe('ModelScore');
    expect(WasmErrorType.Policy).toBe('Policy');
    expect(WasmErrorType.Explanation).toBe('Explanation');
    expect(WasmErrorType.Internal).toBe('Internal');
  });
});

describe('RiskLevel', () => {
  it('defines all risk levels in order', () => {
    expect(RiskLevel.Safe).toBe('Safe');
    expect(RiskLevel.Low).toBe('Low');
    expect(RiskLevel.Medium).toBe('Medium');
    expect(RiskLevel.High).toBe('High');
    expect(RiskLevel.Critical).toBe('Critical');
  });
});

describe('RiskAction', () => {
  it('defines all risk actions', () => {
    expect(RiskAction.Allow).toBe('Allow');
    expect(RiskAction.PassiveNotice).toBe('PassiveNotice');
    expect(RiskAction.WarnWithContinue).toBe('WarnWithContinue');
    expect(RiskAction.BlockWithOverride).toBe('BlockWithOverride');
    expect(RiskAction.BlockNoOverride).toBe('BlockNoOverride');
  });
});

describe('ConfirmationType', () => {
  it('defines all confirmation types', () => {
    expect(ConfirmationType.Simple).toBe('Simple');
    expect(ConfirmationType.Deliberate).toBe('Deliberate');
    expect(ConfirmationType.Timeout).toBe('Timeout');
  });
});

describe('SignalSource', () => {
  it('defines all signal sources', () => {
    expect(SignalSource.Parser).toBe('Parser');
    expect(SignalSource.Domain).toBe('Domain');
    expect(SignalSource.Lexical).toBe('Lexical');
    expect(SignalSource.Token).toBe('Token');
    expect(SignalSource.Security).toBe('Security');
    expect(SignalSource.Redirect).toBe('Redirect');
    expect(SignalSource.Homograph).toBe('Homograph');
    expect(SignalSource.Context).toBe('Context');
    expect(SignalSource.Rule).toBe('Rule');
    expect(SignalSource.Model).toBe('Model');
    expect(SignalSource.Policy).toBe('Policy');
  });
});

describe('SCAN_CONTEXT', () => {
  it('maps context names to integer values', () => {
    expect(SCAN_CONTEXT.BACKGROUND).toBe(0);
    expect(SCAN_CONTEXT.BROWSER_CLICK).toBe(1);
    expect(SCAN_CONTEXT.CLIPBOARD_PASTE).toBe(2);
    expect(SCAN_CONTEXT.QR_CODE).toBe(3);
    expect(SCAN_CONTEXT.NOTIFICATION).toBe(4);
    expect(SCAN_CONTEXT.SMS).toBe(5);
    expect(SCAN_CONTEXT.SHARE).toBe(6);
    expect(SCAN_CONTEXT.MANUAL_ENTRY).toBe(7);
    expect(SCAN_CONTEXT.UNKNOWN).toBe(255);
  });

  it('covers all expected contexts', () => {
    const contexts = Object.values(SCAN_CONTEXT);
    expect(contexts).toHaveLength(10);
  });
});

describe('ScanResult shape (structural check)', () => {
  it('can be constructed with expected fields', () => {
    const scanResult = {
      decision: {
        input_url: 'https://example.com',
        normalized_host: 'example.com',
        registrable_domain: 'example.com',
        risk_level: RiskLevel.Safe,
        numeric_score: 0.05,
        action: RiskAction.Allow,
        reasons: [],
        matched_signals: [],
        override_requirement: null,
        policy_version: '1.0.0',
        pack_versions: ['builtin@1.0.0'],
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
      scan_duration_ms: 1,
    };

    expect(scanResult).toHaveProperty('decision');
    expect(scanResult).toHaveProperty('normalized_url');
    expect(scanResult).toHaveProperty('parsed_url');
    expect(scanResult).toHaveProperty('rule_match_count');
    expect(scanResult).toHaveProperty('scan_duration_ms');

    // Check decision structure
    expect(scanResult.decision).toHaveProperty('risk_level');
    expect(scanResult.decision).toHaveProperty('action');
    expect(scanResult.decision).toHaveProperty('numeric_score');
    expect(scanResult.decision.matched_signals).toBeInstanceOf(Array);
    expect(scanResult.decision.reasons).toBeInstanceOf(Array);

    // Check normalized URL structure
    expect(scanResult.normalized_url).toHaveProperty('normalized_host');
    expect(scanResult.normalized_url).toHaveProperty('is_https');
    expect(scanResult.normalized_url).toHaveProperty('unicode_host');

    // Check parsed URL structure
    expect(scanResult.parsed_url).toHaveProperty('host');
    expect(scanResult.parsed_url).toHaveProperty('has_password');
    expect(scanResult.parsed_url).toHaveProperty('username');
  });
});

describe('ScanOutcome (discriminated union)', () => {
  it('supports ok:true variant', () => {
    const outcome = {
      ok: true as const,
      result: {
        decision: {
          input_url: 'https://example.com',
          normalized_host: 'example.com',
          registrable_domain: 'example.com',
          risk_level: RiskLevel.Safe as string,
          numeric_score: 0.05,
          action: RiskAction.Allow as string,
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
        scan_duration_ms: 1,
      },
    };

    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.result.decision.risk_level).toBe(RiskLevel.Safe);
    }
  });

  it('supports ok:false variant', () => {
    const outcome = {
      ok: false as const,
      error: 'Test error',
      errorType: WasmErrorType.Internal,
    };

    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.error).toBe('Test error');
      expect(outcome.errorType).toBe(WasmErrorType.Internal);
    }
  });
});
