//! Explanation data models for the `pg-explain` crate.
//!
//! These types represent the structured output of the explanation generator:
//! a collection of human-readable entries that describe why a URL was
//! flagged, what risk signals were detected, and what action was taken.
//!
//! # Design Principles
//!
//! - **Privacy-preserving**: No raw credential values, query parameter values,
//!   or full URLs are included in explanation text.
//! - **Deterministic**: Same input always produces identical explanations.
//! - **Localizable**: Templates use plain English strings that can be replaced
//!   with translations without changing logic.

use serde::{Deserialize, Serialize};

/// A complete explanation of why a URL scan produced a given outcome.
///
/// This is the top-level output of the explanation generator. It contains
/// an ordered list of explanation entries, plus summary metadata.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Explanation {
    /// Ordered list of explanation entries (most important first).
    pub entries: Vec<ExplanationEntry>,
    /// The overall risk verdict represented as a label.
    pub verdict_label: String,
    /// The highest severity level detected.
    pub max_severity: String,
}

/// A single explanation entry describing one detected signal or action.
///
/// Each entry maps a reason code (from rules or signal detection) to
/// a human-readable message, and optionally includes redacted context
/// about what specifically was flagged.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ExplanationEntry {
    /// The machine-readable reason code (e.g., "ip_literal_host").
    pub reason_code: String,
    /// The human-readable explanation message.
    pub message: String,
    /// The severity level of this signal.
    pub severity: String,
    /// Optional redacted detail about what was detected.
    /// E.g., "Domain: e***e.com" instead of the full domain.
    pub detail: Option<String>,
    /// Whether this entry represents a blocking decision.
    pub is_block: bool,
}

impl ExplanationEntry {
    /// Create a new explanation entry.
    pub fn new(
        reason_code: impl Into<String>,
        message: impl Into<String>,
        severity: impl Into<String>,
    ) -> Self {
        Self {
            reason_code: reason_code.into(),
            message: message.into(),
            severity: severity.into(),
            detail: None,
            is_block: false,
        }
    }

    /// Attach an optional redacted detail to this entry.
    pub fn with_detail(mut self, detail: impl Into<String>) -> Self {
        self.detail = Some(detail.into());
        self
    }

    /// Mark this entry as representing a blocking decision.
    pub fn with_block(mut self, is_block: bool) -> Self {
        self.is_block = is_block;
        self
    }
}

/// An enum of well-known reason codes used across the explanation system.
///
/// This provides a typed API for constructing explanations without
/// hard-coding string literals throughout the codebase.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub enum ExplainReason {
    // Domain signals
    IpLiteralHost,
    EmbeddedCredentials,
    UnusualPort,
    IntranetLike,
    Localhost,
    NumericLabel,
    LabelStartingWithDigit,
    ExcessiveHyphens,
    UnusualTld,
    BrandLikeLabel,

    // Lexical signals
    ExcessivePathSegments,
    ExcessiveQueryLength,
    HighEntropyPath,
    RepeatedCharsHost,
    RepeatedCharsPath,

    // Token signals
    LoginInPath,
    VerifyInPath,
    UpdateInPath,
    PasswordInPath,
    TokenInQuery,
    SecurityKeywordHost,
    FinancialKeywordHost,
    UrgencyKeywordHost,
    SecurityKeywordPath,
    FinancialKeywordPath,
    UrgencyKeywordPath,
    SuspiciousQueryToken,

    // Redirect signals
    KnownShortener,
    SuspiciousRedirect,
    RedirectNestedUrl,

    // Homograph signals
    HomographAttack,
    MixedScripts,
    DisplayDomainMismatch,

    // Security signals
    MissingHttps,
    InsecureForm,
    FileDownload,

    // Rule-based signals
    BrandImpersonation,
    ExactDomainAllow,
    ExactDomainBlock,
    SuffixDomainBlock,
    SuffixDomainAllow,
    HashMatchBlock,
    UserAllowlistMatch,
    UserBlocklistMatch,
}

impl ExplainReason {
    /// Returns the string reason code for this variant.
    pub fn code(&self) -> &'static str {
        use ExplainReason::*;
        match self {
            IpLiteralHost => "ip_literal_host",
            EmbeddedCredentials => "embedded_credentials",
            UnusualPort => "unusual_port",
            IntranetLike => "intranet_like",
            Localhost => "localhost",
            NumericLabel => "numeric_label",
            LabelStartingWithDigit => "label_starts_with_digit",
            ExcessiveHyphens => "excessive_hyphens",
            UnusualTld => "unusual_tld",
            BrandLikeLabel => "brand_like_label",
            ExcessivePathSegments => "excessive_path_segments",
            ExcessiveQueryLength => "excessive_query_length",
            HighEntropyPath => "high_entropy_path",
            RepeatedCharsHost => "repeated_chars_host",
            RepeatedCharsPath => "repeated_chars_path",
            LoginInPath => "login_in_path",
            VerifyInPath => "verify_in_path",
            UpdateInPath => "update_in_path",
            PasswordInPath => "password_in_path",
            TokenInQuery => "token_in_query",
            SecurityKeywordHost => "security_keyword_host",
            FinancialKeywordHost => "financial_keyword_host",
            UrgencyKeywordHost => "urgency_keyword_host",
            SecurityKeywordPath => "security_keyword_path",
            FinancialKeywordPath => "financial_keyword_path",
            UrgencyKeywordPath => "urgency_keyword_path",
            SuspiciousQueryToken => "suspicious_query_token",
            KnownShortener => "known_shortener",
            SuspiciousRedirect => "suspicious_redirect",
            RedirectNestedUrl => "redirect_nested_url",
            HomographAttack => "homograph_attack",
            MixedScripts => "mixed_scripts",
            DisplayDomainMismatch => "display_domain_mismatch",
            MissingHttps => "missing_https",
            InsecureForm => "insecure_form",
            FileDownload => "file_download",
            BrandImpersonation => "brand_impersonation",
            ExactDomainAllow => "exact_domain_allow",
            ExactDomainBlock => "exact_domain_block",
            SuffixDomainBlock => "suffix_domain_block",
            SuffixDomainAllow => "suffix_domain_allow",
            HashMatchBlock => "hash_match_block",
            UserAllowlistMatch => "user_allowlist_match",
            UserBlocklistMatch => "user_blocklist_match",
        }
    }
}
