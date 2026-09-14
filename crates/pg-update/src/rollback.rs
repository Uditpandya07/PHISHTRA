//! Pack rollback — restoring a previous known-good pack after a failed update.
//!
//! Rollback reverts the active pack to the previous known-good version that was
//! backed up during activation. The rollback pack is validated before activation
//! to ensure integrity.

use std::fs;
use std::path::Path;

use crate::errors::PackError;
use crate::manifest::{PackType, VerificationReport};
use crate::models::{ActivePack, StagedPack};
use crate::staging::load_pack_from_path;

/// Roll back to the previous known-good pack for a given pack type.
///
/// This function:
/// 1. Locates the rollback pack for the specified pack type in the rollback directory.
/// 2. Loads and verifies the rollback pack's signature.
/// 3. Replaces the current active pack with the rollback pack.
/// 4. Updates the active pack registry.
/// 5. Logs the rollback event.
///
/// Returns an `ActivePack` representing the restored pack.
pub fn rollback_pack(
    pack_type: &PackType,
    active_dir: &Path,
    rollback_dir: &Path,
    public_key: &[u8; 32],
) -> Result<ActivePack, PackError> {
    // Step 1: Locate the rollback pack file
    let rollback_filename = format!("rollback-{}.pack", pack_type.as_str());
    let rollback_path = rollback_dir.join(&rollback_filename);

    if !rollback_path.exists() {
        return Err(PackError::RollbackUnavailable(format!(
            "No rollback pack found for {:?} at {}",
            pack_type,
            rollback_path.display()
        )));
    }

    // Step 2: Load the rollback pack
    let mut rollback_pack = load_pack_from_path(&rollback_path)?;

    // Step 3: Verify rollback pack signature
    let report = crate::verification::verify_pack(&rollback_pack, public_key)?;
    if !report.verified {
        let _ = fs::remove_file(&rollback_path);
        return Err(PackError::SignatureFailure(format!(
            "Rollback pack for {:?} failed verification. Rollback pack removed.",
            pack_type
        )));
    }
    rollback_pack.mark_verified();

    // Step 4: Create a staged representation for activation
    let staged = StagedPack {
        pack: rollback_pack,
        stage_dir: rollback_dir.to_string_lossy().to_string(),
        source_path: rollback_path.to_string_lossy().to_string(),
    };

    // Step 5: Activate the rollback pack
    let active = crate::activation::activate_pack(staged, active_dir)?;

    // Step 6: Clean up the rollback file since it's now active
    let _ = fs::remove_file(&rollback_path);

    Ok(active)
}

/// Check whether a rollback is available for a given pack type.
pub fn rollback_available(pack_type: &PackType, rollback_dir: &Path) -> bool {
    let filename = format!("rollback-{}.pack", pack_type.as_str());
    let path = rollback_dir.join(&filename);
    path.exists()
}

/// Remove all rollback files for all pack types.
pub fn clear_rollback_packs(rollback_dir: &Path) -> Result<(), PackError> {
    if !rollback_dir.exists() {
        return Ok(());
    }

    for entry in fs::read_dir(rollback_dir)
        .map_err(|e| PackError::IoError(format!("Failed to read rollback directory: {}", e)))?
    {
        let entry =
            entry.map_err(|e| PackError::IoError(format!("Failed to read entry: {}", e)))?;
        let path = entry.path();
        if path.is_file() && path.extension().map_or(false, |ext| ext == "pack") {
            fs::remove_file(&path).map_err(|e| {
                PackError::IoError(format!(
                    "Failed to remove rollback file '{}': {}",
                    path.display(),
                    e
                ))
            })?;
        }
    }

    Ok(())
}

/// Verify that a rollback was successful.
pub fn verify_rollback(
    active_dir: &Path,
    pack_type: &PackType,
) -> Result<VerificationReport, PackError> {
    crate::activation::verify_activation(active_dir, pack_type)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::activation::activate_pack;
    use crate::manifest::{CompatibilityRange, SignedManifest};
    use crate::models::Pack;

    fn make_verified_pack_and_stage(
        dir: &Path,
        pack_type: PackType,
        label: &str,
        signing_key: &ed25519_dalek::SigningKey,
    ) -> StagedPack {
        use ed25519_dalek::Signer;

        let compat = CompatibilityRange {
            min_app_version: "1.0.0".to_string(),
            max_app_version: None,
            min_core_version: "1.0.0".to_string(),
        };
        let mut manifest = SignedManifest::new(
            pack_type.clone(),
            format!("RollbackTest-{}", label),
            "2026-04-27T00:00:00Z".to_string(),
            compat,
            vec![],
        );
        let canonical = manifest.canonical_bytes().unwrap();
        let signature = signing_key.sign(&canonical);
        manifest.signature = Some(hex::encode(signature.to_bytes()));

        let raw_data = serde_json::to_vec(&manifest).unwrap();
        let mut pack = Pack::new(
            manifest,
            format!("pack-{}-{}", label, pack_type.as_str()),
            "1.0.0".to_string(),
            pack_type,
            None,
            raw_data,
        );
        pack.mark_verified();

        let stage_dir = dir.join(format!("staging-{}", label));
        fs::create_dir_all(&stage_dir).unwrap();
        let source_path = stage_dir.join("source.pack");
        fs::write(&source_path, &pack.raw_data).unwrap();

        StagedPack {
            pack,
            stage_dir: stage_dir.to_string_lossy().to_string(),
            source_path: source_path.to_string_lossy().to_string(),
        }
    }

    #[test]
    fn test_rollback_pack() {
        let dir = tempfile::tempdir().unwrap();
        let active_dir = dir.path().join("active");
        let rollback_dir = dir.path().join("rollback");

        // Generate a single keypair for signing both packs
        let mut csprng = rand::rngs::OsRng;
        let signing_key = ed25519_dalek::SigningKey::generate(&mut csprng);
        let public_key = signing_key.verifying_key().to_bytes();

        // Activate first pack (v1) signed with the key
        let staged1 =
            make_verified_pack_and_stage(dir.path(), PackType::RulePack, "v1", &signing_key);
        let _active1 = activate_pack(staged1, &active_dir).expect("First activation");

        // Activate second pack (v2) also signed with the same key
        let staged2 =
            make_verified_pack_and_stage(dir.path(), PackType::RulePack, "v2", &signing_key);
        let active2 = activate_pack(staged2, &active_dir).expect("Second activation");
        assert!(active2.metadata.rollback_available);

        // Verify rollback file exists
        assert!(rollback_available(&PackType::RulePack, &rollback_dir));

        // Rollback to v1 — use the same matching public key for verification
        let rolled_back =
            rollback_pack(&PackType::RulePack, &active_dir, &rollback_dir, &public_key)
                .expect("Rollback should succeed");

        assert!(rolled_back.pack.is_verified());
        // After rollback, rollback_pack removes the consumed rollback file,
        // so no rollback should be available
        assert!(!rollback_available(&PackType::RulePack, &rollback_dir));
    }

    #[test]
    fn test_rollback_unavailable() {
        let dir = tempfile::tempdir().unwrap();
        let active_dir = dir.path().join("active");
        let rollback_dir = dir.path().join("rollback");

        let mut csprng = rand::rngs::OsRng;
        let signing_key = ed25519_dalek::SigningKey::generate(&mut csprng);
        let public_key = signing_key.verifying_key().to_bytes();

        let result = rollback_pack(&PackType::RulePack, &active_dir, &rollback_dir, &public_key);
        assert!(result.is_err());
        match result.unwrap_err() {
            PackError::RollbackUnavailable(msg) => assert!(msg.contains("No rollback pack")),
            other => panic!("Expected RollbackUnavailable, got: {:?}", other),
        }
    }

    #[test]
    fn test_rollback_available_check() {
        let dir = tempfile::tempdir().unwrap();
        let rollback_dir = dir.path().join("rollback");

        assert!(!rollback_available(&PackType::RulePack, &rollback_dir));

        fs::create_dir_all(&rollback_dir).unwrap();
        fs::write(rollback_dir.join("rollback-rule.pack"), b"fake pack data").unwrap();

        assert!(rollback_available(&PackType::RulePack, &rollback_dir));
        assert!(!rollback_available(&PackType::ModelPack, &rollback_dir));
    }

    #[test]
    fn test_clear_rollback_packs() {
        let dir = tempfile::tempdir().unwrap();
        let rollback_dir = dir.path().join("rollback");
        fs::create_dir_all(&rollback_dir).unwrap();

        fs::write(rollback_dir.join("rollback-rule.pack"), b"data").unwrap();
        fs::write(rollback_dir.join("rollback-model.pack"), b"data").unwrap();
        fs::write(rollback_dir.join("readme.txt"), b"not a pack").unwrap();

        clear_rollback_packs(&rollback_dir).expect("Clear should succeed");

        assert!(!rollback_dir.join("rollback-rule.pack").exists());
        assert!(!rollback_dir.join("rollback-model.pack").exists());
        assert!(
            rollback_dir.join("readme.txt").exists(),
            "Non-pack files should remain"
        );
    }

    #[test]
    fn test_verify_rollback_delegation() {
        let dir = tempfile::tempdir().unwrap();
        let active_dir = dir.path().join("active-no-pack");

        let report = verify_rollback(&active_dir, &PackType::RulePack).expect("Should not panic");
        assert!(
            !report.verified,
            "Should report failure on missing active dir"
        );
    }
}
