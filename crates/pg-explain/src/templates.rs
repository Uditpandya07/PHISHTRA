//! Human-readable template messages mapped to reason codes.
//!
//! Each reason code maps to a template message with optional placeholders
//! for redacted context (e.g., `{domain}`, `{host}`). These templates
//! produce the final explanation text shown to the user.
//!
//! # Design
//!
//! - Templates are plain English strings, designed to be replaced with
//!   translations for localization.
//! - Placeholders use `{name}` syntax and are replaced with redacted values.
//! - No raw sensitive data ever appears in template output.

use crate::models::ExplainReason;

/// A template entry containing a message template and metadata.
pub struct TemplateEntry {
    /// The human-readable message with optional `{placeholder}` markers.
    pub message: &'static str,
    /// The severity label for this signal.
    pub severity: &'static str,
    /// Whether this signal is a blocking decision by default.
    pub is_block: bool,
}

/// Resolve a reason code to its template entry.
///
/// Returns the template message and severity for any `ExplainReason`.
pub fn resolve_template(reason: &ExplainReason) -> TemplateEntry {
    use ExplainReason::*;
    match reason {
        IpLiteralHost => TemplateEntry {
            message: "The address uses numbers (an IP address) instead of a domain name, which is uncommon for legitimate websites.",
            severity: "Medium",
            is_block: false,
        },
        EmbeddedCredentials => TemplateEntry {
            message: "The address contains a username and password, which is a strong sign of a malicious link.",
            severity: "High",
            is_block: true,
        },
        UnusualPort => TemplateEntry {
            message: "The address uses an unusual port number, which may indicate a non-standard or malicious server.",
            severity: "Medium",
            is_block: false,
        },
        IntranetLike => TemplateEntry {
            message: "The address uses a single-word name that looks like an internal network address.",
            severity: "Low",
            is_block: false,
        },
        Localhost => TemplateEntry {
            message: "The address points to your own device (localhost).",
            severity: "Low",
            is_block: false,
        },
        NumericLabel => TemplateEntry {
            message: "Part of the web address is made up entirely of numbers, which is unusual.",
            severity: "Low",
            is_block: false,
        },
        LabelStartingWithDigit => TemplateEntry {
            message: "A part of the domain name starts with a number, which is uncommon for legitimate sites.",
            severity: "Low",
            is_block: false,
        },
        ExcessiveHyphens => TemplateEntry {
            message: "The domain name contains an unusual number of hyphens, which often appears in deceptive addresses.",
            severity: "Medium",
            is_block: false,
        },
        UnusualTld => TemplateEntry {
            message: "The address uses an uncommon top-level domain that may be suspicious.",
            severity: "Low",
            is_block: false,
        },
        BrandLikeLabel => TemplateEntry {
            message: "Parts of the address resemble well-known brand names, which could indicate impersonation.",
            severity: "Medium",
            is_block: false,
        },
        ExcessivePathSegments => TemplateEntry {
            message: "The address has an unusually deep folder structure, which is common in phishing links.",
            severity: "Low",
            is_block: false,
        },
        ExcessiveQueryLength => TemplateEntry {
            message: "The address contains an unusually long query string, which may hide malicious content.",
            severity: "Low",
            is_block: false,
        },
        HighEntropyPath => TemplateEntry {
            message: "The path portion looks random or machine-generated, which is common in phishing URLs.",
            severity: "Medium",
            is_block: false,
        },
        RepeatedCharsHost => TemplateEntry {
            message: "The domain name contains repeated characters, which is unusual for legitimate sites.",
            severity: "Low",
            is_block: false,
        },
        RepeatedCharsPath => TemplateEntry {
            message: "The path contains repeated characters, which may indicate obfuscation.",
            severity: "Low",
            is_block: false,
        },
        LoginInPath => TemplateEntry {
            message: "The address contains a 'login' page reference, which phishers often use to steal credentials.",
            severity: "Medium",
            is_block: false,
        },
        VerifyInPath => TemplateEntry {
            message: "The address contains a 'verify' request, commonly used in phishing attempts.",
            severity: "Medium",
            is_block: false,
        },
        UpdateInPath => TemplateEntry {
            message: "The address references an 'update' or 'upgrade', a common phishing tactic.",
            severity: "Medium",
            is_block: false,
        },
        PasswordInPath => TemplateEntry {
            message: "The address contains a reference to passwords, which is highly suspicious.",
            severity: "High",
            is_block: false,
        },
        TokenInQuery => TemplateEntry {
            message: "The address includes authentication tokens in the query string, which may be stolen credentials.",
            severity: "High",
            is_block: false,
        },
        SecurityKeywordHost => TemplateEntry {
            message: "The domain name contains security-related words that phishers use to appear legitimate.",
            severity: "Medium",
            is_block: false,
        },
        FinancialKeywordHost => TemplateEntry {
            message: "The domain name references financial services, a common phishing target.",
            severity: "Medium",
            is_block: false,
        },
        UrgencyKeywordHost => TemplateEntry {
            message: "The domain name uses urgent language to pressure you into clicking.",
            severity: "Medium",
            is_block: false,
        },
        SecurityKeywordPath => TemplateEntry {
            message: "The address path contains security-related words used to trick you.",
            severity: "Medium",
            is_block: false,
        },
        FinancialKeywordPath => TemplateEntry {
            message: "The address path references banking or financial terms, which phishers often use.",
            severity: "Medium",
            is_block: false,
        },
        UrgencyKeywordPath => TemplateEntry {
            message: "The address uses urgent language to rush you into making a mistake.",
            severity: "Medium",
            is_block: false,
        },
        SuspiciousQueryToken => TemplateEntry {
            message: "The address query string contains suspicious keywords often associated with phishing.",
            severity: "Medium",
            is_block: false,
        },
        KnownShortener => TemplateEntry {
            message: "The address uses a known URL shortener, which can hide the real destination.",
            severity: "Medium",
            is_block: false,
        },
        SuspiciousRedirect => TemplateEntry {
            message: "The address contains a redirect to a different website, which may be trying to trick you.",
            severity: "High",
            is_block: true,
        },
        RedirectNestedUrl => TemplateEntry {
            message: "The address has a full web address hidden inside it, which is a common phishing technique.",
            severity: "Medium",
            is_block: false,
        },
        HomographAttack => TemplateEntry {
            message: "The domain name uses lookalike characters to impersonate a trusted website.",
            severity: "High",
            is_block: true,
        },
        MixedScripts => TemplateEntry {
            message: "The domain mixes characters from different alphabets, which can hide the real website name.",
            severity: "Medium",
            is_block: false,
        },
        DisplayDomainMismatch => TemplateEntry {
            message: "What you see in the address doesn't match the actual destination domain.",
            severity: "High",
            is_block: true,
        },
        MissingHttps => TemplateEntry {
            message: "The connection is not encrypted (no HTTPS), making it easier to intercept your data.",
            severity: "Medium",
            is_block: false,
        },
        InsecureForm => TemplateEntry {
            message: "The page sends information without encryption, putting your data at risk.",
            severity: "Medium",
            is_block: false,
        },
        FileDownload => TemplateEntry {
            message: "The address points to a downloadable file, which could contain malware.",
            severity: "Medium",
            is_block: false,
        },
        BrandImpersonation => TemplateEntry {
            message: "This website is impersonating a well-known brand to steal your information.",
            severity: "High",
            is_block: true,
        },
        ExactDomainAllow => TemplateEntry {
            message: "This specific address is on your trusted list.",
            severity: "Safe",
            is_block: false,
        },
        ExactDomainBlock => TemplateEntry {
            message: "This specific address is on the blocked list.",
            severity: "Critical",
            is_block: true,
        },
        SuffixDomainBlock => TemplateEntry {
            message: "This website or its related domains are blocked.",
            severity: "High",
            is_block: true,
        },
        SuffixDomainAllow => TemplateEntry {
            message: "This website is covered by a trusted domain pattern.",
            severity: "Safe",
            is_block: false,
        },
        HashMatchBlock => TemplateEntry {
            message: "This specific link matches a known malicious address.",
            severity: "Critical",
            is_block: true,
        },
        UserAllowlistMatch => TemplateEntry {
            message: "You have previously marked this website as trusted.",
            severity: "Safe",
            is_block: false,
        },
        UserBlocklistMatch => TemplateEntry {
            message: "You have previously blocked this website.",
            severity: "High",
            is_block: true,
        },
    }
}
