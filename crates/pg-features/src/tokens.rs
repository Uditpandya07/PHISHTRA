//! Suspicious token detection feature extraction.
//!
//! This module identifies suspicious keywords in the host, path, and query
//! components of a normalized URL. It uses curated dictionaries of tokens
//! commonly observed in phishing URLs, including:
//!
//! - Financial/banking keywords (bank, paypal, transfer, etc.)
//! - Security-related keywords (login, verify, secure, etc.)
//! - Urgency-inducing keywords (urgent, alert, suspend, etc.)
//! - Credential-related keywords (password, token, session, etc.)

use crate::brands;
use crate::models::TokenFeatures;
use pg_url::models::NormalizedUrl;
use std::collections::BTreeSet;

// ---------------------------------------------------------------------------
// Token dictionaries
// ---------------------------------------------------------------------------

/// Security/login-related keywords commonly found in phishing URLs.
const SECURITY_KEYWORDS: &[&str] = &[
    "login",
    "log-in",
    "signin",
    "sign-in",
    "signin",
    "secure",
    "security",
    "secured",
    "verify",
    "verification",
    "verify-account",
    "authenticate",
    "authentication",
    "auth",
    "authorize",
    "authorization",
    "validate",
    "validation",
    "credential",
    "credentials",
    "protect",
    "protection",
    "protected",
    "privacy",
    "private",
    "ssl",
    "tls",
    "encrypt",
    "encrypted",
    "encryption",
    "certificate",
    "cert",
    "twofactor",
    "2fa",
    "mfa",
    "otp",
    "2step",
    "two-step",
    "identity",
    "identify",
    "access",
    "access-control",
    "unlock",
    "unlock-account",
    "sso",
    "single-sign-on",
    "saml",
    "oauth",
    "session",
    "sessions",
];

/// Financial/banking keywords commonly targeted by phishers.
const FINANCIAL_KEYWORDS: &[&str] = &[
    "bank",
    "banking",
    "bankof",
    "paypal",
    "pay-pal",
    "paypal",
    "payment",
    "payments",
    "transfer",
    "wire-transfer",
    "transaction",
    "transactions",
    "account",
    "accounts",
    "card",
    "credit",
    "credit-card",
    "debit-card",
    "visa",
    "mastercard",
    "amex",
    "american-express",
    "wallet",
    "digital-wallet",
    "invoice",
    "billing",
    "bill",
    "deposit",
    "withdraw",
    "withdrawal",
    "refund",
    "reimbursement",
    "balance",
    "statement",
    "finance",
    "financial",
    "loan",
    "mortgage",
    "insurance",
    "claim",
    "tax",
    "taxes",
    "tax-refund",
    "investment",
    "invest",
    "stock",
    "trade",
    "trading",
    "crypto",
    "bitcoin",
    "ethereum",
    "blockchain",
    "checkout",
    "check-out",
    "purchase",
    "buy",
    "pay",
    "paid",
    "debit",
    "credit",
    "reward",
    "cashback",
    "cash-back",
];

/// Urgency/alert keywords that create pressure to act quickly.
const URGENCY_KEYWORDS: &[&str] = &[
    "urgent",
    "urgent-action",
    "alert",
    "alert",
    "suspend",
    "suspended",
    "suspension",
    "terminate",
    "termination",
    "deactivate",
    "deactivation",
    "deactivated",
    "restrict",
    "restricted",
    "restriction",
    "block",
    "blocked",
    "freeze",
    "frozen",
    "expire",
    "expired",
    "expiration",
    "expiry",
    "limited",
    "limitation",
    "warning",
    "warn",
    "notice",
    "notification",
    "update",
    "updates",
    "upgrade",
    "renew",
    "renewal",
    "confirm",
    "confirmation",
    "action-required",
    "actionrequired",
    "action_required",
    "immediate",
    "immediately",
    "critical",
    "important",
    "attention",
    "attn",
    "overdue",
    "lock",
    "locked",
    "compromise",
    "compromised",
    "breach",
    "unusual-activity",
    "unusualactivity",
    "security-alert",
    "securityalert",
    "review",
    "review-required",
];

/// Credential/sensitive data keywords.
const CREDENTIAL_KEYWORDS: &[&str] = &[
    "password",
    "passwd",
    "pwd",
    "passcode",
    "pass-code",
    "pin",
    "secret",
    "token",
    "access-token",
    "api-key",
    "apikey",
    "api_key",
    "secret-key",
    "secretkey",
    "private-key",
    "privatekey",
    "credential",
    "credentials",
    "ssn",
    "social-security",
    "dob",
    "date-of-birth",
    "otp",
    "one-time-password",
    "one-time-pin",
    "security-code",
    "securitycode",
    "cvv",
    "cvc",
    "account-number",
    "accountnumber",
    "routing-number",
    "routingnumber",
    "personal-info",
    "personalinfo",
];

// ---------------------------------------------------------------------------
// Leetspeak normalization
// ---------------------------------------------------------------------------

/// Normalize common leetspeak substitutions to their plain-text equivalents.
/// This helps catch evasion techniques where attackers replace letters with
/// visually similar numbers or symbols (e.g., "l0gin" -> "login").
fn normalize_leetspeak(s: &str) -> String {
    s.chars()
        .map(|c| match c {
            '0' => 'o',
            '1' => 'i',
            '2' => 'z',
            '3' => 'e',
            '4' => 'a',
            '5' => 's',
            '6' => 'g',
            '7' => 't',
            '8' => 'b',
            '9' => 'g',
            '@' => 'a',
            '$' => 's',
            '!' => 'i',
            other => other,
        })
        .collect()
}

// ---------------------------------------------------------------------------
// Token boundary matching
// ---------------------------------------------------------------------------

/// Check if a character is an alphanumeric character (a-z, 0-9).
fn is_alphanumeric(c: char) -> bool {
    c.is_ascii_alphanumeric()
}

/// Check if a keyword appears as a distinct token in `text`, separated by
/// non-alphanumeric boundaries. This prevents false positives where a keyword
/// is a substring of another word (e.g., "tax" matching "taxi", "pay" matching "payload").
///
/// A keyword is considered a "distinct token" if:
/// - It appears at the start of `text` followed by a non-alphanumeric char, OR
/// - It appears at the end of `text` preceded by a non-alphanumeric char, OR
/// - It appears in the middle of `text` with non-alphanumeric chars on both sides, OR
/// - It exactly equals `text`.
fn is_token_boundary_match(text: &str, keyword: &str) -> bool {
    if keyword.is_empty() || text.is_empty() {
        return false;
    }

    let text_bytes = text.as_bytes();
    let kw_bytes = keyword.as_bytes();
    let kw_len = kw_bytes.len();

    if kw_len > text_bytes.len() {
        return false;
    }

    // Scan through text for potential matches
    let max_start = text_bytes.len() - kw_len;
    let mut i = 0;
    while i <= max_start {
        // Quick prefix check before detailed boundary checking
        if &text_bytes[i..i + kw_len] == kw_bytes {
            // Ensure we are at valid UTF-8 character boundaries
            if text.is_char_boundary(i) && text.is_char_boundary(i + kw_len) {
                let prev_char = text[..i].chars().last();
                let next_char = text[i + kw_len..].chars().next();

                let valid_start = prev_char.map_or(true, |c| !is_alphanumeric(c));
                let valid_end = next_char.map_or(true, |c| !is_alphanumeric(c));

                if valid_start && valid_end {
                    return true;
                }
            }

            // If not a boundary match, skip past this occurrence to avoid O(n²)
            i += kw_len;
        } else {
            i += 1;
        }
    }

    false
}

/// Check if a path segment or domain label matches a list of keywords using
/// proper token boundary matching. This prevents false positives from
/// substring matches within larger words.
fn find_matching_keywords(input: &str, keywords: &[&str]) -> Vec<String> {
    let normalized = normalize_leetspeak(&input.to_lowercase());
    keywords
        .iter()
        .filter(|kw| {
            let kw_lower = kw.to_lowercase();
            is_token_boundary_match(&normalized, &kw_lower)
        })
        .map(|s| s.to_string())
        .collect()
}

/// Check for keywords in a path string using token boundary matching.
/// Scans in-place without intermediate Vec allocations, using a BTreeSet for
/// deduplication.
fn find_keywords_in_path(path: &str, keywords: &[&str]) -> Vec<String> {
    let normalized = normalize_leetspeak(&path.to_lowercase());
    let mut matches = BTreeSet::new();

    for kw in keywords {
        let kw_lower = kw.to_lowercase();
        if is_token_boundary_match(&normalized, &kw_lower) {
            matches.insert(kw_lower);
        }
    }

    // Return results in the order they appear in the keywords list
    keywords
        .iter()
        .filter(|kw| matches.contains(&kw.to_lowercase()))
        .map(|s| s.to_string())
        .collect()
}

// ---------------------------------------------------------------------------
// Feature extraction
// ---------------------------------------------------------------------------

/// Extract suspicious token features from a normalized URL.
///
/// Scans the host, path, and query components for known suspicious keywords
/// and returns categorized token presence features.
pub fn extract_token_features(url: &NormalizedUrl) -> TokenFeatures {
    let host_lower = normalize_leetspeak(&url.normalized_host.to_lowercase());
    let path_lower = normalize_leetspeak(&url.normalized_path.to_lowercase());
    let query_lower =
        normalize_leetspeak(&url.normalized_query.as_deref().unwrap_or("").to_lowercase());

    // Host keywords
    let security_keywords_host = find_matching_keywords(&host_lower, SECURITY_KEYWORDS);
    let financial_keywords_host = find_matching_keywords(&host_lower, FINANCIAL_KEYWORDS);
    let urgency_keywords_host = find_matching_keywords(&host_lower, URGENCY_KEYWORDS);

    // Path keywords
    let security_keywords_path = find_keywords_in_path(&path_lower, SECURITY_KEYWORDS);
    let financial_keywords_path = find_keywords_in_path(&path_lower, FINANCIAL_KEYWORDS);
    let urgency_keywords_path = find_keywords_in_path(&path_lower, URGENCY_KEYWORDS);

    // Query tokens - scan both parameter names and values
    let suspicious_query_tokens = {
        let mut tokens: Vec<String> = Vec::new();
        let all_keywords: Vec<&str> = SECURITY_KEYWORDS
            .iter()
            .chain(FINANCIAL_KEYWORDS.iter())
            .chain(URGENCY_KEYWORDS.iter())
            .chain(CREDENTIAL_KEYWORDS.iter())
            .copied()
            .collect();

        for (key, value) in &url.query_pairs {
            let key_lower = normalize_leetspeak(&key.to_lowercase());
            let value_lower = normalize_leetspeak(&value.as_deref().unwrap_or("").to_lowercase());

            for kw in &all_keywords {
                let kw_lower = kw.to_lowercase();
                if is_token_boundary_match(&key_lower, &kw_lower) {
                    tokens.push(format!("param:{}", kw));
                }
                if is_token_boundary_match(&value_lower, &kw_lower) {
                    tokens.push(format!("value:{}", kw));
                }
            }
        }

        tokens.sort();
        tokens.dedup();
        tokens
    };

    // Counts
    let suspicious_host_token_count =
        security_keywords_host.len() + financial_keywords_host.len() + urgency_keywords_host.len();

    let suspicious_path_token_count =
        security_keywords_path.len() + financial_keywords_path.len() + urgency_keywords_path.len();

    let suspicious_query_token_count = suspicious_query_tokens.len();

    // Specific boolean flags for common high-signal patterns
    // Use token boundary matching for these as well
    let has_login_in_path = is_token_boundary_match(&path_lower, "login")
        || is_token_boundary_match(&path_lower, "signin");
    let has_verify_in_path = is_token_boundary_match(&path_lower, "verify")
        || is_token_boundary_match(&path_lower, "confirm");
    let has_update_in_path = is_token_boundary_match(&path_lower, "update")
        || is_token_boundary_match(&path_lower, "upgrade");
    let has_password_in_path = is_token_boundary_match(&path_lower, "password")
        || is_token_boundary_match(&path_lower, "credential");
    let has_token_in_query = is_token_boundary_match(&query_lower, "token")
        || is_token_boundary_match(&query_lower, "session")
        || is_token_boundary_match(&query_lower, "api_key")
        || is_token_boundary_match(&query_lower, "apikey")
        || is_token_boundary_match(&query_lower, "secret");

    // ── Phase 1: Context-aware token scoring ──────────────────────────────
    // Check if path keywords are expected for this domain type
    let all_path_keywords: Vec<String> = security_keywords_path
        .iter()
        .chain(financial_keywords_path.iter())
        .chain(urgency_keywords_path.iter())
        .cloned()
        .collect();

    let all_host_keywords: Vec<String> = security_keywords_host
        .iter()
        .chain(financial_keywords_host.iter())
        .chain(urgency_keywords_host.iter())
        .cloned()
        .collect();

    let registrable_domain = url.domain_info.registrable_domain.as_deref();

    // Check brand impersonation across host, path, and query
    let brand_check = brands::check_url_brand_impersonation(
        &host_lower,
        registrable_domain,
        &path_lower,
        url.normalized_query.as_deref(),
    );

    // Check free hosting / SaaS subdomain abuse
    let is_free_hosting_abuse = brands::check_free_hosting_abuse(
        &host_lower,
        registrable_domain,
        &path_lower,
        url.normalized_query.as_deref(),
    );

    let has_brand_or_saas_mismatch = brand_check.is_impersonation || is_free_hosting_abuse;

    // Check if path keywords are expected for this domain type
    let has_expected_path_keywords =
        brands::are_path_keywords_expected(&host_lower, registrable_domain, &all_path_keywords);

    // Check if host keywords align with the registrable domain
    let has_domain_aligned_keywords =
        brands::are_host_keywords_aligned(&host_lower, registrable_domain, &all_host_keywords);

    // Check if overall behavior is expected (legitimate)
    let is_expected_behavior = if has_brand_or_saas_mismatch {
        false
    } else {
        brands::is_expected_behavior(
            &host_lower,
            registrable_domain,
            &all_host_keywords,
            &all_path_keywords,
        )
    };

    TokenFeatures {
        security_keywords_host,
        financial_keywords_host,
        urgency_keywords_host,
        security_keywords_path,
        financial_keywords_path,
        urgency_keywords_path,
        suspicious_query_tokens,
        suspicious_host_token_count,
        suspicious_path_token_count,
        suspicious_query_token_count,
        has_login_in_path,
        has_verify_in_path,
        has_update_in_path,
        has_password_in_path,
        has_token_in_query,
        has_expected_path_keywords,
        has_domain_aligned_keywords,
        has_brand_domain_mismatch: has_brand_or_saas_mismatch,
        mismatched_brand_count: if is_free_hosting_abuse {
            brand_check.mismatched_brands.len().max(1)
        } else {
            brand_check.mismatched_brands.len()
        },
        is_expected_behavior,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use pg_url::normalize_url;

    fn normalize(url: &str) -> NormalizedUrl {
        normalize_url(url).expect("test URL should parse")
    }

    // ── Leetspeak normalization tests ─────────────────────────────────────

    #[test]
    fn test_normalize_leetspeak_basic() {
        assert_eq!(normalize_leetspeak("l0gin"), "login");
        assert_eq!(normalize_leetspeak("s3cur3"), "secure");
        assert_eq!(normalize_leetspeak("p@ypal"), "paypal");
    }

    #[test]
    fn test_normalize_leetspeak_mixed() {
        assert_eq!(normalize_leetspeak("l0gin"), "login");
        assert_eq!(normalize_leetspeak("v3r1fy"), "verify");
        assert_eq!(normalize_leetspeak("p@ssw0rd"), "password");
    }

    #[test]
    fn test_normalize_leetspeak_no_change() {
        // Already plain text — no change
        assert_eq!(normalize_leetspeak("login"), "login");
        assert_eq!(normalize_leetspeak("bank"), "bank");
        assert_eq!(normalize_leetspeak(""), "");
    }

    #[test]
    fn test_leetspeak_url_detection() {
        // Leetspeak in host — should match via normalization
        // Note: avoid @ in hostname as URL parsers interpret it as credentials
        let url = normalize("https://l0gin-p4ypal.evilland.com/verify");
        let features = extract_token_features(&url);
        assert!(
            features
                .security_keywords_host
                .contains(&"login".to_string())
                || features
                    .security_keywords_host
                    .contains(&"log-in".to_string())
        );
    }

    // ── Token boundary matching tests ─────────────────────────────────────

    #[test]
    fn test_is_token_boundary_match_exact() {
        assert!(is_token_boundary_match("login", "login"));
        assert!(is_token_boundary_match("bank", "bank"));
        assert!(!is_token_boundary_match("login", ""));
        assert!(!is_token_boundary_match("", "login"));
    }

    #[test]
    fn test_is_token_boundary_match_hyphenated() {
        // "login" appears as a standalone token separated by hyphens
        assert!(is_token_boundary_match("secure-login-page", "login"));
        assert!(is_token_boundary_match("login-page", "login"));
        assert!(is_token_boundary_match("page-login", "login"));
    }

    #[test]
    fn test_is_token_boundary_match_dot_separated() {
        assert!(is_token_boundary_match("secure.login.page", "login"));
        assert!(is_token_boundary_match("paypal.security", "paypal"));
    }

    #[test]
    fn test_is_token_boundary_match_underscore() {
        assert!(is_token_boundary_match("secure_login_page", "login"));
        assert!(is_token_boundary_match("verify_account", "verify"));
    }

    #[test]
    fn test_is_token_boundary_match_slash() {
        assert!(is_token_boundary_match("banking/login/verify", "login"));
        assert!(is_token_boundary_match("banking/login/verify", "banking"));
        assert!(is_token_boundary_match("banking/login/verify", "verify"));
    }

    #[test]
    fn test_no_false_positive_substring() {
        // "tax" should NOT match "taxi"
        assert!(!is_token_boundary_match("taxi", "tax"));
        // "pay" should NOT match "payload"
        assert!(!is_token_boundary_match("payload", "pay"));
        // "bank" should NOT match "bankruptcy"
        assert!(!is_token_boundary_match("bankruptcy", "bank"));
        // "secure" should NOT match "secureness"
        assert!(!is_token_boundary_match("secureness", "secure"));
    }

    #[test]
    fn test_no_false_positive_within_words() {
        // "pin" should not match "spinning"
        assert!(!is_token_boundary_match("spinning", "pin"));
        // "token" should not match "tokenization"
        assert!(!is_token_boundary_match("tokenization", "token"));
        // "card" should not match "cardboard"
        assert!(!is_token_boundary_match("cardboard", "card"));
    }

    // ── Existing test cases (preserved) ───────────────────────────────────

    #[test]
    fn test_clear_url_no_keywords() {
        let url = normalize("https://example.com/about/contact");
        let features = extract_token_features(&url);
        assert_eq!(features.suspicious_host_token_count, 0);
        assert_eq!(features.suspicious_path_token_count, 0);
    }

    #[test]
    fn test_login_in_path() {
        let url = normalize("https://example.com/login");
        let features = extract_token_features(&url);
        assert!(features.has_login_in_path);
        assert!(features.suspicious_path_token_count > 0);
    }

    #[test]
    fn test_verify_in_path() {
        let url = normalize("https://example.com/verify-account");
        let features = extract_token_features(&url);
        assert!(features.has_verify_in_path);
    }

    #[test]
    fn test_banking_keywords_in_path() {
        let url = normalize("https://example.com/banking/account/verify");
        let features = extract_token_features(&url);
        assert!(
            features
                .financial_keywords_path
                .contains(&"banking".to_string())
                || features
                    .financial_keywords_path
                    .contains(&"bank".to_string())
        );
        assert!(features.has_verify_in_path);
    }

    #[test]
    fn test_brand_in_host() {
        let url = normalize("https://secure-paypal-login.attacker.test/verify");
        let features = extract_token_features(&url);
        assert!(
            features
                .financial_keywords_host
                .contains(&"paypal".to_string())
                || features
                    .financial_keywords_host
                    .contains(&"pay".to_string())
        );
        assert!(
            features
                .security_keywords_host
                .contains(&"secure".to_string())
                || features
                    .security_keywords_host
                    .contains(&"login".to_string())
        );
    }

    #[test]
    fn test_urgency_keywords() {
        let url = normalize("https://example.com/urgent/action-required");
        let features = extract_token_features(&url);
        assert!(
            features
                .urgency_keywords_path
                .contains(&"urgent".to_string())
                || features
                    .urgency_keywords_path
                    .contains(&"action-required".to_string())
        );
    }

    #[test]
    fn test_token_in_query() {
        let url = normalize("https://example.com/callback?token=abc123");
        let features = extract_token_features(&url);
        assert!(features.has_token_in_query);
        assert!(features.suspicious_query_token_count > 0);
    }

    #[test]
    fn test_password_in_path() {
        let url = normalize("https://example.com/enter-password");
        let features = extract_token_features(&url);
        assert!(features.has_password_in_path);
    }

    #[test]
    fn test_clear_host_no_keywords() {
        let url = normalize("https://www.google.com/search?q=rust");
        let features = extract_token_features(&url);
        assert_eq!(features.suspicious_host_token_count, 0);
        assert!(!features.has_login_in_path);
        assert!(!features.has_password_in_path);
    }

    #[test]
    fn test_multiple_keywords() {
        let url = normalize("https://secure-banking-login.evil.com/verify/password/update");
        let features = extract_token_features(&url);
        assert!(features.suspicious_host_token_count > 0);
        assert!(features.suspicious_path_token_count > 0);
        assert!(features.has_login_in_path || features.has_verify_in_path);
        assert!(features.has_password_in_path || features.has_update_in_path);
    }

    #[test]
    fn test_oauth_callback() {
        let url = normalize("https://app.example.com/oauth/callback?code=abc&state=xyz");
        let features = extract_token_features(&url);
        // "code" is not in our token dictionaries, so should have 0 or very few
        assert!(features.suspicious_query_token_count < 3);
    }

    #[test]
    fn test_query_with_session() {
        let url = normalize("https://example.com/profile?session_id=abc123");
        let features = extract_token_features(&url);
        assert!(features.has_token_in_query);
    }

    #[test]
    fn test_find_matching_keywords() {
        // "secure-login" should match both "secure" and "login"
        let matches = find_matching_keywords("secure-login", SECURITY_KEYWORDS);
        assert!(!matches.is_empty());
        assert!(matches.iter().any(|m| m == "secure" || m == "login"));
    }

    #[test]
    fn test_find_keywords_in_path() {
        let matches = find_keywords_in_path("/banking/login/verify", FINANCIAL_KEYWORDS);
        assert!(!matches.is_empty());
    }

    // ── New tests for false positive prevention ───────────────────────────

    #[test]
    fn test_no_false_positive_taxi() {
        // "tax" should NOT match in "taxi"
        let matches = find_matching_keywords("taxi", &["tax"]);
        assert!(matches.is_empty());
    }

    #[test]
    fn test_no_false_positive_payload() {
        // "pay" should NOT match in "payload"
        let matches = find_matching_keywords("payload", &["pay"]);
        assert!(matches.is_empty());
    }

    #[test]
    fn test_no_false_positive_bankruptcy_in_path() {
        let matches = find_keywords_in_path("/bankruptcy/filing", &["bank"]);
        assert!(matches.is_empty());
    }

    #[test]
    fn test_no_false_positive_cardboard() {
        let matches = find_keywords_in_path("/cardboard/box", &["card"]);
        assert!(matches.is_empty());
    }

    #[test]
    fn test_exact_keyword_still_matches() {
        // These should still match as exact tokens
        let matches = find_matching_keywords("bank", &["bank"]);
        assert!(matches.contains(&"bank".to_string()));
    }

    #[test]
    fn test_hyphenated_keyword_still_matches() {
        // "secure" in "my-secure-page" is a boundary match
        let matches = find_matching_keywords("my-secure-page", &["secure"]);
        assert!(matches.contains(&"secure".to_string()));
    }

    #[test]
    fn test_underscore_keyword_still_matches() {
        // "verify" in "verify_account" — underscore is a non-alpha boundary
        let matches = find_matching_keywords("verify_account", &["verify"]);
        assert!(matches.contains(&"verify".to_string()));
    }

    // ── Leetspeak integration tests ───────────────────────────────────────

    #[test]
    fn test_leetspeak_login_in_path() {
        let url = normalize("https://example.com/l0gin");
        let features = extract_token_features(&url);
        assert!(features.has_login_in_path);
    }

    #[test]
    fn test_leetspeak_paypal_in_host() {
        // Note: avoid @ in hostname as URL parsers interpret it as credentials
        let url = normalize("https://p4ypal-secure.com/login");
        let features = extract_token_features(&url);
        assert!(
            features
                .financial_keywords_host
                .contains(&"paypal".to_string())
                || features
                    .financial_keywords_host
                    .contains(&"pay".to_string())
        );
    }

    #[test]
    fn test_leetspeak_verify_in_path() {
        let url = normalize("https://example.com/v3r1fy-4ccount");
        let features = extract_token_features(&url);
        assert!(features.has_verify_in_path);
    }

    #[test]
    fn test_leetspeak_token_in_query() {
        let url = normalize("https://example.com/callback?t0k3n=abc123");
        let features = extract_token_features(&url);
        assert!(features.has_token_in_query);
    }

    #[test]
    fn test_leetspeak_combined_attack() {
        // Simulates a sophisticated phishing URL with mixed leetspeak
        let url = normalize("https://s3cur3-b4nking-l0gin.evilland.com/v3r1fy/p@ssw0rd");
        let features = extract_token_features(&url);
        assert!(features.suspicious_host_token_count > 0);
        assert!(features.suspicious_path_token_count > 0);
    }

    // ── Performance / edge case tests ──────────────────────────────────

    #[test]
    fn test_very_long_url_still_works() {
        let long_host = format!("{}-secure-{}", "a".repeat(200), "b".repeat(200));
        let url = normalize(&format!("https://{}/login", long_host));
        let features = extract_token_features(&url);
        assert!(
            features.suspicious_host_token_count > 0
                || features
                    .security_keywords_host
                    .contains(&"secure".to_string())
        );
    }
}
