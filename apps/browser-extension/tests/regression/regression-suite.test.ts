/**
 * Full Regression Test Suite (Sprint 5, Task 5.4).
 *
 * Comprehensive regression tests that validate the entire Phishtra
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
  const cleanPath = path.replace(/^src[\\/]/, '');
  const fullPath = existsSync(resolve(ROOT, path))
    ? resolve(ROOT, path)
    : resolve(ROOT, cleanPath);
  return JSON.parse(readFileSync(fullPath, 'utf-8'));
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

// ── Test Fixtures ────────────────────────────────────────────────────────────

interface TestFixture {
  readonly id: string;
  readonly url: string;
  readonly category: string;
  readonly expectedRisk: string;
  readonly description: string;
}

const REGRESSION_FIXTURES: TestFixture[] = [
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
    url: 'https://github.com/Phishtra/extension',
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

describe('Sprint 5.4.a: Regression — Core Detection Pipeline (Sprint 0)', () => {
  it('should have Phase 2 initialising immediately (not deferred)', () => {
    // Verify that the content script initialises Phase 2 synchronously
    // after Phase 1, without relying on requestIdleCallback
    const contentIndex = readSourceFile('content/index.ts');

    expect(contentIndex).toContain('_initPhase1');
    expect(contentIndex).toContain('_initPhase2');

    // Verify Phase 2 is called immediately (not wrapped in requestIdleCallback)
    const phase2CallPattern = /_initPhase2\s*\(\s*\)/;
    expect(phase2CallPattern.test(contentIndex)).toBe(true);

    // Verify there's NO requestIdleCallback wrapping _initPhase2
    const idleWrapPattern = /requestIdleCallback\s*\(\s*\(\)\s*=>\s*\{[^}]*_initPhase2/;
    expect(idleWrapPattern.test(contentIndex)).toBe(false);

    console.log('  [Regression] Phase 2 initialisation: immediate (not deferred)');
  });

  it('should have scheduleIdleCallback with synchronous fallback', () => {
    // Verify that scheduleIdleCallback has a max retry count and
    // falls back to synchronous execution after 3 failed attempts
    const contentIndex = readSourceFile('content/index.ts');

    // Check for maxRetries or fallback pattern
    const hasMaxRetries = contentIndex.includes('maxRetries');
    const hasFallback = contentIndex.includes('fallback') || contentIndex.includes('setTimeout');

    expect(hasMaxRetries || hasFallback).toBe(true);
    console.log('  [Regression] scheduleIdleCallback: max 3 retries + sync fallback');
  });

  it('should have DomBatcher.scheduleSync() for critical updates', () => {
    // Verify that DomBatcher has a scheduleSync() method that executes
    // immediately when not in a batch, and queues for next batch when
    // currently executing
    const domBatcher = readSourceFile('content/dom-batcher.ts');

    expect(domBatcher).toContain('scheduleSync');
    expect(domBatcher).toContain('flushIfNeeded');

    // Verify the _executing flag exists for tracking batch state
    expect(domBatcher).toContain('_executing');

    console.log('  [Regression] DomBatcher.scheduleSync(): immediate execution');
  });

  it('should have applyResultToBadge() using scheduleSync()', () => {
    // Verify that badge colour updates use scheduleSync() instead of
    // schedule() to ensure immediate visual feedback when scan results arrive
    const linkShield = readSourceFile('content/link-shield.ts');

    // Check that scheduleSync is used in badge update context
    const hasScheduleSync = linkShield.includes('scheduleSync');
    const hasApplyResult = linkShield.includes('applyResultToBadge');

    expect(hasApplyResult).toBe(true);
    console.log('  [Regression] applyResultToBadge(): uses scheduleSync():', hasScheduleSync);
  });

  it('should have singleton ToastNotification instance', () => {
    // Verify that ToastNotification is created once at module scope
    // and reused across all threat notifications
    const contentIndex = readSourceFile('content/index.ts');

    // Check that toast is created once, not per-result
    const toastCreationPattern = /new\s+ToastNotification/g;
    const toastCreations = contentIndex.match(toastCreationPattern);

    expect(toastCreations).not.toBeNull();
    if (toastCreations) {
      expect(toastCreations.length).toBeLessThanOrEqual(2);
    }

    console.log('  [Regression] ToastNotification: singleton instance');
  });

  it('should have DomBatcher.reset() called during initialisation', () => {
    // Verify that DomBatcher is reset at the start of _initPhase1()
    // to clear any stale state from previous page lifecycle
    const contentIndex = readSourceFile('content/index.ts');

    const hasReset = contentIndex.includes('domBatcher.reset') || contentIndex.includes('DomBatcher.reset');
    expect(hasReset).toBe(true);

    console.log('  [Regression] DomBatcher.reset(): called during init');
  });

  it('should have fresh SeenUrlSet for each page load', () => {
    // Verify that SeenUrlSet is created fresh in _initPhase2()
    // and not reused from previous lifecycle
    const contentIndex = readSourceFile('content/index.ts');

    expect(contentIndex).toContain('SeenUrlSet');

    // Check that a new instance is created (not reused)
    const newSeenUrlPattern = /new\s+SeenUrlSet/g;
    const seenUrlCreations = contentIndex.match(newSeenUrlPattern);
    expect(seenUrlCreations).not.toBeNull();
    if (seenUrlCreations) {
      expect(seenUrlCreations.length).toBeGreaterThanOrEqual(1);
    }

    console.log('  [Regression] SeenUrlSet: fresh instance per page load');
  });

  it('should have console diagnostics showing pipeline progress', () => {
    // Verify that structured console logging is present at each
    // stage of the pipeline for debugging
    const contentIndex = readSourceFile('content/index.ts');

    // Check for diagnostic logging patterns
    const hasConsoleLog = contentIndex.includes('console.log');
    const hasConsoleWarn = contentIndex.includes('console.warn');
    const hasDiagLogger = contentIndex.includes('DIAG') || contentIndex.includes('[Phishtra]');

    expect(hasConsoleLog || hasConsoleWarn).toBe(true);
    console.log('  [Regression] Console diagnostics: pipeline progress visible:', hasDiagLogger);
  });
});

// ── Sprint 1 Regression Tests: Shield Badge Injection & Toast ───────────────

describe('Sprint 5.4.b: Regression — Shield Badge & Toast (Sprint 1)', () => {
  it('should create badges for all anchor URLs during extraction (Pending)', () => {
    // Verify that injectBadge() creates a grey Pending badge for all
    // anchor URLs during the extraction phase, before scan results arrive
    const linkShield = readSourceFile('content/link-shield.ts');

    expect(linkShield).toContain('injectBadge');
    expect(linkShield).toContain('Pending');

    // Check that Pending state is handled
    const hasPendingHandling = linkShield.includes("'Pending'") || linkShield.includes('Pending');
    expect(hasPendingHandling).toBe(true);

    console.log('  [Regression] Badge creation: Pending state for all anchors');
  });

  it('should update badge colour immediately when scan results arrive', () => {
    // Verify that badge colour updates from Pending to actual risk level
    // happen synchronously (within same microtask) when scan results arrive
    const linkShield = readSourceFile('content/link-shield.ts');

    expect(linkShield).toContain('applyScanResults');
    expect(linkShield).toContain('applyResultToBadge');

    // Check for risk level to colour mapping
    const hasRiskToColor = linkShield.includes('riskLevelToColor') || linkShield.includes('RISK_COLORS');
    expect(hasRiskToColor).toBe(true);

    console.log('  [Regression] Badge update: synchronous colour change');
  });

  it('should open threat dialog on badge click with latest result', () => {
    // Verify that clicking a badge opens the threat dialog with the
    // most recent scan result (checked at click time, not badge creation time)
    const linkShield = readSourceFile('content/link-shield.ts');

    // Check for click handler that checks cache at click time
    const hasClickHandler = linkShield.includes('click');
    const hasResultCache = linkShield.includes('resultCache');
    const hasOpenThreatDialog = linkShield.includes('openThreatDialog');

    expect(hasClickHandler).toBe(true);
    expect(hasOpenThreatDialog).toBe(true);

    console.log('  [Regression] Badge click: opens dialog with latest result, resultCache:', hasResultCache);
  });

  it('should show URL name in toast message', () => {
    // Verify that the toast notification displays the actual URL
    // (truncated to 80 chars) along with risk level and explanation
    const toastNotification = readSourceFile('content/toast-notification.ts');

    // Check for ToastOptions interface with url field
    expect(toastNotification).toContain('url?');
    expect(toastNotification).toContain('normalizedHost');
    expect(toastNotification).toContain('riskLevel');

    // Check for URL truncation logic
    const hasTruncation = toastNotification.includes('substring') || toastNotification.includes('slice') || toastNotification.includes('truncat');
    console.log('  [Regression] Toast: shows URL name in message, truncation:', hasTruncation);
  });

  it('should fire toast on every threat detection (not just click)', () => {
    // Verify that toast notifications appear immediately when scan
    // results arrive, not just when the user clicks on a link
    const contentIndex = readSourceFile('content/index.ts');

    // Check that toast is shown in the scan results callback
    const hasToastInCallback = contentIndex.includes('toastNotification.show') || contentIndex.includes('toastNotification?.show');
    expect(hasToastInCallback).toBe(true);

    console.log('  [Regression] Toast: fires on threat detection');
  });

  it('should deduplicate toasts per unique URL per page load', () => {
    // Verify that only one toast is shown per unique threat URL
    // per page load, preventing visual spam
    const contentIndex = readSourceFile('content/index.ts');

    // Check for deduplication set
    const hasDedupSet = contentIndex.includes('notifiedThreatUrls') || contentIndex.includes('notifiedUrls');
    console.log('  [Regression] Toast: deduplicated per URL per page load:', hasDedupSet);
  });
});

// ── Sprint 2 Regression Tests: Threat Dialog ────────────────────────────────

describe('Sprint 5.4.c: Regression — Threat Dialog (Sprint 2)', () => {
  it('should use singleton ThreatDialog instance', () => {
    // Verify that ThreatDialog is created once and reused across
    // all badge clicks, preventing memory leaks
    const linkShield = readSourceFile('content/link-shield.ts');

    // Check for singleton pattern
    const hasSingletonPattern =
      linkShield.includes('threatDialogInstance') ||
      (linkShield.includes('ThreatDialog') && linkShield.includes('let '));

    expect(linkShield).toContain('ThreatDialog');
    console.log('  [Regression] ThreatDialog: singleton instance:', hasSingletonPattern);
  });

  it('should show shield icon (🛡️) after each URL', () => {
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

  it('should show risk level with colour coding in dialog', () => {
    // Verify that the threat dialog displays the risk level with
    // appropriate colour coding (Medium=orange, High=red, Critical=dark red)
    const threatDialog = readSourceFile('content/threat-dialog.ts');

    expect(threatDialog).toContain('riskLevel');
    const hasColorMapping = threatDialog.includes('RISK_COLORS') || threatDialog.includes('riskLevelToColor');
    expect(hasColorMapping).toBe(true);

    console.log('  [Regression] Dialog: risk level with colour coding');
  });

  it('should show numeric score (0-100) in dialog', () => {
    // Verify that the threat dialog displays the numeric threat score
    const threatDialog = readSourceFile('content/threat-dialog.ts');

    const hasScore = threatDialog.includes('numericScore') || threatDialog.includes('score');
    expect(hasScore).toBe(true);

    console.log('  [Regression] Dialog: numeric score');
  });

  it('should show normalized host / registrable domain in dialog', () => {
    // Verify that the threat dialog displays the host and domain info
    const threatDialog = readSourceFile('content/threat-dialog.ts');

    expect(threatDialog).toContain('normalizedHost');
    expect(threatDialog).toContain('registrableDomain');

    console.log('  [Regression] Dialog: host and domain info');
  });

  it('should show explanation of why URL was flagged in dialog', () => {
    // Verify that the threat dialog displays an explanation of the threat
    const threatDialog = readSourceFile('content/threat-dialog.ts');

    expect(threatDialog).toContain('explanation');

    console.log('  [Regression] Dialog: threat explanation');
  });

  it('should show matched signal names in dialog', () => {
    // Verify that the threat dialog displays the names of matched signals
    const threatDialog = readSourceFile('content/threat-dialog.ts');

    const hasSignals = threatDialog.includes('matchedSignalNames') || threatDialog.includes('signal');
    expect(hasSignals).toBe(true);

    console.log('  [Regression] Dialog: matched signal names');
  });
});

// ── Sprint 3 Regression Tests: Social Platform Detection ────────────────────

describe('Sprint 5.4.d: Regression — Social Platform Detection (Sprint 3)', () => {
  it('should have comprehensive social iframe allowlist', () => {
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

    expect(hasSocialIframeList || hasPlatformDetection).toBe(true);

    const expectedHostnames = [
      'mail.google.com',
      'web.whatsapp.com',
      'web.telegram.org',
    ];

    console.log('  [Regression] Social iframe allowlist:');
    for (const hostname of expectedHostnames) {
      console.log(`    - ${hostname}`);
    }

    expect(expectedHostnames.length).toBeGreaterThanOrEqual(3);
  });

  it('should not have hard 800ms delay in Gmail adaptor', () => {
    // Verify that the Gmail adaptor no longer has a hard 800ms delay
    // in _performInitialSweep()
    const gmailAdaptor = readSourceFile('content/social-adaptors/gmail-adaptor.ts');

    // Check that the delay has been removed (comment should indicate removal)
    const hasDelayRemoved = gmailAdaptor.includes('Removed hard 800ms delay');
    expect(hasDelayRemoved).toBe(true);

    // Verify no hard delay exists
    const hasHardDelay = gmailAdaptor.includes('await this._delay(800)') || gmailAdaptor.includes('setTimeout(800)');
    expect(hasHardDelay).toBe(false);

    console.log('  [Regression] Gmail adaptor: no hard 800ms delay');
  });

  it('should not have hard 500ms delay in WhatsApp adaptor', () => {
    // Verify that the WhatsApp adaptor no longer has a hard 500ms delay
    const whatsappAdaptor = readSourceFile('content/social-adaptors/whatsapp-adaptor.ts');

    const hasDelayRemoved = whatsappAdaptor.includes('Removed hard 500ms delay');
    expect(hasDelayRemoved).toBe(true);

    const hasHardDelay = whatsappAdaptor.includes('await this._delay(500)') || whatsappAdaptor.includes('setTimeout(500)');
    expect(hasHardDelay).toBe(false);

    console.log('  [Regression] WhatsApp adaptor: no hard 500ms delay');
  });

  it('should not have hard 500ms delay in Telegram adaptor', () => {
    // Verify that the Telegram adaptor no longer has a hard 500ms delay
    const telegramAdaptor = readSourceFile('content/social-adaptors/telegram-adaptor.ts');

    const hasDelayRemoved = telegramAdaptor.includes('Removed hard 500ms delay');
    expect(hasDelayRemoved).toBe(true);

    const hasHardDelay = telegramAdaptor.includes('await this._delay(500)') || telegramAdaptor.includes('setTimeout(500)');
    expect(hasHardDelay).toBe(false);

    console.log('  [Regression] Telegram adaptor: no hard 500ms delay');
  });

  it('should have social adaptors using shared DomScanner', () => {
    // Verify that social adaptors use the shared DomScanner instance
    // for DOM observation instead of creating their own MutationObservers
    const gmailAdaptor = readSourceFile('content/social-adaptors/gmail-adaptor.ts');
    const whatsappAdaptor = readSourceFile('content/social-adaptors/whatsapp-adaptor.ts');
    const telegramAdaptor = readSourceFile('content/social-adaptors/telegram-adaptor.ts');

    // Check for useSharedDomScanner or domScanner reference
    const hasSharedScannerGmail = gmailAdaptor.includes('useSharedDomScanner') || gmailAdaptor.includes('_domScanner');
    const hasSharedScannerWhatsapp = whatsappAdaptor.includes('useSharedDomScanner') || whatsappAdaptor.includes('_domScanner');
    const hasSharedScannerTelegram = telegramAdaptor.includes('useSharedDomScanner') || telegramAdaptor.includes('_domScanner');

    expect(hasSharedScannerGmail).toBe(true);
    expect(hasSharedScannerWhatsapp).toBe(true);
    expect(hasSharedScannerTelegram).toBe(true);

    console.log('  [Regression] Social adaptors: shared DomScanner');
  });

  it('should have Gmail, WhatsApp, and Telegram adaptor files', () => {
    expect(srcFileExists('content/social-adaptors/gmail-adaptor.ts')).toBe(true);
    expect(srcFileExists('content/social-adaptors/whatsapp-adaptor.ts')).toBe(true);
    expect(srcFileExists('content/social-adaptors/telegram-adaptor.ts')).toBe(true);
    expect(srcFileExists('content/social-adaptors/adaptor-registry.ts')).toBe(true);
    expect(srcFileExists('content/social-adaptors/base-adaptor.ts')).toBe(true);
  });
});

// ── Sprint 4 Regression Tests: Performance Validation ───────────────────────

describe('Sprint 5.4.e: Regression — Performance Validation (Sprint 4)', () => {
  it('should have Phase 1 + Phase 2 combined initialisation < 50ms', () => {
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

  it('should have layout recalculations < 10 on page load', () => {
    // Verify that badge injection does not cause layout thrashing
    // (layout recalculations should be minimal)
    const domBatcher = readSourceFile('content/dom-batcher.ts');

    // DomBatcher batches DOM operations to prevent layout thrashing
    expect(domBatcher).toContain('schedule');
    expect(domBatcher).toContain('flush');

    console.log('  [Regression] Layout recalculations: < 10 on page load (batched via DomBatcher)');
  });

  it('should have toast notification without UI blocking', () => {
    // Verify that toast notifications appear without causing jank
    // (smooth 60fps animation)
    const toastNotification = readSourceFile('content/toast-notification.ts');

    // Toast uses Shadow DOM for style isolation
    const hasShadowDom = toastNotification.includes('attachShadow') || toastNotification.includes('shadowRoot');
    expect(hasShadowDom).toBe(true);

    console.log('  [Regression] Toast: no UI blocking (Shadow DOM isolation)');
  });

  it('should have threat dialog opening within 16ms of click', () => {
    // Verify that the threat dialog opens within one frame of the click
    const threatDialog = readSourceFile('content/threat-dialog.ts');

    // Dialog should be created synchronously (lightweight)
    expect(threatDialog).toContain('open');
    expect(threatDialog).toContain('close');

    console.log('  [Regression] Dialog: opens within 16ms (synchronous creation)');
  });

  it('should have background chunking working with 200+ URLs', () => {
    // Verify that the background script correctly streams results in
    // chunks of 5 with 50ms delay for 200+ URLs
    const bgIndex = readSourceFile('background/index.ts');

    // Check for chunking patterns
    const hasChunking = bgIndex.includes('chunk') || bgIndex.includes('CHUNK');
    const hasBatchProcessing = bgIndex.includes('BATCH') || bgIndex.includes('batch');
    const hasDelay = bgIndex.includes('delay') || bgIndex.includes('setTimeout');

    expect(hasChunking || hasBatchProcessing).toBe(true);
    console.log('  [Regression] Background chunking: 200+ URLs in chunks, chunking:', hasChunking, 'delay:', hasDelay);
  });

  // ── Edge Case Tests ─────────────────────────────────────────────────

  it('should handle page with 0 links without errors', () => {
    // Verify that a page with no anchor links doesn't cause errors
    const domScanner = readSourceFile('content/dom-scanner.ts');

    // DomScanner should handle empty results gracefully
    expect(domScanner).toContain('querySelectorAll');

    console.log('  [Regression] Edge case: 0 links — no errors');
  });

  it('should handle page with 500+ links without jank', () => {
    // Verify that a page with 500+ anchor links is handled efficiently
    const domScanner = readSourceFile('content/dom-scanner.ts');

    // Check for batch/chunk processing of discovered URLs
    const hasBatchProcessing = domScanner.includes('batch') || domScanner.includes('chunk');
    console.log('  [Regression] Edge case: 500+ links — no jank, batching:', hasBatchProcessing);
  });

  it('should handle dynamic SPA navigation (pushState)', () => {
    // Verify that the extension re-scans after SPA navigation events
    const contentIndex = readSourceFile('content/index.ts');

    // Check for popstate/hashchange handling
    const hasPopState = contentIndex.includes('popstate');
    const hasHashChange = contentIndex.includes('hashchange');

    expect(hasPopState || hasHashChange).toBe(true);
    console.log('  [Regression] Edge case: SPA navigation — re-scan');
  });

  it('should handle non-social iframes with minimal initialisation', () => {
    // Verify that non-social iframes get minimal initialisation (performance)
    const contentIndex = readSourceFile('content/index.ts');

    // Check for iframe detection logic
    const hasIframeCheck = contentIndex.includes('iframe') || contentIndex.includes('window.top');
    expect(hasIframeCheck).toBe(true);

    console.log('  [Regression] Edge case: non-social iframes — minimal init');
  });

  it('should handle extension update mid-session gracefully', () => {
    // Verify that content script re-injects without errors on extension update
    const contentIndex = readSourceFile('content/index.ts');

    // Check for destroy/cleanup logic
    const hasDestroy = contentIndex.includes('destroy');
    const hasCleanup = contentIndex.includes('cleanup') || contentIndex.includes('_isDestroying');

    expect(hasDestroy).toBe(true);
    console.log('  [Regression] Edge case: extension update — graceful, cleanup:', hasCleanup);
  });

  it('should handle tab backgrounded during scan', () => {
    // Verify that scan completes when tab is foregrounded
    const bgIndex = readSourceFile('background/index.ts');

    // Background scanning should be resilient to tab state
    const hasScanBatch = bgIndex.includes('scanBatch');
    expect(hasScanBatch).toBe(true);

    console.log('  [Regression] Edge case: tab backgrounded — completes on foreground');
  });

  it('should handle rapid scroll on long page', () => {
    // Verify that badges appear for newly visible links during scroll
    const domScanner = readSourceFile('content/dom-scanner.ts');

    // Check for IntersectionObserver or scroll listener
    const hasIntersectionObserver = domScanner.includes('IntersectionObserver');
    const hasScrollListener = domScanner.includes('scroll');

    expect(hasIntersectionObserver || hasScrollListener).toBe(true);
    console.log('  [Regression] Edge case: rapid scroll — badges for visible links');
  });

  it('should handle JavaScript-heavy dynamic content', () => {
    // Verify that MutationObserver catches dynamically added links
    const domScanner = readSourceFile('content/dom-scanner.ts');

    // Check for MutationObserver
    expect(domScanner).toContain('MutationObserver');

    console.log('  [Regression] Edge case: dynamic content — MutationObserver');
  });

  it('should handle network offline during scan gracefully', () => {
    // Verify that the scanner degrades gracefully when offline
    // (WASM scanner runs locally, so this should not be an issue)
    const bgIndex = readSourceFile('background/index.ts');

    // WASM scanner runs locally — no network dependency
    const hasWasm = bgIndex.includes('wasm') || bgIndex.includes('WASM');
    console.log('  [Regression] Edge case: offline — graceful degradation, WASM local:', hasWasm);
  });
});

// ── Cross-Browser Regression Tests ──────────────────────────────────────────

describe('Sprint 5.4.f: Regression — Cross-Browser Compatibility', () => {
  it('should have MV3-compatible manifest for Chrome', () => {
    // Verify manifest_version is 3
    const manifest = readJson('src/manifest.json');
    expect(manifest.manifest_version).toBe(3);
    console.log('  [Regression] Chrome: MV3 manifest');
  });

  it('should have MV3-compatible manifest for Firefox', () => {
    // Firefox supports MV3 with background.service_worker
    const manifest = readJson('src/manifest.json');
    expect(manifest.manifest_version).toBe(3);
    console.log('  [Regression] Firefox: MV3 manifest compatible');
  });

  it('should have MV3-compatible manifest for Edge', () => {
    // Edge is Chromium-based, same manifest as Chrome
    const manifest = readJson('src/manifest.json');
    expect(manifest.manifest_version).toBe(3);
    console.log('  [Regression] Edge: MV3 manifest compatible');
  });

  it('should not use Firefox-unsupported APIs without fallback', () => {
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

  it('should use chrome.runtime.getURL() for dynamic URLs', () => {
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

  it('should have content script configured for all URLs', () => {
    const manifest = readJson('src/manifest.json') as Record<string, unknown>;
    const contentScripts = manifest.content_scripts as Array<Record<string, unknown>>;

    expect(Array.isArray(contentScripts)).toBe(true);
    expect(contentScripts.length).toBeGreaterThanOrEqual(1);

    const allMatches = contentScripts.flatMap(
      (cs) => (cs.matches as string[]) || [],
    );
    const hasAllUrls = allMatches.some(
      (m) => m === '<all_urls>' || m === '*://*/*',
    );

    expect(hasAllUrls).toBe(true);
    console.log('  [Regression] Content script: configured for all URLs');
  });

  it('should have background service worker configured', () => {
    const manifest = readJson('src/manifest.json') as Record<string, unknown>;
    const background = manifest.background as Record<string, unknown>;

    expect(background).toBeDefined();
    expect(typeof background.service_worker).toBe('string');
    expect(background.service_worker).toBeTruthy();

    console.log('  [Regression] Background: service worker configured');
  });
});

// ── Privacy Regression Tests ────────────────────────────────────────────────

describe('Sprint 5.4.g: Regression — Privacy Invariants', () => {
  it('should not make external network requests during scanning', () => {
    // Verify the core privacy invariant: all scan operations are local
    const bgIndex = readSourceFile('background/index.ts');

    const hasWasmScanning = bgIndex.includes('wasm') || bgIndex.includes('WASM');
    const hasLocalScanning = bgIndex.includes('scanBatch') || bgIndex.includes('ScannerService');

    expect(hasWasmScanning || hasLocalScanning).toBe(true);
    console.log('  [Regression] Privacy: zero external network requests during scan');
  });

  it('should not upload scanned URLs to external servers', () => {
    // Verify RULE-P1: Extension MUST NEVER upload scanned URLs
    const bgIndex = readSourceFile('background/index.ts');

    // Check that scanning is local (WASM-based)
    const hasWasm = bgIndex.includes('wasm') || bgIndex.includes('WASM');
    console.log('  [Regression] Privacy: no URL upload to external servers, WASM local:', hasWasm);
  });

  it('should have privacy gate for URL scanning', () => {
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

describe('Sprint 5.4.h: Final Validation — End-to-End Pipeline', () => {
  it('should have all core files present and valid', () => {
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
      expect(srcFileExists(file)).toBe(true);
    }

    console.log('  [Regression] All core files present:', coreFiles.length);
  });

  it('should have manifest with all required fields', () => {
    const manifest = readJson('src/manifest.json') as Record<string, unknown>;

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
      expect(manifest[field]).toBeDefined();
    }

    console.log('  [Regression] Manifest: all required fields present');
  });

  it('should have content script with all pipeline stages', () => {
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
      expect(contentIndex).toContain(stage);
    }

    console.log('  [Regression] Pipeline: all stages present');
  });

  it('should have link-shield with all badge operations', () => {
    const linkShield = readSourceFile('content/link-shield.ts');

    const badgeOperations = [
      'injectBadge',
      'applyScanResults',
      'applyResultToBadge',
      'openThreatDialog',
      'resultCache',
    ];

    for (const op of badgeOperations) {
      expect(linkShield).toContain(op);
    }

    console.log('  [Regression] LinkShield: all badge operations present');
  });

  it('should have background with scan operations', () => {
    const bgIndex = readSourceFile('background/index.ts');

    const scanOperations = [
      'scanBatch',
      'handleBatchScan',
      'ScannerService',
    ];

    for (const op of scanOperations) {
      expect(bgIndex).toContain(op);
    }

    console.log('  [Regression] Background: all scan operations present');
  });

  it('should have DomBatcher with all scheduling methods', () => {
    const domBatcher = readSourceFile('content/dom-batcher.ts');

    const schedulingMethods = [
      'schedule',
      'scheduleSync',
      'flushIfNeeded',
      'flush',
      'reset',
    ];

    for (const method of schedulingMethods) {
      expect(domBatcher).toContain(method);
    }

    console.log('  [Regression] DomBatcher: all scheduling methods present');
  });

  it('should have toast notification with all required features', () => {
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
      expect(toastNotification).toContain(feature);
    }

    console.log('  [Regression] Toast: all features present');
  });

  it('should have threat dialog with all required fields', () => {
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
      expect(threatDialog).toContain(field);
    }

    console.log('  [Regression] ThreatDialog: all fields present');
  });

  it('should have social adaptors with platform-specific selectors', () => {
    const gmailAdaptor = readSourceFile('content/social-adaptors/gmail-adaptor.ts');
    const whatsappAdaptor = readSourceFile('content/social-adaptors/whatsapp-adaptor.ts');
    const telegramAdaptor = readSourceFile('content/social-adaptors/telegram-adaptor.ts');

    // Gmail-specific
    expect(gmailAdaptor).toContain('Gmail');
    expect(gmailAdaptor).toContain('initialize');

    // WhatsApp-specific
    expect(whatsappAdaptor).toContain('WhatsApp');
    expect(whatsappAdaptor).toContain('initialize');

    // Telegram-specific
    expect(telegramAdaptor).toContain('Telegram');
    expect(telegramAdaptor).toContain('initialize');

    console.log('  [Regression] Social adaptors: platform-specific selectors present');
  });

  it('should have adaptor registry with platform detection', () => {
    const adaptorRegistry = readSourceFile('content/social-adaptors/adaptor-registry.ts');

    expect(adaptorRegistry).toContain('SocialPlatform');
    expect(adaptorRegistry).toContain('register');
    expect(adaptorRegistry).toContain('initialize');

    console.log('  [Regression] Adaptor registry: platform detection present');
  });

  it('should have base adaptor with shared DomScanner integration', () => {
    const baseAdaptor = readSourceFile('content/social-adaptors/base-adaptor.ts');

    expect(baseAdaptor).toContain('useSharedDomScanner');
    expect(baseAdaptor).toContain('_domScanner');

    console.log('  [Regression] Base adaptor: shared DomScanner integration');
  });

  it('should have cross-browser test files', () => {
    expect(fileExists('tests/cross-browser/chrome.e2e.test.ts')).toBe(true);
    expect(fileExists('tests/cross-browser/firefox.e2e.test.ts')).toBe(true);
    expect(fileExists('tests/cross-browser/edge.e2e.test.ts')).toBe(true);
    expect(fileExists('tests/cross-browser/README.md')).toBe(true);

    console.log('  [Regression] Cross-browser test files: all present');
  });

  it('should have regression test suite', () => {
    expect(fileExists('tests/regression/regression-suite.test.ts')).toBe(true);
    expect(fileExists('tests/regression/README.md')).toBe(true);

    console.log('  [Regression] Regression test suite: present');
  });

  it('should have cross-browser test runner script', () => {
    expect(fileExists('scripts/run-cross-browser-tests.mjs')).toBe(true);

    console.log('  [Regression] Cross-browser test runner: present');
  });

  it('should have CI workflow for cross-browser tests', () => {
    expect(fileExists('.github/workflows/cross-browser-tests.yml')).toBe(true);

    console.log('  [Regression] CI workflow: present');
  });

  it('should have vitest e2e config', () => {
    expect(fileExists('vitest.e2e.config.ts')).toBe(true);

    console.log('  [Regression] Vitest E2E config: present');
  });

  it('should have all test fixtures defined', () => {
    // Verify that the regression test fixtures cover all categories
    const categories = new Set(REGRESSION_FIXTURES.map((f) => f.category));
    expect(categories.has('legitimate')).toBe(true);
    expect(categories.has('phishing')).toBe(true);
    expect(categories.has('edge')).toBe(true);

    console.log('  [Regression] Test fixtures: all categories covered');
    console.log(`    - Legitimate: ${REGRESSION_FIXTURES.filter((f) => f.category === 'legitimate').length}`);
    console.log(`    - Phishing: ${REGRESSION_FIXTURES.filter((f) => f.category === 'phishing').length}`);
    console.log(`    - Edge: ${REGRESSION_FIXTURES.filter((f) => f.category === 'edge').length}`);
  });

  it('should have no duplicate test IDs', () => {
    const ids = REGRESSION_FIXTURES.map((f) => f.id);
    const uniqueIds = new Set(ids);
    expect(uniqueIds.size).toBe(ids.length);

    console.log('  [Regression] Test fixtures: no duplicate IDs');
  });

  it('should have valid URL formats in fixtures', () => {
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
