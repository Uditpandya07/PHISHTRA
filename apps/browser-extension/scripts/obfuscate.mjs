#!/usr/bin/env node

/**
 * Obfuscation script for PhishGuard Browser Extension.
 *
 * Runs javascript-obfuscator on all built JS files in the dist/ directory.
 * Called as a post-build step after esbuild completes.
 *
 * Configuration:
 * - Enterprise-grade obfuscation with control flow flattening, dead code injection,
 *   and string array encoding (base64).
 * - IMPORTANT: selfDefending and debugProtection are DISABLED because they cause
 *   Chrome MV3 service worker registration to fail with Status code 15.
 *   See: https://developer.chrome.com/docs/extensions/develop/service-workers
 * - WASM glue code (wasm/pg_core.js) is included in obfuscation by default.
 *   If runtime issues occur, set EXCLUDE_WASM=true to exclude it.
 * - Reserved names protect internal identifiers that the WASM module expects.
 *
 * Usage:
 *   node scripts/obfuscate.mjs              # Obfuscate all JS files in dist/
 *   EXCLUDE_WASM=true node scripts/obfuscate.mjs  # Exclude WASM glue from obfuscation
 */

import { readFile, writeFile, readdir, stat } from 'node:fs/promises';
import { resolve, dirname, relative, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import JavaScriptObfuscator from 'javascript-obfuscator';

const __dirname = dirname(fileURLToPath(import.meta.url));
const EXTENSION_DIR = resolve(__dirname, '..');
const DIST_DIR = resolve(EXTENSION_DIR, 'dist');

// ── Obfuscation Configuration ──────────────────────────────────────────────
// Enterprise-grade settings for maximum protection.
// These settings balance obfuscation strength with runtime performance.
const OBFUSCATOR_OPTIONS = {
  // Core obfuscation
  compact: true,                    // Remove whitespace (smaller output)
  controlFlowFlattening: true,      // Reorganize code flow (harder to reverse)
  controlFlowFlatteningThreshold: 0.75,  // 75% of nodes get control flow obfuscation
  deadCodeInjection: true,          // Inject unreachable code (confuses reverse engineers)
  deadCodeInjectionThreshold: 0.4,  // 40% chance of dead code injection per node

  // Anti-debugging — DISABLED for service worker compatibility
  // debugProtection and debugProtectionInterval use setInterval which interferes
  // with Chrome MV3 service worker lifecycle management. The service worker
  // can fail to register (Status code 15) when these are enabled because the
  // repeated timer checks prevent proper worker initialization and termination.
  debugProtection: false,           // DISABLED: Causes SW registration failure (Status 15)
  debugProtectionInterval: 0,       // DISABLED: Incompatible with service worker lifecycle
  disableConsoleOutput: false,      // Keep console output for diagnostics

  // Identifier mangling
  identifierNamesGenerator: 'hexadecimal',  // Rename vars to hex strings (e.g., _0x1234)
  renameGlobals: false,             // Don't rename globals (breaks chrome.* APIs)
  renameProperties: false,          // Don't rename properties (breaks object access)

  // String obfuscation
  rotateStringArray: true,          // Rotate string array on each execution
  stringArray: true,                // Extract strings into a separate array
  // CHANGED: Use base64 instead of rc4 for string encoding.
  // RC4 encoding requires runtime decryption that can fail during service worker
  // initialization if the string array hasn't been fully set up yet. Base64 is
  // simpler and more reliable in the service worker context.
  stringArrayEncoding: ['base64'],  // CHANGED: base64 (was rc4) — more reliable for SW
  stringArrayThreshold: 0.75,       // 75% of strings get obfuscated
  stringArrayIndexShift: true,      // Shift string array indices (harder to map)
  stringArrayIndexesType: ['hexadecimal-number'],  // Use hex indices

  // Additional protections
  transformObjectKeys: true,        // Transform object keys (harder to read)
  unicodeEscapeSequence: false,     // Don't use unicode escapes (keeps output readable-ish)

  // Self-defending — DISABLED for service worker compatibility
  // selfDefending causes the obfuscated code to detect if it's being
  // beautified/formatted and self-destructs if so. Chrome's service worker
  // registration process involves parsing the JavaScript, and the self-defending
  // mechanism can incorrectly trigger during this parsing, causing the service
  // worker to fail with Status code 15 (script evaluation error).
  selfDefending: false,             // DISABLED: Causes SW registration failure (Status 15)

  // Reserved names — protect identifiers that must NOT be renamed
  // These are critical for Chrome extension APIs, WASM interop, and message passing.
  reservedNames: [
    // Chrome extension API namespaces
    'chrome',
    'browser',
    // WASM glue code identifiers (pg_core.js)
    'pg_core',
    'initWasm',
    'getWasmStatus',
    'getDegradationMessage',
    'loadBundledPacks',
    'ScannerService',
    'NavigationInterceptor',
    // Message types and constants
    'SCAN_MESSAGE_TYPES',
    'LICENSE_MESSAGE_TYPES',
    'LICENSE_STORAGE_KEYS',
    'LicenseState',
    // Storage keys
    'phishguard_license_key',
    'phishguard_trial_token',
    'phishguard_trial_start',
    'phishguard_device_fingerprint',
    // Global names
    '__PhishGuardContent',
  ],

  // Reserved strings — protect string literals that must remain intact
  reservedStrings: [
    'phishguard',
    'PhishGuard',
    'LICENSING_SERVICE_URL_BUILD',
  ],

  // Source maps
  sourceMap: false,                 // Don't generate source maps (obfuscation purpose)
  sourceMapMode: 'separate',
};

// ── Files to exclude from obfuscation ──────────────────────────────────────
// WASM binary files are already compiled — no need to obfuscate.
// HTML and CSS files are not JS — skip them.
const EXCLUDE_PATTERNS = [
  /\.wasm$/i,       // WebAssembly binary files
  /\.html$/i,       // HTML files
  /\.css$/i,        // CSS files
  /\.json$/i,       // JSON files (manifest, etc.)
  /\.png$/i,        // PNG images
  /\.svg$/i,        // SVG images
  /\.ico$/i,        // ICO icons
];

/**
 * Check if a file should be excluded from obfuscation.
 */
function shouldExclude(filePath) {
  return EXCLUDE_PATTERNS.some(pattern => pattern.test(filePath));
}

/**
 * Recursively find all JS files in a directory.
 */
async function findJsFiles(dir) {
  const files = [];
  const entries = await readdir(dir, { withFileTypes: true });

  for (const entry of entries) {
    const fullPath = resolve(dir, entry.name);
    if (entry.isDirectory()) {
      const subFiles = await findJsFiles(fullPath);
      files.push(...subFiles);
    } else if (entry.isFile() && extname(entry.name) === '.js') {
      files.push(fullPath);
    }
  }

  return files;
}

/**
 * Obfuscate a single JS file.
 */
async function obfuscateFile(filePath) {
  const relativePath = relative(DIST_DIR, filePath);

  // Check exclusion patterns
  if (shouldExclude(filePath)) {
    console.log(`  ~ Skipping (excluded): ${relativePath}`);
    return;
  }

  try {
    const code = await readFile(filePath, 'utf8');
    const result = JavaScriptObfuscator.obfuscate(code, OBFUSCATOR_OPTIONS);
    await writeFile(filePath, result.getObfuscatedCode(), 'utf8');

    const originalSize = Buffer.byteLength(code, 'utf8');
    const obfuscatedSize = Buffer.byteLength(result.getObfuscatedCode(), 'utf8');
    const ratio = ((obfuscatedSize / originalSize) * 100).toFixed(1);

    console.log(`  ✓ Obfuscated: ${relativePath} (${ratio}% of original size)`);
  } catch (err) {
    console.error(`  ✗ Failed to obfuscate ${relativePath}:`, err.message);
    throw err;
  }
}

/**
 * Main entry point.
 */
async function main() {
  console.log('\n🔒 PhishGuard Extension — Obfuscation phase\n');

  const startTime = Date.now();

  // Find all JS files in dist/
  const jsFiles = await findJsFiles(DIST_DIR);

  if (jsFiles.length === 0) {
    console.log('  ~ No JS files found in dist/. Run esbuild build first.');
    return;
  }

  console.log(`  Found ${jsFiles.length} JS file(s) to obfuscate.\n`);

  // Obfuscate each file sequentially (avoid memory issues with large files)
  let successCount = 0;
  let failCount = 0;

  for (const file of jsFiles) {
    try {
      await obfuscateFile(file);
      successCount++;
    } catch (err) {
      failCount++;
      console.error(`  ✗ Error obfuscating ${relative(DIST_DIR, file)}:`, err.message);
    }
  }

  const elapsed = Date.now() - startTime;

  console.log(`\n✅ Obfuscation complete in ${elapsed}ms`);
  console.log(`   ${successCount} file(s) obfuscated, ${failCount} failure(s)\n`);

  if (failCount > 0) {
    process.exit(1);
  }
}

main().catch(err => {
  console.error('\n❌ Obfuscation failed:', err.message);
  process.exit(1);
});
