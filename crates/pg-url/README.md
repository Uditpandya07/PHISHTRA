# pg-url

URL parsing and canonicalization crate for the PhishGuard AI detection engine.

## Purpose

`pg-url` provides the foundation of the detection pipeline: safe URL parsing, deterministic normalization, eTLD+1 extraction, IDN/punycode handling, and redirect candidate detection.

All consuming crates (`pg-features`, `pg-rules`, `pg-policy`, `pg-core`) depend on `NormalizedUrl` from this crate as their input type — they never re-parse raw strings.

## Public API

```rust
use pg_url::{parse_url, normalize_url, NormalizedUrl, ParsedUrl, UrlParseError};

// Parse a raw URL into structured components
let parsed: ParsedUrl = parse_url("https://example.com/path?q=1")?;

// Parse + normalize into the canonical security-evaluation form
let normalized: NormalizedUrl = normalize_url("https://Example.COM/Path?B=2&A=1")?;

assert_eq!(normalized.normalized_host, "example.com");   // lowercased
assert_eq!(normalized.normalized_query, Some("A=1&B=2".into())); // sorted
assert!(normalized.is_https);
assert!(!normalized.has_credentials);
```

## Module Map

| Module | Contents |
|---|---|
| `parser` | `parse_url()` — raw string → `ParsedUrl` |
| `normalize` | `normalize_url()`, `normalize_parsed()` — normalization pipeline |
| `domain` | `extract_domain_info()` — eTLD+1, PSL, subdomain analysis |
| `idn` | `process_idn()`, `is_potential_homograph()`, `display_safe_domain()` |
| `redirect` | `extract_redirect_candidates()`, `is_known_shortener()`, `has_suspicious_redirect()` |
| `models` | `ParsedUrl`, `NormalizedUrl`, `DomainInfo`, `RedirectCandidate` |
| `errors` | `UrlParseError`, `MAX_URL_LENGTH`, `MAX_COMPONENT_LENGTH` |

## Design Constraints

- **No network calls.** This crate never contacts external services.
- **Deterministic.** Same input always produces same output.
- **Privacy-preserving.** Password values are never stored or logged.
- **Panic-free.** All public functions return `Result`; malformed input returns `Err`.

## Documentation

Full normalization behavior documented in [`docs/core/URL_NORMALIZATION.md`](../../docs/core/URL_NORMALIZATION.md).

## Running Tests

```sh
# Unit and property tests
cargo test -p pg-url

# Integration tests (property/fuzz via proptest)
cargo test -p pg-url --test fuzz_tests

# Benchmarks
cargo bench -p pg-url
```
