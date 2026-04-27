//! Core pack data models for the `pg-update` crate.
//!
//! Defines the `Pack` struct that represents a loaded, verified pack ready
//! for use by the PhishGuard AI detection engine.

use serde::{Deserialize, Serialize};

use crate::manifest::{CompatibilityRange, PackType, ProvenanceFields, SignedManifest};

/// A loaded pack that has been at least partially verified.
///
/// A `Pack` contains the signed manifest, the raw pack data, and any
/// metadata extracted during loading. A pack must pass signature verification
/// before it can be activated.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Pack {
    /// The signed manifest describing this pack's contents.
    pub manifest: SignedManifest,
    /// Unique identifier for this pack (UUID format).
    pub pack_id: String,
    /// Semantic version of this specific pack.
    pub version: String,
    /// The type of content this pack carries.
    pub pack_type: PackType,
    /// Human-readable description of the pack's purpose.
    #[serde(default)]
    pub description: Option<String>,
    /// Compatibility constraints for this pack.
    pub compatibility: CompatibilityRange,
    /// The raw bytes of the pack data loaded from disk.
    /// This is the original file content for checksum verification.
    pub raw_data: Vec<u8>,
    /// Whether the pack's signature has been verified.
    pub verified: bool,
    /// The file path the pack was loaded from.
    pub source_path: Option<String>,
    /// Metadata about this pack's provenance.
    #[serde(default)]
    pub provenance: Option<ProvenanceFields>,
}

impl Pack {
    /// Create a new `Pack` from a manifest and raw data.
    pub fn new(
        manifest: SignedManifest,
        pack_id: String,
        version: String,
        pack_type: PackType,
        description: Option<String>,
        raw_data: Vec<u8>,
    ) -> Self {
        let compatibility = manifest.compatibility.clone();
        let provenance = manifest.provenance.clone();
        Self {
            manifest,
            pack_id,
            version,
            pack_type,
            description,
            compatibility,
            raw_data,
            verified: false,
            source_path: None,
            provenance,
        }
    }

    /// Mark this pack as verified.
    pub fn mark_verified(&mut self) {
        self.verified = true;
    }

    /// Returns `true` if the pack has been verified.
    pub fn is_verified(&self) -> bool {
        self.verified
    }
}

/// Pack metadata stored in the active pack registry.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PackMetadata {
    /// Unique pack identifier.
    pub pack_id: String,
    /// Pack type.
    pub pack_type: PackType,
    /// Semantic version.
    pub version: String,
    /// ISO-8601 timestamp of activation.
    pub activation_date: String,
    /// Whether a rollback candidate exists for this pack type.
    pub rollback_available: bool,
    /// Author of the pack.
    #[serde(default)]
    pub author: Option<String>,
    /// Description of the pack.
    #[serde(default)]
    pub description: Option<String>,
    /// File path where the active pack is stored.
    pub active_path: Option<String>,
}

/// A pack that has been staged and is ready for activation.
#[derive(Debug, Clone)]
pub struct StagedPack {
    /// The pack that was loaded from the staging directory.
    pub pack: Pack,
    /// The directory path where the staged data lives.
    pub stage_dir: String,
    /// The original source file path.
    pub source_path: String,
}

/// A pack that has been activated and is in use.
#[derive(Debug, Clone)]
pub struct ActivePack {
    /// The underlying pack data.
    pub pack: Pack,
    /// The directory path where the active data lives.
    pub active_dir: String,
    /// Metadata for the pack registry.
    pub metadata: PackMetadata,
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::manifest::{CompatibilityRange, PackType, SignedManifest};

    fn make_test_manifest() -> SignedManifest {
        let compat = CompatibilityRange {
            min_app_version: "1.0.0".to_string(),
            max_app_version: None,
            min_core_version: "1.0.0".to_string(),
        };
        SignedManifest::new(
            PackType::RulePack,
            "Test".to_string(),
            "2026-04-27T00:00:00Z".to_string(),
            compat,
            vec![],
        )
    }

    #[test]
    fn test_pack_new() {
        let manifest = make_test_manifest();
        let pack = Pack::new(
            manifest,
            "test-pack".to_string(),
            "1.0.0".to_string(),
            PackType::RulePack,
            Some("Test pack".to_string()),
            vec![0, 1, 2, 3],
        );
        assert_eq!(pack.pack_id, "test-pack");
        assert_eq!(pack.version, "1.0.0");
        assert!(!pack.verified);
        assert_eq!(pack.raw_data.len(), 4);
    }

    #[test]
    fn test_pack_verify_mark() {
        let manifest = make_test_manifest();
        let mut pack = Pack::new(
            manifest,
            "test-pack".to_string(),
            "1.0.0".to_string(),
            PackType::RulePack,
            None,
            vec![],
        );
        assert!(!pack.is_verified());
        pack.mark_verified();
        assert!(pack.is_verified());
    }

    #[test]
    fn test_pack_metadata() {
        let metadata = PackMetadata {
            pack_id: "meta-pack".to_string(),
            pack_type: PackType::ModelPack,
            version: "2.0.0".to_string(),
            activation_date: "2026-04-27T12:00:00Z".to_string(),
            rollback_available: true,
            author: Some("PhishGuard".to_string()),
            description: Some("ML model v2".to_string()),
            active_path: Some("/data/packs/model-v2".to_string()),
        };
        assert_eq!(metadata.pack_id, "meta-pack");
        assert!(metadata.rollback_available);
        assert_eq!(metadata.pack_type, PackType::ModelPack);
    }

    #[test]
    fn test_staged_pack() {
        let manifest = make_test_manifest();
        let pack = Pack::new(
            manifest,
            "staged-pack".to_string(),
            "1.0.0".to_string(),
            PackType::PolicyPack,
            None,
            vec![],
        );
        let staged = StagedPack {
            pack,
            stage_dir: "/tmp/stage/pack-123".to_string(),
            source_path: "/tmp/download/signed-pack.bin".to_string(),
        };
        assert_eq!(staged.pack.pack_id, "staged-pack");
        assert_eq!(staged.stage_dir, "/tmp/stage/pack-123");
    }

    #[test]
    fn test_active_pack() {
        let manifest = make_test_manifest();
        let pack = Pack::new(
            manifest,
            "active-pack".to_string(),
            "1.0.0".to_string(),
            PackType::RulePack,
            None,
            vec![],
        );
        let metadata = PackMetadata {
            pack_id: "active-pack".to_string(),
            pack_type: PackType::RulePack,
            version: "1.0.0".to_string(),
            activation_date: "2026-04-27T12:00:00Z".to_string(),
            rollback_available: false,
            author: None,
            description: None,
            active_path: Some("/data/packs/active".to_string()),
        };
        let active = ActivePack {
            pack,
            active_dir: "/data/packs/active".to_string(),
            metadata,
        };
        assert_eq!(active.pack.pack_id, "active-pack");
        assert_eq!(active.metadata.activation_date, "2026-04-27T12:00:00Z");
    }
}
