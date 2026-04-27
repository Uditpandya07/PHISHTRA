//! `pg-update` — Pack management, signing, verification, staging, activation, and rollback.
//!
//! This crate implements the offline pack update system for PhishGuard AI.
//! It replaces the need for external threat APIs by managing signed update
//! packs that include detection rules, ML models, policy configs, and
//! localization data.
//!
//! # Public API
//!
//! - [`load_pack`](fn.load_pack.html) — Load a pack from a file path, returning a `Pack` struct.
//! - [`verify_pack`](fn.verify_pack.html) — Verify a pack's Ed25519 signature and integrity.
//! - [`verify_pack_signature`](fn.verify_pack_signature.html) — Convenience wrapper returning `bool`.
//! - [`verify_raw_signature`](fn.verify_raw_signature.html) — Verify raw bytes against a signature.
//! - [`check_compatibility`](fn.check_compatibility.html) — Validate pack compatibility with app/core versions.
//! - [`check_range_compatibility`](fn.check_range_compatibility.html) — Check compatibility via `CompatibilityRange`.
//! - [`stage_pack`](fn.stage_pack.html) — Copy a pack to a staging directory with validation.
//! - [`activate_pack`](fn.activate_pack.html) — Activate a staged pack, backing up the previous one.
//! - [`verify_activation`](fn.verify_activation.html) — Confirm a pack activation was successful.
//! - [`rollback_pack`](fn.rollback_pack.html) — Restore the previous known-good pack.
//! - [`rollback_available`](fn.rollback_available.html) — Check if a rollback candidate exists.
//! - [`clear_rollback_packs`](fn.clear_rollback_packs.html) — Remove all rollback backup files.
//! - [`load_pack_from_path`](fn.load_pack_from_path.html) — Low-level pack file reader.
//!
//! # Security
//!
//! - All signature verification uses Ed25519 (ed25519-dalek).
//! - Packs must be verified before activation.
//! - Rollback packs are re-verified before restoration.
//! - No network calls are made by this crate (no HTTP client dependency).

#![deny(unsafe_code)]
#![warn(missing_docs)]

pub mod activation;
pub mod compatibility;
pub mod errors;
pub mod manifest;
pub mod models;
pub mod rollback;
pub mod staging;
pub mod verification;

// ─── Re-exports ───────────────────────────────────────────────────────────

pub use activation::{activate_pack, verify_activation};
pub use compatibility::{check_compatibility, check_range_compatibility};
pub use errors::PackError;
pub use manifest::{
    CompatibilityRange, PackType, ProvenanceFields, ResourceChecksum, SignedManifest,
    VerificationReport, VerificationStep,
};
pub use models::{ActivePack, Pack, PackMetadata, StagedPack};
pub use rollback::{clear_rollback_packs, rollback_available, rollback_pack, verify_rollback};
pub use staging::{load_pack_from_path, stage_pack};
pub use verification::{verify_pack, verify_pack_signature, verify_raw_signature};

use std::path::Path;

/// Load a pack from a file path.
///
/// This is the primary entry point for consuming signed update packs.
/// It reads the file, parses the manifest, and returns a `Pack` struct.
///
/// The returned pack is **not** automatically verified. Call
/// [`verify_pack`] or [`verify_pack_signature`] to validate the signature.
///
/// # Errors
///
/// Returns `PackError::IoError` if the file cannot be read.
/// Returns `PackError::IncompleteData` if the file is empty.
/// Returns `PackError::DeserializationError` if the manifest JSON is malformed.
pub fn load_pack(path: &Path) -> Result<Pack, PackError> {
    load_pack_from_path(path)
}

#[cfg(test)]
mod integration_tests {
    use super::*;
    use std::fs;
    use std::path::PathBuf;

    use crate::manifest::{CompatibilityRange, ResourceChecksum, SignedManifest};

    /// Helper: create a signed pack file using a pre-generated signing key.
    fn create_signed_test_pack_with_key(
        dir: &PathBuf,
        label: &str,
        signing_key: &ed25519_dalek::SigningKey,
    ) -> PathBuf {
        use ed25519_dalek::Signer;

        let compat = CompatibilityRange {
            min_app_version: "1.0.0".to_string(),
            max_app_version: None,
            min_core_version: "1.0.0".to_string(),
        };
        let checksums = vec![ResourceChecksum {
            path: "rules.json".to_string(),
            sha256: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
                .to_string(),
        }];
        let mut manifest = SignedManifest::new(
            PackType::RulePack,
            format!("IntegrationTest-{}", label),
            "2026-04-27T00:00:00Z".to_string(),
            compat,
            checksums,
        );
        let canonical = manifest.canonical_bytes().unwrap();
        let signature = signing_key.sign(&canonical);
        manifest.signature = Some(hex::encode(signature.to_bytes()));

        let json = serde_json::to_vec(&manifest).unwrap();
        let pack_path = dir.join(format!("{}.pack", label));
        fs::write(&pack_path, &json).unwrap();

        pack_path
    }

    /// Helper: generate a key pair and create a signed pack file.
    fn create_signed_test_pack(dir: &PathBuf, label: &str) -> (PathBuf, [u8; 32]) {
        let mut csprng = rand::rngs::OsRng;
        let signing_key = ed25519_dalek::SigningKey::generate(&mut csprng);
        let public_key = signing_key.verifying_key().to_bytes();
        let pack_path = create_signed_test_pack_with_key(dir, label, &signing_key);
        (pack_path, public_key)
    }

    #[test]
    fn test_full_lifecycle() {
        let dir = tempfile::tempdir().unwrap();

        // 1. Create a signed pack (v1)
        let (pack_path, public_key) = create_signed_test_pack(
            &dir.path().to_path_buf(),
            "lifecycle-test-v1",
        );

        // 2. Load the pack
        let pack = load_pack(&pack_path).expect("Should load pack");
        assert!(!pack.is_verified());
        assert_eq!(pack.manifest.author, "IntegrationTest-lifecycle-test-v1");

        // 3. Verify the pack
        let report = verify_pack(&pack, &public_key).expect("Should verify");
        assert!(report.verified, "Pack should pass verification: {:?}", report.steps);

        // 4. Check compatibility
        assert!(check_compatibility(&pack, "1.0.0", "1.0.0").is_ok());

        // 5. Stage the pack
        let stage_dir = dir.path().join("staging");
        let staged = stage_pack(
            &pack_path,
            &stage_dir,
            "1.0.0",
            "1.0.0",
            &public_key,
        ).expect("Should stage");
        assert!(staged.pack.is_verified());

        // 6. Activate the pack
        let active_dir = dir.path().join("active");
        let active = activate_pack(staged, &active_dir).expect("Should activate");
        assert!(active.pack.is_verified());
        assert_eq!(active.metadata.pack_type, PackType::RulePack);
        assert!(!active.metadata.rollback_available);

        // 7. Verify activation
        let activation_report = verify_activation(&active_dir, &PackType::RulePack)
            .expect("Should verify activation");
        assert!(activation_report.verified);

        // 8. Generate a second key pair for v2 and create v2 pack
        let v2_signing_key = ed25519_dalek::SigningKey::generate(&mut rand::rngs::OsRng);
        let v2_public_key = v2_signing_key.verifying_key().to_bytes();

        let pack_path2 = create_signed_test_pack_with_key(
            &dir.path().to_path_buf(),
            "lifecycle-test-v2",
            &v2_signing_key,
        );

        // Stage and activate v2 using v2's own public key
        let staged2 = stage_pack(
            &pack_path2,
            &stage_dir,
            "1.0.0",
            "1.0.0",
            &v2_public_key,
        ).expect("Should stage v2");
        let active2 = activate_pack(staged2, &active_dir).expect("Should activate v2");
        assert!(active2.metadata.rollback_available, "Rollback should be available");

        // 9. Rollback — rollback_pack removes the rollback file after using it,
        //    so rollback_available() should return false after a successful rollback.
        let rollback_dir = dir.path().join("rollback");
        assert!(rollback_available(&PackType::RulePack, &rollback_dir));

        let rolled_back = rollback_pack(
            &PackType::RulePack,
            &active_dir,
            &rollback_dir,
            &public_key, // v1 was signed with this key, so use original key to verify rollback
        ).expect("Should rollback");
        assert!(rolled_back.pack.is_verified());

        // After rollback, the rollback file was consumed and removed, so no rollback is available
        assert!(!rollback_available(&PackType::RulePack, &rollback_dir));

        // 10. Clear rollback packs (idempotent — nothing to clear but should not error)
        clear_rollback_packs(&rollback_dir).expect("Should clear");
        assert!(!rollback_available(&PackType::RulePack, &rollback_dir));
    }

    #[test]
    fn test_load_invalid_pack_fails() {
        let dir = tempfile::tempdir().unwrap();
        let invalid_path = dir.path().join("invalid.json");
        fs::write(&invalid_path, b"not valid json").unwrap();

        let result = load_pack(&invalid_path);
        assert!(result.is_err(), "Invalid JSON should fail to load");
    }

    #[test]
    fn test_verify_corrupted_pack_fails() {
        let dir = tempfile::tempdir().unwrap();
        let (pack_path, public_key) = create_signed_test_pack(
            &dir.path().to_path_buf(),
            "corrupt-test",
        );

        // Corrupt the pack file after loading
        let mut pack = load_pack(&pack_path).expect("Should load");
        pack.manifest.manifest_version = "tampered".to_string();

        let report = verify_pack(&pack, &public_key).expect("Should not panic");
        assert!(!report.verified, "Tampered manifest should not verify");
    }
}
