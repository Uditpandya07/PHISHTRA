use pg_core::context::ScanContext;
use pg_core::models::ScannerConfig;
use pg_core::Scanner;
use pg_features::extract_features;
use pg_features::models::UrlFeatures;
use pg_model::NoModelScoreProvider;
use pg_policy::{PolicyConfig, PolicyEngine, RiskLevel};
use pg_rules::compiler::compile_rules;
use pg_rules::matcher::RuleMatcher;
use serde::Deserialize;
use std::collections::BTreeMap;
use std::fs;

#[derive(Default, Clone, Copy)]
struct Stats {
    tp: usize,
    tn: usize,
    fp: usize,
    fn_: usize,
}

fn wilson_ci(k: usize, n: usize) -> (f64, f64, f64) {
    if n == 0 {
        return (0.0, 0.0, 0.0);
    }
    let z = 1.959963984540054_f64;
    let nf = n as f64;
    let p = (k as f64) / nf;
    let denom = 1.0 + z * z / nf;
    let center = (p + z * z / (2.0 * nf)) / denom;
    let half = (z * ((p * (1.0 - p) + z * z / (4.0 * nf)) / nf).sqrt()) / denom;
    (p * 100.0, (center - half).max(0.0) * 100.0, (center + half).min(1.0) * 100.0)
}

#[derive(Debug, Deserialize)]
#[serde(untagged)]
enum XgbNode {
    Split {
        split: String,
        split_condition: f64,
        yes: usize,
        no: usize,
        missing: usize,
        children: Vec<XgbNodeWithId>,
    },
    Leaf {
        leaf: f64,
    },
}

#[derive(Debug, Deserialize)]
struct XgbNodeWithId {
    nodeid: usize,
    #[serde(flatten)]
    node: XgbNode,
}

fn eval_xgb_tree(root: &XgbNodeWithId, feats: &[f64; 47]) -> f64 {
    let mut cur = root;
    loop {
        match &cur.node {
            XgbNode::Leaf { leaf } => return *leaf,
            XgbNode::Split {
                split,
                split_condition,
                yes,
                no,
                missing,
                children,
            } => {
                let idx = split
                    .strip_prefix('f')
                    .and_then(|s| s.parse::<usize>().ok())
                    .unwrap_or(0);
                let val = feats.get(idx).copied().unwrap_or(f64::NAN);
                let next_id = if val.is_nan() {
                    *missing
                } else if val < *split_condition {
                    *yes
                } else {
                    *no
                };
                if let Some(child) = children.iter().find(|c| c.nodeid == next_id) {
                    cur = child;
                } else {
                    return 0.0;
                }
            }
        }
    }
}

fn predict_xgb(trees: &[XgbNodeWithId], feats: &[f64; 47]) -> f64 {
    let sum: f64 = trees.iter().map(|t| eval_xgb_tree(t, feats)).sum();
    1.0 / (1.0 + (-sum).exp())
}

fn url_features_to_vec(f: &UrlFeatures) -> [f64; 47] {
    let mut v = [0.0_f64; 47];
    // Deterministic mapping of UrlFeatures fields (exact original 47-col spec is undocumented in models/)
    v[0] = f.domain.subdomain_count as f64;
    v[1] = f.domain.label_count as f64;
    v[2] = f.domain.max_label_length as f64;
    v[3] = f.domain.digit_ratio;
    v[4] = f.domain.hyphen_ratio;
    v[5] = if f.domain.has_label_starting_with_digit { 1.0 } else { 0.0 };
    v[6] = if f.domain.has_numeric_label { 1.0 } else { 0.0 };
    v[7] = if f.domain.is_ip_literal { 1.0 } else { 0.0 };
    v[8] = if f.domain.is_localhost { 1.0 } else { 0.0 };
    v[9] = if f.domain.is_unusual_tld { 1.0 } else { 0.0 };
    v[10] = if f.domain.has_excessive_hyphens { 1.0 } else { 0.0 };
    v[11] = f.domain.brand_like_label_count as f64;
    v[12] = f.lexical.url_length as f64;
    v[13] = f.lexical.host_length as f64;
    v[14] = f.lexical.path_length as f64;
    v[15] = f.lexical.query_length.unwrap_or(0) as f64;
    v[16] = f.lexical.path_segment_count as f64;
    v[17] = f.lexical.max_path_segment_length as f64;
    v[18] = f.lexical.query_param_count as f64;
    v[19] = f.lexical.digit_count as f64;
    v[20] = f.lexical.symbol_count as f64;
    v[21] = f.lexical.path_entropy;
    v[22] = f.lexical.path_entropy;
    v[23] = f.lexical.repeated_char_count_host as f64;
    v[24] = f.lexical.repeated_char_count_path as f64;
    v[25] = if f.lexical.has_excessive_path_segments { 1.0 } else { 0.0 };
    v[26] = if f.lexical.has_excessive_query { 1.0 } else { 0.0 };
    v[27] = f.tokens.suspicious_host_token_count as f64;
    v[28] = f.tokens.suspicious_path_token_count as f64;
    v[29] = f.tokens.suspicious_query_token_count as f64;
    v[30] = if f.tokens.has_brand_domain_mismatch { 1.0 } else { 0.0 };
    v[31] = f.tokens.mismatched_brand_count as f64;
    v[32] = if f.security.is_https { 1.0 } else { 0.0 };
    v[33] = if f.security.has_credentials { 1.0 } else { 0.0 };
    v[34] = if f.security.has_unusual_port { 1.0 } else { 0.0 };
    v[35] = f.redirect.redirect_param_count as f64;
    v[36] = if f.redirect.is_known_shortener { 1.0 } else { 0.0 };
    v[37] = if f.homograph.has_punycode { 1.0 } else { 0.0 };
    v[38] = if f.homograph.has_mixed_scripts { 1.0 } else { 0.0 };
    v
}

fn shape_of(u: &str) -> &'static str {
    let after = u.split_once("://").map(|x| x.1).unwrap_or(u);
    if after.contains('?') {
        "query"
    } else if let Some(idx) = after.find('/') {
        if after[idx + 1..].is_empty() {
            "bare"
        } else {
            "path"
        }
    } else {
        "bare"
    }
}

fn scheme_of(u: &str) -> &'static str {
    if u.starts_with("https://") {
        "https"
    } else {
        "http"
    }
}

fn normalize_scheme(u: &str, to_https: bool) -> String {
    if to_https {
        if let Some(rest) = u.strip_prefix("http://") {
            return format!("https://{}", rest);
        }
    } else if let Some(rest) = u.strip_prefix("https://") {
        return format!("http://{}", rest);
    }
    u.to_string()
}

fn main() {
    let rules_json = fs::read_to_string("rulepacks/samples/base-rules.json").unwrap();
    let ruleset = compile_rules(&rules_json).unwrap();
    let scanner = Scanner::new(
        ScannerConfig::default(),
        PolicyEngine::new(PolicyConfig::default()),
        Some(RuleMatcher::with_ruleset(ruleset)),
        NoModelScoreProvider,
    );

    // Load fair set
    let fair_benign: Vec<String> = fs::read_to_string("target/fair_eval_benign.txt")
        .unwrap()
        .lines()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect();
    let fair_phish: Vec<String> = fs::read_to_string("target/fair_eval_phishing.txt")
        .unwrap()
        .lines()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect();

    let mut by_scheme: BTreeMap<&'static str, Stats> = BTreeMap::new();
    let mut by_shape: BTreeMap<&'static str, Stats> = BTreeMap::new();
    let mut total = Stats::default();

    // Also evaluate pure-Rust trees.json
    let trees_json = fs::read_to_string("models/export/trees.json").unwrap();
    let trees: Vec<XgbNodeWithId> = serde_json::from_str(&trees_json).unwrap();
    let mut xgb_stats = Stats::default();

    for u in &fair_phish {
        let res = scanner.scan_url(u, Some(ScanContext::BrowserClick)).ok();
        let flagged = res.as_ref()
            .map(|r| matches!(r.decision.risk_level, RiskLevel::Medium | RiskLevel::High | RiskLevel::Critical))
            .unwrap_or(false);
        let sch = scheme_of(u);
        let shp = shape_of(u);
        if flagged {
            total.tp += 1;
            by_scheme.entry(sch).or_default().tp += 1;
            by_shape.entry(shp).or_default().tp += 1;
        } else {
            total.fn_ += 1;
            by_scheme.entry(sch).or_default().fn_ += 1;
            by_shape.entry(shp).or_default().fn_ += 1;
        }
        if let Some(ref r) = res {
            let feats = extract_features(&r.normalized_url, Some(ScanContext::BrowserClick));
            let prob = predict_xgb(&trees, &url_features_to_vec(&feats));
            if prob >= 0.5 { xgb_stats.tp += 1; } else { xgb_stats.fn_ += 1; }
        } else {
            xgb_stats.fn_ += 1;
        }
    }

    for u in &fair_benign {
        let res = scanner.scan_url(u, Some(ScanContext::BrowserClick)).ok();
        let flagged = res.as_ref()
            .map(|r| matches!(r.decision.risk_level, RiskLevel::Medium | RiskLevel::High | RiskLevel::Critical))
            .unwrap_or(false);
        let sch = scheme_of(u);
        let shp = shape_of(u);
        if flagged {
            total.fp += 1;
            by_scheme.entry(sch).or_default().fp += 1;
            by_shape.entry(shp).or_default().fp += 1;
        } else {
            total.tn += 1;
            by_scheme.entry(sch).or_default().tn += 1;
            by_shape.entry(shp).or_default().tn += 1;
        }
        if let Some(ref r) = res {
            let feats = extract_features(&r.normalized_url, Some(ScanContext::BrowserClick));
            let prob = predict_xgb(&trees, &url_features_to_vec(&feats));
            if prob >= 0.5 { xgb_stats.fp += 1; } else { xgb_stats.tn += 1; }
        } else {
            xgb_stats.tn += 1;
        }
    }

    let (tpr, tpr_lo, tpr_hi) = wilson_ci(total.tp, total.tp + total.fn_);
    let (fpr, fpr_lo, fpr_hi) = wilson_ci(total.fp, total.fp + total.tn);
    println!("=== 1c. FAIR EVAL SET (20k benign + 20k phishing) ===");
    println!("Overall: TP={} FN={} FP={} TN={} | TPR={:.2}% (95% CI [{:.2}%, {:.2}%]) | FPR={:.2}% (95% CI [{:.2}%, {:.2}%])",
        total.tp, total.fn_, total.fp, total.tn, tpr, tpr_lo, tpr_hi, fpr, fpr_lo, fpr_hi);

    for (k, s) in &by_scheme {
        let (r, rl, rh) = wilson_ci(s.tp, s.tp + s.fn_);
        let (f, fl, fh) = wilson_ci(s.fp, s.fp + s.tn);
        println!("  Scheme {:5}: TP={} FN={} FP={} TN={} | TPR={:.2}% [{:.2}%, {:.2}%] | FPR={:.2}% [{:.2}%, {:.2}%]",
            k, s.tp, s.fn_, s.fp, s.tn, r, rl, rh, f, fl, fh);
    }
    for (k, s) in &by_shape {
        let (r, rl, rh) = wilson_ci(s.tp, s.tp + s.fn_);
        let (f, fl, fh) = wilson_ci(s.fp, s.fp + s.tn);
        println!("  Shape  {:5}: TP={} FN={} FP={} TN={} | TPR={:.2}% [{:.2}%, {:.2}%] | FPR={:.2}% [{:.2}%, {:.2}%]",
            k, s.tp, s.fn_, s.fp, s.tn, r, rl, rh, f, fl, fh);
    }

    let (xtpr, xlo, xhi) = wilson_ci(xgb_stats.tp, xgb_stats.tp + xgb_stats.fn_);
    let (xfpr, xflo, xfhi) = wilson_ci(xgb_stats.fp, xgb_stats.fp + xgb_stats.tn);
    let xprec = if xgb_stats.tp + xgb_stats.fp > 0 {
        (xgb_stats.tp as f64 / (xgb_stats.tp + xgb_stats.fp) as f64) * 100.0
    } else { 0.0 };
    println!("\n=== 2. PURE-RUST trees.json OFFLINE EVALUATOR (150 trees, threshold=0.5) ===");
    println!("TP={} FN={} FP={} TN={} | Precision={:.2}% | Recall={:.2}% [{:.2}%, {:.2}%] | FPR={:.2}% [{:.2}%, {:.2}%]",
        xgb_stats.tp, xgb_stats.fn_, xgb_stats.fp, xgb_stats.tn, xprec, xtpr, xlo, xhi, xfpr, xflo, xfhi);

    // 1d. Scheme-normalized old 100k set
    let mut old_phish = vec![
        "http://www.amtso.org/check-desktop-phishing-page/".to_string(),
        "http://wicar.org/test/eicar.com".to_string(),
    ];
    for line in fs::read_to_string("phishing-100k.txt").unwrap().lines() {
        let s = line.trim();
        if !s.is_empty() && (s.starts_with("http://") || s.starts_with("https://")) {
            old_phish.push(s.to_string());
            if old_phish.len() == 50_000 { break; }
        }
    }
    let mut old_benign = Vec::new();
    for line in fs::read_to_string("top-1m.csv").unwrap().lines().take(50_000) {
        let parts: Vec<&str> = line.split(',').collect();
        if parts.len() == 2 {
            old_benign.push(format!("https://{}", parts[1].trim()));
        }
    }

    for &(label, to_https) in &[("ALL_HTTPS", true), ("ALL_HTTP", false)] {
        let mut st = Stats::default();
        for u in &old_phish {
            let nu = normalize_scheme(u, to_https);
            let flagged = scanner
                .scan_url(&nu, Some(ScanContext::BrowserClick))
                .map(|r| matches!(r.decision.risk_level, RiskLevel::Medium | RiskLevel::High | RiskLevel::Critical))
                .unwrap_or(false);
            if flagged { st.tp += 1; } else { st.fn_ += 1; }
        }
        for u in &old_benign {
            let nu = normalize_scheme(u, to_https);
            let flagged = scanner
                .scan_url(&nu, Some(ScanContext::BrowserClick))
                .map(|r| matches!(r.decision.risk_level, RiskLevel::Medium | RiskLevel::High | RiskLevel::Critical))
                .unwrap_or(false);
            if flagged { st.fp += 1; } else { st.tn += 1; }
        }
        let (r, rl, rh) = wilson_ci(st.tp, st.tp + st.fn_);
        let (f, fl, fh) = wilson_ci(st.fp, st.fp + st.tn);
        println!("\n=== 1d. OLD 100k NORMALIZED ({}) ===", label);
        println!("TP={} FN={} FP={} TN={} | TPR={:.2}% [{:.2}%, {:.2}%] | FPR={:.2}% [{:.2}%, {:.2}%]",
            st.tp, st.fn_, st.fp, st.tn, r, rl, rh, f, fl, fh);
    }
}
