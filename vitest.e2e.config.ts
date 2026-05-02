/**
 * Root vitest E2E configuration for PhishGuard AI.
 *
 * This config is used for cross-browser E2E tests (Sprint 5, Tasks 5.1-5.3)
 * and the full regression test suite (Sprint 5, Task 5.4).
 *
 * Differences from vitest.config.ts:
 * - Includes e2e test files (excluded from unit test runs)
 * - Uses node environment (for Puppeteer/Playwright)
 * - Longer timeouts for browser-level tests
 * - Separate coverage reporting
 *
 * @see docs/final_extension.md — Sprint 5
 */

import { defineConfig } from 'vitest/config';
import { resolve } from 'path';

export default defineConfig({
  test: {
    root: resolve(__dirname),
    globals: true,
    environment: 'jsdom',
    // No setup file needed for E2E/regression tests — they don't
    // require Chrome API stubs (tests are structural/validation only).
    // setupFiles: [],
    /**
     * Include E2E and regression tests from the browser-extension app.
     * These are excluded from the unit test run (vitest.config.ts)
     * and require browser-level or integration test infrastructure.
     */
    include: [
      'apps/browser-extension/tests/cross-browser/**/*.test.ts',
      'apps/browser-extension/tests/regression/**/*.test.ts',
    ],
    exclude: ['node_modules', 'dist'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov', 'html'],
      include: ['apps/browser-extension/src/**/*.ts'],
      exclude: [
        'apps/browser-extension/src/**/*.test.ts',
        'apps/browser-extension/src/**/*.spec.ts',
        'apps/browser-extension/src/__tests__/**',
        'apps/browser-extension/tests/**',
      ],
      thresholds: {
        statements: 70,
        branches: 70,
        functions: 70,
        lines: 70,
      },
    },
    /**
     * Longer timeouts for E2E tests that involve browser launches.
     */
    testTimeout: 60_000,
    hookTimeout: 30_000,
    /**
     * Vitest v2 requires explicit TypeScript transformation configuration.
     * Without this, TypeScript files with import statements may fail
     * with "No test suite found" errors.
     */
    server: {
      deps: {
        inline: ['vitest'],
      },
    },
  },
  resolve: {
    alias: {
      '@phishguard/browser-shared': resolve(__dirname, 'packages/browser-shared/src'),
      '@phishguard/ui-shared': resolve(__dirname, 'packages/ui-shared/src'),
      'wasm-glue': resolve(__dirname, 'apps/browser-extension/wasm/pg_core.mock.js'),
    },
  },
});
