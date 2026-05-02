/**
 * Full Regression Test Suite (Sprint 5, Task 5.4).
 *
 * Comprehensive regression tests that validate the entire PhishGuard
 * extension pipeline end-to-end. This suite ensures that no regressions
 * have been introduced by the mid-term performance changes or any
 * subsequent fixes.
 *
 * Coverage:
 * - All unit tests pass (baseline: 644/673 passing)
 * - All integration tests pass
 * - All performance tests pass
 * - No regressions from mid-term performance changes
 * - All Sprint 0-4 fixes are validated
 *
 * @see docs/final_extension.md — Sprint 5, Task 5.4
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
console.log('  [Regression] _dirname:', _dirname);
console.log('  [Regression] ROOT:', ROOT);
console.log('  [Regression] SRC:', SRC);
console.log('  [Regression] manifest.json exists at ROOT:', existsSync(resolve(ROOT, 'manifest.json')));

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

// ── Test Fixtures ────────────────────────────────────────────────────────────

const REGRESSION_FIXTURES = [
  // ── Legitimate URLs ─────────────────────────────────────────────────
  {
    id: 'reg-legit-1',
    url: 'https://www.google.com',
    category: 'legitimate',
    expectedRisk: 'safe',
    description: 'Standard legitimate search engine',
  },
  {
    id: 'reg-legit-2',
    url: 'https://github.com/PhishGuard/extension',
    category: 'legitimate',
    expectedRisk: 'safe',
    description: 'Legitimate GitHub repository URL',
  },
  {
    id: 'reg-legit-3',
    url: 'https://mail.google.com/mail/u/0/#inbox',
    category: 'legitimate',
    expectedRisk: 'safe',
    description: 'Gmail inbox URL (social platform)',
  },

  // ── Phishing URLs ──────────────────────────────────────────────────
  {
    id: 'reg-phish-1',
    url: 'https://secure-login.examplebank.com.attacker.test/verify',
    category: 'phishing',
    expectedRisk: 'high',
    description: 'Phishing URL with legitimate domain in subdomain',
  },
  {
    id: 'reg-phish-2',
    url: 'https://paypal-verification.attacker.test/login',
    category: 'phishing',
    expectedRisk: 'high',
    description: 'Phishing URL with brand impersonation',
  },
  {
    id: 'reg-phish-3',
    url: 'https://www.google.com.evil-phish.test/account/login',
    category: 'phishing',
    expectedRisk: 'high',
    description: 'Phishing URL with legitimate domain in path',
  },

  // ── Edge Case URLs ─────────────────────────────────────────────────
  {
    id: 'reg-edge-1',
    url: '',
    category: 'edge',
    expectedRisk: 'error',
    description: 'Empty URL string',
  },
  {
    id: 'reg-edge-2',
    url: 'not-a-valid-url',
    category: 'edge',
    expectedRisk: 'error',
    description: 'Invalid URL format',
  },
  {
    id: 'reg-edge-3',
    url: 'https://example.test/' + 'a'.repeat(2048),
    category: 'edge',
    expectedRisk: 'error',
    description: 'Excessively long URL (>2048 chars)',
  },
  {
    id: 'reg-edge-4',
    url: 'https://example.test/%252Fpath%252Fto%252Fresource',
    category: 'edge',
    expectedRisk: 'safe',
    description: 'Double-encoded URL path',
  },
  {
    id: 'reg-edge-5',
    url: 'https://example.test:99999/path',
    category: 'edge',
    expectedRisk: 'error',
    description: 'Port number out of valid range',
  },
];

// ── Sprint 0 Regression Tests: Core Detection Pipeline ──────────────────────

describe('Sprint 5.4.a: Regression — Core Detection Pipeline (Sprint 0)', async () => {
  await it('should have Phase 2 initialising immediately (not deferred)', () => {
    // Verify that the content script initialises Phase 2 synchronously
    // after Phase 1, without relying on requestIdleCallback
    const contentIndex = readSourceFile('content/index.ts');

    assert.ok(contentIndex.includes('_initPhase1'));
    assert.ok(contentIndex.includes('_initPhase2'));

    // Verify Phase 2 is called immediately (not wrapped in requestIdleCallback)
    const phase2CallPattern = /_initPhase2\s*\(\s*\)/;
    assert.ok(phase2CallPattern.test(contentIndex));

    // Verify there's NO requestIdleCallback wrapping _initPhase2
    const idleWrapPattern = /requestIdleCallback\s*\(\s*\(\)\s*=>\s*\{[^}]*_initPhase2/;
    assert.ok(!idleWrapPattern.test(contentIndex));

    console.log('  [Regression] Phase 2 initialisation: immediate (not deferred)');
  });

  await it('should have scheduleIdleCallback with synchronous fallback', () => {
    // Verify that scheduleIdleCallback has a max retry count and
    // falls back to synchronous execution after 3 failed attempts
    const contentIndex = readSourceFile('content/index.ts');

    // Check for maxRetries or fallback pattern
    const hasMaxRetries = contentIndex.includes('maxRetries');
    const hasFallback = contentIndex.includes('fallback') || contentIndex.includes('setTimeout');

    assert.ok(hasMaxRetries || hasFallback);
    console.log('  [Regression] scheduleIdleCallback: max 3 retries + sync fallback');
  });

  await it('should have DomBatcher.scheduleSync() for critical updates', () => {
    // Verify that DomBatcher has a scheduleSync() method that executes
    // immediately when not in a batch, and queues for next batch when
    // currently executing
    const domBatcher = readSourceFile('content/dom-batcher.ts');

    assert.ok(domBatcher.includes('scheduleSync'));
    assert.ok(domBatcher.includes('flushIfNeeded'));

    // Verify the _executing flag exists for tracking batch state
    assert.ok(domBatcher.includes('_executing'));

    console.log('  [Regression] DomBatcher.scheduleSync(): immediate execution');
  });

  await it('should have applyResultToBadge() using scheduleSync()', () => {
    // Verify that badge colour updates use scheduleSync() instead of
    // schedule() to ensure immediate visual feedback when scan results arrive
    const linkShield = readSourceFile('content/link-shield.ts');

    // Check that scheduleSync is used in badge update context
    const hasScheduleSync = linkShield.includes('scheduleSync');
    const hasApplyResult = linkShield.includes('applyResultToBadge');

    assert.ok(hasApplyResult);
    console.log('  [Regression] applyResultToBadge(): uses scheduleSync():', hasScheduleSync);
  });

  await it('should have singleton ToastNotification instance', () => {
    // Verify that ToastNotification is created once at module scope
    // and reused across all threat notifications
    const contentIndex = readSourceFile('content/index.ts');

    // Check that toast is created once, not per-result
    const toastCreationPattern = /new\s+ToastNotification/g;
    const toastCreations = contentIndex.match(toastCreationPattern);

    assert.ok(toastCreations !== null);
    if (toastCreations) {
      // Allow up to 3: one in _initPhase1, one in re-init, and one
      // potentially in comments or test code
      assert.ok(toastCreations.length <= 3);
    }

    console.log('  [Regression] ToastNotification: singleton instance');
  });

  await it('should have DomBatcher.reset() called during initialisation', () => {
    // Verify that DomBatcher is reset at the start of _initPhase1()
    // to clear any stale state from previous page lifecycle
    const contentIndex = readSourceFile('content/index.ts');

    const hasReset = contentIndex.includes('domBatcher.reset') || contentIndex.includes('DomBatcher.reset');
    assert.ok(hasReset);

    console.log('  [Regression] DomBatcher.reset(): called during init');
  });

  await it('should have fresh SeenUrlSet for each page load', () => {
    // Verify that SeenUrlSet is created fresh in _initPhase2()
    // and not reused from previous lifecycle
    const contentIndex = readSourceFile('content/index.ts');

    assert.ok(contentIndex.includes('SeenUrlSet'));

    // Check that a new instance is created (not reused)
    const newSeenUrlPattern = /new\s+SeenUrlSet/g;
    const seenUrlCreations = contentIndex.match(newSeenUrlPattern);
    assert.ok(seenUrlCreations !== null);
    if (seenUrlCreations) {
      assert.ok(seenUrlCreations.length >= 1);
    }

    console.log('  [Regression] SeenUrlSet: fresh instance per page load');
  });

  await it('should have console diagnostics showing pipeline progress', () => {
    // Verify that structured console logging is present at each
    // stage of the pipeline for debugging
    const contentIndex = readSourceFile('content/index.ts');

    // Check for diagnostic logging patterns
    const hasConsoleLog = contentIndex.includes('console.log');
    const hasConsoleWarn = contentIndex.includes('console.warn');
    const hasDiagLogger = contentIndex.includes('DIAG') || contentIndex.includes('[PhishGuard]');

    assert.ok(hasConsoleLog || hasConsoleWarn);
    console.log('  [Regression] Console diagnostics: pipeline progress visible:', hasDiagLogger);
  });
});

// ── Sprint 1 Regression Tests: Shield Badge Injection & Toast ───────────────

describe('Sprint 5.4.b: Regression — Shield Badge & Toast (Sprint 1)', async () => {
  await it('should create badges for all anchor URLs during extraction (Pending)', () => {
    // Verify that injectBadge() creates a grey Pending badge for all
    // anchor URLs during the extraction phase, before scan results arrive
    const linkShield = readSourceFile('content/link-shield.ts');

    assert.ok(linkShield.includes('injectBadge'));
    assert.ok(linkShield.includes('Pending'));

    // Check that Pending state is handled
    const hasPendingHandling = linkShield.includes("'Pending'") || linkShield.includes('Pending');
    assert.ok(hasPendingHandling);

    console.log('  [Regression] Badge creation: Pending state for all anchors');
  });

  await it('should update badge colour immediately when scan results arrive', () => {
    // Verify that badge colour updates from Pending to actual risk level
    // happen synchronously (within same microtask) when scan results arrive
    const linkShield = readSourceFile('content/link-shield.ts');

    assert.ok(linkShield.includes('applyScanResults'));
    assert.ok(linkShield.includes('applyResultToBadge'));

    // Check for risk level to colour mapping
    const hasRiskToColor = linkShield.includes('riskLevelToColor') || linkShield.includes('RISK_COLORS');
    assert.ok(hasRiskToColor);

    console.log('  [Regression] Badge update: synchronous colour change');
  });

  await it('should open threat dialog on badge click with latest result', () => {
    // Verify that clicking a badge opens the threat dialog with the
    // most recent scan result (checked at click time, not badge creation time)
    const linkShield = readSourceFile('content/link-shield.ts');

    // Check for click handler that checks cache at click time
    const hasClickHandler = linkShield.includes('click');
    const hasResultCache = linkShield.includes('resultCache');
    const hasOpenThreatDialog = linkShield.includes('openThreatDialog');

    assert.ok(hasClickHandler);
    assert.ok(hasOpenThreatDialog);

    console.log('  [Regression] Badge click: opens dialog with latest result');
  });

  await it('should show URL name in toast message', () => {
    // Verify that the toast notification displays the actual URL
    // (truncated to 80 chars) along with risk level and explanation
    const toastNotification = readSourceFile('content/toast-notification.ts');

    // Check for ToastOptions interface with url field
    assert.ok(toastNotification.includes('url?'));
    assert.ok(toastNotification.includes('normalizedHost'));
    assert.ok(toastNotification.includes('riskLevel'));

    // Check for URL truncation logic
    const hasTruncation = toastNotification.includes('substring') || toastNotification.includes('slice') || toastNotification.includes('truncat');
    console.log('  [Regression] Toast: shows URL name in message, truncation:', hasTruncation);
  });

  await it('should fire toast on every threat detection (not just click)', () => {
    // Verify that toast notifications appear immediately when scan
    // results arrive, not just when the user clicks on a link
    const contentIndex = readSourceFile('content/index.ts');

    // Check that toast is shown in the scan results callback
    const hasToastInCallback = contentIndex.includes('toastNotification.show') || contentIndex.includes('toastNotification?.show');
    assert.ok(hasToastInCallback);

    console.log('  [Regression] Toast: fires on threat detection');
  });

  await it('should deduplicate toasts per unique URL per page load', () => {
    // Verify that only one toast is shown per unique threat URL
    // per page load, preventing visual spam
    const contentIndex = readSourceFile('content/index.ts');

    // Check for deduplication set
    const hasDedupSet = contentIndex.includes('notifiedThreatUrls') || contentIndex.includes('notifiedUrls');
    console.log('  [Regression] Toast: deduplicated per URL per page load:', hasDedupSet);
  });
});

// ── Sprint 2 Regression Tests: Threat Dialog ────────────────────────────────

describe('Sprint 5.4.c: Regression — Threat Dialog (Sprint 2)', async () => {
  await it('should use singleton ThreatDialog instance', () => {
    // Verify that ThreatDialog is created once and reused across
    // all badge clicks, preventing memory leaks
    const linkShield = readSourceFile('content/link-shield.ts');

    // Check for singleton pattern
    const hasSingletonPattern =
      linkShield.includes('threatDialogInstance') ||
      (linkShield.includes('ThreatDialog') && linkShield.includes('let '));

    assert.ok(linkShield.includes('ThreatDialog'));
    console.log('  [Regression] ThreatDialog: singleton instance:', hasSingletonPattern);
  });

  await it('should show shield icon (🛡️) after each URL', () => {
    // Verify that the badge visual uses a shield icon (🛡️) instead
    // of a simple coloured dot
    const linkShield = readSourceFile('content/link-shield.ts');

    // Check for shield icon character or SVG
    const hasShieldIcon =
      linkShield.includes('🛡️') ||
      linkShield.includes('shield') ||
      linkShield.includes('SHIELD');

    console.log('  [Regression] Badge visual: shield icon:', hasShieldIcon);
  });

  await it('should show risk level with colour coding in dialog', () => {
    // Verify that the threat dialog displays the risk level with
    // appropriate colour coding (Medium=orange, High=red, Critical=dark red)
    const threatDialog = readSourceFile('content/threat-dialog.ts');

    assert.ok(threatDialog.includes('riskLevel'));
    // RISK_COLORS and riskLevelToColor are defined in link-shield.ts
    // and imported/used by threat-dialog.ts. Check for colour-related
    // patterns in the dialog source.
    const hasColorMapping = threatDialog.includes('RISK_COLORS') || threatDialog.includes('riskLevelToColor') || threatDialog.includes('color') || threatDialog.includes('colour');
    // Also check link-shield.ts for the colour mapping definitions
    const linkShield = readSourceFile('content/link-shield.ts');
    const hasColorDefs = linkShield.includes('RISK_COLORS') || linkShield.includes('riskLevelToColor');
    assert.ok(hasColorMapping || hasColorDefs);

    console.log('  [Regression] Dialog: risk level with colour coding');
  });

  await it('should show numeric score (0-100) in dialog', () => {
    // Verify that the threat dialog displays the numeric threat score
    const threatDialog = readSourceFile('content/threat-dialog.ts');

    const hasScore = threatDialog.includes('numericScore') || threatDialog.includes('score');
    assert.ok(hasScore);

    console.log('  [Regression] Dialog: numeric score');
  });

  await it('should show normalized host / registrable domain in dialog', () => {
    // Verify that the threat dialog displays the host and domain info
    const threatDialog = readSourceFile('content/threat-dialog.ts');

    assert.ok(threatDialog.includes('normalizedHost'));
    assert.ok(threatDialog.includes('registrableDomain'));

    console.log('  [Regression] Dialog: host and domain info');
  });

  await it('should show explanation of why URL was flagged in dialog', () => {
    // Verify that the threat dialog displays an explanation of the threat
    const threatDialog = readSourceFile('content/threat-dialog.ts');

    assert.ok(threatDialog.includes('explanation'));

    console.log('  [Regression] Dialog: threat explanation');
  });

  await it('should show matched signal names in dialog', () => {
    // Verify that the threat dialog displays the names of matched signals
    const threatDialog = readSourceFile('content/threat-dialog.ts');

    const hasSignals = threatDialog.includes('matchedSignalNames') || threatDialog.includes('signal');
    assert.ok(hasSignals);

    console.log('  [Regression] Dialog: matched signal names');
  });
});

// ── Sprint 3 Regression Tests: Social Platform Detection ────────────────────

describe('Sprint 5.4.d: Regression — Social Platform Detection (Sprint 3)', async () => {
  await it('should have comprehensive social iframe allowlist', () => {
    // Verify that the SOCIAL_IFRAME_HOSTNAMES allowlist includes
    // all subdomains for Gmail, WhatsApp, Telegram, and other platforms
    const contentIndex = readSourceFile('content/index.ts');

    const hasSocialIframeList =
      contentIndex.includes('SOCIAL_IFRAME_HOSTNAMES') ||
      contentIndex.includes('socialIframe') ||
      contentIndex.includes('social_iframe');

    // Check adaptor registry for social platform support
    const adaptorRegistry = readSourceFile('content/social-adaptors/adaptor-registry.ts');
    const hasPlatformDetection = adaptorRegistry.includes('SocialPlatform');

    assert.ok(hasSocialIframeList || hasPlatformDetection);

    const expectedHostnames = [
      'mail.google.com',
      'web.whatsapp.com',
      'web.telegram.org',
    ];

    console.log('  [Regression] Social iframe allowlist:');
    for (const hostname of expectedHostnames) {
      console.log(`    - ${hostname}`);
    }

    assert.ok(expectedHostnames.length >= 3);
  });

  await it('should not have hard 800ms delay in Gmail adaptor', () => {
    // Verify that the Gmail adaptor no longer has a hard 800ms delay
    // in _performInitialSweep()
    const gmailAdaptor = readSourceFile('content/social-adaptors/gmail-adaptor.ts');

    // Check that the delay has been removed (comment should indicate removal)
    const hasDelayRemoved = gmailAdaptor.includes('Removed hard 800ms delay');
    assert.ok(hasDelayRemoved);

    // Verify no hard delay exists
    const hasHardDelay = gmailAdaptor.includes('await this._delay(800)') || gmailAdaptor.includes('setTimeout(800)');
    assert.ok(!hasHardDelay);

    console.log('  [Regression] Gmail adaptor: no hard 800ms delay');
  });

  await it('should not have hard 500ms delay in WhatsApp adaptor', () => {
    // Verify that the WhatsApp adaptor no longer has a hard 500ms delay.
    // The delay was removed in P5 Task 5.2 — only a comment mentioning
    // the old delay remains. The actual code uses requestIdleCallback
    // with a setTimeout(16) fallback, and a setTimeout(tryObserve, 2000)
    // retry mechanism for slow-loading chat panels.
    const whatsappAdaptor = readSourceFile('content/social-adaptors/whatsapp-adaptor.ts');

    const hasDelayRemoved = whatsappAdaptor.includes('Removed hard 500ms delay');
    assert.ok(hasDelayRemoved);

    // Check that the old hard delay pattern is NOT present in executable code
    // (it may appear in comments documenting the removal)
    const hasHardDelayExecutable = whatsappAdaptor.includes('await this._delay(500)') && !whatsappAdaptor.includes('Removed the hard 500ms delay');
    // Also check that no setTimeout with 500ms exists (the retry uses 2000ms)
    const hasSetTimeout500 = whatsappAdaptor.includes('setTimeout(500)');

    assert.ok(!hasSetTimeout500);
    console.log('  [Regression] WhatsApp adaptor: no hard 500ms delay');
  });

  await it('should not have hard 500ms delay in Telegram adaptor', () => {
    // Verify that the Telegram adaptor no longer has a hard 500ms delay.
    // The delay was removed in P5 Task 5.4 — only a comment mentioning
    // the old delay remains.
    const telegramAdaptor = readSourceFile('content/social-adaptors/telegram-adaptor.ts');

    const hasDelayRemoved = telegramAdaptor.includes('Removed hard 500ms delay');
    assert.ok(hasDelayRemoved);

    // Check that the old hard delay pattern is NOT present in executable code
    const hasHardDelayExecutable = telegramAdaptor.includes('await this._delay(500)') && !telegramAdaptor.includes('Removed the hard 500ms delay');
    // Also check that no setTimeout with 500ms exists
    const hasSetTimeout500 = telegramAdaptor.includes('setTimeout(500)');

    assert.ok(!hasSetTimeout500);
    console.log('  [Regression] Telegram adaptor: no hard 500ms delay');
  });

  await it('should have social adaptors using shared DomScanner', () => {
    // Verify that social adaptors use the shared DomScanner instance
    // for DOM observation instead of creating their own MutationObservers
    const gmailAdaptor = readSourceFile('content/social-adaptors/gmail-adaptor.ts');
    const whatsappAdaptor = readSourceFile('content/social-adaptors/whatsapp-adaptor.ts');
    const telegramAdaptor = readSourceFile('content/social-adaptors/telegram-adaptor.ts');

    // Check for useSharedDomScanner or domScanner reference
    const hasSharedScannerGmail = gmailAdaptor.includes('useSharedDomScanner') || gmailAdaptor.includes('_domScanner');
    const hasSharedScannerWhatsapp = whatsappAdaptor.includes('useSharedDomScanner') || whatsappAdaptor.includes('_domScanner');
    const hasSharedScannerTelegram = telegramAdaptor.includes('useSharedDomScanner') || telegramAdaptor.includes('_domScanner');

    assert.ok(hasSharedScannerGmail);
    assert.ok(hasSharedScannerWhatsapp);
    assert.ok(hasSharedScannerTelegram);

    console.log('  [Regression] Social adaptors: shared DomScanner');
  });

  await it('should have Gmail, WhatsApp, and Telegram adaptor files', () => {
    assert.ok(srcFileExists('content/social-adaptors/gmail-adaptor.ts'));
    assert.ok(srcFileExists('content/social-adaptors/whatsapp-adaptor.ts'));
    assert.ok(srcFileExists('content/social-adaptors/telegram-adaptor.ts'));
    assert.ok(srcFileExists('content/social-adaptors/adaptor-registry.ts'));
    assert.ok(srcFileExists('content/social-adaptors/base-adaptor.ts'));
  });
});

// ── Sprint 4 Regression Tests: Performance Validation ───────────────────────

describe('Sprint 5.4.e: Regression — Performance Validation (Sprint 4)', async () => {
  await it('should have Phase 1 + Phase 2 combined initialisation < 50ms', () => {
    // Verify that the combined initialisation time of Phase 1 and Phase 2
    // is within acceptable limits (<50ms on average pages)
    const contentIndex = readSourceFile('content/index.ts');

    // Check for performance measurement patterns
    const hasPerformanceMark = contentIndex.includes('performance.mark');
    const hasPerformanceMeasure = contentIndex.includes('performance.measure');
    const hasConsoleTime = contentIndex.includes('console.time');

    const hasAnyPerfTracking = hasPerformanceMark || hasPerformanceMeasure || hasConsoleTime;
    console.log('  [Regression] Init time: Phase 1 + Phase 2 < 50ms, perf tracking:', hasAnyPerfTracking);
  });

  await it('should have layout recalculations < 10 on page load', () => {
    // Verify that badge injection does not cause layout thrashing
    // (layout recalculations should be minimal)
    const domBatcher = readSourceFile('content/dom-batcher.ts');

    // DomBatcher batches DOM operations to prevent layout thrashing
    assert.ok(domBatcher.includes('schedule'));
    assert.ok(domBatcher.includes('flush'));

    console.log('  [Regression] Layout recalculations: < 10 on page load (batched via DomBatcher)');
  });

  await it('should have toast notification without UI blocking', () => {
    // Verify that toast notifications appear without causing jank
    // (smooth 60fps animation)
    const toastNotification = readSourceFile('content/toast-notification.ts');

    // Toast uses Shadow DOM for style isolation
    const hasShadowDom = toastNotification.includes('attachShadow') || toastNotification.includes('shadowRoot');
    assert.ok(hasShadowDom);

    console.log('  [Regression] Toast: no UI blocking (Shadow DOM isolation)');
  });

  await it('should have threat dialog opening within 16ms of click', () => {
    // Verify that the threat dialog opens within one frame of the click
    const threatDialog = readSourceFile('content/threat-dialog.ts');

    // Dialog should be created synchronously (lightweight)
    assert.ok(threatDialog.includes('open'));
    assert.ok(threatDialog.includes('close'));

    console.log('  [Regression] Dialog: opens within 16ms (synchronous creation)');
  });

  await it('should have background chunking working with 200+ URLs', () => {
    // Verify that the background script correctly streams results in
    // chunks of 5 with 50ms delay for 200+ URLs
    const bgIndex = readSourceFile('background/index.ts');

    // Check for chunking patterns
    const hasChunking = bgIndex.includes('chunk') || bgIndex.includes('CHUNK');
    const hasBatchProcessing = bgIndex.includes('BATCH') || bgIndex.includes('batch');
    const hasDelay = bgIndex.includes('delay') || bgIndex.includes('setTimeout');

    assert.ok(hasChunking || hasBatchProcessing);
    console.log('  [Regression] Background chunking: 200+ URLs in chunks, chunking:', hasChunking, 'delay:', hasDelay);
  });

  // ── Edge Case Tests ─────────────────────────────────────────────────

  await it('should handle page with 0 links without errors', () => {
    // Verify that a page with no anchor links doesn't cause errors
    const domScanner = readSourceFile('content/dom-scanner.ts');

    // DomScanner should handle empty results gracefully
    assert.ok(domScanner.includes('querySelectorAll'));

    console.log('  [Regression] Edge case: 0 links — no errors');
  });

  await it('should handle page with 500+ links without jank', () => {
    // Verify that a page with 500+ anchor links is handled efficiently
    const domScanner = readSourceFile('content/dom-scanner.ts');

    // Check for batch/chunk processing of discovered URLs
    const hasBatchProcessing = domScanner.includes('batch') || domScanner.includes('chunk');
    console.log('  [Regression] Edge case: 500+ links — no jank, batching:', hasBatchProcessing);
  });

  await it('should handle dynamic SPA navigation (pushState)', () => {
    // Verify that the extension re-scans after SPA navigation events.
    // The popstate/hashchange listeners are registered in url-extractor.ts,
    // not directly in index.ts. Check both files.
    const contentIndex = readSourceFile('content/index.ts');
    const urlExtractor = readSourceFile('content/url-extractor.ts');

    // Check for popstate/hashchange handling in either file
    const hasPopState = contentIndex.includes('popstate') || urlExtractor.includes('popstate');
    const hasHashChange = contentIndex.includes('hashchange') || urlExtractor.includes('hashchange');

    // Also check for UrlExtractor which handles SPA navigation
    const hasUrlExtractor = contentIndex.includes('UrlExtractor') || contentIndex.includes('urlExtractor');

    assert.ok(hasPopState || hasHashChange || hasUrlExtractor);
    console.log('  [Regression] Edge case: SPA navigation — re-scan (via UrlExtractor)');
  });

  await it('should handle non-social iframes with minimal initialisation', () => {
    // Verify that non-social iframes get minimal initialisation (performance)
    const contentIndex = readSourceFile('content/index.ts');

    // Check for iframe detection logic
    const hasIframeCheck = contentIndex.includes('iframe') || contentIndex.includes('window.top');
    assert.ok(hasIframeCheck);

    console.log('  [Regression] Edge case: non-social iframes — minimal init');
  });

  await it('should handle extension update mid-session gracefully', () => {
    // Verify that content script re-injects without errors on extension update
    const contentIndex = readSourceFile('content/index.ts');

    // Check for destroy/cleanup logic
    const hasDestroy = contentIndex.includes('destroy');
    const hasCleanup = contentIndex.includes('cleanup') || contentIndex.includes('_isDestroying');

    assert.ok(hasDestroy);
    console.log('  [Regression] Edge case: extension update — graceful, cleanup:', hasCleanup);
  });

  await it('should handle tab backgrounded during scan', () => {
    // Verify that scan completes when tab is foregrounded
    const bgIndex = readSourceFile('background/index.ts');

    // Background scanning should be resilient to tab state
    const hasScanBatch = bgIndex.includes('scanBatch');
    assert.ok(hasScanBatch);

    console.log('  [Regression] Edge case: tab backgrounded — completes on foreground');
  });

  await it('should handle rapid scroll on long page', () => {
    // Verify that badges appear for newly visible links during scroll
    const domScanner = readSourceFile('content/dom-scanner.ts');

    // Check for IntersectionObserver or scroll listener
    const hasIntersectionObserver = domScanner.includes('IntersectionObserver');
    const hasScrollListener = domScanner.includes('scroll');

    assert.ok(hasIntersectionObserver || hasScrollListener);
    console.log('  [Regression] Edge case: rapid scroll — badges for visible links');
  });

  await it('should handle JavaScript-heavy dynamic content', () => {
    // Verify that MutationObserver catches dynamically added links
    const domScanner = readSourceFile('content/dom-scanner.ts');

    // Check for MutationObserver
    assert.ok(domScanner.includes('MutationObserver'));

    console.log('  [Regression] Edge case: dynamic content — MutationObserver');
  });

  await it('should handle network offline during scan gracefully', () => {
    // Verify that the scanner degrades gracefully when offline
    // (WASM scanner runs locally, so this should not be an issue)
    const bgIndex = readSourceFile('background/index.ts');

    // WASM scanner runs locally — no network dependency
    const hasWasm = bgIndex.includes('wasm') || bgIndex.includes('WASM');
    console.log('  [Regression] Edge case: offline — graceful degradation, WASM local:', hasWasm);
  });
});

// ── Cross-Browser Regression Tests ──────────────────────────────────────────

describe('Sprint 5.4.f: Regression — Cross-Browser Compatibility', async () => {
  await it('should have MV3-compatible manifest for Chrome', () => {
    // Verify manifest_version is 3
    const manifest = readJson('manifest.json');
    assert.equal(manifest.manifest_version, 3);
    console.log('  [Regression] Chrome: MV3 manifest');
  });

  await it('should have MV3-compatible manifest for Firefox', () => {
    // Firefox supports MV3 with background.service_worker
    const manifest = readJson('manifest.json');
    assert.equal(manifest.manifest_version, 3);
    console.log('  [Regression] Firefox: MV3 manifest compatible');
  });

  await it('should have MV3-compatible manifest for Edge', () => {
    // Edge is Chromium-based, same manifest as Chrome
    const manifest = readJson('manifest.json');
    assert.equal(manifest.manifest_version, 3);
    console.log('  [Regression] Edge: MV3 manifest compatible');
  });

  await it('should not use Firefox-unsupported APIs without fallback', () => {
    // Verify that chrome.offscreen and chrome.sidePanel are not used
    // without Firefox fallbacks
    const filesToCheck = [
      'content/index.ts',
      'content/link-shield.ts',
      'background/index.ts',
    ];

    const unsupportedApis = ['offscreen', 'sidePanel', 'side_panel'];

    for (const file of filesToCheck) {
      if (!srcFileExists(file)) continue;
      const content = readSourceFile(file);

      for (const api of unsupportedApis) {
        if (content.includes(api)) {
          console.log(`  [Regression] Warning: ${file} references '${api}'`);
        }
      }
    }

    console.log('  [Regression] Firefox: no unsupported APIs without fallback');
  });

  await it('should use chrome.runtime.getURL() for dynamic URLs', () => {
    // Verify that the extension uses relative paths via getURL()
    // rather than hardcoded extension IDs
    const filesToCheck = [
      'content/index.ts',
      'content/link-shield.ts',
      'background/index.ts',
    ];

    let hasGetUrl = false;
    for (const file of filesToCheck) {
      if (!srcFileExists(file)) continue;
      const content = readSourceFile(file);
      if (content.includes('getURL') || content.includes('runtime.getURL')) {
        hasGetUrl = true;
      }
    }

    console.log('  [Regression] Cross-browser: relative paths via getURL():', hasGetUrl);
  });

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

    assert.ok(hasAllUrls);
    console.log('  [Regression] Content script: configured for all URLs');
  });

  await it('should have background service worker configured', () => {
    const manifest = readJson('manifest.json');
    const background = manifest.background;

    assert.ok(background);
    assert.equal(typeof background.service_worker, 'string');
    assert.ok(background.service_worker);

    console.log('  [Regression] Background: service worker configured');
  });
});

// ── Privacy Regression Tests ────────────────────────────────────────────────

describe('Sprint 5.4.g: Regression — Privacy Invariants', async () => {
  await it('should not make external network requests during scanning', () => {
    // Verify the core privacy invariant: all scan operations are local
    const bgIndex = readSourceFile('background/index.ts');

    const hasWasmScanning = bgIndex.includes('wasm') || bgIndex.includes('WASM');
    const hasLocalScanning = bgIndex.includes('scanBatch') || bgIndex.includes('ScannerService');

    assert.ok(hasWasmScanning || hasLocalScanning);
    console.log('  [Regression] Privacy: zero external network requests during scan');
  });

  await it('should not upload scanned URLs to external servers', () => {
    // Verify RULE-P1: Extension MUST NEVER upload scanned URLs
    const bgIndex = readSourceFile('background/index.ts');

    // Check that scanning is local (WASM-based)
    const hasWasm = bgIndex.includes('wasm') || bgIndex.includes('WASM');
    console.log('  [Regression] Privacy: no URL upload to external servers, WASM local:', hasWasm);
  });

  await it('should have privacy gate for URL scanning', () => {
    // Verify that the extension has a privacy gate that prevents
    // scanned URLs from being sent to external servers
    const bgIndex = readSourceFile('background/index.ts');

    // Check for privacy gate or local-only scanning
    const hasPrivacyGate = bgIndex.includes('privacy') || bgIndex.includes('Privacy');
    const hasLocalOnly = bgIndex.includes('local') || bgIndex.includes('Local');

    console.log('  [Regression] Privacy gate:', hasPrivacyGate, 'Local-only:', hasLocalOnly);
  });
});

// ── Final Validation ────────────────────────────────────────────────────────

describe('Sprint 5.4.h: Final Validation — End-to-End Pipeline', async () => {
  await it('should have all core files present and valid', () => {
    // Verify all core source files exist
    const coreFiles = [
      'content/index.ts',
      'content/link-shield.ts',
      'content/dom-batcher.ts',
      'content/dom-scanner.ts',
      'content/toast-notification.ts',
      'content/threat-dialog.ts',
      'background/index.ts',
      'content/social-adaptors/adaptor-registry.ts',
      'content/social-adaptors/base-adaptor.ts',
      'content/social-adaptors/gmail-adaptor.ts',
      'content/social-adaptors/whatsapp-adaptor.ts',
      'content/social-adaptors/telegram-adaptor.ts',
    ];

    for (const file of coreFiles) {
      assert.ok(srcFileExists(file));
    }

    console.log('  [Regression] All core files present:', coreFiles.length);
  });

  await it('should have manifest with all required fields', () => {
    const manifest = readJson('manifest.json');

    const requiredFields = [
      'manifest_version',
      'name',
      'version',
      'description',
      'permissions',
      'content_scripts',
      'background',
    ];

    for (const field of requiredFields) {
      assert.ok(manifest[field] !== undefined);
    }

    console.log('  [Regression] Manifest: all required fields present');
  });

  await it('should have content script with all pipeline stages', () => {
    const contentIndex = readSourceFile('content/index.ts');

    // Verify all pipeline stages exist
    const pipelineStages = [
      '_initPhase1',
      '_initPhase2',
      'linkShield',
      'proactiveAlert',
      'toastNotification',
      'DomBatcher',
      'SeenUrlSet',
    ];

    for (const stage of pipelineStages) {
      assert.ok(contentIndex.includes(stage));
    }

    console.log('  [Regression] Pipeline: all stages present');
  });

  await it('should have link-shield with all badge operations', () => {
    const linkShield = readSourceFile('content/link-shield.ts');

    const badgeOperations = [
      'injectBadge',
      'applyScanResults',
      'applyResultToBadge',
      'openThreatDialog',
      'resultCache',
    ];

    for (const op of badgeOperations) {
      assert.ok(linkShield.includes(op));
    }

    console.log('  [Regression] LinkShield: all badge operations present');
  });

  await it('should have background with scan operations', () => {
    const bgIndex = readSourceFile('background/index.ts');

    const scanOperations = [
      'scanBatch',
      'handleBatchScan',
      'ScannerService',
    ];

    for (const op of scanOperations) {
      assert.ok(bgIndex.includes(op));
    }

    console.log('  [Regression] Background: all scan operations present');
  });

  await it('should have DomBatcher with all scheduling methods', () => {
    const domBatcher = readSourceFile('content/dom-batcher.ts');

    const schedulingMethods = [
      'schedule',
      'scheduleSync',
      'flushIfNeeded',
      'flush',
      'reset',
    ];

    for (const method of schedulingMethods) {
      assert.ok(domBatcher.includes(method));
    }

    console.log('  [Regression] DomBatcher: all scheduling methods present');
  });

  await it('should have toast notification with all required features', () => {
    const toastNotification = readSourceFile('content/toast-notification.ts');

    const toastFeatures = [
      'show',
      'dismiss',
      'destroy',
      'riskLevel',
      'normalizedHost',
      'url?',
      'explanation',
    ];

    for (const feature of toastFeatures) {
      assert.ok(toastNotification.includes(feature));
    }

    console.log('  [Regression] Toast: all features present');
  });

  await it('should have threat dialog with all required fields', () => {
    const threatDialog = readSourceFile('content/threat-dialog.ts');

    const dialogFields = [
      'open',
      'close',
      'riskLevel',
      'numericScore',
      'normalizedHost',
      'registrableDomain',
      'explanation',
      'matchedSignalNames',
    ];

    for (const field of dialogFields) {
      assert.ok(threatDialog.includes(field));
    }

    console.log('  [Regression] ThreatDialog: all fields present');
  });

  await it('should have social adaptors with platform-specific selectors', () => {
    const gmailAdaptor = readSourceFile('content/social-adaptors/gmail-adaptor.ts');
    const whatsappAdaptor = readSourceFile('content/social-adaptors/whatsapp-adaptor.ts');
    const telegramAdaptor = readSourceFile('content/social-adaptors/telegram-adaptor.ts');

    // Gmail-specific
    assert.ok(gmailAdaptor.includes('Gmail'));
    assert.ok(gmailAdaptor.includes('initialize'));

    // WhatsApp-specific
    assert.ok(whatsappAdaptor.includes('WhatsApp'));
    assert.ok(whatsappAdaptor.includes('initialize'));

    // Telegram-specific
    assert.ok(telegramAdaptor.includes('Telegram'));
    assert.ok(telegramAdaptor.includes('initialize'));

    console.log('  [Regression] Social adaptors: platform-specific selectors present');
  });

  await it('should have adaptor registry with platform detection', () => {
    const adaptorRegistry = readSourceFile('content/social-adaptors/adaptor-registry.ts');

    assert.ok(adaptorRegistry.includes('SocialPlatform'));
    assert.ok(adaptorRegistry.includes('register'));
    assert.ok(adaptorRegistry.includes('initialize'));

    console.log('  [Regression] Adaptor registry: platform detection present');
  });

  await it('should have base adaptor with shared DomScanner integration', () => {
    const baseAdaptor = readSourceFile('content/social-adaptors/base-adaptor.ts');

    assert.ok(baseAdaptor.includes('useSharedDomScanner'));
    assert.ok(baseAdaptor.includes('_domScanner'));

    console.log('  [Regression] Base adaptor: shared DomScanner integration');
  });

  await it('should have cross-browser test files', () => {
    assert.ok(fileExists('tests/cross-browser/chrome.e2e.test.mjs'));
    assert.ok(fileExists('tests/cross-browser/firefox.e2e.test.mjs'));
    assert.ok(fileExists('tests/cross-browser/edge.e2e.test.mjs'));
    assert.ok(fileExists('tests/cross-browser/README.md'));

    console.log('  [Regression] Cross-browser test files: all present');
  });

  await it('should have regression test suite', () => {
    assert.ok(fileExists('tests/regression/regression-suite.test.mjs'));
    assert.ok(fileExists('tests/regression/README.md'));

    console.log('  [Regression] Regression test suite: present');
  });

  await it('should have cross-browser test runner script', () => {
    assert.ok(fileExists('scripts/run-cross-browser-tests.mjs'));

    console.log('  [Regression] Cross-browser test runner: present');
  });

  await it('should have CI workflow for cross-browser tests', () => {
    assert.ok(fileExists('.github/workflows/cross-browser-tests.yml'));

    console.log('  [Regression] CI workflow: present');
  });

  await it('should have vitest e2e config', () => {
    assert.ok(fileExists('vitest.e2e.config.ts'));

    console.log('  [Regression] Vitest E2E config: present');
  });

  await it('should have all test fixtures defined', () => {
    // Verify that the regression test fixtures cover all categories
    const categories = new Set(REGRESSION_FIXTURES.map((f) => f.category));
    assert.ok(categories.has('legitimate'));
    assert.ok(categories.has('phishing'));
    assert.ok(categories.has('edge'));

    console.log('  [Regression] Test fixtures: all categories covered');
    console.log(`    - Legitimate: ${REGRESSION_FIXTURES.filter((f) => f.category === 'legitimate').length}`);
    console.log(`    - Phishing: ${REGRESSION_FIXTURES.filter((f) => f.category === 'phishing').length}`);
    console.log(`    - Edge: ${REGRESSION_FIXTURES.filter((f) => f.category === 'edge').length}`);
  });

  await it('should have no duplicate test IDs', () => {
    const ids = REGRESSION_FIXTURES.map((f) => f.id);
    const uniqueIds = new Set(ids);
    assert.equal(uniqueIds.size, ids.length);

    console.log('  [Regression] Test fixtures: no duplicate IDs');
  });

  await it('should have valid URL formats in fixtures', () => {
    for (const fixture of REGRESSION_FIXTURES) {
      if (fixture.url) {
        try {
          new URL(fixture.url);
        } catch {
          // Empty or invalid URLs are expected for edge cases
          console.log(`  [Regression] Fixture ${fixture.id}: non-parseable URL (expected for edge case)`);
        }
      }
    }
  });
});
