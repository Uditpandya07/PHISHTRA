# Phishtra Core Rust Crates Workspace

The `crates/` workspace contains the modular, high-performance Rust core that powers all Phishtra protection targets (Android, Browser Extension, Desktop, and CLI tooling).

---

## 🏗️ Crate Relationship Matrix

```
                          ┌──────────────────────────┐
                          │         pg-ffi           │
                          │   (JNI & WASM Layer)     │
                          └────────────┬─────────────┘
                                       │
                                       ▼
                          ┌──────────────────────────┐
                          │         pg-core          │
                          │ (Main Scan Pipeline)     │
                          └────────────┬─────────────┘
                                       │
      ┌────────────────┬───────────────┼───────────────┬────────────────┐
      │                │               │               │                │
      ▼                ▼               ▼               ▼                ▼
┌───────────┐    ┌───────────┐   ┌───────────┐   ┌───────────┐    ┌───────────┐
│  pg-url   │    │pg-features│   │ pg-rules  │   │ pg-policy │    │pg-explain │
└───────────┘    └───────────┘   └───────────┘   └───────────┘    └───────────┘
      │                │               │               │                │
      └────────────────┴───────────────┼───────────────┴────────────────┘
                                       │
                       ┌───────────────┴───────────────┐
                       ▼                               ▼
               ┌───────────────┐               ┌───────────────┐
               │  pg-storage   │               │   pg-update   │
               └───────────────┘               └───────────────┘
```

---

## 📦 Crate Directory Breakdown

| Crate | Functionality | Primary Dependencies |
|---|---|---|
| [`pg-core`](pg-core/) | Central threat engine orchestrator & sandbox detonator | `pg-url`, `pg-features`, `pg-rules`, `pg-policy` |
| [`pg-features`](pg-features/) | Extraction engine: NLP TF-IDF, Homograph visual distance, DOM layout, Phash | `unicode-normalization`, `strsim`, `serde` |
| [`pg-rules`](pg-rules/) | Zero-copy compiled rulepack pattern matchers & brand dictionaries | `regex`, `ahash`, `bincode` |
| [`pg-policy`](pg-policy/) | Precedence scoring engine & custom user whitelist/blacklist rules | `serde`, `thiserror` |
| [`pg-explain`](pg-explain/) | Human-readable threat reason code synthesizer & URL sanitizer | `serde_json`, `handlebars` |
| [`pg-ffi`](pg-ffi/) | C/JNI headers and WebAssembly export wrappers | `jni`, `wasm-bindgen` |
| [`pg-url`](pg-url/) | High-speed URL normalization, IDN punycode decoding, and parameter stripping | `url`, `idna` |
| [`pg-storage`](pg-storage/) | Fast local cache, LRU ring buffers, and memory storage adapters | `parking_lot`, `lru` |
| [`pg-update`](pg-update/) | Differential rulepack updates, ED25519 signature checks, and rollback staging | `ed25519-dalek`, `flate2` |
| [`pg-license`](pg-license/) | Offline cryptographic key validation & hardware fingerprinting | `ring`, `aes-gcm` |

---

## 🛡️ Guarantees

1. **Zero External I/O**: No crate in `crates/` performs network calls or telemetry logging during scanning operations.
2. **Memory Safety**: `#[deny(unsafe_code)]` is enforced across all crates except necessary JNI/FFI boundary wrappers.
3. **Sub-Millisecond Budget**: All feature extraction and rule match routines are optimized for sub-millisecond execution.
