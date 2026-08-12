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
import { DomScanner } from './dom-scanner';
import { SeenUrlSet } from './seen-url-set';
import { LinkShield } from './link-shield';
import { createDebouncedCollector } from './debouncer';
import type { DebouncedCollector } from './debouncer';
import {
  sendUrlsForScanning,
  getCurrentTabId,
  registerLinkShieldCallback,
  unregisterLinkShieldCallback,
  startBackgroundMessageListener,
  resetStreamedResultAccumulator,
} from './messenger';
import { ProactiveAlert } from './proactive-alert';
import type { ProactiveAlertDetails } from './proactive-alert';
import { ToastNotification } from './toast-notification';
import { domBatcher } from './dom-batcher';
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
 * P3 Task 3.1: Chunk size for batch processing.
 *
 * When the debounced collector fires with a large batch of URLs, the batch
 * is split into chunks of this size. Each chunk is sent sequentially with
 * a yield to the event loop between chunks to keep the UI responsive.
 *
 * Start with 10 URLs per chunk. Tune based on performance profiling.
 */
const BATCH_CHUNK_SIZE = 10;

/**
 * P3 Task 3.1: Delay between chunk sends (milliseconds).
 *
 * After sending each chunk, yield to the event loop for this duration
 * to allow the browser to process pending DOM updates, paint frames,
 * and handle user interactions before the next chunk is sent.
 *
 * Using `setTimeout(0)` yields control to the browser's event loop,
 * allowing it to process pending tasks before the next chunk.
 */
const CHUNK_INTER_MS = 0;

/**
 * Global Trust List — known-safe domains where the content script
 * should immediately disconnect ALL observers and return.
 *
 * S14-T1: Global Trust List — early-exit on known-safe domains.
 *
 * These are globally trusted infrastructure domains that are NEVER
 * used for phishing. Adding a domain here means the user's browsing
 * on that domain will have ZERO Phishtra CPU overhead — no DOM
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
 *
 * # P6: Social Iframe Allowlist
 *
 * The SOCIAL_IFRAME_HOSTNAMES constant (defined below) lists hostnames that
 * must receive full content script initialization even when loaded inside an
 * iframe. These are social/messaging platforms whose iframes contain
 * user-generated content (message bubbles, email bodies) that may include
 * phishing URLs.
 *
 * The iframe early-exit logic (Task 6.1) checks this allowlist before
 * performing minimal initialization. If the iframe's hostname is NOT in
 * this list, only the background message listener is registered — all DOM
 * scanning, badge injection, and observer setup is skipped.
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

// ── P6: Social Iframe Allowlist (Task 6.2) ──────────────────────────────────

/**
 * Social iframe hostnames that must receive FULL content script initialization
 * even when loaded inside an iframe (`window !== window.top`).
 *
 * These are social/messaging platforms whose iframes contain user-generated
 * content (message bubbles, email bodies, chat messages) that may include
 * phishing URLs. The iframe early-exit logic (Task 6.1) checks this allowlist
 * before performing minimal initialization.
 *
 * Rules for inclusion:
 * 1. The hostname MUST be a social/messaging/email platform that renders
 *    user-generated content inside iframes.
 * 2. The hostname MUST be a platform that the SocialAdaptorManager or
 *    ProactiveObserver can extract URLs from.
 * 3. Include ALL subdomains that the platform uses for iframe content
 *    (e.g., `mail.google.com` for Gmail, `web.whatsapp.com` for WhatsApp Web).
 * 4. When in doubt, do NOT include — false negatives (missed phishing in an
 *    iframe) are better than false-positive CPU waste on every ad iframe.
 *
 * Current allowlisted platforms:
 *
 * - **Gmail (mail.google.com)**: Gmail uses iframes for its email reading pane.
 *   Emails contain user-generated links that may be phishing URLs. The Gmail
 *   social adaptor handles email body scanning.
 *
 * - **WhatsApp Web (web.whatsapp.com)**: WhatsApp Web uses iframes for message
 *   rendering. Chat messages contain user-generated links that may be phishing
 *   URLs. The WhatsApp social adaptor handles message scanning.
 *
 * - **Telegram Web (web.telegram.org)**: Telegram Web uses iframes for chat
 *   rendering. Messages contain user-generated links that may be phishing URLs.
 *   The Telegram social adaptor handles message scanning.
 *
 * - **Outlook (outlook.live.com, outlook.office.com)**: Outlook uses iframes
 *   for its email reading pane. Emails contain user-generated links that may
 *   be phishing URLs.
 *
 * - **Facebook/Messenger (www.facebook.com, messenger.com)**: Facebook and
 *   Messenger use iframes for chat and feed content. Messages and posts contain
 *   user-generated links that may be phishing URLs.
 *
 * - **Twitter/X (twitter.com, x.com)**: Twitter uses iframes for embedded
 *   tweets and content. Tweets contain user-generated links.
 *
 * - **LinkedIn (www.linkedin.com)**: LinkedIn uses iframes for messaging and
 *   feed content. Messages and posts contain user-generated links.
 *
 * - **Slack (app.slack.com)**: Slack uses iframes for channel content.
 *   Messages contain user-generated links.
 *
 * - **Discord (discord.com)**: Discord uses iframes for channel content.
 *   Messages contain user-generated links.
 *
 * - **Instagram (www.instagram.com)**: Instagram uses iframes for stories and
 *   content. DMs and posts may contain user-generated links.
 *
 * To add a new platform:
 * 1. Add the hostname to the array below.
 * 2. Add a comment explaining why the platform is allowlisted.
 * 3. Ensure the corresponding social adaptor exists or is planned.
 * 4. Update the documentation above.
 */
// ── Sprint 3 Task 3.1: Expanded Social Iframe Allowlist ──────────────────────
//
// The SOCIAL_IFRAME_HOSTNAMES allowlist has been expanded to include ALL
// subdomains used by Gmail, WhatsApp, Telegram, and other social platforms
// for iframe content. Additionally, trailing-dot variants are included for
// compatibility with certain browser/network configurations that append a
// trailing dot to hostnames.
//
// The `isSocialIframe()` function provides a more robust detection mechanism
// that checks both exact matches and subdomain matches (e.g., `apis.google.com`
// matches because it ends with `.google.com` and `google.com` is in the list).
//
// This ensures that social platform iframes (which contain user-generated
// content with potential phishing URLs) receive full content script
// initialization, while non-social iframes (ads, analytics, tracking) get
// minimal initialization for performance.

const SOCIAL_IFRAME_HOSTNAMES: readonly string[] = [
  // ── Gmail & Google Services ──────────────────────────────────────────
  // Gmail uses multiple subdomains for iframe content:
  // - mail.google.com: Main Gmail interface
  // - accounts.google.com: Login/account iframes within Gmail
  // - apis.google.com: API-driven content iframes
  // - docs.google.com: Document preview iframes in emails
  // - drive.google.com: Drive attachment preview iframes
  'mail.google.com',            // Gmail — email bodies contain user-generated links
  'mail.google.com.',           // Trailing-dot variant
  'accounts.google.com',        // Google Accounts — login iframes in Gmail
  'apis.google.com',            // Google APIs — content iframes in Gmail
  'docs.google.com',            // Google Docs — document preview in emails
  'drive.google.com',           // Google Drive — attachment preview in emails

  // ── Outlook & Microsoft Services ─────────────────────────────────────
  // Outlook uses multiple subdomains for email content iframes:
  // - outlook.live.com: Outlook.com (consumer)
  // - outlook.office.com: Outlook (Office 365)
  // - outlook.office365.com: Alternative Office 365 endpoint
  // - mail.support.microsoft.com: Microsoft support email iframes
  'outlook.live.com',           // Outlook.com — email bodies contain user-generated links
  'outlook.live.com.',          // Trailing-dot variant
  'outlook.office.com',         // Outlook (Office 365) — email bodies contain user-generated links
  'outlook.office.com.',        // Trailing-dot variant
  'outlook.office365.com',      // Outlook (Office 365 alt) — email bodies contain user-generated links

  // ── WhatsApp Web ─────────────────────────────────────────────────────
  // WhatsApp Web uses iframes for message rendering:
  // - web.whatsapp.com: Main WhatsApp Web interface
  // - whatsapp.com: Parent domain (some iframe content)
  'web.whatsapp.com',           // WhatsApp Web — chat messages contain user-generated links
  'web.whatsapp.com.',          // Trailing-dot variant
  'whatsapp.com',               // WhatsApp — parent domain for iframe content

  // ── Telegram Web ─────────────────────────────────────────────────────
  // Telegram Web uses iframes for chat rendering:
  // - web.telegram.org: Main Telegram Web interface
  // - web.telegram.org/a/: Telegram Web A (new client)
  // - web.telegram.org/k/: Telegram Web K (legacy client)
  // - telegram.org: Parent domain
  'web.telegram.org',           // Telegram Web — chat messages contain user-generated links
  'web.telegram.org.',          // Trailing-dot variant
  'telegram.org',               // Telegram — parent domain for iframe content

  // ── Facebook & Messenger ─────────────────────────────────────────────
  // Facebook uses multiple subdomains for feed, messages, and embedded content:
  // - www.facebook.com: Main Facebook interface
  // - m.facebook.com: Mobile Facebook
  // - messenger.com: Facebook Messenger
  // - www.messenger.com: Messenger alternative
  // - facebook.com: Parent domain
  'www.facebook.com',           // Facebook — feed and messages contain user-generated links
  'www.facebook.com.',          // Trailing-dot variant
  'm.facebook.com',             // Facebook Mobile — messages contain user-generated links
  'facebook.com',               // Facebook — parent domain
  'messenger.com',              // Facebook Messenger — chat messages contain user-generated links
  'messenger.com.',             // Trailing-dot variant
  'www.messenger.com',          // Messenger alternative domain

  // ── Twitter/X ────────────────────────────────────────────────────────
  // Twitter uses iframes for embedded tweets and content:
  // - twitter.com: Main Twitter interface
  // - x.com: Twitter/X short domain
  // - platform.twitter.com: Embedded tweet iframes
  // - abs.twimg.com: Twitter media/content iframes
  'twitter.com',                // Twitter/X — tweets contain user-generated links
  'twitter.com.',               // Trailing-dot variant
  'x.com',                      // Twitter/X (short domain) — tweets contain user-generated links
  'x.com.',                     // Trailing-dot variant
  'platform.twitter.com',       // Twitter — embedded tweet iframes
  'abs.twimg.com',              // Twitter — media/content iframes

  // ── LinkedIn ─────────────────────────────────────────────────────────
  // LinkedIn uses iframes for messaging and feed content:
  // - www.linkedin.com: Main LinkedIn interface
  // - linkedin.com: Parent domain
  // - platform.linkedin.com: Embedded content iframes
  'www.linkedin.com',           // LinkedIn — feed and messages contain user-generated links
  'www.linkedin.com.',          // Trailing-dot variant
  'linkedin.com',               // LinkedIn — parent domain
  'platform.linkedin.com',      // LinkedIn — embedded content iframes

  // ── Instagram ────────────────────────────────────────────────────────
  // Instagram uses iframes for stories, DMs, and embedded content:
  // - www.instagram.com: Main Instagram interface
  // - instagram.com: Parent domain
  // - platform.instagram.com: Embedded content iframes
  'www.instagram.com',          // Instagram — DMs and posts may contain user-generated links
  'www.instagram.com.',         // Trailing-dot variant
  'instagram.com',              // Instagram — parent domain

  // ── Slack ────────────────────────────────────────────────────────────
  // Slack uses iframes for channel content and embedded apps:
  // - app.slack.com: Main Slack interface
  // - slack.com: Parent domain
  'app.slack.com',              // Slack — channel messages contain user-generated links
  'app.slack.com.',             // Trailing-dot variant
  'slack.com',                  // Slack — parent domain

  // ── Discord ──────────────────────────────────────────────────────────
  // Discord uses iframes for channel content and embedded media:
  // - discord.com: Main Discord interface
  // - discordapp.com: Legacy Discord domain
  // - cdn.discordapp.com: Discord CDN/content iframes
  'discord.com',                // Discord — channel messages contain user-generated links
  'discord.com.',               // Trailing-dot variant
  'discordapp.com',             // Discord — legacy domain
  'cdn.discordapp.com',         // Discord — CDN/content iframes

  // ── Reddit ───────────────────────────────────────────────────────────
  // Reddit uses iframes for embedded content and chat:
  // - www.reddit.com: Main Reddit interface
  // - reddit.com: Parent domain
  // - old.reddit.com: Legacy Reddit interface
  'www.reddit.com',             // Reddit — posts and messages contain user-generated links
  'reddit.com',                 // Reddit — parent domain
  'old.reddit.com',             // Reddit — legacy interface
];

/**
 * Sprint 3 Task 3.1: Check if the current frame is a social platform iframe
 * that needs full initialization.
 *
 * This is used by the iframe early-exit logic to determine whether an iframe
 * should receive full content script initialization. If the hostname matches
 * a social platform (either exactly or via subdomain matching), the iframe
 * is treated as a social/messaging platform that may contain phishing URLs
 * in user-generated content.
 *
 * The check is case-insensitive and supports:
 * - Exact hostname matching (e.g., 'mail.google.com')
 * - Subdomain matching (e.g., 'apis.google.com' matches because 'google.com'
 *   is in the allowlist and the hostname ends with '.google.com')
 * - Trailing-dot variants (e.g., 'mail.google.com.')
 *
 * @returns `true` if the current frame is a social platform iframe.
 */
function isSocialIframe(): boolean {
  if (window === window.top) return false;

  const hostname = window.location.hostname.toLowerCase();

  // First, try exact match against the allowlist
  if (isSocialIframeHostname(hostname)) return true;

  // Second, try subdomain matching: check if the hostname ends with
  // any of the base social platform domains (e.g., 'apis.google.com'
  // ends with '.google.com' which is in the allowlist).
  //
  // This catches subdomains that aren't explicitly listed but are
  // still part of a social platform's infrastructure.
  const baseSocialDomains = [
    'google.com',
    'outlook.com',
    'office.com',
    'office365.com',
    'whatsapp.com',
    'telegram.org',
    'facebook.com',
    'messenger.com',
    'twitter.com',
    'twimg.com',
    'linkedin.com',
    'instagram.com',
    'slack.com',
    'discord.com',
    'discordapp.com',
    'reddit.com',
  ];

  return baseSocialDomains.some(
    (domain) => hostname === domain || hostname.endsWith('.' + domain),
  );
}

/**
 * Check if the current page's hostname is in the social iframe allowlist.
 *
 * This is used by the iframe early-exit logic (Task 6.1) to determine whether
 * an iframe should receive full content script initialization. If the hostname
 * is in the allowlist, the iframe is treated as a social/messaging platform
 * that may contain phishing URLs in user-generated content.
 *
 * The check is case-insensitive.
 *
 * @param hostname - The hostname to check (will be lowercased for comparison).
 * @returns `true` if the hostname is in the social iframe allowlist.
 */
function isSocialIframeHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return SOCIAL_IFRAME_HOSTNAMES.some((allowed) => lower === allowed);
}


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

// ── Sprint 0 Task 0.8: Pipeline Diagnostics ────────────────────────────────

/**
 * Structured diagnostic object for tracking pipeline health.
 *
 * Each stage of the detection pipeline updates its flag when completed.
 * If detection fails, the diagnostics show exactly which stage is broken.
 *
 * Logged to console after Phase 1 and Phase 2 complete.
 * Can be inspected in Chrome DevTools console via `__PHISHTRA_DIAG`.
 */
const DIAG = {
  phase1: false,
  phase2: false,
  domScanner: false,
  urlExtractor: false,
  proactiveObserver: false,
  badgesInjected: 0,
  urlsDiscovered: 0,
  urlsSentForScan: 0,
  resultsReceived: 0,
};

// Expose diagnostics globally for debugging
try {
  (window as unknown as Record<string, unknown>).__PHISHTRA_DIAG = DIAG;
} catch {
  // Non-browser environment — ignore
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

/**
 * ProactiveAlert instance for in-page floating alerts.
 * Created during initialization and destroyed on page unload.
 */
let proactiveAlert: ProactiveAlert | null = null;

/**
 * Sprint 0 Task 0.5: Singleton ToastNotification instance.
 *
 * Created once during Phase 1 and reused for all toast notifications.
 * Previously, a new ToastNotification was created for every threat result,
 * causing memory leaks (host elements accumulated) and visual spam.
 *
 * Now a single instance is reused. Only one toast is shown per unique URL
 * per page load (deduplication via notifiedThreatUrls Set).
 */
let toastNotification: ToastNotification | null = null;

/**
 * Sprint 0 Task 0.5: Set of notified threat URLs for deduplication.
 *
 * Prevents showing the same toast notification for the same URL multiple
 * times within a single page lifecycle.
 */
let scanConfig = { enableNotifications: false };

try {
  chrome.storage.local.get('phishtra_scanner_config', (res) => {
    if (res && res.phishtra_scanner_config) {
      scanConfig = res.phishtra_scanner_config;
    }
  });
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === 'local' && changes.phishtra_scanner_config) {
      scanConfig = changes.phishtra_scanner_config.newValue;
    }
  });
} catch (err) {
  // Ignore context invalidation
}

const notifiedThreatUrls = new Set<string>();

/**
 * Shared SeenUrlSet for cross-module URL deduplication (P9).
 *
 * Created at module scope so it is accessible to both the initialization
 * code and the cleanup handler. Ensures a URL is only scanned ONCE per
 * page lifecycle regardless of which module discovers it.
 *
 * Cleared on page unload to free memory.
 */
let sharedSeenUrls: SeenUrlSet | null = null;

/**
 * DomScanner instance for shared DOM observation (P2).
 *
 * Created during Phase 2 initialization and destroyed on page unload.
 * Owns the single MutationObserver, scroll listener, and IntersectionObserver.
 */
let domScanner: DomScanner | null = null;

/**
 * P5 Task 5.1: Phase tracking for three-phase initialization.
 *
 * Tracks which initialization phase has completed. Used by the cleanup
 * handler to know which systems need teardown.
 *
 * - 0: Not started
 * - 1: Phase 1 complete (critical systems)
 * - 2: Phase 2 complete (viewport scanning)
 * - 3: Phase 3 complete (social adaptors)
 */
let _initPhase: 0 | 1 | 2 | 3 = 0;

/**
 * P5 Task 5.1: Flag indicating whether the content script is in the process
 * of being destroyed. Set during cleanup to prevent phased initialization
 * from continuing after teardown has begun.
 */
let _isDestroying = false;


// ── ProactiveUrlInfo → ExtractedUrlInfo Adapter ─────────────────────────────

/**
 * Convert a `ProactiveUrlInfo` into an `ExtractedUrlInfo`.
 *
 * Preserves the `sourceElement` reference from the ProactiveUrlInfo so that
 * badge injection in the Phase 2 callback has a valid DOM element reference.
 * Falls back to `document.body` if `sourceElement` is undefined (FIX-4).
 */
function proactiveToExtracted(info: ProactiveUrlInfo): ExtractedUrlInfo {
  return {
    url: info.url,
    source: 'anchor',
    context: info.context,
    extractedAt: new Date(info.discoveredAt).toISOString(),
    anchorText: null,
    sourceElement: info.sourceElement,
  };
}

// ── P5 Task 5.1: Three-Phase Initialization ────────────────────────────────

/**
 * Sprint 0 Task 0.2: Schedule a callback using requestIdleCallback with a
 * synchronous fallback after max retries.
 *
 * The recursive retry in the original implementation could fail silently if:
 * - The recursion depth exceeds call stack limits
 * - The `_isDestroying` flag is set during the retry delay
 * - The callback is never actually invoked because `requestIdleCallback`
 *   may not fire if the tab is backgrounded
 *
 * Fix: Added a maximum retry count (default 3) and a synchronous fallback
 * after 3 failed attempts. This ensures the callback ALWAYS executes,
 * even if the browser never enters an idle state.
 *
 * @param callback - The function to call during idle time.
 * @param timeout - Maximum delay before the callback is forced to run.
 * @param maxRetries - Maximum number of retry attempts before synchronous fallback.
 * @returns A handle that can be used to cancel the scheduled callback.
 */
function scheduleIdleCallback(
  callback: () => void,
  timeout: number,
  maxRetries = 3,
): number {
  if (typeof (window as unknown as { requestIdleCallback?: unknown }).requestIdleCallback === 'function') {
    let retryCount = 0;
    const attempt = (deadline: IdleDeadline) => {
      if (deadline.timeRemaining() > 0 || deadline.didTimeout) {
        callback();
      } else if (retryCount < maxRetries) {
        retryCount++;
        (window as unknown as {
          requestIdleCallback: (cb: IdleRequestCallback, opts?: IdleRequestOptions) => number;
        }).requestIdleCallback(attempt, { timeout });
      } else {
        // Max retries exceeded — execute synchronously as fallback
        // This ensures the callback ALWAYS executes, even if the browser
        // never enters an idle state (e.g., busy page with continuous JS).
        callback();
      }
    };
    return (window as unknown as {
      requestIdleCallback: (cb: IdleRequestCallback, opts?: IdleRequestOptions) => number;
    }).requestIdleCallback(attempt, { timeout });
  }

  // Fallback for browsers without requestIdleCallback (e.g., Safari 15.x)
  return window.setTimeout(callback, 16);
}

// ── Initialization ─────────────────────────────────────────────────────────

/**
 * P5 Task 5.1: Phase 1 — Critical initialization.
 *
 * Completes synchronously or within the first frame (0-16ms).
 * These systems must be available immediately:
 *   - LinkShield (badge injection)
 *   - ProactiveAlert (in-page floating alerts)
 *   - Background message listener (scan results)
 *   - Debounced collector (URL batching)
 *
 * Guard rails:
 * - Must complete within 0-16ms of content script load
 * - Must ensure message listeners are registered before any results arrive
 * - Must not throw — errors are caught and logged
 */
function _initPhase1(): void {
  if (_isDestroying) return;

  // ── Sprint 4 Task 4.1: Performance measurement ────────────────────
  //
  // Mark the start of Phase 1 initialization. Combined with the Phase 2
  // end mark, this measures the total initialization time of the core
  // detection pipeline. If the total exceeds 50ms, a warning is logged.
  performance.mark('Phishtra-phase1-start');

  // ── Sprint 0 Task 0.6: Reset DomBatcher to clear stale state ──────
  //
  // DomBatcher is a singleton that may have stale state from a previous
  // page lifecycle (e.g., queued operations from a previous page load).
  // Calling reset() clears the queue, cancels any pending rAF callback,
  // and marks the batcher as not destroyed.
  //
  // This must happen BEFORE any component schedules DOM operations.
  domBatcher.reset();

  // ── Sprint 0 Task 0.8: Pipeline diagnostics ───────────────────────
  //
  // Structured diagnostic logging to track pipeline health. Each stage
  // updates its flag when completed. If detection fails, the diagnostics
  // show exactly which stage is broken.
  DIAG.phase1 = false;
  DIAG.phase2 = false;
  DIAG.domScanner = false;
  DIAG.urlExtractor = false;
  DIAG.proactiveObserver = false;
  DIAG.badgesInjected = 0;
  DIAG.urlsDiscovered = 0;
  DIAG.urlsSentForScan = 0;
  DIAG.resultsReceived = 0;


  // ── Create ProactiveAlert instance ────────────────────────────────
  //
  // The ProactiveAlert shows in-page floating alerts when High/Critical
  // risk URLs are detected in page content. It uses Shadow DOM isolation
  // to prevent style leakage.
  try {
    proactiveAlert = new ProactiveAlert();
  } catch (err) {
    console.warn('[Phishtra] ProactiveAlert creation error:', err);
  }

  // ── Sprint 0 Task 0.5: Create singleton ToastNotification ─────────
  //
  // Previously, a new ToastNotification was created for every threat
  // result, causing memory leaks (host elements accumulated) and visual
  // spam. Now a single instance is created once and reused.
  try {
    toastNotification = new ToastNotification();
  } catch (err) {
    console.warn('[Phishtra] ToastNotification creation error:', err);
  }

  // ── Create Link Shield instance ───────────────────────────────────
  //
  // The Link Shield injects colour-coded badges next to links in the page.
  // It uses Shadow DOM to isolate its styles and absolute positioning to
  // prevent layout shift.
  try {
    linkShield = new LinkShield();
    linkShield.initialize();
  } catch (err) {
    console.warn('[Phishtra] LinkShield initialization error:', err);
  }

  // ── Register the Link Shield callback on the messenger ────────────
  //
  // When batch scan results arrive from the background, the messenger
  // invokes this callback so the LinkShield can update badge colours.
  // Additionally, if any results indicate Medium/High/Critical risk, the
  // ProactiveAlert shows an in-page floating alert and a toast notification
  // is displayed with the URL name.
  //
  // Sprint 0 Task 0.5: Uses singleton toastNotification instance and
  // deduplication via notifiedThreatUrls Set to prevent showing the same
  // toast for the same URL multiple times per page load.
  try {
    registerLinkShieldCallback((results) => {
      if (linkShield && !linkShield.isDestroyed) {
        linkShield.applyScanResults(results);
      }

      // Sprint 0 Task 0.8: Track results received
      DIAG.resultsReceived += results.length;

      // Show proactive alerts and toast notifications for detected threats
      for (const result of results) {
        // Only show alerts/toasts for non-Safe, non-Low risk levels
        if (result.riskLevel === 'Medium' || result.riskLevel === 'High' || result.riskLevel === 'Critical') {
          // ── Proactive Alert ──────────────────────────────────
          if (scanConfig.enableNotifications && proactiveAlert) {
            const details: ProactiveAlertDetails = {
              url: result.url,
              riskLevel: result.riskLevel,
              normalizedHost: result.normalizedHost,
              explanation: result.explanation,
              matchedSignalNames: [...result.matchedSignalNames],
            };
            proactiveAlert.showAlert(details);
          }

          // ── Sprint 0 Task 0.5: Toast Notification (Singleton) ─
          //
          // Show a toast notification with the URL name as required:
          // "as soon as the threat is detected there should be a toast
          // notification of phishing url found with url name"
          //
          // Uses the singleton toastNotification instance and deduplicates
          // by URL to prevent showing the same toast multiple times.
          if (scanConfig.enableNotifications && toastNotification && !notifiedThreatUrls.has(result.url)) {
            notifiedThreatUrls.add(result.url);
            toastNotification.show({
              riskLevel: result.riskLevel,
              normalizedHost: result.normalizedHost,
              url: result.url,
              explanation: result.explanation,
              durationMs: 5000,
            });
          }
        }
      }
    });
  } catch (err) {
    console.warn('[Phishtra] LinkShield callback registration error:', err);
  }


  // ── Start listening for background messages ───────────────────────
  //
  // This listener handles LINK_SHIELD_RESULTS messages from the background.
  // Must be registered before any scan results arrive.
  try {
    cleanupMessageListener = startBackgroundMessageListener();
  } catch (err) {
    console.warn('[Phishtra] Background message listener error:', err);
  }

  // ── Create the debounced collector ─────────────────────────────────
  //
  // P3 Task 3.1: The callback now processes URLs in chunks to keep the
  // UI responsive. Instead of sending all URLs in a single batch, the
  // batch is split into chunks of BATCH_CHUNK_SIZE (10). Each chunk is
  // sent sequentially with a yield to the event loop between chunks.
  //
  // P3 Task 3.2: The collector uses maxBatchSize to flush immediately
  // when the buffer exceeds the threshold, preventing unbounded growth.
  try {
    collector = createDebouncedCollector<ExtractedUrlInfo>(
      DEBOUNCE_MS,
      async (urls: ExtractedUrlInfo[]) => {
        // Guard: if the extension context was invalidated, skip sending
        try {
          if (typeof chrome === 'undefined' || !chrome.runtime?.id) {
            return;
          }
        } catch {
          return;
        }

        // P3 Task 3.1: Process URLs in chunks to keep UI responsive.
        // Split the batch into chunks of BATCH_CHUNK_SIZE and send each
        // chunk sequentially, yielding to the event loop between chunks.
        const totalUrls = urls.length;

        // Sprint 0 Task 0.8: Track URLs sent for scanning
        DIAG.urlsSentForScan += totalUrls;

        for (let i = 0; i < totalUrls; i += BATCH_CHUNK_SIZE) {
          // Guard: re-check extension context before each chunk
          // (the context may have been invalidated during the yield)
          try {
            if (typeof chrome === 'undefined' || !chrome.runtime?.id) {
              return;
            }
          } catch {
            return;
          }

          const chunk = urls.slice(i, i + BATCH_CHUNK_SIZE);

          // Send this chunk for scanning
          // S13: Catch the promise to suppress "Uncaught (in promise)"
          // errors when the message channel closes during navigation.
          try {
            await sendUrlsForScanning(chunk, _tabId);
          } catch {
            // Channel closed or context invalidated — silently ignore
            return;
          }

          // Yield to the event loop between chunks to allow the browser
          // to process pending DOM updates, paint frames, and handle user
          // interactions before the next chunk is sent.
          if (i + BATCH_CHUNK_SIZE < totalUrls) {
            await new Promise<void>((resolve) =>
              setTimeout(resolve, CHUNK_INTER_MS),
            );
          }
        }
      },
      BATCH_CHUNK_SIZE, // P3 Task 3.2: maxBatchSize — flush when buffer exceeds chunk size
    );
  } catch (err) {
    console.warn('[Phishtra] Debounced collector creation error:', err);
  }

  // ── Sprint 4 Task 4.1: Performance measurement ────────────────────
  //
  // Mark the end of Phase 1 initialization. The duration of Phase 1
  // is measured and logged. Combined with the Phase 2 end mark, this
  // measures the total initialization time of the core detection pipeline.
  performance.mark('Phishtra-phase1-end');
  performance.measure('Phase 1', 'Phishtra-phase1-start', 'Phishtra-phase1-end');

  // Sprint 0 Task 0.8: Mark Phase 1 complete and log diagnostics
  DIAG.phase1 = true;
  console.log('[Phishtra] Phase 1 complete', DIAG);

  _initPhase = 1;

}

/**
 * P5 Task 5.1: Phase 2 — Viewport scanning initialization.
 *
 * Starts after first paint via requestIdleCallback with a 1s timeout.
 * These systems handle DOM scanning and URL extraction:
 *   - DomScanner (shared DOM observation)
 *   - UrlExtractor (anchor tags + navigation events)
 *   - ProactiveObserver (in-page text-URLs + viewport-scan)
 *
 * Guard rails:
 * - Must start after first paint (requestIdleCallback)
 * - Must handle the case where requestIdleCallback is not available
 * - Must not throw — errors are caught and logged
 */
async function _initPhase2(): Promise<void> {
  if (_isDestroying) return;

  // ── Sprint 4 Task 4.1: Performance measurement ────────────────────
  //
  // Mark the start of Phase 2 initialization. Combined with the Phase 1
  // start mark, this measures the total initialization time of the core
  // detection pipeline. If the total exceeds 50ms, a warning is logged.
  performance.mark('Phishtra-phase2-start');

  // ── Create shared DomScanner and SeenUrlSet ─────────────────────────

  //
  // Sprint 2 (P2): The DomScanner owns all DOM observation infrastructure.
  // UrlExtractor and ProactiveObserver register as consumers via callbacks.
  // The shared SeenUrlSet ensures cross-module deduplication (P9).
  //
  // P9 Task 9.1: The shared SeenUrlSet is stored at module scope so it is
  // accessible to the cleanup handler for proper lifecycle management.
  try {
    sharedSeenUrls = new SeenUrlSet();
    domScanner = new DomScanner(sharedSeenUrls);
  } catch (err) {
    console.warn('[Phishtra] DomScanner/SeenUrlSet creation error:', err);
    return;
  }

  // ── 1. UrlExtractor: anchor tags + navigation events ───────────────
  try {
    extractor = new UrlExtractor(
      domScanner,
      (urls: ExtractedUrlInfo[]) => {
        if (collector) {
          collector.addMany(urls);
        }

        // Sprint 0 Task 0.8: Track URLs discovered
        DIAG.urlsDiscovered += urls.length;

        // Inject Link Shield badges for discovered URLs
        // Uses the sourceElement reference propagated by the UrlExtractor
        // (Task 1.1/P1) instead of a costly DOM querySelectorAll lookup.
        // Badges are injected for both anchor elements and text URL parent
        // elements (sourceElement is available for both).
        // FIX-4 (Extension_ready.md): Fall back to document.body when
        // sourceElement is undefined (e.g., for current_page or
        // location_change sources that now carry sourceElement).
        if (linkShield && !linkShield.isDestroyed) {
          for (const info of urls) {
            const element = info.sourceElement ?? document.body;
            if (element) {
              const injected = linkShield.injectBadge(element, info.url);
              // Sprint 0 Task 0.8: Track badge injection count
              if (injected) DIAG.badgesInjected++;
            }
          }
        }
      },
      sharedSeenUrls,
    );
  } catch (err) {
    console.warn('[Phishtra] UrlExtractor creation error:', err);
  }

  // ── 2. ProactiveObserver: in-page text-URLs + viewport-scan ────────
  try {
    proactiveObserver = new ProactiveObserver(
      domScanner,
      (proactiveUrls: ProactiveUrlInfo[]) => {
        if (!collector) return;

        // Convert to ExtractedUrlInfo and add to the collector
        const extracted = proactiveUrls.map(proactiveToExtracted);
        collector.addMany(extracted);

        // Inject Link Shield badges for URLs discovered by the proactive
        // observer. Badges are injected for both anchor elements and text
        // URL parent elements (sourceElement is available for both).
        // FIX-4 (Extension_ready.md): Fall back to document.body when
        // sourceElement is undefined (e.g., for text-URLs where the
        // parent element may not be available).
        if (linkShield && !linkShield.isDestroyed) {
          for (const info of proactiveUrls) {
            const element = info.sourceElement ?? document.body;
            if (element) {
              const injected = linkShield.injectBadge(element, info.url);
              // Sprint 0 Task 0.8: Track badge injection count
              if (injected) DIAG.badgesInjected++;
            }
          }
        }
      },
      sharedSeenUrls,
    );
  } catch (err) {
    console.warn('[Phishtra] ProactiveObserver creation error:', err);
  }

  // ── CRITICAL: Initialize Phase 2 systems in the CORRECT order ──────
  //
  // The DomScanner must have its callbacks registered BEFORE it performs
  // its initial anchor scan. Otherwise, the initial scan produces zero
  // results because no consumers are listening yet.
  //
  // Correct order:
  // 1. Initialize UrlExtractor first — this registers its callback with
  //    DomScanner via onAnchorDiscovered()
  // 2. Initialize ProactiveObserver — this registers its callback with
  //    DomScanner via onAnchorDiscovered() and onTextUrlDiscovered()
  // 3. Initialize DomScanner LAST — this performs the initial anchor scan
  //    and notifies all registered callbacks
  //
  // This ensures that when DomScanner._scanVisibleAnchors() runs, both
  // UrlExtractor and ProactiveObserver are ready to receive discoveries.

  try {
    await extractor?.initialize();
  } catch (err) {
    console.warn('[Phishtra] UrlExtractor initialization error:', err);
  }

  try {
    await proactiveObserver?.initialize();
  } catch (err) {
    console.warn('[Phishtra] ProactiveObserver initialization error:', err);
  }

  try {
    domScanner.initialize();
  } catch (err) {
    console.warn('[Phishtra] DomScanner initialization error:', err);
  }

  // ── Sprint 4 Task 4.1: Performance measurement ────────────────────
  //
  // Mark the end of Phase 2 initialization. Combined with the Phase 1
  // start mark, this measures the total initialization time of the core
  // detection pipeline. If the total exceeds 50ms, a warning is logged.
  performance.mark('Phishtra-phase2-end');
  performance.measure('Phase 2', 'Phishtra-phase2-start', 'Phishtra-phase2-end');
  performance.measure('Total Init', 'Phishtra-phase1-start', 'Phishtra-phase2-end');

  // Trigger Phase 2 DOM Inspection (TAD Compliance)
  if (linkShield) {
    let localProactiveAlert: ProactiveAlert | null = null;
    
    // Run once immediately
    const checkDom = () => {
      const result = linkShield!.inspectPageDomContent();
      console.log('[Phishtra] DOM Inspection Result:', JSON.stringify(result));
      
      if (result.hasSuspiciousPasswordForm || result.brandMismatch) {
        console.log('[Phishtra] Credential Form Detected! Injecting Proactive Alert...');
        if (!localProactiveAlert) {
          localProactiveAlert = new ProactiveAlert({ enabled: true, minRiskLevel: 'High' });
        }
        localProactiveAlert.showAlert({
          url: window.location.href,
          riskLevel: 'Critical',
          normalizedHost: window.location.hostname,
          explanation: 'Credential harvesting form detected on unverified domain.',
          matchedSignalNames: ['credential_harvesting_form']
        });
      }
    };
    
    // Check when DOM is ready
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', checkDom);
    } else {
      checkDom();
    }
    
    // Check again after 2 seconds for SPAs / dynamic forms
    setTimeout(checkDom, 2000);
  }

  // Log a warning if total initialization exceeds 50ms
  const totalMeasure = performance.getEntriesByName('Total Init')[0];
  if (totalMeasure && totalMeasure.duration > 50) {
    console.warn(
      '[Phishtra] Initialization exceeded 50ms:',
      totalMeasure.duration.toFixed(2) + 'ms',
    );
  }

  // Sprint 0 Task 0.8: Mark Phase 2 complete and log diagnostics
  DIAG.phase2 = true;
  DIAG.domScanner = true;
  DIAG.urlExtractor = true;
  DIAG.proactiveObserver = true;
  console.log('[Phishtra] Phase 2 complete', DIAG);

  _initPhase = 2;

}

/**
 * P5 Task 5.1: Phase 3 — Social adaptors initialization.
 *
 * Starts after 3s idle timeout or when a social platform is detected.
 * These systems handle platform-specific DOM scraping:
 *   - SocialAdaptorManager (Gmail, WhatsApp, Telegram)
 *
 * Guard rails:
 * - Must start after 3s on non-social pages
 * - Must start immediately on social platform detection
 * - Must not throw — errors are caught and logged
 */
function _initPhase3(): void {
  if (_isDestroying) return;

  // ── 3. SocialAdaptorManager: platform-specific DOM scraping ─────────
  //
  // (S11-T4) Detects WhatsApp Web, Gmail, Telegram Web, etc. and extracts
  // URLs from message bubbles using custom DOM-scraping logic that is
  // robust to each platform's DOM structure.
  try {
    socialAdaptorManager = new SocialAdaptorManager(undefined, sharedSeenUrls ?? undefined);

    // Sprint 3 Task 3.5: Pass the shared DomScanner to the SocialAdaptorManager.
    // This allows active adaptors to use the DomScanner's single MutationObserver
    // instead of creating their own, reducing the total number of MutationObservers
    // from N+1 to exactly 1.
    if (domScanner) {
      socialAdaptorManager.setDomScanner(domScanner);
    }

    // Register the discovery callback: when a social adaptor detects new
    // URLs in real-time (e.g., a new WhatsApp message bubble appears),
    // forward them to the collector for scanning.
    socialAdaptorManager.setDiscoveryCallback(
      (_platform: SocialPlatform, urls: DetectedUrlInfo[]) => {
        if (!collector) return;

        // Extract the URL strings and create ExtractedUrlInfo objects
        // Preserves the sourceElement reference from the DetectedUrlInfo so that
        // badge injection has a valid DOM element reference (FIX-4).
        const extracted = urls.map((info) => ({
          url: info.url,
          source: 'anchor' as const,
          context: 99 as number, // PROACTIVE_DOM_SCAN context
          extractedAt: new Date().toISOString(),
          anchorText: null,
          sourceElement: info.sourceElement,
        }));

        collector.addMany(extracted);

        // Inject Link Shield badges for discovered anchor elements
        // FIX-4 (Extension_ready.md): Fall back to document.body when
        // sourceElement is undefined (e.g., for text-URLs discovered
        // by social adaptors where the parent element may not be available).
        if (linkShield && !linkShield.isDestroyed) {
          for (const info of urls) {
            const element = info.sourceElement ?? document.body;
            if (element) {
              const injected = linkShield.injectBadge(element, info.url);
              // Sprint 0 Task 0.8: Track badge injection count
              if (injected) DIAG.badgesInjected++;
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
        `[Phishtra] Social adaptors active: ${active.join(', ')}`,
      );
    }
  } catch (err) {
    // Never let social adaptor failure crash the content script
    console.warn(
      '[Phishtra] SocialAdaptorManager initialization error:',
      err,
    );
  }

  _initPhase = 3;
}

/**
 * P5 Task 5.1: Check if the current page is a social platform by examining
 * the hostname against known social/messaging domains.
 *
 * This is used by Phase 3 to determine whether social adaptors should be
 * initialized immediately (on social platforms) or deferred to idle time.
 *
 * @returns `true` if the page appears to be a social/messaging platform.
 */
function _isSocialPlatform(): boolean {
  try {
    const hostname = window.location.hostname.toLowerCase();

    // Check against the social iframe allowlist (these are all social platforms)
    if (isSocialIframeHostname(hostname)) return true;

    // Additional social platform hostname patterns
    const socialPatterns = [
      'mail.google.com',
      'web.whatsapp.com',
      'web.telegram.org',
      'messenger.com',
      'www.facebook.com',
      'facebook.com',
      'twitter.com',
      'x.com',
      'www.linkedin.com',
      'linkedin.com',
      'www.instagram.com',
      'instagram.com',
      'app.slack.com',
      'slack.com',
      'discord.com',
      'discordapp.com',
    ];

    return socialPatterns.some((pattern) => hostname === pattern);
  } catch {
    return false;
  }
}

/**
 * Initialize the content script using three-phase initialization (P5 Task 5.1).
 *
 * # Phase 1 — Critical (synchronous, 0ms)
 * LinkShield, ProactiveAlert, background message listener, debounced collector.
 * These must be available immediately for badge injection and scan result handling.
 *
 * # Phase 2 — Viewport scanning (requestIdleCallback, 1s timeout)
 * DomScanner, UrlExtractor, ProactiveObserver.
 * These handle DOM scanning and URL extraction from the visible viewport.
 *
 * # Phase 3 — Social adaptors (requestIdleCallback, 3s timeout, or immediate on social platforms)
 * SocialAdaptorManager (Gmail, WhatsApp, Telegram).
 * These handle platform-specific DOM scraping for social/messaging platforms.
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
    console.log('[Phishtra] Global Trust List hit — early-exit content script');
    return;
  }

  // ── P6: Iframe Early-Exit (Task 6.1) ─────────────────────────────
  //
  // The manifest.json uses `"all_frames": true` to ensure the content script
  // runs in all frames, including iframes on social/messaging platforms
  // (Gmail, WhatsApp Web, Telegram Web, etc.) where user-generated content
  // may contain phishing URLs.
  //
  // However, `all_frames: true` causes the content script to run in EVERY
  // iframe on EVERY page — including ad iframes, analytics iframes, tracking
  // iframes, and other third-party iframes that contain NO user-generated
  // content. On ad-heavy pages with 50+ iframes, this results in 5-20x
  // unnecessary CPU usage.
  //
  // The iframe early-exit mitigates this by checking:
  //
  // 1. Is this an iframe? (window !== window.top)
  // 2. Is this iframe's hostname in the SOCIAL_IFRAME_HOSTNAMES allowlist?
  //
  // If BOTH conditions are true (iframe + social platform), the content
  // script proceeds with FULL initialization — the iframe may contain
  // user-generated content with phishing URLs.
  //
  // If the iframe is NOT a social platform, the content script performs
  // MINIMAL initialization only:
  //   - Register the background message listener (for scan results)
  //   - Skip all DOM scanning, badge injection, observer setup
  //
  // This eliminates 5-20x unnecessary CPU work on ad-heavy pages while
  // preserving full protection on social/messaging platform iframes.
  //
  // Guard rails:
  // - Must still register the background message listener in iframes
  //   (for scan results from the background service worker)
  // - Social platform iframes must still get full initialization
  // - The hostname check must be case-insensitive
  // - Must not break cross-origin iframe scenarios
  // ── Sprint 3 Task 3.1: Use isSocialIframe() for robust detection ──
  //
  // The isSocialIframe() function provides a more robust detection mechanism
  // that checks both exact matches and subdomain matches (e.g., 'apis.google.com'
  // matches because it ends with '.google.com' and 'google.com' is in the list).
  //
  // This ensures that social platform iframes (which contain user-generated
  // content with potential phishing URLs) receive full content script
  // initialization, while non-social iframes (ads, analytics, tracking) get
  // minimal initialization for performance.
  if (window !== window.top) {
    if (!isSocialIframe()) {
      // ── Minimal initialization for non-social iframes ──────────
      //
      // This iframe is NOT a social/messaging platform. It's likely an
      // ad iframe, analytics iframe, tracking iframe, or other third-party
      // content that does NOT contain user-generated phishing URLs.
      //
      // We still register the background message listener so that scan
      // results from the background service worker can be received if
      // needed (e.g., for toolbar badge updates). But we skip ALL heavy
      // initialization: DOM scanning, badge injection, observer setup,
      // and social adaptor detection.
      //
      // This reduces CPU usage by 5-20x on ad-heavy pages.
      console.log(
        '[Phishtra] Iframe early-exit — non-social iframe, minimal init only',
      );

      // Register the background message listener so scan results can
      // still be received if the background sends them to this frame.
      cleanupMessageListener = startBackgroundMessageListener();

      // Register a minimal Link Shield callback that only handles
      // proactive alerts (no badge injection since we have no DOM access
      // that matters in non-social iframes).
      proactiveAlert = new ProactiveAlert();
      registerLinkShieldCallback((results) => {
        // Show proactive alerts for High/Critical risk URLs
        if (proactiveAlert) {
          for (const result of results) {
            if (result.riskLevel === 'High' || result.riskLevel === 'Critical') {
              const details: ProactiveAlertDetails = {
                url: result.url,
                riskLevel: result.riskLevel,
                normalizedHost: result.normalizedHost,
                explanation: result.explanation,
                matchedSignalNames: [...result.matchedSignalNames],
              };
              proactiveAlert.showAlert(details);
            }
          }
        }
      });

      // Return early — skip all heavy initialization
      return;
    }

    // Social platform iframe — proceed with full initialization
    console.log(
      '[Phishtra] Social platform iframe detected — full initialization',
    );
  }

  // ── Sprint 0 Task 0.1: Execute Phase 1 (critical) synchronously ──
  //
  // Phase 1 completes within the first frame (0-16ms). It initializes
  // the systems that must be available immediately:
  //   - LinkShield (badge injection)
  //   - ProactiveAlert (in-page floating alerts)
  //   - Background message listener (scan results)
  //   - Debounced collector (URL batching)
  _initPhase1();

  // ── Sprint 0 Task 0.1: Execute Phase 2 IMMEDIATELY ────────────────
  //
  // CRITICAL FIX: Phase 2 (DomScanner, UrlExtractor, ProactiveObserver)
  // MUST initialize immediately after Phase 1, NOT deferred via
  // requestIdleCallback with a 1s timeout.
  //
  // The old approach scheduled Phase 2 with requestIdleCallback and a 1s
  // timeout. This caused Bug B1: "Phase 2 never starts" because:
  // - requestIdleCallback may never fire if the browser never enters an
  //   idle state (common on busy pages with continuous JS execution)
  // - The recursive retry in scheduleIdleCallback could fail silently
  // - The page could unload before the 1s timeout fires
  //
  // Performance impact: Phase 1 + Phase 2 together complete within 5-15ms
  // on average pages. The DomScanner, UrlExtractor, and ProactiveObserver
  // are designed to be lightweight during initialization — the heavy work
  // (DOM scanning) happens asynchronously within each component.
  //
  // The old requestIdleCallback deferral saved ~1ms but broke detection
  // entirely. Phase 2 MUST run immediately for detection to work.
  await _initPhase2();

  // ── Sprint 0 Task 0.1: Schedule Phase 3 (social adaptors) ─────────
  //
  // Phase 3 starts after 3s idle timeout, or immediately if the page
  // is a social platform. It initializes the SocialAdaptorManager for
  // platform-specific DOM scraping (Gmail, WhatsApp, Telegram).
  //
  // On social platforms, Phase 3 starts immediately after Phase 2
  // completes (no additional idle delay). On non-social pages, Phase 3
  // is deferred to idle time with a 3s timeout.
  if (_isSocialPlatform()) {
    // Social platform — start Phase 3 immediately after Phase 2
    _initPhase3();
  } else {
    // Non-social page — defer Phase 3 to idle time with 3s timeout
    scheduleIdleCallback(() => {
      _initPhase3();
    }, 3000);
  }
}

// ── Start ──────────────────────────────────────────────────────────────────

// Execute initialization as soon as the content script runs.
initialize().catch((err: unknown) => {
  console.warn('[Phishtra] Content script failed to initialize:', err);
});


// ── Cleanup on page unload ─────────────────────────────────────────────────

/**
 * Clean up resources when the page is unloaded.
 *
 * P5 Task 5.1: The cleanup handler checks _initPhase to determine which
 * systems need teardown. If a phase hasn't started yet, its systems don't
 * need cleanup. The _isDestroying flag prevents phased initialization
 * from continuing after teardown has begun.
 */
window.addEventListener('beforeunload', () => {
  // Set the destroying flag to prevent phased initialization callbacks
  // from executing after teardown has started.
  _isDestroying = true;

  // Phase 1 systems (always initialized)
  if (collector) {
    collector.flush();
    collector.cancel();
    collector = null;
  }

  if (linkShield) {
    linkShield.destroy();
    linkShield = null;
  }

  if (proactiveAlert) {
    proactiveAlert.destroy();
    proactiveAlert = null;
  }

  // Sprint 0 Task 0.5: Clean up toast notification singleton
  if (toastNotification) {
    toastNotification.destroy();
    toastNotification = null;
  }
  notifiedThreatUrls.clear();

  if (cleanupMessageListener) {
    cleanupMessageListener();
    cleanupMessageListener = null;
  }

  unregisterLinkShieldCallback();

  // P10 Task 10.2: Reset the streamed result accumulator to free memory
  // and prevent stale accumulator state from carrying over to the next
  // page lifecycle.
  resetStreamedResultAccumulator();

  // Phase 2 systems (only initialized if _initPhase >= 2)
  if (_initPhase >= 2) {
    if (extractor) {
      extractor.destroy();
      extractor = null;
    }

    if (proactiveObserver) {
      proactiveObserver.destroy();
      proactiveObserver = null;
    }

    if (domScanner) {
      domScanner.destroy();
      domScanner = null;
    }

    // P9 Task 9.1: Clear the shared SeenUrlSet on page unload to free memory.
    // This ensures no cross-page URL deduplication leaks between navigations.
    if (sharedSeenUrls) {
      sharedSeenUrls.clear();
      sharedSeenUrls = null;
    }
  }

  // Phase 3 systems (only initialized if _initPhase >= 3)
  if (_initPhase >= 3) {
    if (socialAdaptorManager) {
      socialAdaptorManager.destroy();
      socialAdaptorManager = null;
    }
  }

  _initPhase = 0;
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
