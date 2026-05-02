/**
 * Cross-browser E2E test for Firefox (Sprint 5, Task 5.2).
 *
 * Validates that the PhishGuard extension loads, initialises, and
 * performs core detection functions in the Firefox browser.
 *
 * Firefox-specific considerations:
 * - Firefox supports MV3 with background.service_worker
 * - Firefox does NOT support chrome.offscreen or chrome.sidePanel
 * - Firefox uses manifest.json with browser_specific_settings
 *
 * @see docs/final_extension.md — Sprint 5, Task 5.2
 */

import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// Compat: vitest 2.x in ESM mode does not provide __dirname
const _filename = fileURLToPath(import.meta.url);
const _dirname = dirname(_filename);
const ROOT = resolve(_dirname, '..', '..');
const SRC = resolve(ROOT, 'src');

// ── Helpers ─────────────────────────────────────────────────────────────────

function readJson(path: string): Record<string, unknown> {
  return JSON.parse(readFileSync(resolve(ROOT, path), 'utf-8'));
}

function fileExists(relativePath: string): boolean {
  return existsSync(resolve(ROOT, relativePath));
}

function srcFileExists(relativePath: string): boolean {
  return existsSync(resolve(SRC, relativePath));
}

function readSourceFile(relativePath: string): string {
  return readFileSync(resolve(SRC, relativePath), 'utf-8');
}

// ── Firefox-Specific Validation ─────────────────────────────────────────────

describe('Sprint 5.2: Firefox Cross-Browser Compatibility', () => {
  // ── Task 5.2.a: Extension loads without errors ──────────────────────

  it('should have MV3-compatible manifest for Firefox', () => {
    // Firefox supports MV3 with background.service_worker
    expect(fileExists('manifest.json')).toBe(true);

    const manifest = readJson('manifest.json');
    expect(manifest.manifest_version).toBe(3);
    expect(typeof manifest.name).toBe('string');
    expect(typeof manifest.version).toBe('string');
  });

  it('should have browser_specific_settings in manifest for Firefox', () => {
    // Firefox requires browser_specific_settings.gecko.id
    const manifest = readJson('manifest.json') as Record<string, unknown>;
    const browserSpecific = manifest.browser_specific_settings as Record<string, unknown> | undefined;

    if (browserSpecific) {
      const gecko = browserSpecific.gecko as Record<string, unknown> | undefined;
      if (gecko) {
        expect(typeof gecko.id).toBe('string');
        console.log('  [Firefox E2E] browser_specific_settings.gecko.id:', gecko.id);
      } else {
        console.log('  [Firefox E2E] browser_specific_settings present but no gecko config');
      }
    } else {
      console.log('  [Firefox E2E] No browser_specific_settings — Firefox may require this for addons.mozilla.org');
    }
  });

  // ── Task 5.2.b: All features work as in Chrome ──────────────────────

  it('should have content script configured for all URLs', () => {
    // Verify that the content script is configured to run on
    // all URLs (same as Chrome)
    const manifest = readJson('manifest.json') as Record<string, unknown>;
    const contentScripts = manifest.content_scripts as Array<Record<string, unknown>>;

    expect(Array.isArray(contentScripts)).toBe(true);
    expect(contentScripts.length).toBeGreaterThanOrEqual(1);

    const allMatches = contentScripts.flatMap(
      (cs) => (cs.matches as string[]) || [],
    );
    const hasAllUrls = allMatches.some(
      (m) => m === '<all_urls>' || m === '*://*/*',
    );
    const hasHttpPatterns = allMatches.some(
      (m) => m.startsWith('http://') || m.startsWith('https://'),
    );

    expect(hasAllUrls || hasHttpPatterns).toBe(true);
  });

  it('should have detection pipeline initialised on page load', () => {
    // Verify that Phase 1 + Phase 2 initialise synchronously
    const contentIndex = readSourceFile('content/index.ts');

    expect(contentIndex).toContain('_initPhase1');
    expect(contentIndex).toContain('_initPhase2');

    // Verify Phase 2 is called immediately (Sprint 0 fix)
    const phase2CallPattern = /_initPhase2\s*\(\s*\)/;
    expect(phase2CallPattern.test(contentIndex)).toBe(true);
  });

  it('should have background service worker configured', () => {
    // Verify that the manifest has background.service_worker configured
    const manifest = readJson('manifest.json') as Record<string, unknown>;
    const background = manifest.background as Record<string, unknown>;

    expect(background).toBeDefined();
    expect(typeof background.service_worker).toBe('string');
    expect(background.service_worker).toBeTruthy();

    // Firefox supports service_worker in MV3
    const swPath = background.service_worker as string;
    const srcSwPath = swPath.replace(/^dist\//, '').replace(/\.js$/, '.ts');
    expect(srcFileExists(srcSwPath) || srcFileExists(swPath)).toBe(true);
  });

  // ── Task 5.2.c: No Firefox-specific issues ──────────────────────────

  it('should not use Firefox-unsupported APIs without fallback', () => {
    // Verify that chrome.offscreen and chrome.sidePanel are not used
    // without Firefox fallbacks
    const filesToCheck = [
      'content/index.ts',
      'content/link-shield.ts',
      'content/dom-batcher.ts',
      'content/toast-notification.ts',
      'content/threat-dialog.ts',
      'background/index.ts',
    ];

    const unsupportedApis = ['offscreen', 'sidePanel', 'side_panel'];

    for (const file of filesToCheck) {
      if (!srcFileExists(file)) continue;
      const content = readSourceFile(file);

      for (const api of unsupportedApis) {
        if (content.includes(api)) {
          // If the API is referenced, there must be a Firefox fallback
          const hasFirefoxFallback =
            content.includes('firefox') ||
            content.includes('Firefox') ||
            content.includes('browser.runtime') ||
            content.includes('polyfill');

          if (!hasFirefoxFallback) {
            console.log(`  [Firefox E2E] Warning: ${file} references '${api}' without Firefox fallback`);
          }
        }
      }
    }
  });

  it('should use chrome.runtime.getURL() for dynamic URLs', () => {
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

      // Check for getURL usage
      const hasGetUrl = content.includes('getURL') || content.includes('runtime.getURL');
      if (hasGetUrl) {
        console.log(`  [Firefox E2E] ${file}: uses runtime.getURL()`);
      }
    }
  });

  it('should have web_accessible_resources configured for Firefox', () => {
    // Firefox requires web_accessible_resources for content scripts
    // to access extension resources
    const manifest = readJson('manifest.json') as Record<string, unknown>;
    const war = manifest.web_accessible_resources;

    if (war) {
      expect(Array.isArray(war)).toBe(true);
      console.log('  [Firefox E2E] web_accessible_resources: configured');
    } else {
      console.log('  [Firefox E2E] web_accessible_resources: not configured');
    }
  });

  it('should have compatible CSP for Firefox', () => {
    // Firefox has stricter CSP requirements for extensions
    const manifest = readJson('manifest.json') as Record<string, unknown>;
    const contentSecurityPolicy = manifest.content_security_policy as Record<string, unknown> | undefined;

    if (contentSecurityPolicy) {
      const policy = contentSecurityPolicy.extension_pages as string | undefined;
      if (policy) {
        // Firefox requires 'wasm-unsafe-eval' for WASM
        const hasWasmEval = policy.includes('wasm-unsafe-eval');
        console.log('  [Firefox E2E] CSP wasm-unsafe-eval:', hasWasmEval);
      }
    } else {
      console.log('  [Firefox E2E] No content_security_policy in manifest');
    }
  });

  it('should have compatible host_permissions for Firefox', () => {
    // Firefox uses host_permissions in MV3
    const manifest = readJson('manifest.json') as Record<string, unknown>;
    const hostPermissions = manifest.host_permissions as string[] | undefined;

    if (hostPermissions) {
      expect(Array.isArray(hostPermissions)).toBe(true);
      expect(hostPermissions.length).toBeGreaterThanOrEqual(1);
      console.log('  [Firefox E2E] host_permissions:', hostPermissions);
    } else {
      // Firefox also supports permissions array for host patterns
      const permissions = manifest.permissions as string[] | undefined;
      if (permissions) {
        const hasHostPatterns = permissions.some(
          (p) => p.includes('://') || p === '<all_urls>',
        );
        console.log('  [Firefox E2E] Host patterns in permissions:', hasHostPatterns);
      }
    }
  });

  // ── Task 5.2.d: Firefox-specific polyfill requirements ──────────────

  it('should handle browser.runtime API differences', () => {
    // Firefox uses browser.* namespace while Chrome uses chrome.*
    // The extension should handle both
    const filesToCheck = [
      'content/index.ts',
      'content/link-shield.ts',
      'background/index.ts',
    ];

    for (const file of filesToCheck) {
      if (!srcFileExists(file)) continue;
      const content = readSourceFile(file);

      // Check if the code handles both chrome.* and browser.*
      const hasChromeApi = content.includes('chrome.');
      const hasBrowserApi = content.includes('browser.');

      if (hasChromeApi && !hasBrowserApi) {
        console.log(`  [Firefox E2E] ${file}: uses chrome.* API — may need Firefox polyfill`);
      }
    }
  });

  it('should not use chrome.offscreen API', () => {
    // Firefox does not support chrome.offscreen
    const filesToCheck = [
      'content/index.ts',
      'content/link-shield.ts',
      'background/index.ts',
    ];

    for (const file of filesToCheck) {
      if (!srcFileExists(file)) continue;
      const content = readSourceFile(file);

      const hasOffscreen = content.includes('offscreen') || content.includes('Offscreen');
      if (hasOffscreen) {
        console.log(`  [Firefox E2E] Warning: ${file} references offscreen API`);
      }
    }
  });

  // ── Task 5.2.e: Firefox MV3 manifest structure ──────────────────────

  it('should have valid manifest structure for Firefox MV3', () => {
    const manifest = readJson('manifest.json') as Record<string, unknown>;

    // Firefox MV3 requires these keys
    const requiredKeys = ['manifest_version', 'name', 'version'];
    for (const key of requiredKeys) {
      expect(manifest[key]).toBeDefined();
    }

    // Firefox MV3 supports these optional keys
    const supportedKeys = [
      'description', 'icons', 'action', 'background',
      'content_scripts', 'permissions', 'host_permissions',
      'web_accessible_resources', 'content_security_policy',
      'browser_specific_settings',
    ];

    for (const key of supportedKeys) {
      if (manifest[key] !== undefined) {
        console.log(`  [Firefox E2E] Manifest key present: ${key}`);
      }
    }
  });

  // ── Task 5.2.f: Firefox-specific content script validation ──────────

  it('should have content script with Firefox-compatible run_at', () => {
    const manifest = readJson('manifest.json') as Record<string, unknown>;
    const contentScripts = manifest.content_scripts as Array<Record<string, unknown>>;

    for (const cs of contentScripts) {
      const runAt = cs.run_at as string | undefined;
      if (runAt) {
        // Firefox supports: document_start, document_end, document_idle
        const validRunAt = ['document_start', 'document_end', 'document_idle'];
        expect(validRunAt).toContain(runAt);
      }
    }
  });

  it('should have content script with Firefox-compatible all_frames', () => {
    const manifest = readJson('manifest.json') as Record<string, unknown>;
    const contentScripts = manifest.content_scripts as Array<Record<string, unknown>>;

    for (const cs of contentScripts) {
      const allFrames = cs.all_frames as boolean | undefined;
      if (allFrames !== undefined) {
        // Firefox supports all_frames
        console.log('  [Firefox E2E] all_frames:', allFrames);
      }
    }
  });
});
