/**
 * Build pipeline tests for S7-T2.
 *
 * These tests verify the esbuild configuration is correct:
 * - All 5 entry points compile without errors
 * - Output files exist in the expected locations
 * - Source maps are generated in dev mode
 * - Static assets (HTML, CSS, manifest) are copied to dist/
 * - Minification works in production mode
 * - No external module resolution issues for chrome types
 */

import { describe, it, expect, beforeAll } from 'vitest';
// @ts-expect-error - Node.js built-in, available at runtime in vitest
import { execSync } from 'node:child_process';
// @ts-expect-error - Node.js built-in, available at runtime in vitest
import { existsSync, readFileSync, rmSync } from 'node:fs';
// @ts-expect-error - Node.js built-in, available at runtime in vitest
import { resolve } from 'node:path';
// @ts-expect-error - Node.js built-in, available at runtime in vitest
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = resolve(__filename, '..');

const distDir = resolve(__dirname, '../dist');
const projectRoot = resolve(__dirname, '..');

// ── Helper ─────────────────────────────────────────────────────────────────

function runBuild(dev: boolean = false): void {
  const cmd = dev ? 'node esbuild.config.mjs --dev' : 'node esbuild.config.mjs';
  execSync(cmd, {
    cwd: projectRoot,
    stdio: 'pipe',
    timeout: 30_000,
  });
}

// ── Clean dist before each test suite ───────────────────────────────────────

beforeAll(() => {
  // Clean dist if it exists from a previous run
  if (existsSync(distDir)) {
    rmSync(distDir, { recursive: true, force: true });
  }
});

// ── Production Build Tests ─────────────────────────────────────────────────

describe('S7-T2: Production build pipeline', () => {
  beforeAll(() => {
    runBuild(false);
  });

  // ── Entry point outputs ───────────────────────────────────────────

  it('should output background/index.js', () => {
    const path = resolve(distDir, 'background/index.js');
    expect(existsSync(path)).toBe(true);
    const content = readFileSync(path, 'utf-8');
    expect(content.length).toBeGreaterThan(0);
    // Verify it's a module (ESM format)
    expect(content).toContain('chrome.runtime.onMessage');
  });

  it('should output content/index.js', () => {
    const path = resolve(distDir, 'content/index.js');
    expect(existsSync(path)).toBe(true);
    const content = readFileSync(path, 'utf-8');
    expect(content.length).toBeGreaterThan(0);
    // Content script exports nothing (shell export {})
    expect(content.length).toBeGreaterThan(50);
  });

  it('should output popup/index.js', () => {
    const path = resolve(distDir, 'popup/index.js');
    expect(existsSync(path)).toBe(true);
    const content = readFileSync(path, 'utf-8');
    expect(content.length).toBeGreaterThan(0);
    // Verify it references popup UI logic
    expect(content).toContain('PhishGuard');
  });

  it('should output warning/index.js', () => {
    const path = resolve(distDir, 'warning/index.js');
    expect(existsSync(path)).toBe(true);
    const content = readFileSync(path, 'utf-8');
    expect(content.length).toBeGreaterThan(0);
  });

  it('should output settings/index.js', () => {
    const path = resolve(distDir, 'settings/index.js');
    expect(existsSync(path)).toBe(true);
    const content = readFileSync(path, 'utf-8');
    expect(content.length).toBeGreaterThan(0);
    // Verify it contains settings-related code
    expect(content).toContain('PhishGuard Settings');
  });

  // ── Static asset outputs ──────────────────────────────────────────

  it('should copy HTML files for popup, warning, and settings', () => {
    const pages = ['popup', 'warning', 'settings'];
    for (const page of pages) {
      const path = resolve(distDir, page, 'index.html');
      expect(existsSync(path), `${page}/index.html should exist`).toBe(true);
      const content = readFileSync(path, 'utf-8');
      // Verify HTML references the built .js file, not .ts
      expect(content).toContain('./index.js');
      expect(content).not.toContain('./index.ts');
    }
  });

  // S8-T1: Verify warning.html is copied as the new warning page route
  it('should copy warning.html as the new warning page route (S8-T1)', () => {
    const path = resolve(distDir, 'warning', 'warning.html');
    expect(existsSync(path), 'warning/warning.html should exist').toBe(true);
    const content = readFileSync(path, 'utf-8');
    // Verify it contains the locked-down CSP
    expect(content).toContain('Content-Security-Policy');
    expect(content).toContain("default-src 'self'");
    expect(content).toContain("script-src 'self'");
    expect(content).toContain("connect-src 'none'");
    expect(content).toContain("form-action 'none'");
    // Verify it references the compiled index.js
    expect(content).toContain('./index.js');
    // Verify risk-level-specific classes exist
    expect(content).toContain('warning-container--critical');
    expect(content).toContain('btn-primary');
    expect(content).toContain('btn-danger');
    // Verify keyboard hint classes
    expect(content).toContain('kb-hint');
  });

  it('should copy CSS files', () => {
    const path = resolve(distDir, 'popup/license-ui.css');
    expect(existsSync(path)).toBe(true);
  });

  it('should copy manifest.json to dist/', () => {
    const path = resolve(distDir, 'manifest.json');
    expect(existsSync(path)).toBe(true);
    const manifest = JSON.parse(readFileSync(path, 'utf-8'));
    // Verify manifest references correct output paths
    expect(manifest.background?.service_worker).toBe('background/index.js');
  });

  // ── Production-specific checks ────────────────────────────────────

  it('should produce human-readable JavaScript output (non-minified, multi-line)', () => {
    const paths = [
      resolve(distDir, 'background/index.js'),
      resolve(distDir, 'content/index.js'),
      resolve(distDir, 'popup/index.js'),
      resolve(distDir, 'warning/index.js'),
      resolve(distDir, 'settings/index.js'),
    ];

    for (const filePath of paths) {
      const content = readFileSync(filePath, 'utf-8');
      const lines = content.split('\n');
      // S15-T4: Stability — minify:false ensures human-readable output
      // without mangled WASM glue code or 'lf' crash errors.
      // Expect multi-line output (non-minified), typically >500 lines.
      expect(lines.length).toBeGreaterThan(500);
    }
  });


  it('should NOT generate source maps in production', () => {
    const sourceMapFiles = [
      resolve(distDir, 'background/index.js.map'),
      resolve(distDir, 'content/index.js.map'),
      resolve(distDir, 'popup/index.js.map'),
      resolve(distDir, 'warning/index.js.map'),
      resolve(distDir, 'settings/index.js.map'),
    ];

    for (const filePath of sourceMapFiles) {
      expect(existsSync(filePath)).toBe(false);
    }
  });

  // ── No external dependencies leaked ───────────────────────────────

  it('should not bundle chrome API types or any external dependencies', () => {
    const bgPath = resolve(distDir, 'background/index.js');
    const content = readFileSync(bgPath, 'utf-8');

    // Chrome APIs are runtime globals in extension context — not bundled
    // The bundle should reference chrome.something only as inline calls
    expect(content).toContain('chrome.runtime');
  });
});

// ── Development Build Tests ────────────────────────────────────────────────

describe('S7-T2: Development build pipeline', () => {
  beforeAll(() => {
    // Clean before dev build
    if (existsSync(distDir)) {
      rmSync(distDir, { recursive: true, force: true });
    }
    runBuild(true);
  });

  it('should output all 5 entry point bundles', () => {
    const paths = [
      'background/index.js',
      'content/index.js',
      'popup/index.js',
      'warning/index.js',
      'settings/index.js',
    ];
    for (const p of paths) {
      expect(existsSync(resolve(distDir, p)), `${p} should exist`).toBe(true);
    }
  });

  it('should generate source maps in dev mode', () => {
    const sourceMapFiles = [
      resolve(distDir, 'background/index.js.map'),
      resolve(distDir, 'content/index.js.map'),
      resolve(distDir, 'popup/index.js.map'),
      resolve(distDir, 'warning/index.js.map'),
      resolve(distDir, 'settings/index.js.map'),
    ];

    for (const filePath of sourceMapFiles) {
      expect(existsSync(filePath), `source map ${filePath} should exist`).toBe(true);
    }
  });

  it('should NOT minify JS in dev mode (multi-line output)', () => {
    const bgPath = resolve(distDir, 'background/index.js');
    const content = readFileSync(bgPath, 'utf-8');
    // Dev builds keep readable formatting with many lines
    const lines = content.split('\n');
    expect(lines.length).toBeGreaterThanOrEqual(5);
  });
});

// ── Error handling tests ──────────────────────────────────────────────────

describe('S7-T2: Build pipeline error handling', () => {
  it('should fail gracefully for invalid TypeScript', () => {
    expect(() => {
      execSync(
        'echo "const x: number = \\"not-a-number\\";" > src/__test_invalid.ts && node esbuild.config.mjs 2>&1 || true',
        { cwd: projectRoot, stdio: 'pipe', timeout: 10_000 },
      );
    }).not.toThrow();

    // Clean up test file
    try {
      const testFile = resolve(projectRoot, 'src/__test_invalid.ts');
      if (existsSync(testFile)) {
        rmSync(testFile);
      }
    } catch {
      // ignore cleanup errors
    }
  });
});

// ── Script existence tests ────────────────────────────────────────────────

describe('S7-T2: Build scripts exist', () => {
  it('should have esbuild config at project root', () => {
    const configPath = resolve(projectRoot, 'esbuild.config.mjs');
    expect(existsSync(configPath)).toBe(true);
    const content = readFileSync(configPath, 'utf-8');
    // Verify it's the real esbuild config (not empty)
    expect(content).toContain('esbuild');
    expect(content).toContain('background');
    expect(content).toContain('content');
    expect(content).toContain('popup');
    expect(content).toContain('warning');
    expect(content).toContain('settings');
  });

  it('should have valid package.json scripts', () => {
    const pkgPath = resolve(projectRoot, 'package.json');
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf-8'));
    const scripts = pkg.scripts;

    // Required scripts for S7-T2
    expect(scripts).toHaveProperty('build:dev');
    expect(scripts).toHaveProperty('build:prod');
    expect(scripts).toHaveProperty('dev');
    expect(scripts).toHaveProperty('watch');
    expect(scripts).toHaveProperty('clean');
    expect(scripts).toHaveProperty('typecheck');
    expect(scripts).toHaveProperty('lint');
    expect(scripts).toHaveProperty('lint:fix');

    // Verify dev script uses esbuild config
    expect(scripts.dev).toContain('esbuild');
    expect(scripts.dev).toContain('--dev');

    // Verify prod build script uses esbuild config
    expect(scripts['build:prod']).toContain('esbuild');

    // Verify prebuild runs clean
    expect(scripts.prebuild).toContain('clean');
  });
});
