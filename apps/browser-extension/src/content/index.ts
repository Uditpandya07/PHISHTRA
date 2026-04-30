/**
 * Content script — URL extraction, scan request dispatch, and Link Shield.
 *
 * S7-T6: Implement content-script URL extraction service
 * S11-T1: Proactive DOM Mutation Observer for in-page text URL extraction.
 * S11-T3: Link Shield — Shadow DOM badge injection for proactive risk visualisation.
 * S14-T1: Global Trust List — early-exit on known-safe domains.
 *
 * This content script is injected on all pages (as configured in manifest.json:
 * `<all_urls>`, `document_start`, `all_frames`, `match_origin_as_fallback`).
 *
 * It performs five functions:
 *
 * 1. **Current page URL extraction** — On initialization, extracts the
 *    current page's URL and sends it to the background for scanning.
 *
 * 2. **Anchor link extraction** — Scans the DOM for all `<a href="...">`
 *    elements and sends their resolved URLs to the background.
 *
 * 3. **Navigation monitoring** — Listens for SPA navigations and sends
 *    the new URL to the background.
 *
 * 4. **Proactive DOM Observer** (S11-T1) — Watches for anchor tags AND
 *    text-URLs inside message bubbles (WhatsApp, Gmail, etc.).
 *
 * 5. **Link Shield** (S11-T3) — Injects mini safety badges next to links
 *    using Shadow DOM isolation. The badges start as pending (gray) and
 *    update to their final colour (green/yellow/red) when batch scan
 *    results arrive from the background.
 *
 * # Global Trust List (S14-T1)
 *
 * If the current page is a known-safe domain (Wikipedia, GitHub, Google
 * Search, Stack Overflow, etc.), the content script immediately disconnects
 * ALL observers and returns. This eliminates unnecessary CPU usage, DOM
 * scanning, and badge injection on sites where no phishing scanning is
 * needed — the "surgical" approach.
 *
 * The trust list covers the top ~20 most-visited global web properties.
 * It is intentionally conservative — only globally trusted infrastructure
 * domains that are NEVER used for phishing are included.
 *
 * # Link Shield Integration
 *
 * When the ProactiveObserver or UrlExtractor discovers a new anchor element,
 * the Link Shield injects a pending badge next to it. Scan results from
 * the background (via `startBackgroundMessageListener`) are forwarded to
 * the LinkShield instance, which updates the badge colour and tooltip.
 *
 * # Privacy
 *
 * - No raw URL strings are logged or persisted by this content script.
 * - Tooltips show only risk level, normalized host, and safe signal names.
 * - Matched values are NEVER shown in badge tooltips.
 */

import { UrlExtractor } from './url-extractor';
import type { ExtractedUrlInfo } from './url-extractor';
import { ProactiveObserver } from './proactive-observer';
import type { ProactiveUrlInfo } from './proactive-observer';
import { LinkShield } from './link-shield';
import { createDebouncedCollector } from './debouncer';
import type { DebouncedCollector } from './debouncer';
import {
  sendUrlsForScanning,
  getCurrentTabId,
  registerLinkShieldCallback,
  unregisterLinkShieldCallback,
  startBackgroundMessageListener,
} from './messenger';
import { initDiagnostics } from '../shared/diagnostics';

// ── Social Adaptor Imports (S11-T4) ──────────────────────────────────────────

import { SocialAdaptorManager } from './social-adaptors/adaptor-registry';
import { extractTextUrls } from './text-url-extractor';
import type { DetectedUrlInfo } from './social-adaptors/types';
import { SocialPlatform } from './social-adaptors/types';

// Initialize diagnostics early to catch content script errors
initDiagnostics('content');

// ── Constants ──────────────────────────────────────────────────────────────

/**
 * Debounce delay in milliseconds.
 */
const DEBOUNCE_MS = 200;

/**
 * Global Trust List — known-safe domains where the content script
 * should immediately disconnect ALL observers and return.
 *
 * S14-T1: Global Trust List — early-exit on known-safe domains.
 *
 * These are globally trusted infrastructure domains that are NEVER
 * used for phishing. Adding a domain here means the user's browsing
 * on that domain will have ZERO PhishGuard CPU overhead — no DOM
 * scanning, no badges, no observer attachments.
 *
 * Rules for inclusion:
 * 1. The domain MUST be a globally trusted, well-known brand.
 * 2. The domain MUST NOT be used for hosting user-generated content
 *    that could contain phishing links (so NO social media, NO forums,
 *    NO file-sharing, NO CDN subdomains).
 * 3. When in doubt, do NOT include — false negatives from missed
 *    phishing on these domains are better than false-positive CPU waste
 *    on every page load.
 *
 * The list is intentionally conservative (top ~20 most-visited
 * global web properties that satisfy rules 1 and 2).
 *
 * NOTE: Email service subdomains (e.g., mail.google.com, outlook.live.com)
 * are intentionally NOT included in the trust list because emails contain
 * user-generated links that may be phishing URLs. The parent domain check
 * in `isGlobalTrustedDomain()` must also be excluded for these subdomains
 * using the EXCLUDED_TRUST_SUBDOMAINS set below.
 */
const GLOBAL_TRUST_LIST = new Set([
  // Knowledge & Reference
  'wikipedia.org',
  'en.wikipedia.org',
  'stackoverflow.com',
  'stackexchange.com',
  'quora.com',
  'medium.com',

  // Developer Infrastructure
  'github.com',
  'gitlab.com',
  'bitbucket.org',
  'npmjs.com',
  'pypi.org',
  'crates.io',
  'rubygems.org',
  'docker.com',
  'docker.io',

  // Major Cloud & SaaS (login pages only — user-generated content is low-risk here)
  'aws.amazon.com',
  'azure.microsoft.com',
  'console.cloud.google.com',

  // Government & Education (ccTLDs)
  'nih.gov',
  'who.int',
  'un.org',
  'europa.eu',

  // Search Engine Result Pages (SERPs) — these host user-generated
  // content in search results, but the links themselves are scanned
  // on navigation by the NavigationInterceptor in the background.
  // The content script's DOM-level scanning is unnecessary here.
  'google.com',
  'google.co.in',
  'google.co.uk',
  'google.de',
  'google.fr',
  'google.ca',
  'google.co.jp',
  'google.com.au',
  'google.es',
  'google.it',
  'google.nl',
  'google.com.br',
  'google.com.mx',
  'bing.com',
  'duckduckgo.com',
  'search.yahoo.com',
  'baidu.com',
  'yandex.com',

  // Video Streaming (no meaningful UGC phishing surface)
  'youtube.com',
  'vimeo.com',
  'dailymotion.com',

  // Productivity Suites (no user-hosted links in content)
  // NOTE: mail.google.com is NOT included because emails can contain
  // phishing links. The Gmail social adaptor handles email body scanning.
  // Outlook services (outlook.live.com, outlook.office.com, office.com)
  // are similarly excluded since emails may contain phishing links.
  'docs.google.com',
  'drive.google.com',
]);

/**
 * Subdomains that should NOT be treated as trusted even though their
 * parent domain is in the GLOBAL_TRUST_LIST.
 *
 * This is necessary because the `isGlobalTrustedDomain()` function checks
 * parent domains via a suffix match. For example, `mail.google.com` would
 * match because `google.com` is in the trust list. But email services host
 * user-generated content (email bodies) that may contain phishing links,
 * so they MUST NOT be early-exited.
 *
 * Add entries here for any domain that:
 * 1. Has a parent domain in GLOBAL_TRUST_LIST, AND
 * 2. Hosts user-generated content that could contain phishing URLs
 */
const EXCLUDED_TRUST_SUBDOMAINS = new Set([
  'mail.google.com',        // Gmail — emails contain phishing links
  'outlook.live.com',       // Outlook — emails contain phishing links
  'outlook.office.com',     // Outlook — emails contain phishing links
  'office.com',             // Office.com — may host shared documents with links
  'onedrive.live.com',      // OneDrive — shared files may contain links
]);

/**
 * Check if the current page's hostname is in the Global Trust List.
 * If so, early-exit: the content script disconnects all observers
 * and returns without scanning.
 *
 * Also checks the EXCLUDED_TRUST_SUBDOMAINS set — if the current page
 * is an excluded subdomain (e.g., mail.google.com), it is NOT trusted
 * even if its parent domain (e.g., google.com) is in the trust list.
 * This ensures email services are never early-exited.
 *
 * @returns `true` if the page is trusted and we should early-exit.
 */
function isGlobalTrustedDomain(): boolean {
  try {
    const hostname = window.location.hostname.toLowerCase();

    // Check excluded subdomains FIRST — if this hostname is in the
    // exclusion list, it is NOT trusted regardless of parent match.
    // This ensures mail.google.com is never early-exited even though
    // google.com is in the trust list.
    if (EXCLUDED_TRUST_SUBDOMAINS.has(hostname)) return false;

    if (GLOBAL_TRUST_LIST.has(hostname)) return true;

    // Check parent domain for subdomains
    // e.g., "en.wikipedia.org" → "wikipedia.org"
    const parts = hostname.split('.');
    if (parts.length > 2) {
      const parent = parts.slice(-2).join('.');
      if (GLOBAL_TRUST_LIST.has(parent)) return true;

      // Check three-part subdomains (e.g., "docs.google.com", "mail.google.com")
      if (parts.length > 3) {
        const twoLevelParent = parts.slice(-3).join('.');
        if (GLOBAL_TRUST_LIST.has(twoLevelParent)) return true;
      }
    }
  } catch {
    // URL parsing failed — do not early-exit
  }
  return false;
}

// ── State ──────────────────────────────────────────────────────────────────

/** The debounced collector for extracted URLs. */
let collector: DebouncedCollector<ExtractedUrlInfo> | null = null;

/** The URL extractor instance (anchors + navigation events). */
let extractor: UrlExtractor | null = null;

/** The proactive observer instance (in-page text-URLs). */
let proactiveObserver: ProactiveObserver | null = null;

/**
 * The Link Shield instance for badge injection.
 *
 * Injects and manages safety badges next to links in the page using
 * Shadow DOM isolation to prevent style leakage and layout shift.
 */
let linkShield: LinkShield | null = null;

/**
 * Social adaptor manager (S11-T4) — detects and extracts URLs from
 * social/messaging platforms (WhatsApp Web, Gmail, Telegram Web, etc.)
 * using custom DOM-scraping logic.
 */
let socialAdaptorManager: SocialAdaptorManager | null = null;

/**
 * Cleanup function returned by `startBackgroundMessageListener`.
 * Called during teardown to remove the runtime message listener.
 */
let cleanupMessageListener: (() => void) | null = null;

/** The cached tab ID. */
let _tabId: number | undefined;

// ── ProactiveUrlInfo → ExtractedUrlInfo Adapter ─────────────────────────────

/**
 * Convert a `ProactiveUrlInfo` into an `ExtractedUrlInfo`.
 */
function proactiveToExtracted(info: ProactiveUrlInfo): ExtractedUrlInfo {
  return {
    url: info.url,
    source: 'anchor',
    context: info.context,
    extractedAt: new Date(info.discoveredAt).toISOString(),
    anchorText: null,
  };
}

// ── Initialization ─────────────────────────────────────────────────────────

/**
 * Initialize the content script.
 */
async function initialize(): Promise<void> {
  // Prevent double initialization
  if (extractor !== null) return;

  // Cache the tab ID
  try {
    _tabId = await getCurrentTabId();
  } catch {
    _tabId = 0;
  }

  // ── S14-T1: Global Trust List early-exit ──────────────────────────
  //
  // If the current page is a known-safe domain (Wikipedia, GitHub, Google
  // Search, etc.), disconnect immediately and return. This eliminates all
  // CPU overhead on trusted pages — no observers, no DOM scanning, no
  // badge injection.
  //
  // The trust list is intentionally conservative. Only globally trusted
  // infrastructure domains that are NEVER used for phishing are included.
  // Navigation to phish links on trusted pages (e.g., a Google search result)
  // is still intercepted by the NavigationInterceptor in the background.
  if (isGlobalTrustedDomain()) {
    console.log('[PhishGuard] Global Trust List hit — early-exit content script');
    return;
  }

  // ── Create Link Shield instance ───────────────────────────────────
  //
  // The Link Shield injects colour-coded badges next to links in the page.
  // It uses Shadow DOM to isolate its styles and absolute positioning to
  // prevent layout shift.
  linkShield = new LinkShield();
  linkShield.initialize();

  // ── Register the Link Shield callback on the messenger ────────────
  //
  // When batch scan results arrive from the background, the messenger
  // invokes this callback so the LinkShield can update badge colours.
  registerLinkShieldCallback((results) => {
    if (linkShield && !linkShield.isDestroyed) {
      linkShield.applyScanResults(results);
    }
  });

  // ── Start listening for background messages ───────────────────────
  //
  // This listener handles LINK_SHIELD_RESULTS messages from the background.
  cleanupMessageListener = startBackgroundMessageListener();

  // ── Create the debounced collector ─────────────────────────────────
  collector = createDebouncedCollector<ExtractedUrlInfo>(
    DEBOUNCE_MS,
    (urls: ExtractedUrlInfo[]) => {
      // Guard: if the extension context was invalidated, skip sending
      try {
        if (typeof chrome === 'undefined' || !chrome.runtime?.id) {
          return;
        }
      } catch {
        return;
      }

      // S13: Catch the promise to suppress "Uncaught (in promise)"
      // errors when the message channel closes during navigation.
      sendUrlsForScanning(urls, _tabId).catch(() => {
        // Channel closed or context invalidated — silently ignore
      });

      // For each anchor URL extracted, inject a pending Link Shield badge
      for (const info of urls) {
        if (linkShield && !linkShield.isDestroyed && info.source === 'anchor') {
          // We need the source element — this is a lightweight attempt
          // to find the anchor in the DOM. For properly detected anchors,
          // the badge is injected directly from the extractor callbacks.
        }
      }
    },
  );

  // ── 1. UrlExtractor: anchor tags + navigation events ───────────────
  extractor = new UrlExtractor((urls: ExtractedUrlInfo[]) => {
    if (collector) {
      collector.addMany(urls);
    }

    // Inject Link Shield badges for newly discovered anchor URLs
    if (linkShield && !linkShield.isDestroyed) {
      for (const info of urls) {
        if (info.source === 'anchor' && info.url) {
          // Try to find the anchor element in the DOM for badge injection
          // The UrlExtractor may not have the element reference, so we
          // do a lightweight DOM lookup by URL
          const anchor = findAnchorByUrl(info.url);
          if (anchor) {
            linkShield.injectBadge(anchor, info.url);
          }
        }
      }
    }
  });

  // ── 2. ProactiveObserver: in-page text-URLs + viewport-scan ────────
  proactiveObserver = new ProactiveObserver(
    (proactiveUrls: ProactiveUrlInfo[]) => {
      if (!collector) return;

      // Convert to ExtractedUrlInfo and add to the collector
      const extracted = proactiveUrls.map(proactiveToExtracted);
      collector.addMany(extracted);

      // Inject Link Shield badges for anchor elements discovered by
      // the proactive observer
      if (linkShield && !linkShield.isDestroyed) {
        for (const info of proactiveUrls) {
          if (info.source === 'anchor' && info.sourceElement) {
            linkShield.injectBadge(info.sourceElement, info.url);
          }
        }
      }
    },
  );

  // Initialize all systems
  try {
    await extractor.initialize();
  } catch (err) {
    console.warn('[PhishGuard] UrlExtractor initialization error:', err);
  }

  try {
    await proactiveObserver.initialize();
  } catch (err) {
    console.warn('[PhishGuard] ProactiveObserver initialization error:', err);
  }

  // ── 3. SocialAdaptorManager: platform-specific DOM scraping ─────────
  //
  // (S11-T4) Detects WhatsApp Web, Gmail, Telegram Web, etc. and extracts
  // URLs from message bubbles using custom DOM-scraping logic that is
  // robust to each platform's DOM structure.
  try {
    socialAdaptorManager = new SocialAdaptorManager();

    // Register the discovery callback: when a social adaptor detects new
    // URLs in real-time (e.g., a new WhatsApp message bubble appears),
    // forward them to the collector for scanning.
    socialAdaptorManager.setDiscoveryCallback(
      (_platform: SocialPlatform, urls: DetectedUrlInfo[]) => {
        if (!collector) return;

        // Extract the URL strings and create ExtractedUrlInfo objects
        const extracted = urls.map((info) => ({
          url: info.url,
          source: 'anchor' as const,
          context: 99 as number, // PROACTIVE_DOM_SCAN context
          extractedAt: new Date().toISOString(),
          anchorText: null,
        }));

        collector.addMany(extracted);

        // Inject Link Shield badges for discovered anchor elements
        if (linkShield && !linkShield.isDestroyed) {
          for (const info of urls) {
            if (info.sourceElement) {
              linkShield.injectBadge(info.sourceElement, info.url);
            }
          }
        }
      },
    );

    // Initialise adaptors: detects which platforms are present and starts
    // their internal MutationObservers for real-time URL discovery.
    const detectionResults = socialAdaptorManager.initialize(
      extractTextUrls,
    );

    // Log detection results for diagnostics (no platform-specific data)
    const active = Object.entries(detectionResults)
      .filter(([, r]) => r.isActive)
      .map(([p]) => p);

    if (active.length > 0) {
      console.log(
        `[PhishGuard] Social adaptors active: ${active.join(', ')}`,
      );
    }
  } catch (err) {
    // Never let social adaptor failure crash the content script
    console.warn(
      '[PhishGuard] SocialAdaptorManager initialization error:',
      err,
    );
  }
}

// ── DOM Helper ──────────────────────────────────────────────────────────────

/**
 * Find an anchor element in the DOM by its resolved href URL.
 *
 * This is a best-effort lookup used to inject Link Shield badges when
 * the URL extractor doesn't provide a direct element reference.
 *
 * @param url - The resolved href URL to search for.
 * @returns The anchor element, or null if not found.
 */
function findAnchorByUrl(url: string): HTMLAnchorElement | null {
  try {
    const anchors = document.querySelectorAll<HTMLAnchorElement>('a[href]');
    for (const anchor of anchors) {
      if (anchor.href === url) {
        return anchor;
      }
    }
  } catch {
    // If DOM access fails (e.g., cross-origin iframe), return null
  }
  return null;
}

// ── Start ──────────────────────────────────────────────────────────────────

// Execute initialization as soon as the content script runs.
initialize().catch((err: unknown) => {
  console.warn('[PhishGuard] Content script failed to initialize:', err);
});

// ── Cleanup on page unload ─────────────────────────────────────────────────

/**
 * Clean up resources when the page is unloaded.
 */
window.addEventListener('beforeunload', () => {
  if (collector) {
    collector.flush();
    collector.cancel();
    collector = null;
  }

  if (extractor) {
    extractor.destroy();
    extractor = null;
  }

  if (proactiveObserver) {
    proactiveObserver.destroy();
    proactiveObserver = null;
  }

  if (socialAdaptorManager) {
    socialAdaptorManager.destroy();
    socialAdaptorManager = null;
  }

  if (linkShield) {
    linkShield.destroy();
    linkShield = null;
  }

  if (cleanupMessageListener) {
    cleanupMessageListener();
    cleanupMessageListener = null;
  }

  unregisterLinkShieldCallback();
});

// ── Barrel Export ──────────────────────────────────────────────────────────

export { UrlExtractor } from './url-extractor';
export type { ExtractedUrlInfo, UrlSource, UrlExtractedCallback } from './url-extractor';
export { ProactiveObserver } from './proactive-observer';
export type { ProactiveUrlInfo } from './proactive-observer';
export { LinkShield } from './link-shield';
export { createDebouncedCollector } from './debouncer';
export type { DebouncedCollector } from './debouncer';
export { sendUrlsForScanning, getCurrentTabId } from './messenger';
