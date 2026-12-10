//! Regression-only CI fixture gate (NOT a detection performance benchmark).
//!
//! These 200 first-party synthetic URLs exist solely to catch accidental policy
//! or parser regressions in public CI where real evaluation datasets cannot be
//! committed. **Do NOT cite these fixture numbers externally** as detection
//! accuracy, recall, or false-positive performance.

use pg_core::context::ScanContext;
use pg_core::models::ScannerConfig;
use pg_core::Scanner;
use pg_model::NoModelScoreProvider;
use pg_policy::{PolicyConfig, PolicyEngine, RiskLevel};
use pg_rules::compiler::compile_rules;
use pg_rules::matcher::RuleMatcher;
use std::fs;

#[test]
fn test_committed_ci_fixture_regression_gates() {
    let rulepack_path = concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../rulepacks/samples/base-rules.json"
    );
    let rules_json = fs::read_to_string(rulepack_path).expect("read base-rules.json");
    let ruleset = compile_rules(&rules_json).expect("compile base-rules.json");
    let scanner = Scanner::new(
        ScannerConfig::default(),
        PolicyEngine::new(PolicyConfig::default()),
        Some(RuleMatcher::with_ruleset(ruleset)),
        NoModelScoreProvider,
    );

    let benign_raw = fs::read_to_string(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/tests/fixtures/ci_benign_urls.txt"
    ))
    .expect("read ci_benign_urls.txt");
    let phish_raw = fs::read_to_string(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/tests/fixtures/ci_phish_urls.txt"
    ))
    .expect("read ci_phish_urls.txt");

    let benign: Vec<&str> = benign_raw
        .lines()
        .map(str::trim)
        .filter(|l| !l.is_empty() && !l.starts_with('#'))
        .collect();
    let phish: Vec<&str> = phish_raw
        .lines()
        .map(str::trim)
        .filter(|l| !l.is_empty() && !l.starts_with('#'))
        .collect();

    assert!(benign.len() >= 100, "expected >=100 benign fixture URLs");
    assert!(phish.len() >= 100, "expected >=100 phish fixture URLs");

    let mut b_warn = 0usize;
    let mut b_blk = 0usize;
    for u in &benign {
        let res = scanner.scan_url(u, Some(ScanContext::BrowserClick)).unwrap();
        if matches!(
            res.decision.risk_level,
            RiskLevel::Medium | RiskLevel::High | RiskLevel::Critical
        ) {
            b_warn += 1;
        }
        if matches!(
            res.decision.risk_level,
            RiskLevel::High | RiskLevel::Critical
        ) {
            b_blk += 1;
            eprintln!(
                "CI fixture benign BlockOnly FP: {} ({:?})",
                u, res.decision.risk_level
            );
        }
    }

    let mut p_warn = 0usize;
    let mut p_blk = 0usize;
    for u in &phish {
        let res = scanner.scan_url(u, Some(ScanContext::BrowserClick)).unwrap();
        if matches!(
            res.decision.risk_level,
            RiskLevel::Medium | RiskLevel::High | RiskLevel::Critical
        ) {
            p_warn += 1;
        }
        if matches!(
            res.decision.risk_level,
            RiskLevel::High | RiskLevel::Critical
        ) {
            p_blk += 1;
        }
    }

    let b_warn_pct = (b_warn as f64) * 100.0 / (benign.len() as f64);
    let b_blk_pct = (b_blk as f64) * 100.0 / (benign.len() as f64);
    let p_warn_pct = (p_warn as f64) * 100.0 / (phish.len() as f64);
    let p_blk_pct = (p_blk as f64) * 100.0 / (phish.len() as f64);

    println!(
        "CI Fixture (n_benign={}, n_phish={}): benign Warn+={:.2}% ({}/{}), BlockOnly={:.2}% ({}/{}); phish Warn+={:.2}% ({}/{}), BlockOnly={:.2}% ({}/{})",
        benign.len(),
        phish.len(),
        b_warn_pct,
        b_warn,
        benign.len(),
        b_blk_pct,
        b_blk,
        benign.len(),
        p_warn_pct,
        p_warn,
        phish.len(),
        p_blk_pct,
        p_blk,
        phish.len()
    );

    assert!(
        b_blk_pct <= 1.0,
        "CI fixture benign BlockOnly FPR regressed: {:.2}% > 1.00%",
        b_blk_pct
    );
    assert!(
        b_warn_pct <= 2.5,
        "CI fixture benign Warn+ FPR regressed: {:.2}% > 2.50%",
        b_warn_pct
    );
    assert!(
        p_blk_pct >= 76.0,
        "CI fixture phish BlockOnly TPR regressed: {:.2}% < 76.00%",
        p_blk_pct
    );
    assert!(
        p_warn_pct >= 85.0,
        "CI fixture phish Warn+ TPR regressed: {:.2}% < 85.00%",
        p_warn_pct
    );
}
