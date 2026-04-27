//! Security posture feature extraction.
//!
//! This module extracts features related to the security posture of a URL,
//! including protocol usage, credential presence, IP literal detection,
//! unusual port analysis, and file download indicators.

use crate::models::SecurityPostureFeatures;
use pg_url::models::NormalizedUrl;

/// Common file download extensions that indicate a direct file download.
const DOWNLOAD_EXTENSIONS: &[&str] = &[
    ".exe", ".msi", ".bat", ".cmd", ".scr", ".ps1",
    ".zip", ".rar", ".7z", ".tar", ".gz",
    ".apk", ".ipa", ".xapk",
    ".doc", ".docm", ".xls", ".xlsm", ".ppt", ".pptm",
    ".pdf",
    ".jar",
    ".dmg", ".pkg",
    ".iso",
    ".vbs", ".js", ".wsf",
    ".bin", ".sh",
];

/// Unusual ports that deviate from standard HTTP/HTTPS and common service ports.
/// Common ports (1-1023 well-known) are not flagged; only unusual high ports
/// or service-specific ports used in phishing are flagged.
const UNUSUAL_PORTS: &[u16] = &[
    // Commonly seen in phishing/suspicious URLs
    25,   // SMTP
    110,  // POP3
    143,  // IMAP
    4433, // Non-standard HTTPS
    4443, // Non-standard HTTPS
    8081, // Common alternative HTTP
    8443, // Common alternative HTTPS
    8888, // Common alternative HTTP
    9090, // Common alternative HTTP
    10000, // Common admin panel port
    31337, // Elite port (hacker culture)
];

/// Extract security posture features from a normalized URL.
///
/// Analyzes the protocol, authority component, and path for security-relevant
/// signals that indicate the URL's overall security posture.
pub fn extract_security_features(url: &NormalizedUrl) -> SecurityPostureFeatures {
    let scheme = &url.scheme;
    let host = &url.normalized_host;
    let path = &url.normalized_path;
    let domain_info = &url.domain_info;

    let is_https = url.is_https;
    let has_credentials = url.has_credentials;
    let is_ip_literal_host = domain_info.is_ip_literal;
    let is_localhost = domain_info.is_localhost;

    // Determine if port is unusual
    let has_unusual_port = url.port.map_or(false, |p| {
        match (is_https, p) {
            // Standard ports are not unusual
            (_, 80) if !is_https => false,
            (_, 443) if is_https => false,
            _ => UNUSUAL_PORTS.contains(&p) || (p > 1024 && p != 8080 && p != 3000 && p != 5000 && p != 8000),
        }
    });

    let unusual_port = if has_unusual_port { url.port } else { None };

    // Detect intranet-like names (single label with no dots, not localhost, not IP)
    let is_intranet_like = {
        !host.is_empty()
            && !host.contains('.')
            && !is_localhost
            && !is_ip_literal_host
    };

    // Detect file download paths
    let is_file_download_like = DOWNLOAD_EXTENSIONS.iter().any(|ext| {
        path.to_lowercase().ends_with(ext)
            || path.to_lowercase().contains(&format!("/dl/"))
            || path.to_lowercase().contains(&format!("/download"))
            || path.to_lowercase().contains(&format!("/file"))
    });

    // Detect insecure form (HTTP for what looks like a sensitive page)
    let is_insecure_form = !is_https && (
        url.normalized_path.to_lowercase().contains("login")
            || url.normalized_path.to_lowercase().contains("signin")
            || url.normalized_path.to_lowercase().contains("payment")
            || url.normalized_path.to_lowercase().contains("checkout")
            || url.normalized_path.to_lowercase().contains("account")
            || url.normalized_path.to_lowercase().contains("password")
    );

    SecurityPostureFeatures {
        is_https,
        has_credentials,
        is_ip_literal_host,
        has_unusual_port,
        unusual_port,
        is_localhost,
        is_intranet_like,
        is_file_download_like,
        is_insecure_form,
        scheme: scheme.clone(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use pg_url::normalize_url;

    fn normalize(url: &str) -> NormalizedUrl {
        normalize_url(url).expect("test URL should parse")
    }

    #[test]
    fn test_https_url() {
        let url = normalize("https://example.com/path");
        let features = extract_security_features(&url);
        assert!(features.is_https);
        assert!(!features.has_credentials);
        assert!(!features.is_ip_literal_host);
        assert!(!features.has_unusual_port);
        assert!(!features.is_localhost);
    }

    #[test]
    fn test_http_url() {
        let url = normalize("http://example.com/path");
        let features = extract_security_features(&url);
        assert!(!features.is_https);
        assert_eq!(features.scheme, "http");
    }

    #[test]
    fn test_url_with_credentials() {
        let url = normalize("https://user:pass@example.com/login");
        let features = extract_security_features(&url);
        assert!(features.has_credentials);
    }

    #[test]
    fn test_ip_literal_host() {
        let url = normalize("http://192.168.1.1/admin");
        let features = extract_security_features(&url);
        assert!(features.is_ip_literal_host);
    }

    #[test]
    fn test_localhost() {
        let url = normalize("http://localhost:3000");
        let features = extract_security_features(&url);
        assert!(features.is_localhost);
    }

    #[test]
    fn test_unusual_port() {
        let url = normalize("http://example.com:8081/admin");
        let features = extract_security_features(&url);
        assert!(features.has_unusual_port);
        assert_eq!(features.unusual_port, Some(8081));
    }

    #[test]
    fn test_standard_port_not_unusual() {
        let url = normalize("https://example.com:443/path");
        let features = extract_security_features(&url);
        assert!(!features.has_unusual_port);
        assert_eq!(features.unusual_port, None);
    }

    #[test]
    fn test_http_8080_not_unusual() {
        let url = normalize("http://example.com:8080/path");
        let features = extract_security_features(&url);
        assert!(!features.has_unusual_port); // 8080 is common
        assert_eq!(features.unusual_port, None);
    }

    #[test]
    fn test_file_download_dot_exe() {
        let url = normalize("https://example.com/setup.exe");
        let features = extract_security_features(&url);
        assert!(features.is_file_download_like);
    }

    #[test]
    fn test_file_download_zip() {
        let url = normalize("https://example.com/files/archive.zip");
        let features = extract_security_features(&url);
        assert!(features.is_file_download_like);
    }

    #[test]
    fn test_non_download_path() {
        let url = normalize("https://example.com/about");
        let features = extract_security_features(&url);
        assert!(!features.is_file_download_like);
    }

    #[test]
    fn test_insecure_form() {
        let url = normalize("http://example.com/login");
        let features = extract_security_features(&url);
        assert!(features.is_insecure_form);
    }

    #[test]
    fn test_intranet_like() {
        let url = normalize("https://intranet/login");
        let features = extract_security_features(&url);
        assert!(features.is_intranet_like);
    }

    #[test]
    fn test_not_intranet_like() {
        let url = normalize("https://example.com/login");
        let features = extract_security_features(&url);
        assert!(!features.is_intranet_like);
    }
}
