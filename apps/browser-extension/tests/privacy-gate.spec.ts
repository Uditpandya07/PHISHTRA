import { test, expect, beforeAll, afterAll } from 'vitest';
import puppeteer, { Browser, Page } from 'puppeteer';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EXTENSION_PATH = path.resolve(__dirname, '../dist');

let browser: Browser;
let page: Page;

const TEST_FILE_PATH = path.resolve(__dirname, 'test-dummy.html');

beforeAll(async () => {
  // Create a local HTML file with 50 links
  const fs = await import('fs');
  let html = '<html><body>';
  for (let i = 0; i < 50; i++) {
    html += `<a href="https://example-${i}.com">Link ${i}</a><br>`;
  }
  html += '</body></html>';
  fs.writeFileSync(TEST_FILE_PATH, html);

  // Launch browser with the extension loaded
  const chromePath = process.env.PUPPETEER_EXECUTABLE_PATH ||
    (fs.existsSync('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe')
      ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
      : undefined);

  browser = await puppeteer.launch({
    headless: true,
    executablePath: chromePath,
    args: [
      `--disable-extensions-except=${EXTENSION_PATH}`,
      `--load-extension=${EXTENSION_PATH}`,
      '--no-sandbox',
      '--disable-setuid-sandbox'
    ]
  });
});

afterAll(async () => {
  if (browser) {
    await browser.close();
  }
  const fs = await import('fs');
  if (fs.existsSync(TEST_FILE_PATH)) {
    fs.unlinkSync(TEST_FILE_PATH);
  }
});

test('Privacy Gate: Zero external HTTP requests during navigation', async () => {
  const externalRequests: string[] = [];

  page = await browser.newPage();

  page.on('request', (req) => {
    const url = req.url();
    // Ignore data URIs and local file URIs
    if (!url.startsWith('data:') && !url.startsWith('file:')) {
      externalRequests.push(`Page Request: ${url}`);
    }
  });

  // Attach to the service worker to intercept background script requests
  const targets = await browser.targets();
  const backgroundTarget = targets.find(t => t.type() === 'service_worker' && t.url().includes('chrome-extension://'));
  
  if (backgroundTarget) {
    const swWorker = await backgroundTarget.worker();
    if (swWorker) {
      const client = await backgroundTarget.createCDPSession();
      await client.send('Network.enable');
      client.on('Network.requestWillBeSent', (e) => {
        const url = e.request.url;
        if (!url.startsWith('chrome-extension://') && !url.startsWith('data:')) {
          externalRequests.push(`Background Request: ${url}`);
        }
      });
    }
  }

  // Load the local file. This will trigger the content script to extract all 50 URLs
  // and send them to the background script for scanning.
  await page.goto(`file://${TEST_FILE_PATH}`, { waitUntil: 'networkidle0' });

  // Give the extension 2 seconds to finish any offline background processing
  await new Promise(r => setTimeout(r, 2000));

  if (externalRequests.length > 0) {
    console.error('Violating requests found:', externalRequests);
  }

  // Assert absolutely zero external network requests were made
  expect(externalRequests.length).toBe(0);
}, 30000);
