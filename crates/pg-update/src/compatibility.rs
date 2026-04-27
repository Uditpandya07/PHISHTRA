//! Version compatibility checking for packs.
//!
//! Validates that a pack is compatible with the current application and
//! core engine versions before activation.

use crate::errors::PackError;
use crate::manifest::{CompatibilityRange, PackType};
use crate::models::Pack;

/// Check whether a pack is compatible with the given app and core versions.
///
/// Returns `Ok(())` if the pack is compatible, or a `PackError::VersionMismatch`
/// describing the incompatibility.
///
/// # Arguments
///
/// * `pack` - The pack to check compatibility for.
/// * `app_version` - The current application version (semver).
/// * `core_version` - The current core engine version (semver).
pub fn check_compatibility(
    pack: &Pack,
    app_version: &str,
    core_version: &str,
) -> Result<(), PackError> {
    let compat = &pack.compatibility;

    // Check min_app_version constraint
    if !is_semver_gte(app_version, &compat.min_app_version) {
        return Err(PackError::VersionMismatch(format!(
            "App version {} is below pack minimum requirement {}",
            app_version, compat.min_app_version
        )));
    }

    // Check max_app_version constraint (if set)
    if let Some(ref max) = compat.max_app_version {
        if !is_semver_lte(app_version, max) {
            return Err(PackError::VersionMismatch(format!(
                "App version {} exceeds pack maximum {}",
                app_version, max
            )));
        }
    }

    // Check min_core_version constraint
    if !is_semver_gte(core_version, &compat.min_core_version) {
        return Err(PackError::VersionMismatch(format!(
            "Core version {} is below pack minimum requirement {}",
            core_version, compat.min_core_version
        )));
    }

    // Check pack-specific manifest min_core_version
    if !is_semver_gte(core_version, &pack.manifest.min_core_version) {
        return Err(PackError::VersionMismatch(format!(
            "Core version {} is below manifest minimum requirement {}",
            core_version, pack.manifest.min_core_version
        )));
    }

    Ok(())
}

/// Check whether a pack is compatible based on its `CompatibilityRange`.
///
/// This is a convenience overload that works directly with the range
/// struct rather than a full `Pack`.
pub fn check_range_compatibility(
    compat: &CompatibilityRange,
    app_version: &str,
    core_version: &str,
    pack_type: PackType,
) -> Result<(), PackError> {
    if !is_semver_gte(app_version, &compat.min_app_version) {
        return Err(PackError::VersionMismatch(format!(
            "App version {} is below pack minimum requirement {} for {:?} pack",
            app_version, compat.min_app_version, pack_type
        )));
    }

    if let Some(ref max) = compat.max_app_version {
        if !is_semver_lte(app_version, max) {
            return Err(PackError::VersionMismatch(format!(
                "App version {} exceeds pack maximum {} for {:?} pack",
                app_version, max, pack_type
            )));
        }
    }

    if !is_semver_gte(core_version, &compat.min_core_version) {
        return Err(PackError::VersionMismatch(format!(
            "Core version {} is below pack minimum requirement {} for {:?} pack",
            core_version, compat.min_core_version, pack_type
        )));
    }

    Ok(())
}

/// Compare two semver strings: returns `true` if `version >= required`.
///
/// Performs a simple numeric comparison on the major.minor.patch components.
/// Does not handle pre-release or build metadata.
fn is_semver_gte(version: &str, required: &str) -> bool {
    parse_semver(version) >= parse_semver(required)
}

/// Compare two semver strings: returns `true` if `version <= required`.
fn is_semver_lte(version: &str, required: &str) -> bool {
    parse_semver(version) <= parse_semver(required)
}

/// Parse a semver string into a comparable tuple.
fn parse_semver(version: &str) -> (u64, u64, u64) {
    let parts: Vec<&str> = version.splitn(3, '.').collect();
    let major = parts.first().and_then(|s| s.parse().ok()).unwrap_or(0);
    let minor = parts.get(1).and_then(|s| s.parse().ok()).unwrap_or(0);
    let patch = parts.get(2).and_then(|s| s.parse().ok()).unwrap_or(0);
    (major, minor, patch)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::manifest::{CompatibilityRange, PackType, SignedManifest};
    use crate::models::Pack;

    fn make_compatible_pack(min_app: &str, max_app: Option<&str>, min_core: &str) -> Pack {
        let compat = CompatibilityRange {
            min_app_version: min_app.to_string(),
            max_app_version: max_app.map(|s| s.to_string()),
            min_core_version: min_core.to_string(),
        };
        let manifest = SignedManifest::new(
            PackType::RulePack,
            "Test".to_string(),
            "2026-04-27T00:00:00Z".to_string(),
            compat.clone(),
            vec![],
        );
        Pack::new(
            manifest,
            "compat-test".to_string(),
            "1.0.0".to_string(),
            PackType::RulePack,
            None,
            vec![],
        )
    }

    #[test]
    fn test_compatible_pack() {
        let pack = make_compatible_pack("1.0.0", None, "0.5.0");
        assert!(check_compatibility(&pack, "1.5.0", "1.0.0").is_ok());
    }

    #[test]
    fn test_compatible_exact_version() {
        let pack = make_compatible_pack("1.0.0", None, "1.0.0");
        assert!(check_compatibility(&pack, "1.0.0", "1.0.0").is_ok());
    }

    #[test]
    fn test_app_version_too_low() {
        let pack = make_compatible_pack("2.0.0", None, "0.5.0");
        let result = check_compatibility(&pack, "1.0.0", "1.0.0");
        assert!(result.is_err());
        match result.unwrap_err() {
            PackError::VersionMismatch(msg) => assert!(msg.contains("below pack minimum")),
            other => panic!("Expected VersionMismatch, got: {:?}", other),
        }
    }

    #[test]
    fn test_app_version_too_high() {
        let pack = make_compatible_pack("1.0.0", Some("2.0.0"), "0.5.0");
        let result = check_compatibility(&pack, "3.0.0", "1.0.0");
        assert!(result.is_err());
        match result.unwrap_err() {
            PackError::VersionMismatch(msg) => assert!(msg.contains("exceeds pack maximum")),
            other => panic!("Expected VersionMismatch, got: {:?}", other),
        }
    }

    #[test]
    fn test_core_version_too_low() {
        let pack = make_compatible_pack("1.0.0", None, "2.0.0");
        let result = check_compatibility(&pack, "1.5.0", "1.0.0");
        assert!(result.is_err());
        match result.unwrap_err() {
            PackError::VersionMismatch(msg) => assert!(msg.contains("Core version")),
            other => panic!("Expected VersionMismatch, got: {:?}", other),
        }
    }

    #[test]
    fn test_range_compatibility() {
        let compat = CompatibilityRange {
            min_app_version: "1.0.0".to_string(),
            max_app_version: None,
            min_core_version: "1.0.0".to_string(),
        };
        assert!(check_range_compatibility(&compat, "1.0.0", "1.0.0", PackType::RulePack).is_ok());
        assert!(check_range_compatibility(&compat, "2.0.0", "1.0.0", PackType::RulePack).is_ok());
        assert!(check_range_compatibility(&compat, "0.9.0", "1.0.0", PackType::RulePack).is_err());
    }

    #[test]
    fn test_semver_parse_edge_cases() {
        assert_eq!(parse_semver("1.0.0"), (1, 0, 0));
        assert_eq!(parse_semver("0.0.0"), (0, 0, 0));
        assert_eq!(parse_semver("999.888.777"), (999, 888, 777));
        assert_eq!(parse_semver("invalid"), (0, 0, 0));
        assert_eq!(parse_semver("1.2"), (1, 2, 0));
        assert_eq!(parse_semver("1"), (1, 0, 0));
    }

    #[test]
    fn test_compatibility_with_max_boundary() {
        let pack = make_compatible_pack("1.0.0", Some("1.0.0"), "1.0.0");
        assert!(check_compatibility(&pack, "1.0.0", "1.0.0").is_ok());
        let result = check_compatibility(&pack, "1.0.1", "1.0.0");
        assert!(result.is_err());
    }

    #[test]
    fn test_range_edge_cases() {
        let compat = CompatibilityRange {
            min_app_version: "0.0.1".to_string(),
            max_app_version: Some("0.0.1".to_string()),
            min_core_version: "0.0.1".to_string(),
        };
        assert!(check_range_compatibility(&compat, "0.0.1", "0.0.1", PackType::ModelPack).is_ok());
        assert!(check_range_compatibility(&compat, "0.0.2", "0.0.1", PackType::ModelPack).is_err());
    }
}
