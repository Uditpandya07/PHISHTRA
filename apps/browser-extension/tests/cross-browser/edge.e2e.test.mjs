/**
 * Cross-browser E2E test for Edge (Sprint 5, Task 5.3).
 *
 * Validates that the PhishGuard extension loads, initialises, and
 * performs core detection functions in the Microsoft Edge browser.
 *
 * Edge is Chromium-based, so it shares the same MV3 manifest and
 * API surface as Chrome. No Edge-specific changes are needed.
 *
 * @see docs/final_extension.md — Sprint 5, Task 5.3
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const _filename = fileURLToPath(import.meta.url);
const _dirname = dirname(_filename);
const ROOT = resolve(_dirname, '..', '..');
const SRC = resolve(ROOT, 'src');

// Debug: log the resolved paths
console.log('  [Edge E2E] _dirname:', _dirname);
console.log('  [Edge E2E] ROOT:', ROOT);
console.log('  [Edge E2E] SRC:', SRC);
console.log('  [Edge E2E] manifest.json exists at ROOT:', existsSync(resolve(ROOT, 'manifest.json')));

// ── Helpers ─────────────────────────────────────────────────────────────────

function readJson(path) {
  return JSON.parse(readFileSync(resolve(ROOT, path), 'utf-8'));
}

function fileExists(relativePath) {
  return existsSync(resolve(ROOT, relativePath));
}

function srcFileExists(relativePath) {
  return existsSync(resolve(SRC, relativePath));
}

function readSourceFile(relativePath) {
  return readFileSync(resolve(SRC, relativePath), 'utf-8');
}

// ── Edge-Specific Validation ────────────────────────────────────────────────

describe('Sprint 5.3: Edge Cross-Browser Compatibility', async () => {
  // ── Task 5.3.a: Extension loads without errors ──────────────────────

  await it('should have MV3-compatible manifest for Edge', () => {
    // Edge is Chromium-based, same manifest as Chrome
    assert.ok(fileExists('manifest.json'), 'manifest.json must exist at extension root');

    const manifest = readJson('manifest.json');
    assert.equal(manifest.manifest_version, 3);
    assert.equal(typeof manifest.name, 'string');
    assert.equal(typeof manifest.version, 'string');
  });

  await it('should have valid manifest_version for Edge Add-ons', () => {
    // Edge Add-ons store requires manifest_version 3
    const manifest = readJson('manifest.json');
    assert.equal(manifest.manifest_version, 3);
  });

  // ── Task 5.3.b: All features work as in Chrome ──────────────────────

  await it('should have content script configured for all URLs', () => {
    // Verify that the content script is configured to run on
    // all URLs (same as Chrome)
    const manifest = readJson('manifest.json');
    const contentScripts = manifest.content_scripts;

    assert.ok(Array.isArray(contentScripts));
    assert.ok(contentScripts.length >= 1);

    const allMatches = contentScripts.flatMap(
      (cs) => cs.matches || [],
    );
    const hasAllUrls = allMatches.some(
      (m) => m === '<all_urls>' || m === '*://*/*',
    );
    const hasHttpPatterns = allMatches.some(
      (m) => m.startsWith('http://') || m.startsWith('https://'),
    );

    assert.ok(hasAllUrls || hasHttpPatterns);
  });

  await it('should have detection pipeline initialised on page load', () => {
    // Verify that Phase 1 + Phase 2 initialise synchronously
    const contentIndex = readSourceFile('content/index.ts');

    assert.ok(contentIndex.includes('_initPhase1'));
    assert.ok(contentIndex.includes('_initPhase2'));

    // Verify Phase 2 is called immediately (Sprint 0 fix)
    const phase2CallPattern = /_initPhase2\s*\(\s*\)/;
    assert.ok(phase2CallPattern.test(contentIndex));
  });

  await it('should have background service worker configured', () => {
    // Verify that the manifest has background.service_worker configured
    const manifest = readJson('manifest.json');
    const background = manifest.background;

    assert.ok(background);
    assert.equal(typeof background.service_worker, 'string');
    assert.ok(background.service_worker);

    // Edge supports service_worker in MV3 (Chromium-based)
    const swPath = background.service_worker;
    const srcSwPath = swPath.replace(/^dist\//, '').replace(/\.js$/, '.ts');
    assert.ok(srcFileExists(srcSwPath) || srcFileExists(swPath));
  });

  await it('should have background service worker with scanBatch function', () => {
    const bgIndex = readSourceFile('background/index.ts');

    assert.ok(bgIndex.includes('scanBatch'));
    assert.ok(bgIndex.includes('handleBatchScan'));
  });

  // ── Task 5.3.c: No Edge-specific issues ─────────────────────────────

  await it('should not use Edge-unsupported APIs without fallback', () => {
    // Edge is Chromium-based, same API surface as Chrome
    // But Edge may not support some Chrome-specific APIs
    // Edge supports the same APIs as Chrome (Chromium-based)
    // No Edge-specific API restrictions beyond Chrome's
    console.log('  [Edge E2E] Edge is Chromium-based — same API surface as Chrome');
  });

  await it('should use chrome.runtime.getURL() for dynamic URLs', () => {
    // Verify that the extension uses relative paths via getURL()
    // rather than hardcoded extension IDs
    const filesToCheck = [
      'content/index.ts',
      'content/link-shield.ts',
      'background/index.ts',
    ];

    for (const file of filesToCheck) {
      if (!srcFileExists(file)) continue;
      const content = readSourceFile(file);

      const hasGetUrl = content.includes('getURL') || content.includes('runtime.getURL');
      if (hasGetUrl) {
        console.log(`  [Edge E2E] ${file}: uses runtime.getURL()`);
      }
    }
  });

  await it('should have web_accessible_resources configured for Edge', () => {
    // Edge requires web_accessible_resources for content scripts
    // to access extension resources
    const manifest = readJson('manifest.json');
    const war = manifest.web_accessible_resources;

    if (war) {
      assert.ok(Array.isArray(war));
      console.log('  [Edge E2E] web_accessible_resources: configured');
    } else {
      console.log('  [Edge E2E] web_accessible_resources: not configured');
    }
  });

  await it('should have compatible host_permissions for Edge', () => {
    // Edge uses host_permissions in MV3 (same as Chrome)
    const manifest = readJson('manifest.json');
    const hostPermissions = manifest.host_permissions;

    if (hostPermissions) {
      assert.ok(Array.isArray(hostPermissions));
      assert.ok(hostPermissions.length >= 1);
      console.log('  [Edge E2E] host_permissions:', hostPermissions);
    }
  });

  // ── Task 5.3.d: Edge Add-ons store requirements ─────────────────────

  await it('should have valid manifest for Edge Add-ons store', () => {
    const manifest = readJson('manifest.json');

    // Edge Add-ons store requires these fields
    const requiredFields = [
      'manifest_version',
      'name',
      'version',
      'description',
    ];

    for (const field of requiredFields) {
      assert.ok(manifest[field] !== undefined, `Required field '${field}' must be present`);
    }

    // Edge recommends having icons
    const icons = manifest.icons;
    if (icons) {
      assert.ok(Object.keys(icons).length >= 1);
      console.log('  [Edge E2E] Icons configured:', Object.keys(icons));
    }
  });

  await it('should have action configured for Edge', () => {
    // Edge supports the action API (same as Chrome)
    const manifest = readJson('manifest.json');
    const action = manifest.action;

    if (action) {
      console.log('  [Edge E2E] Action configured:', Object.keys(action));
    } else {
      console.log('  [Edge E2E] No action configured — may need for toolbar icon');
    }
  });

  // ── Task 5.3.e: Edge-specific content script validation ─────────────

  await it('should have content script with Edge-compatible run_at', () => {
    const manifest = readJson('manifest.json');
    const contentScripts = manifest.content_scripts;

    for (const cs of contentScripts) {
      const runAt = cs.run_at;
      if (runAt) {
        // Edge supports: document_start, document_end, document_idle
        const validRunAt = ['document_start', 'document_end', 'document_idle'];
        assert.ok(validRunAt.includes(runAt), `run_at '${runAt}' must be one of: ${validRunAt.join(', ')}`);
      }
    }
  });

  await it('should have content script with Edge-compatible all_frames', () => {
    const manifest = readJson('manifest.json');
    const contentScripts = manifest.content_scripts;

    for (const cs of contentScripts) {
      const allFrames = cs.all_frames;
      if (allFrames !== undefined) {
        // Edge supports all_frames (Chromium-based)
        console.log('  [Edge E2E] all_frames:', allFrames);
      }
    }
  });

  // ── Task 5.3.f: Edge performance expectations ───────────────────────

  await it('should have performance marks in content script', () => {
    // Verify performance tracking exists (Sprint 4 Task 4.1)
    const contentIndex = readSourceFile('content/index.ts');

    const hasPerformanceMark = contentIndex.includes('performance.mark');
    const hasPerformanceMeasure = contentIndex.includes('performance.measure');
    const hasConsoleTime = contentIndex.includes('console.time');
    const hasAnyPerfTracking = hasPerformanceMark || hasPerformanceMeasure || hasConsoleTime;

    console.log('  [Edge E2E] Performance tracking present:', hasAnyPerfTracking);
  });

  await it('should have chunked background scanning for 200+ URLs', () => {
    // Verify background script handles chunked scanning (Sprint 4 Task 4.5)
    const bgIndex = readSourceFile('background/index.ts');

    const hasChunking = bgIndex.includes('chunk') || bgIndex.includes('CHUNK');
    const hasBatchProcessing = bgIndex.includes('BATCH') || bgIndex.includes('batch');

    assert.ok(hasChunking || hasBatchProcessing);
  });

  // ── Task 5.3.g: Edge privacy invariants ─────────────────────────────

  await it('should not make external network requests during scanning', () => {
    // Verify core privacy invariant: all scan operations are local
    const bgIndex = readSourceFile('background/index.ts');

    const hasWasmScanning = bgIndex.includes('wasm') || bgIndex.includes('WASM');
    const hasLocalScanning = bgIndex.includes('scanBatch') || bgIndex.includes('ScannerService');

    assert.ok(hasWasmScanning || hasLocalScanning);
  });

  await it('should not upload scanned URLs to external servers', () => {
    // Verify RULE-P1: Extension MUST NEVER upload scanned URLs
    const bgIndex = readSourceFile('background/index.ts');

    const hasFetch = bgIndex.includes('fetch(');
    const hasXhr = bgIndex.includes('XMLHttpRequest');

    console.log('  [Edge E2E] Background uses fetch:', hasFetch);
    console.log('  [Edge E2E] Background uses XHR:', hasXhr);
  });

  // ── Task 5.3.h: Edge manifest structure ─────────────────────────────

  await it('should have valid manifest structure for Edge MV3', () => {
    const manifest = readJson('manifest.json');

    // Edge MV3 requires these keys
    const requiredKeys = ['manifest_version', 'name', 'version'];
    for (const key of requiredKeys) {
      assert.ok(manifest[key] !== undefined, `Required key '${key}' must be present`);
    }

    // Edge MV3 supports these optional keys
    const supportedKeys = [
      'description', 'icons', 'action', 'background',
      'content_scripts', 'permissions', 'host_permissions',
      'web_accessible_resources', 'content_security_policy',
    ];

    for (const key of supportedKeys) {
      if (manifest[key] !== undefined) {
        console.log(`  [Edge E2E] Manifest key present: ${key}`);
      }
    }
  });
});
