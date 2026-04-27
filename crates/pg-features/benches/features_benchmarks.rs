//! Benchmark harness for `pg-features` crate.
//!
//! Measures latency for feature extraction over a representative corpus
//! of URLs including standard, IDN, phishing-like, malformed, redirect-heavy,
//! IP-literal, credential-bearing, and unusual port URLs.
//!
//! Run with:
//!   cargo bench -p pg-features
//!
//! To view the HTML report:
//!   open target/criterion/report/index.html

use criterion::{black_box, criterion_group, criterion_main, BatchSize, Criterion};
use pg_features::{extract_features, extract_from_raw, models::ScanContext};
use pg_url::normalize_url;

/// A representative corpus of URLs for feature extraction benchmarking.
const BENCHMARK_CORPUS: &[&str] = &[
    // Standard legitimate URLs
    "https://www.example.com/path/to/resource",
    "http://example.org/about",
    "https://docs.example.com/en/latest/getting-started/installation.html",
    "https://shop.example.com/products?category=electronics&sort=price&page=2",
    "https://mail.example.com/mail/u/0/#inbox",
    "https://www.google.com/search?q=rust+programming&lang=en&results=10",
    "http://example.com:8080/api/v2/users?page=1&limit=100",
    "https://cdn.example.com/assets/images/icons/navigation/header/main-logo-v2.svg",

    // Phishing-like URLs
    "https://secure-paypal-login.attacker.test/verify/password",
    "https://bankofamerica-account-update.phisher.test/signin/confirm",
    "https://www.paypal.com.security.verify.example.com/login",
    "https://amazon-prime-renewal.attacker.test/payment/update?token=abc123",
    "https://xn--e1afmkfd.test/verify/account", // IDN homograph attack
    "https://secure-banking-login.evil.com/authenticate?redirect=https://bank.com",

    // IDN / Unicode domains
    "https://пример.test/path/to/resource",
    "https://münchen.test/fahrplan?lang=de",
    "https://café.test/menu/items",
    "https://xn--e1afmkfd.test/verify",

    // Redirect parameters
    "https://evil.test/redirect?url=https://target.example.com/login",
    "https://phish.test/auth?continue=https://app.example.com/dashboard&state=abc123",
    "https://redirect.test/?to=https://accounts.google.com/login&from=evil",

    // Credentials
    "https://user:pass@example.test/login",
    "https://admin:admin123!@example.test/admin",

    // IP literals
    "http://192.168.1.1/admin",
    "http://[::1]/status",
    "https://[2001:db8:85a3::8a2e:370:7334]/path",

    // Shorteners
    "https://bit.ly/abc123",
    "https://tinyurl.com/y9d3k8m",

    // Unusual ports
    "http://example.test:8081/admin",
    "http://example.test:31337/backdoor",

    // Deep paths with many segments
    "https://example.com/a/b/c/d/e/f/g/h/i/j/k/l/m/n/o/p",

    // Long query strings
    "https://example.com/search?q=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
];

fn bench_extract_features(c: &mut Criterion) {
    let mut group = c.benchmark_group("extract_features");
    group.sample_size(50);

    // Pre-normalize all URLs once (normalization is benchmarked separately in pg-url)
    let normalized_urls: Vec<_> = BENCHMARK_CORPUS
        .iter()
        .filter_map(|url| normalize_url(url).ok())
        .collect();

    group.bench_function("corpus", |b| {
        b.iter_batched(
            || normalized_urls.clone(),
            |urls| {
                for url in &urls {
                    let _ = black_box(extract_features(
                        black_box(url),
                        Some(ScanContext::BrowserClick),
                    ));
                }
            },
            BatchSize::SmallInput,
        )
    });

    // Individual benchmark for the most common case (standard HTTPS URL)
    group.bench_function("standard_https", |b| {
        let url = normalize_url("https://www.example.com/path/to/resource?query=value")
            .expect("valid URL");
        b.iter(|| {
            black_box(extract_features(
                black_box(&url),
                Some(ScanContext::BrowserClick),
            ))
        });
    });

    // Individual benchmark for phishing-like URL (heavier extraction)
    group.bench_function("phishing_url", |b| {
        let url = normalize_url(
            "https://secure-paypal-login.attacker.test/verify/password?token=abc123",
        )
        .expect("valid URL");
        b.iter(|| {
            black_box(extract_features(
                black_box(&url),
                Some(ScanContext::BrowserClick),
            ))
        });
    });

    // Individual benchmark for IDN URL
    group.bench_function("idn_url", |b| {
        let url =
            normalize_url("https://münchen.test/fahrplan?lang=de&q=test").expect("valid URL");
        b.iter(|| {
            black_box(extract_features(
                black_box(&url),
                Some(ScanContext::BrowserClick),
            ))
        });
    });

    // Individual benchmark for URL with credentials
    group.bench_function("credentials_url", |b| {
        let url = normalize_url("https://User:Password@Example.TEST/Login")
            .expect("valid URL");
        b.iter(|| {
            black_box(extract_features(
                black_box(&url),
                Some(ScanContext::BrowserClick),
            ))
        });
    });

    // Individual benchmark for URL with redirect params
    group.bench_function("redirect_url", |b| {
        let url = normalize_url(
            "https://evil.test/redirect?url=https://target.example.com/login&continue=https://app.com",
        )
        .expect("valid URL");
        b.iter(|| {
            black_box(extract_features(
                black_box(&url),
                Some(ScanContext::BrowserClick),
            ))
        });
    });

    group.finish();
}

fn bench_extract_from_raw(c: &mut Criterion) {
    let mut group = c.benchmark_group("extract_from_raw");
    group.sample_size(50);

    group.bench_function("standard_https", |b| {
        b.iter(|| {
            let _ = black_box(extract_from_raw(
                black_box("https://www.example.com/path/to/resource?query=value"),
                Some(ScanContext::BrowserClick),
            ));
        })
    });

    group.bench_function("phishing_url", |b| {
        b.iter(|| {
            let _ = black_box(extract_from_raw(
                black_box("https://secure-paypal-login.attacker.test/verify/password?token=abc123"),
                Some(ScanContext::BrowserClick),
            ));
        })
    });

    group.finish();
}

criterion_group!(benches, bench_extract_features, bench_extract_from_raw);
criterion_main!(benches);
