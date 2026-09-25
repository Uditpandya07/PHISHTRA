# Rule Authoring Guide

This document provides guidelines for authoring safe and effective rule packs for Phishtra.

## Table of Contents

1. [Rule Types](#rule-types)
2. [Safe Pattern Guidelines](#safe-pattern-guidelines)
3. [Severity Selection](#severity-selection)
4. [Brand Impersonation Rules](#brand-impersonation-rules)
5. [Testing Rules](#testing-rules)
6. [Common Pitfalls](#common-pitfalls)

---

## Rule Types

### Exact Domain (`exact_domain`)

Matches a specific domain exactly. Use for known phishing or malware domains.

```json
{
  "id": "block-known-evil",
  "type": "exact_domain",
  "category": "official_block",
  "severity": "critical",
  "description": "Known phishing domain",
  "domain": "evil-phishing.example.com"
}
```

### Suffix Domain (`suffix_domain`)

Matches any domain ending with the given suffix. Use for free hosting, dynamic DNS, or
other services commonly abused for phishing.

```json
{
  "id": "block-free-hosting",
  "type": "suffix_domain",
  "category": "official_block",
  "severity": "high",
  "description": "Free hosting domain abused for phishing",
  "suffix_domain": ".freehosting.example.com"
}
```

### URL Hash (`url_hash`)

Matches a URL by its canonical SHA-256 hash. Use for known malicious URLs without
storing the raw URL in the distributed pack.

```json
{
  "id": "block-malware-url",
  "type": "url_hash",
  "category": "malware_download",
  "severity": "critical",
  "description": "Known malware download URL",
  "hash": "sha256hexhashhere...",
  "hash_algorithm": "sha256"
}
```

### Brand Impersonation (`brand_impersonation`)

Detects when a brand keyword appears on a non-official domain.

```json
{
  "id": "brand-examplecorp",
  "type": "brand_impersonation",
  "category": "brand_impersonation",
  "severity": "high",
  "description": "Detect ExampleCorp impersonation",
  "brand_name": "ExampleCorp",
  "keywords": ["examplecorp", "excorp", "example"],
  "official_domains": ["examplecorp.com", "www.examplecorp.com"]
}
```

### Pattern (`pattern`)

Safe regex-based pattern matching on host or path components.

```json
{
  "id": "suspicious-login-path",
  "type": "pattern",
  "category": "suspicious_pattern",
  "severity": "medium",
  "description": "Login page on unfamiliar host",
  "pattern": "login|signin|verify|authenticate",
  "match_on": "path"
}
```

## Safe Pattern Guidelines

### DO use:
- Simple alternation of literal strings: `login|verify|secure`
- Escaped dots for domain matching: `bit\\.ly`
- Character classes for specific character ranges: `[0-9]`
- Anchored patterns where possible: use `match_on` to scope to host or path
- Keep pattern length under 200 characters

### DO NOT use:
- **Catastrophic backtracking patterns**: `(a+)*b`, nested repetition
- **Backreferences**: `(\\w+)\\1` (not supported and intentionally so)
- **Lookahead/lookbehind in complex combinations**: `(?=...)(?<!...)` across long strings
- **Unbounded repetition of large character classes**: `.*` on full URL strings
- **Patterns longer than 500 characters**
- **Patterns that match the entire raw URL** — match on host or path separately

### Complexity Guard

The rule compiler rejects patterns that:
1. Fail to compile as valid regex
2. Have nested repetition operators (detected by static analysis)
3. Exceed the maximum pattern length

## Severity Selection

| Severity | When to Use | Example |
|---|---|---|
| Safe (0) | URLs that should bypass all checks | Always safe allowlist domains |
| Low (0.2) | Informational signals, low-risk patterns | Shortener domains |
| Medium (0.5) | Suspicious patterns that need investigation | Login keyword on unfamiliar host |
| High (0.8) | Strong signals of phishing or fraud | Brand impersonation on non-official domain |
| Critical (1.0) | Confirmed malicious URLs | Known malware/phishing domains, exact hashes |

## Brand Impersonation Rules

### Adding a Brand
1. Choose a unique `id` with the pattern `brand-{company_name}`.
2. Include ALL common display names and typosquatting variants in `keywords`.
3. Include ALL official domains the company uses, including CDN, marketing, and international domains.
4. Set severity to `high` (or `critical` for financial institutions).

### False Positive Prevention
- Always include the official brand domain in `official_domains`.
- Test the rule against the official domain to ensure no match.
- Review brand keywords to avoid matching unrelated content.

## Testing Rules

Before submitting a rule pack:
1. Validate the JSON against the schema: `rulepacks/schemas/rules.schema.json`
2. Compile the pack: `compile_rules(your_json)` should succeed
3. Test against legitimate URLs using the brand's official domains
4. Test against phishing URLs that should trigger the rule
5. Test edge cases: empty input, subdomains, unusual ports

## Common Pitfalls

### Missing official domains
Always include all official domains. Missing one causes false positives for
legitimate services.

### Overly broad patterns
`login` in a pattern matches any URL with "login" in the path, including legitimate login pages
on official domains. Scope patterns with `match_on` and combine with domain checks.

### Not escaping dots in host patterns
`bit.ly` as a regex matches "bitXly" too. Use `bit\\.ly` for literal dot matching.

### Too many keywords
For brand impersonation, include common typosquatting variants but avoid overly short
keywords that match unrelated domains. Example: "ic" is too short for "icici".

---

## Zero-Copy Memory Safety Guidelines

- **Pre-compiled Regex Buffers**: All regular expression rules must compile to deterministic finite automata (DFA) without stack overflow risks.
- **Maximum Match Time Budget**: Individual pattern matches must complete in under 50 microseconds per URL component.

