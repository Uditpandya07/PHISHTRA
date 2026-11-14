import puppeteer from 'puppeteer';
import path from 'node:path';
import fs from 'node:fs';
import http from 'node:http';

const EXTENSION_DIST = path.resolve('apps/browser-extension/dist');
const ARTIFACT_DIR = path.resolve('C:/Users/KIIT/.gemini/antigravity/brain/fcc4b853-5f65-4f4a-be70-7e378b9bcca2/audit_screenshots');

if (!fs.existsSync(ARTIFACT_DIR)) {
  fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
}

// Simple test web server for in-page threat badge and threat dialog test
const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(`<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Security Verification Portal</title>
  <style>
    body { font-family: sans-serif; background: #0f172a; color: #fff; padding: 40px; }
    .card { background: #1e293b; padding: 20px; border-radius: 8px; max-width: 500px; margin-bottom: 20px; }
    a { color: #38bdf8; font-size: 16px; text-decoration: none; }
  </style>
</head>
<body>
  <h1>Phishtra In-Page Security Test</h1>
  <div class="card">
    <p>Target zero-day phishing link below:</p>
    <a id="threat-link" href="http://roblox.com.ss/users/264360074/profile">http://roblox.com.ss/users/264360074/profile</a>
  </div>
</body>
</html>`);
});

server.listen(5678, async () => {
  console.log('[Audit] Mock server listening on port 5678');

  const browser = await puppeteer.launch({
    headless: 'new',
    args: [`--disable-extensions-except=${EXTENSION_DIST}`, `--load-extension=${EXTENSION_DIST}`, '--no-sandbox'],
  });

  const workerTarget = await browser.waitForTarget((t) => t.type() === 'service_worker');
  const extensionId = new URL(workerTarget.url()).host;
  console.log('[Audit] Extension ID:', extensionId);

  // 1. Settings Screenshot
  const settingsPage = await browser.newPage();
  await settingsPage.setViewport({ width: 1280, height: 900 });
  await settingsPage.goto(`chrome-extension://${extensionId}/settings/index.html`, { waitUntil: 'networkidle0' });
  await new Promise((r) => setTimeout(r, 800));
  const settingsPath = path.join(ARTIFACT_DIR, 'settings_ui.png');
  await settingsPage.screenshot({ path: settingsPath, fullPage: true });
  console.log('[Audit] Settings UI captured:', settingsPath);
  await settingsPage.close();

  // 2. Popup Scan Result Screenshot
  const popupPage = await browser.newPage();
  await popupPage.setViewport({ width: 410, height: 600 });
  await popupPage.goto(`chrome-extension://${extensionId}/popup/index.html`, { waitUntil: 'networkidle0' });
  await new Promise((r) => setTimeout(r, 600));

  // Type in suspicious URL and scan
  await popupPage.type('.cyber-terminal-input', 'https://appleid.apple.com.attacker-spoof.net/login');
  await popupPage.click('.cyber-btn--inspect');
  await new Promise((r) => setTimeout(r, 1200));

  const popupPath = path.join(ARTIFACT_DIR, 'popup_scan_result.png');
  await popupPage.screenshot({ path: popupPath, fullPage: true });
  console.log('[Audit] Popup UI captured:', popupPath);
  await popupPage.close();

  // 3. In-Page Threat Badge & Threat Dialog Test
  const contentPage = await browser.newPage();
  await contentPage.setViewport({ width: 1200, height: 800 });
  await contentPage.goto('http://localhost:5678/', { waitUntil: 'networkidle0' });

  // Wait for badge to appear
  console.log('[Audit] Waiting for threat badge...');
  let badgeFound = false;
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 300));
    const count = await contentPage.evaluate(() => document.querySelectorAll('.phishtra-threat-badge').length);
    if (count > 0) {
      badgeFound = true;
      break;
    }
  }
  console.log('[Audit] Threat badge discovered in DOM:', badgeFound);

  if (badgeFound) {
    // Click the badge to open the Threat Dialog
    console.log('[Audit] Clicking threat badge...');
    await contentPage.evaluate(() => {
      const badge = document.querySelector('.phishtra-threat-badge');
      if (badge) badge.click();
    });

    await new Promise((r) => setTimeout(r, 600));

    // Verify dialog host exists and is visible
    const dialogState = await contentPage.evaluate(() => {
      const host = document.getElementById('phishtra-threat-dialog-host');
      const badge = document.querySelector('.phishtra-threat-badge');
      return {
        hasHost: Boolean(host),
        hostDisplay: host ? host.style.display : null,
        hostZIndex: host ? window.getComputedStyle(host).zIndex : null,
        badgeZIndex: badge ? window.getComputedStyle(badge).zIndex : null,
      };
    });
    console.log('[Audit] Threat Dialog State:', dialogState);

    const dialogPath = path.join(ARTIFACT_DIR, 'threat_dialog_audit.png');
    await contentPage.screenshot({ path: dialogPath, fullPage: true });
    console.log('[Audit] Threat Dialog captured:', dialogPath);
  }
  await contentPage.close();

  // 4. Warning Interception Page Screenshot
  const warningPage = await browser.newPage();
  await warningPage.setViewport({ width: 1200, height: 900 });
  await warningPage.goto(`chrome-extension://${extensionId}/warning/warning.html?url=https%3A%2F%2Fsecure-login.paypal-verification.net%2Fauth&risk=Critical`, { waitUntil: 'networkidle0' });
  await new Promise((r) => setTimeout(r, 1000));
  const warningPath = path.join(ARTIFACT_DIR, 'warning_interception_page.png');
  await warningPage.screenshot({ path: warningPath, fullPage: true });
  console.log('[Audit] Warning Page UI captured:', warningPath);
  await warningPage.close();

  // 5. Onboarding Welcome Page Screenshot
  const onboardingPage = await browser.newPage();
  await onboardingPage.setViewport({ width: 1200, height: 900 });
  await onboardingPage.goto(`chrome-extension://${extensionId}/onboarding/index.html`, { waitUntil: 'networkidle0' });
  await new Promise((r) => setTimeout(r, 800));
  const onboardingPath = path.join(ARTIFACT_DIR, 'onboarding_welcome_page.png');
  await onboardingPage.screenshot({ path: onboardingPath, fullPage: true });
  console.log('[Audit] Onboarding UI captured:', onboardingPath);
  await onboardingPage.close();

  await browser.close();
  server.close();
  console.log('[Audit] All visual audits complete.');
  process.exit(0);
});
