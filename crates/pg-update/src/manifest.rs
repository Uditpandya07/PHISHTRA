//! Signed update manifest schema and data models.
//!
//! Defines the `SignedManifest` struct and the supported pack types
//! for the Phishtra update system. Every signed update package
//! carries a manifest that describes its contents, compatibility, and
//! signature metadata.

use serde::{Deserialize, Serialize};

/// The type of content a pack carries.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub enum PackType {
    /// A set of detection rules for the rule engine.
    #[serde(rename = "rule")]
    RulePack,
    /// An offline ML model for the model score provider.
    #[serde(rename = "model")]
    ModelPack,
    /// A policy configuration pack that adjusts risk thresholds.
    #[serde(rename = "policy")]
    PolicyPack,
    /// A set of localisation strings for UI text.
    #[serde(rename = "localization")]
    LocalizationPack,
}

impl PackType {
    /// Returns the string label for a pack type.
    pub fn as_str(&self) -> &'static str {
        match self {
            PackType::RulePack => "rule",
            PackType::ModelPack => "model",
            PackType::PolicyPack => "policy",
            PackType::LocalizationPack => "localization",
        }
    }
}

/// A verifiable checksum entry describing a single resource within a pack.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ResourceChecksum {
    /// The relative file path of the resource within the pack.
    pub path: String,
    /// The SHA-256 hex-encoded hash of the resource file content.
    pub sha256: String,
}

/// Metadata describing the provenance of a signed pack.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProvenanceFields {
    /// URL or path to the source repository that produced this pack.
    #[serde(default)]
    pub source_repo: Option<String>,
    /// Git commit hash at which this pack was built.
    #[serde(default)]
    pub build_commit: Option<String>,
    /// Name or identifier of the reviewer who approved this pack.
    #[serde(default)]
    pub reviewer: Option<String>,
}

/// Compatibility constraints that a pack declares.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CompatibilityRange {
    /// Minimum app version that can consume this pack (inclusive).
    /// SemVer format (e.g., "1.0.0").
    pub min_app_version: String,
    /// Maximum app version that can consume this pack (inclusive).
    /// SemVer format (e.g., "2.0.0"). `None` means no upper bound.
    #[serde(default)]
    pub max_app_version: Option<String>,
    /// Minimum core engine semver required to load this pack.
    pub min_core_version: String,
}

/// The signed update manifest that accompanies every pack.
///
/// This manifest is serialised to JSON and bundled with the pack payload.
/// The signature covers the entire manifest and resource checksums so that
/// consumers can verify authenticity before activation.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SignedManifest {
    /// Manifest schema version (e.g., "1.0.0").
    pub manifest_version: String,
    /// The type of content in this pack.
    pub pack_type: PackType,
    /// Human-readable name of the author or organisation.
    pub author: String,
    /// ISO-8601 timestamp when this manifest was created.
    pub created_at: String,
    /// SemVer-compatible version range this pack targets.
    pub compatibility: CompatibilityRange,
    /// The minimum core engine semver required.
    pub min_core_version: String,
    /// Checksums for all resources included in this pack.
    pub checksums: Vec<ResourceChecksum>,
    /// The Ed25519 signature of the serialised manifest (without the signature field).
    ///
    /// The signature is computed over the canonical JSON representation of all
    /// fields preceding this one, serialised with deterministic key ordering.
    #[serde(default)]
    pub signature: Option<String>,
    /// The identifier of the signing key used (for key rotation tracking).
    #[serde(default)]
    pub signing_key_id: Option<String>,
    /// Provenance metadata about how this pack was built and reviewed.
    #[serde(default)]
    pub provenance: Option<ProvenanceFields>,
}

impl SignedManifest {
    /// Create a new unsigned manifest. The caller must call `set_signature()`
    /// after signing the canonical JSON.
    pub fn new(
        pack_type: PackType,
        author: String,
        created_at: String,
        compatibility: CompatibilityRange,
        checksums: Vec<ResourceChecksum>,
    ) -> Self {
        Self {
            manifest_version: "1.0.0".to_string(),
            pack_type,
            author,
            created_at,
            compatibility: compatibility.clone(),
            min_core_version: compatibility.min_core_version.clone(),
            checksums,
            signature: None,
            signing_key_id: None,
            provenance: None,
        }
    }

    /// Returns the canonical JSON representation of the manifest fields
    /// that should be signed. This excludes the `signature` field itself.
    pub fn canonical_bytes(&self) -> Result<Vec<u8>, serde_json::Error> {
        // Build a copy without the signature field for signing
        let signing_input = CanonicalManifest {
            manifest_version: &self.manifest_version,
            pack_type: &self.pack_type,
            author: &self.author,
            created_at: &self.created_at,
            compatibility: &self.compatibility,
            min_core_version: &self.min_core_version,
            checksums: &self.checksums,
            signing_key_id: &self.signing_key_id,
            provenance: &self.provenance,
        };
        serde_json::to_vec(&signing_input)
    }
}

/// A serialisable subset of `SignedManifest` used for computing the signature.
/// We exclude the `signature` field itself to support the sign-then-embed flow.
#[derive(Serialize)]
struct CanonicalManifest<'a> {
    manifest_version: &'a str,
    pack_type: &'a PackType,
    author: &'a str,
    created_at: &'a str,
    compatibility: &'a CompatibilityRange,
    min_core_version: &'a str,
    checksums: &'a [ResourceChecksum],
    #[serde(default)]
    signing_key_id: &'a Option<String>,
    #[serde(default)]
    provenance: &'a Option<ProvenanceFields>,
}

/// A report summarising the result of verifying a pack.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VerificationReport {
    /// Whether the pack passed all verification checks.
    pub verified: bool,
    /// The pack ID if verification succeeded.
    pub pack_id: Option<String>,
    /// The pack type as a string.
    pub pack_type: Option<String>,
    /// Pack version string.
    pub version: Option<String>,
    /// Human-readable list of verification steps and their outcomes.
    pub steps: Vec<VerificationStep>,
}

/// A single step within a verification report.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VerificationStep {
    /// Name of the verification check performed.
    pub check: String,
    /// Whether this check passed.
    pub passed: bool,
    /// Optional detail about the check outcome.
    pub detail: Option<String>,
}

impl VerificationReport {
    /// Create a new verification report.
    pub fn new(verified: bool) -> Self {
        Self {
            verified,
            pack_id: None,
            pack_type: None,
            version: None,
            steps: Vec::new(),
        }
    }

    /// Add a verification step to the report.
    pub fn add_step(&mut self, check: &str, passed: bool, detail: Option<String>) {
        self.steps.push(VerificationStep {
            check: check.to_string(),
            passed,
            detail,
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_manifest_new() {
        let compat = CompatibilityRange {
            min_app_version: "1.0.0".to_string(),
            max_app_version: None,
            min_core_version: "1.0.0".to_string(),
        };
        let checksums = vec![ResourceChecksum {
            path: "rules.json".to_string(),
            sha256: "abcdef".to_string(),
        }];
        let manifest = SignedManifest::new(
            PackType::RulePack,
            "Phishtra".to_string(),
            "2026-04-27T00:00:00Z".to_string(),
            compat,
            checksums,
        );
        assert_eq!(manifest.manifest_version, "1.0.0");
        assert_eq!(manifest.pack_type, PackType::RulePack);
        assert_eq!(manifest.author, "Phishtra");
        assert!(manifest.signature.is_none());
    }

    #[test]
    fn test_canonical_bytes_no_signature_field() {
        let compat = CompatibilityRange {
            min_app_version: "1.0.0".to_string(),
            max_app_version: None,
            min_core_version: "0.5.0".to_string(),
        };
        let checksums = vec![ResourceChecksum {
            path: "rules.bin".to_string(),
            sha256: "0123456789abcdef".to_string(),
        }];
        let manifest = SignedManifest::new(
            PackType::RulePack,
            "TestAuthor".to_string(),
            "2026-04-27T12:00:00Z".to_string(),
            compat,
            checksums,
        );
        let bytes = manifest.canonical_bytes().expect("should serialise");
        let json_str = String::from_utf8_lossy(&bytes);
        // The canonical form should not contain a signature field
        assert!(
            !json_str.contains("signature"),
            "Canonical bytes must not contain signature field"
        );
        assert!(
            json_str.contains("manifest_version"),
            "Should contain manifest_version"
        );
        assert!(json_str.contains("pack_type"), "Should contain pack_type");
    }

    #[test]
    fn test_pack_type_as_str() {
        assert_eq!(PackType::RulePack.as_str(), "rule");
        assert_eq!(PackType::ModelPack.as_str(), "model");
        assert_eq!(PackType::PolicyPack.as_str(), "policy");
        assert_eq!(PackType::LocalizationPack.as_str(), "localization");
    }

    #[test]
    fn test_verification_report() {
        let mut report = VerificationReport::new(true);
        report.pack_id = Some("test-pack".to_string());
        report.add_step(
            "signature_check",
            true,
            Some("Ed25519 signature valid".to_string()),
        );
        report.add_step("compatibility_check", true, None);
        assert!(report.verified);
        assert_eq!(report.steps.len(), 2);
        assert_eq!(report.pack_id.unwrap(), "test-pack");
    }

    #[test]
    fn test_verification_report_all_fail() {
        let mut report = VerificationReport::new(false);
        report.add_step(
            "signature_check",
            false,
            Some("Signature missing".to_string()),
        );
        assert!(!report.verified);
        assert_eq!(report.steps.len(), 1);
    }

    #[test]
    fn test_compatibility_range_defaults() {
        let compat = CompatibilityRange {
            min_app_version: "1.0.0".to_string(),
            max_app_version: None,
            min_core_version: "1.0.0".to_string(),
        };
        assert_eq!(compat.min_app_version, "1.0.0");
        assert!(compat.max_app_version.is_none());
        assert_eq!(compat.min_core_version, "1.0.0");
    }
}
