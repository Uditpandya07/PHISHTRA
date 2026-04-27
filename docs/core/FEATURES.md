# Feature Extraction Documentation

**Crate:** `pg-features`  
**Status:** Sprint 2 — Complete  
**Version:** 0.1.0

---

## 1. Purpose

The `pg-features` crate converts normalized URLs (from `pg-url`) into structured, deterministic risk signals. These signals are consumed downstream by the rule engine (`pg-rules`) and policy engine (`pg-policy`) to produce risk decisions.

Feature extraction is **purely local computation** — no network calls, no external APIs, no telemetry. All features are derived from the URL itself.

---

## 2. Feature Categories

### 2.1 Domain Features (`DomainFeatures`)

| Field | Type | Description |
|-------|------|-------------|
| `registrable_domain` | `Option<String>` | eTLD+1 (e.g., "example.com") |
| `subdomain_count` | `usize` | Number of subdomain levels |
| `label_count` | `usize` | Total domain labels (host split by '.') |
| `max_label_length` | `usize` | Maximum single label length |
| `digit_ratio` | `f64` | Ratio of digit characters in domain |
| `hyphen_ratio` | `f64` | Ratio of hyphen characters in domain |
| `has_label_starting_with_digit` | `bool` | Any label starts with digit |
| `has_numeric_label` | `bool` | Any label is purely numeric |
| `is_ip_literal` | `bool` | Host is IP address |
| `is_localhost` | `bool` | Host is localhost |
| `tld` | `Option<String>` | Top-level domain string |
| `is_unusual_tld` | `bool` | TLD not in common set |
| `has_excessive_hyphens` | `bool` | Label has >2 hyphens or '--' |
| `brand_like_label_count` | `usize` | Labels matching brand patterns |

### 2.2 Lexical Features (`LexicalFeatures`)

| Field | Type | Description |
|-------|------|-------------|
| `url_length` | `usize` | Total URL length |
| `host_length` | `usize` | Host length |
| `path_length` | `usize` | Path length |
| `query_length` | `Option<usize>` | Query string length |
| `path_segment_count` | `usize` | Path segments split by '/' |
| `max_path_segment_length` | `usize` | Max path segment length |
| `query_param_count` | `usize` | Number of query parameters |
| `digit_count` | `usize` | Digit characters in URL |
| `symbol_count` | `usize` | Symbol characters in URL |
| `path_entropy` | `f64` | Normalized Shannon entropy [0-1] |
| `repeated_char_count_host` | `usize` | 3+ consecutive same chars in host |
| `repeated_char_count_path` | `usize` | 3+ consecutive same chars in path |
| `has_excessive_path_segments` | `bool` | More than 10 path segments |
| `has_excessive_query` | `bool` | Query longer than 200 chars |

### 2.3 Token Features (`TokenFeatures`)

Token dictionaries cover three categories:

- **Security keywords:** login, verify, secure, auth, ssl, 2fa, session, etc.
- **Financial keywords:** bank, paypal, payment, transfer, credit, invoice, etc.
- **Urgency keywords:** urgent, suspend, deactivate, expire, alert, etc.
- **Credential keywords:** password, token, apikey, ssn, otp, cvv, etc.

| Field | Type | Description |
|-------|------|-------------|
| `security_keywords_host` | `Vec<String>` | Security keywords in host |
| `financial_keywords_host` | `Vec<String>` | Financial keywords in host |
| `urgency_keywords_host` | `Vec<String>` | Urgency keywords in host |
| `security_keywords_path` | `Vec<String>` | Security keywords in path |
| `financial_keywords_path` | `Vec<String>` | Financial keywords in path |
| `urgency_keywords_path` | `Vec<String>` | Urgency keywords in path |
| `suspicious_query_tokens` | `Vec<String>` | Suspicious tokens in query params |
| `has_login_in_path` | `bool` | "login" or "signin" in path |
| `has_verify_in_path` | `bool` | "verify" or "confirm" in path |
| `has_update_in_path` | `bool` | "update" or "upgrade" in path |
| `has_password_in_path` | `bool` | "password" or "credential" in path |
| `has_token_in_query` | `bool` | "token"/"session"/"apikey" in query |

### 2.4 Security Posture Features (`SecurityPostureFeatures`)

| Field | Type | Description |
|-------|------|-------------|
| `is_https` | `bool` | URL uses HTTPS |
| `has_credentials` | `bool` | Embedded user:pass@host |
| `is_ip_literal_host` | `bool` | Host is IP address |
| `has_unusual_port` | `bool` | Non-standard/phishing port |
| `unusual_port` | `Option<u16>` | The unusual port value |
| `is_localhost` | `bool` | Host is localhost |
| `is_intranet_like` | `bool` | Single-label host (no dots) |
| `is_file_download_like` | `bool` | Path suggests file download |
| `is_insecure_form` | `bool` | HTTP for login/checkout page |

### 2.5 Redirect Features (`RedirectFeatures`)

| Field | Type | Description |
|-------|------|-------------|
| `redirect_param_count` | `usize` | Number of redirect parameters |
| `redirect_param_names` | `Vec<String>` | Unique parameter names |
| `has_parsed_redirect` | `bool` | At least one parsed redirect URL |
| `has_nested_url` | `bool` | Any redirect param present |
| `is_known_shortener` | `bool` | Host is known URL shortener |
| `has_suspicious_redirect_mismatch` | `bool` | Redirect target != source domain |
| `parsed_redirect_count` | `usize` | Count of successfully parsed targets |
| `redirect_target_domains` | `Vec<String>` | Target registrable domains |

### 2.6 IDN/Homograph Features (`HomographFeatures`)

| Field | Type | Description |
|-------|------|-------------|
| `has_punycode` | `bool` | Domain contains punycode labels |
| `detected_script` | `Option<String>` | Dominant Unicode script |
| `has_mixed_scripts` | `bool` | Multiple Unicode scripts in domain |
| `is_potential_homograph` | `bool` | Flagged for homograph analysis |
| `has_display_domain_mismatch` | `bool` | Display != registrable domain |
| `has_confusable_characters` | `bool` | Confusable Unicode chars detected |
| `ascii_form` | `String` | ASCII (punycode) domain form |
| `unicode_form` | `Option<String>` | Unicode display form |
| `punycode_label_count` | `usize` | Number of punycode labels |
| `scripts_found` | `Vec<String>` | Unicode scripts in domain |

### 2.7 Context Features (`ContextFeatures`)

| Field | Type | Description |
|-------|------|-------------|
| `source` | `ScanContext` | How URL was encountered |
| `is_click` | `bool` | Link click |
| `is_paste` | `bool` | Clipboard paste |
| `is_qr` | `bool` | QR code scan |
| `is_notification` | `bool` | OS notification |
| `is_background` | `bool` | Automated/background scan |

**`ScanContext` enum variants:** `Unknown`, `BrowserClick`, `BrowserNavigation`, `ClipboardPaste`, `QrCode`, `Notification`, `Sms`, `Share`, `Background`, `ManualEntry`

---

## 3. Public API

```rust
/// Extract all features from a normalized URL.
pub fn extract_features(
    url: &NormalizedUrl,
    context: Option<ScanContext>,
) -> UrlFeatures

/// Parse raw URL string and extract features in one step.
pub fn extract_from_raw(
    input: &str,
    context: Option<ScanContext>,
) -> Result<UrlFeatures, UrlParseError>
```

---

## 4. Design Principles

1. **Deterministic:** Same input always produces identical output.
2. **Stable serialization:** `UrlFeatures` implements `Serialize`/`Deserialize` for snapshot testing.
3. **Privacy-preserving:** No raw credential values or full sensitive query values in feature output.
4. **No network calls:** Feature extraction never contacts external services.
5. **No mutation:** Feature extraction never modifies the input `NormalizedUrl`.

---

## 5. Token Dictionaries

Token dictionaries are compiled into the binary under `crates/pg-features/src/tokens.rs`. They cover four categories:

### Security keywords (25+)
login, signin, secure, verify, authenticate, auth, validate, credential, protect, ssl, tls, encrypt, certificate, 2fa, mfa, otp, identity, access, unlock, sso, saml, oauth, session

### Financial keywords (40+)
bank, banking, paypal, payment, transfer, transaction, account, card, credit, visa, mastercard, wallet, invoice, billing, deposit, withdraw, refund, balance, statement, finance, loan, mortgage, insurance, tax, investment, crypto, bitcoin, checkout, purchase

### Urgency keywords (30+)
urgent, alert, suspend, terminate, deactivate, restrict, block, freeze, expire, limited, warning, notice, update, upgrade, renew, confirm, action-required, immediate, critical, important, overdue, lock, compromise, breach

### Credential keywords (20+)
password, passcode, pin, secret, token, apikey, private-key, credential, ssn, otp, cvv, account-number, routing-number

---

## 6. Quality Gates

- [x] Snapshot tests stable across runs
- [x] Feature extraction deterministic for same input
- [x] No network calls during extraction
- [x] No mutation of `NormalizedUrl`
- [x] No raw credential values in debug output
- [x] Benchmark baseline captured
- [x] Deterministic ordering for tokens and feature lists
