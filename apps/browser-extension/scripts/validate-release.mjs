#!/usr/bin/env node

/**
 * Chrome Web Store release validator.
 *
 * Runs against dist/ after the production build so the packaged artifact is
 * checked for remote extension-page dependencies, stale store copy, and common
 * manifest regressions before a zip is created.
 */

import { readFile, readdir, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve, dirname, extname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const EXTENSION_DIR = resolve(__dirname, '..');
const DIST_DIR = resolve(EXTENSION_DIR, 'dist');
const STORE_DESCRIPTION = resolve(EXTENSION_DIR, 'store-assets', 'description.md');

const errors = [];
const warnings = [];

function fail(message) {
  errors.push(message);
}

function warn(message) {
  warnings.push(message);
}

async function readJson(path) {
  return JSON.parse(await readFile(path, 'utf8'));
}

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    const fullPath = resolve(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...await walk(fullPath));
    } else if (entry.isFile()) {
      files.push(fullPath);
    }
  }

  return files;
}

function hasRemoteReference(text) {
  return /(?:href|src)\s*=\s*["']https?:\/\//i.test(text);
}

async function validateManifest() {
  const manifestPath = resolve(DIST_DIR, 'manifest.json');
  if (!existsSync(manifestPath)) {
    fail('dist/manifest.json is missing. Run the extension build before packaging.');
    return null;
  }

  const manifest = await readJson(manifestPath);

  if (manifest.manifest_version !== 3) {
    fail('manifest_version must be 3 for Chrome Web Store MV3 submission.');
  }

  if (!manifest.name || manifest.name.length > 45) {
    fail('manifest.name is missing or longer than Chrome Web Store display limits.');
  }

  if (!manifest.description || manifest.description.length > 132) {
    fail('manifest.description is missing or longer than Chrome Web Store limits.');
  }

  if (manifest.content_security_policy?.extension_pages?.includes('http:') ||
      manifest.content_security_policy?.extension_pages?.includes('https:')) {
    fail('extension_pages CSP must not allow remote script sources.');
  }

  for (const size of ['16', '32', '48', '128']) {
    const icon = manifest.icons?.[size];
    if (!icon || !existsSync(resolve(DIST_DIR, icon))) {
      fail(`manifest icon ${size} is missing from dist.`);
    }
  }

  if (!manifest.action?.default_popup || !existsSync(resolve(DIST_DIR, manifest.action.default_popup))) {
    fail('action.default_popup is missing or does not exist in dist.');
  }

  if (!manifest.background?.service_worker || !existsSync(resolve(DIST_DIR, manifest.background.service_worker))) {
    fail('background.service_worker is missing or does not exist in dist.');
  }

  if (manifest.permissions?.includes('scripting')) {
    warn('manifest requests scripting; keep it only if runtime injection is required.');
  }

  return manifest;
}

async function validateDistFiles() {
  if (!existsSync(DIST_DIR)) {
    fail('dist/ directory is missing.');
    return;
  }

  const files = await walk(DIST_DIR);
  const sourceMapFiles = files.filter(file => file.endsWith('.map'));
  if (sourceMapFiles.length > 0) {
    fail(`production dist contains source maps: ${sourceMapFiles.map(file => relative(DIST_DIR, file)).join(', ')}`);
  }

  for (const file of files) {
    const ext = extname(file);
    if (!['.html', '.css', '.js', '.json'].includes(ext)) {
      continue;
    }

    const text = await readFile(file, 'utf8');
    if (hasRemoteReference(text)) {
      fail(`remote extension-page reference found in ${relative(DIST_DIR, file)}.`);
    }
  }

  const wasmPath = resolve(DIST_DIR, 'wasm', 'pg_core_bg.wasm');
  if (!existsSync(wasmPath)) {
    warn('dist/wasm/pg_core_bg.wasm is missing; runtime will use degraded/mock scanning if no real WASM is bundled.');
    return;
  }

  const wasmStats = await stat(wasmPath);
  if (wasmStats.size === 0) {
    fail('dist/wasm/pg_core_bg.wasm is empty.');
  }
}

async function validateStoreCopy(manifest) {
  if (!existsSync(STORE_DESCRIPTION)) {
    warn('store-assets/description.md is missing.');
    return;
  }

  const copy = await readFile(STORE_DESCRIPTION, 'utf8');
  const permissions = new Set(manifest?.permissions ?? []);
  const permissionMentions = [...copy.matchAll(/\*\s+\*\*`([^`]+)`\*\*/g)].map(match => match[1]);

  for (const permission of permissionMentions) {
    if (permission === 'host permissions') {
      continue;
    }
    if (!permissions.has(permission)) {
      fail(`store-assets/description.md mentions permission '${permission}' that is not in manifest.json.`);
    }
  }

  if (copy.includes('example.com') || copy.includes('phishguard.example.com')) {
    fail('store-assets/description.md still contains placeholder example.com links.');
  }
}

async function main() {
  console.log('\nPhishGuard Chrome Web Store release validation\n');

  const manifest = await validateManifest();
  await validateDistFiles();
  await validateStoreCopy(manifest);

  for (const message of warnings) {
    console.warn(`WARN: ${message}`);
  }

  if (errors.length > 0) {
    for (const message of errors) {
      console.error(`ERROR: ${message}`);
    }
    process.exit(1);
  }

  console.log('Release validation passed.');
}

main().catch(err => {
  console.error('Release validation failed:', err);
  process.exit(1);
});
