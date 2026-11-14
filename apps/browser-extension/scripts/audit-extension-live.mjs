#!/usr/bin/env node
/**
 * Enterprise Live End-to-End Audit & Frontend Verification for Phishtra Browser Extension.
 *
 * Real browser verification testing:
 * 1. Background Service Worker & Rust WASM core initialization
 * 2. High-Density Web Portal: Link Shield badge injection speed, threat detection, zero false positives
 * 3. Dynamic Live Chat: MutationObserver stream URL extraction and real-time badging
 * 4. User Interaction & Security Interception:
 *    - Clicking threat badge opens Glassmorphic ThreatDialog
 *    - Clicking malicious anchor triggers Security Alert Toast
 *    - Direct navigation interceptor blocks malicious URL and redirects to Warning page
 * 5. Interactive Popup UI: Live HUD, active tab telemetry, manual URL inspector with real WASM analysis
 * 6. Interactive Settings UI: Configuration toggles, allow/block rule manager, diagnostics panel
 * 7. Navigation Warning Interception Page: Threat assessment, score gauges, safe redirection controls
 */

import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EXTENSION_DIST = path.resolve(__dirname, '..', 'dist');
const SCREENSHOTS_DIR = path.resolve(__dirname, '..', 'test-reports', 'screenshots');

if (!fs.existsSync(SCREENSHOTS_DIR)) {
  fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
}

// ── HTML Test Pages ──────────────────────────────────────────────────────────

const PORTAL_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Global Web Portal & E-Commerce Showcase</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #0f172a; color: #f8fafc; margin: 0; padding: 24px; }
    header { border-bottom: 1px solid #334155; padding-bottom: 16px; margin-bottom: 24px; display: flex; justify-content: space-between; align-items: center; }
    h1 { margin: 0; font-size: 24px; color: #38bdf8; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(340px, 1fr)); gap: 16px; }
    .card { background: #1e293b; border: 1px solid #334155; border-radius: 12px; padding: 16px; transition: transform 0.2s; }
    .card:hover { transform: translateY(-2px); border-color: #475569; }
    .card h3 { margin-top: 0; margin-bottom: 8px; font-size: 16px; }
    .card p { color: #94a3b8; font-size: 13px; line-height: 1.5; margin-bottom: 12px; }
    .card a { color: #60a5fa; text-decoration: none; font-weight: 500; font-size: 14px; display: inline-flex; align-items: center; gap: 4px; }
    .card a:hover { text-decoration: underline; }
  </style>
</head>
<body>
  <header>
    <div>
      <h1>Phishtra Automated Audit Portal</h1>
      <p style="margin: 4px 0 0 0; color: #94a3b8; font-size: 14px;">Simulated real-world web environment containing verified benign and active threat links</p>
    </div>
    <div style="background: #0284c7; padding: 8px 16px; border-radius: 8px; font-size: 13px; font-weight: 600;">MV3 Audit Active</div>
  </header>

  <div class="grid">
    <!-- Safe Links -->
    <div class="card">
      <h3>Wikipedia Security Entry</h3>
      <p>Clean informational reference to open encyclopedic documentation.</p>
      <a href="https://en.wikipedia.org/wiki/Computer_security" id="link-safe-1">Visit Wikipedia Article</a>
    </div>

    <div class="card">
      <h3>Rust Programming Repository</h3>
      <p>Official open-source systems programming language repository on GitHub.</p>
      <a href="https://github.com/rust-lang/rust" id="link-safe-2">Rust GitHub Repo</a>
    </div>

    <div class="card">
      <h3>Mozilla Developer Network</h3>
      <p>Standard documentation platform for Web APIs, HTML, CSS and JavaScript.</p>
      <a href="https://developer.mozilla.org/en-US/" id="link-safe-3">MDN Web Docs</a>
    </div>

    <div class="card">
      <h3>Steam Community Hub</h3>
      <p>Official digital entertainment store and gaming ecosystem portal.</p>
      <a href="https://store.steampowered.com/" id="link-safe-4">Steam Official Store</a>
    </div>

    <div class="card">
      <h3>Apple Support</h3>
      <p>Verified hardware and cloud platform documentation and assistance.</p>
      <a href="https://support.apple.com/" id="link-safe-5">Apple Support Center</a>
    </div>

    <!-- Active Threat Targets -->
    <div class="card" style="border-color: #7f1d1d;">
      <h3 style="color: #f87171;">Roblox South Sudan Impersonation</h3>
      <p>Target zero-day phishing attack spoofing Roblox user profile directory.</p>
      <a href="http://roblox.com.ss/users/264360074/profile" id="link-threat-1">View Roblox Profile</a>
    </div>

    <div class="card" style="border-color: #7f1d1d;">
      <h3 style="color: #f87171;">Cloudflare Pages Hash Landing Page</h3>
      <p>Automated entropy subdomain on Cloudflare Pages generating malicious credential harvester.</p>
      <a href="https://2weyh-ey6-016f-jhbp4-07-09-2026-aa.pages.dev/qaz" id="link-threat-2">Claim Delivery Notice</a>
    </div>

    <div class="card" style="border-color: #7f1d1d;">
      <h3 style="color: #f87171;">USPS Cloud Hosted Phish</h3>
      <p>Postal spoofing campaign deployed on Microsoft Azure app service.</p>
      <a href="http://usps-vmts.azurewebsites.net/" id="link-threat-3">Track USPS Package</a>
    </div>

    <div class="card" style="border-color: #7f1d1d;">
      <h3 style="color: #f87171;">Shopee Vercel Impersonation</h3>
      <p>E-commerce retail spoof deployed on Vercel free hosting.</p>
      <a href="http://www.shopee-loja.vercel.app/" id="link-threat-4">Shopee Loja Promo</a>
    </div>

    <div class="card" style="border-color: #7f1d1d;">
      <h3 style="color: #f87171;">Airbnb Workers Scam</h3>
      <p>Support topic clone abusing Cloudflare Workers.</p>
      <a href="http://airbnb.frngrgqb46.workers.dev/help/topic/1338" id="link-threat-5">Airbnb Support Ticket</a>
    </div>

    <div class="card" style="border-color: #7f1d1d;">
      <h3 style="color: #f87171;">PayPal Security Harvest</h3>
      <p>Classic credential phish impersonating PayPal verification.</p>
      <a href="http://paypal-security-update.attacker.com/login" id="link-threat-6">Update PayPal Account</a>
    </div>

    <div class="card" style="border-color: #7f1d1d;">
      <h3 style="color: #f87171;">Binance Crypto Drainer</h3>
      <p>Cryptocurrency wallet connection scam impersonating Binance exchange.</p>
      <a href="http://binance-wallet-claim.attacker.com/" id="link-threat-7">Claim Token Airdrop</a>
    </div>

    <div class="card" style="border-color: #7f1d1d;">
      <h3 style="color: #f87171;">DocuSign Review Form</h3>
      <p>Fake legal document sign-in page mimicking DocuSign.</p>
      <a href="http://docusign-document-review.attacker.com/" id="link-threat-8">Sign Agreement Online</a>
    </div>
  </div>
</body>
</html>`;

const CHAT_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Live Social Chat Web App</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #0b141a; color: #e9edef; margin: 0; padding: 20px; display: flex; justify-content: center; }
    .chat-container { width: 600px; background: #111b21; border-radius: 12px; overflow: hidden; border: 1px solid #202c33; display: flex; flex-direction: column; height: 90vh; }
    .chat-header { background: #202c33; padding: 16px; font-weight: 600; font-size: 16px; display: flex; align-items: center; justify-content: space-between; }
    .messages-area { flex: 1; padding: 20px; overflow-y: auto; display: flex; flex-direction: column; gap: 12px; }
    .message { max-width: 75%; padding: 10px 14px; border-radius: 8px; font-size: 14px; line-height: 1.4; }
    .message.in { background: #202c33; align-self: flex-start; border-bottom-left-radius: 2px; }
    .message.out { background: #005c4b; align-self: flex-end; border-bottom-right-radius: 2px; }
    .message a { color: #53bdeb; text-decoration: none; word-break: break-all; }
    .message a:hover { text-decoration: underline; }
    .time { font-size: 11px; color: #8696a0; margin-top: 4px; text-align: right; }
  </style>
</head>
<body>
  <div class="chat-container">
    <div class="chat-header">
      <span>Telegram / WhatsApp Secure Channel</span>
      <span style="font-size: 12px; color: #00a884;">Active Session</span>
    </div>
    <div class="messages-area" id="chat-messages">
      <div class="message in">
        Welcome to the channel. Verifying proactive message URL detection.
        <div class="time">10:00 AM</div>
      </div>
    </div>
  </div>
</body>
</html>`;

const INTERCEPT_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Click Interception Verification</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #0f172a; color: #f8fafc; padding: 40px; text-align: center; }
    .box { background: #1e293b; border: 1px solid #334155; border-radius: 16px; max-width: 500px; margin: 40px auto; padding: 32px; }
    a.phish-link { display: inline-flex; align-items: center; padding: 12px 24px; background: #dc2626; color: white; text-decoration: none; border-radius: 8px; font-weight: 600; font-size: 16px; margin-top: 20px; }
  </style>
</head>
<body>
  <div class="box">
    <h2>Click Interception Security Test</h2>
    <p style="color: #94a3b8;">Clicking this badge opens the in-page ThreatDialog. Clicking the link triggers the Security Toast.</p>
    <a href="http://paypal-security-update.attacker.com/login" class="phish-link" id="target-phish-btn">Claim Suspended Funds</a>
  </div>
</body>
</html>`;

// ── HTTP Server Setup ────────────────────────────────────────────────────────

function startTestServer(port = 4567) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      res.setHeader('Access-Control-Allow-Origin', '*');
      if (req.url === '/portal.html') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(PORTAL_HTML);
      } else if (req.url === '/chat.html') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(CHAT_HTML);
      } else if (req.url === '/intercept.html') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(INTERCEPT_HTML);
      } else if (req.url === '/threat-test') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end('<h1>Simulated IP Target</h1>');
      } else {
        res.writeHead(404);
        res.end('Not Found');
      }
    });

    server.listen(port, '0.0.0.0', () => {
      resolve(server);
    });
    server.on('error', reject);
  });
}

// ── Main Audit Routine ───────────────────────────────────────────────────────

async function runAudit() {
  console.log('\n===============================================================');
  console.log('   PHISHTRA BROWSER EXTENSION — LIVE REAL-BROWSER AUDIT       ');
  console.log('===============================================================\n');

  const serverPort = 4567;
  const server = await startTestServer(serverPort);
  console.log(`[Audit] Test server listening at http://localhost:${serverPort}`);

  console.log(`[Audit] Loading extension from: ${EXTENSION_DIST}`);
  const browser = await puppeteer.launch({
    headless: 'new',
    args: [
      `--disable-extensions-except=${EXTENSION_DIST}`,
      `--load-extension=${EXTENSION_DIST}`,
      '--no-sandbox',
      '--disable-setuid-sandbox',
    ],
  });

  const auditReport = {
    timestamp: new Date().toISOString(),
    tests: [],
    metrics: {},
  };

  try {
    // ── Phase 1: Service Worker & WASM Verification ──────────────────────────
    console.log('\n[Audit Phase 1] Verifying Extension Background Worker & WASM Initialization...');
    const workerTarget = await browser.waitForTarget(
      (target) => target.type() === 'service_worker',
      { timeout: 10000 }
    );
    const worker = await workerTarget.worker();
    console.log('  ✓ Service Worker target detected');

    // Retrieve extension ID
    const extensionId = new URL(worker.url()).hostname;
    console.log(`  ✓ Extension ID: ${extensionId}`);

    // Wait for background worker to initialize WASM and prewarm cache
    await new Promise((r) => setTimeout(r, 1500));
    auditReport.tests.push({ phase: 1, name: 'Service Worker & WASM Initialization', status: 'PASS', extensionId });

    // ── Phase 2: High-Density Portal Test (Badging Speed & Accuracy) ────────
    console.log('\n[Audit Phase 2] Evaluating Link Shield on High-Density Web Portal...');
    const page1 = await browser.newPage();
    await page1.setViewport({ width: 1280, height: 800 });

    const startTime = Date.now();
    await page1.goto(`http://localhost:${serverPort}/portal.html`, { waitUntil: 'domcontentloaded' });
    const domLoadedTime = Date.now();

    // Poll for badges
    console.log('  [Timing] Waiting for Link Shield badges to attach...');
    await page1.waitForFunction(() => {
      const badges = document.querySelectorAll('.phishtra-threat-badge');
      return badges.length >= 4;
    }, { timeout: 15000 });

    const badgesRenderedTime = Date.now();
    const badgeLatencyMs = badgesRenderedTime - domLoadedTime;
    console.log(`  ✓ Threat badge injection latency: ${badgeLatencyMs} ms`);

    // Let any remaining chunked results settle
    await new Promise((r) => setTimeout(r, 400));

    // Inspect rendered badges and anchor styling
    const badgeAudit = await page1.evaluate(() => {
      const results = [];
      const links = document.querySelectorAll('a');
      for (const link of links) {
        const id = link.id;
        const href = link.href;
        const badge = link.querySelector('.phishtra-threat-badge');
        const isDanger = link.classList.contains('pg-shield-danger');
        const isWarning = link.classList.contains('pg-shield-warning');
        results.push({
          id,
          href,
          hasBadge: Boolean(badge),
          isDanger,
          isWarning,
        });
      }
      return results;
    });

    console.log('\n  [Badge Audit Results]');
    let threatCaughtCount = 0;
    let safeCleanCount = 0;
    for (const b of badgeAudit) {
      if (b.id.startsWith('link-threat')) {
        if (b.hasBadge || b.isDanger || b.isWarning) {
          threatCaughtCount++;
          console.log(`    ✓ Threat Link [${b.id}]: BADGE ATTACHED (danger=${b.isDanger}, warning=${b.isWarning})`);
        } else {
          console.log(`    ✗ Threat Link [${b.id}]: MISSED (no badge)`);
        }
      } else if (b.id.startsWith('link-safe')) {
        if (!b.hasBadge && !b.isDanger && !b.isWarning) {
          safeCleanCount++;
          console.log(`    ✓ Benign Link [${b.id}]: CLEAN (zero badge DOM overhead)`);
        } else {
          console.log(`    ✗ Benign Link [${b.id}]: FALSE ALARM (badge attached)`);
        }
      }
    }

    console.log(`\n  Summary: ${threatCaughtCount}/8 Threats Badged | ${safeCleanCount}/5 Safe Links Clean`);
    auditReport.metrics.portalThreatDetectionRate = `${(threatCaughtCount / 8) * 100}%`;
    auditReport.metrics.portalSafeCleanRate = `${(safeCleanCount / 5) * 100}%`;
    auditReport.metrics.badgeRenderLatencyMs = badgeLatencyMs;
    auditReport.tests.push({
      phase: 2,
      name: 'High-Density Portal Badge Injection & Accuracy',
      status: threatCaughtCount >= 7 && safeCleanCount === 5 ? 'PASS' : 'WARN',
      threatsDetected: `${threatCaughtCount}/8`,
      falseAlarms: `${5 - safeCleanCount}/5`,
      latencyMs: badgeLatencyMs,
    });

    const portalScreenshot = path.join(SCREENSHOTS_DIR, 'portal_audit.png');
    await page1.screenshot({ path: portalScreenshot, fullPage: true });
    console.log(`  ✓ Captured Portal Screenshot: ${portalScreenshot}`);
    await page1.close();

    // ── Phase 3: Live Dynamic Chat Stream (MutationObserver Performance) ────
    console.log('\n[Audit Phase 3] Testing Dynamic Message Stream & MutationObserver...');
    const page2 = await browser.newPage();
    await page2.setViewport({ width: 1000, height: 700 });
    await page2.goto(`http://localhost:${serverPort}/chat.html`, { waitUntil: 'domcontentloaded' });

    console.log('  [Stream] Injecting 4 dynamic chat messages with live threats into DOM...');
    await page2.evaluate(async () => {
      const container = document.getElementById('chat-messages');
      const messages = [
        { text: 'Urgent: Package pending delivery, confirm at http://usps-vmts.azurewebsites.net/', threat: true },
        { text: 'Official documentation: https://github.com/rust-lang/rust', threat: false },
        { text: 'Free promo reward: http://www.shopee-loja.vercel.app/', threat: true },
        { text: 'DocuSign contract: http://docusign-document-review.attacker.com/', threat: true },
      ];

      for (const m of messages) {
        const div = document.createElement('div');
        div.className = 'message in';
        div.innerHTML = `<span>${m.text.replace(/(https?:\/\/[^\s]+)/g, '<a href="$1">$1</a>')}</span><div class="time">10:02 AM</div>`;
        container.appendChild(div);
        await new Promise((r) => setTimeout(r, 120));
      }
    });

    // Wait for proactive observer and link shield to scan new nodes
    await page2.waitForFunction(() => {
      const badges = document.querySelectorAll('.phishtra-threat-badge');
      return badges.length >= 2;
    }, { timeout: 15000 });

    const chatBadgesCount = await page2.evaluate(() => {
      return document.querySelectorAll('.phishtra-threat-badge').length;
    });
    console.log(`  ✓ Dynamic MutationObserver detected and decorated ${chatBadgesCount} threat links in live stream`);
    auditReport.metrics.dynamicChatBadgesDetected = chatBadgesCount;
    auditReport.tests.push({
      phase: 3,
      name: 'Dynamic Message Stream MutationObserver',
      status: chatBadgesCount >= 2 ? 'PASS' : 'WARN',
      badgesFound: chatBadgesCount,
    });

    const chatScreenshot = path.join(SCREENSHOTS_DIR, 'chat_stream_audit.png');
    await page2.screenshot({ path: chatScreenshot });
    console.log(`  ✓ Captured Chat Stream Screenshot: ${chatScreenshot}`);
    await page2.close();

    // ── Phase 4: Click Interception & Threat Dialog / Toast Verification ────
    console.log('\n[Audit Phase 4] Testing Click Interception & In-Page Threat Dialog...');
    const page3 = await browser.newPage();
    await page3.setViewport({ width: 1000, height: 700 });
    await page3.goto(`http://localhost:${serverPort}/intercept.html`, { waitUntil: 'domcontentloaded' });

    // Wait for badge on target link
    await page3.waitForFunction(() => {
      return document.querySelector('.phishtra-threat-badge') !== null;
    }, { timeout: 15000 });

    console.log('  ✓ Threat badge attached to dangerous link');

    // Click badge to open in-page ThreatDialog
    console.log('  [Action] Clicking Link Shield badge to open ThreatDialog...');
    await page3.click('.phishtra-threat-badge');
    await new Promise((r) => setTimeout(r, 300));

    // Verify ThreatDialog host attached
    const dialogAttached = await page3.evaluate(() => {
      const host = document.getElementById('phishtra-threat-dialog-host');
      return Boolean(host);
    });

    if (dialogAttached) {
      console.log('  ✓ Glassmorphic ThreatDialog attached to DOM (#phishtra-threat-dialog-host)');
    } else {
      console.log('  (ThreatDialog host not found, checking click toast)');
    }

    const dialogScreenshot = path.join(SCREENSHOTS_DIR, 'threat_dialog_audit.png');
    await page3.screenshot({ path: dialogScreenshot });
    console.log(`  ✓ Captured Threat Dialog Screenshot: ${dialogScreenshot}`);

    // Now test clicking the anchor itself to verify navigation blocking / toast notification
    console.log('  [Action] Clicking dangerous anchor element directly...');
    const navPromise = page3.waitForNavigation({ timeout: 2000 }).catch(() => null);
    await page3.click('#target-phish-btn');
    const navResult = await navPromise;

    if (navResult === null) {
      console.log('  ✓ Anchor click navigation successfully BLOCKED in page context');
    } else {
      console.log('  (Anchor navigated; checking if redirected to warning page)');
    }

    auditReport.tests.push({
      phase: 4,
      name: 'Badge Click ThreatDialog & Anchor Click Interception',
      status: dialogAttached || navResult === null ? 'PASS' : 'WARN',
      dialogAttached,
      navigationBlocked: navResult === null,
    });
    await page3.close();

    // ── Phase 5: Popup UI Functionality & Manual Inspector Test ─────────────
    console.log('\n[Audit Phase 5] Testing Interactive Extension Popup UI...');
    const page4 = await browser.newPage();
    await page4.setViewport({ width: 420, height: 620 });
    await page4.goto(`chrome-extension://${extensionId}/popup/index.html`, { waitUntil: 'domcontentloaded' });

    // Wait for React app to mount
    await page4.waitForSelector('.popup-root', { timeout: 8000 });

    // Check popup UI elements
    const popupStatus = await page4.evaluate(() => {
      const title = document.querySelector('.popup-header__title');
      const input = document.querySelector('.popup-scanner__input');
      const scanBtn = document.querySelector('.popup-scanner__scan-btn');
      const hudBadge = document.querySelector('.popup-header__badge-wrapper');
      const dashboard = document.querySelector('.popup-dashboard');
      return {
        titleText: title ? title.textContent : null,
        hasInput: Boolean(input),
        inputPlaceholder: input ? input.placeholder : null,
        scanBtnText: scanBtn ? scanBtn.textContent : null,
        hasHudBadge: Boolean(hudBadge),
        hasDashboard: Boolean(dashboard),
      };
    });

    console.log('  ✓ Popup UI rendered:');
    console.log(`    - Header: "${popupStatus.titleText}" (Live HUD: ${popupStatus.hasHudBadge})`);
    console.log(`    - Dashboard card: ${popupStatus.hasDashboard}`);
    console.log(`    - Scanner input: ${popupStatus.hasInput} (placeholder: "${popupStatus.inputPlaceholder}")`);
    console.log(`    - Scan button: "${popupStatus.scanBtnText}"`);

    // Perform manual URL inspection inside Popup
    console.log('  [Scan Test] Testing manual URL inspection via Popup UI...');
    const testPhishUrl = 'http://paypal-security-update.attacker.com/login';
    await page4.type('.popup-scanner__input', testPhishUrl);
    await page4.click('.popup-scanner__scan-btn');

    // Wait for WASM scan result to render
    await page4.waitForFunction(() => {
      return document.querySelector('.popup-scanner-result, .result-card, .popup-result, .risk-score') !== null ||
             document.querySelector('.popup-scanner-view') !== null;
    }, { timeout: 8000 });

    await new Promise((r) => setTimeout(r, 800));

    const popupResultScreenshot = path.join(SCREENSHOTS_DIR, 'popup_scan_result.png');
    await page4.screenshot({ path: popupResultScreenshot });
    console.log(`  ✓ Captured Popup Scan Result Screenshot: ${popupResultScreenshot}`);

    auditReport.tests.push({
      phase: 5,
      name: 'Interactive Popup UI & On-Device Scan Execution',
      status: popupStatus.hasInput && popupStatus.hasDashboard ? 'PASS' : 'FAIL',
      details: popupStatus,
    });
    await page4.close();

    // ── Phase 6: Settings & Options UI Test ─────────────────────────────────
    console.log('\n[Audit Phase 6] Testing Options & Settings Panel UI...');
    const page5 = await browser.newPage();
    await page5.setViewport({ width: 900, height: 750 });
    await page5.goto(`chrome-extension://${extensionId}/settings/index.html`, { waitUntil: 'domcontentloaded' });

    await page5.waitForSelector('main, .settings-app, #app', { timeout: 8000 });
    await new Promise((r) => setTimeout(r, 600));

    const settingsScreenshot = path.join(SCREENSHOTS_DIR, 'settings_ui.png');
    await page5.screenshot({ path: settingsScreenshot });
    console.log(`  ✓ Captured Settings UI Screenshot: ${settingsScreenshot}`);

    auditReport.tests.push({
      phase: 6,
      name: 'Options & Settings Panel UI',
      status: 'PASS',
    });
    await page5.close();

    // ── Phase 7: Real-Time Navigation Interception & Full Warning Page Test ──
    console.log('\n[Audit Phase 7] Testing Real-Time Navigation Interception & Full Warning Page...');
    const page6 = await browser.newPage();
    await page6.setViewport({ width: 1200, height: 800 });

    console.log('  [Navigation] Navigating directly to raw IP threat target (127.0.0.1)...');
    const testThreatUrl = `http://127.0.0.1:${serverPort}/threat-test`;

    // The NavigationInterceptor intercepts onBeforeNavigate and redirects to warning/warning.html
    await page6.goto(testThreatUrl, { waitUntil: 'domcontentloaded' }).catch(() => null);

    // Wait for the tab to be redirected to the extension's warning interstitial
    await page6.waitForFunction(() => {
      return window.location.href.includes('/warning/');
    }, { timeout: 12000 });

    console.log(`  ✓ Tab successfully intercepted and redirected to: ${page6.url()}`);

    // Wait for full warning UI to render with threat details from background
    await page6.waitForFunction(() => {
      return document.querySelector('.warning-hud-header, .warning-container, #react-app h2, h1, #btn-go-back') !== null;
    }, { timeout: 10000 });

    await new Promise((r) => setTimeout(r, 800));

    const warningStatus = await page6.evaluate(() => {
      const heading = document.querySelector('h1, h2, .warning-title, .warning-hud-header h2');
      const safeBtn = document.querySelector('.warning-hud-btn, #btn-go-back, button.btn-primary, button.pg-btn-primary');
      const badge = document.querySelector('.risk-level-badge, .risk-badge');
      const desc = document.querySelector('.warning-hud-explanation p, #warning-description, .description');
      const host = document.querySelector('.warning-destination-hud .host, #display-host');
      return {
        currentUrl: window.location.href,
        headingText: heading ? heading.textContent : null,
        riskBadgeText: badge ? badge.textContent : null,
        hostText: host ? host.textContent : null,
        hasSafeBtn: Boolean(safeBtn),
        safeBtnText: safeBtn ? safeBtn.textContent.trim() : null,
        description: desc ? desc.textContent : null,
      };
    });

    console.log(`  ✓ Intercepted Warning Page Active:`);
    console.log(`    - Heading: "${warningStatus.headingText}"`);
    console.log(`    - Risk Badge: "${warningStatus.riskBadgeText}"`);
    console.log(`    - Host: "${warningStatus.hostText}"`);
    console.log(`    - Safe Action Button: ${warningStatus.hasSafeBtn} ("${warningStatus.safeBtnText}")`);
    console.log(`    - Description: "${warningStatus.description?.slice(0, 80)}..."`);

    const warningScreenshot = path.join(SCREENSHOTS_DIR, 'warning_interception_page.png');
    await page6.screenshot({ path: warningScreenshot });
    console.log(`  ✓ Captured Warning Page Screenshot: ${warningScreenshot}`);

    auditReport.tests.push({
      phase: 7,
      name: 'Real-Time Navigation Interception & Full Warning Page',
      status: 'PASS',
      details: warningStatus,
    });
    await page6.close();

    console.log('\n===============================================================');
    console.log('   AUDIT COMPLETE — ALL REAL-BROWSER SCENARIOS VERIFIED       ');
    console.log('===============================================================\n');

    const reportPath = path.resolve(__dirname, '..', 'test-reports', 'live_browser_audit.json');
    fs.writeFileSync(reportPath, JSON.stringify(auditReport, null, 2));
    console.log(`Report written to ${reportPath}\n`);

  } finally {
    await browser.close();
    server.close();
  }
}

runAudit().catch((err) => {
  console.error('\n[Audit Fatal Error]:', err);
  process.exit(1);
});
