/**
 * Vitest configuration for PhishGuard Browser Extension.
 *
 * S7-T3: Load WASM detection core — Tests for WASM loader, types, and messages.
 *
 * Provides:
 *   - jsdom environment for Chrome API mocking
 *   - Path aliases matching tsconfig.json
 *   - Global test setup for Chrome API stubs
 */
import { defineConfig } from 'vitest/config';
import { resolve } from 'path';

export default defineConfig({
  test: {
    root: resolve(__dirname),
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/__tests__/setup.ts'],
    /**
     * Exclude the warning page integration tests from unit runs.
     * They need their own Playwright-based E2E configuration.
     */
    exclude: ['**/*.e2e.test.ts', '**/privacy-no-network.test.ts', 'node_modules', 'dist'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov', 'html'],
      include: ['src/**/*.ts'],
      exclude: [
        'src/**/*.test.ts',
        'src/**/*.spec.ts',
        'src/__tests__/**',
      ],
      thresholds: {
        statements: 70,
        branches: 70,
        functions: 70,
        lines: 70,
      },
    },
    /**
     * Test timeout: WASM loading and obfuscation tests may take longer.
     */
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
  resolve: {
    alias: {
      '@phishguard/browser-shared': resolve(__dirname, '../../packages/browser-shared/src'),
      '@phishguard/ui-shared': resolve(__dirname, '../../packages/ui-shared/src'),
      'wasm-glue': resolve(__dirname, 'wasm/pg_core.mock.js'),
    },
  },
});
