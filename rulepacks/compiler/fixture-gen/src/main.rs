//! Pack fixture generator for Sprint 5, Task S5-T10.
//!
//! Generates signed pack fixtures under `test-fixtures/packs/` using
//! the actual `pg-update` types. This guarantees format compatibility
//! between the fixture files and the Rust pack loader/verifier.
//!
//! # Usage
//!
//! From repo root:
//! ```bash
//! cargo run -p fixture-gen
//! ```

use std::fs;
use std::path::{Path, PathBuf};

use ed25519_dalek::{Signer, SigningKey};
use pg_update::manifest::{
    CompatibilityRange, PackType, ProvenanceFields, ResourceChecksum, SignedManifest,
};
use rand::rngs::OsRng;

/// Determine the repo root from the CARGO_MANIFEST_DIR env var.
fn repo_path(relative: &str) -> PathBuf {
    let root = Path::new(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .unwrap()
        .parent()
        .unwrap()
        .parent()
        .unwrap();
    root.join(relative)
}

fn main() {
    println!("=== PhishGuard Pack Fixture Generator ===");
    println!("Generating pack fixture files for S5-T10...\n");

    let fixture_root = repo_path("test-fixtures/packs");
    let valid_dir = fixture_root.join("valid");
    let invalid_dir = fixture_root.join("invalid");

    fs::create_dir_all(&valid_dir).expect("create valid dir");
    fs::create_dir_all(&invalid_dir).expect("create invalid dir");

    // ─── Generate a primary key pair ───────────────────────────────────
    let mut csprng = OsRng;
    let primary_signing_key = SigningKey::generate(&mut csprng);
    let primary_public_key = primary_signing_key.verifying_key().to_bytes();

    // Generate a secondary key pair (for wrong-signature tests)
    let secondary_signing_key = SigningKey::generate(&mut csprng);

    println!(
        "Primary public key (hex, {} bytes): {}",
        primary_public_key.len(),
        hex::encode(primary_public_key)
    );

    // ─── Helpers ───────────────────────────────────────────────────────

    fn make_manifest(
        pack_type: PackType,
        author: &str,
        created_at: &str,
        min_app: &str,
        max_app: Option<&str>,
        min_core: &str,
        checksums: Vec<ResourceChecksum>,
        signing_key_id: Option<&str>,
        provenance: Option<ProvenanceFields>,
    ) -> SignedManifest {
        let compat = CompatibilityRange {
            min_app_version: min_app.to_string(),
            max_app_version: max_app.map(String::from),
            min_core_version: min_core.to_string(),
        };
        let mut m = SignedManifest::new(
            pack_type,
            author.to_string(),
            created_at.to_string(),
            compat,
            checksums,
        );
        m.signing_key_id = signing_key_id.map(String::from);
        m.provenance = provenance;
        m
    }

    fn sign_manifest(manifest: &mut SignedManifest, key: &SigningKey) {
        let canonical = manifest.canonical_bytes().expect("canonical bytes");
        let signature = key.sign(&canonical);
        manifest.signature = Some(hex::encode(signature.to_bytes()));
    }

    fn write_pack(path: &Path, manifest: &SignedManifest) {
        let json = serde_json::to_vec(manifest).expect("serialize manifest");
        fs::write(path, &json).expect("write pack file");
        println!("  Wrote: {} ({} bytes)", path.display(), json.len());
    }

    fn make_provenance() -> ProvenanceFields {
        ProvenanceFields {
            source_repo: Some("https://github.com/phishguard/phishguard-ai".to_string()),
            build_commit: Some("abc123def456".to_string()),
            reviewer: Some("security-team@phishguard.app".to_string()),
        }
    }

    fn make_checksums() -> Vec<ResourceChecksum> {
        vec![
            ResourceChecksum {
                path: "rules.json".to_string(),
                sha256: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855".to_string(),
            },
            ResourceChecksum {
                path: "brands.json".to_string(),
                sha256: "a7ffc6f8bf1ed76651c14756a061d662f580ff4de43b49fa82d80a4b80f8434a".to_string(),
            },
        ]
    }

    // ═══════════════════════════════════════════════════════════════════
    //  1. VALID SIGNED PACK
    // ═══════════════════════════════════════════════════════════════════
    {
        let provenance = make_provenance();
        let checksums = make_checksums();
        let mut manifest = make_manifest(
            PackType::RulePack,
            "PhishGuard Engineering",
            "2026-04-27T00:00:00Z",
            "1.0.0",
            None,
            "1.0.0",
            checksums,
            Some("dev-key-2026-04"),
            Some(provenance),
        );
        sign_manifest(&mut manifest, &primary_signing_key);
        write_pack(&valid_dir.join("sample-rules.signed.pack"), &manifest);

        // Also write public key reference
        let pubkey_path = valid_dir.join("sample-rules.pubkey.txt");
        fs::write(&pubkey_path, hex::encode(primary_public_key) + "\n")
            .expect("write pubkey");
        println!(
            "  Wrote: {} (public key reference)",
            pubkey_path.display()
        );
    }

    // ═══════════════════════════════════════════════════════════════════
    //  2. CORRUPTED — bit-flipped bytes after signing
    // ═══════════════════════════════════════════════════════════════════
    {
        let checksums = make_checksums();
        let mut manifest = make_manifest(
            PackType::RulePack,
            "PhishGuard Engineering",
            "2026-04-27T00:00:00Z",
            "1.0.0",
            None,
            "1.0.0",
            checksums,
            None,
            None,
        );
        sign_manifest(&mut manifest, &primary_signing_key);
        let mut raw = serde_json::to_vec(&manifest).expect("serialize");
        // Bit-flip three bytes at different positions
        for &pos in &[42, 128, 256] {
            if pos < raw.len() {
                raw[pos] ^= 0x01;
            }
        }
        fs::write(&invalid_dir.join("corrupted-bitflipped.pack"), &raw)
            .expect("write corrupted pack");
        println!(
            "  Wrote: {} (corrupted-bitflipped, {} bytes)",
            invalid_dir.join("corrupted-bitflipped.pack").display(),
            raw.len()
        );
    }

    // ═══════════════════════════════════════════════════════════════════
    //  3. WRONG SIGNATURE (signed with secondary key)
    // ═══════════════════════════════════════════════════════════════════
    {
        let checksums = make_checksums();
        let mut manifest = make_manifest(
            PackType::RulePack,
            "PhishGuard Engineering",
            "2026-04-27T00:00:00Z",
            "1.0.0",
            None,
            "1.0.0",
            checksums,
            None,
            None,
        );
        // Sign with SECONDARY key — verification with primary key will fail
        sign_manifest(&mut manifest, &secondary_signing_key);
        write_pack(&invalid_dir.join("wrong-signature.pack"), &manifest);
    }

    // ═══════════════════════════════════════════════════════════════════
    //  4. EXPIRED TIMESTAMP (created_at in the past)
    // ═══════════════════════════════════════════════════════════════════
    {
        let mut manifest = make_manifest(
            PackType::RulePack,
            "PhishGuard Engineering",
            "2023-01-15T00:00:00Z",
            "0.5.0",
            None,
            "0.5.0",
            vec![ResourceChecksum {
                path: "rules.json".to_string(),
                sha256: "1111111111111111111111111111111111111111111111111111111111111111"
                    .to_string(),
            }],
            None,
            None,
        );
        sign_manifest(&mut manifest, &primary_signing_key);
        write_pack(&invalid_dir.join("expired-timestamp.pack"), &manifest);
    }

    // ═══════════════════════════════════════════════════════════════════
    //  5. INCOMPATIBLE VERSION (requires engine v99)
    // ═══════════════════════════════════════════════════════════════════
    {
        let mut manifest = make_manifest(
            PackType::RulePack,
            "PhishGuard Engineering",
            "2026-04-27T00:00:00Z",
            "99.0.0",
            None,
            "99.0.0",
            vec![ResourceChecksum {
                path: "rules.json".to_string(),
                sha256: "2222222222222222222222222222222222222222222222222222222222222222"
                    .to_string(),
            }],
            None,
            None,
        );
        sign_manifest(&mut manifest, &primary_signing_key);
        write_pack(&invalid_dir.join("incompatible-version.pack"), &manifest);
    }

    // ═══════════════════════════════════════════════════════════════════
    //  6. TRUNCATED (last 64 bytes removed)
    // ═══════════════════════════════════════════════════════════════════
    {
        let mut manifest = make_manifest(
            PackType::RulePack,
            "PhishGuard",
            "2026-04-27T00:00:00Z",
            "1.0.0",
            None,
            "1.0.0",
            vec![ResourceChecksum {
                path: "rules.json".to_string(),
                sha256: "3333333333333333333333333333333333333333333333333333333333333333"
                    .to_string(),
            }],
            None,
            None,
        );
        sign_manifest(&mut manifest, &primary_signing_key);
        let raw = serde_json::to_vec(&manifest).expect("serialize");
        let truncated: Vec<u8> = raw[..raw.len().saturating_sub(64)].to_vec();
        fs::write(&invalid_dir.join("truncated.pack"), &truncated)
            .expect("write truncated pack");
        println!(
            "  Wrote: {} (truncated, {} of {} bytes)",
            invalid_dir.join("truncated.pack").display(),
            truncated.len(),
            raw.len()
        );
    }

    // ═══════════════════════════════════════════════════════════════════
    //  7. EMPTY PACK
    // ═══════════════════════════════════════════════════════════════════
    {
        fs::write(&invalid_dir.join("empty.pack"), b"").expect("write empty pack");
        println!(
            "  Wrote: {} (empty)",
            invalid_dir.join("empty.pack").display()
        );
    }

    // ═══════════════════════════════════════════════════════════════════
    //  8. MISSING REQUIRED FIELDS
    // ═══════════════════════════════════════════════════════════════════
    {
        let incomplete = r#"{
            "pack_type": "rule",
            "author": "Attacker",
            "signature": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
        }"#;
        fs::write(
            &invalid_dir.join("missing-required-fields.pack"),
            incomplete.as_bytes(),
        )
        .expect("write missing-fields pack");
        println!(
            "  Wrote: {} (missing required fields)",
            invalid_dir.join("missing-required-fields.pack").display()
        );
    }

    // ═══════════════════════════════════════════════════════════════════
    //  9. INVALID PACK TYPE
    // ═══════════════════════════════════════════════════════════════════
    {
        let compat = CompatibilityRange {
            min_app_version: "1.0.0".to_string(),
            max_app_version: None,
            min_core_version: "1.0.0".to_string(),
        };
        #[derive(serde::Serialize)]
        struct LooseManifest {
            manifest_version: String,
            pack_type: String,
            author: String,
            created_at: String,
            compatibility: CompatibilityRange,
            min_core_version: String,
            checksums: Vec<ResourceChecksum>,
            signature: Option<String>,
        }
        let loose = LooseManifest {
            manifest_version: "1.0.0".to_string(),
            pack_type: "invalid_type".to_string(),
            author: "PhishGuard".to_string(),
            created_at: "2026-04-27T00:00:00Z".to_string(),
            compatibility: compat,
            min_core_version: "1.0.0".to_string(),
            checksums: vec![ResourceChecksum {
                path: "rules.json".to_string(),
                sha256: "4444444444444444444444444444444444444444444444444444444444444444"
                    .to_string(),
            }],
            signature: Some("0".repeat(128)),
        };
        let raw = serde_json::to_vec(&loose).expect("serialize");
        fs::write(&invalid_dir.join("invalid-pack-type.pack"), &raw)
            .expect("write invalid-pack-type pack");
        println!(
            "  Wrote: {} (invalid pack type)",
            invalid_dir.join("invalid-pack-type.pack").display()
        );
    }

    // ═══════════════════════════════════════════════════════════════════
    //  10. INVALID CHECKSUM FORMAT
    // ═══════════════════════════════════════════════════════════════════
    {
        let mut manifest = make_manifest(
            PackType::RulePack,
            "PhishGuard",
            "2026-04-27T00:00:00Z",
            "1.0.0",
            None,
            "1.0.0",
            vec![ResourceChecksum {
                path: "rules.json".to_string(),
                sha256: "not-a-hex-string".to_string(),
            }],
            None,
            None,
        );
        sign_manifest(&mut manifest, &primary_signing_key);
        write_pack(&invalid_dir.join("invalid-checksum-format.pack"), &manifest);
    }

    // ═══════════════════════════════════════════════════════════════════
    //  11. CORRUPTED FIELDS (tampered post-sign)
    // ═══════════════════════════════════════════════════════════════════
    {
        let mut manifest = make_manifest(
            PackType::RulePack,
            "PhishGuard Engineering",
            "2026-04-27T00:00:00Z",
            "1.0.0",
            None,
            "1.0.0",
            vec![ResourceChecksum {
                path: "rules.json".to_string(),
                sha256: "5555555555555555555555555555555555555555555555555555555555555555"
                    .to_string(),
            }],
            None,
            None,
        );
        sign_manifest(&mut manifest, &primary_signing_key);
        // Tamper with author AFTER signing
        manifest.author = "Tampered Attacker".to_string();
        write_pack(&invalid_dir.join("corrupted-post-sign.pack"), &manifest);
    }

    // ═══════════════════════════════════════════════════════════════════
    //  DONE
    // ═══════════════════════════════════════════════════════════════════
    println!("\n✓ All pack fixtures generated successfully.");
    println!("  Valid packs:  {}", valid_dir.display());
    println!("  Invalid packs: {}", invalid_dir.display());
}
