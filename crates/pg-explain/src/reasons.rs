//! Mapping from `UrlFeatures` signals and `RuleMatch` results to
//! structured `ExplanationEntry` values.
//!
//! This module contains the signal-to-explanation mapping logic. It
//! inspects feature flags and thresholds to determine which explanation
//! entries should be generated, and composes them with template messages.

use pg_features::models::UrlFeatures;
use pg_rules::RuleMatch;

use crate::models::{ExplainReason, ExplanationEntry};
use crate::templates::resolve_template;

/// Generate explanation entries from feature signals.
///
/// Inspects each feature category and generates entries for any
/// signals that cross detection thresholds.
pub fn entries_from_features(features: &UrlFeatures) -> Vec<ExplanationEntry> {
    let mut entries: Vec<ExplanationEntry> = Vec::new();

    // ===== Domain signals =====
    if features.domain.is_ip_literal {
        entries.push(build_entry(&ExplainReason::IpLiteralHost, None));
    }
    if features.domain.has_numeric_label {
        entries.push(build_entry(&ExplainReason::NumericLabel, None));
    }
    if features.domain.has_label_starting_with_digit {
        entries.push(build_entry(&ExplainReason::LabelStartingWithDigit, None));
    }
    if features.domain.has_excessive_hyphens {
        entries.push(build_entry(&ExplainReason::ExcessiveHyphens, None));
    }
    if features.domain.is_unusual_tld {
        if let Some(ref tld) = features.domain.tld {
            entries.push(build_entry(
                &ExplainReason::UnusualTld,
                Some(format!("TLD: .{}", tld)),
            ));
        }
    }
    if features.domain.brand_like_label_count > 0 {
        entries.push(build_entry(
            &ExplainReason::BrandLikeLabel,
            Some(format!(
                "{} brand-like labels",
                features.domain.brand_like_label_count
            )),
        ));
    }
    if features.domain.is_localhost {
        entries.push(build_entry(&ExplainReason::Localhost, None));
    }

    // ===== Security signals =====
    if features.security.has_credentials {
        entries.push(build_entry(&ExplainReason::EmbeddedCredentials, None));
    }
    if !features.security.is_https {
        entries.push(build_entry(
            &ExplainReason::MissingHttps,
            Some(format!("Scheme: {}", features.security.scheme)),
        ));
    }
    if features.security.has_unusual_port {
        if let Some(port) = features.security.unusual_port {
            entries.push(build_entry(
                &ExplainReason::UnusualPort,
                Some(format!("Port: {}", port)),
            ));
        }
    }
    if features.security.is_intranet_like {
        entries.push(build_entry(&ExplainReason::IntranetLike, None));
    }
    if features.security.is_insecure_form {
        entries.push(build_entry(&ExplainReason::InsecureForm, None));
    }
    if features.security.is_file_download_like {
        entries.push(build_entry(&ExplainReason::FileDownload, None));
    }

    // ===== Lexical signals =====
    if features.lexical.has_excessive_path_segments {
        entries.push(build_entry(
            &ExplainReason::ExcessivePathSegments,
            Some(format!("{} segments", features.lexical.path_segment_count)),
        ));
    }
    if features.lexical.has_excessive_query {
        entries.push(build_entry(&ExplainReason::ExcessiveQueryLength, None));
    }
    // High entropy path (normalized entropy > 0.9 is unusual for human-readable paths)
    if features.lexical.path_entropy > 0.9 && features.lexical.path_length > 0 {
        entries.push(build_entry(
            &ExplainReason::HighEntropyPath,
            Some(format!("Entropy: {:.2}", features.lexical.path_entropy)),
        ));
    }
    if features.lexical.repeated_char_count_host > 0 {
        entries.push(build_entry(
            &ExplainReason::RepeatedCharsHost,
            Some(format!(
                "{} repeated patterns",
                features.lexical.repeated_char_count_host
            )),
        ));
    }
    if features.lexical.repeated_char_count_path > 0 {
        entries.push(build_entry(
            &ExplainReason::RepeatedCharsPath,
            Some(format!(
                "{} repeated patterns",
                features.lexical.repeated_char_count_path
            )),
        ));
    }

    // ===== Token signals =====
    if features.tokens.has_login_in_path {
        entries.push(build_entry(&ExplainReason::LoginInPath, None));
    }
    if features.tokens.has_verify_in_path {
        entries.push(build_entry(&ExplainReason::VerifyInPath, None));
    }
    if features.tokens.has_update_in_path {
        entries.push(build_entry(&ExplainReason::UpdateInPath, None));
    }
    if features.tokens.has_password_in_path {
        entries.push(build_entry(&ExplainReason::PasswordInPath, None));
    }
    if features.tokens.has_token_in_query {
        entries.push(build_entry(&ExplainReason::TokenInQuery, None));
    }
    if features.tokens.suspicious_host_token_count > 0 {
        if !features.tokens.security_keywords_host.is_empty() {
            entries.push(build_entry(
                &ExplainReason::SecurityKeywordHost,
                Some(format!(
                    "Keywords: {}",
                    features.tokens.security_keywords_host.join(", ")
                )),
            ));
        }
        if !features.tokens.financial_keywords_host.is_empty() {
            entries.push(build_entry(
                &ExplainReason::FinancialKeywordHost,
                Some(format!(
                    "Keywords: {}",
                    features.tokens.financial_keywords_host.join(", ")
                )),
            ));
        }
        if !features.tokens.urgency_keywords_host.is_empty() {
            entries.push(build_entry(
                &ExplainReason::UrgencyKeywordHost,
                Some(format!(
                    "Keywords: {}",
                    features.tokens.urgency_keywords_host.join(", ")
                )),
            ));
        }
    }
    if features.tokens.suspicious_path_token_count > 0 {
        if !features.tokens.security_keywords_path.is_empty() {
            entries.push(build_entry(
                &ExplainReason::SecurityKeywordPath,
                Some(format!(
                    "Keywords: {}",
                    features.tokens.security_keywords_path.join(", ")
                )),
            ));
        }
        if !features.tokens.financial_keywords_path.is_empty() {
            entries.push(build_entry(
                &ExplainReason::FinancialKeywordPath,
                Some(format!(
                    "Keywords: {}",
                    features.tokens.financial_keywords_path.join(", ")
                )),
            ));
        }
        if !features.tokens.urgency_keywords_path.is_empty() {
            entries.push(build_entry(
                &ExplainReason::UrgencyKeywordPath,
                Some(format!(
                    "Keywords: {}",
                    features.tokens.urgency_keywords_path.join(", ")
                )),
            ));
        }
    }
    if features.tokens.suspicious_query_token_count > 0 {
        entries.push(build_entry(&ExplainReason::SuspiciousQueryToken, None));
    }

    // ===== Redirect signals =====
    if features.redirect.is_known_shortener {
        entries.push(build_entry(&ExplainReason::KnownShortener, None));
    }
    if features.redirect.has_suspicious_redirect_mismatch {
        entries.push(build_entry(&ExplainReason::SuspiciousRedirect, None));
    }
    if features.redirect.has_nested_url {
        entries.push(build_entry(&ExplainReason::RedirectNestedUrl, None));
    }

    // ===== Homograph signals =====
    if features.homograph.is_potential_homograph {
        entries.push(build_entry(
            &ExplainReason::HomographAttack,
            Some(format!("Domain: {}", features.homograph.ascii_form)),
        ));
    }
    if features.homograph.has_mixed_scripts {
        entries.push(build_entry(
            &ExplainReason::MixedScripts,
            Some(format!(
                "Scripts: {}",
                features.homograph.scripts_found.join(", ")
            )),
        ));
    }
    if features.homograph.has_display_domain_mismatch {
        entries.push(build_entry(&ExplainReason::DisplayDomainMismatch, None));
    }

    entries
}

/// Generate explanation entries from rule match results.
///
/// Maps `RuleMatch` entries from the legacy `evaluate()` function
/// into structured `ExplanationEntry` values.
pub fn entries_from_rule_matches(matches: &[RuleMatch]) -> Vec<ExplanationEntry> {
    matches
        .iter()
        .map(|m| {
            let reason = reason_code_from_rule_name(m.rule_name);
            let template = resolve_template(&reason);
            ExplanationEntry::new(reason.code(), template.message, template.severity)
                .with_block(template.is_block)
        })
        .collect()
}

/// Build a single `ExplanationEntry` from an `ExplainReason` and optional detail.
fn build_entry(reason: &ExplainReason, detail: Option<String>) -> ExplanationEntry {
    let template = resolve_template(reason);
    let mut entry = ExplanationEntry::new(reason.code(), template.message, template.severity)
        .with_block(template.is_block);
    if let Some(d) = detail {
        entry = entry.with_detail(d);
    }
    entry
}

/// Map a rule name string to an `ExplainReason` variant.
fn reason_code_from_rule_name(rule_name: &str) -> ExplainReason {
    match rule_name {
        "ip_literal_host" => ExplainReason::IpLiteralHost,
        "embedded_credentials" => ExplainReason::EmbeddedCredentials,
        "missing_https" => ExplainReason::MissingHttps,
        "login_via_untrusted_host" => ExplainReason::SecurityKeywordHost,
        "known_shortener" => ExplainReason::KnownShortener,
        "homograph_attack" => ExplainReason::HomographAttack,
        "suspicious_redirect" => ExplainReason::SuspiciousRedirect,
        _ => ExplainReason::SecurityKeywordHost,
    }
}
