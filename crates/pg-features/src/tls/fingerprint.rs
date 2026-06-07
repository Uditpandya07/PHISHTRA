//! Passive TLS Fingerprinting feature extraction.
//!
//! Analyzes TLS metadata passed from the extension/client layer to identify
//! risk signals like newly-issued certificates or weak cipher suites without opening sockets.

use serde::{Deserialize, Serialize};

/// TLS metadata passed from the platform client/FFI layer.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct TlsMetadata {
    /// The common name or organization of the certificate issuer.
    pub issuer: String,
    /// Age of the certificate in hours since issuance.
    pub age_hours: u32,
    /// The TLS cipher suite string (e.g. TLS_AES_256_GCM_SHA384).
    pub cipher: String,
}

/// Extracted TLS risk features.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Default)]
pub struct TlsFeatures {
    /// Whether the certificate was issued recently (e.g., less than 72 hours ago).
    pub is_newly_issued: bool,
    /// Whether the certificate issuer is suspicious or empty (self-signed indicators).
    pub is_suspicious_issuer: bool,
    /// Whether a known weak cipher suite is used.
    pub has_weak_cipher: bool,
    /// An aggregated TLS risk score between 0.0 (safe) and 1.0 (highly risky).
    pub tls_risk_score: f64,
}

/// Analyzes TLS metadata and extracts risk signals.
pub fn analyze_tls_metadata(metadata: &TlsMetadata) -> TlsFeatures {
    let mut is_newly_issued = false;
    let mut is_suspicious_issuer = false;
    let mut has_weak_cipher = false;
    let mut score: f64 = 0.0;

    // 1. Newly issued check: certificates less than 72 hours old are high risk for phishing.
    if metadata.age_hours < 72 {
        is_newly_issued = true;
        score += 0.5;
    } else if metadata.age_hours < 168 {
        // Less than a week old still carries moderate risk
        score += 0.2;
    }

    // 2. Suspicious issuer check.
    let issuer_lower = metadata.issuer.to_lowercase();
    if issuer_lower.is_empty() 
        || issuer_lower.contains("self-signed") 
        || issuer_lower.contains("localhost") 
        || issuer_lower.contains("untrusted")
    {
        is_suspicious_issuer = true;
        score += 0.4;
    }

    // 3. Weak cipher suites.
    let cipher_upper = metadata.cipher.to_uppercase();
    if cipher_upper.is_empty()
        || cipher_upper.contains("RC4")
        || cipher_upper.contains("3DES")
        || cipher_upper.contains("DES")
        || cipher_upper.contains("MD5")
        || cipher_upper.contains("NULL")
        || cipher_upper.contains("EXPORT")
    {
        has_weak_cipher = true;
        score += 0.3;
    }

    // Bound the final score to [0.0, 1.0]
    let tls_risk_score = score.min(1.0);

    TlsFeatures {
        is_newly_issued,
        is_suspicious_issuer,
        has_weak_cipher,
        tls_risk_score,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_secure_modern_tls() {
        let meta = TlsMetadata {
            issuer: "DigiCert SHA2 Secure Server CA".to_string(),
            age_hours: 1000,
            cipher: "TLS_AES_256_GCM_SHA384".to_string(),
        };
        let features = analyze_tls_metadata(&meta);
        assert!(!features.is_newly_issued);
        assert!(!features.is_suspicious_issuer);
        assert!(!features.has_weak_cipher);
        assert_eq!(features.tls_risk_score, 0.0);
    }

    #[test]
    fn test_newly_issued_phishing_cert() {
        let meta = TlsMetadata {
            issuer: "Let's Encrypt".to_string(),
            age_hours: 12,
            cipher: "TLS_CHACHA20_POLY1305_SHA256".to_string(),
        };
        let features = analyze_tls_metadata(&meta);
        assert!(features.is_newly_issued);
        assert_eq!(features.tls_risk_score, 0.5);
    }

    #[test]
    fn test_self_signed_weak_cipher() {
        let meta = TlsMetadata {
            issuer: "Self-Signed Root".to_string(),
            age_hours: 24,
            cipher: "TLS_RSA_WITH_RC4_128_MD5".to_string(),
        };
        let features = analyze_tls_metadata(&meta);
        assert!(features.is_newly_issued);
        assert!(features.is_suspicious_issuer);
        assert!(features.has_weak_cipher);
        assert_eq!(features.tls_risk_score, 1.0); // capped at 1.0
    }
}
