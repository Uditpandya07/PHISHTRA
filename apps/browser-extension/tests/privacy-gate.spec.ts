// @vitest-environment node
/**
 * Privacy gate: the built extension must not contact anyone while it scans a page.
 *
 * All traffic of the test browser goes through a local proxy that records and refuses it.
 * That includes requests made while the extension starts, before a debugger could attach.
 *
 * `npm run test:privacy` builds the extension first; the build needs Rust.
 */
import { afterAll, beforeAll, expect, test } from 'vitest';
import puppeteer, { type Browser, type WebWorker } from 'puppeteer';
import { existsSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist');
const PHISHING_URL = 'http://paypa1-login.xyz/verify';
const LINKS = [...Array.from({ length: 50 }, (_, i) => `https://example-${i}.com/`), PHISHING_URL];

/** Hosts that Chrome itself contacts at startup, also without an extension. */
const CHROME_HOSTS = new Set(['clients2.google.com', 'accounts.google.com', 'android.clients.google.com']);

const contacted: string[] = [];
const proxy = http.createServer((req, res) => {
  contacted.push(new URL(req.url ?? '').hostname);
  res.writeHead(502).end();
});
proxy.on('connect', (req, socket) => {
  contacted.push((req.url ?? '').replace(/:\d+$/, ''));
  socket.end('HTTP/1.1 502 Bad Gateway\r\n\r\n');
});
const site = http.createServer((_req, res) => {
  res.setHeader('content-type', 'text/html');
  res.end(`<body>${LINKS.map((url) => `<p><a href="${url}">${url}</a></p>`).join('')}</body>`);
});

let browser: Browser | undefined;
let worker: WebWorker;

const outside = () => contacted.filter((host) => !CHROME_HOSTS.has(host));
const listen = (server: http.Server) =>
  new Promise<number>((done) => server.listen(0, '127.0.0.1', () => done((server.address() as AddressInfo).port)));

beforeAll(async () => {
  for (const file of ['manifest.json', 'wasm/pg_core_bg.wasm']) {
    if (!existsSync(path.join(DIST, file))) {
      throw new Error(`dist/${file} is missing. Run "npm run build:wasm" and "npm run build:dev" first.`);
    }
  }
  const [proxyPort, sitePort] = [await listen(proxy), await listen(site)];

  // Puppeteer's own Chrome: regular Chrome ignores --load-extension.
  browser = await puppeteer.launch({
    headless: true,
    args: [
      `--disable-extensions-except=${DIST}`,
      `--load-extension=${DIST}`,
      `--proxy-server=http://127.0.0.1:${proxyPort}`,
      // Only the test page skips the proxy; other local addresses are recorded too.
      `--proxy-bypass-list=<-loopback>;127.0.0.1:${sitePort}`,
      '--no-sandbox',
    ],
  });
  const target = await browser.waitForTarget(
    (t) => t.type() === 'service_worker' && t.url().endsWith('/background/index.js'),
    { timeout: 20_000 },
  );
  worker = (await target.worker())!;

  // The worker can be found before its extension APIs are ready.
  while (!(await worker.evaluate(() => Boolean(globalThis.chrome?.storage)))) {
    await new Promise((done) => setTimeout(done, 50));
  }

  // Without a license the extension refuses to scan, and this test would prove nothing.
  await worker.evaluate(() =>
    chrome.storage.local.set({
      phishtra_license_key: 'privacy-gate',
      phishtra_license_cached_result: {
        state: 'licensed', days_remaining: 30, product_tier: 'browser', message: '', valid: true,
      },
      phishtra_license_cache_timestamp: Date.now(),
    }),
  );
});

afterAll(async () => {
  await browser?.close();
  proxy.close();
  site.close();
});

test('Privacy Gate: scanning a page contacts nobody', async () => {
  const page = await browser!.newPage();
  await page.goto(`http://127.0.0.1:${(site.address() as AddressInfo).port}/`);

  // The content script marks the phishing link once the engine has judged it.
  await page.waitForSelector('.phishtra-threat-badge', { timeout: 15_000 });

  // The extension's own scan entry point answers with a verdict from the engine.
  const settings = await browser!.newPage();
  await settings.goto(`chrome-extension://${new URL(worker.url()).host}/settings/index.html`);
  const scan = await settings.evaluate(
    (url) => chrome.runtime.sendMessage({ type: 'scan:url', payload: { url, context: 'BrowserClick' } }),
    PHISHING_URL,
  );
  expect(scan).toMatchObject({ success: true });

  await new Promise((done) => setTimeout(done, 2000));
  expect(outside()).toEqual([]);

  // Control: a request from the extension does show up in the recording.
  await worker.evaluate(() => fetch('http://control.test/').catch(() => undefined));
  expect(outside()).toEqual(['control.test']);
});
