//! Benchmark suite for the `pg-rules` crate.
//!
//! Benchmarks the rule matching engine and compiler performance over
//! various rule corpus sizes. Uses the sample rule pack and synthetic
//! 100K-rule corpus for scale testing.

use criterion::{criterion_group, criterion_main, Criterion};
use pg_rules::compile_rules;
use pg_rules::models::Severity;
use std::hint::black_box;

/// The sample base rules JSON string for benchmarking.
const BASE_RULES_JSON: &str = include_str!("../../../rulepacks/samples/base-rules.json");

/// Generate a JSON string with `count` exact-domain rules for scale testing.
fn generate_large_rule_set(count: usize) -> String {
    let mut rules = Vec::with_capacity(count);
    for i in 0..count {
        rules.push(format!(
            r#"{{
                "id": "bench-rule-{}",
                "type": "exact_domain",
                "category": "official_block",
                "severity": "high",
                "description": "Benchmark rule {}",
                "domain": "blocked-domain-{}.test"
            }}"#,
            i, i, i
        ));
    }
    format!(
        r#"{{
            "pack_id": "bench-pack",
            "version": "1.0.0",
            "schema_version": "1.0.0",
            "rules": [{}]
        }}"#,
        rules.join(",\n")
    )
}

fn benchmark_compile_base_rules(c: &mut Criterion) {
    c.bench_function("compile_base_rules", |b| {
        b.iter(|| {
            let _ = black_box(compile_rules(black_box(BASE_RULES_JSON)));
        })
    });
}

fn benchmark_compile_100k_rules(c: &mut Criterion) {
    let large_json = generate_large_rule_set(100_000);
    c.bench_function("compile_100k_rules", |b| {
        b.iter(|| {
            let _ = black_box(compile_rules(black_box(&large_json)));
        })
    });
}

fn benchmark_severity_cmp(c: &mut Criterion) {
    c.bench_function("severity_cmp", |b| {
        b.iter(|| {
            let _ = black_box(
                Severity::High > Severity::Medium
                    && Severity::Low < Severity::Critical
                    && Severity::Safe < Severity::High,
            );
        })
    });
}

criterion_group!(
    benches,
    benchmark_compile_base_rules,
    benchmark_compile_100k_rules,
    benchmark_severity_cmp,
);
criterion_main!(benches);
