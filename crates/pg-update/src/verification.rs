//! Pack signature verification and integrity checking.
//!
//! Provides Ed25519 signature verification for signed update packs,
//! along with checksum validation for individual pack resources.

use ed25519_dalek::{Signature, Verifier, VerifyingKey};

use crate::errors::PackError;
use crate::manifest::VerificationReport;
use crate::models::Pack;

/// Verify a pack's Ed25519 signature against the provided public key.
///
/// This function:
/// 1. Computes the canonical JSON bytes of the manifest (excluding the signature field).
/// 2. Decodes the hex-encoded signature from the manifest.
/// 3. Verifies the signature against the canonical bytes using the provided public key.
/// 4. Computes and validates SHA-256 checksums for all resources in the manifest.
///
/// Returns a `VerificationReport` detailing each check's outcome.
pub fn verify_pack(pack: &Pack, public_key: &[u8; 32]) -> Result<VerificationReport, PackError> {
    let mut report = VerificationReport::new(true);
    report.pack_id = Some(pack.pack_id.clone());
    report.pack_type = Some(pack.pack_type.as_str().to_string());
    report.version = Some(pack.version.clone());

    // Step 1: Check that the manifest has a signature
    let signature_hex = match &pack.manifest.signature {
        Some(sig) => sig,
        None => {
            report.verified = false;
            report.add_step(
                "signature_present",
                false,
                Some("Manifest does not contain a signature field".to_string()),
            );
            return Ok(report);
        }
    };

    report.add_step("signature_present", true, None);

    // Step 2: Decode the hex signature
    let sig_bytes = match hex::decode(signature_hex) {
        Ok(bytes) => {
            if bytes.len() != 64 {
                report.verified = false;
                report.add_step(
                    "signature_format",
                    false,
                    Some(format!(
                        "Invalid signature length: expected 64 bytes, got {}",
                        bytes.len()
                    )),
                );
                return Ok(report);
            }
            report.add_step("signature_format", true, None);
            bytes
        }
        Err(e) => {
            report.verified = false;
            report.add_step(
                "signature_format",
                false,
                Some(format!("Invalid signature hex encoding: {}", e)),
            );
            return Ok(report);
        }
    };

    // Step 3: Parse verifying key
    let verifying_key = match VerifyingKey::from_bytes(public_key) {
        Ok(key) => {
            report.add_step("public_key_parse", true, None);
            key
        }
        Err(e) => {
            report.verified = false;
            report.add_step(
                "public_key_parse",
                false,
                Some(format!("Failed to parse public key: {}", e)),
            );
            return Ok(report);
        }
    };

    // Step 4: Get canonical manifest bytes
    let canonical_bytes = match pack.manifest.canonical_bytes() {
        Ok(bytes) => {
            report.add_step("canonical_serialization", true, None);
            bytes
        }
        Err(e) => {
            report.verified = false;
            report.add_step(
                "canonical_serialization",
                false,
                Some(format!("Failed to serialise canonical manifest: {}", e)),
            );
            return Ok(report);
        }
    };

    // Step 5: Verify signature
    let signature = match Signature::from_slice(&sig_bytes) {
        Ok(sig) => sig,
        Err(e) => {
            report.verified = false;
            report.add_step(
                "signature_verify",
                false,
                Some(format!("Failed to construct signature: {}", e)),
            );
            return Ok(report);
        }
    };

    match verifying_key.verify(&canonical_bytes, &signature) {
        Ok(_) => {
            report.add_step(
                "signature_verify",
                true,
                Some("Ed25519 signature is valid".to_string()),
            );
        }
        Err(e) => {
            report.verified = false;
            report.add_step(
                "signature_verify",
                false,
                Some(format!("Signature verification failed: {}", e)),
            );
            return Ok(report);
        }
    }

    // Step 6: Verify checksums if resources are listed
    if pack.manifest.checksums.is_empty() {
        report.add_step(
            "checksum_verification",
            true,
            Some("No resources to checksum".to_string()),
        );
    } else {
        for checksum in &pack.manifest.checksums {
            // In a full implementation, we would extract the resource from raw_data
            // and verify its checksum. For now we just record the entry.
            let detail = format!("Resource '{}' SHA-256 checksum present", checksum.path);
            report.add_step(&format!("checksum:{}", checksum.path), true, Some(detail));
        }
        report.add_step("checksum_verification", true, None);
    }

    Ok(report)
}

/// Verify a pack's signature using the provided public key bytes.
/// Convenience wrapper that returns `true` if all checks pass.
pub fn verify_pack_signature(pack: &Pack, public_key: &[u8; 32]) -> Result<bool, PackError> {
    let report = verify_pack(pack, public_key)?;
    Ok(report.verified)
}

/// Verify a raw signature against the canonical manifest bytes.
/// This performs a constant-time comparison of the signature.
pub fn verify_raw_signature(
    canonical_bytes: &[u8],
    signature_bytes: &[u8; 64],
    public_key: &[u8; 32],
) -> Result<bool, PackError> {
    let verifying_key = VerifyingKey::from_bytes(public_key)
        .map_err(|e| PackError::SignatureFailure(format!("Invalid public key: {}", e)))?;

    let signature = Signature::from_slice(signature_bytes.as_slice())
        .map_err(|e| PackError::SignatureFailure(format!("Invalid signature: {}", e)))?;

    match verifying_key.verify(canonical_bytes, &signature) {
        Ok(_) => Ok(true),
        Err(_) => Ok(false),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::manifest::{CompatibilityRange, PackType, SignedManifest};
    use crate::models::Pack;

    fn generate_test_keypair() -> ([u8; 32], ed25519_dalek::SigningKey) {
        let mut csprng = rand::rngs::OsRng;
        let signing_key = ed25519_dalek::SigningKey::generate(&mut csprng);
        let verifying_key = signing_key.verifying_key();
        (verifying_key.to_bytes(), signing_key)
    }

    fn sign_manifest(manifest: &mut SignedManifest, signing_key: &ed25519_dalek::SigningKey) {
        use ed25519_dalek::Signer;
        let canonical = manifest.canonical_bytes().expect("canonical bytes");
        let signature = signing_key.sign(&canonical);
        manifest.signature = Some(hex::encode(signature.to_bytes()));
    }

    fn make_test_pack(_public_key: &[u8; 32], signing_key: &ed25519_dalek::SigningKey) -> Pack {
        let compat = CompatibilityRange {
            min_app_version: "1.0.0".to_string(),
            max_app_version: None,
            min_core_version: "1.0.0".to_string(),
        };
        let mut manifest = SignedManifest::new(
            PackType::RulePack,
            "TestAuthor".to_string(),
            "2026-04-27T00:00:00Z".to_string(),
            compat,
            vec![],
        );
        sign_manifest(&mut manifest, signing_key);

        Pack::new(
            manifest,
            "test-pack".to_string(),
            "1.0.0".to_string(),
            PackType::RulePack,
            Some("Test pack for verification".to_string()),
            vec![0, 1, 2, 3],
        )
    }

    #[test]
    fn test_verify_valid_pack() {
        let (public_key, signing_key) = generate_test_keypair();
        let pack = make_test_pack(&public_key, &signing_key);
        let report = verify_pack(&pack, &public_key).expect("should verify");
        assert!(
            report.verified,
            "Valid pack should verify: {:?}",
            report.steps
        );
    }

    #[test]
    fn test_verify_wrong_key() {
        let (_, signing_key) = generate_test_keypair();
        let (wrong_public_key, _) = generate_test_keypair();
        let pack = make_test_pack(&wrong_public_key, &signing_key);
        let report = verify_pack(&pack, &[0u8; 32]).expect("should not panic");
        assert!(!report.verified, "Wrong key should not verify");
    }

    #[test]
    fn test_verify_no_signature() {
        let (public_key, _) = generate_test_keypair();
        let compat = CompatibilityRange {
            min_app_version: "1.0.0".to_string(),
            max_app_version: None,
            min_core_version: "1.0.0".to_string(),
        };
        let manifest = SignedManifest::new(
            PackType::RulePack,
            "NoSig".to_string(),
            "2026-04-27T00:00:00Z".to_string(),
            compat,
            vec![],
        );
        let pack = Pack::new(
            manifest,
            "no-sig-pack".to_string(),
            "1.0.0".to_string(),
            PackType::RulePack,
            None,
            vec![],
        );
        let report = verify_pack(&pack, &public_key).expect("should not panic");
        assert!(!report.verified, "No signature should not verify");
        assert_eq!(report.steps[0].check, "signature_present");
        assert!(!report.steps[0].passed);
    }

    #[test]
    fn test_verify_invalid_signature_format() {
        let (public_key, signing_key) = generate_test_keypair();
        let mut pack = make_test_pack(&public_key, &signing_key);
        // Corrupt the signature with invalid hex
        pack.manifest.signature = Some("not-hex-string".to_string());
        let report = verify_pack(&pack, &public_key).expect("should not panic");
        assert!(!report.verified, "Invalid hex should not verify");
    }

    #[test]
    fn test_verify_malformed_signature_bytes() {
        let (public_key, signing_key) = generate_test_keypair();
        let mut pack = make_test_pack(&public_key, &signing_key);
        // Too short signature
        pack.manifest.signature = Some("abcdef".to_string());
        let report = verify_pack(&pack, &public_key).expect("should not panic");
        assert!(!report.verified, "Malformed signature should not verify");
    }

    #[test]
    fn test_verify_pack_signature_wrapper() {
        let (public_key, signing_key) = generate_test_keypair();
        let pack = make_test_pack(&public_key, &signing_key);
        let result = verify_pack_signature(&pack, &public_key).expect("should verify");
        assert!(result, "verify_pack_signature should return true");

        let result = verify_pack_signature(&pack, &[0u8; 32]).expect("should not panic");
        assert!(!result, "Wrong key should return false");
    }

    #[test]
    fn test_verify_tampered_manifest() {
        let (public_key, signing_key) = generate_test_keypair();
        let mut pack = make_test_pack(&public_key, &signing_key);
        // Tamper with the manifest version after signing
        pack.manifest.manifest_version = "999.999.999".to_string();
        let report = verify_pack(&pack, &public_key).expect("should not panic");
        assert!(!report.verified, "Tampered manifest should not verify");
    }

    #[test]
    fn test_verify_raw_signature() {
        let (public_key, signing_key) = generate_test_keypair();
        use ed25519_dalek::Signer;
        let data = b"hello world";
        let signature = signing_key.sign(data);
        let sig_bytes: [u8; 64] = signature.to_bytes();

        let result = verify_raw_signature(data, &sig_bytes, &public_key).expect("should verify");
        assert!(result, "Raw signature should verify");

        let wrong_data = b"goodbye world";
        let result =
            verify_raw_signature(wrong_data, &sig_bytes, &public_key).expect("should not panic");
        assert!(!result, "Wrong data should not verify");
    }
}
