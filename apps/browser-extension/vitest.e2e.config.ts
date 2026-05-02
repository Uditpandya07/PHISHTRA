/**
 * Vitest E2E configuration for PhishGuard Browser Extension.
 *
 * This config is used for cross-browser E2E tests (Sprint 5, Tasks 5.1-5.3)
 * and the full regression test suite (Sprint 5, Task 5.4).
 *
 * @see docs/final_extension.md — Sprint 5
 */

import { defineConfig } from 'vitest/config';
import { resolve } from 'path';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: [
      'tests/cross-browser/**/*.test.ts',
      'tests/regression/**/*.test.ts',
    ],
    exclude: ['node_modules', 'dist'],
    testTimeout: 60_000,
    hookTimeout: 30_000,
    /**
     * Vitest v2 requires explicit TypeScript transformation configuration
     * for ESM modules. Without this, TypeScript files with import statements
     * may fail with "No test suite found" errors.
     */
    server: {
      deps: {
        inline: [
          'vitest',
        ],
        fallbackCJS: true,
      },
    },
  },
  resolve: {
    alias: {
      '@phishguard/browser-shared': resolve(__dirname, '../../packages/browser-shared/src'),
      '@phishguard/ui-shared': resolve(__dirname, '../../packages/ui-shared/src'),
      'wasm-glue': resolve(__dirname, 'wasm/pg_core.mock.js'),
    },
  },
});
