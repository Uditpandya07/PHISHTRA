/**
 * esbuild configuration for Phishtra Browser Extension.
 *
 * S7-T2: TypeScript build pipeline
 *
 * - Compiles 5 entry points (background, content, popup, warning, settings)
 * - Outputs ESM bundles for background SW, popup, warning, and settings
 * - Outputs IIFE bundle for content scripts (maximum page-context compatibility)
 * - Source maps in dev, minified in prod
 * - Copies static assets (HTML, CSS, manifest, icons) to dist/
 * - Watch mode for development
 *
 * Usage:
 *   node esbuild.config.mjs              # Production build
 *   node esbuild.config.mjs --dev        # Dev build with source maps
 *   node esbuild.config.mjs --watch      # Watch mode (dev defaults)
 *   node esbuild.config.mjs --dev --watch  # Explicit dev + watch
 */

import * as esbuild from 'esbuild';
import { copyFile, mkdir, readdir, rm } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const srcDir = resolve(__dirname, 'src');
const distDir = resolve(__dirname, 'dist');

// ── Mode detection ─────────────────────────────────────────────────────────

const isWatch = process.argv.includes('--watch');
const isDev = process.argv.includes('--dev') || isWatch;

// ── Build-time environment variables ────────────────────────────────────────

/**
 * Licensing service URL for the browser extension.
 *
 * Defaults to `http://localhost:8080` for local development.
 * Override via the `LICENSING_SERVICE_URL` environment variable:
 *
 *   LICENSING_SERVICE_URL=https://your-server.com npm run build
 */
const licensingServiceUrl = process.env.LICENSING_SERVICE_URL || '';
const packPublicKeyHex = process.env.PACK_PUBLIC_KEY_HEX || '';

if (!isDev) {
  if (!licensingServiceUrl) {
    throw new Error('Production extension build requires LICENSING_SERVICE_URL environment variable.');
  }
  const DEV_PACK_KEY = '40d30dc96bd9314a84031d22ae7b06aa6757494f1eb8b66759e1d222c224a1fc';
  if (!packPublicKeyHex || packPublicKeyHex === DEV_PACK_KEY) {
    throw new Error('Production extension build requires a non-dev PACK_PUBLIC_KEY_HEX environment variable.');
  }
}

// ── Shared esbuild options ─────────────────────────────────────────────────

const sharedOptions = {
  bundle: true,
  target: 'es2020',
  sourcemap: isDev,
  // S13: Stability — ALWAYS disable minification for background/content scripts.
  // Minification mangles WASM glue code and internal service names (e.g., 'lf'),
  // causing silent crashes in the Service Worker and 'Message Channel Closed' errors.
  minify: false,
  legalComments: 'none',
  pure: isDev ? [] : ['console.log', 'console.debug'],
  drop: isDev ? [] : ['debugger'],
  define: {
    'process.env.NODE_ENV': isDev ? '"development"' : '"production"',
    'LICENSING_SERVICE_URL_BUILD': JSON.stringify(licensingServiceUrl),
    'PACK_PUBLIC_KEY_HEX_BUILD': JSON.stringify(packPublicKeyHex),
    'ENABLE_DEV_PACK_IMPORT_BUILD': JSON.stringify(isDev),
  },
};

// ── Copy static assets ─────────────────────────────────────────────────────

async function copyStaticAssets() {
  // 1. Copy HTML files
  const htmlPages = ['popup', 'warning', 'settings', 'onboarding'];
  for (const page of htmlPages) {
    const src = resolve(srcDir, page, 'index.html');
    const dest = resolve(distDir, page, 'index.html');
    await mkdir(dirname(dest), { recursive: true });
    await copyFile(src, dest);
    console.log('  \u2713 dist/' + page + '/index.html');
  }

  // S8-T1: Copy warning.html as the new warning page route
  const warningHtmlSrc = resolve(srcDir, 'warning', 'warning.html');
  const warningHtmlDest = resolve(distDir, 'warning', 'warning.html');
  await mkdir(dirname(warningHtmlDest), { recursive: true });
  await copyFile(warningHtmlSrc, warningHtmlDest);
  console.log('  \u2713 dist/warning/warning.html');

  // 2. Copy CSS files (popup's CSS is also referenced by settings)
  // S9-T1: Added popup-scanner.css for the popup URL scanner UI
  // S9-T7: Added settings.css for the settings page UI
  const cssFiles = [
    'popup/license-ui.css',
    'popup/popup-scanner.css',
    'settings/settings.css',
    'shared/theme.css',
    'onboarding/onboarding.css',
    'warning/warning.css'
  ];
  for (const file of cssFiles) {
    const src = resolve(srcDir, file);
    const dest = resolve(distDir, file);
    await mkdir(dirname(dest), { recursive: true });
    await copyFile(src, dest);
    console.log('  \u2713 dist/' + file);
  }

  // 3. Copy manifest.json
  await copyFile(resolve(__dirname, 'manifest.json'), resolve(distDir, 'manifest.json'));
  console.log('  \u2713 dist/manifest.json');

  // 4. Copy WASM files (wasm-bindgen output: pg_core.js + pg_core_bg.wasm)
  const wasmSrcDir = resolve(__dirname, 'wasm');
  const wasmDestDir = resolve(distDir, 'wasm');
  try {
    const wasmFiles = await readdir(wasmSrcDir);
    if (wasmFiles.length > 0) {
      await mkdir(wasmDestDir, { recursive: true });
      for (const wasmFile of wasmFiles) {
        await copyFile(resolve(wasmSrcDir, wasmFile), resolve(wasmDestDir, wasmFile));
        console.log('  \u2713 dist/wasm/' + wasmFile);
      }
    }
  } catch {
    console.log('  ~ No WASM files found (wasm/ directory is empty or missing)');
    console.log('    Run "npm run build:wasm" to build the WASM core module.');
  }

  // 5. Copy pack files (signed sample packs bundled with extension)
  const packsSrcDir = resolve(__dirname, 'assets/packs');
  const packsDestDir = resolve(distDir, 'assets/packs');
  try {
    const packFiles = await readdir(packsSrcDir);
    if (packFiles.length > 0) {
      await mkdir(packsDestDir, { recursive: true });
      for (const packFile of packFiles) {
        await copyFile(resolve(packsSrcDir, packFile), resolve(packsDestDir, packFile));
        console.log('  \u2713 dist/assets/packs/' + packFile);
      }
    }
  } catch {
    console.log('  ~ No pack files found (assets/packs/ is empty or missing)');
  }

  // 6. Copy icons (if they exist)
  const iconsSrcDir = resolve(__dirname, 'assets/icons');
  const iconsDestDir = resolve(distDir, 'assets/icons');
  try {
    const iconFiles = await readdir(iconsSrcDir);
    const pngFiles = iconFiles.filter(function (f) { return f.endsWith('.png'); });
    if (pngFiles.length > 0) {
      await mkdir(iconsDestDir, { recursive: true });
      for (const iconFile of pngFiles) {
        await copyFile(resolve(iconsSrcDir, iconFile), resolve(iconsDestDir, iconFile));
        console.log('  \u2713 dist/assets/icons/' + iconFile);
      }
    }
  } catch {
    // icons directory doesn't exist or is empty — not a build error
    console.log('  ~ No icons found (assets/icons/ is empty or missing)');
  }

  // 7. Copy illustrations
  const illusSrcDir = resolve(srcDir, 'assets/illustrations');
  const illusDestDir = resolve(distDir, 'assets/illustrations');
  try {
    const illusFiles = await readdir(illusSrcDir);
    const pngFiles = illusFiles.filter(function (f) { return f.endsWith('.png') || f.endsWith('.svg'); });
    if (pngFiles.length > 0) {
      await mkdir(illusDestDir, { recursive: true });
      for (const file of pngFiles) {
        await copyFile(resolve(illusSrcDir, file), resolve(illusDestDir, file));
        console.log('  \u2713 dist/assets/illustrations/' + file);
      }
    }
  } catch {
    console.log('  ~ No illustrations found');
  }

  // 8. Copy fonts
  const fontsSrcDir = resolve(srcDir, 'assets/fonts');
  const fontsDestDir = resolve(distDir, 'assets/fonts');
  try {
    const fontFiles = await readdir(fontsSrcDir);
    const woffFiles = fontFiles.filter(function (f) { return f.endsWith('.woff2') || f.endsWith('.woff'); });
    if (woffFiles.length > 0) {
      await mkdir(fontsDestDir, { recursive: true });
      for (const file of woffFiles) {
        await copyFile(resolve(fontsSrcDir, file), resolve(fontsDestDir, file));
      }
      console.log('  \u2713 dist/assets/fonts (' + woffFiles.length + ' font files)');
    }
  } catch {
    console.log('  ~ No fonts found');
  }

  // 9. Copy brand master assets
  const brandSrcDir = resolve(__dirname, 'assets/brand');
  const brandDestDir = resolve(distDir, 'assets/brand');
  try {
    const brandFiles = await readdir(brandSrcDir);
    const pngFiles = brandFiles.filter(function (f) { return f.endsWith('.png') || f.endsWith('.svg'); });
    if (pngFiles.length > 0) {
      await mkdir(brandDestDir, { recursive: true });
      for (const file of pngFiles) {
        await copyFile(resolve(brandSrcDir, file), resolve(brandDestDir, file));
        console.log('  \u2713 dist/assets/brand/' + file);
      }
    }
  } catch {
    console.log('  ~ No brand files found');
  }
}

// ── Main build / watch ─────────────────────────────────────────────────────

async function main() {
  // Clean previous build
  await rm(distDir, { recursive: true, force: true });
  await mkdir(distDir, { recursive: true });

  const startTime = Date.now();

  // ═════════════════════════════════════════════════════════════════════
  // Build 1: Main entry points (background SW, popup, warning, settings)
  // Format: ESM — required for MV3 module service worker, compatible
  //          with popup/warning/settings HTML module scripts.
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
    // Resolve aliases matching tsconfig paths (for future workspace package usage)
    alias: {
      '@phishguard/browser-shared': resolve(__dirname, '../../packages/browser-shared/src'),
      '@phishguard/ui-shared': resolve(__dirname, '../../packages/ui-shared/src'),
      'wasm-glue': resolve(__dirname, 'wasm/pg_core.js'),
    },
  });

  // ═════════════════════════════════════════════════════════════════════
  // Build 2: Content script
  // Format: IIFE — ensures maximum compatibility when injected into page
  //          context via manifest content_scripts. Avoids ESM scope issues.
  // ═════════════════════════════════════════════════════════════════════
  const contentCtx = await esbuild.context({
    ...sharedOptions,
    entryPoints: [resolve(srcDir, 'content/index.ts')],
    outfile: resolve(distDir, 'content/index.js'),
    format: 'iife',
    globalName: '__PhishtraContent',
    alias: {
      '@phishguard/browser-shared': resolve(__dirname, '../../packages/browser-shared/src'),
    },
  });

  // ── Build or Watch ──────────────────────────────────────────────────

  if (isWatch) {
    console.log('\n\u{1F50D} Phishtra Extension \u2014 Watch mode\n');

    await Promise.all([
      mainCtx.watch(),
      contentCtx.watch(),
    ]);

    // Copy assets once (they don't change during watch)
    await copyStaticAssets();

    console.log('\n\u2705 Watching for changes... (' + (Date.now() - startTime) + 'ms)');
    console.log('   Edit files in src/ to trigger rebuild.\n');

    // Keep process alive
    await new Promise(function () { /* never resolves */ });
  } else {
    console.log('\n\u{1F4E6} Phishtra Extension \u2014 ' + (isDev ? 'Development' : 'Production') + ' build\n');

    const results = await Promise.all([
      mainCtx.rebuild(),
      contentCtx.rebuild(),
    ]);

    // Dispose contexts after single build
    mainCtx.dispose();
    contentCtx.dispose();

    // Validate outputs
    const mainResult = results[0];
    const contentResult = results[1];
    const hasErrors = mainResult.errors.length > 0 || contentResult.errors.length > 0;

    if (hasErrors) {
      console.error('\n\u274C Build failed with errors:');
      for (const err of [...mainResult.errors, ...contentResult.errors]) {
        console.error('   - ' + err.text);
      }
      process.exit(1);
    }

    console.log('  \u2713 dist/background/index.js');
    console.log('  \u2713 dist/popup/index.js');
    console.log('  \u2713 dist/warning/index.js');
    console.log('  \u2713 dist/settings/index.js');
    console.log('  \u2713 dist/onboarding/index.js');
    console.log('  \u2713 dist/content/index.js');

    // Copy static assets
    await copyStaticAssets();

    const elapsed = Date.now() - startTime;
    console.log('\n\u2705 Build complete in ' + elapsed + 'ms\n');

    // ── Obfuscation Phase ──────────────────────────────────────────────
    // Run javascript-obfuscator on all built JS files in dist/.
    // This is a post-build step that obfuscates the output for code protection.
    // The obfuscation script handles reserved names for Chrome APIs and WASM interop.
    // Chrome Web Store Developer Policy bans obfuscated JS.
    // Core binary is already compiled WASM. JS obfuscation is opt-in via ENABLE_OBFUSCATION=true.
    if (!isDev && process.env.ENABLE_OBFUSCATION === 'true') {
      console.log('\n\u{1F510} Starting obfuscation phase...\n');
      const { execSync } = await import('node:child_process');
      try {
        execSync('node scripts/obfuscate.mjs', {
          cwd: __dirname,
          stdio: 'inherit',
        });
        console.log('\n\u2705 Obfuscation complete\n');
      } catch (err) {
        console.error('\n\u274C Obfuscation failed:', err.message);
        process.exit(1);
      }
    } else {
      console.log('\n\u{1F4A1} Store-compliant build — code obfuscation disabled (WASM core binary protected)\n');
    }
  }
}

main().catch(function (err) {
  console.error('\n\u274C Build failed:', err);
  process.exit(1);
});
