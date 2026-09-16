//! Benchmark harness for `pg-url` crate.
//!
//! Measures latency for `parse_url()` and `normalize_url()` over a
//! representative corpus of URLs including standard, IDN, malformed,
//! redirect-heavy, IP-literal, credential-bearing, and unusual port URLs.
//!
//! Run with:
//!   cargo bench -p pg-url
//!
//! To view the HTML report:
//!   open target/criterion/report/index.html

use criterion::{black_box, criterion_group, criterion_main, BatchSize, Criterion};
use pg_url::{normalize_url, parse_url};

/// A representative corpus of URLs for benchmarking.
///
/// These span the range of inputs the parser will see in production:
/// standard, IDN, malformed, redirect-heavy, credentials, IP literals,
/// unusual ports, and empty/edge-case inputs.
const BENCHMARK_CORPUS: &[&str] = &[
    // Standard URLs
    "https://www.example.com/path/to/resource",
    "http://example.org/about",
    "https://docs.example.com/en/latest/getting-started/installation.html",
    "https://shop.example.com/products?category=electronics&sort=price&page=2",
    "https://mail.example.com/mail/u/0/#inbox",
    "https://example.com/search?q=test%20query&lang=en&results=10",
    "http://example.com:8080/api/v2/users?page=1&limit=100",
    "https://cdn.example.com/assets/images/icons/navigation/header/main-logo-v2.svg",
    // IDN / Unicode domains
    "https://пример.test/path/to/resource",
    "https://münchen.test/fahrplan",
    "https://café.test/menu/items",
    "https://xn--e1afmkfd.test/verify",
    "https://例子.test/网络/路径",
    "https://παράδειγμα.test/διαδρομή",
    // Malformed / edge-case inputs
    "",
    "not-a-url",
    "https:///missing/host",
    "ftp://files.example.test/readme.txt",
    "https://example.test:99999/path",
    "https://example.test:%GG/path",
    "https://user:pass@evil@example.test/login",
    "https://example.test/path with spaces/file.html",
    "https://[::1/path", // malformed IPv6 (missing closing bracket)
    // Redirect parameters
    "https://evil.test/redirect?url=https://target.example.com/login",
    "https://phish.test/auth?continue=https://app.example.com/dashboard&state=abc123",
    "https://redirect.test/?to=https://accounts.google.com/login&from=evil",
    "https://evil.test/next?next=https://phish.test/steal&url=https://backup.test",
    // Credentials
    "https://user:pass@example.test/login",
    "https://admin:admin123!@example.test/admin",
    "https://token:ghp_sampletoken@github.example.test/api",
    "https://user@example.com@evil.test/login",
    // IP literals
    "http://192.168.1.1/admin",
    "http://[::1]/status",
    "https://[2001:db8:85a3::8a2e:370:7334]/path",
    "https://[fe80::1%25eth0]/status",
    "https://203.0.113.50/search?q=test&page=1",
    "https://[::ffff:192.0.2.1]:9090/api",
    // Unusual ports
    "http://example.test:25/mail",
    "http://example.test:5432/db",
    "http://example.test:22/ssh",
    "http://example.test:3306/db",
    "http://example.test:3389/remote",
];

fn bench_parse_url(c: &mut Criterion) {
    let mut group = c.benchmark_group("parse_url");
    group.sample_size(100);

    // Run over the full corpus to measure average parse latency
    group.bench_function("corpus", |b| {
        b.iter_batched(
            || BENCHMARK_CORPUS.to_vec(),
            |corpus| {
                for url in corpus {
                    let _ = black_box(parse_url(black_box(url)));
                }
            },
            BatchSize::SmallInput,
        )
    });

    // Individual benchmark for the most common case (standard HTTPS URL)
    group.bench_function("standard_https", |b| {
        b.iter(|| {
            black_box(parse_url(black_box(
                "https://www.example.com/path/to/resource?query=value",
            )))
        })
    });

    // Individual benchmark for malformed URL
    group.bench_function("malformed_url", |b| {
        b.iter(|| {
            black_box(parse_url(black_box(
                "https://example.test:99999/path#frag?bad",
            )))
        })
    });

    // Individual benchmark for IDN URL
    group.bench_function("idn_url", |b| {
        b.iter(|| {
            black_box(parse_url(black_box(
                "https://münchen.test/fahrplan?lang=de",
            )))
        })
    });

    // Individual benchmark for URL with credentials
    group.bench_function("credentials_url", |b| {
        b.iter(|| {
            black_box(parse_url(black_box(
                "https://user:longpassword@example.test/login",
            )))
        })
    });

    group.finish();
}

fn bench_normalize_url(c: &mut Criterion) {
    let mut group = c.benchmark_group("normalize_url");
    group.sample_size(100);

    // Run over the full corpus to measure average normalization latency
    group.bench_function("corpus", |b| {
        b.iter_batched(
            || BENCHMARK_CORPUS.to_vec(),
            |corpus| {
                for url in corpus {
                    let _ = black_box(normalize_url(black_box(url)));
                }
            },
            BatchSize::SmallInput,
        )
    });

    // Individual benchmark for the most common case
    group.bench_function("standard_https", |b| {
        b.iter(|| {
            black_box(normalize_url(black_box(
                "https://www.Example.COM/Path/To/Resource?b=2&A=1&c=3",
            )))
        })
    });

    // Individual benchmark for IDN normalization (heavier)
    group.bench_function("idn_url", |b| {
        b.iter(|| {
            black_box(normalize_url(black_box(
                "https://München.TEST/Fahrplan?lang=de&q=test",
            )))
        })
    });

    // Individual benchmark for URL with credentials
    group.bench_function("credentials_url", |b| {
        b.iter(|| {
            black_box(normalize_url(black_box(
                "https://User:Password@Example.TEST/Login",
            )))
        })
    });

    // Individual benchmark for URL with redirect params
    group.bench_function("redirect_url", |b| {
        b.iter(|| black_box(normalize_url(black_box("https://evil.test/redirect?url=https://target.example.com/login&state=abc123&continue=https://app.com"))))
    });

    group.finish();
}

criterion_group!(benches, bench_parse_url, bench_normalize_url);
criterion_main!(benches);
