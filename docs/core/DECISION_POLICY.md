# Decision Policy

**Document Version:** 1.0  
**Corresponding Sprint:** Sprint 4  
**Related Crate:** `pg-policy`  
**Source Files:** `crates/pg-policy/src/`

---

## 1. Overview

The decision policy engine (`pg-policy`) converts URL features and rule matches into a final risk decision. It is a fully local, deterministic, privacy-preserving engine with no external dependencies.

The engine operates in four sequential phases:

1. **Signal Collection** — Extract risk signals from URL features and rule matches.
2. **Scoring** — Compute a numeric risk score from collected signals.
3. **Precedence** — Order rule matches by priority to determine the highest-severity outcome.
4. **Override** — Determine what user confirmation is required before allowing a blocked URL.

---

## 2. Risk Levels

| Level | Value | Score Range | Label | Typical Action |
|---|---|---|---|---|
| Safe | 0 | 0.0 – 0.1 | Safe | Allow |
| Low | 1 | 0.1 – 0.3 | Low | Allow |
| Medium | 2 | 0.3 – 0.6 | Medium | Warn with continue |
| High | 3 | 0.6 – 0.85 | High | Block with override |
| Critical | 4 | 0.85 – 1.0 | Critical | Block with override |

Each risk level has a numeric score ceiling used internally by the scoring engine to classify the final score into a level.

---

## 3. Risk Actions

| Action | Meaning | User Experience |
|---|---|---|
| `Allow` | No action needed | URL loads normally |
| `PassiveNotice` | Low-risk informational signal | Subtle indicator shown |
| `WarnWithContinue` | Medium risk detected | Warning page shown, user can continue |
| `BlockWithOverride` | High or critical risk | URL blocked, deliberate override required |
| `BlockNoOverride` | Critical+policy override block | URL blocked, no bypass (policy testing only) |

---

## 4. Signal Sources

The policy engine collects signals from the following sources:

### 4.1 Domain Signals
| Signal | Weight | Description |
|---|---|---|
| `ip_literal_host` | 0.6 | URL uses an IP address instead of a domain name |
| `localhost_host` | 0.3 | URL references localhost or intranet-like names |

### 4.2 Security Signals
| Signal | Weight | Description |
|---|---|---|
| `embedded_credentials` | 0.9 | URL contains `username:password@host` pattern |
| `missing_https` | 0.3 | URL uses HTTP instead of HTTPS |
| `file_download_like` | 0.7 | URL path suggests an executable or document download |
| `unusual_port` | 0.3 | Non-standard port number |

### 4.3 Token Signals
| Signal | Weight | Description |
|---|---|---|
| `login_via_untrusted_host` | 0.85 | Login page on a domain with suspicious tokens |
| `suspicious_host_tokens` | 0.5 | Host contains suspicious keywords (login, verify, secure, update, etc.) |
| `suspicious_path_tokens` | 0.4 | Path contains suspicious keywords |

### 4.4 Redirect Signals
| Signal | Weight | Description |
|---|---|---|
| `known_shortener` | 0.5 | Known URL shortener domain |
| `suspicious_redirect_mismatch` | 0.75 | Redirect parameter points to a different domain |

### 4.5 Homograph Signals
| Signal | Weight | Description |
|---|---|---|
| `homograph_attack` | 0.8 | Domain uses mixed Unicode scripts or confusable characters |

### 4.6 Rule-Based Signals
Rule matches produce signals with weights determined by the rule severity:
- Safe rules: weight 0.0
- Low rules: weight 0.2–0.4
- Medium rules: weight 0.4–0.7
- High rules: weight 0.7–0.9
- Critical rules: weight 0.9–1.0

---

## 5. Decision Precedence

Rule matches are ordered by priority. The highest-priority match wins when conflicts occur:

| Priority | Category | Description |
|---|---|---|
| 100 | UserBlock | User-added blocklist entry (highest precedence) |
| 90 | OfficialBlock | Distributed blocklist entry |
| 80 | MalwareDownload | Malware/download rule match |
| 70 | BrandImpersonation | Brand keyword + domain mismatch |
| 60 | SuspiciousPattern | Pattern-based detection |
| 50 | Redirector | Redirector domain match |
| 40 | Shortener | Known shortener match |
| 30 | UserAllow | User-added allowlist entry (overridden by critical block) |
| 20 | OfficialAllow | Distributed allowlist entry |
| 10 | FeatureOnly | No rule match, decision based on features only |

**Override rule:** A critical/official block (priority ≥90) will always override a user allowlist entry (priority 30). This prevents users from accidentally allowing known malicious domains.

**Default behavior:** When no rule matches exist, the decision is based entirely on feature signals scored by the scoring engine.

---

## 6. Scoring Algorithm

The scoring engine uses a weighted sum approach with a high-confidence boost:

1. **Weighted Sum**: Each signal contributes `confidence * weight` to the total score.
2. **High-Confidence Boost**: If a signal has `high_confidence = true` and its weight exceeds 0.8, the total score receives a multiplicative boost of up to 30%.
3. **Score Normalization**: Final score is clamped to [0.0, 1.0].
4. **Threshold Mapping**: Score mapped to risk level using the ceiling thresholds defined in section 2.

---

## 7. Override Requirements

| Risk Level | Blocking Decision | Override Requirement |
|---|---|---|
| Safe | No | None |
| Low | No | None |
| Medium | Yes (warn) | Single confirmation click |
| High | Yes (block) | Deliberate confirmation + timeout (3 seconds) |
| Critical | Yes (block) | Deliberate confirmation + timeout (5 seconds) + local log |

The override engine requires a deliberate action (checkbox or text entry) before allowing blocked URLs. Override decisions are logged locally with timestamp, URL hash, and risk level.

---

## 8. Policy Configuration

Default V1 configuration:

```rust
PolicyConfig {
    version: "1.0.0".to_string(),
    high_risk_threshold: 0.6,
    critical_risk_threshold: 0.85,
    override_timeout_seconds: 3,
    critical_override_timeout_seconds: 5,
    enable_high_confidence_boost: true,
}
```

---

## 9. Privacy Guarantees

- **No network calls**: The policy engine never contacts external services.
- **No credential exposure**: Raw `username:password` values are not included in signals or log output.
- **No URL logging**: Full URLs are not stored in diagnostics by default.
- **Deterministic**: Same input always produces same output.
