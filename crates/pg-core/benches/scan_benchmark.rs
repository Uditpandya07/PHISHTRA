//! End-to-end scan benchmark harness for Sprint 4 (S4-T10).
//!
//! This benchmark measures the full `scan_url()` pipeline performance over
//! the golden corpus fixture files. It captures p95 latency, throughput,
//! and per-pipeline-phase breakdowns.
//!
//! # Usage
//!
//! ```bash
//! cargo bench --package pg-core --bench scan_benchmark
//! ```
//!
//! Baseline results are captured in `docs/ci/BENCHMARK_BASELINES.md`.

use std::fs;
use std::path::Path;
use std::time::Duration;

use criterion::{
    black_box, criterion_group, criterion_main,
    BenchmarkId, Criterion, SamplingMode,
};

use pg_core::context::ScanContext;
use pg_core::models::ScannerConfig;
use pg_core::Scanner;
use pg_model::NoModelScoreProvider;
use pg_policy::{PolicyEngine, PolicyConfig};
use serde::Deserialize;

// ---------------------------------------------------------------------------
// Fixture entry (minimal for benchmark loading)
// ---------------------------------------------------------------------------

#[derive(Debug, Deserialize)]
struct BenchEntry {
    #[serde(default)]
    id: String,
    url: String,
    #[serde(default)]
    #[allow(dead_code)]
    expected_risk: String,
    #[serde(default)]
    #[allow(dead_code)]
    expected_reasons: Vec<String>,
}

// ---------------------------------------------------------------------------
// Fixture loading
// ---------------------------------------------------------------------------

const FIXTURE_DIR: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../test-fixtures/urls");

/// Load all benchmark URLs from fixture files.
fn load_benchmark_urls() -> Vec<(String, String)> {
    let fixture_dir = Path::new(FIXTURE_DIR);
    let mut urls: Vec<(String, String)> = Vec::new();

    if !fixture_dir.exists() {
        eprintln!("Warning: Fixture directory not found: {}", FIXTURE_DIR);
        return urls;
    }

    for entry in fs::read_dir(fixture_dir).unwrap() {
        let entry = entry.unwrap();
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) != Some("jsonl") {
            continue;
        }

        let content = fs::read_to_string(&path).unwrap_or_default();
        for line in content.lines() {
            let trimmed = line.trim();
            if trimmed.is_empty() {
                continue;
            }
            if let Ok(bench_entry) = serde_json::from_str::<BenchEntry>(trimmed) {
                urls.push((bench_entry.id, bench_entry.url));
            }
        }
    }

    urls
}

// ---------------------------------------------------------------------------
// Benchmarks
// ---------------------------------------------------------------------------

/// Benchmark: full scan pipeline over all golden corpus URLs.
fn bench_full_scan(c: &mut Criterion) {
    let urls = load_benchmark_urls();
    if urls.is_empty() {
        eprintln!("No benchmark URLs found. Skipping bench_full_scan.");
        return;
    }

    let config = ScannerConfig::default();
    let policy = PolicyEngine::new(PolicyConfig::default());
    let scanner = Scanner::new(config, policy, None, NoModelScoreProvider);

    let mut group = c.benchmark_group("scan_url_full_pipeline");
    group.sampling_mode(SamplingMode::Auto);
    group.sample_size(100);
    group.measurement_time(Duration::from_secs(10));
    group.warm_up_time(Duration::from_secs(3));

    // Benchmark over the entire corpus
    let corpus_size = urls.len();
    group.bench_function(
        BenchmarkId::new("corpus", corpus_size),
        |b| {
            b.iter(|| {
                for (_, url) in &urls {
                    let _ = black_box(scanner.scan_url(
                        url,
                        Some(ScanContext::BrowserClick),
                    ));
                }
            });
        },
    );

    group.finish();
}

/// Benchmark: scan individual URLs by category (safe, phishing, malformed).
fn bench_scan_by_category(c: &mut Criterion) {
    let urls = load_benchmark_urls();
    if urls.is_empty() {
        eprintln!("No benchmark URLs found. Skipping bench_scan_by_category.");
        return;
    }

    let config = ScannerConfig::default();
    let policy = PolicyEngine::new(PolicyConfig::default());
    let scanner = Scanner::new(config, policy, None, NoModelScoreProvider);

    let mut group = c.benchmark_group("scan_url_by_url");
    group.sampling_mode(SamplingMode::Auto);
    group.sample_size(50);
    group.measurement_time(Duration::from_secs(5));
    group.warm_up_time(Duration::from_secs(2));

    // Benchmark each URL individually for detailed timing
    for (id, url) in &urls {
        let bench_id = BenchmarkId::new(id, url.len());
        group.bench_with_input(bench_id, url, |b, url| {
            b.iter(|| {
                let _ = black_box(scanner.scan_url(
                    url,
                    Some(ScanContext::BrowserClick),
                ));
            });
        });
    }

    group.finish();
}

/// Benchmark: throughput (URLs/sec) for the full scan pipeline.
fn bench_scan_throughput(c: &mut Criterion) {
    let urls = load_benchmark_urls();
    if urls.is_empty() {
        eprintln!("No benchmark URLs found. Skipping bench_scan_throughput.");
        return;
    }

    let config = ScannerConfig::default();
    // Disable duration recording for throughput test to reduce overhead
    let config = ScannerConfig {
        record_duration: false,
        ..config
    };
    let policy = PolicyEngine::new(PolicyConfig::default());
    let scanner = Scanner::new(config, policy, None, NoModelScoreProvider);

    let mut group = c.benchmark_group("scan_throughput");
    group.sampling_mode(SamplingMode::Auto);
    group.sample_size(50);
    group.measurement_time(Duration::from_secs(10));
    group.warm_up_time(Duration::from_secs(3));

    let corpus_size = urls.len();
    group.bench_function(
        BenchmarkId::new("urls_per_sec", corpus_size),
        |b| {
            b.iter(|| {
                for (_, url) in &urls {
                    let _ = black_box(scanner.scan_url(
                        url,
                        Some(ScanContext::BrowserClick),
                    ));
                }
            });
        },
    );

    group.finish();
}

// ---------------------------------------------------------------------------
// Hot-path micro-benchmarks
// ---------------------------------------------------------------------------

/// Benchmark: scan a safe (legitimate) HTTPS URL — the most common case.
fn bench_safe_url_path(c: &mut Criterion) {
    let config = ScannerConfig::default();
    let policy = PolicyEngine::new(PolicyConfig::default());
    let scanner = Scanner::new(config, policy, None, NoModelScoreProvider);

    let safe_urls = [
        "https://www.google.com/search?q=rust+programming",
        "https://github.com/rust-lang/rust",
        "https://docs.python.org/3/tutorial/",
        "https://stackoverflow.com/questions/tagged/rust",
        "https://example.com/",
    ];

    let mut group = c.benchmark_group("scan_safe_url");
    group.sampling_mode(SamplingMode::Auto);
    group.sample_size(100);
    group.measurement_time(Duration::from_secs(10));

    for url in &safe_urls {
        group.bench_with_input(
            BenchmarkId::new("safe", url.len()),
            url,
            |b, url| {
                b.iter(|| {
                    let _ = black_box(scanner.scan_url(
                        url,
                        Some(ScanContext::BrowserClick),
                    ));
                });
            },
        );
    }

    group.finish();
}

/// Benchmark: scan a malicious (phishing) URL — the critical path.
fn bench_phishing_url_path(c: &mut Criterion) {
    let config = ScannerConfig::default();
    let policy = PolicyEngine::new(PolicyConfig::default());
    let scanner = Scanner::new(config, policy, None, NoModelScoreProvider);

    let phish_urls = [
        "https://secure-paypal-login.attacker.test/verify/password?token=abc123",
        "http://secure-update.example.test/login/verify-password",
        "https://examplebank-login.attacker.test/verify",
        "https://upi-kyc-update.attacker.test/verify",
    ];

    let mut group = c.benchmark_group("scan_phishing_url");
    group.sampling_mode(SamplingMode::Auto);
    group.sample_size(100);
    group.measurement_time(Duration::from_secs(10));

    for url in &phish_urls {
        group.bench_with_input(
            BenchmarkId::new("phishing", url.len()),
            url,
            |b, url| {
                b.iter(|| {
                    let _ = black_box(scanner.scan_url(
                        url,
                        Some(ScanContext::BrowserClick),
                    ));
                });
            },
        );
    }

    group.finish();
}

/// Benchmark: scan a malformed URL — error path performance.
fn bench_malformed_url_path(c: &mut Criterion) {
    let config = ScannerConfig::default();
    let policy = PolicyEngine::new(PolicyConfig::default());
    let scanner = Scanner::new(config, policy, None, NoModelScoreProvider);

    let malformed_urls = [
        "",
        "https://example.test:bad/login",
        "https:///path/to/resource",
        "not a url at all !!!",
        "https://example.test/%GGpath",
    ];

    let mut group = c.benchmark_group("scan_malformed_url");
    group.sampling_mode(SamplingMode::Auto);
    group.sample_size(100);
    group.measurement_time(Duration::from_secs(10));

    for url in &malformed_urls {
        group.bench_with_input(
            BenchmarkId::new("malformed", url.len()),
            url,
            |b, url| {
                b.iter(|| {
                    let _ = black_box(scanner.scan_url(
                        url,
                        Some(ScanContext::BrowserClick),
                    ));
                });
            },
        );
    }

    group.finish();
}

// ---------------------------------------------------------------------------
// Criterion configuration
// ---------------------------------------------------------------------------

criterion_group!(
    name = benches;
    config = Criterion::default()
        .significance_level(0.05)
        .confidence_level(0.95)
        .without_plots();
    targets = bench_full_scan, bench_scan_by_category, bench_scan_throughput,
              bench_safe_url_path, bench_phishing_url_path, bench_malformed_url_path
);

criterion_main!(benches);
