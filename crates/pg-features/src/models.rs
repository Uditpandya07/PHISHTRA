//! Feature data models for the `pg-features` crate.
//!
//! This module defines all structured feature types extracted from
//! normalized URLs. These features form the deterministic signal set
//! consumed by rule matching, policy decisions, and explanation generation.
//!
//! # Design Principles
//!
//! - **Deterministic**: Same input always produces same feature set.
//! - **Stable serialization**: Feature snapshots can be compared across runs.
//! - **Privacy-preserving**: Raw credential values are never included in features.
//! - **No network calls**: Feature extraction is purely local computation.

use serde::{Deserialize, Serialize};

/// Page-level DOM and form signals (booleans and counts only; no page text or form values).
#[cfg(feature = "page-signals")]
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct PageSignals {
    /// Whether the page contains at least one password input field.
    #[serde(default)]
    pub has_password_input: bool,
    /// Whether any form submits credentials to a different host/registrable domain.
    #[serde(default)]
    pub form_action_host_mismatch: bool,
    /// Whether the page title references a brand that mismatches the URL host.
    #[serde(default)]
    pub brand_in_title_mismatch: bool,
    /// Number of password input fields observed.
    #[serde(default)]
    pub password_input_count: usize,
    /// Number of forms targeting an external host.
    #[serde(default)]
    pub external_form_count: usize,
}

/// The complete set of features extracted from a normalized URL.
///
/// This is the top-level feature container returned by the extraction API.
/// All feature categories are present in every result; empty/missing
/// categories use sensible defaults (empty vectors, zero counts, false flags).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct UrlFeatures {
    /// Features derived from domain structure.
    pub domain: DomainFeatures,
    /// Features derived from lexical properties.
    pub lexical: LexicalFeatures,
    /// Features derived from suspicious token presence.
    pub tokens: TokenFeatures,
    /// Features derived from security posture.
    pub security: SecurityPostureFeatures,
    /// Features derived from redirect and URL shortener patterns.
    pub redirect: RedirectFeatures,
    /// Features derived from IDN, punycode, and homograph analysis.
    pub homograph: HomographFeatures,
    /// Contextual features from the scan source.
    pub context: ContextFeatures,
}

/// Domain structure features extracted from the host component.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct DomainFeatures {
    /// The registrable domain (eTLD+1), if determinable.
    pub registrable_domain: Option<String>,
    /// The number of subdomain levels (0 for apex domains).
    pub subdomain_count: usize,
    /// Total number of labels in the domain (labels = host split by '.').
    pub label_count: usize,
    /// Maximum length of any single label.
    pub max_label_length: usize,
    /// Ratio of digit characters in the domain labels.
    pub digit_ratio: f64,
    /// Ratio of hyphen characters in the domain labels.
    pub hyphen_ratio: f64,
    /// Whether any label starts with a digit (often suspicious).
    pub has_label_starting_with_digit: bool,
    /// Whether any label contains only digits.
    pub has_numeric_label: bool,
    /// Whether the host is an IP address literal.
    pub is_ip_literal: bool,
    /// Whether the host is localhost or a private/reserved IP range.
    pub is_localhost: bool,
    /// The top-level domain string, if any.
    pub tld: Option<String>,
    /// Whether the TLD is unusual or rarely observed (heuristic).
    pub is_unusual_tld: bool,
    /// Whether the domain has an excessive number of hyphens.
    pub has_excessive_hyphens: bool,
    /// Count of labels that look like brand names (e.g., "examplebank-secure").
    pub brand_like_label_count: usize,
}

impl Default for DomainFeatures {
    fn default() -> Self {
        Self {
            registrable_domain: None,
            subdomain_count: 0,
            label_count: 0,
            max_label_length: 0,
            digit_ratio: 0.0,
            hyphen_ratio: 0.0,
            has_label_starting_with_digit: false,
            has_numeric_label: false,
            is_ip_literal: false,
            is_localhost: false,
            tld: None,
            is_unusual_tld: false,
            has_excessive_hyphens: false,
            brand_like_label_count: 0,
        }
    }
}

/// Lexical features derived from the URL's textual properties.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct LexicalFeatures {
    /// Total length of the original URL string.
    pub url_length: usize,
    /// Length of the host component.
    pub host_length: usize,
    /// Length of the path component.
    pub path_length: usize,
    /// Length of the query string, if present.
    pub query_length: Option<usize>,
    /// Total number of path segments (split by '/').
    pub path_segment_count: usize,
    /// Maximum length of any path segment.
    pub max_path_segment_length: usize,
    /// Total number of query parameters.
    pub query_param_count: usize,
    /// Count of digit characters across the entire URL.
    pub digit_count: usize,
    /// Count of non-alphanumeric symbol characters in the URL.
    pub symbol_count: usize,
    /// Approximate entropy of the path component (lower = more random-looking).
    pub path_entropy: f64,
    /// Count of repeated (3+ consecutive same) characters in host.
    pub repeated_char_count_host: usize,
    /// Count of repeated (3+ consecutive same) characters in path.
    pub repeated_char_count_path: usize,
    /// Whether the path contains an excessive number of segments (>10).
    pub has_excessive_path_segments: bool,
    /// Whether the query string is excessively long (>200 chars).
    pub has_excessive_query: bool,
}

impl Default for LexicalFeatures {
    fn default() -> Self {
        Self {
            url_length: 0,
            host_length: 0,
            path_length: 0,
            query_length: None,
            path_segment_count: 0,
            max_path_segment_length: 0,
            query_param_count: 0,
            digit_count: 0,
            symbol_count: 0,
            path_entropy: 0.0,
            repeated_char_count_host: 0,
            repeated_char_count_path: 0,
            has_excessive_path_segments: false,
            has_excessive_query: false,
        }
    }
}

/// Suspicious token presence features.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct TokenFeatures {
    /// Suspicious security-related keywords found in host (e.g., "login", "secure").
    pub security_keywords_host: Vec<String>,
    /// Suspicious financial keywords found in host (e.g., "bank", "paypal").
    pub financial_keywords_host: Vec<String>,
    /// Suspicious urgency-related keywords found in host (e.g., "urgent", "verify").
    pub urgency_keywords_host: Vec<String>,
    /// Security keywords found in path.
    pub security_keywords_path: Vec<String>,
    /// Financial keywords found in path.
    pub financial_keywords_path: Vec<String>,
    /// Urgency keywords found in path.
    pub urgency_keywords_path: Vec<String>,
    /// Suspicious keywords found in query parameter names or values.
    pub suspicious_query_tokens: Vec<String>,
    /// Count of suspicious words in host.
    pub suspicious_host_token_count: usize,
    /// Count of suspicious words in path.
    pub suspicious_path_token_count: usize,
    /// Count of suspicious words in query.
    pub suspicious_query_token_count: usize,
    /// Whether "login" or "signin" appears in path.
    pub has_login_in_path: bool,
    /// Whether "verify" or "confirm" appears in path.
    pub has_verify_in_path: bool,
    /// Whether "update" or "upgrade" appears in path.
    pub has_update_in_path: bool,
    /// Whether "password" or "credentials" appears in path.
    pub has_password_in_path: bool,
    /// Whether "token" or "session" appears in query.
    pub has_token_in_query: bool,
    // ── Phase 1: Context-aware token scoring fields ──────────────────────
    /// Whether path keywords are expected given the domain type.
    /// For example, "login" on a banking domain is expected and less suspicious.
    pub has_expected_path_keywords: bool,
    /// Whether the host contains brand keywords that match the registrable domain.
    /// For example, "bank" in "examplebank.com" is expected.
    pub has_domain_aligned_keywords: bool,
    /// Whether there is a mismatch between brand keywords in host and the
    /// actual registrable domain. E.g., "paypal" in host but domain is "attacker.test".
    pub has_brand_domain_mismatch: bool,
    /// The number of distinct brand names detected in the host that do NOT
    /// match the registrable domain. Higher = more suspicious.
    pub mismatched_brand_count: usize,
    /// Whether the URL path contains only common/expected patterns like
    /// /login, /signin, /verify on a domain that matches those keywords.
    pub is_expected_behavior: bool,
}

impl Default for TokenFeatures {
    fn default() -> Self {
        Self {
            security_keywords_host: vec![],
            financial_keywords_host: vec![],
            urgency_keywords_host: vec![],
            security_keywords_path: vec![],
            financial_keywords_path: vec![],
            urgency_keywords_path: vec![],
            suspicious_query_tokens: vec![],
            suspicious_host_token_count: 0,
            suspicious_path_token_count: 0,
            suspicious_query_token_count: 0,
            has_login_in_path: false,
            has_verify_in_path: false,
            has_update_in_path: false,
            has_password_in_path: false,
            has_token_in_query: false,
            has_expected_path_keywords: false,
            has_domain_aligned_keywords: false,
            has_brand_domain_mismatch: false,
            mismatched_brand_count: 0,
            is_expected_behavior: false,
        }
    }
}

/// Security posture features derived from the URL's protocol and authority.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SecurityPostureFeatures {
    /// Whether the URL uses HTTPS.
    pub is_https: bool,
    /// Whether the URL contains embedded credentials (user:pass@host).
    pub has_credentials: bool,
    /// Whether the host is an IP address literal.
    pub is_ip_literal_host: bool,
    /// Whether a non-standard port is specified.
    pub has_unusual_port: bool,
    /// The port number if specified and unusual.
    pub unusual_port: Option<u16>,
    /// Whether the URL points to a localhost address.
    pub is_localhost: bool,
    /// Whether the URL appears to target an intranet-like name (single label).
    pub is_intranet_like: bool,
    /// Whether the path looks like a file download (e.g., .exe, .zip, .apk).
    pub is_file_download_like: bool,
    /// Whether the URL uses HTTP (not HTTPS) for a page that expects security.
    pub is_insecure_form: bool,
    /// The scheme of the URL.
    pub scheme: String,
}

impl Default for SecurityPostureFeatures {
    fn default() -> Self {
        Self {
            is_https: false,
            has_credentials: false,
            is_ip_literal_host: false,
            has_unusual_port: false,
            unusual_port: None,
            is_localhost: false,
            is_intranet_like: false,
            is_file_download_like: false,
            is_insecure_form: false,
            scheme: String::new(),
        }
    }
}

/// Redirect and URL shortener features.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RedirectFeatures {
    /// Number of redirect parameters found in query.
    pub redirect_param_count: usize,
    /// List of redirect parameter names found.
    pub redirect_param_names: Vec<String>,
    /// Whether at least one redirect candidate URL was successfully parsed.
    pub has_parsed_redirect: bool,
    /// Whether a nested URL is present in query parameters.
    pub has_nested_url: bool,
    /// Whether the host is a known URL shortener.
    pub is_known_shortener: bool,
    /// Whether redirect targets point to a different domain than the source.
    pub has_suspicious_redirect_mismatch: bool,
    /// Number of redirect candidates with successfully parsed target hosts.
    pub parsed_redirect_count: usize,
    /// List of target registrable domains from redirect candidates.
    pub redirect_target_domains: Vec<String>,
    /// Whether any cross-domain redirect target is a known-bad indicator
    /// (shortener, free-hosting/user-content, IP literal, rule-pack hit, or High-scoring).
    #[serde(skip_serializing, default)]
    pub has_bad_redirect_target: bool,
    /// Raw target URLs from cross-domain redirect candidates for 1-hop inspection.
    #[serde(skip_serializing, default)]
    pub redirect_target_urls: Vec<String>,
}

impl Default for RedirectFeatures {
    fn default() -> Self {
        Self {
            redirect_param_count: 0,
            redirect_param_names: vec![],
            has_parsed_redirect: false,
            has_nested_url: false,
            is_known_shortener: false,
            has_suspicious_redirect_mismatch: false,
            parsed_redirect_count: 0,
            redirect_target_domains: vec![],
            has_bad_redirect_target: false,
            redirect_target_urls: vec![],
        }
    }
}

/// IDN, punycode, and homograph-related features.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct HomographFeatures {
    /// Whether the domain contains punycode-encoded labels.
    pub has_punycode: bool,
    /// The Unicode script detected in the domain, if any.
    pub detected_script: Option<String>,
    /// Whether the domain contains characters from multiple Unicode scripts.
    pub has_mixed_scripts: bool,
    /// Whether the domain is flagged as a potential homograph attack.
    pub is_potential_homograph: bool,
    /// Whether there is a mismatch between display host and registrable domain.
    pub has_display_domain_mismatch: bool,
    /// Whether the domain contains confusable characters (e.g., Cyrillic 'а' vs Latin 'a').
    pub has_confusable_characters: bool,
    /// The ASCII (punycode) form of the domain.
    pub ascii_form: String,
    /// The Unicode display form of the domain, if different from ASCII.
    pub unicode_form: Option<String>,
    /// Number of punycode-encoded labels.
    pub punycode_label_count: usize,
    /// List of Unicode scripts found in the domain.
    pub scripts_found: Vec<String>,
    /// S9-T7: Whether the domain exhibits LeetSpeak or visual obfuscation
    /// that mimics a known official brand domain.
    /// Set during feature extraction when a LeetNormalizer detects
    /// character substitutions (@->a, 0->o, 1->l, etc.) combined with
    /// visual similarity to official brand domains from the active rule pack.
    pub suspicious_obfuscation: bool,
    /// S9-T7: The LeetSpeak-normalized form of the domain (if normalization
    /// produced any changes from the original lowercased host).
    /// Empty string if no normalization was needed.
    pub leet_normalized_host: String,
    /// S9-T7: If suspicious_obfuscation is true, this lists the brand names
    /// that the domain visually mimics.
    pub visually_similar_brands: Vec<String>,
}

impl Default for HomographFeatures {
    fn default() -> Self {
        Self {
            has_punycode: false,
            detected_script: None,
            has_mixed_scripts: false,
            is_potential_homograph: false,
            has_display_domain_mismatch: false,
            has_confusable_characters: false,
            ascii_form: String::new(),
            unicode_form: None,
            punycode_label_count: 0,
            scripts_found: vec![],
            suspicious_obfuscation: false,
            leet_normalized_host: String::new(),
            visually_similar_brands: vec![],
        }
    }
}

/// Contextual features from the scan source.
///
/// These are provided by the caller (e.g., browser, mobile app) and
/// never inferred through network calls. They help the policy engine
/// make more informed decisions based on how the URL was encountered.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ContextFeatures {
    /// The source context of the scan.
    pub source: ScanContext,
    /// Whether the user clicked on a link (vs. typed/pasted).
    pub is_click: bool,
    /// Whether the URL was pasted from clipboard.
    pub is_paste: bool,
    /// Whether the URL came from a QR code scan.
    pub is_qr: bool,
    /// Whether the URL came from a notification.
    pub is_notification: bool,
    /// Whether the URL was from a background/automated scan.
    pub is_background: bool,
}

impl Default for ContextFeatures {
    fn default() -> Self {
        Self {
            source: ScanContext::Unknown,
            is_click: true,
            is_paste: false,
            is_qr: false,
            is_notification: false,
            is_background: false,
        }
    }
}

/// The source context in which a URL scan was triggered.
///
/// This is provided by the calling platform and is never inferred
/// or obtained through network calls.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub enum ScanContext {
    /// Unknown or unspecified context.
    Unknown,
    /// URL from a browser navigation/interception.
    BrowserClick,
    /// URL from browser navigation.
    BrowserNavigation,
    /// URL pasted from clipboard.
    ClipboardPaste,
    /// URL from QR code scan.
    QrCode,
    /// URL from an operating system notification.
    Notification,
    /// URL from an SMS message.
    Sms,
    /// URL from a share sheet / share intent.
    Share,
    /// URL from an automated or background scan.
    Background,
    /// URL manually entered or typed.
    ManualEntry,
}

impl ScanContext {
    /// Returns a human-readable label for this context.
    pub fn label(&self) -> &'static str {
        match self {
            ScanContext::Unknown => "Unknown",
            ScanContext::BrowserClick => "Browser Click",
            ScanContext::BrowserNavigation => "Browser Navigation",
            ScanContext::ClipboardPaste => "Clipboard Paste",
            ScanContext::QrCode => "QR Code",
            ScanContext::Notification => "Notification",
            ScanContext::Sms => "SMS",
            ScanContext::Share => "Share",
            ScanContext::Background => "Background",
            ScanContext::ManualEntry => "Manual Entry",
        }
    }
}
