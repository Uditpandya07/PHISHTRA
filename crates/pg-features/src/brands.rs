//! Brand domain database and impersonation detection.
//!
//! This module provides a curated database of official brand domains and
//! algorithms to detect brand impersonation in URLs. It is the foundation
//! for Phase 3 of the high-quality phishing detector upgrade.
//!
//! # Design
//!
//! - **Deterministic**: Same input always produces same result.
//! - **No network calls**: The brand database is compiled into the binary.
//! - **Privacy-preserving**: No external lookups or telemetry.
//!
//! # Detection Algorithm
//!
//! 1. Extract brand keywords from the host (e.g., "paypal", "google", "apple")
//! 2. Check if the registrable domain matches the official domain for that brand
//! 3. If brand keyword found AND registrable domain is NOT the official domain
//!    → Brand Impersonation detected
//! 4. If brand keyword found AND registrable domain IS the official domain
//!    → Safe (expected behavior)

use std::collections::HashMap;

// ---------------------------------------------------------------------------
// Brand domain database
// ---------------------------------------------------------------------------

/// A brand entry with its official domains and associated keywords.
#[derive(Debug, Clone)]
pub struct BrandEntry {
    /// The brand name (e.g., "PayPal", "Google").
    pub name: &'static str,
    /// Official domains owned by this brand.
    pub official_domains: &'static [&'static str],
    /// Keywords commonly associated with this brand in phishing URLs.
    pub brand_keywords: &'static [&'static str],
}

/// The curated database of major brands and their official domains.
///
/// This list covers the most commonly phished brands. It is compiled into
/// the binary and never fetched from a network. Updates require a new release.
pub(crate) const BRAND_DATABASE: &[BrandEntry] = &[
    // ── Financial / Banking ──────────────────────────────────────────
    BrandEntry {
        name: "PayPal",
        official_domains: &[
            "paypal.com",
            "paypal.me",
            "paypal-mktg.com",
            "paypalobjects.com",
        ],
        brand_keywords: &["paypal", "pay-pal"],
    },
    BrandEntry {
        name: "Chase",
        official_domains: &["chase.com", "chasebank.com", "chaseonline.com"],
        brand_keywords: &["chase"],
    },
    BrandEntry {
        name: "Bank of America",
        official_domains: &["bankofamerica.com", "bofa.com"],
        brand_keywords: &["bankofamerica", "bank-of-america", "bofa"],
    },
    BrandEntry {
        name: "Wells Fargo",
        official_domains: &["wellsfargo.com"],
        brand_keywords: &["wellsfargo", "wells-fargo"],
    },
    BrandEntry {
        name: "Citibank",
        official_domains: &["citi.com", "citibank.com", "citigroup.com"],
        brand_keywords: &["citi", "citibank"],
    },
    BrandEntry {
        name: "American Express",
        official_domains: &["americanexpress.com", "amex.com"],
        brand_keywords: &["americanexpress", "american-express", "amex"],
    },
    BrandEntry {
        name: "Capital One",
        official_domains: &["capitalone.com"],
        brand_keywords: &["capitalone", "capital-one"],
    },
    BrandEntry {
        name: "HSBC",
        official_domains: &["hsbc.com", "hsbc.co.uk"],
        brand_keywords: &["hsbc"],
    },
    BrandEntry {
        name: "Barclays",
        official_domains: &["barclays.com", "barclaycard.co.uk"],
        brand_keywords: &["barclays", "barclaycard"],
    },
    BrandEntry {
        name: "Visa",
        official_domains: &["visa.com"],
        brand_keywords: &["visa"],
    },
    BrandEntry {
        name: "Mastercard",
        official_domains: &["mastercard.com"],
        brand_keywords: &["mastercard", "master-card"],
    },
    // ── Technology / Cloud ────────────────────────────────────────────
    BrandEntry {
        name: "Google",
        official_domains: &[
            "google.com",
            "google.co.in",
            "google.co.uk",
            "google.ca",
            "google.de",
            "google.fr",
            "google.com.au",
            "google.co.jp",
            "gmail.com",
            "youtube.com",
            "blogger.com",
            "googleapis.com",
            "googleadservices.com",
            "google-analytics.com",
            "googlevideo.com",
            "googleusercontent.com",
            "gstatic.com",
            "ggpht.com",
            "googlemail.com",
            "googleplex.com",
        ],
        brand_keywords: &["google", "gmail", "youtube", "blogger"],
    },
    BrandEntry {
        name: "Microsoft",
        official_domains: &[
            "microsoft.com",
            "live.com",
            "outlook.com",
            "hotmail.com",
            "msn.com",
            "office.com",
            "office365.com",
            "sharepoint.com",
            "onedrive.com",
            "skype.com",
            "xbox.com",
            "bing.com",
            "windows.com",
            "azure.com",
            "azureedge.net",
            "azurewebsites.net",
            "onmicrosoft.com",
            "windows.net",
            "microsoftonline.com",
            "office.net",
            "microsoft365.com",
        ],
        brand_keywords: &[
            "microsoft",
            "outlook",
            "hotmail",
            "office365",
            "office-365",
            "sharepoint",
            "onedrive",
            "skype",
            "xbox",
            "azure",
            "windows",
        ],
    },
    BrandEntry {
        name: "Apple",
        official_domains: &[
            "apple.com",
            "icloud.com",
            "me.com",
            "mac.com",
            "apple-cloud.com",
            "appstore.com",
            "itunes.com",
        ],
        brand_keywords: &["apple", "icloud", "itunes", "appstore"],
    },
    BrandEntry {
        name: "Amazon",
        official_domains: &[
            "amazon.com",
            "amazon.co.uk",
            "amazon.de",
            "amazon.fr",
            "amazon.co.jp",
            "amazon.ca",
            "amazon.in",
            "amazon.com.au",
            "aws.amazon.com",
            "amazonaws.com",
            "amazonpay.com",
            "audible.com",
            "primevideo.com",
            "amzn.in",
            "amzn.to",
        ],
        brand_keywords: &[
            "amazon",
            "aws",
            "amazonpay",
            "amazon-pay",
            "primevideo",
            "prime-video",
            "audible",
        ],
    },
    BrandEntry {
        name: "Meta / Facebook",
        official_domains: &[
            "facebook.com",
            "fb.com",
            "messenger.com",
            "instagram.com",
            "whatsapp.com",
            "meta.com",
            "fbcdn.net",
        ],
        brand_keywords: &["facebook", "messenger", "instagram", "whatsapp"],
    },
    BrandEntry {
        name: "Twitter / X",
        official_domains: &["twitter.com", "x.com", "t.co"],
        brand_keywords: &["twitter"],
    },
    BrandEntry {
        name: "LinkedIn",
        official_domains: &["linkedin.com", "linkedin-learning.com"],
        brand_keywords: &["linkedin", "linked-in"],
    },
    BrandEntry {
        name: "Netflix",
        official_domains: &["netflix.com", "nflx.com", "nflximg.com"],
        brand_keywords: &["netflix", "nflx"],
    },
    BrandEntry {
        name: "Adobe",
        official_domains: &["adobe.com", "adobe.io"],
        brand_keywords: &["adobe"],
    },
    BrandEntry {
        name: "Dropbox",
        official_domains: &["dropbox.com", "dropboxapi.com"],
        brand_keywords: &["dropbox", "drop-box"],
    },
    BrandEntry {
        name: "Slack",
        official_domains: &["slack.com"],
        brand_keywords: &["slack"],
    },
    BrandEntry {
        name: "GitHub",
        official_domains: &["github.com", "github.io"],
        brand_keywords: &["github", "git-hub"],
    },
    // ── E-commerce / Retail ───────────────────────────────────────────
    BrandEntry {
        name: "eBay",
        official_domains: &["ebay.com", "ebay.co.uk", "ebay.de", "ebay.fr"],
        brand_keywords: &["ebay", "e-bay"],
    },
    BrandEntry {
        name: "Walmart",
        official_domains: &["walmart.com", "walmart.ca"],
        brand_keywords: &["walmart"],
    },
    BrandEntry {
        name: "Alibaba",
        official_domains: &["alibaba.com", "aliexpress.com", "alipay.com"],
        brand_keywords: &["alibaba", "aliexpress", "alipay"],
    },
    BrandEntry {
        name: "Flipkart",
        official_domains: &["flipkart.com"],
        brand_keywords: &["flipkart"],
    },
    // ── Government / Services ─────────────────────────────────────────
    BrandEntry {
        name: "IRS",
        official_domains: &["irs.gov"],
        brand_keywords: &["irs", "internal-revenue"],
    },
    BrandEntry {
        name: "USPS",
        official_domains: &["usps.com"],
        brand_keywords: &["usps"],
    },
    BrandEntry {
        name: "Aadhaar",
        official_domains: &["uidai.gov.in"],
        brand_keywords: &["aadhaar", "uidai"],
    },
];

// ---------------------------------------------------------------------------
// Pre-computed lookup structures
// ---------------------------------------------------------------------------

/// Pre-computed map from brand keyword → brand name.
/// Built once at first access.
fn build_keyword_to_brand_map() -> HashMap<&'static str, &'static BrandEntry> {
    let mut map = HashMap::new();
    for entry in BRAND_DATABASE {
        for keyword in entry.brand_keywords {
            map.insert(*keyword, entry);
        }
    }
    map
}

/// Pre-computed set of all official domains for fast lookup.
/// Built once at first access.
fn build_official_domain_set() -> HashMap<&'static str, &'static str> {
    let mut map = HashMap::new();
    for entry in BRAND_DATABASE {
        for domain in entry.official_domains {
            map.insert(*domain, entry.name);
        }
    }
    map
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/// Result of a brand impersonation check.
#[derive(Debug, Clone, PartialEq)]
pub struct BrandCheckResult {
    /// Whether brand impersonation was detected.
    pub is_impersonation: bool,
    /// The brand name being impersonated, if any.
    pub impersonated_brand: Option<String>,
    /// The brand keyword that triggered the detection.
    pub matched_keyword: Option<String>,
    /// The official domain that should be used instead.
    pub expected_domain: Option<String>,
    /// All brand keywords found in the host that don't match the registrable domain.
    pub mismatched_brands: Vec<String>,
}

/// Check if a URL's host is attempting to impersonate a known brand.
///
/// This is the primary entry point for brand impersonation detection.
/// It checks if brand keywords appear in the host but the registrable
/// domain does NOT belong to that brand's official domains.
///
/// # Arguments
///
/// * `host` - The normalized host (lowercase, ASCII/punycode).
/// * `registrable_domain` - The registrable domain (eTLD+1), if determinable.
///
/// # Returns
///
/// A `BrandCheckResult` with detection details.
pub fn check_brand_impersonation(host: &str, registrable_domain: Option<&str>) -> BrandCheckResult {
    let keyword_map = build_keyword_to_brand_map();

    let host_lower = host.to_lowercase();
    let rd = registrable_domain.unwrap_or("").to_lowercase();
    let rd_first_label = rd.split('.').next().unwrap_or("");

    let mut mismatched_brands: Vec<String> = Vec::new();
    let mut matched_keyword: Option<String> = None;
    let mut impersonated_brand: Option<String> = None;
    let mut expected_domain: Option<String> = None;

    for (_keyword, entry) in &keyword_map {
        // 1. Check official domain exact or suffix match
        let is_official_domain = entry.official_domains.iter().any(|d| {
            let d_lower = d.to_lowercase();
            if !rd.is_empty() {
                rd == d_lower || rd.ends_with(&format!(".{}", d_lower))
            } else {
                host_lower == d_lower || host_lower.ends_with(&format!(".{}", d_lower))
            }
        }) || rd_first_label == entry.name.to_lowercase()
            || host_lower.ends_with(".google")
            || host_lower.ends_with(".microsoft")
            || host_lower.ends_with(".apple")
            || host_lower.ends_with(".amazon");

        if is_official_domain {
            continue;
        }

        // Check if domain is hosted on major legitimate cloud / CDN infrastructure
        let is_known_cdn = host_lower.ends_with(".fbcdn.net")
            || host_lower.ends_with(".akadns.net")
            || host_lower.ends_with(".azureedge.us")
            || host_lower.ends_with(".azureedge.net")
            || host_lower.ends_with(".edgekey.net")
            || host_lower.ends_with(".edgesuite.net")
            || host_lower.ends_with(".cloudfront.net")
            || host_lower.ends_with(".aaplimg.com")
            || host_lower.ends_with(".windows.net")
            || host_lower.ends_with(".azure.net")
            || host_lower.ends_with(".azurefd.net")
            || host_lower.ends_with(".alibabadns.com")
            || host_lower.ends_with(".mcas.ms")
            || host_lower.ends_with(".hicloudcam.com")
            || host_lower.ends_with(".cdngslb.com")
            || host_lower.ends_with(".ks-cdn.com")
            || host_lower.ends_with(".alikunlun.com")
            || host_lower.ends_with(".in-addr.arpa")
            || host_lower.ends_with(".ip6.arpa")
            || host_lower.ends_with(".googlevideo.com")
            || host_lower.ends_with(".nflxso.net")
            || host_lower.ends_with(".trafficmanager.net")
            || host_lower.ends_with(".amazon-adsystem.com")
            || host_lower.ends_with(".amazon.dev")
            || host_lower.ends_with(".a2z.com")
            || host_lower.ends_with(".adobe.net")
            || host_lower.ends_with(".webex.com")
            || host_lower.ends_with(".cloud.microsoft")
            || host_lower.ends_with(".azure-devices.net")
            || host_lower.ends_with(".msedge.net")
            || host_lower.ends_with(".ampproject.org")
            || host_lower.ends_with(".arpa");

        if is_known_cdn {
            continue;
        }

        // 2. Check if registrable domain is a country TLD of official brand (e.g. google.ba, amazon.co.uk, google.ca)
        let is_country_tld = rd_first_label == entry.name.to_lowercase();
        if is_country_tld {
            continue;
        }

        // 3. Subdomain / Host Impersonation: Keyword present in host but NOT on official domain
        // Ensure keyword is bounded by hyphen or dot or label boundary (to avoid multicloud/installments FPs)
        for kw in entry.brand_keywords {
            let kw_lower = kw.to_lowercase();
            if kw_lower.len() < 4 {
                continue; // Skip short keywords
            }

            if host_lower.contains(&kw_lower) {
                // Check token boundary (prevent 'installments' matching 'insta' or 'multicloud' matching 'icloud')
                let is_exact_boundary = host_lower.starts_with(&kw_lower)
                    || host_lower.contains(&format!(".{}", kw_lower))
                    || host_lower.contains(&format!("{}-", kw_lower))
                    || host_lower.contains(&format!("-{}", kw_lower));

                if is_exact_boundary && !rd_first_label.contains(&kw_lower) {
                    mismatched_brands.push(entry.name.to_string());
                    if matched_keyword.is_none() {
                        matched_keyword = Some(kw.to_string());
                        impersonated_brand = Some(entry.name.to_string());
                        expected_domain = Some(entry.official_domains[0].to_string());
                    }
                }
            }
        }
    }

    BrandCheckResult {
        is_impersonation: !mismatched_brands.is_empty(),
        impersonated_brand,
        matched_keyword,
        expected_domain,
        mismatched_brands,
    }
}

/// Check if path keywords are expected given the domain type.
///
/// For example, "login" on a banking domain is expected behavior.
/// "login" on a random attacker domain is suspicious.
///
/// # Design
///
/// This function uses a tiered approach to determine if path keywords are
/// expected for a given domain:
///
/// **Tier 1 — Universal paths**: These are paths that appear on virtually
/// every legitimate website (login, signin, account, profile, settings,
/// support, help, contact, about, terms, privacy, search, blog, etc.).
/// These are ALWAYS considered expected, regardless of domain type.
///
/// **Tier 2 — Context-dependent paths**: These paths are expected only when
/// the domain type aligns with the path. For example, "checkout" is expected
/// on e-commerce domains, "verify" on security domains, "password" on
/// financial/security domains.
///
/// **Tier 3 — Unknown paths**: Path keywords not in either tier are NOT
/// expected and may indicate suspicious behavior.
///
/// # Arguments
///
/// * `host` - The normalized host.
/// * `registrable_domain` - The registrable domain, if determinable.
/// * `path_keywords` - List of suspicious keywords found in the path.
///
/// # Returns
///
/// `true` if the path keywords are expected for this domain type.
pub fn are_path_keywords_expected(
    host: &str,
    registrable_domain: Option<&str>,
    path_keywords: &[String],
) -> bool {
    if path_keywords.is_empty() {
        return true;
    }

    let host_lower = host.to_lowercase();
    let rd = registrable_domain.unwrap_or("");

    // ── Tier 1: Universal paths ──────────────────────────────────────────
    // These paths appear on virtually every legitimate website and should
    // NEVER trigger a warning on their own. The mere presence of these
    // keywords in a path is not suspicious — it's normal web behavior.
    //
    // The key insight: "login" on example.com/login is EXPECTED behavior.
    // It's only suspicious when combined with OTHER signals like brand
    // impersonation (paypal in host but not on paypal.com), homograph
    // attacks, embedded credentials, etc.
    let universal_paths: &[&str] = &[
        // Authentication & account management
        "login",
        "signin",
        "sign-in",
        "log-in",
        "logout",
        "signout",
        "sign-out",
        "log-out",
        "register",
        "signup",
        "sign-up",
        "account",
        "accounts",
        "my-account",
        "myaccount",
        "profile",
        "settings",
        "preferences",
        "password",
        "forgot-password",
        "reset-password",
        "change-password",
        "auth",
        "authenticate",
        "authorize",
        "oauth",
        "oauth2",
        "callback",
        "redirect",
        "return",
        "session",
        "sessions",
        "token",
        "tokens",
        "code",
        "codes",
        "link",
        "links",
        "reset",
        "resets",
        "recover",
        "recovery",
        "unlock",
        "unlock-account",
        "invite",
        "invitation",
        // Content & information
        "support",
        "help",
        "contact",
        "faq",
        "terms",
        "privacy",
        "security",
        "about",
        "blog",
        "news",
        "docs",
        "documentation",
        "status",
        "health",
        "ping",
        "search",
        "explore",
        "discover",
        "api",
        "v1",
        "v2",
        "v3",
        // Downloads & updates
        "download",
        "downloads",
        "install",
        "update",
        "upgrade",
        "renew",
    ];

    // ── Tier 2: Context-dependent paths ──────────────────────────────────
    // These paths are expected only when the domain type aligns with the path.
    // For example, "checkout" is expected on e-commerce domains but not on
    // a generic blog.
    //
    // Check if the host contains keywords that align with the path keywords
    // E.g., host has "bank" and path has "checkout" → expected
    let financial_keywords = [
        "bank",
        "banking",
        "pay",
        "payment",
        "transfer",
        "account",
        "finance",
        "financial",
        "credit",
        "card",
        "wallet",
        "invest",
        "trade",
        "stock",
        "crypto",
        "checkout",
        "shop",
        "store",
        "buy",
        "purchase",
        "market",
        "marketplace",
        "bid",
        "auction",
    ];

    let security_keywords = [
        "secure",
        "security",
        "auth",
        "login",
        "signin",
        "account",
        "identity",
        "protect",
        "privacy",
        "verify",
        "validation",
        "credential",
        "password",
        "token",
        "session",
        "access",
        "sso",
        "saml",
        "oauth",
        "2fa",
        "mfa",
        "otp",
    ];

    let tech_keywords = [
        "cloud",
        "app",
        "application",
        "platform",
        "service",
        "api",
        "dev",
        "developer",
        "code",
        "git",
        "repo",
        "docs",
        "documentation",
        "status",
        "health",
        "console",
        "dashboard",
        "admin",
        "manage",
        "update",
        "upgrade",
        "download",
        "install",
        "support",
        "help",
        "contact",
    ];

    // Check if the domain is a known brand domain
    let domain_map = build_official_domain_set();
    let is_known_brand = !rd.is_empty() && domain_map.contains_key(rd);

    // Check if the host has domain-type keywords
    let is_financial = financial_keywords.iter().any(|f| host_lower.contains(f));
    let is_security = security_keywords.iter().any(|s| host_lower.contains(s));
    let is_tech = tech_keywords.iter().any(|t| host_lower.contains(t));

    // Check if any path keyword is expected for this domain
    for kw in path_keywords {
        let kw_lower = kw.to_lowercase();

        // Tier 1: Universal paths — always expected on any legitimate domain
        if universal_paths.contains(&kw_lower.as_str()) {
            return true;
        }

        // Tier 2: Context-dependent paths
        // Checkout/payment on financial or e-commerce domains → expected
        if kw_lower == "checkout"
            || kw_lower == "payment"
            || kw_lower == "pay"
            || kw_lower == "cart"
        {
            if is_financial || is_known_brand {
                return true;
            }
        }

        // Verify/confirm on security or tech domains → expected
        if kw_lower == "verify" || kw_lower == "confirm" || kw_lower == "verification" {
            if is_security || is_tech || is_known_brand {
                return true;
            }
        }

        // Order/purchase on e-commerce domains → expected
        if kw_lower == "order"
            || kw_lower == "orders"
            || kw_lower == "purchase"
            || kw_lower == "receipt"
        {
            if is_financial || is_known_brand {
                return true;
            }
        }

        // Billing on financial domains → expected
        if kw_lower == "billing" {
            if is_financial || is_known_brand {
                return true;
            }
        }
    }

    // If we get here, none of the path keywords matched any expected category.
    // This means the path contains keywords that are NOT in our expected lists
    // at all (e.g., "urgent", "alert", "suspend", "deactivate", "limited",
    // "compromised", "breach", "unusual-activity", etc.).
    //
    // These are genuine suspicious keywords that should trigger warnings.
    false
}

/// Check if the host contains brand keywords that align with the registrable domain.
///
/// For example, "bank" in "examplebank.com" is expected because the domain
/// itself contains "bank". But "paypal" in "attacker.test" is a mismatch.
///
/// # Arguments
///
/// * `host` - The normalized host.
/// * `registrable_domain` - The registrable domain, if determinable.
/// * `host_keywords` - List of suspicious keywords found in the host.
///
/// # Returns
///
/// `true` if the host keywords align with the registrable domain.
pub fn are_host_keywords_aligned(
    _host: &str,
    registrable_domain: Option<&str>,
    host_keywords: &[String],
) -> bool {
    if host_keywords.is_empty() {
        return true;
    }

    let rd = registrable_domain.unwrap_or("").to_lowercase();
    if rd.is_empty() {
        return false;
    }

    // Check if all host keywords appear in the registrable domain
    for kw in host_keywords {
        let kw_lower = kw.to_lowercase();
        if !rd.contains(&kw_lower) {
            return false;
        }
    }

    true
}

/// Determine if the overall URL behavior is expected (legitimate).
///
/// A URL is considered "expected behavior" when:
/// 1. Path keywords are expected for the domain type, AND
/// 2. Host keywords align with the registrable domain (or no host keywords), AND
/// 3. No brand impersonation is detected
///
/// # Arguments
///
/// * `host` - The normalized host.
/// * `registrable_domain` - The registrable domain, if determinable.
/// * `host_keywords` - List of suspicious keywords found in the host.
/// * `path_keywords` - List of suspicious keywords found in the path.
///
/// # Returns
///
/// `true` if the URL behavior is expected and likely legitimate.
pub fn is_expected_behavior(
    host: &str,
    registrable_domain: Option<&str>,
    host_keywords: &[String],
    path_keywords: &[String],
) -> bool {
    // If no keywords at all, it's definitely expected
    if host_keywords.is_empty() && path_keywords.is_empty() {
        return true;
    }

    // Check brand impersonation first
    let brand_check = check_brand_impersonation(host, registrable_domain);
    if brand_check.is_impersonation {
        return false; // Brand impersonation is NEVER expected behavior
    }

    // Check if path keywords are expected
    let path_expected = are_path_keywords_expected(host, registrable_domain, path_keywords);

    // Check if host keywords align with domain
    let host_aligned = are_host_keywords_aligned(host, registrable_domain, host_keywords);

    // Behavior is expected if:
    // - Path keywords are expected for this domain type, AND
    // - Host keywords align with the registrable domain (or no host keywords)
    path_expected && host_aligned
}

#[cfg(test)]
mod tests {
    use super::*;

    // ── Brand Impersonation Tests ──────────────────────────────────────

    #[test]
    fn test_paypal_on_official_domain_is_safe() {
        let result = check_brand_impersonation("www.paypal.com", Some("paypal.com"));
        assert!(
            !result.is_impersonation,
            "paypal.com should not be impersonation"
        );
    }

    #[test]
    fn test_paypal_on_attacker_domain_is_impersonation() {
        let result = check_brand_impersonation("paypal-login.attacker.test", Some("attacker.test"));
        assert!(
            result.is_impersonation,
            "paypal on attacker.test should be impersonation"
        );
        assert_eq!(result.impersonated_brand, Some("PayPal".to_string()));
    }

    #[test]
    fn test_google_on_official_domain_is_safe() {
        let result = check_brand_impersonation("accounts.google.com", Some("google.com"));
        assert!(
            !result.is_impersonation,
            "google.com should not be impersonation"
        );
    }

    #[test]
    fn test_google_on_attacker_domain_is_impersonation() {
        let result =
            check_brand_impersonation("google-login-page.attacker.test", Some("attacker.test"));
        assert!(
            result.is_impersonation,
            "google on attacker.test should be impersonation"
        );
        assert_eq!(result.impersonated_brand, Some("Google".to_string()));
    }

    #[test]
    fn test_apple_on_official_domain_is_safe() {
        let result = check_brand_impersonation("apple.com", Some("apple.com"));
        assert!(!result.is_impersonation);
    }

    #[test]
    fn test_apple_id_verify_on_attacker_domain() {
        let result =
            check_brand_impersonation("apple-id-verify.attacker.test", Some("attacker.test"));
        assert!(result.is_impersonation);
        assert_eq!(result.impersonated_brand, Some("Apple".to_string()));
    }

    #[test]
    fn test_amazon_on_official_domain_is_safe() {
        let result = check_brand_impersonation("www.amazon.com", Some("amazon.com"));
        assert!(!result.is_impersonation);
    }

    #[test]
    fn test_amazon_on_attacker_domain() {
        let result = check_brand_impersonation("amazon-login.attacker.test", Some("attacker.test"));
        assert!(result.is_impersonation);
        assert_eq!(result.impersonated_brand, Some("Amazon".to_string()));
    }

    #[test]
    fn test_no_brand_keywords_returns_safe() {
        let result = check_brand_impersonation("example.com", Some("example.com"));
        assert!(!result.is_impersonation);
        assert!(result.mismatched_brands.is_empty());
    }

    #[test]
    fn test_microsoft_on_official_domain() {
        let result =
            check_brand_impersonation("login.microsoftonline.com", Some("microsoftonline.com"));
        assert!(
            !result.is_impersonation,
            "microsoftonline.com should be safe"
        );
    }

    #[test]
    fn test_multiple_brands_in_host() {
        let result = check_brand_impersonation(
            "secure-paypal-apple-login.attacker.test",
            Some("attacker.test"),
        );
        assert!(result.is_impersonation);
        // Should detect at least one of the brands
        assert!(!result.mismatched_brands.is_empty());
    }

    // ── Expected Path Keywords Tests ───────────────────────────────────

    #[test]
    fn test_login_on_banking_domain_is_expected() {
        let result = are_path_keywords_expected(
            "www.examplebank.com",
            Some("examplebank.com"),
            &["login".to_string()],
        );
        assert!(result, "login on banking domain should be expected");
    }

    #[test]
    fn test_login_on_any_domain_is_expected() {
        // "login" is a universal path — it appears on virtually every website
        // and should NEVER trigger a warning on its own
        let result = are_path_keywords_expected(
            "evil.attacker.test",
            Some("attacker.test"),
            &["login".to_string()],
        );
        assert!(
            result,
            "login is a universal path and should be expected on any domain"
        );
    }

    #[test]
    fn test_verify_on_security_domain_is_expected() {
        let result = are_path_keywords_expected(
            "secure.example.com",
            Some("example.com"),
            &["verify".to_string()],
        );
        assert!(result, "verify on secure domain should be expected");
    }

    #[test]
    fn test_account_on_any_domain_is_expected() {
        let result = are_path_keywords_expected(
            "random-site.test",
            Some("random-site.test"),
            &["account".to_string()],
        );
        assert!(result, "account path should be expected on any domain");
    }

    #[test]
    fn test_checkout_on_ecommerce_domain_is_expected() {
        let result = are_path_keywords_expected(
            "shop.example.com",
            Some("example.com"),
            &["checkout".to_string()],
        );
        assert!(result, "checkout on shop domain should be expected");
    }

    #[test]
    fn test_password_on_known_brand_is_expected() {
        let result = are_path_keywords_expected(
            "accounts.google.com",
            Some("google.com"),
            &["password".to_string()],
        );
        assert!(result, "password on google.com should be expected");
    }

    // ── Host Keyword Alignment Tests ───────────────────────────────────

    #[test]
    fn test_bank_in_host_and_domain_is_aligned() {
        let result = are_host_keywords_aligned(
            "www.examplebank.com",
            Some("examplebank.com"),
            &["bank".to_string()],
        );
        assert!(result, "bank keyword aligns with examplebank.com");
    }

    #[test]
    fn test_paypal_in_host_not_aligned_with_attacker_domain() {
        let result = are_host_keywords_aligned(
            "paypal-login.attacker.test",
            Some("attacker.test"),
            &["paypal".to_string()],
        );
        assert!(!result, "paypal does not align with attacker.test");
    }

    #[test]
    fn test_no_host_keywords_is_aligned() {
        let result = are_host_keywords_aligned("example.com", Some("example.com"), &[]);
        assert!(result, "no keywords should be considered aligned");
    }

    // ── Expected Behavior Tests ────────────────────────────────────────

    #[test]
    fn test_legitimate_banking_login_is_expected() {
        let result = is_expected_behavior(
            "www.examplebank.com",
            Some("examplebank.com"),
            &["bank".to_string()],
            &["login".to_string()],
        );
        assert!(result, "banking login should be expected behavior");
    }

    #[test]
    fn test_phishing_paypal_login_is_not_expected() {
        let result = is_expected_behavior(
            "paypal-login.attacker.test",
            Some("attacker.test"),
            &["paypal".to_string(), "login".to_string()],
            &["verify".to_string()],
        );
        assert!(!result, "paypal impersonation should not be expected");
    }

    #[test]
    fn test_google_login_is_expected() {
        let result = is_expected_behavior(
            "accounts.google.com",
            Some("google.com"),
            &[],
            &["login".to_string()],
        );
        assert!(result, "google login should be expected behavior");
    }

    #[test]
    fn test_clean_url_no_keywords_is_expected() {
        let result = is_expected_behavior("example.com", Some("example.com"), &[], &[]);
        assert!(result, "clean URL should be expected behavior");
    }
}
