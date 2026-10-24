#!/usr/bin/env node

/**
 * Multi-Browser Build Script for Phishtra Extension.
 *
 * Builds the extension for Chrome, Edge, and Safari from the same source,
 * applying browser-specific manifest adjustments and outputting to
 * separate folders:
 *   dist-chrome/   — Chrome Web Store
 *   dist-edge/     — Microsoft Edge Add-ons
 *   dist-safari/   — Safari (with Safari-specific adjustments)
 *
 * Usage:
 *   node scripts/build-browsers.mjs              # Build all browsers (production)
 *   node scripts/build-browsers.mjs --dev         # Build all browsers (dev, no obfuscation)
 *   node scripts/build-browsers.mjs --chrome      # Build only Chrome
 *   node scripts/build-browsers.mjs --edge        # Build only Edge
 *   node scripts/build-browsers.mjs --safari      # Build only Safari
 *   node scripts/build-browsers.mjs --no-obfuscate  # Build without obfuscation
 */

import * as esbuild from 'esbuild';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readdir, rm, writeFile, readFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const EXTENSION_DIR = resolve(__dirname, '..');
const srcDir = resolve(EXTENSION_DIR, 'src');
const wasmDir = resolve(EXTENSION_DIR, 'wasm');

// ── Parse CLI arguments ─────────────────────────────────────────────────────

const args = process.argv.slice(2);
const isDev = args.includes('--dev');
const buildChrome = args.includes('--chrome') || !args.some(a => a.startsWith('--') && a !== '--dev' && a !== '--no-obfuscate');
const buildEdge = args.includes('--edge') || !args.some(a => a.startsWith('--') && a !== '--dev' && a !== '--no-obfuscate');
const buildSafari = args.includes('--safari') || !args.some(a => a.startsWith('--') && a !== '--dev' && a !== '--no-obfuscate');
const skipObfuscation = args.includes('--no-obfuscate') || process.env.ENABLE_OBFUSCATION !== 'true';

// ── Build-time environment variables ────────────────────────────────────────

const licensingServiceUrl = process.env.LICENSING_SERVICE_URL || '';

// ── Shared esbuild options ─────────────────────────────────────────────────

const sharedOptions = {
  bundle: true,
  target: 'es2020',
  sourcemap: isDev,
  minify: false,  // NEVER minify — breaks WASM glue code
  legalComments: 'none',
  pure: isDev ? [] : ['console.log', 'console.debug'],
  drop: isDev ? [] : ['debugger'],
  define: {
    'process.env.NODE_ENV': isDev ? '"development"' : '"production"',
    'LICENSING_SERVICE_URL_BUILD': JSON.stringify(licensingServiceUrl),
  },
};

// ── Browser-specific manifest adjustments ───────────────────────────────────

/**
 * Get the base manifest and apply browser-specific modifications.
 */
async function getManifest(browser) {
  const manifestPath = resolve(EXTENSION_DIR, 'manifest.json');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));

  switch (browser) {
    case 'chrome':
      // Chrome uses the manifest as-is (MV3)
      return manifest;

    case 'edge':
      // Edge uses Chrome-compatible manifest, but add Edge-specific metadata
      return {
        ...manifest,
        name: 'Phishtra — Edge',
        // Edge supports the same MV3 format as Chrome
      };

    case 'safari': {
      // Safari-specific adjustments:
      // 1. Safari uses `browser` namespace instead of `chrome` (polyfilled)
      // 2. Safari has different CSP requirements
      // 3. Safari doesn't support `match_origin_as_fallback`
      // 4. Safari uses different background page approach
      return {
        ...manifest,
        // Remove Chrome-specific fields
        content_scripts: manifest.content_scripts.map(script => {
          const { match_origin_as_fallback, ...rest } = script;
          return rest;
        }),
        // Safari-specific CSP (more restrictive)
        content_security_policy: {
          extension_pages: "script-src 'self'; object-src 'self'",
        },
        // Safari uses non-persistent background page, not service worker
        background: {
          page: 'background/index.html',
          persistent: false,
        },
        // Safari uses different key for browser-specific ID
        browser_specific_settings: {
          safari: {
            // Safari Web Extension settings
          },
        },
      };
    }

    default:
      return manifest;
  }
}

/**
 * Get the output directory for a specific browser.
 */
function getDistDir(browser) {
  return resolve(EXTENSION_DIR, `dist-${browser}`);
}

// ── Copy static assets ─────────────────────────────────────────────────────

async function copyStaticAssets(distDir, browser) {
  // 1. Copy HTML files
  const htmlPages = ['popup', 'warning', 'settings', 'onboarding'];
  for (const page of htmlPages) {
    const src = resolve(srcDir, page, 'index.html');
    const dest = resolve(distDir, page, 'index.html');
    await mkdir(dirname(dest), { recursive: true });
    await copyFile(src, dest);
    console.log(`  ✓ ${browser}: dist/${page}/index.html`);
  }

  // Copy warning.html as the new warning page route
  const warningHtmlSrc = resolve(srcDir, 'warning', 'warning.html');
  const warningHtmlDest = resolve(distDir, 'warning', 'warning.html');
  await mkdir(dirname(warningHtmlDest), { recursive: true });
  await copyFile(warningHtmlSrc, warningHtmlDest);
  console.log(`  ✓ ${browser}: dist/warning/warning.html`);

  // 2. Copy CSS files
  const cssFiles = [
    'popup/license-ui.css',
    'popup/popup-scanner.css',
    'settings/settings.css',
    'shared/theme.css',
    'onboarding/onboarding.css',
    'warning/warning.css',
  ];
  for (const file of cssFiles) {
    const src = resolve(srcDir, file);
    const dest = resolve(distDir, file);
    await mkdir(dirname(dest), { recursive: true });
    await copyFile(src, dest);
    console.log(`  ✓ ${browser}: dist/${file}`);
  }

  // 3. Copy manifest.json (browser-specific)
  const manifest = await getManifest(browser);
  await writeFile(
    resolve(distDir, 'manifest.json'),
    JSON.stringify(manifest, null, 2),
    'utf8'
  );
  console.log(`  ✓ ${browser}: dist/manifest.json (${browser}-specific)`);

  // 4. Copy WASM files
  try {
    const wasmFiles = await readdir(wasmDir);
    if (wasmFiles.length > 0) {
      const wasmDestDir = resolve(distDir, 'wasm');
      await mkdir(wasmDestDir, { recursive: true });
      for (const wasmFile of wasmFiles) {
        await copyFile(resolve(wasmDir, wasmFile), resolve(wasmDestDir, wasmFile));
        console.log(`  ✓ ${browser}: dist/wasm/${wasmFile}`);
      }
    }
  } catch {
    console.log(`  ~ ${browser}: No WASM files found (wasm/ directory is empty or missing)`);
  }

  // 5. Copy pack files
  const packsSrcDir = resolve(EXTENSION_DIR, 'assets/packs');
  const packsDestDir = resolve(distDir, 'assets/packs');
  try {
    const packFiles = await readdir(packsSrcDir);
    if (packFiles.length > 0) {
      await mkdir(packsDestDir, { recursive: true });
      for (const packFile of packFiles) {
        await copyFile(resolve(packsSrcDir, packFile), resolve(packsDestDir, packFile));
        console.log(`  ✓ ${browser}: dist/assets/packs/${packFile}`);
      }
    }
  } catch {
    console.log(`  ~ ${browser}: No pack files found (assets/packs/ is empty or missing)`);
  }

  // 6. Copy icons
  const iconsSrcDir = resolve(EXTENSION_DIR, 'assets/icons');
  const iconsDestDir = resolve(distDir, 'assets/icons');
  try {
    const iconFiles = await readdir(iconsSrcDir);
    const pngFiles = iconFiles.filter(f => f.endsWith('.png'));
    if (pngFiles.length > 0) {
      await mkdir(iconsDestDir, { recursive: true });
      for (const iconFile of pngFiles) {
        await copyFile(resolve(iconsSrcDir, iconFile), resolve(iconsDestDir, iconFile));
        console.log(`  ✓ ${browser}: dist/assets/icons/${iconFile}`);
      }
    }
  } catch {
    console.log(`  ~ ${browser}: No icons found`);
  }

  // 6.5. Copy illustrations
  const illustSrcDir = existsSync(resolve(srcDir, 'assets/illustrations'))
    ? resolve(srcDir, 'assets/illustrations')
    : resolve(EXTENSION_DIR, 'assets/illustrations');
  const illustDestDir = resolve(distDir, 'assets/illustrations');
  try {
    const illustFiles = await readdir(illustSrcDir);
    const pngFiles = illustFiles.filter(f => f.endsWith('.png') || f.endsWith('.svg'));
    if (pngFiles.length > 0) {
      await mkdir(illustDestDir, { recursive: true });
      for (const f of pngFiles) {
        await copyFile(resolve(illustSrcDir, f), resolve(illustDestDir, f));
        console.log(`  ✓ ${browser}: dist/assets/illustrations/${f}`);
      }
    }
  } catch {
    console.log(`  ~ ${browser}: No illustrations found`);
  }

  // 6.6. Copy fonts
  const fontsSrcDir = resolve(srcDir, 'assets/fonts');
  const fontsDestDir = resolve(distDir, 'assets/fonts');
  try {
    const fontFiles = await readdir(fontsSrcDir);
    const woffFiles = fontFiles.filter(f => f.endsWith('.woff2') || f.endsWith('.woff'));
    if (woffFiles.length > 0) {
      await mkdir(fontsDestDir, { recursive: true });
      for (const f of woffFiles) {
        await copyFile(resolve(fontsSrcDir, f), resolve(fontsDestDir, f));
      }
      console.log(`  ✓ ${browser}: dist/assets/fonts/ (${woffFiles.length} fonts)`);
    }
  } catch {
    console.log(`  ~ ${browser}: No fonts found`);
  }

  // 6.7. Copy brand master assets
  const brandSrcDir = resolve(EXTENSION_DIR, 'assets/brand');
  const brandDestDir = resolve(distDir, 'assets/brand');
  try {
    const brandFiles = await readdir(brandSrcDir);
    const pngFiles = brandFiles.filter(f => f.endsWith('.png') || f.endsWith('.svg'));
    if (pngFiles.length > 0) {
      await mkdir(brandDestDir, { recursive: true });
      for (const f of pngFiles) {
        await copyFile(resolve(brandSrcDir, f), resolve(brandDestDir, f));
      }
      console.log(`  ✓ ${browser}: dist/assets/brand/ (${pngFiles.length} files)`);
    }
  } catch {
    console.log(`  ~ ${browser}: No brand files found`);
  }

  // 7. Safari-specific: Create background page HTML (Safari uses page, not SW)
  if (browser === 'safari') {
    const bgHtmlContent = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <script src="background/index.js"></script>
</head>
<body></body>
</html>`;
    await writeFile(resolve(distDir, 'background', 'index.html'), bgHtmlContent, 'utf8');
    console.log(`  ✓ ${browser}: dist/background/index.html (Safari background page)`);
  }
}

// ── Build for a specific browser ───────────────────────────────────────────

async function buildForBrowser(browser) {
  const distDir = getDistDir(browser);
  console.log(`\n═══════════════════════════════════════════════════════════`);
  console.log(`  Building for ${browser.toUpperCase()}`);
  console.log(`  Output: ${distDir}`);
  console.log(`═══════════════════════════════════════════════════════════\n`);

  // Clean previous build
  await rm(distDir, { recursive: true, force: true });
  await mkdir(distDir, { recursive: true });

  const startTime = Date.now();

  // ═════════════════════════════════════════════════════════════════════
  // Build 1: Main entry points (background SW, popup, warning, settings)
  // ═════════════════════════════════════════════════════════════════════
  const mainEntries = [
    resolve(srcDir, 'background/index.ts'),
    resolve(srcDir, 'popup/index.ts'),
    resolve(srcDir, 'popup/bg-canvas.ts'),
    resolve(srcDir, 'warning/index.ts'),
    resolve(srcDir, 'warning/warning-react.tsx'),
    resolve(srcDir, 'warning/bg-canvas.ts'),
    resolve(srcDir, 'settings/index.ts'),
    resolve(srcDir, 'settings/bg-canvas.ts'),
    resolve(srcDir, 'onboarding/index.ts'),
  ];

  const mainCtx = await esbuild.context({
    ...sharedOptions,
    entryPoints: mainEntries,
    outdir: distDir,
    outbase: srcDir,
    format: 'esm',
    outExtension: { '.js': '.js' },
    alias: {
      '@phishguard/browser-shared': resolve(EXTENSION_DIR, '../../packages/browser-shared/src'),
      '@phishguard/ui-shared': resolve(EXTENSION_DIR, '../../packages/ui-shared/src'),
      'wasm-glue': resolve(wasmDir, 'pg_core.js'),
    },
    // Safari-specific: Define browser namespace polyfill
    // Note: esbuild's `define` doesn't support `typeof` expressions,
    // so we handle Safari-specific defines differently
    define: {
      ...sharedOptions.define,
      ...(browser === 'safari' ? { 'BROWSER_IS_SAFARI': 'true' } : {}),
    },

  });

  // ═════════════════════════════════════════════════════════════════════
  // Build 2: Content script (IIFE for page-context compatibility)
  // ═════════════════════════════════════════════════════════════════════
  const contentCtx = await esbuild.context({
    ...sharedOptions,
    entryPoints: [resolve(srcDir, 'content/index.ts')],
    outfile: resolve(distDir, 'content/index.js'),
    format: 'iife',
    globalName: '__PhishtraContent',
    alias: {
      '@phishguard/browser-shared': resolve(EXTENSION_DIR, '../../packages/browser-shared/src'),
    },
  });

  // ── Build ──────────────────────────────────────────────────────────
  const results = await Promise.all([
    mainCtx.rebuild(),
    contentCtx.rebuild(),
  ]);

  mainCtx.dispose();
  contentCtx.dispose();

  // Validate outputs
  const hasErrors = results.some(r => r.errors.length > 0);
  if (hasErrors) {
    console.error(`\n❌ ${browser}: Build failed with errors:`);
    for (const result of results) {
      for (const err of result.errors) {
        console.error(`   - ${err.text}`);
      }
    }
    return false;
  }

  console.log(`  ✓ ${browser}: dist/background/index.js`);
  console.log(`  ✓ ${browser}: dist/popup/index.js`);
  console.log(`  ✓ ${browser}: dist/warning/index.js`);
  console.log(`  ✓ ${browser}: dist/settings/index.js`);
  console.log(`  ✓ ${browser}: dist/onboarding/index.js`);
  console.log(`  ✓ ${browser}: dist/content/index.js`);

  // Copy static assets
  await copyStaticAssets(distDir, browser);

  const elapsed = Date.now() - startTime;
  console.log(`\n✅ ${browser}: Build complete in ${elapsed}ms`);

  // ── Obfuscation Phase ──────────────────────────────────────────────
  if (!isDev && !skipObfuscation) {
    console.log(`\n🔒 ${browser}: Starting obfuscation phase...\n`);
    const { default: JavaScriptObfuscator } = await import('javascript-obfuscator');
    const { readFile: rf, writeFile: wf, readdir: rd, stat: st } = await import('node:fs/promises');
    const { extname } = await import('node:path');

    const OBFUSCATOR_OPTIONS = {
      compact: true,
      controlFlowFlattening: true,
      controlFlowFlatteningThreshold: 0.75,
      deadCodeInjection: true,
      deadCodeInjectionThreshold: 0.4,
      // DISABLED: debugProtection uses setInterval which interferes with
      // Chrome MV3 service worker lifecycle, causing SW registration failure (Status 15)
      debugProtection: false,
      debugProtectionInterval: 0,
      disableConsoleOutput: false,
      identifierNamesGenerator: 'hexadecimal',
      renameGlobals: false,
      renameProperties: false,
      rotateStringArray: true,
      stringArray: true,
      // CHANGED: base64 instead of rc4 — more reliable for service worker context
      stringArrayEncoding: ['base64'],
      stringArrayThreshold: 0.75,
      stringArrayIndexShift: true,
      stringArrayIndexesType: ['hexadecimal-number'],
      transformObjectKeys: true,
      unicodeEscapeSequence: false,
      // DISABLED: selfDefending causes SW registration failure (Status 15)
      // Chrome's service worker parser can trigger the self-defending mechanism
      selfDefending: false,
      reservedNames: [
        'chrome', 'browser',
        'pg_core', 'initWasm', 'getWasmStatus', 'getDegradationMessage',
        'loadBundledPacks', 'ScannerService', 'NavigationInterceptor',
        'SCAN_MESSAGE_TYPES', 'LICENSE_MESSAGE_TYPES', 'LICENSE_STORAGE_KEYS',
        'LicenseState',
        'phishguard_license_key', 'phishguard_trial_token',
        'phishguard_trial_start', 'phishguard_device_fingerprint',
        '__PhishtraContent',
      ],
      reservedStrings: ['phishguard', 'Phishtra', 'LICENSING_SERVICE_URL_BUILD'],
      sourceMap: false,
      sourceMapMode: 'separate',
    };

    const EXCLUDE_PATTERNS = [
      /\.wasm$/i, /\.html$/i, /\.css$/i, /\.json$/i, /\.png$/i, /\.svg$/i, /\.ico$/i,
    ];

    async function findJsFiles(dir) {
      const files = [];
      const entries = await rd(dir, { withFileTypes: true });
      for (const entry of entries) {
        const fullPath = resolve(dir, entry.name);
        if (entry.isDirectory()) {
          files.push(...await findJsFiles(fullPath));
        } else if (entry.isFile() && extname(entry.name) === '.js') {
          files.push(fullPath);
        }
      }
      return files;
    }

    const jsFiles = await findJsFiles(distDir);
    console.log(`  Found ${jsFiles.length} JS file(s) to obfuscate.\n`);

    let successCount = 0;
    let failCount = 0;

    for (const file of jsFiles) {
      const relativePath = file.replace(distDir + '\\', '').replace(distDir + '/', '');
      if (EXCLUDE_PATTERNS.some(p => p.test(file))) {
        console.log(`  ~ Skipping (excluded): ${relativePath}`);
        continue;
      }
      try {
        const code = await rf(file, 'utf8');
        const result = JavaScriptObfuscator.obfuscate(code, OBFUSCATOR_OPTIONS);
        await wf(file, result.getObfuscatedCode(), 'utf8');
        const originalSize = Buffer.byteLength(code, 'utf8');
        const obfuscatedSize = Buffer.byteLength(result.getObfuscatedCode(), 'utf8');
        const ratio = ((obfuscatedSize / originalSize) * 100).toFixed(1);
        console.log(`  ✓ Obfuscated: ${relativePath} (${ratio}% of original size)`);
        successCount++;
      } catch (err) {
        console.error(`  ✗ Failed to obfuscate ${relativePath}:`, err.message);
        failCount++;
      }
    }

    console.log(`\n✅ ${browser}: Obfuscation complete — ${successCount} file(s) obfuscated, ${failCount} failure(s)`);
  } else if (isDev) {
    console.log(`\n💡 ${browser}: Dev build — skipping obfuscation`);
  } else {
    console.log(`\n💡 ${browser}: Obfuscation skipped (--no-obfuscate flag)`);
  }

  return true;
}

// ── Package into ZIPs ──────────────────────────────────────────────────────

async function packageBrowser(browser) {
  const distDir = getDistDir(browser);
  const outputZip = resolve(EXTENSION_DIR, `phishtra-${browser}.zip`);

  try {
    const { execSync } = await import('node:child_process');
    const { existsSync, statSync } = await import('node:fs');

    if (!existsSync(distDir)) {
      console.log(`  ~ ${browser}: No dist directory found, skipping packaging`);
      return;
    }

    console.log(`\n📦 Packaging ${browser} extension...`);
    execSync(
      `powershell -NoProfile -Command "Compress-Archive -Path '${distDir}\\*' -DestinationPath '${outputZip}' -Force"`,
      { stdio: 'inherit' }
    );

    const stats = statSync(outputZip);
    const sizeMb = (stats.size / (1024 * 1024)).toFixed(2);
    console.log(`  ✅ ${browser}: Packaged → ${outputZip} (${sizeMb} MB)`);
  } catch (err) {
    console.error(`  ❌ ${browser}: Failed to package:`, err.message);
  }
}

// ── Main ───────────────────────────────────────────────────────────────────

async function main() {
  console.log(`\n🔷 Phishtra — Multi-Browser Build`);
  console.log(`   Mode: ${isDev ? 'DEVELOPMENT' : 'PRODUCTION'}`);
  console.log(`   Obfuscation: ${skipObfuscation ? 'SKIPPED' : 'ENABLED'}`);
  console.log(`   Browsers: ${[
    buildChrome && 'Chrome',
    buildEdge && 'Edge',
    buildSafari && 'Safari',
  ].filter(Boolean).join(', ')}`);
  console.log(`   Output: ${EXTENSION_DIR}\\dist-{browser}/\n`);

  const browsers = [];
  if (buildChrome) browsers.push('chrome');
  if (buildEdge) browsers.push('edge');
  if (buildSafari) browsers.push('safari');

  const overallStart = Date.now();
  let successCount = 0;

  for (const browser of browsers) {
    const ok = await buildForBrowser(browser);
    if (ok) successCount++;
  }

  // Package each browser build into a ZIP
  console.log(`\n═══════════════════════════════════════════════════════════`);
  console.log(`  Packaging builds...`);
  console.log(`═══════════════════════════════════════════════════════════`);
  for (const browser of browsers) {
    await packageBrowser(browser);
  }

  const overallElapsed = Date.now() - overallStart;
  console.log(`\n═══════════════════════════════════════════════════════════`);
  console.log(`  ✅ All builds complete in ${overallElapsed}ms`);
  console.log(`     ${successCount}/${browsers.length} browser(s) built successfully`);
  console.log(`═══════════════════════════════════════════════════════════\n`);

  // Print summary of outputs
  console.log('📁 Output folders:');
  for (const browser of browsers) {
    const distDir = getDistDir(browser);
    console.log(`   • ${browser}/ → ${distDir}`);
    console.log(`   • Package → ${EXTENSION_DIR}\\phishtra-${browser}.zip`);
  }
  console.log('');
}

main().catch(err => {
  console.error('\n❌ Build failed:', err);
  process.exit(1);
});
