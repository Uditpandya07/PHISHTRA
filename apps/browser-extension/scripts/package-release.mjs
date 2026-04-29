#!/usr/bin/env node

/**
 * Package script for PhishGuard Extension.
 *
 * Zips the dist directory into an extension archive and prints the size.
 */

import { execSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const EXTENSION_DIR = resolve(__dirname, '..');
const DIST_DIR = resolve(EXTENSION_DIR, 'dist');
const OUTPUT_ZIP = resolve(EXTENSION_DIR, 'phishguard-extension.zip');

if (!existsSync(DIST_DIR)) {
  console.error('dist/ directory not found. Run npm run build:prod first.');
  process.exit(1);
}

// ── Version Bump from Git Tag ──────────────────────────────────────────────
try {
  const gitTag = execSync('git describe --tags --abbrev=0', { stdio: 'pipe' }).toString().trim();
  if (gitTag && gitTag.startsWith('v')) {
    const version = gitTag.substring(1);
    const manifestPath = resolve(DIST_DIR, 'manifest.json');
    if (existsSync(manifestPath)) {
      const fs = await import('node:fs');
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      if (manifest.version !== version) {
        console.log(`[Release] Bumping manifest version to ${version} (from git tag ${gitTag})`);
        manifest.version = version;
        fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
      }
    }
  }
} catch (e) {
  console.log('[Release] No git tag found or git not available. Using existing manifest version.');
}
// ───────────────────────────────────────────────────────────────────────────

console.log('Packaging extension...');

try {
  // Try using PowerShell Compress-Archive
  execSync(`powershell -NoProfile -Command "Compress-Archive -Path '${DIST_DIR}\\*' -DestinationPath '${OUTPUT_ZIP}' -Force"`, {
    stdio: 'inherit'
  });
} catch (err) {
  // Fallback to zip command if on Linux/Mac
  try {
    execSync(`cd "${DIST_DIR}" && zip -r -9 "${OUTPUT_ZIP}" .`, {
      stdio: 'inherit'
    });
  } catch (err2) {
    console.error('Failed to create zip file. Ensure you have zip or Compress-Archive available.');
    process.exit(1);
  }
}

const stats = statSync(OUTPUT_ZIP);
const sizeMb = (stats.size / (1024 * 1024)).toFixed(2);

console.log(`\n✅ Packaged extension: ${OUTPUT_ZIP}`);
console.log(`📦 Size: ${sizeMb} MB`);

if (stats.size > 2 * 1024 * 1024) {
  console.warn('⚠️ Warning: Package size exceeds 2MB target.');
} else {
  console.log('✅ Package size is under the 2MB target.');
}
