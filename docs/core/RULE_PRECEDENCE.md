# Rule Precedence

This document defines the precedence order for rule evaluation in the `pg-rules` engine.

## Motivation

When multiple rules match a URL, the engine must produce a single deterministic decision.
Precedence ensures that the most important rule type wins in case of conflicts.

## Precedence Table (Highest to Lowest)

| Priority | Rule Type | Category | Description |
|---|---|---|---|
| 1 (Highest) | User Blocklist | `user_block` | User's explicit block decisions override everything except critical user overrides |
| 2 | User Allowlist | `user_allow` | User's explicit allow decisions, except critical malware/block rules can still override |
| 3 | Official Blocklist | `official_block` | Known phishing, malware, or scam domains from official packs |
| 4 | Malware Download | `malware_download` | Executable downloads from untrusted sources |
| 5 | Brand Impersonation | `brand_impersonation` | Brand keyword on non-official domain |
| 6 | Redirector | `redirector` | Open redirect patterns |
| 7 | Suspicious Pattern | `suspicious_pattern` | Login/verify/urgent keyword patterns on unusual hosts |
| 8 | Shortener | `shortener` | Known URL shorteners (low risk by themselves) |
| 9 | Official Allowlist | `official_allow` | Known safe domains from official packs |
| 10 (Lowest) | Safe / No Match | — | No rule matched; URL is considered safe |

## Special Rules

### User Blocklist Override

- User blocklist entries always take precedence.
- If a user has explicitly blocked a domain, it will be treated as high/critical regardless of other rules.

### User Allowlist and Critical Override

- User allowlist entries allow a URL through the warning flow.
- **Exception**: Critical malware block rules can still block a URL even if the user has allowed the domain.
- This prevents malicious override of critical security rules.

### Brand Impersonation Logic

- A brand keyword found in a host/path triggers an impersonation signal **only** if the destination domain is *not* in the official brand domain list.
- If the domain *is* in the official list, no impersonation signal is generated.

## Implementation

The precedence order is implemented in the `pg-policy` crate's `DecisionEngine`,
which evaluates signals from `pg-rules` and applies the precedence table above.

## Testing

- Test that user blocklist overrides brand impersonation.
- Test that user allowlist does not override critical malware block.
- Test that brand keywords on official domains do not trigger impersonation.
- Test that no match results in safe/low decision.
