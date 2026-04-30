/**
 * Static mock of the wasm-bindgen glue module for testing.
 *
 * This module exports the same public API as pg_core.js (the real
 * wasm-bindgen output), but all functions are stubbed — no actual
 * WebAssembly binary is loaded or executed.
 *
 * vitest.config.ts resolves the 'wasm-glue' alias to this file
 * when running in test mode, so that tests can validate loading
 * logic, scanning flows, and status transitions without a real
 * WASM environment.
 *
 * API surface (matching the real pg_core.js):
 *   - default (async init function)
 *   - init_panic_hook()
 *   - init_scanner()
 *   - load_pack(pack_json)
 *   - load_rules_json(rules_json)
 *   - scan_url(input, context) -> JSON string
 *   - scan_batch_wasm(batch_json) -> JSON string
 *   - pg_version() -> semver string
 */

const mockWasmModule = {
  default: async () => {
    return Promise.resolve();
  },
  init_panic_hook: () => {
    // no-op
  },
  init_scanner: () => {
    return undefined;
  },
  load_pack: (_pack_json) => {
    return undefined;
  },
  load_rules_json: (_rules_json) => {
    return undefined;
  },
  scan_url: (_input, _context) => {
    return JSON.stringify({
      decision: {
        input_url: _input || 'https://example.com/test',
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
        original: _input || 'https://example.com/test',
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
        original: _input || 'https://example.com/test',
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
  },
  scan_batch_wasm: (_batch_json) => {
    // Parse the batch input to generate per-entry results
    let entries = [];
    try {
      const parsed = JSON.parse(_batch_json);
      entries = parsed.entries || [];
    } catch {
      // If parsing fails, return empty result
    }
    const results = entries.map(() => ({
      ok: true,
      result: {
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
        rule_match_count: 0,
        scan_duration_ms: 1,
      },
    }));
    return JSON.stringify({
      results,
      total_duration_ms: entries.length,
      success_count: entries.length,
      error_count: 0,
    });
  },
  pg_version: () => '0.1.0-test',
};

export default mockWasmModule.default;
export const init_panic_hook = mockWasmModule.init_panic_hook;
export const init_scanner = mockWasmModule.init_scanner;
export const load_pack = mockWasmModule.load_pack;
export const load_rules_json = mockWasmModule.load_rules_json;
export const scan_url = mockWasmModule.scan_url;
export const scan_batch_wasm = mockWasmModule.scan_batch_wasm;
export const pg_version = mockWasmModule.pg_version;
