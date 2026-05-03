# Browser Content Read — Proactive URL Scanning Analysis

> **Date:** 2026-04-30  
> **Context:** Analysis of PhishGuard AI's ability to scan browser page content (messages, notifications, emails) for phishing URLs *before* the user clicks on them, rather than only intercepting at navigation time.

---

## 1. Executive Summary

**Yes, the solution CAN do this — but with important caveats.**

PhishGuard AI already has a sophisticated **proactive content scanning architecture** (S11-T1, S11-T3, S11-T4) that extracts URLs from page content as it renders, scans them via the WASM detection engine, and visualises risk via Link Shield badges. However, there are **gaps** in how URLs are discovered from certain content types (notifications, certain dynamic containers) and how alerts are surfaced to the user.

This document analyses the current architecture, identifies what works, what's missing, and what changes are needed to achieve full "read browser content before click" protection.

---

## 2. Current Architecture: How Detection Works Today

### 2.1 Three Detection Layers

```
┌─────────────────────────────────────────────────────────────────┐
│                    PhishGuard Detection Layers                    │
├─────────────────────────────────────────────────────────────────┤
│                                                                   │
│  Layer 1: Navigation Interception (REACTIVE)                      │
│  ─────────────────────────────────────────────                    │
│  Hook: chrome.webNavigation.onBeforeNavigate                      │
│  Trigger: User clicks a link or types a URL                       │
│  Action: Intercept → scan → warn/block/allow                      │
│  Status: ✅ FULLY IMPLEMENTED                                     │
│                                                                   │
│  Layer 2: Proactive DOM Scanning (PROACTIVE)                      │
│  ─────────────────────────────────────────────                    │
│  Hook: MutationObserver + IntersectionObserver                    │
│  Trigger: DOM changes (new content appears)                       │
│  Action: Extract URLs → batch scan → Link Shield badges           │
│  Status: ✅ IMPLEMENTED (with gaps)                               │
│                                                                   │
│  Layer 3: Social Adaptors (PROACTIVE - PLATFORM SPECIFIC)         │
│  ─────────────────────────────────────────────                    │
│  Hook: Platform-specific DOM scraping                             │
│  Trigger: New messages/emails in Gmail, WhatsApp, Telegram        │
│  Action: Extract URLs from message bodies → batch scan            │
│  Status: ✅ IMPLEMENTED (Gmail, WhatsApp, Telegram)               │
│                                                                   │
└─────────────────────────────────────────────────────────────────┘
```

### 2.2 Key Components

| Component | File | Role |
|-----------|------|------|
| `ProactiveObserver` | `apps/browser-extension/src/content/proactive-observer.ts` | Watches DOM for new anchor tags and text-URLs via MutationObserver + IntersectionObserver |
| `UrlExtractor` | `apps/browser-extension/src/content/url-extractor.ts` | Extracts anchor hrefs and current page URL |
| `text-url-extractor` | `apps/browser-extension/src/content/text-url-extractor.ts` | Regex-based HTTP/HTTPS URL extraction from plain text |
| `SocialAdaptorManager` | `apps/browser-extension/src/content/social-adaptors/adaptor-registry.ts` | Coordinates platform-specific adaptors |
| `GmailAdaptor` | `apps/browser-extension/src/content/social-adaptors/gmail-adaptor.ts` | Extracts URLs from Gmail email bodies |
| `WhatsappAdaptor` | `apps/browser-extension/src/content/social-adaptors/whatsapp-adaptor.ts` | Extracts URLs from WhatsApp Web messages |
| `TelegramAdaptor` | `apps/browser-extension/src/content/social-adaptors/telegram-adaptor.ts` | Extracts URLs from Telegram Web messages |
| `LinkShield` | `apps/browser-extension/src/content/link-shield.ts` | Injects colour-coded safety badges next to links via Shadow DOM |
| `NavigationInterceptor` | `apps/browser-extension/src/background/navigation-interceptor.ts` | Intercepts navigation at click-time, shows warning page |
| `ScannerService` | `apps/browser-extension/src/scanner/ScannerService.ts` | Orchestrates WASM-based URL scanning (single + batch) |
| `messenger.ts` | `apps/browser-extension/src/content/messenger.ts` | Content↔Background message passing (batch scan requests, results) |

### 2.3 Data Flow: Proactive Content Scanning

```
┌─────────────────────┐     ┌──────────────────────┐     ┌──────────────────────┐
│   Browser Page      │     │   Content Script      │     │   Background SW      │
│                     │     │                       │     │                      │
│  ┌───────────────┐  │     │  ┌─────────────────┐  │     │  ┌────────────────┐  │
│  │ New DOM nodes  │──┼──►  │  │ProactiveObserver│  │     │  │ScannerService  │  │
│  │ (messages,     │  │     │  │                 │  │     │  │                │  │
│  │  emails, etc.) │  │     │  │ MutationObs     │  │     │  │ scanBatch()    │  │
│  └───────────────┘  │     │  │ IntersectionObs  │  │     │  │                │  │
│                     │     │  └────────┬────────┘  │     │  └───────┬────────┘  │
│  ┌───────────────┐  │     │           │            │     │          │           │
│  │ Text URLs in  │──┼──►  │  ┌────────▼────────┐  │     │          │           │
│  │ message bodies│  │     │  │text-url-extractor│  │     │          │           │
│  └───────────────┘  │     │  │ (regex match)    │  │     │          │           │
│                     │     │  └────────┬────────┘  │     │          │           │
│  ┌───────────────┐  │     │           │            │     │          │           │
│  │ Social app    │──┼──►  │  ┌────────▼────────┐  │     │          │           │
│  │ messages      │  │     │  │SocialAdaptorMgr │  │     │          │           │
│  └───────────────┘  │     │  │ (Gmail/WA/TG)   │  │     │          │           │
│                     │     │  └────────┬────────┘  │     │          │           │
│                     │     │           │            │     │          │           │
│                     │     │  ┌────────▼────────┐  │     │  ┌───────▼────────┐  │
│                     │     │  │  Debounced       │──┼──►  │  │ WASM Engine    │  │
│                     │     │  │  Collector       │  │     │  │ (pg-core)      │  │
│                     │     │  │  (SCAN_BATCH)    │  │     │  │                │  │
│                     │     │  └─────────────────┘  │     │  │ parse+normalize │  │
│                     │     │                       │     │  │ feature extract │  │
│                     │     │                       │     │  │ rule matching   │  │
│                     │     │                       │     │  │ risk scoring    │  │
│                     │     │                       │     │  └───────┬────────┘  │
│                     │     │                       │     │          │           │
│                     │     │  ┌─────────────────┐  │     │          │           │
│  ┌───────────────┐  │     │  │  LinkShield      │◄─┼───┼──────────┘           │
│  │ Badge next to │◄─┼───  │  │  (Shadow DOM)    │  │     │                      │
│  │ links         │  │     │  │  colour-coded     │  │     │                      │
│  └───────────────┘  │     │  └─────────────────┘  │     │                      │
│                     │     │                       │     │                      │
└─────────────────────┘     └──────────────────────┘     └──────────────────────┘
```

---

## 3. What Already Works Well

### 3.1 Proactive DOM Scanning (S11-T1)
- **MutationObserver** on `document` watches for all added nodes
- **IntersectionObserver** on `document.documentElement` triggers viewport-aware scanning
- **Text URL extraction** via regex (`https?://[^\s<>"']+/gi`) catches URLs in plain text
- **Anchor href extraction** catches `<a>` elements
- **Deduplication** via `SeenUrlSet` ensures each URL is scanned only once per page lifecycle
- **Debounced batching** (250ms throttle, max 50 URLs per batch) prevents flooding the background

### 3.2 Social Adaptors (S11-T4)
- **GmailAdaptor**: Extracts URLs from email bodies (`.a3s`, `.ii.gt` containers), including deep-nested content (quoted replies, forwarded messages) and iframes
- **WhatsappAdaptor**: Extracts URLs from WhatsApp Web message bubbles
- **TelegramAdaptor**: Extracts URLs from Telegram Web messages
- Each adaptor has its own MutationObserver for real-time discovery

### 3.3 Batch Scanning (S13)
- `SCAN_BATCH` message type sends up to 50 URLs in a single message
- Background processes via `ScannerService.scanBatch()` → single WASM FFI call
- Results delivered back via `LINK_SHIELD_RESULTS` message → `LinkShield.applyScanResults()`

### 3.4 Link Shield Badges (S11-T3)
- Shadow DOM-isolated colour-coded badges injected next to links
- **Threat-Only rendering**: Only shows badges for Medium/High/Critical risk (Safe/Low/Pending = no visual overhead)
- Tooltips show risk level, normalized host, and signal names
- Flow-aware positioning via `inline-flex` with `vertical-align: middle`

### 3.5 URL Parsing (pg-url crate)
- Handles `@` in URLs correctly: `www.p@ypal.com` → parsed as username `www.p` with host `ypal.com`
- The `redact_url()` function correctly identifies `@` after `://` as credential separator
- Normalization extracts registrable domain, detects homographs, handles IDN

---

## 4. Gaps & Issues

### 4.1 Gap: No Browser Notification / Popup Alert for Proactive Scans

**Current behavior:** When the ProactiveObserver or SocialAdaptorManager discovers a phishing URL in page content, the only user-facing feedback is:
1. A **Link Shield badge** next to the link (small coloured dot — easy to miss)
2. The **extension badge** on the toolbar icon (single letter + colour — also easy to miss)

**What's missing:** There is NO mechanism to proactively alert the user when a phishing URL is detected in page content. The user must notice the badge themselves. For the scenario described (email with `www.p@ypal.com`), the user would need to:
1. Notice the small red dot next to the link
2. Hover over it to see the tooltip
3. Understand the risk

**Desired behavior:** When a phishing URL is detected in page content (before click), the extension should:
- Show a **visible popup/notification** (e.g., Chrome notification, or a floating alert within the page)
- Or **bounce/highlight the extension icon** in the toolbar/ribbon to draw attention
- Allow the user to click the notification/icon to see details

### 4.2 Gap: No Browser Notification API Integration

The extension currently does NOT use `chrome.notifications` API. This API could:
- Show a system-level notification when a phishing URL is detected in page content
- Include the risk level, domain, and a "View details" action
- Persist until dismissed

### 4.3 Gap: No Toolbar Icon Animation / Attention-Seeking

The extension badge is updated (colour + letter) but there's no mechanism to:
- **Bounce** the toolbar icon
- **Flash** the badge
- Show a **count** of detected phishing URLs on the current page
- These would draw the user's attention without being intrusive

### 4.4 Gap: No "Scan All Content on Page Load" Mode

The ProactiveObserver scans content as it appears (via MutationObserver), but:
- It only scans **visible content containers** (article, main, .message-body, etc.)
- It **excludes** navigation bars, sidebars, headers, footers
- It may miss URLs in **notifications** rendered by the browser or web apps
- It does NOT scan the **initial page HTML** for text-URLs in all elements (only anchors + content containers)

### 4.5 Gap: No Detection of URLs in Browser Notifications (Web Push)

Browser notifications (Web Push API, `Notification` API) are NOT scanned:
- When a website shows a notification with a URL, the content script cannot access it
- The notification appears outside the page DOM
- The user may click the notification, triggering navigation that IS intercepted by `NavigationInterceptor`, but the URL in the notification text is never proactively scanned

### 4.6 Gap: URL with `@` — Parsing Edge Case

The URL `www.p@ypal.com` (without `://` scheme):
- The `pg-url` parser prepends `https://` when no scheme is present
- Result: `https://www.p@ypal.com` → parsed as username `www.p`, host `ypal.com`
- This is **correctly identified** as a credential-containing URL (`has_credentials: true`)
- The `pg-rules` engine should flag this as suspicious (credential abuse pattern)
- **However**, the `text-url-extractor.ts` regex (`https?://[^\s<>"']+/gi`) requires `http://` or `https://` prefix — it will NOT match `www.p@ypal.com` as a URL in plain text
- If the email renders it as a clickable link `<a href="http://www.p@ypal.com">`, the anchor href IS extracted and scanned correctly

### 4.7 Gap: No "Ribbon/Title Bar" Integration

The extension cannot directly modify the browser's title bar or ribbon (this is a Chrome security restriction). However, it CAN:
- Use `chrome.action.setBadgeText()` and `chrome.action.setBadgeBackgroundColor()` to update the toolbar badge
- Use `chrome.action.setTitle()` to set the tooltip on the toolbar icon
- Use `chrome.notifications.create()` to show system notifications
- Use `chrome.action.openPopup()` (Chrome 116+) to programmatically open the popup

---

## 5. Required Changes

### 5.1 Add Browser Notification on Phishing URL Detection

**Files to modify:**
- `apps/browser-extension/src/background/index.ts` — Add notification handler
- `apps/browser-extension/src/shared/messages.ts` — Add new message types for proactive alerts
- `apps/browser-extension/manifest.json` — Add `notifications` permission

**Changes:**

#### 5.1.1 manifest.json — Add notifications permission

```json
{
  "permissions": [
    "storage",
    "activeTab",
    "webNavigation",
    "notifications"
  ]
}
```

#### 5.1.2 background/index.ts — Add proactive alert handler

When batch scan results contain High/Critical risk URLs, send a notification:

```typescript
// In handleBatchScan(), after scan results are ready:
function sendProactiveAlertIfNeeded(
  tabId: number,
  results: LinkShieldResultsMessage['results']
): void {
  const threats = results.filter(
    r => r.riskLevel === 'High' || r.riskLevel === 'Critical'
  );
  
  if (threats.length === 0) return;
  
  // Show notification for the highest-risk URL
  const worst = threats.reduce((a, b) => 
    a.numericScore > b.numericScore ? a : b
  );
  
  chrome.notifications.create({
    type: 'basic',
    iconUrl: 'assets/icons/icon-128.png',
    title: '⚠️ Phishing URL Detected',
    message: `High-risk URL detected on this page: ${worst.normalizedHost}`,
    contextMessage: `Risk: ${worst.riskLevel} | ${worst.matchedSignalNames.join(', ')}`,
    priority: 2,
    buttons: [
      { title: 'View Details' },
      { title: 'Dismiss' }
    ],
    requireInteraction: true,
  });
}
```

#### 5.1.3 background/index.ts — Handle notification button clicks

```typescript
chrome.notifications.onButtonClicked.addListener(
  (notificationId: string, buttonIndex: number) => {
    if (buttonIndex === 0) {
      // "View Details" — open popup or navigate to warning page
      chrome.action.openPopup();
    }
    chrome.notifications.clear(notificationId);
  }
);
```

### 5.2 Add Toolbar Badge Counter for Proactive Threats

**Files to modify:**
- `apps/browser-extension/src/background/index.ts` — Track threat count per tab
- `apps/browser-extension/src/background/navigation-interceptor.ts` — Already has badge update logic

**Changes:**

```typescript
// Track threat count per tab
const tabThreatCounts = new Map<number, number>();

// In handleBatchScan(), after scan results:
function updateTabThreatBadge(tabId: number, results: LinkShieldResultsMessage['results']): void {
  const threatCount = results.filter(
    r => r.riskLevel === 'High' || r.riskLevel === 'Critical'
  ).length;
  
  if (threatCount > 0) {
    tabThreatCounts.set(tabId, (tabThreatCounts.get(tabId) ?? 0) + threatCount);
    const total = tabThreatCounts.get(tabId)!;
    
    chrome.action.setBadgeText({ tabId, text: total > 9 ? '9+' : String(total) });
    chrome.action.setBadgeBackgroundColor({ tabId, color: [180, 35, 24, 255] }); // Red
    chrome.action.setTitle({ 
      tabId, 
      title: `PhishGuard: ${total} phishing URL${total > 1 ? 's' : ''} detected on this page` 
    });
  }
}
```

### 5.3 Add "Scan All Content" Mode for Initial Page Load

**Files to modify:**
- `apps/browser-extension/src/content/proactive-observer.ts` — Enhance initial DOM scan

**Changes:**

The `scanExistingDom()` method currently limits anchor scanning to `MAX_BATCH_SIZE` (50) and only scans content containers. Add a comprehensive mode:

```typescript
// In scanExistingDom(), add a full-text scan of the entire page body:
private scanAllTextContent(): void {
  if (!document.body) return;
  
  // Get all text nodes in the body (not just content containers)
  const walker = document.createTreeWalker(
    document.body,
    NodeFilter.SHOW_TEXT,
    null
  );
  
  let node: Text | null;
  const textChunks: string[] = [];
  const MAX_CHUNKS = 100; // Limit to prevent performance issues
  
  while ((node = walker.nextNode() as Text | null) !== null && textChunks.length < MAX_CHUNKS) {
    const text = node.textContent?.trim();
    if (text && text.length > 10) { // Skip very short text
      textChunks.push(text);
    }
  }
  
  // Extract URLs from all text chunks
  const allUrls: string[] = [];
  for (const chunk of textChunks) {
    const urls = extractTextUrls(chunk);
    allUrls.push(...urls);
  }
  
  // Deduplicate and add to pending batch
  for (const url of allUrls) {
    if (this.seenUrls.add(url)) {
      this.pendingBatch.push({
        url,
        sourceElement: document.body,
        source: 'initial-scan',
        context: SCAN_CONTEXT.PROACTIVE_DOM_SCAN,
        discoveredAt: Date.now(),
      });
    }
  }
  
  this.flushPendingBatch();
}
```

### 5.4 Add URL Detection Without `://` Scheme Prefix

**Files to modify:**
- `apps/browser-extension/src/content/text-url-extractor.ts` — Enhance regex

**Changes:**

The current regex `https?://[^\s<>"']+/gi` only matches URLs with explicit `http://` or `https://` scheme. Add a secondary pattern for "naked" domains that may contain `@`:

```typescript
// Additional pattern for URLs without scheme (e.g., "www.p@ypal.com")
// These are common in phishing emails where the sender deliberately omits
// the scheme to bypass URL detection
const NAKED_URL_PATTERN = /(?:www\.)[^\s<>"']+\.[^\s<>"']{2,}/gi;

export function extractTextUrls(text: string): string[] {
  if (!text || typeof text !== 'string') {
    return [];
  }

  const results: string[] = [];
  
  // Match explicit http/https URLs
  const explicitMatches = text.match(URL_PATTERN);
  if (explicitMatches) {
    results.push(...explicitMatches.filter(isWebUrl).map(stripTrailingPunctuation));
  }
  
  // Match naked URLs (no scheme) — these may include @ in place of .
  // Only match if they look like domain names with potential credential abuse
  const nakedMatches = text.match(NAKED_URL_PATTERN);
  if (nakedMatches) {
    for (const match of nakedMatches) {
      const cleaned = stripTrailingPunctuation(match);
      // Only include if it contains @ (credential abuse indicator)
      // or if it's a known TLD pattern
      if (cleaned.includes('@') || looksLikeDomain(cleaned)) {
        results.push(cleaned);
      }
    }
  }
  
  return results;
}

function looksLikeDomain(text: string): boolean {
  // Check if the text looks like a domain with a valid TLD
  const parts = text.split('.');
  return parts.length >= 2 && parts[parts.length - 1]!.length >= 2;
}
```

### 5.5 Add Proactive Alert Popup (In-Page Floating Alert)

**Files to create/modify:**
- `apps/browser-extension/src/content/proactive-alert.ts` — NEW file
- `apps/browser-extension/src/content/index.ts` — Integrate alert system
- `apps/browser-extension/src/content/messenger.ts` — Add alert message handling

**New file: `apps/browser-extension/src/content/proactive-alert.ts`**

```typescript
/**
 * ProactiveAlert — In-page floating alert for detected phishing URLs.
 *
 * When the ProactiveObserver or SocialAdaptorManager discovers a High/Critical
 * risk URL in page content, this module shows a non-intrusive floating alert
 * at the top of the page that the user can click to view details.
 *
 * Uses Shadow DOM isolation to prevent style leakage.
 */

export interface ProactiveAlertConfig {
  /** Whether proactive alerts are enabled. */
  enabled: boolean;
  /** Minimum risk level to trigger an alert. */
  minRiskLevel: 'Medium' | 'High' | 'Critical';
  /** Auto-dismiss timeout in ms (0 = never auto-dismiss). */
  autoDismissMs: number;
  /** Maximum number of alerts shown per page load. */
  maxAlertsPerPage: number;
}

const DEFAULT_ALERT_CONFIG: ProactiveAlertConfig = {
  enabled: true,
  minRiskLevel: 'High',
  autoDismissMs: 30000, // 30 seconds
  maxAlertsPerPage: 3,
};

export class ProactiveAlert {
  private config: ProactiveAlertConfig;
  private alertCount = 0;
  private shadowRoot: ShadowRoot | null = null;
  private alertContainer: HTMLDivElement | null = null;
  private dismissTimer: ReturnType<typeof setTimeout> | null = null;
  
  constructor(config?: Partial<ProactiveAlertConfig>) {
    this.config = { ...DEFAULT_ALERT_CONFIG, ...config };
  }
  
  /**
   * Show a proactive alert for a detected phishing URL.
   */
  showAlert(details: {
    url: string;
    riskLevel: string;
    normalizedHost: string;
    explanation: string;
    matchedSignalNames: string[];
  }): void {
    if (!this.config.enabled) return;
    if (this.alertCount >= this.config.maxAlertsPerPage) return;
    
    const riskOrder = { Medium: 2, High: 3, Critical: 4 };
    const minOrder = riskOrder[this.config.minRiskLevel] ?? 3;
    const alertOrder = riskOrder[details.riskLevel as keyof typeof riskOrder] ?? 0;
    if (alertOrder < minOrder) return;
    
    this.alertCount++;
    this.createAlertContainer();
    this.renderAlert(details);
    this.startDismissTimer();
  }
  
  private createAlertContainer(): void {
    if (this.alertContainer) return;
    
    const host = document.createElement('div');
    host.id = 'phishguard-proactive-alert-host';
    document.body.prepend(host);
    
    this.shadowRoot = host.attachShadow({ mode: 'closed' });
    
    // Inject styles
    const style = document.createElement('style');
    style.textContent = `
      :host {
        all: initial;
        display: block;
        position: fixed;
        top: 0;
        left: 0;
        right: 0;
        z-index: 2147483647;
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      }
      .alert {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 12px 16px;
        background: #b42318;
        color: white;
        font-size: 14px;
        line-height: 1.4;
        box-shadow: 0 2px 8px rgba(0,0,0,0.2);
        cursor: pointer;
        transition: opacity 0.3s;
      }
      .alert:hover {
        background: #912018;
      }
      .alert-icon {
        font-size: 20px;
        margin-right: 12px;
        flex-shrink: 0;
      }
      .alert-content {
        flex: 1;
        min-width: 0;
      }
      .alert-title {
        font-weight: 600;
        margin-bottom: 2px;
      }
      .alert-detail {
        font-size: 12px;
        opacity: 0.9;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .alert-close {
        background: none;
        border: none;
        color: white;
        font-size: 18px;
        cursor: pointer;
        padding: 4px 8px;
        opacity: 0.7;
        flex-shrink: 0;
      }
      .alert-close:hover {
        opacity: 1;
      }
    `;
    this.shadowRoot.appendChild(style);
    
    this.alertContainer = document.createElement('div');
    this.alertContainer.className = 'alert';
    this.shadowRoot.appendChild(this.alertContainer);
  }
  
  private renderAlert(details: {
    url: string;
    riskLevel: string;
    normalizedHost: string;
    explanation: string;
    matchedSignalNames: string[];
  }): void {
    if (!this.alertContainer) return;
    
    const icon = details.riskLevel === 'Critical' ? '🚨' : '⚠️';
    const signals = details.matchedSignalNames.slice(0, 3).join(', ');
    
    this.alertContainer.innerHTML = `
      <span class="alert-icon">${icon}</span>
      <div class="alert-content">
        <div class="alert-title">Phishing URL Detected (${details.riskLevel})</div>
        <div class="alert-detail">${details.normalizedHost} — ${signals || details.explanation}</div>
      </div>
      <button class="alert-close" id="alert-close">✕</button>
    `;
    
    // Click on alert → open extension popup
    this.alertContainer.onclick = (e) => {
      if ((e.target as HTMLElement).id === 'alert-close') {
        this.dismiss();
        return;
      }
      // Open extension popup to show details
      chrome.runtime.sendMessage({ type: '__phishguard_open_popup__' });
      this.dismiss();
    };
  }
  
  private startDismissTimer(): void {
    if (this.dismissTimer) clearTimeout(this.dismissTimer);
    if (this.config.autoDismissMs > 0) {
      this.dismissTimer = setTimeout(() => this.dismiss(), this.config.autoDismissMs);
    }
  }
  
  dismiss(): void {
    if (this.alertContainer) {
      this.alertContainer.style.opacity = '0';
      setTimeout(() => {
        if (this.alertContainer) {
          this.alertContainer.remove();
          this.alertContainer = null;
        }
      }, 300);
    }
    if (this.dismissTimer) {
      clearTimeout(this.dismissTimer);
      this.dismissTimer = null;
    }
  }
  
  destroy(): void {
    this.dismiss();
    const host = document.getElementById('phishguard-proactive-alert-host');
    if (host) host.remove();
  }
}
```

### 5.6 Add `chrome.action.openPopup()` Integration

**Files to modify:**
- `apps/browser-extension/src/background/index.ts` — Handle popup open request

```typescript
// Handle request to open popup from content script
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === '__phishguard_open_popup__') {
    // Open the extension popup programmatically (Chrome 116+)
    if (sender.tab?.id) {
      chrome.action.openPopup();
    }
    return false;
  }
});
```

### 5.7 Add Popup "Threats on This Page" Section

**Files to modify:**
- `apps/browser-extension/src/popup/` — Add threat summary section to popup HTML/JS

The popup should show a summary of all proactively-detected threats on the current page, with:
- Count of High/Critical risk URLs
- List of flagged domains
- Quick actions (allowlist, view details)

---

## 6. Summary of All Changes Needed

| # | Change | Files | Complexity | Priority |
|---|--------|-------|------------|----------|
| 1 | Add `notifications` permission to manifest.json | `manifest.json` | Trivial | High |
| 2 | Add `chrome.notifications` API call in batch scan handler | `background/index.ts` | Low | High |
| 3 | Add toolbar badge counter for proactive threats | `background/index.ts` | Low | High |
| 4 | Add "naked URL" regex pattern (without `://`) | `text-url-extractor.ts` | Low | Medium |
| 5 | Create `ProactiveAlert` in-page floating alert | NEW: `proactive-alert.ts` | Medium | Medium |
| 6 | Integrate ProactiveAlert into content script | `content/index.ts`, `messenger.ts` | Low | Medium |
| 7 | Add full-page text scan on initial load | `proactive-observer.ts` | Low | Low |
| 8 | Add `chrome.action.openPopup()` handler | `background/index.ts` | Low | Low |
| 9 | Add "Threats on This Page" to popup | `popup/` files | Medium | Low |

---

## 7. Architecture Diagram: After Changes

```
┌─────────────────────────────────────────────────────────────────────────┐
│                    Enhanced PhishGuard Detection Flow                    │
├─────────────────────────────────────────────────────────────────────────┤
│                                                                          │
│  Browser Page Content                                                    │
│  ┌──────────────────────────────────────────────────────────────────┐   │
│  │ Email body: "Click here: www.p@ypal.com"                         │   │
│  │ Message: "Check this out: http://evil.com/login"                 │   │
│  │ Web notification: "New message from..."                          │   │
│  └──────────────────────────────────────────────────────────────────┘   │
│                                    │                                      │
│                                    ▼                                      │
│  ┌──────────────────────────────────────────────────────────────────┐   │
│  │ Content Script                                                   │   │
│  │                                                                  │   │
│  │  ┌─────────────────┐   ┌──────────────────┐   ┌──────────────┐  │   │
│  │  │ ProactiveObserver│   │ SocialAdaptorMgr │   │ UrlExtractor │  │   │
│  │  │ (MutationObs +   │   │ (Gmail/WA/TG)    │   │ (anchors)    │  │   │
│  │  │  IntersectionObs)│   └────────┬─────────┘   └──────┬───────┘  │   │
│  │  └────────┬────────┘            │                     │          │   │
│  │           │                     │                     │          │   │
│  │           └──────────┬──────────┘                     │          │   │
│  │                      │                                │          │   │
│  │           ┌──────────▼──────────┐                     │          │   │
│  │           │ text-url-extractor  │◄────────────────────┘          │   │
│  │           │ (enhanced regex     │                                │   │
│  │           │  + naked URL match) │                                │   │
│  │           └──────────┬──────────┘                                │   │
│  │                      │                                            │   │
│  │           ┌──────────▼──────────┐                                │   │
│  │           │ Debounced Collector  │                                │   │
│  │           │ (SCAN_BATCH msg)     │                                │   │
│  │           └──────────┬──────────┘                                │   │
│  └──────────────────────┼───────────────────────────────────────────┘   │
│                          │                                               │
│                          ▼                                               │
│  ┌──────────────────────────────────────────────────────────────────┐   │
│  │ Background Service Worker                                        │   │
│  │                                                                  │   │
│  │  ┌────────────────┐    ┌──────────────────┐    ┌─────────────┐  │   │
│  │  │ ScannerService  │───►│ WASM Engine      │    │ Notification│  │   │
│  │  │ .scanBatch()    │    │ (pg-core)        │    │ Sender      │  │   │
│  │  └────────┬───────┘    └──────────────────┘    └──────┬──────┘  │   │
│  │           │                                            │          │   │
│  │           ▼                                            ▼          │   │
│  │  ┌────────────────┐    ┌──────────────────────────────────────┐   │   │
│  │  │ Link Shield     │    │ Proactive Alert System              │   │   │
│  │  │ Results Message │    │                                     │   │   │
│  │  └────────┬───────┘    │  • chrome.notifications.create()    │   │   │
│  │           │            │  • Badge counter update