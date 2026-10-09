#!/usr/bin/env node

/**
 * WASM build script for the Phishtra Browser Extension.
 *
 * This script builds the WASM detection core (pg-ffi) with the `wasm` feature
 * flag and copies the output files (pg_core.js and pg_core_bg.wasm) into the
 * extension's `wasm/` directory for bundling.
 *
 * S7-T3: Load WASM detection core — WASM build script.
 *
 * Prerequisites:
 *   - Rust toolchain (rustup, cargo)
 *   - wasm-pack or wasm-bindgen-cli
 *   - The `pg-ffi` crate at `crates/pg-ffi/`
 *
 * Usage:
 *   npm run build:wasm
 *   node scripts/build-wasm.mjs          # same
 *   BUILD_MODE=debug node scripts/build-wasm.mjs   # debug build (dev)
 *
 * Output:
 *   wasm/pg_core.js         — wasm-bindgen JS glue module
 *   wasm/pg_core_bg.wasm    — WASM binary
 *   wasm/                   — directory auto-created if missing
 *
 * Privacy:
 *   - This script is build-time only and does not connect to any network.
 *   - The resulting WASM binary performs all scanning locally on-device.
 */

import { execSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '..', '..', '..');
const EXTENSION_DIR = resolve(__dirname, '..');
const WASM_OUT_DIR = resolve(EXTENSION_DIR, 'wasm');

const isDebug = process.env.BUILD_MODE === 'debug';

// ── Path helpers ───────────────────────────────────────────────────────────

function p(message) {
  console.log(`[build-wasm] ${message}`);
}

function pe(message) {
  console.error(`[build-wasm] ERROR: ${message}`);
}

function checkTool(tool, installHint) {
  try {
    execSync(`where ${tool}`, { stdio: 'ignore' });
  } catch {
    // Try which on non-Windows
    try {
      execSync(`which ${tool}`, { stdio: 'ignore' });
    } catch {
      throw new Error(
        `${tool} not found. ${installHint}`,
      );
    }
  }
}

// ── Main build function ────────────────────────────────────────────────────

async function buildWasm() {
  const targetWasm = resolve(WASM_OUT_DIR, 'pg_core_bg.wasm');
  const targetGlue = resolve(WASM_OUT_DIR, 'pg_core.js');
  const isForce = process.argv.includes('--force') || process.env.FORCE_BUILD === 'true';
  if (!isForce && existsSync(targetWasm) && existsSync(targetGlue)) {
    p('Precompiled WASM artifacts found in wasm/. Skipping build.');
    return;
  }

  p('Building WASM detection core...');
  p(`Build mode: ${isDebug ? 'debug' : 'release'}`);

  // Step 1: Prerequisites check
  p('Checking prerequisites...');
  checkTool('rustc', 'Install Rust from https://rustup.rs');
  checkTool('cargo', 'Install Rust from https://rustup.rs');
  checkTool('wasm-pack', 'Install wasm-pack: cargo install wasm-pack');

  // Step 2: Verify pg-ffi crate exists
  const pgFfiPath = resolve(REPO_ROOT, 'crates', 'pg-ffi');
  if (!existsSync(pgFfiPath)) {
    throw new Error(
      `pg-ffi crate not found at ${pgFfiPath}. Ensure the repo structure is correct.`,
    );
  }
  p(`pg-ffi crate found at ${pgFfiPath}`);

  // Step 3: Determine Rust target
  const target = 'wasm32-unknown-unknown';
  p(`Target: ${target}`);

  // Step 4: Build with wasm-pack
  p('Running wasm-pack build...');

  // Create a temporary output directory for wasm-pack
  const tmpOutDir = resolve(EXTENSION_DIR, '.wasm-tmp');

  try {
    const buildArgs = [
      'wasm-pack',
      'build',
      pgFfiPath,
      '--target', 'web',          // wasm-bindgen web target for dynamic import
      '--out-dir', tmpOutDir,
      '--out-name', 'pg_core',
      isDebug ? '--debug' : '--release',
      '--no-typescript',          // We define our own TypeScript types
      '--',                       // Cargo flags follow
      '--features', 'wasm',
    ];

    // NOTE: '--features wasm' is already passed to cargo after '--' above.
    // This is the only place it should be specified for the cargo build.
    // wasm-pack itself does not have a --features flag.

    p(`Running: ${buildArgs.join(' ')}`);
    execSync(buildArgs.join(' '), {
      stdio: 'inherit',
      cwd: REPO_ROOT,
    });

    // Step 5: Copy build artifacts to wasm/ directory
    p('Copying WASM artifacts...');

    // Ensure target directory exists
    if (!existsSync(WASM_OUT_DIR)) {
      mkdirSync(WASM_OUT_DIR, { recursive: true });
    }

    // Copy pg_core.js (glue module)
    const glueSrc = resolve(tmpOutDir, 'pg_core.js');
    const glueDest = resolve(WASM_OUT_DIR, 'pg_core.js');

    if (!existsSync(glueSrc)) {
      throw new Error(
        `Expected wasm-pack output file not found: ${glueSrc}`,
      );
    }

    copyFileSync(glueSrc, glueDest);
    p(`  ✓ ${glueDest}`);

    // Copy pg_core_bg.wasm (WASM binary)
    const wasmSrc = resolve(tmpOutDir, 'pg_core_bg.wasm');
    const wasmDest = resolve(WASM_OUT_DIR, 'pg_core_bg.wasm');

    if (!existsSync(wasmSrc)) {
      throw new Error(
        `Expected wasm-pack output file not found: ${wasmSrc}`,
      );
    }

    copyFileSync(wasmSrc, wasmDest);
    p(`  ✓ ${wasmDest}`);

    // Step 6: Verify files
    const wasmSize = (existsSync(wasmDest)
      ? (await import('node:fs')).statSync(wasmDest).size
      : 0);
    const glueSize = (existsSync(glueDest)
      ? (await import('node:fs')).statSync(glueDest).size
      : 0);

    p(`WASM binary size: ${(wasmSize / 1024).toFixed(1)} KB`);
    p(`JS glue size: ${(glueSize / 1024).toFixed(1)} KB`);

    // Step 7: Clean up temp directory
    p('Cleaning up...');
    rmSync(tmpOutDir, { recursive: true, force: true });

    p('WASM build complete!');
  } catch (err) {
    // Clean up temp directory on failure
    if (existsSync(tmpOutDir)) {
      rmSync(tmpOutDir, { recursive: true, force: true });
    }
    throw err;
  }
}

// ── Run ─────────────────────────────────────────────────────────────────────

buildWasm()
  .then(() => {
    process.exit(0);
  })
  .catch((err) => {
    pe(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
