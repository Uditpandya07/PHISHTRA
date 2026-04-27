# pg-features

Deterministic local URL feature extraction crate for the PhishGuard AI detection engine.

## Purpose

`pg-features` converts normalized URLs (from `pg-url`) into structured, deterministic risk signals. These features are consumed downstream by the rule engine (`pg-rules`) and policy engine (`pg-policy`) to produce risk decisions.

All feature extraction is **purely local computation** — no network calls, no external APIs, no telemetry.

## Public API

```rust
use pg_features::{extract_features, extract_from_raw};
use pg_features::models::{ScanContext, UrlFeatures};
use pg_url::normalize_url;

// From a pre-normalized URL
let url = normalize_url("https://example.com/login")?;
let features: UrlFeatures = extract_features(&url, Some(ScanContext::BrowserClick));

// One-shot from raw string
let features = extract_from_raw("https://example.com/login", None)?;

assert!(features.tokens.has_login_in_path);
assert!(features.security.is_https);
```

## Feature Categories

| Category | Module | Struct | Description |
|---|---|---|---|
| Domain structure | `domain.rs` | `DomainFeatures` | eTLD+1, subdomain depth, label metrics, digit/hyphen ratios |
| Lexical | `lexical.rs` | `LexicalFeatures` | Length metrics, path segments, character counts, entropy |
| Suspicious tokens | `tokens.rs` | `TokenFeatures` | Banking, security, urgency keywords in host/path/query |
| Security posture | `security.rs` | `SecurityPostureFeatures` | HTTPS, credentials, IP literal, unusual port, download detection |
| Redirect/shortener | `redirect.rs` | `RedirectFeatures` | Redirect params, shortener detection, domain mismatches |
| IDN/homograph | `homograph.rs` | `HomographFeatures` | Punycode, Unicode scripts, confusable characters |
| Context | `context.rs` | `ContextFeatures` | Scan source (browser, QR, SMS, clipboard, etc.) |

## Design Constraints

- **Deterministic** — Same input always produces identical output.
- **No network calls** — Pure local computation, enforced by CI.
- **No mutation** — `extract_features` takes `&NormalizedUrl` (shared reference).
- **Privacy-preserving** — No raw credential values in feature output; only `has_credentials: bool`.
- **Stable serialization** — `UrlFeatures` implements `Serialize`/`Deserialize` for snapshot testing.

## Documentation

Full feature schema documented in [`docs/core/FEATURES.md`](../../docs/core/FEATURES.md).

## Running Tests

```sh
# Unit tests
cargo test -p pg-features

# Snapshot tests (stable output verification)
cargo test -p pg-features --test snapshot_tests

# Benchmarks
cargo bench -p pg-features
```
