import http from 'node:http';
import puppeteer from 'puppeteer';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EXTENSION_DIST = path.resolve(__dirname, '..', 'dist');

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  const html = `<!DOCTYPE html><html><body>
    <a href="http://roblox.com.ss/users/264360074/profile" id="test-1">Threat 1</a>
    <a href="http://paypal-security-update.attacker.com/login" id="test-2">Threat 2</a>
    <a href="http://usps-vmts.azurewebsites.net/" id="test-3">Threat 3</a>
    <a href="http://www.shopee-loja.vercel.app/" id="test-4">Threat 4</a>
    <a href="https://example.com/safe" id="test-safe">Safe Link</a>
  </body></html>`;
  res.end(html);
});

server.listen(4567, async () => {
  console.log('[Server] Listening on 4567');
  const browser = await puppeteer.launch({
    headless: 'new',
    args: [`--disable-extensions-except=${EXTENSION_DIST}`, `--load-extension=${EXTENSION_DIST}`, '--no-sandbox'],
  });

  const workerTarget = await browser.waitForTarget((t) => t.type() === 'service_worker');
  const worker = await workerTarget.worker();

  // Attach CDP to worker to listen to its console
  const workerSession = await workerTarget.createCDPSession();
  workerSession.on('Runtime.consoleAPICalled', (evt) => {
    console.log('[Worker Console]', evt.type, evt.args.map(a => a.value || a.description).join(' '));
  });
  await workerSession.send('Runtime.enable');

  const page = await browser.newPage();
  page.on('console', (msg) => console.log('[Page Console]', msg.type(), msg.text()));
  page.on('pageerror', (err) => console.error('[Page Error]', err));

  // Directly ask worker to scan the test url
  const scanTestResult = await worker.evaluate(async () => {
    const service = globalThis.ScannerService;
    return { hasGlobal: Boolean(service) };
  }).catch(e => ({ error: e.message }));
  console.log('[Direct Worker Check]', scanTestResult);

  console.log('[Test] Navigating to http://localhost:4567...');
  await page.goto('http://localhost:4567/', { waitUntil: 'networkidle0' });

  for (let s = 1; s <= 6; s++) {
    await new Promise((r) => setTimeout(r, 1000));
    const diag = await page.evaluate(() => window.__PHISHTRA_DIAG);
    const badges = await page.evaluate(() => document.querySelectorAll('.phishtra-threat-badge').length);
    console.log(`[Second ${s}] Badges: ${badges}, Diag:`, JSON.stringify(diag));
  }

  await browser.close();
  server.close();
  process.exit(0);
});
