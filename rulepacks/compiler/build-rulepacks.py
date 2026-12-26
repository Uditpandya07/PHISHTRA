#!/usr/bin/env python3
"""
build-rulepacks.py — Phishtra Production Rulepack Compiler

Compiles rule definition JSON files into cryptographically signed .pack binaries
using Ed25519 signatures and deterministic canonical JSON manifest serialization.

The signing key comes from PHISHTRA_SIGNING_KEY_HEX; see README.md in this folder.
"""

import argparse
import hashlib
import json
import os
import sys
from datetime import datetime, timezone
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

# Public, because it is in this file: a pack signed with it proves nothing about who made it.
DEV_KEY_SEED = b"phishtra-deterministic-key-seed!"

def canonical_json(manifest: dict) -> bytes:
    ordered = [
        ("manifest_version", manifest["manifest_version"]),
        ("pack_type", manifest["pack_type"]),
        ("author", manifest["author"]),
        ("created_at", manifest["created_at"]),
        ("compatibility", manifest["compatibility"]),
        ("min_core_version", manifest["min_core_version"]),
        ("checksums", manifest["checksums"]),
    ]
    if "signing_key_id" in manifest and manifest["signing_key_id"] is not None:
        ordered.append(("signing_key_id", manifest["signing_key_id"]))
    else:
        ordered.append(("signing_key_id", None))
    if "provenance" in manifest and manifest["provenance"] is not None:
        ordered.append(("provenance", manifest["provenance"]))
    else:
        ordered.append(("provenance", None))

    parts = ["{"]
    for i, (key, value) in enumerate(ordered):
        if i > 0:
            parts.append(",")
        parts.append(json.dumps(key, ensure_ascii=False, separators=(",", ":")))
        parts.append(":")
        parts.append(json.dumps(value, ensure_ascii=False, separators=(",", ":")))
    parts.append("}")
    return "".join(parts).encode("utf-8")

def sign_manifest(manifest: dict, private_key: Ed25519PrivateKey) -> str:
    canonical_bytes = canonical_json(manifest)
    signature_bytes = private_key.sign(canonical_bytes)
    return signature_bytes.hex()

def load_signing_key(use_dev_key: bool) -> Ed25519PrivateKey:
    """Return the key in PHISHTRA_SIGNING_KEY_HEX, or the public development key if asked for."""
    if use_dev_key:
        print(
            "[Phishtra Compiler] WARNING: signing with the public development key. "
            "Anyone can forge packs signed with it, so do not ship this one.",
            file=sys.stderr,
        )
        return Ed25519PrivateKey.from_private_bytes(DEV_KEY_SEED)

    try:
        seed = bytes.fromhex(os.environ.get("PHISHTRA_SIGNING_KEY_HEX", ""))
    except ValueError:
        seed = b""
    if len(seed) != 32 or seed == DEV_KEY_SEED:
        sys.exit(
            "[Phishtra Compiler] PHISHTRA_SIGNING_KEY_HEX must hold a private 32-byte key as 64 hex "
            "characters. For a local test build only, pass --dev-key instead."
        )
    return Ed25519PrivateKey.from_private_bytes(seed)

def build_production_rulepack(samples_dir: str, output_path: str, private_key: Ed25519PrivateKey):
    print(f"[Phishtra Compiler] Compiling rulepack from: {samples_dir}")

    pubkey_hex = private_key.public_key().public_bytes_raw().hex()
    print(f"[Phishtra Compiler] Signer Public Key: {pubkey_hex}")

    checksums = []
    rule_files = sorted([f for f in os.listdir(samples_dir) if f.endswith(".json") and not f.endswith(".placeholder.json")])

    for rfile in rule_files:
        fpath = os.path.join(samples_dir, rfile)
        with open(fpath, "rb") as f:
            data = f.read()
        sha = hashlib.sha256(data).hexdigest()
        checksums.append({"path": rfile, "sha256": sha})
        print(f"  [Include] {rfile} (SHA256: {sha[:12]}...)")

    manifest = {
        "manifest_version": "1.0.0",
        "pack_type": "rule",
        "author": "Phishtra Security Intelligence",
        "created_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "compatibility": {
            "min_app_version": "1.0.0",
            "min_core_version": "1.0.0",
            "max_app_version": None
        },
        "min_core_version": "1.0.0",
        "checksums": checksums,
        "signature": None,
        "signing_key_id": pubkey_hex[:16],
        "provenance": {
            "source_repo": "https://github.com/phishtra/phishtra-ai",
            "build_target": "release",
            "reviewer": "sec-eng@phishtra.internal"
        }
    }

    sig_hex = sign_manifest(manifest, private_key)
    manifest["signature"] = sig_hex

    os.makedirs(os.path.dirname(output_path), exist_ok=True)
    pack_payload = json.dumps(manifest, ensure_ascii=False, indent=2).encode("utf-8")
    with open(output_path, "wb") as f:
        f.write(pack_payload)

    print(f"[Phishtra Compiler] Successfully compiled rulepack to: {output_path} ({len(pack_payload)} bytes)")

if __name__ == "__main__":
    rulepacks_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
    parser = argparse.ArgumentParser(description="Compile rule definitions into a signed rulepack.")
    parser.add_argument("--input", default=os.path.join(rulepacks_dir, "samples"), help="folder of rule JSON files")
    parser.add_argument("--output", default=os.path.join(rulepacks_dir, "dist", "rules.pack"), help="pack file to write")
    parser.add_argument("--dev-key", action="store_true", help="sign with the public development key (never ship the result)")
    args = parser.parse_args()

    build_production_rulepack(args.input, os.path.abspath(args.output), load_signing_key(args.dev_key))
