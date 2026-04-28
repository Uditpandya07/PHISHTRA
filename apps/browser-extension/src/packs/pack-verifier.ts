/**
 * Pack signature verification service.
 *
 * S7-T4: Load signed sample packs from extension storage
 *
 * Verifies Ed25519 signatures on signed pack manifests using the
 * Web Crypto API (SubtleCrypto). This matches the Rust `pg-update`
 * verification logic:
 *
 * 1. Reconstruct the canonical JSON bytes of the manifest (excluding
 *    the `signature` field).
 * 2. Decode the hex-encoded Ed25519 signature from the manifest.
 * 3. Import the Ed25519 public key from the bundled hex key.
 * 4. Verify the signature against the canonical bytes.
 * 5. Validate SHA-256 checksums for pack resources.
 * 6. Produce a `VerificationReport` detailing each check.
 *
 * # Security
 *
 * - All verification is local — no network calls.
 * - Uses the Web Crypto API for constant-time Ed25519 verification.
 * - The public key is bundled with the extension binary.
 * - Unverified packs are stored but marked as unverified — they are
 *   never activated or used for scanning.
 *
 * # Privacy
 *
 * - No pack data or verification results leave the browser.
 */

import type {
  SignedManifest,
  VerificationReport,
  VerificationStep,
} from './pack-types';

// ── Constants ──────────────────────────────────────────────────────────────

/** The name of the Ed25519 algorithm in Web Crypto API. */
const ED25519_ALGORITHM = 'Ed25519';

/** Key usages required for Ed25519 verification via SubtleCrypto. */
const KEY_USAGES: KeyUsage[] = ['verify'];

// ── Public API ─────────────────────────────────────────────────────────────

/**
 * Verify a signed pack manifest against the bundled public key.
 *
 * Performs:
 * 1. Signature presence check
 * 2. Signature format check (valid hex, correct length)
 * 3. Public key parsing
 * 4. Canonical serialization of the manifest (without signature field)
 * 5. Ed25519 signature verification
 * 6. SHA-256 checksum format verification for listed resources
 *
 * @param manifest - The signed manifest to verify.
 * @param publicKeyHex - The hex-encoded 32-byte Ed25519 public key.
 * @returns A `VerificationReport` detailing the outcome of each check.
 */
export async function verifyPack(
  manifest: SignedManifest,
  publicKeyHex: string,
): Promise<VerificationReport> {
  const steps: VerificationStep[] = [];

  // ── Step 1: Check signature presence ──────────────────────────────
  const signatureHex = manifest.signature;
  if (!signatureHex) {
    steps.push({
      check: 'signature_present',
      passed: false,
      detail: 'Manifest does not contain a signature field',
    });
    return buildReport(false, steps, manifest);
  }

  steps.push({
    check: 'signature_present',
    passed: true,
  });

  // ── Step 2: Decode hex signature ─────────────────────────────────
  let signatureBytes: Uint8Array;
  try {
    signatureBytes = hexToBytes(signatureHex);
  } catch {
    steps.push({
      check: 'signature_format',
      passed: false,
      detail: 'Signature is not valid hex encoding',
    });
    return buildReport(false, steps, manifest);
  }

  if (signatureBytes.length !== 64) {
    steps.push({
      check: 'signature_format',
      passed: false,
      detail: `Invalid signature length: expected 64 bytes, got ${signatureBytes.length}`,
    });
    return buildReport(false, steps, manifest);
  }

  steps.push({
    check: 'signature_format',
    passed: true,
  });

  // ── Step 3: Import public key ────────────────────────────────────
  let publicKeyBytes: Uint8Array;
  try {
    publicKeyBytes = hexToBytes(publicKeyHex);
  } catch {
    steps.push({
      check: 'public_key_parse',
      passed: false,
      detail: 'Public key is not valid hex encoding',
    });
    return buildReport(false, steps, manifest);
  }

  if (publicKeyBytes.length !== 32) {
    steps.push({
      check: 'public_key_parse',
      passed: false,
      detail: `Invalid public key length: expected 32 bytes, got ${publicKeyBytes.length}`,
    });
    return buildReport(false, steps, manifest);
  }

  let cryptoKey: CryptoKey;
  try {
    const keyBuffer = publicKeyBytes.buffer as ArrayBuffer;
    cryptoKey = await crypto.subtle.importKey(
      'raw',
      keyBuffer,
      { name: ED25519_ALGORITHM },
      false,
      KEY_USAGES,
    );
  } catch (err) {
    steps.push({
      check: 'public_key_parse',
      passed: false,
      detail: `Failed to import Ed25519 public key: ${err instanceof Error ? err.message : String(err)}`,
    });
    return buildReport(false, steps, manifest);
  }

  steps.push({
    check: 'public_key_parse',
    passed: true,
  });

  // ── Step 4: Generate canonical manifest bytes ────────────────────
  let canonicalBytes: Uint8Array;
  try {
    canonicalBytes = canonicalManifestBytes(manifest);
  } catch (err) {
    steps.push({
      check: 'canonical_serialization',
      passed: false,
      detail: `Failed to serialise canonical manifest: ${err instanceof Error ? err.message : String(err)}`,
    });
    return buildReport(false, steps, manifest);
  }

  steps.push({
    check: 'canonical_serialization',
    passed: true,
  });

  // ── Step 5: Verify the signature ─────────────────────────────────
  try {
    const sigBuf = signatureBytes.buffer as ArrayBuffer;
    const canBuf = canonicalBytes.buffer as ArrayBuffer;
    const isValid = await crypto.subtle.verify(
      { name: ED25519_ALGORITHM },
      cryptoKey,
      sigBuf,
      canBuf,
    );

    if (isValid) {
      steps.push({
        check: 'signature_verify',
        passed: true,
        detail: 'Ed25519 signature is valid',
      });
    } else {
      steps.push({
        check: 'signature_verify',
        passed: false,
        detail: 'Signature verification failed — data may be tampered',
      });
      return buildReport(false, steps, manifest);
    }
  } catch (err) {
    steps.push({
      check: 'signature_verify',
      passed: false,
      detail: `Signature verification error: ${err instanceof Error ? err.message : String(err)}`,
    });
    return buildReport(false, steps, manifest);
  }

  // ── Step 6: Verify checksums ─────────────────────────────────────
  if (!manifest.checksums || manifest.checksums.length === 0) {
    steps.push({
      check: 'checksum_verification',
      passed: true,
      detail: 'No resources to checksum',
    });
  } else {
    let allChecksumsValid = true;
    for (const checksum of manifest.checksums) {
      if (!checksum.sha256 || checksum.sha256.length !== 64) {
        allChecksumsValid = false;
        steps.push({
          check: `checksum:${checksum.path}`,
          passed: false,
          detail: `Invalid checksum format for '${checksum.path}'`,
        });
      } else {
        steps.push({
          check: `checksum:${checksum.path}`,
          passed: true,
          detail: `Resource '${checksum.path}' SHA-256 checksum present`,
        });
      }
    }

    if (allChecksumsValid) {
      steps.push({
        check: 'checksum_verification',
        passed: true,
      });
    } else {
      steps.push({
        check: 'checksum_verification',
        passed: false,
        detail: 'One or more resource checksums are invalid',
      });
      return buildReport(false, steps, manifest);
    }
  }

  return buildReport(true, steps, manifest);
}

/**
 * Convenience wrapper that returns `true` if the pack signature is valid.
 *
 * @param manifest - The signed manifest to verify.
 * @param publicKeyHex - The hex-encoded Ed25519 public key.
 * @returns `true` if all checks pass.
 */
export async function verifyPackSignature(
  manifest: SignedManifest,
  publicKeyHex: string,
): Promise<boolean> {
  const report = await verifyPack(manifest, publicKeyHex);
  return report.verified;
}

/**
 * Build a VerificationReport from steps and manifest metadata.
 */
function buildReport(
  verified: boolean,
  steps: VerificationStep[],
  manifest: SignedManifest,
): VerificationReport {
  return {
    verified,
    pack_type: manifest.pack_type,
    steps,
  };
}

// ── Internal Helpers ──────────────────────────────────────────────────────

/**
 * Generate the canonical JSON bytes of a manifest, excluding the `signature`
 * field. This MUST match the Rust `SignedManifest::canonical_bytes()` output.
 *
 * The canonical form is produced by serialising the manifest fields in a
 * fixed order with no `signature` field, using strict JSON serialization.
 */
function canonicalManifestBytes(manifest: SignedManifest): Uint8Array {
  const canonical: Record<string, unknown> = {
    manifest_version: manifest.manifest_version,
    pack_type: manifest.pack_type,
    author: manifest.author,
    created_at: manifest.created_at,
    compatibility: manifest.compatibility,
    min_core_version: manifest.min_core_version,
    checksums: manifest.checksums,
  };

  // Only include optional fields if they are present
  if (manifest.signing_key_id !== undefined && manifest.signing_key_id !== null) {
    canonical.signing_key_id = manifest.signing_key_id;
  }

  if (manifest.provenance !== undefined && manifest.provenance !== null) {
    canonical.provenance = manifest.provenance;
  }

  // Serialize to JSON bytes — use JSON.stringify with no whitespace
  // for deterministic output matching serde_json::to_vec().
  const jsonStr = JSON.stringify(canonical);

  return new TextEncoder().encode(jsonStr);
}

/**
 * Convert a hex string to a Uint8Array.
 * Throws if the input is not valid hex.
 */
function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();

  if (!/^[0-9a-fA-F]+$/.test(clean)) {
    throw new Error(`Invalid hex string: '${clean.substring(0, 16)}...'`);
  }

  if (clean.length % 2 !== 0) {
    throw new Error('Hex string must have an even number of characters');
  }

  const bytes = new Uint8Array(clean.length / 2);
  for (let i = 0; i < clean.length; i += 2) {
    bytes[i / 2] = parseInt(clean.substring(i, i + 2), 16);
  }

  return bytes;
}
