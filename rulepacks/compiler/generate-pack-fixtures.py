#!/usr/bin/env python3
"""
generate-pack-fixtures.py — Generate signed pack fixture files for S5-T10.

Produces:
- test-fixtures/packs/valid/sample-rules.signed.pack (one valid signed pack)
- test-fixtures/packs/invalid/corrupted-bitflipped.pack
- test-fixtures/packs/invalid/wrong-signature.pack
- test-fixtures/packs/invalid/expired-timestamp.pack
- test-fixtures/packs/invalid/incompatible-version.pack
- test-fixtures/packs/invalid/truncated.pack
- test-fixtures/packs/invalid/empty.pack
- test-fixtures/packs/invalid/corrupted-missing-fields.pack

Also generates manifest schema validation test fixtures:
- test-fixtures/packs/invalid/missing-required-fields.pack
- test-fixtures/packs/invalid/invalid-pack-type.pack
- test-fixtures/packs/invalid/invalid-checksum-format.pack
"""

import json
import os
import struct
import sys
from datetime import datetime, timezone

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from cryptography.exceptions import InvalidSignature

# ─── Deterministic JSON Serialization ────────────────────────────────
# This matches the Rust serde_json canonical output for the CanonicalManifest struct.
# Field order matches the struct definition in manifest.rs.

def canonical_json(manifest: dict) -> bytes:
    """Serialize manifest fields in the exact order expected by pg-update verification."""
    # Build a list of (key, value) in the exact order expected by CanonicalManifest
    ordered = [
        ("manifest_version", manifest["manifest_version"]),
        ("pack_type", manifest["pack_type"]),
        ("author", manifest["author"]),
        ("created_at", manifest["created_at"]),
        ("compatibility", manifest["compatibility"]),
        ("min_core_version", manifest["min_core_version"]),
        ("checksums", manifest["checksums"]),
    ]
    # signing_key_id and provenance are optional - include if present
    if "signing_key_id" in manifest and manifest["signing_key_id"] is not None:
        ordered.append(("signing_key_id", manifest["signing_key_id"]))
    else:
        ordered.append(("signing_key_id", None))
    if "provenance" in manifest and manifest["provenance"] is not None:
        ordered.append(("provenance", manifest["provenance"]))
    else:
        ordered.append(("provenance", None))

    # Build JSON string manually for deterministic ordering
    parts = []
    parts.append("{")
    for i, (key, value) in enumerate(ordered):
        if i > 0:
            parts.append(",")
        parts.append(f'"{key}":{json.dumps(value, ensure_ascii=False, separators=(",",":"))}')
    parts.append("}")
    return "".join(parts).encode("utf-8")


def sign_manifest(manifest: dict, private_key: Ed25519PrivateKey) -> str:
    """Sign canonical manifest bytes and return hex-encoded signature."""
    canonical = canonical_json(manifest)
    signature = private_key.sign(canonical)
    return signature.hex()


def make_manifest(
    pack_type: str = "rule",
    author: str = "PhishGuard Engineering",
    created_at: str = None,
    min_app_version: str = "1.0.0",
    max_app_version: str = None,
    min_core_version: str = "1.0.0",
    checksums: list = None,
    manifest_version: str = "1.0.0",
    signing_key_id: str = None,
    provenance: dict = None,
) -> dict:
    """Build a SignedManifest-compatible dictionary."""
    if created_at is None:
        created_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    if checksums is None:
        checksums = [
            {
                "path": "rules.json",
                "sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
            }
        ]
    compat = {
        "min_app_version": min_app_version,
        "min_core_version": min_core_version,
    }
    if max_app_version is not None:
        compat["max_app_version"] = max_app_version
    else:
        compat["max_app_version"] = None

    manifest = {
        "manifest_version": manifest_version,
        "pack_type": pack_type,
        "author": author,
        "created_at": created_at,
        "compatibility": compat,
        "min_core_version": min_core_version,
        "checksums": checksums,
        "signature": None,
        "signing_key_id": signing_key_id,
        "provenance": provenance,
    }
    return manifest


def serialize_pack(manifest: dict) -> bytes:
    """Serialize a pack to JSON bytes for the pack file."""
    return json.dumps(manifest, ensure_ascii=False, separators=(",", ":")).encode("utf-8")


# ─── Fixture Generation ──────────────────────────────────────────────

def generate_all_fixtures(output_dir: str):
    """Generate all signed pack fixture files."""
    # Generate a key pair for the "valid" pack
    valid_private_key = Ed25519PrivateKey.generate()
    valid_public_key_hex = valid_private_key.public_key().public_bytes_raw().hex()
    # Generate a second key for wrong-signature tests
    wrong_private_key = Ed25519PrivateKey.generate()

    # Provenance fields for the valid pack
    provenance = {
        "source_repo": "https://github.com/phishguard/phishguard-ai",
        "build_commit": "abc123def456",
        "reviewer": "security-team@phishguard.app"
    }

    checksums = [
        {"path": "rules.json", "sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"},
        {"path": "brands.json", "sha256": "a7ffc6f8bf1ed76651c14756a061d662f580ff4de43b49fa82d80a4b80f8434a"}
    ]

    # ── 1. Valid signed pack ──────────────────────────────────────────
    manifest_valid = make_manifest(
        pack_type="rule",
        author="PhishGuard Engineering",
        min_app_version="1.0.0",
        min_core_version="1.0.0",
        checksums=checksums,
        signing_key_id="dev-key-2026-04",
        provenance=provenance,
    )
    sig = sign_manifest(manifest_valid, valid_private_key)
    manifest_valid["signature"] = sig
    pack_valid_bytes = serialize_pack(manifest_valid)
    valid_path = os.path.join(output_dir, "valid", "sample-rules.signed.pack")
    os.makedirs(os.path.dirname(valid_path), exist_ok=True)
    with open(valid_path, "wb") as f:
        f.write(pack_valid_bytes)
    print(f"[OK] Valid signed pack: {valid_path}")
    print(f"     Public key (hex, 64 chars): {valid_public_key_hex}")

    # Also write the public key alongside the pack for test reference
    pubkey_path = os.path.join(output_dir, "valid", "sample-rules.pubkey.txt")
    with open(pubkey_path, "w") as f:
        f.write(valid_public_key_hex + "\n")
    print(f"[OK] Public key reference: {pubkey_path}")

    invalid_dir = os.path.join(output_dir, "invalid")
    os.makedirs(invalid_dir, exist_ok=True)

    # ── 2. Corrupted: bit-flipped bytes ──────────────────────────────
    manifest_corrupt = make_manifest(
        pack_type="rule",
        author="PhishGuard Engineering",
        min_app_version="1.0.0",
        min_core_version="1.0.0",
        checksums=checksums,
    )
    sig_c = sign_manifest(manifest_corrupt, valid_private_key)
    manifest_corrupt["signature"] = sig_c
    pack_bytes = serialize_pack(manifest_corrupt)
    # Bit-flip the first byte after "author" field
    corrupted = bytearray(pack_bytes)
    # Flip 3 random bytes
    for pos in [42, 128, 256]:
        if pos < len(corrupted):
            corrupted[pos] ^= 0x01  # Single bit flip
    corrupted_path = os.path.join(invalid_dir, "corrupted-bitflipped.pack")
    with open(corrupted_path, "wb") as f:
        f.write(corrupted)
    print(f"[OK] Corrupted (bit-flipped): {corrupted_path}")

    # ── 3. Wrong signature (signed with different key) ────────────────
    manifest_wrong = make_manifest(
        pack_type="rule",
        author="PhishGuard Engineering",
        min_app_version="1.0.0",
        min_core_version="1.0.0",
        checksums=checksums,
    )
    sig_wrong = sign_manifest(manifest_wrong, wrong_private_key)
    manifest_wrong["signature"] = sig_wrong
    wrong_path = os.path.join(invalid_dir, "wrong-signature.pack")
    with open(wrong_path, "wb") as f:
        f.write(serialize_pack(manifest_wrong))
    print(f"[OK] Wrong signature: {wrong_path}")

    # ── 4. Expired timestamp ─────────────────────────────────────────
    # Set created_at to a date in the past
    manifest_expired = make_manifest(
        pack_type="rule",
        author="PhishGuard Engineering",
        created_at="2023-01-15T00:00:00Z",  # More than 3 years ago
        min_app_version="0.5.0",
        min_core_version="0.5.0",
        checksums=[{"path": "rules.json", "sha256": "1111111111111111111111111111111111111111111111111111111111111111"}],
    )
    sig_exp = sign_manifest(manifest_expired, valid_private_key)
    manifest_expired["signature"] = sig_exp
    expired_path = os.path.join(invalid_dir, "expired-timestamp.pack")
    with open(expired_path, "wb") as f:
        f.write(serialize_pack(manifest_expired))
    print(f"[OK] Expired timestamp: {expired_path}")

    # ── 5. Incompatible version ──────────────────────────────────────
    # min_core_version is higher than current engine
    manifest_incompat = make_manifest(
        pack_type="rule",
        author="PhishGuard Engineering",
        min_app_version="99.0.0",  # Requires app version 99
        min_core_version="99.0.0",  # Requires core version 99
        checksums=[{"path": "rules.json", "sha256": "2222222222222222222222222222222222222222222222222222222222222222"}],
    )
    sig_inc = sign_manifest(manifest_incompat, valid_private_key)
    manifest_incompat["signature"] = sig_inc
    incompat_path = os.path.join(invalid_dir, "incompatible-version.pack")
    with open(incompat_path, "wb") as f:
        f.write(serialize_pack(manifest_incompat))
    print(f"[OK] Incompatible version: {incompat_path}")

    # ── 6. Truncated pack (cut off last 64 bytes) ─────────────────────
    manifest_trunc = make_manifest(
        pack_type="rule",
        author="PhishGuard",
        min_app_version="1.0.0",
        min_core_version="1.0.0",
        checksums=[{"path": "rules.json", "sha256": "3333333333333333333333333333333333333333333333333333333333333333"}],
    )
    sig_tr = sign_manifest(manifest_trunc, valid_private_key)
    manifest_trunc["signature"] = sig_tr
    trunc_full = serialize_pack(manifest_trunc)
    trunc_path = os.path.join(invalid_dir, "truncated.pack")
    with open(trunc_path, "wb") as f:
        f.write(trunc_full[:max(len(trunc_full) - 64, 10)])
    print(f"[OK] Truncated pack: {trunc_path}")

    # ── 7. Empty pack ────────────────────────────────────────────────
    empty_path = os.path.join(invalid_dir, "empty.pack")
    with open(empty_path, "wb") as f:
        f.write(b"")
    print(f"[OK] Empty pack: {empty_path}")

    # ── 8. Missing required fields ────────────────────────────────────
    manifest_missing = {
        "pack_type": "rule",
        "author": "Attacker",
        # Missing: manifest_version, created_at, compatibility, min_core_version, checksums
        "signature": "a" * 128,
    }
    missing_path = os.path.join(invalid_dir, "missing-required-fields.pack")
    with open(missing_path, "wb") as f:
        # Serialize with extra whitespace for realism
        f.write(json.dumps(manifest_missing, indent=2).encode("utf-8"))
    print(f"[OK] Missing required fields: {missing_path}")

    # ── 9. Invalid pack type ─────────────────────────────────────────
    manifest_badtype = make_manifest(
        pack_type="invalid_type",
        author="PhishGuard",
        min_app_version="1.0.0",
        min_core_version="1.0.0",
        checksums=[{"path": "rules.json", "sha256": "4444444444444444444444444444444444444444444444444444444444444444"}],
    )
    sig_bad = sign_manifest(manifest_badtype, valid_private_key)
    manifest_badtype["signature"] = sig_bad
    badtype_path = os.path.join(invalid_dir, "invalid-pack-type.pack")
    with open(badtype_path, "wb") as f:
        f.write(serialize_pack(manifest_badtype))
    print(f"[OK] Invalid pack type: {badtype_path}")

    # ── 10. Invalid checksum format ──────────────────────────────────
    manifest_badchk = make_manifest(
        pack_type="rule",
        author="PhishGuard",
        min_app_version="1.0.0",
        min_core_version="1.0.0",
        checksums=[
            {"path": "rules.json", "sha256": "not-a-hex-string"}  # Invalid SHA-256 hex
        ],
    )
    sig_bch = sign_manifest(manifest_badchk, valid_private_key)
    manifest_badchk["signature"] = sig_bch
    badchk_path = os.path.join(invalid_dir, "invalid-checksum-format.pack")
    with open(badchk_path, "wb") as f:
        f.write(serialize_pack(manifest_badchk))
    print(f"[OK] Invalid checksum format: {badchk_path}")

    # ── 11. Corrupted missing fields (signature present but canonical fields altered) ──
    manifest_corrupt_fields = make_manifest(
        pack_type="rule",
        author="PhishGuard Engineering",
        min_app_version="1.0.0",
        min_core_version="1.0.0",
        checksums=[{"path": "rules.json", "sha256": "5555555555555555555555555555555555555555555555555555555555555555"}],
    )
    sig_cf = sign_manifest(manifest_corrupt_fields, valid_private_key)
    manifest_corrupt_fields["signature"] = sig_cf
    # After signing, tamper with a canonical field
    manifest_corrupt_fields["author"] = "Tampered Attacker"
    corrupt_fields_path = os.path.join(invalid_dir, "corrupted-missing-fields.pack")
    with open(corrupt_fields_path, "wb") as f:
        f.write(serialize_pack(manifest_corrupt_fields))
    print(f"[OK] Corrupted fields (post-sign tamper): {corrupt_fields_path}")

    print("\n=== All fixtures generated successfully ===")
    return valid_public_key_hex


if __name__ == "__main__":
    # Output directory is relative to repo root
    script_dir = os.path.dirname(os.path.abspath(__file__))
    # Navigate up to repo root: rulepacks/compiler/ -> repo root
    repo_root = os.path.abspath(os.path.join(script_dir, "..", ".."))
    output_dir = os.path.join(repo_root, "test-fixtures", "packs")
    
    print(f"Generating pack fixtures in: {output_dir}")
    print(f"Repo root: {repo_root}")
    print()
    
    generate_all_fixtures(output_dir)
