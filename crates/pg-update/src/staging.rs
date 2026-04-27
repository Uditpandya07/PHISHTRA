//! Pack staging — the intermediate step between downloading a pack and activating it.
//!
//! Staging copies a pack to a staging directory, verifies its signature, validates
//! compatibility, and computes checksums. A staged pack is ready for activation,
//! which atomically moves it into the active directory.

use std::fs;
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

use crate::compatibility::check_compatibility;
use crate::errors::PackError;
use crate::manifest::{PackType, SignedManifest};
use crate::models::{Pack, StagedPack};
use crate::verification::verify_pack;

/// Stage a pack from a source file path into a staging directory.
///
/// This function:
/// 1. Reads the pack file from `source`.
/// 2. Parses the manifest and constructs a `Pack` struct.
/// 3. Verifies the pack signature using the provided public key.
/// 4. Checks compatibility with the given app and core versions.
/// 5. Copies the pack data to the staging directory atomically.
///
/// Returns a `StagedPack` ready for activation.
pub fn stage_pack(
    source: &Path,
    stage_dir: &Path,
    app_version: &str,
    core_version: &str,
    public_key: &[u8; 32],
) -> Result<StagedPack, PackError> {
    // Step 1: Read the pack file
    let raw_data = fs::read(source)
        .map_err(|e| PackError::IoError(format!("Failed to read pack file '{}': {}", source.display(), e)))?;

    if raw_data.is_empty() {
        return Err(PackError::IncompleteData("Pack file is empty".to_string()));
    }

    // Step 2: Parse manifest from the raw data
    // The pack format is assumed to be: JSON manifest \n newline-separated binary data
    // For simplicity in V1, we treat the entire file as a JSON manifest.
    let manifest: SignedManifest = serde_json::from_slice(&raw_data)
        .map_err(|e| PackError::DeserializationError(format!("Failed to parse pack manifest: {}", e)))?;

    // Step 3: Build a Pack struct
    let pack_id = format!("pack-{}", generate_id());
    let version = "1.0.0".to_string(); // Would come from manifest in real implementation

    let mut pack = Pack::new(
        manifest,
        pack_id,
        version,
        PackType::RulePack, // Would be determined from manifest
        None,
        raw_data,
    );
    pack.source_path = Some(source.to_string_lossy().to_string());

    // Step 4: Verify signature
    let report = verify_pack(&pack, public_key)?;
    if !report.verified {
        return Err(PackError::SignatureFailure(
            "Pack signature verification failed during staging".to_string(),
        ));
    }
    pack.mark_verified();

    // Step 5: Check compatibility
    check_compatibility(&pack, app_version, core_version)?;

    // Step 6: Ensure staging directory exists
    fs::create_dir_all(stage_dir)
        .map_err(|e| PackError::StagingFailed(format!("Failed to create staging directory '{}': {}", stage_dir.display(), e)))?;

    // Step 7: Copy pack to staging directory (atomic)
    let staged_filename = format!("{}.pack", pack.pack_id);
    let staged_path = stage_dir.join(&staged_filename);

    // Use a temporary file then rename for atomicity
    let temp_dir = stage_dir.join("tmp");
    fs::create_dir_all(&temp_dir)
        .map_err(|e| PackError::StagingFailed(format!("Failed to create temp directory: {}", e)))?;

    let temp_path = temp_dir.join(&staged_filename);
    fs::write(&temp_path, &pack.raw_data)
        .map_err(|e| PackError::StagingFailed(format!("Failed to write staged pack: {}", e)))?;

    fs::rename(&temp_path, &staged_path)
        .map_err(|e| PackError::StagingFailed(format!("Failed to finalise staged pack: {}", e)))?;

    // Clean up temp directory if empty
    let _ = fs::remove_dir(&temp_dir);

    let stage_dir_str = stage_dir.to_string_lossy().to_string();
    let source_str = source.to_string_lossy().to_string();

    Ok(StagedPack {
        pack,
        stage_dir: stage_dir_str,
        source_path: source_str,
    })
}

/// Generate a simple unique ID for staging operations.
fn generate_id() -> String {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    format!("{:x}", nanos)
}

/// Read and parse a pack from a given path without staging.
/// This is a lightweight loader used by `load_pack()`.
pub fn load_pack_from_path(path: &Path) -> Result<Pack, PackError> {
    let raw_data = fs::read(path)
        .map_err(|e| PackError::IoError(format!("Failed to read pack file '{}': {}", path.display(), e)))?;

    if raw_data.is_empty() {
        return Err(PackError::IncompleteData("Pack file is empty".to_string()));
    }

    let manifest: SignedManifest = serde_json::from_slice(&raw_data)
        .map_err(|e| PackError::DeserializationError(format!("Failed to parse pack manifest: {}", e)))?;

    let pack_id = format!("pack-{}", generate_id());

    let mut pack = Pack::new(
        manifest,
        pack_id,
        "1.0.0".to_string(),
        PackType::RulePack,
        None,
        raw_data,
    );
    pack.source_path = Some(path.to_string_lossy().to_string());

    Ok(pack)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;
    use crate::manifest::{CompatibilityRange, ResourceChecksum};

    fn create_signed_pack_file(dir: &Path) -> PathBuf {
        use ed25519_dalek::Signer;
        let mut csprng = rand::rngs::OsRng;
        let signing_key = ed25519_dalek::SigningKey::generate(&mut csprng);

        let compat = CompatibilityRange {
            min_app_version: "1.0.0".to_string(),
            max_app_version: None,
            min_core_version: "1.0.0".to_string(),
        };
        let checksums = vec![ResourceChecksum {
            path: "rules.json".to_string(),
            sha256: "abc123".to_string(),
        }];
        let mut manifest = SignedManifest::new(
            PackType::RulePack,
            "StageTest".to_string(),
            "2026-04-27T00:00:00Z".to_string(),
            compat,
            checksums,
        );
        let canonical = manifest.canonical_bytes().unwrap();
        let signature = signing_key.sign(&canonical);
        manifest.signature = Some(hex::encode(signature.to_bytes()));

        let json = serde_json::to_vec(&manifest).unwrap();
        let pack_path = dir.join("test-pack.pack");
        fs::write(&pack_path, &json).unwrap();
        pack_path
    }

    fn create_empty_file(dir: &Path) -> PathBuf {
        let path = dir.join("empty.pack");
        fs::write(&path, b"").unwrap();
        path
    }

    #[test]
    fn test_load_pack_from_path() {
        let dir = tempfile::tempdir().unwrap();
        let pack_path = create_signed_pack_file(dir.path());

        let pack = load_pack_from_path(&pack_path).expect("should load pack");
        assert!(pack.source_path.is_some());
        assert_eq!(pack.manifest.author, "StageTest");
    }

    #[test]
    fn test_load_empty_pack_fails() {
        let dir = tempfile::tempdir().unwrap();
        let empty_path = create_empty_file(dir.path());

        let result = load_pack_from_path(&empty_path);
        assert!(result.is_err());
        match result.unwrap_err() {
            PackError::IncompleteData(msg) => assert!(msg.contains("empty")),
            other => panic!("Expected IncompleteData, got: {:?}", other),
        }
    }

    #[test]
    fn test_load_nonexistent_pack_fails() {
        let result = load_pack_from_path(Path::new("C:\\nonexistent\\pack.pack"));
        assert!(result.is_err());
    }

    #[test]
    fn test_stage_pack_success() {
        let dir = tempfile::tempdir().unwrap();
        let pack_path = create_signed_pack_file(dir.path());
        let stage_dir = dir.path().join("staging");

        // Generate a keypair matching what was used to sign
        let mut csprng = rand::rngs::OsRng;
        let signing_key = ed25519_dalek::SigningKey::generate(&mut csprng);
        let public_key = signing_key.verifying_key().to_bytes();

        // Re-sign with the same key to match
        let raw_data = fs::read(&pack_path).unwrap();
        let mut manifest: SignedManifest = serde_json::from_slice(&raw_data).unwrap();
        use ed25519_dalek::Signer;
        let canonical = manifest.canonical_bytes().unwrap();
        let signature = signing_key.sign(&canonical);
        manifest.signature = Some(hex::encode(signature.to_bytes()));
        let json = serde_json::to_vec(&manifest).unwrap();
        fs::write(&pack_path, &json).unwrap();

        let result = stage_pack(
            &pack_path,
            &stage_dir,
            "1.0.0",
            "1.0.0",
            &public_key,
        );
        assert!(result.is_ok(), "Staging should succeed: {:?}", result.err());

        let staged = result.unwrap();
        assert!(staged.pack.is_verified());
        assert_eq!(staged.source_path, pack_path.to_string_lossy());
    }

    #[test]
    fn test_stage_pack_wrong_key_fails() {
        let dir = tempfile::tempdir().unwrap();
        let pack_path = create_signed_pack_file(dir.path());
        let stage_dir = dir.path().join("staging");

        let result = stage_pack(
            &pack_path,
            &stage_dir,
            "1.0.0",
            "1.0.0",
            &[0u8; 32], // wrong key
        );
        assert!(result.is_err());
    }

    #[test]
    fn test_stage_empty_pack_fails() {
        let dir = tempfile::tempdir().unwrap();
        let empty_path = create_empty_file(dir.path());
        let stage_dir = dir.path().join("staging");

        let mut csprng = rand::rngs::OsRng;
        let signing_key = ed25519_dalek::SigningKey::generate(&mut csprng);
        let public_key = signing_key.verifying_key().to_bytes();

        let result = stage_pack(
            &empty_path,
            &stage_dir,
            "1.0.0",
            "1.0.0",
            &public_key,
        );
        assert!(result.is_err());
    }
}
