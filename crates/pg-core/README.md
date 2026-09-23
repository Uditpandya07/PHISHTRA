# pg-core — Main Detection Engine Orchestrator

`pg-core` is the central orchestrator crate for the Phishtra local anti-phishing ecosystem. It coordinates the execution pipeline across URL normalization, feature extraction, compiled rule evaluation, policy scoring, and human-readable threat reason generation.

---

## ⚡ Detection Pipeline Architecture

```
   Raw Input URL / Content
              │
              ▼
   ┌────────────────────┐
   │       pg-url       │   Normalizes IDN punycode, strips tracking tokens
   └──────────┬─────────┘
              │
              ▼
   ┌────────────────────┐
   │    pg-features     │   Extracts lexical entropy, homographs, brand mimics
   └──────────┬─────────┘
              │
              ▼
   ┌────────────────────┐
   │      pg-rules      │   Matches compiled ED25519-signed rulepack patterns
   └──────────┬─────────┘
              │
              ▼
   ┌────────────────────┐
   │     pg-policy      │   Applies precedence scoring & custom allow/blocklists
   └──────────┬─────────┘
              │
              ▼
   ┌────────────────────┐
   │     pg-explain     │   Generates sanitized human reason codes
   └──────────┬─────────┘
              │
              ▼
    ScanResult & Threat Decision
```

---

## 🔑 Key Features

- **Asynchronous & Thread-Safe Scanning**: Fully re-entrant `Scanner` context capable of concurrent multi-threaded execution.
- **Detonator Sandbox Hook**: Optional isolated micro-detonator (`sandbox::detonator`) for inspecting dynamic JS payloads.
- **Zero-Allocation Hot Paths**: String buffers and match results are re-used via thread-local memory arenas.

---

## 🧪 Testing & Verification

```bash
# Run unit tests
cargo test -p pg-core

# Run scanning benchmarks
cargo bench -p pg-core
```
