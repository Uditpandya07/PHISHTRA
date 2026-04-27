# Explanation Copy

**Document Version:** 1.0  
**Corresponding Sprint:** Sprint 4  
**Related Crate:** `pg-explain`  
**Source Files:** `crates/pg-explain/src/`

---

## 1. Overview

The explanation engine (`pg-explain`) maps technical risk signals and rule matches into plain-language, user-facing explanations. These explanations tell users *why* a URL was flagged and what risk it poses.

Explanations are:
- **Privacy-preserving**: No raw credentials, query parameters, or full URLs in output.
- **Deterministic**: Same input always produces the same explanation.
- **Localizable**: All strings are template-based and replaceable.
- **Severity-sorted**: Most dangerous signals appear first.

---

## 2. Verdict Labels

The top-level verdict summarizes the overall assessment:

| Severity | Verdict Label |
|---|---|
| Critical | `Blocked — Dangerous website detected` |
| High | `Blocked — Dangerous website detected` |
| Medium | `Warning — Proceed with caution` |
| Low | `Low risk — Exercise normal caution` |
| Safe | `Safe — No issues detected` |

---

## 3. Warning Text Templates

These are the plain-language explanations shown to users when specific signals are detected.

### 3.1 Credential Theft Signals

| Signal ID | Explanation |
|---|---|
| `embedded_credentials` | "This URL contains embedded login credentials. Legitimate websites never include usernames or passwords in the link." |
| `login_via_untrusted_host` | "This page asks you to log in but is hosted on a suspicious domain. The site may be trying to steal your password." |

### 3.2 Payment and OTP Fraud Signals

| Signal ID | Explanation |
|---|---|
| `suspicious_path_tokens` | "The link leads to a page associated with payment, verification, or account recovery on an untrusted site." |

### 3.3 Malware / Ransomware Signals

| Signal ID | Explanation |
|---|---|
| `file_download_like` | "This link points to a file download. Untrusted downloads can contain malware or ransomware." |

### 3.4 Spoofed Brand / Impersonation Signals

| Signal ID | Explanation |
|---|---|
| `brand_impersonation` | "This website appears to impersonate {brand}. The real website is {real_domain}, not the domain you visited." |
| `suspicious_host_tokens` | "The website address contains keywords commonly used by scammers, such as 'login', 'verify', or 'secure'." |

### 3.5 Homograph / Punycode Signals

| Signal ID | Explanation |
|---|---|
| `homograph_attack` | "This domain name uses lookalike characters from different alphabets. It may be pretending to be: {ascii_form}" |

### 3.6 Shortener / Redirect Signals

| Signal ID | Explanation |
|---|---|
| `known_shortener` | "This link uses a URL shortener, which can hide the true destination. Be cautious when clicking shortened links." |
| `suspicious_redirect_mismatch` | "This link contains a redirect that points to a different website than the one shown. The real destination may be a phishing site." |

### 3.7 Security Posture Signals

| Signal ID | Explanation |
|---|---|
| `missing_https` | "This website does not use a secure HTTPS connection. Information you send could be intercepted." |
| `ip_literal_host` | "This link uses a numeric IP address instead of a website name. Legitimate services rarely use IP addresses in this way." |
| `unusual_port` | "This link uses a non-standard network port, which is unusual for legitimate websites." |

---

## 4. Explanation Structure

Each explanation entry contains:

| Field | Type | Description |
|---|---|---|
| `reason_code` | String | Machine-readable identifier (e.g., `"embedded_credentials"`) |
| `severity` | String | `"Critical"`, `"High"`, `"Medium"`, `"Low"`, or `"Safe"` |
| `description` | String | Human-readable explanation (the template text above) |
| `is_block` | bool | Whether this signal alone would block navigation |
| `matched_field` | Option\<String\> | The specific field that triggered the signal (redacted where sensitive) |
| `category` | String | Signal category: `"Credential"`, `"Impersonation"`, `"Security"`, `"Redirect"`, `"Homograph"`, `"Download"` |

---

## 5. Reason Ordering

Explanations are sorted by severity in descending order:

1. **Critical** — Immediate block signals (credentials, critical blocklist)
2. **High** — Strong impersonation signals (brand+domain mismatch, high-confidence homograph)
3. **Medium** — Suspicious signals (suspicious tokens, shorteners, redirectors)
4. **Low** — Informational signals (missing HTTPS, IP literal)
5. **Safe** — No issues detected

Within the same severity level, signals are ordered by signal source priority: credential > security > token > redirect > homograph.

---

## 6. Redaction Rules

To protect user privacy, the following redaction rules apply:

| Field | Redaction |
|---|---|
| `username` | Never included in explanation output |
| `password` | Never included; presence is flagged as boolean `has_password` |
| `full URL` | Not included in explanation text; only display-safe domain shown |
| `query values` | Query parameter *names* are parsed; values are not shown in explanations |
| `domain` | Shown in display form; homograph domains include ASCII form for clarity |

The redaction module is in `crates/pg-explain/src/redact.rs` and provides:
- `redact_domain(domain: &str) -> String` — Partial domain redaction (e.g., `e***e.com`)
- `redact_url_for_display(url: &str) -> String` — URL safe for UI display

---

## 7. Localization Notes

All explanation strings are defined as static template strings in `crates/pg-explain/src/templates.rs`. For localization:

1. Replace the template string in the relevant locale file.
2. Template strings use curly braces `{variable}` for dynamic substitution.
3. No grammatical gender or plural logic is embedded in templates (V1).

V1 ships with English templates only. Hindi localization is planned for Sprint 21.

---

## 8. Example Output

### Phishing URL
```json
{
  "verdict_label": "Blocked — Dangerous website detected",
  "max_severity": "Critical",
  "entries": [
    {
      "reason_code": "login_via_untrusted_host",
      "severity": "Critical",
      "description": "This page asks you to log in but is hosted on a suspicious domain. The site may be trying to steal your password.",
      "is_block": true,
      "matched_field": null,
      "category": "Credential"
    },
    {
      "reason_code": "suspicious_host_tokens",
      "severity": "High",
      "description": "The website address contains keywords commonly used by scammers, such as 'login', 'verify', or 'secure'.",
      "is_block": false,
      "matched_field": "host",
      "category": "Impersonation"
    }
  ]
}
```

### Safe URL
```json
{
  "verdict_label": "Safe — No issues detected",
  "max_severity": "Safe",
  "entries": []
}
```
