#!/usr/bin/env node

/**
 * Cross-browser test runner for PhishGuard Extension (Sprint 5).
 *
 * Orchestrates the execution of cross-browser E2E tests and the full
 * regression test suite. This script is used by CI pipelines and local
 * development to validate the extension across all target browsers.
 *
 * Usage:
 *   node scripts/run-cross-browser-tests.mjs              # Run all cross-browser tests
 *   node scripts/run-cross-browser-tests.mjs --chrome     # Chrome only
 *   node scripts/run-cross-browser-tests.mjs --firefox    # Firefox only
 *   node scripts/run-cross-browser-tests.mjs --edge       # Edge only
 *   node scripts/run-cross-browser-tests.mjs --regression # Regression suite only
 *   node scripts/run-cross-browser-tests.mjs --all        # All tests (default)
 *
 * @see docs/final_extension.md — Sprint 5, Tasks 5.1-5.4
 */

import { execSync } from 'node:child_process';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

// ── Configuration ───────────────────────────────────────────────────────────

const BROWSER_TARGETS = {
  chrome: {
    name: 'Chrome',
    config: 'vitest.e2e.config.ts',
    testPath: 'tests/cross-browser/chrome.e2e.test.ts',
    description: 'Cross-browser E2E tests for Google Chrome',
  },
  firefox: {
    name: 'Firefox',
    config: 'vitest.e2e.config.ts',
    testPath: 'tests/cross-browser/firefox.e2e.test.ts',
    description: 'Cross-browser compatibility tests for Mozilla Firefox',
  },
  edge: {
    name: 'Edge',
    config: 'vitest.e2e.config.ts',
    testPath: 'tests/cross-browser/edge.e2e.test.ts',
    description: 'Cross-browser compatibility tests for Microsoft Edge',
  },
  regression: {
    name: 'Regression',
    config: 'vitest.e2e.config.ts',
    testPath: 'tests/regression/regression-suite.test.ts',
    description: 'Full regression test suite (Sprint 0-4 validation)',
  },
};

// ── Helpers ─────────────────────────────────────────────────────────────────

function printBanner(title) {
  const line = '═'.repeat(70);
  console.log(`\n${line}`);
  console.log(`  ${title}`);
  console.log(`${line}\n`);
}

function runTests(target) {
  const { name, config, testPath, description } = target;
  printBanner(`Running ${name} Tests: ${description}`);

  const cmd = `npx vitest run --config ${config} ${testPath}`;
  console.log(`  $ ${cmd}\n`);

  try {
    execSync(cmd, {
      cwd: ROOT,
      stdio: 'inherit',
      env: {
        ...process.env,
        NODE_ENV: 'test',
      },
    });
    console.log(`\n  ✓ ${name} tests PASSED\n`);
    return true;
  } catch (err) {
    console.error(`\n  ✗ ${name} tests FAILED (exit code: ${err.status})\n`);
    return false;
  }
}

function printSummary(results) {
  printBanner('Cross-Browser Test Summary');

  const total = results.length;
  const passed = results.filter((r) => r.passed).length;
  const failed = total - passed;

  console.log(`  Total:  ${total}`);
  console.log(`  Passed: ${passed}`);
  console.log(`  Failed: ${failed}\n`);

  for (const result of results) {
    const icon = result.passed ? '✓' : '✗';
    console.log(`  ${icon} ${result.name}: ${result.passed ? 'PASSED' : 'FAILED'}`);
  }

  console.log('');
  return failed === 0;
}

// ── Main ────────────────────────────────────────────────────────────────────

function main() {
  const args = process.argv.slice(2);
  const flags = new Set(args.map((a) => a.replace(/^--/, '')));

  // Determine which tests to run
  const targets = [];

  if (flags.has('all') || flags.size === 0 || (flags.has('chrome') && flags.has('firefox') && flags.has('edge') && flags.has('regression'))) {
    // Run all targets
    targets.push(
      BROWSER_TARGETS.chrome,
      BROWSER_TARGETS.firefox,
      BROWSER_TARGETS.edge,
      BROWSER_TARGETS.regression,
    );
  } else {
    // Run specific targets
    if (flags.has('chrome')) targets.push(BROWSER_TARGETS.chrome);
    if (flags.has('firefox')) targets.push(BROWSER_TARGETS.firefox);
    if (flags.has('edge')) targets.push(BROWSER_TARGETS.edge);
    if (flags.has('regression')) targets.push(BROWSER_TARGETS.regression);
  }

  if (targets.length === 0) {
    console.error('No valid test targets specified.');
    console.error('Usage: node scripts/run-cross-browser-tests.mjs [--chrome] [--firefox] [--edge] [--regression] [--all]');
    process.exit(1);
  }

  // Run tests sequentially
  const results = [];
  for (const target of targets) {
    const passed = runTests(target);
    results.push({ name: target.name, passed });
  }

  // Print summary
  const allPassed = printSummary(results);
  process.exit(allPassed ? 0 : 1);
}

main();
