# Benchmark Baselines

This document tracks performance baselines for pg-core scan benchmarks.
Entries are appended each time the benchmark regression script runs.

---

## Baseline Report: Initial Baseline (Sprint 4 — S4-T10)

### Date
April 26, 2026 (generated during Sprint 4 implementation)

### Benchmarks

The following benchmarks are defined in `crates/pg-core/benches/scan_benchmark.rs`:

| Benchmark Group | Description |
|---|---|
| `scan_url_full_pipeline` | Full scan over all golden corpus URLs (aggregate) |
| `scan_url_by_url` | Per-URL individual scan timing |
| `scan_throughput` | URLs/second aggregate throughput |
| `scan_safe_url` | Hot path: scanning legitimate URLs |
| `scan_phishing_url` | Critical path: scanning phishing URLs |
| `scan_malformed_url` | Error path: scanning malformed URLs |

### Running Benchmarks

```powershell
# Full benchmark suite
cargo bench --package pg-core --bench scan_benchmark

# Quick run (fewer iterations)
cargo bench --package pg-core --bench scan_benchmark -- --quick

# Save baseline for future comparison
cargo bench --package pg-core --bench scan_benchmark -- --save-baseline baseline_YYYYMMDD

# Compare against saved baseline
cargo bench --package pg-core --bench scan_benchmark -- --baseline baseline_YYYYMMDD
```

### Regression Policy

- p95 scan latency must not regress beyond 20% without explicit approval.
- Any benchmark showing regression >20% must be documented and approved before merging.
- Safe URL path benchmark is the most critical hot path.
- Phishing URL path is the most critical detection path.

### Baseline Data

#### Sprint 4 Baseline (April 26, 2026)

Captured via `cargo bench --package pg-core --bench scan_benchmark -- --quick`.

| Benchmark | Time |
|---|---|
| Full corpus scan (191 URLs) | ~31.2 ms (≈163 µs/URL) |
| Throughput (191 URLs) | ~48 ms (≈3,979 URLs/sec) |
| Per-URL range | 150 µs - 300 µs |
| Empty/malformed (fast path) | 0.3 µs - 1.5 µs |

#### Key Hot Path Latencies

| URL | Time |
|---|---|
| `https://www.google.com/search?q=rust+programming` | ~249 µs |
| `https://github.com/rust-lang/rust` | ~221 µs |
| `https://example.com/` | ~208 µs |
| `https://secure-paypal-login.attacker.test/...` | ~242 µs |
| `https://examplebank-login.attacker.test/verify` | ~170 µs |
| `https://upi-kyc-update.attacker.test/verify` | ~189 µs |
| Empty string `""` | 0.32 µs |
| `https://example.test:bad/login` | 1.1 µs |
| `not a url at all !!!` | 0.53 µs |
