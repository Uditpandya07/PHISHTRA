use pg_rules::models::RuleMeta;
use pg_rules::{RuleCategory, RuleMatcher, RuleSet, Severity};
use std::time::Instant;

fn make_rules(n_exact: usize, n_suffix: usize) -> RuleSet {
    let mut ruleset = RuleSet::new("bench-pack", "1.0.0", RuleCategory::OfficialBlock);
    ruleset.compiled_rules.exact_domains.reserve(n_exact);
    ruleset.compiled_rules.exact_meta.reserve(n_exact);
    for i in 0..n_exact {
        ruleset
            .compiled_rules
            .exact_domains
            .push(format!("exact-{}.example.com", i));
        ruleset.compiled_rules.exact_meta.push(RuleMeta {
            severity: Severity::High,
            category: RuleCategory::OfficialBlock,
        });
    }

    ruleset.compiled_rules.suffix_domains.reserve(n_suffix);
    ruleset.compiled_rules.suffix_meta.reserve(n_suffix);
    for i in 0..n_suffix {
        ruleset
            .compiled_rules
            .suffix_domains
            .push(format!("suffix-{}.evil.org", i));
        ruleset.compiled_rules.suffix_meta.push(RuleMeta {
            severity: Severity::High,
            category: RuleCategory::OfficialBlock,
        });
    }

    ruleset
}

fn bench_n(n: usize) {
    let t_build = Instant::now();
    let ruleset = make_rules(n, n);
    let matcher = RuleMatcher::with_ruleset(ruleset);
    let build_ms = t_build.elapsed().as_secs_f64() * 1000.0;

    let queries = [
        format!("https://exact-{}.example.com/login", n - 1),
        format!("https://sub.deep.suffix-{}.evil.org/path", n - 1),
        "https://benign-miss-domain.wikipedia.org/wiki/Main_Page".to_string(),
        "https://another.benign.service.example.net/auth".to_string(),
    ];
    let parsed: Vec<_> = queries
        .iter()
        .map(|u| {
            let norm = pg_url::normalize_url(u).unwrap();
            let feats = pg_features::extract_features(&norm, None);
            (norm, feats)
        })
        .collect();

    let iters = if n >= 500_000 { 200 } else { 500 };
    let mut total_matches = 0usize;
    let t0 = Instant::now();
    for i in 0..iters {
        let (norm, feats) = &parsed[i % parsed.len()];
        let res = matcher.match_url(norm, feats).unwrap();
        total_matches += res.len();
    }
    let elapsed = t0.elapsed();
    let us_per_url = elapsed.as_secs_f64() * 1_000_000.0 / (iters as f64);
    println!(
        "N={:>7} (each exact & suffix): build={:>8.2} ms | match={:>10.2} us/URL ({} iters, matches={})",
        n, build_ms, us_per_url, iters, total_matches
    );
}

fn main() {
    for &n in &[100_000usize, 500_000, 1_000_000] {
        bench_n(n);
    }
}
