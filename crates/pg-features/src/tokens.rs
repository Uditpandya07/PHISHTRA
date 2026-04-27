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

use crate::models::TokenFeatures;
use pg_url::models::NormalizedUrl;

// ---------------------------------------------------------------------------
// Token dictionaries
// ---------------------------------------------------------------------------

/// Security/login-related keywords commonly found in phishing URLs.
const SECURITY_KEYWORDS: &[&str] = &[
    "login", "log-in", "signin", "sign-in", "signin",
    "secure", "security", "secured",
    "verify", "verification", "verify-account",
    "authenticate", "authentication", "auth",
    "authorize", "authorization",
    "validate", "validation",
    "credential", "credentials",
    "protect", "protection", "protected",
    "privacy", "private",
    "ssl", "tls", "encrypt", "encrypted", "encryption",
    "certificate", "cert",
    "twofactor", "2fa", "mfa", "otp",
    "2step", "two-step",
    "identity", "identify",
    "access", "access-control",
    "unlock", "unlock-account",
    "sso", "single-sign-on",
    "saml", "oauth",
    "session", "sessions",
];

/// Financial/banking keywords commonly targeted by phishers.
const FINANCIAL_KEYWORDS: &[&str] = &[
    "bank", "banking", "bankof",
    "paypal", "pay-pal", "paypal",
    "payment", "payments",
    "transfer", "wire-transfer",
    "transaction", "transactions",
    "account", "accounts",
    "card", "credit", "credit-card", "debit-card",
    "visa", "mastercard", "amex", "american-express",
    "wallet", "digital-wallet",
    "invoice", "billing", "bill",
    "deposit", "withdraw", "withdrawal",
    "refund", "reimbursement",
    "balance", "statement",
    "finance", "financial",
    "loan", "mortgage",
    "insurance", "claim",
    "tax", "taxes", "tax-refund",
    "investment", "invest",
    "stock", "trade", "trading",
    "crypto", "bitcoin", "ethereum", "blockchain",
    "checkout", "check-out",
    "purchase", "buy",
    "pay", "paid",
    "debit", "credit",
    "reward", "cashback", "cash-back",
];

/// Urgency/alert keywords that create pressure to act quickly.
const URGENCY_KEYWORDS: &[&str] = &[
    "urgent", "urgent-action",
    "alert", "alert",
    "suspend", "suspended", "suspension",
    "terminate", "termination",
    "deactivate", "deactivation", "deactivated",
    "restrict", "restricted", "restriction",
    "block", "blocked",
    "freeze", "frozen",
    "expire", "expired", "expiration", "expiry",
    "limited", "limitation",
    "warning", "warn",
    "notice", "notification",
    "update", "updates", "upgrade",
    "renew", "renewal",
    "confirm", "confirmation",
    "action-required", "actionrequired", "action_required",
    "immediate", "immediately",
    "critical", "important",
    "attention", "attn",
    "overdue",
    "lock", "locked",
    "compromise", "compromised", "breach",
    "unusual-activity", "unusualactivity",
    "security-alert", "securityalert",
    "review", "review-required",
];

/// Credential/sensitive data keywords.
const CREDENTIAL_KEYWORDS: &[&str] = &[
    "password", "passwd", "pwd",
    "passcode", "pass-code",
    "pin", "secret",
    "token", "access-token", "api-key",
    "apikey", "api_key",
    "secret-key", "secretkey",
    "private-key", "privatekey",
    "credential", "credentials",
    "ssn", "social-security",
    "dob", "date-of-birth",
    "otp", "one-time-password", "one-time-pin",
    "security-code", "securitycode",
    "cvv", "cvc",
    "account-number", "accountnumber",
    "routing-number", "routingnumber",
    "personal-info", "personalinfo",
];

// ---------------------------------------------------------------------------
// Feature extraction
// ---------------------------------------------------------------------------

/// Check if a path segment or domain label matches a list of keywords.
fn find_matching_keywords(input: &str, keywords: &[&str]) -> Vec<String> {
    let input_lower = input.to_lowercase();
    keywords
        .iter()
        .filter(|kw| {
            // Match whole words or hyphen-separated segments
            let kw_lower = kw.to_lowercase();
            input_lower == kw_lower
                || input_lower.starts_with(&format!("{}-", kw_lower))
                || input_lower.ends_with(&format!("-{}", kw_lower))
                || input_lower.contains(&format!("-{}-", kw_lower))
                || input_lower.contains(&format!("{}", kw_lower))
        })
        .map(|s| s.to_string())
        .collect()
}

/// Check for keywords in a path string by splitting into segments.
fn find_keywords_in_path(path: &str, keywords: &[&str]) -> Vec<String> {
    let segments: Vec<&str> = path
        .split('/')
        .chain(path.split('-'))
        .chain(path.split('_'))
        .chain(path.split('.'))
        .filter(|s| !s.is_empty())
        .collect();

    let input_lower = path.to_lowercase();
    keywords
        .iter()
        .filter(|kw| {
            let kw_lower = kw.to_lowercase();
            segments.contains(&kw_lower.as_str()) || input_lower.contains(kw_lower.as_str())
        })
        .map(|s| s.to_string())
        .collect::<std::collections::BTreeSet<_>>()
        .into_iter()
        .collect()
}

/// Extract suspicious token features from a normalized URL.
///
/// Scans the host, path, and query components for known suspicious keywords
/// and returns categorized token presence features.
pub fn extract_token_features(url: &NormalizedUrl) -> TokenFeatures {
    let host_lower = url.normalized_host.to_lowercase();
    let path_lower = url.normalized_path.to_lowercase();
    let query_lower = url.normalized_query.as_deref().unwrap_or("").to_lowercase();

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
            let key_lower = key.to_lowercase();
            let value_lower = value.as_deref().unwrap_or("").to_lowercase();

            for kw in &all_keywords {
                if key_lower.contains(kw) {
                    tokens.push(format!("param:{}", kw));
                }
                if value_lower.contains(kw) {
                    tokens.push(format!("value:{}", kw));
                }
            }
        }

        tokens.sort();
        tokens.dedup();
        tokens
    };

    // Counts
    let suspicious_host_token_count = security_keywords_host.len()
        + financial_keywords_host.len()
        + urgency_keywords_host.len();

    let suspicious_path_token_count = security_keywords_path.len()
        + financial_keywords_path.len()
        + urgency_keywords_path.len();

    let suspicious_query_token_count = suspicious_query_tokens.len();

    // Specific boolean flags for common high-signal patterns
    let has_login_in_path = path_lower.contains("login") || path_lower.contains("signin");
    let has_verify_in_path = path_lower.contains("verify") || path_lower.contains("confirm");
    let has_update_in_path = path_lower.contains("update") || path_lower.contains("upgrade");
    let has_password_in_path = path_lower.contains("password") || path_lower.contains("credential");
    let has_token_in_query = query_lower.contains("token")
        || query_lower.contains("session")
        || query_lower.contains("api_key")
        || query_lower.contains("apikey")
        || query_lower.contains("secret");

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
            features.financial_keywords_path.contains(&"banking".to_string())
            || features.financial_keywords_path.contains(&"bank".to_string())
        );
        assert!(features.has_verify_in_path);
    }

    #[test]
    fn test_brand_in_host() {
        let url = normalize("https://secure-paypal-login.attacker.test/verify");
        let features = extract_token_features(&url);
        assert!(
            features.financial_keywords_host.contains(&"paypal".to_string())
            || features.financial_keywords_host.contains(&"pay".to_string())
        );
        assert!(features.security_keywords_host.contains(&"secure".to_string())
            || features.security_keywords_host.contains(&"login".to_string()));
    }

    #[test]
    fn test_urgency_keywords() {
        let url = normalize("https://example.com/urgent/action-required");
        let features = extract_token_features(&url);
        assert!(features.urgency_keywords_path.contains(&"urgent".to_string())
            || features.urgency_keywords_path.contains(&"action-required".to_string()));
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
        let matches = find_matching_keywords("secure-login", SECURITY_KEYWORDS);
        assert!(!matches.is_empty());
        assert!(matches.iter().any(|m| m == "secure" || m == "login"));
    }

    #[test]
    fn test_find_keywords_in_path() {
        let matches = find_keywords_in_path("/banking/login/verify", FINANCIAL_KEYWORDS);
        assert!(!matches.is_empty());
    }
}
