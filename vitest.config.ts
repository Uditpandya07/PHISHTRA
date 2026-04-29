/**
 * Root vitest configuration for PhishGuard AI.
 *
 * Vitest is installed at the root /node_modules/ so this config
 * bridges the gap between the root-runner and the per-app config.
 *
 * For now, we delegate to the browser-extension test suite.
 * Additional packages/crates can be added as the monorepo grows.
 */
import { defineConfig } from 'vitest/config';
import { resolve } from 'path';

export default defineConfig({
  test: {
    root: resolve(__dirname),
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./apps/browser-extension/src/__tests__/setup.ts'],
    include: ['apps/browser-extension/src/**/*.test.ts'],
    exclude: ['**/*.e2e.test.ts', '**/privacy-no-network.test.ts', 'node_modules', 'dist'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov', 'html'],
      include: ['apps/browser-extension/src/**/*.ts'],
      exclude: [
        'apps/browser-extension/src/**/*.test.ts',
        'apps/browser-extension/src/**/*.spec.ts',
        'apps/browser-extension/src/__tests__/**',
      ],
      thresholds: {
        statements: 70,
        branches: 70,
        functions: 70,
        lines: 70,
      },
    },
    testTimeout: 10_000,
    hookTimeout: 10_000,
  },
  resolve: {
    alias: {
      '@phishguard/browser-shared': resolve(__dirname, 'packages/browser-shared/src'),
      '@phishguard/ui-shared': resolve(__dirname, 'packages/ui-shared/src'),
      // wasm-glue points to the wasm-bindgen glue module.
      // During vitest runs, we use pg_core.mock.js which exports the same
      // API surface but without WebAssembly dependencies. This allows
      // tests to validate loading logic, status transitions, and scan flows
      // without requiring a real WASM binary.
      'wasm-glue': resolve(__dirname, 'apps/browser-extension/wasm/pg_core.mock.js'),


    },
  },

});
