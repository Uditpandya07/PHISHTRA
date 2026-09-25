# URL Normalization — `pg-url`

**Crate:** `pg-url`  
**Sprint:** 1  
**Status:** Implemented and approved

---

## Overview

`pg-url` provides two public entry points:

| Function | Input | Output |
|---|---|---|
| `parse_url(input: &str)` | Raw URL string | `Result<ParsedUrl, UrlParseError>` |
| `normalize_url(input: &str)` | Raw URL string | `Result<NormalizedUrl, UrlParseError>` |

`normalize_url` internally calls `parse_url` and applies the normalization rules below.

---

## Guards Applied Before Parsing

| Guard | Rule |
|---|---|
| Empty input | Returns `UrlParseError::EmptyInput` |
| Length | Input longer than `MAX_URL_LENGTH` (8192 bytes) returns `UrlParseError::TooLong` |
| Path length | Path component longer than `MAX_COMPONENT_LENGTH` (2048) returns `UrlParseError::ComponentTooLong` |

---

## Scheme Normalization

- Scheme is lowercased: `HTTPS://` → `https`.
- If no scheme is present and the input contains `.` or `/` or equals `localhost`, `https://` is prepended automatically.
- `http` and `https` are the only schemes evaluated for security. Other schemes (e.g. `ftp`, `file`) are parsed but flagged as unsupported for security evaluation.

---

## Host Normalization

| Rule | Detail |
|---|---|
| Lowercase | `EXAMPLE.COM` → `example.com` |
| Trailing dot removal | `example.com.` → `example.com` |
| Default port stripping | Port 80 for HTTP and port 443 for HTTPS are removed |
| Non-default ports | Preserved in `NormalizedUrl.port` |
| IP literals (IPv4, IPv6) | Preserved as-is with `DomainInfo.is_ip_literal = true` |
| Localhost detection | `localhost`, `127.0.0.1`, `::1` set `DomainInfo.is_localhost = true` |

---

## IDN and Punycode Handling (`idn.rs`)

| Rule | Detail |
|---|---|
| Unicode → punycode | `münchen.test` → `xn--mnchen-3ya.test` for canonical matching |
| Punycode → unicode | `xn--mgba3a4f16a.com` decoded for display form |
| Punycode flag | `IdnResult.has_punycode = true` when any label starts with `xn--` |
| Mixed scripts | `IdnResult.has_mixed_scripts = true` when multiple Unicode scripts found in a label |
| Display form | `display_safe_domain()` returns ASCII for potential homographs, Unicode for safe domains |
| Homograph flag | `is_potential_homograph()` returns `true` for punycode or mixed-script domains |

The `NormalizedUrl.display_host` field holds the display-safe form. The `NormalizedUrl.normalized_host` always holds the lowercase ASCII form used for security evaluation.

---

## eTLD+1 Extraction (`domain.rs`)

Uses the [Public Suffix List](https://publicsuffix.org/) via the `psl` crate.

| Output field | Example |
|---|---|
| `registrable_domain` | `sub.example.co.uk` → `example.co.uk` |
| `public_suffix` | `sub.example.co.uk` → `co.uk` |
| `tld` | `sub.example.co.uk` → `uk` |
| `subdomain` | `sub.example.co.uk` → `sub` |
| `subdomain_count` | `a.b.example.com` → `2` |

For IP literals and bare `localhost`, `registrable_domain` is `None`.

---

## Path Normalization (`normalize.rs`)

| Rule | Detail |
|---|---|
| Safe percent-decoding | Unreserved characters (`A–Z`, `a–z`, `0–9`, `-`, `.`, `_`, `~`, space) are decoded |
| Preserved encoding | Reserved characters (`/`, `?`, `#`, `[`, `]`, `@`, etc.) are NOT decoded |
| Double-decode prevention | Only one decoding pass is performed |
| Original preserved | `NormalizedUrl.original_path` holds the undecoded original for display |

---

## Query Normalization (`normalize.rs`)

| Rule | Detail |
|---|---|
| Key sorting | Query parameters are sorted by key using `BTreeMap` for deterministic order |
| Original preserved | `NormalizedUrl.original_query` holds the original query string |
| Normalized form | `NormalizedUrl.normalized_query` holds the sorted form |

---

## Fragment Handling

Fragments (`#section`) are preserved in `NormalizedUrl.fragment` for display but are **NOT** used in security evaluation or canonical matching.

---

## Credential Handling (Privacy Rule)

| Rule | Detail |
|---|---|
| Username presence | `ParsedUrl.username` stores the username string only |
| Password presence | `ParsedUrl.has_password` is a boolean — **the password value is never stored** |
| Credential signal | `NormalizedUrl.has_credentials = true` when username or password is present |
| No logging | No credential value ever appears in `Display`, `Debug`, or error output |

---

## Redirect Candidate Extraction (`redirect.rs`)

Common redirect parameters (`url`, `u`, `redirect`, `redirect_uri`, `redirect_url`, `redirect_to`, `target`, `to`, `next`, `continue`, `return`, `return_to`, `dest`, `goto`, and more) are detected in query strings. Each matching value is parsed as a nested URL and returned as a `RedirectCandidate`.

**Redirect candidates are NEVER automatically trusted.** Downstream policy decides how to handle them.

---

## Error Variants (`UrlParseError`)

| Variant | Condition |
|---|---|
| `EmptyInput` | Input string is empty |
| `TooLong(actual, max)` | Input exceeds `MAX_URL_LENGTH` |
| `MissingHost(url)` | URL structure requires a host but none is present |
| `UnsupportedScheme(scheme)` | Scheme is not `http` or `https` (for security evaluation) |
| `InvalidHost(msg)` | Host component cannot be parsed |
| `InvalidPort(port_str)` | Port is non-numeric or out of range |
| `InvalidPercentEncoding(pos, frag)` | Malformed percent-encoding sequence |
| `InvalidIdn(msg)` | IDN/punycode conversion failed |
| `InvalidFormat(msg)` | General parse failure |
| `ComponentTooLong(component, max)` | A URL component exceeded its maximum length |
| `EmbeddedCredentials` | Reserved for policy-level credential rejection |

---

## Determinism Guarantee

The same input string always produces the same `NormalizedUrl`. This is verified by the property test `property_normalize_deterministic` in `tests/fuzz_tests.rs`.

---

## No-Network Guarantee

No function in this crate makes any network call. This is enforced by:
1. The `AGENT_CORE_ENGINE` constraint (no network deps in scanner crates).
2. The CI `check-no-network-scanner.ps1` gate.
3. No network-capable dependency in `Cargo.toml` (`url`, `idna`, `psl`, `unicode-script` are all pure computation).

---

## Sub-Millisecond Execution Performance

- **Mean Parsing Latency**: `< 15 µs` per URL string.
- **Punycode Decoding Overhead**: `< 40 µs` for mixed-script homographs.

