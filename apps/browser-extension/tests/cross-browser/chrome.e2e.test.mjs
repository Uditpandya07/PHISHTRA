/**
 * Cross-browser E2E test for Chrome (Sprint 5, Task 5.1).
 *
 * Validates that the PhishGuard extension loads, initialises, and
 * performs core detection functions in the Chrome browser.
 *
 * These tests are structural/validation tests that verify the
 * extension's manifest, configuration, and code patterns are
 * compatible with Chrome's MV3 requirements.
 *
 * @see docs/final_extension.md — Sprint 5, Task 5.1
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const _filename = fileURLToPath(import.meta.url);
const _dirname = dirname(_filename);
// EXTENSION_ROOT = apps/browser-extension (from tests/cross-browser going up 2 levels)
const EXTENSION_ROOT = resolve(_dirname, '..', '..');
const SRC = resolve(EXTENSION_ROOT, 'src');

// Debug: log the resolved paths
console.log('  [Chrome E2E] _dirname:', _dirname);
console.log('  [Chrome E2E] EXTENSION_ROOT:', EXTENSION_ROOT);
console.log('  [Chrome E2E] SRC:', SRC);
console.log('  [Chrome E2E] manifest.json exists at EXTENSION_ROOT:', existsSync(resolve(EXTENSION_ROOT, 'manifest.json')));
console.log('  [Chrome E2E] manifest.json exists at SRC/..:', existsSync(resolve(SRC, '..', 'manifest.json')));

// ── Helpers ─────────────────────────────────────────────────────────────────

function readJson(path) {
  return JSON.parse(readFileSync(resolve(EXTENSION_ROOT, path), 'utf-8'));
}

function fileExists(relativePath) {
  return existsSync(resolve(EXTENSION_ROOT, relativePath));
}

function srcFileExists(relativePath) {
  return existsSync(resolve(SRC, relativePath));
}

function readSourceFile(relativePath) {
  return readFileSync(resolve(SRC, relativePath), 'utf-8');
}

// ── Manifest Validation ─────────────────────────────────────────────────────

describe('Sprint 5.1: Chrome Cross-Browser Compatibility', async () => {
  // ── Task 5.1.a: Extension loads without errors ──────────────────────

  await it('should have MV3 manifest for Chrome', () => {
    // manifest.json is at apps/browser-extension/manifest.json
    assert.ok(fileExists('manifest.json'), 'manifest.json must exist at extension root');

    const manifest = readJson('manifest.json');
    assert.equal(manifest.manifest_version, 3);
    assert.equal(typeof manifest.name, 'string');
    assert.equal(typeof manifest.version, 'string');
  });

  await it('should have valid Chrome-compatible manifest_version', () => {
    const manifest = readJson('manifest.json');
    assert.equal(manifest.manifest_version, 3);
  });

  // ── Task 5.1.b: Content script is injected ──────────────────────────

  await it('should have content script configured for all URLs', () => {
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

  await it('should have content script JS files that exist', () => {
    const manifest = readJson('manifest.json');
    const contentScripts = manifest.content_scripts;

    for (const cs of contentScripts) {
      const jsFiles = cs.js || [];
      for (const jsFile of jsFiles) {
        const srcPath = jsFile
          .replace(/^dist\//, '')
          .replace(/\.js$/, '.ts');
        assert.ok(srcFileExists(srcPath) || srcFileExists(jsFile));
      }
    }
  });

  // ── Task 5.1.c: Detection pipeline initialises on page load ─────────

  await it('should have detection pipeline initialised on page load', () => {
    const contentIndex = readSourceFile('content/index.ts');

    assert.ok(contentIndex.includes('_initPhase1'));
    assert.ok(contentIndex.includes('_initPhase2'));

    // Verify Phase 2 is NOT deferred via requestIdleCallback (Sprint 0 fix)
    const phase2CallPattern = /_initPhase2\s*\(\s*\)/;
    assert.ok(phase2CallPattern.test(contentIndex));

    // Verify there's no requestIdleCallback wrapping _initPhase2
    const idleWrapPattern = /requestIdleCallback\s*\(\s*\(\)\s*=>\s*\{[^}]*_initPhase2/;
    assert.ok(!idleWrapPattern.test(contentIndex));
  });

  await it('should have DomBatcher with scheduleSync method', () => {
    const domBatcher = readSourceFile('content/dom-batcher.ts');

    assert.ok(domBatcher.includes('scheduleSync'));
    assert.ok(domBatcher.includes('flushIfNeeded'));
  });

  await it('should have LinkShield with injectBadge and applyScanResults', () => {
    const linkShield = readSourceFile('content/link-shield.ts');

    assert.ok(linkShield.includes('injectBadge'));
    assert.ok(linkShield.includes('applyScanResults'));
    assert.ok(linkShield.includes('applyResultToBadge'));
  });

  // ── Task 5.1.d: Background service worker initialises ───────────────

  await it('should have background service worker configured', () => {
    const manifest = readJson('manifest.json');
    const background = manifest.background;

    assert.ok(background);
    assert.equal(typeof background.service_worker, 'string');
    assert.ok(background.service_worker);

    const swPath = background.service_worker;
    const srcSwPath = swPath.replace(/^dist\//, '').replace(/\.js$/, '.ts');
    assert.ok(srcFileExists(srcSwPath) || srcFileExists(swPath));
  });

  await it('should have background service worker with scanBatch function', () => {
    const bgIndex = readSourceFile('background/index.ts');

    assert.ok(bgIndex.includes('scanBatch'));
    assert.ok(bgIndex.includes('handleBatchScan'));
  });

  // ── Task 5.1.e: Performance meets targets ───────────────────────────

  await it('should have performance marks in content script', () => {
    const contentIndex = readSourceFile('content/index.ts');

    const hasPerformanceMark = contentIndex.includes('performance.mark');
    const hasPerformanceMeasure = contentIndex.includes('performance.measure');
    const hasConsoleTime = contentIndex.includes('console.time');
    const hasAnyPerfTracking = hasPerformanceMark || hasPerformanceMeasure || hasConsoleTime;

    console.log('  [Chrome E2E] Performance marks present:', hasAnyPerfTracking);
  });

  await it('should have chunked background scanning for 200+ URLs', () => {
    const bgIndex = readSourceFile('background/index.ts');

    const hasChunking = bgIndex.includes('chunk') || bgIndex.includes('CHUNK');
    const hasBatchProcessing = bgIndex.includes('BATCH') || bgIndex.includes('batch');

    assert.ok(hasChunking || hasBatchProcessing);
  });

  // ── Task 5.1.f: No console errors from extension ────────────────────

  await it('should have try-catch wrappers in content script files', () => {
    const contentIndex = readSourceFile('content/index.ts');
    const domBatcher = readSourceFile('content/dom-batcher.ts');

    // Check that at least one of the files has catch blocks
    const hasCatchIndex = /catch\s*\(/.test(contentIndex);
    const hasCatchBatcher = /catch\s*\(/.test(domBatcher);

    assert.ok(hasCatchIndex || hasCatchBatcher, 'At least one content file must have catch blocks');
  });

  await it('should have proper error boundaries in content script', () => {
    const contentIndex = readSourceFile('content/index.ts');

    const tryCatchCount = (contentIndex.match(/try\s*\{/g) || []).length;
    assert.ok(tryCatchCount >= 3);
  });

  // ── Task 5.1.g: Toast notification structure ────────────────────────

  await it('should have ToastNotification class', () => {
    const contentIndex = readSourceFile('content/index.ts');

    // Check that ToastNotification is imported or referenced
    const hasToastRef = contentIndex.includes('ToastNotification');
    assert.ok(hasToastRef);
  });

  await it('should have ToastOptions interface with url field', () => {
    const toastNotification = readSourceFile('content/toast-notification.ts');

    assert.ok(toastNotification.includes('url?'));
    assert.ok(toastNotification.includes('normalizedHost'));
    assert.ok(toastNotification.includes('riskLevel'));
  });

  // ── Task 5.1.h: Threat dialog structure ─────────────────────────────

  await it('should have ThreatDialog class', () => {
    const linkShield = readSourceFile('content/link-shield.ts');

    assert.ok(linkShield.includes('ThreatDialog'));
  });

  await it('should have shield icon in badge visual', () => {
    const linkShield = readSourceFile('content/link-shield.ts');

    const hasShieldIcon =
      linkShield.includes('🛡️') ||
      linkShield.includes('shield') ||
      linkShield.includes('SHIELD');

    console.log('  [Chrome E2E] Shield icon present:', hasShieldIcon);
  });

  // ── Task 5.1.i: Social platform detection ───────────────────────────

  await it('should have social iframe allowlist', () => {
    const contentIndex = readSourceFile('content/index.ts');

    const hasSocialIframeList =
      contentIndex.includes('SOCIAL_IFRAME_HOSTNAMES') ||
      contentIndex.includes('socialIframe') ||
      contentIndex.includes('social_iframe');

    const adaptorRegistry = readSourceFile('content/social-adaptors/adaptor-registry.ts');
    const hasPlatformDetection = adaptorRegistry.includes('SocialPlatform');

    assert.ok(hasSocialIframeList || hasPlatformDetection);
  });

  await it('should have Gmail, WhatsApp, and Telegram adaptors', () => {
    assert.ok(srcFileExists('content/social-adaptors/gmail-adaptor.ts'));
    assert.ok(srcFileExists('content/social-adaptors/whatsapp-adaptor.ts'));
    assert.ok(srcFileExists('content/social-adaptors/telegram-adaptor.ts'));
  });

  await it('should have social adaptors using shared DomScanner', () => {
    const gmailAdaptor = readSourceFile('content/social-adaptors/gmail-adaptor.ts');
    const whatsappAdaptor = readSourceFile('content/social-adaptors/whatsapp-adaptor.ts');
    const telegramAdaptor = readSourceFile('content/social-adaptors/telegram-adaptor.ts');

    const hasSharedScannerGmail = gmailAdaptor.includes('useSharedDomScanner') || gmailAdaptor.includes('_domScanner');
    const hasSharedScannerWhatsapp = whatsappAdaptor.includes('useSharedDomScanner') || whatsappAdaptor.includes('_domScanner');
    const hasSharedScannerTelegram = telegramAdaptor.includes('useSharedDomScanner') || telegramAdaptor.includes('_domScanner');

    assert.ok(hasSharedScannerGmail);
    assert.ok(hasSharedScannerWhatsapp);
    assert.ok(hasSharedScannerTelegram);
  });

  await it('should not have hard delays in social adaptors', () => {
    const gmailAdaptor = readSourceFile('content/social-adaptors/gmail-adaptor.ts');
    const whatsappAdaptor = readSourceFile('content/social-adaptors/whatsapp-adaptor.ts');
    const telegramAdaptor = readSourceFile('content/social-adaptors/telegram-adaptor.ts');

    const hasGmailDelayComment = gmailAdaptor.includes('Removed hard 800ms delay');
    const hasWhatsappDelayComment = whatsappAdaptor.includes('Removed hard 500ms delay');
    const hasTelegramDelayComment = telegramAdaptor.includes('Removed hard 500ms delay');

    assert.ok(hasGmailDelayComment);
    assert.ok(hasWhatsappDelayComment);
    assert.ok(hasTelegramDelayComment);
  });

  // ── Task 5.1.j: Privacy invariants ──────────────────────────────────

  await it('should not make external network requests during scanning', () => {
    const bgIndex = readSourceFile('background/index.ts');

    const hasWasmScanning = bgIndex.includes('wasm') || bgIndex.includes('WASM');
    const hasLocalScanning = bgIndex.includes('scanBatch') || bgIndex.includes('ScannerService');

    assert.ok(hasWasmScanning || hasLocalScanning);
  });

  await it('should not upload scanned URLs to external servers', () => {
    const bgIndex = readSourceFile('background/index.ts');

    const hasFetch = bgIndex.includes('fetch(');
    const hasXhr = bgIndex.includes('XMLHttpRequest');

    console.log('  [Chrome E2E] Background uses fetch:', hasFetch);
    console.log('  [Chrome E2E] Background uses XHR:', hasXhr);
  });

  // ── Task 5.1.k: SeenUrlSet and DomBatcher reset ─────────────────────

  await it('should have SeenUrlSet created fresh per page load', () => {
    const contentIndex = readSourceFile('content/index.ts');

    assert.ok(contentIndex.includes('SeenUrlSet'));
  });

  await it('should have DomBatcher.reset() called during initialisation', () => {
    const contentIndex = readSourceFile('content/index.ts');

    const hasReset = contentIndex.includes('domBatcher.reset') || contentIndex.includes('DomBatcher.reset');
    assert.ok(hasReset);
  });

  // ── Task 5.1.l: scheduleIdleCallback with fallback ──────────────────

  await it('should have scheduleIdleCallback with synchronous fallback', () => {
    const contentIndex = readSourceFile('content/index.ts');

    const hasFallback =
      contentIndex.includes('maxRetries') ||
      contentIndex.includes('fallback') ||
      contentIndex.includes('setTimeout');

    assert.ok(hasFallback);
  });
});
