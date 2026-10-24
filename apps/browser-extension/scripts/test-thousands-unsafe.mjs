import http from 'node:http';
import puppeteer from 'puppeteer';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EXTENSION_DIST = path.resolve(__dirname, '..', 'dist');

// Generate 1,500 active/synthetic malicious phishing URLs across top threat vectors
function generateMaliciousDataset(count = 1500) {
  const vectors = [
    (i) => `http://paypal-security-${i}.attacker.com/login.php?token=${i}`,
    (i) => `http://microsoft-verify-${i}.attacker.com/account-suspended`,
    (i) => `http://google-drive-security-${i}.attacker.com/verify.php`,
    (i) => `http://apple-icloud-login-${i}.attacker.com/signin.asp`,
    (i) => `http://amazon-account-update-${i}.attacker.com/update.aspx`,
    (i) => `http://netflix-billing-${i}.attacker.com/urgent`,
    (i) => `http://facebook-security-alert-${i}.attacker.com/security-alert`,
    (i) => `http://yahoo-mail-recovery-${i}.attacker.com/confirm.cgi`,
  ];
  const list = [];
  for (let i = 0; i < count; i++) {
    const fn = vectors[i % vectors.length];
    list.push(fn(i));
  }
  return list;
}

const threatUrls = generateMaliciousDataset(1500);

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  let html = `<!DOCTYPE html><html><head><title>1,500 Unsafe Links Stress Test</title>
  <style>
    body { font-family: monospace; background: #0f172a; color: #fff; padding: 20px; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 10px; }
    .card { background: #1e293b; padding: 10px; border-radius: 6px; border: 1px solid #334155; }
    a { color: #f87171; text-decoration: none; word-break: break-all; }
  </style>
  </head><body><h1>Malicious Hyperlink High-Density Stress Test (1,500 Threats)</h1><div class="grid">`;

  for (let i = 0; i < threatUrls.length; i++) {
    html += `<div class="card"><span style="color:#94a3b8">#${i + 1}</span> <a href="${threatUrls[i]}" id="threat-link-${i}">DANGEROUS PHISHING TARGET ${i + 1}</a></div>`;
  }
  html += `</div></body></html>`;
  res.end(html);
});

server.listen(4569, async () => {
  console.log('[Server] Serving 1,500 malicious links at http://localhost:4569');
  const browser = await puppeteer.launch({
    headless: 'new',
    args: [`--disable-extensions-except=${EXTENSION_DIST}`, `--load-extension=${EXTENSION_DIST}`, '--no-sandbox'],
  });

  const workerTarget = await browser.waitForTarget((t) => t.type() === 'service_worker');
  const worker = await workerTarget.worker();
  console.log('  ✓ Background Worker:', worker.url());
  await new Promise((r) => setTimeout(r, 2000));

  const page = await browser.newPage();
  page.on('console', (msg) => console.log('[Page Console]', msg.type(), msg.text()));
  page.on('pageerror', (err) => console.error('[Page Error]', err));
  await page.setViewport({ width: 1440, height: 900 });

  const client = await page.target().createCDPSession();
  await client.send('Performance.enable');

  console.log('[Test] Navigating to page with 1,500 unsafe URLs...');
  const t0 = performance.now();
  await page.goto('http://localhost:4569/', { waitUntil: 'domcontentloaded' });
  console.log(`  ✓ DOM loaded in ${Math.round(performance.now() - t0)} ms`);

  // Let scanning and badge injection begin
  console.log('[Test] Monitoring badge injection across 1,500 threats...');
  for (let s = 1; s <= 16; s++) {
    await new Promise((r) => setTimeout(r, 1000));
    const stats = await page.evaluate(() => {
      const badges = document.querySelectorAll('.phishtra-threat-badge').length;
      return { badges };
    });
    console.log(`  [Second ${s}] Threat Badges Injected: ${stats.badges}/1500`);
    if (stats.badges >= 1400) break;
  }

  // Measure Click Responsiveness & Input Delay under 1,500 Threat Badges
  console.log('[Test] Measuring Click Responsiveness & Input Delay under 1,500 Threat Badges...');
  const clickLatency = await page.evaluate(async () => {
    const target = document.getElementById('threat-link-10');
    if (!target) return -1;
    return new Promise((resolve) => {
      let clickedTime = 0;
      const handler = (e) => {
        e.preventDefault();
        const latency = performance.now() - clickedTime;
        target.removeEventListener('click', handler, true);
        resolve(latency);
      };
      target.addEventListener('click', handler, true);
      clickedTime = performance.now();
      target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });
  });
  console.log(`  ✓ Click Input Latency under 1,500 Threat Badges: ${clickLatency.toFixed(2)} ms`);

  // Measure Scroll FPS with 1,500 badges attached
  console.log('[Test] Measuring Scroll FPS under 1,500 Threat Badges...');
  const scrollMetrics = await page.evaluate(async () => {
    const frameTimes = [];
    for (let step = 0; step < 30; step++) {
      const stepStart = performance.now();
      window.scrollBy(0, 400);
      window.dispatchEvent(new Event('scroll', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 16));
      frameTimes.push(performance.now() - stepStart);
    }
    const avg = frameTimes.reduce((a, b) => a + b, 0) / frameTimes.length;
    return {
      fps: Math.round(1000 / avg),
      maxJank: Math.round(Math.max(...frameTimes)),
      dropped: frameTimes.filter((t) => t > 33).length,
    };
  });
  console.log(`  ✓ Scroll FPS under 1,500 threat badges: ${scrollMetrics.fps} FPS (dropped: ${scrollMetrics.dropped}, peak jank: ${scrollMetrics.maxJank}ms)`);

  const metricsData = await client.send('Performance.getMetrics');
  const jsHeapUsed = (metricsData.metrics.find((m) => m.name === 'JSHeapUsedSize')?.value || 0) / (1024 * 1024);
  const nodes = metricsData.metrics.find((m) => m.name === 'Nodes')?.value || 0;
  console.log(`  ✓ DOM Nodes: ${nodes}, Heap: ${jsHeapUsed.toFixed(2)} MB`);

  await browser.close();
  server.close();
});
