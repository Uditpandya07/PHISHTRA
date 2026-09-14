//! Pack activation — the step that makes a staged pack the live, active pack.
//!
//! Activation atomically moves a staged pack into the active directory,
//! persists the previous pack as a rollback candidate, and updates the
//! active pack registry file.

use std::fs;
use std::path::Path;

use crate::errors::PackError;
use crate::manifest::{PackType, VerificationReport};
use crate::models::{ActivePack, PackMetadata, StagedPack};

/// The filename for the active pack registry.
const REGISTRY_FILE: &str = "pack-registry.json";

/// Activate a staged pack by moving it into the active directory.
///
/// This function:
/// 1. Verifies the staged pack has passed verification.
/// 2. Copies the previous active pack (if any) to a rollback directory.
/// 3. Moves the staged pack into the active directory.
/// 4. Updates the active pack registry file.
/// 5. Logs the activation event.
///
/// Returns an `ActivePack` representing the newly activated pack.
pub fn activate_pack(staged: StagedPack, active_dir: &Path) -> Result<ActivePack, PackError> {
    // Step 1: Ensure the pack is verified
    if !staged.pack.is_verified() {
        return Err(PackError::ActivationFailed(
            "Cannot activate an unverified pack. Run verify_pack first.".to_string(),
        ));
    }

    // Step 2: Ensure active directory exists
    fs::create_dir_all(active_dir).map_err(|e| {
        PackError::ActivationFailed(format!(
            "Failed to create active directory '{}': {}",
            active_dir.display(),
            e
        ))
    })?;

    // Step 3: Check if there is already an active pack of this type to back up
    let rollback_dir = active_dir
        .parent()
        .map(|p| p.join("rollback"))
        .unwrap_or_else(|| active_dir.join("..").join("rollback"));

    let existing_active = find_active_pack_of_type(active_dir, &staged.pack.pack_type);

    if let Some(ref current_path) = existing_active {
        // Back up the current active pack as a rollback candidate
        fs::create_dir_all(&rollback_dir).map_err(|e| {
            PackError::ActivationFailed(format!("Failed to create rollback directory: {}", e))
        })?;

        let rollback_path =
            rollback_dir.join(format!("rollback-{}.pack", staged.pack.pack_type.as_str()));
        fs::copy(&current_path, &rollback_path).map_err(|e| {
            PackError::ActivationFailed(format!(
                "Failed to back up current pack for rollback: {}",
                e
            ))
        })?;

        // Remove the old active pack
        fs::remove_file(&current_path).map_err(|e| {
            PackError::ActivationFailed(format!("Failed to remove old active pack: {}", e))
        })?;
    }

    // Step 4: Copy the staged pack to the active directory
    let active_filename = format!("{}.pack", staged.pack.pack_type.as_str());
    let active_path = active_dir.join(&active_filename);

    // Write pack data atomically using temp file + rename
    let temp_dir = active_dir.join("tmp");
    fs::create_dir_all(&temp_dir)
        .map_err(|e| PackError::ActivationFailed(format!("Failed to create temp dir: {}", e)))?;

    let temp_path = temp_dir.join(&active_filename);
    fs::write(&temp_path, &staged.pack.raw_data)
        .map_err(|e| PackError::ActivationFailed(format!("Failed to write active pack: {}", e)))?;

    fs::rename(&temp_path, &active_path).map_err(|e| {
        PackError::ActivationFailed(format!("Failed to finalise active pack: {}", e))
    })?;

    let _ = fs::remove_dir(&temp_dir);

    // Step 5: Build metadata and update registry
    let metadata = PackMetadata {
        pack_id: staged.pack.pack_id.clone(),
        pack_type: staged.pack.pack_type.clone(),
        version: staged.pack.version.clone(),
        activation_date: chrono_now(),
        rollback_available: existing_active.is_some(),
        author: Some(staged.pack.manifest.author.clone()),
        description: staged.pack.description.clone(),
        active_path: Some(active_path.to_string_lossy().to_string()),
    };

    // Update the pack registry
    update_registry(active_dir, &metadata)?;

    // Step 6: Clean up staged data (optional, best-effort)
    let _ = fs::remove_dir_all(&staged.stage_dir);

    Ok(ActivePack {
        pack: staged.pack,
        active_dir: active_dir.to_string_lossy().to_string(),
        metadata,
    })
}

/// Find the active pack file for a given pack type in the active directory.
fn find_active_pack_of_type(active_dir: &Path, pack_type: &PackType) -> Option<std::path::PathBuf> {
    let filename = format!("{}.pack", pack_type.as_str());
    let path = active_dir.join(&filename);
    if path.exists() {
        Some(path)
    } else {
        None
    }
}

/// Update or create the pack registry file in the active directory.
fn update_registry(active_dir: &Path, metadata: &PackMetadata) -> Result<(), PackError> {
    let registry_path = active_dir.join(REGISTRY_FILE);

    // Read existing registry or create new one
    let mut registry: Vec<PackMetadata> = if registry_path.exists() {
        let content = fs::read_to_string(&registry_path)
            .map_err(|e| PackError::ActivationFailed(format!("Failed to read registry: {}", e)))?;
        serde_json::from_str(&content).unwrap_or_default()
    } else {
        Vec::new()
    };

    // Remove any existing entry for this pack type
    registry.retain(|m| m.pack_type != metadata.pack_type);

    // Add the new entry
    registry.push(metadata.clone());

    // Write the updated registry
    let json = serde_json::to_string_pretty(&registry)
        .map_err(|e| PackError::ActivationFailed(format!("Failed to serialise registry: {}", e)))?;
    fs::write(&registry_path, &json)
        .map_err(|e| PackError::ActivationFailed(format!("Failed to write registry: {}", e)))?;

    Ok(())
}

/// Get the current ISO-8601 timestamp.
fn chrono_now() -> String {
    // Simple timestamp generation without chrono dependency
    use web_time::{SystemTime, UNIX_EPOCH};
    let duration = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default();
    let secs = duration.as_secs();
    // Format: YYYY-MM-DDTHH:MM:SSZ (approximate, for registry purposes)
    let days = secs / 86400;
    let time_secs = secs % 86400;
    let hours = time_secs / 3600;
    let minutes = (time_secs % 3600) / 60;
    let seconds = time_secs % 60;

    // Approximate year from days since epoch (1970-01-01)
    let year = 1970 + (days as f64 / 365.25) as u64;
    let day_of_year = (days % 365) as u64;

    let (month, day) = day_to_date(day_of_year + 1);

    format!(
        "{:04}-{:02}-{:02}T{:02}:{:02}:{:02}Z",
        year, month, day, hours, minutes, seconds
    )
}

/// Convert day-of-year (1-366) to month and day.
fn day_to_date(day_of_year: u64) -> (u64, u64) {
    let days_in_month = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    let mut remaining = day_of_year;
    for (i, &days) in days_in_month.iter().enumerate() {
        if remaining <= days {
            return ((i + 1) as u64, remaining);
        }
        remaining -= days;
    }
    (12, 31)
}

/// Verify that a pack activation was successful by checking its presence in the
/// active directory and registry.
pub fn verify_activation(
    active_dir: &Path,
    pack_type: &PackType,
) -> Result<VerificationReport, PackError> {
    let mut report = VerificationReport::new(true);

    // Check the pack file exists
    let filename = format!("{}.pack", pack_type.as_str());
    let pack_path = active_dir.join(&filename);
    if !pack_path.exists() {
        report.verified = false;
        report.add_step(
            "active_pack_file",
            false,
            Some(format!(
                "Active pack file not found: {}",
                pack_path.display()
            )),
        );
        return Ok(report);
    }
    report.add_step(
        "active_pack_file",
        true,
        Some(format!("Active pack exists at {}", pack_path.display())),
    );

    // Check the registry file exists
    let registry_path = active_dir.join(REGISTRY_FILE);
    if !registry_path.exists() {
        report.verified = false;
        report.add_step(
            "pack_registry",
            false,
            Some("Registry file not found".to_string()),
        );
        return Ok(report);
    }
    report.add_step("pack_registry", true, None);

    // Check the registry contains this pack type
    let content = fs::read_to_string(&registry_path)
        .map_err(|e| PackError::IoError(format!("Failed to read registry: {}", e)))?;
    let registry: Vec<PackMetadata> = serde_json::from_str(&content)
        .map_err(|e| PackError::DeserializationError(format!("Failed to parse registry: {}", e)))?;

    let found = registry.iter().any(|m| m.pack_type == *pack_type);
    if !found {
        report.verified = false;
        report.add_step(
            "registry_entry",
            false,
            Some(format!("No registry entry for {:?}", pack_type)),
        );
        return Ok(report);
    }
    report.add_step(
        "registry_entry",
        true,
        Some(format!("Registry entry found for {:?}", pack_type)),
    );

    Ok(report)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::manifest::{CompatibilityRange, SignedManifest};
    use crate::Pack;

    fn make_verified_staged_pack(dir: &Path, pack_type: PackType) -> StagedPack {
        use ed25519_dalek::Signer;
        let mut csprng = rand::rngs::OsRng;
        let signing_key = ed25519_dalek::SigningKey::generate(&mut csprng);

        let compat = CompatibilityRange {
            min_app_version: "1.0.0".to_string(),
            max_app_version: None,
            min_core_version: "1.0.0".to_string(),
        };
        let mut manifest = SignedManifest::new(
            pack_type.clone(),
            "ActivationTest".to_string(),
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
            format!("pack-{}", pack_type.as_str()),
            "1.0.0".to_string(),
            pack_type,
            None,
            raw_data,
        );
        pack.mark_verified();

        let stage_dir = dir.join("staging");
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
    fn test_activate_pack() {
        let dir = tempfile::tempdir().unwrap();
        let active_dir = dir.path().join("active");
        let staged = make_verified_staged_pack(dir.path(), PackType::RulePack);

        let result = activate_pack(staged, &active_dir);
        assert!(
            result.is_ok(),
            "Activation should succeed: {:?}",
            result.err()
        );

        let active = result.unwrap();
        assert_eq!(active.metadata.pack_type, PackType::RulePack);
        assert_eq!(active.metadata.version, "1.0.0");
        assert!(active.pack.is_verified());
    }

    #[test]
    fn test_activate_unverified_pack_fails() {
        let dir = tempfile::tempdir().unwrap();
        let active_dir = dir.path().join("active");

        // Create an unverified staged pack
        let compat = CompatibilityRange {
            min_app_version: "1.0.0".to_string(),
            max_app_version: None,
            min_core_version: "1.0.0".to_string(),
        };
        let manifest = SignedManifest::new(
            PackType::RulePack,
            "Unverified".to_string(),
            "2026-04-27T00:00:00Z".to_string(),
            compat,
            vec![],
        );
        let pack = Pack::new(
            manifest,
            "unverified".to_string(),
            "1.0.0".to_string(),
            PackType::RulePack,
            None,
            vec![],
        );
        let staged = StagedPack {
            pack,
            stage_dir: "staging".to_string(),
            source_path: "source".to_string(),
        };

        let result = activate_pack(staged, &active_dir);
        assert!(result.is_err());
        match result.unwrap_err() {
            PackError::ActivationFailed(msg) => assert!(msg.contains("unverified")),
            other => panic!("Expected ActivationFailed, got: {:?}", other),
        }
    }

    #[test]
    fn test_activate_overwrites_previous_pack() {
        let dir = tempfile::tempdir().unwrap();
        let active_dir = dir.path().join("active");

        // Activate first pack
        let staged1 = make_verified_staged_pack(dir.path(), PackType::RulePack);
        let active1 = activate_pack(staged1, &active_dir).expect("First activation");
        assert_eq!(active1.metadata.rollback_available, false);

        // Activate second pack of same type
        let staged2 = make_verified_staged_pack(dir.path(), PackType::RulePack);
        let active2 = activate_pack(staged2, &active_dir).expect("Second activation");
        assert!(
            active2.metadata.rollback_available,
            "Rollback should be available after overwrite"
        );

        // Verify rollback file exists
        let rollback_dir = dir.path().join("rollback");
        assert!(rollback_dir.exists(), "Rollback directory should exist");
    }

    #[test]
    fn test_registry_updated_on_activation() {
        let dir = tempfile::tempdir().unwrap();
        let active_dir = dir.path().join("active");

        let staged = make_verified_staged_pack(dir.path(), PackType::RulePack);
        activate_pack(staged, &active_dir).expect("Activation");

        let registry_path = active_dir.join("pack-registry.json");
        assert!(registry_path.exists(), "Registry file should exist");

        let content = fs::read_to_string(&registry_path).unwrap();
        let registry: Vec<PackMetadata> = serde_json::from_str(&content).unwrap();
        assert_eq!(registry.len(), 1);
        assert_eq!(registry[0].pack_type, PackType::RulePack);
    }

    #[test]
    fn test_verify_activation_success() {
        let dir = tempfile::tempdir().unwrap();
        let active_dir = dir.path().join("active");

        let staged = make_verified_staged_pack(dir.path(), PackType::RulePack);
        activate_pack(staged, &active_dir).expect("Activation");

        let report = verify_activation(&active_dir, &PackType::RulePack).expect("Verification");
        assert!(report.verified);
    }

    #[test]
    fn test_verify_activation_no_pack_file() {
        let dir = tempfile::tempdir().unwrap();
        let active_dir = dir.path().join("empty-active");
        fs::create_dir_all(&active_dir).unwrap();

        let report = verify_activation(&active_dir, &PackType::RulePack).expect("Verification");
        assert!(!report.verified);
    }
}
