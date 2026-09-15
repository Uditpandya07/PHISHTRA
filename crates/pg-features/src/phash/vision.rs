//! Perceptual Pixel Hashing (pHash) analysis.
//!
//! Evaluates the visual similarity of a page screenshot against a pre-compiled
//! list of legitimate brand login page hashes (e.g. PayPal, Google) to identify
//! high-fidelity visual spoofing/impersonation.

use base64::engine::general_purpose::STANDARD;
use base64::Engine;
use img_hash::image::load_from_memory;
use img_hash::{HashAlg, HasherConfig, ImageHash};

/// Structure representing a pre-compiled legitimate brand signature.
pub struct BrandSignature {
    pub brand_name: &'static str,
    /// Hex-encoded string of the pre-computed pHash.
    pub hash_hex: &'static str,
}

/// Curated list of legitimate brand perceptual visual hashes.
pub const LEGITIMATE_BRAND_SIGNATURES: &[BrandSignature] = &[
    BrandSignature {
        brand_name: "paypal",
        // Dummy 8-byte hash (16 hex chars) representing the PayPal login screen visual signature.
        hash_hex: "8f83c13e70f0f0f0",
    },
    BrandSignature {
        brand_name: "google",
        hash_hex: "0f0f3c3c7878f0f0",
    },
    BrandSignature {
        brand_name: "microsoft",
        hash_hex: "aaaa5555aaaa5555",
    },
];

/// Helper to decode hex string into bytes.
fn hex_to_bytes(hex: &str) -> Vec<u8> {
    (0..hex.len())
        .step_by(2)
        .filter_map(|i| {
            if i + 2 <= hex.len() {
                u8::from_str_radix(&hex[i..i + 2], 16).ok()
            } else {
                None
            }
        })
        .collect()
}

/// Decodes a base64 screenshot, computes its perceptual hash, and checks if it
/// visually matches any known legitimate brand signatures.
///
/// Returns the matched brand name if the distance is below the threshold (e.g., <= 10).
pub fn detect_visual_spoofing(
    base64_screenshot: &str,
    distance_threshold: u32,
) -> Option<&'static str> {
    // 1. Decode base64 bytes
    // Strip header prefix if present (e.g. "data:image/png;base64,")
    let clean_base64 = if let Some(idx) = base64_screenshot.find("base64,") {
        &base64_screenshot[idx + 7..]
    } else {
        base64_screenshot
    };

    let img_bytes = match STANDARD.decode(clean_base64.trim()) {
        Ok(bytes) => bytes,
        Err(_) => return None,
    };

    // 2. Load dynamic image from memory (Constraint 4: Fail-closed / no unwrap)
    let img = match load_from_memory(&img_bytes) {
        Ok(i) => i,
        Err(_) => return None,
    };

    // 3. Compute perceptual hash
    let hasher = HasherConfig::new()
        .hash_alg(HashAlg::Gradient)
        .hash_size(8, 8)
        .to_hasher();

    let computed_hash = hasher.hash_image(&img);

    // 4. Compare distance against signatures
    for sig in LEGITIMATE_BRAND_SIGNATURES {
        let sig_bytes = hex_to_bytes(sig.hash_hex);
        if let Ok(sig_hash) = ImageHash::from_bytes(&sig_bytes) {
            let dist = computed_hash.dist(&sig_hash);
            if dist <= distance_threshold {
                return Some(sig.brand_name);
            }
        }
    }

    None
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Helper to get a dummy base64 PNG image string (1x1 pixel).
    fn get_dummy_png_base64() -> String {
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==".to_string()
    }

    #[test]
    fn test_invalid_base64_returns_none() {
        assert_eq!(detect_visual_spoofing("invalid-base64-string", 10), None);
    }

    #[test]
    fn test_mismatched_image_returns_none() {
        let base64_str = get_dummy_png_base64();
        // Should not match any of the brand signatures
        assert_eq!(detect_visual_spoofing(&base64_str, 10), None);
    }
}
