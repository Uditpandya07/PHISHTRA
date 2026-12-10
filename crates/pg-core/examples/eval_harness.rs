use pg_core::context::ScanContext;
use pg_core::models::ScannerConfig;
use pg_core::Scanner;
use pg_model::NoModelScoreProvider;
use pg_policy::{PolicyConfig, PolicyEngine, RiskLevel};
use pg_rules::compiler::compile_rules;
use pg_rules::matcher::RuleMatcher;
use serde::Serialize;
use std::collections::{BTreeMap, HashMap, HashSet};
use std::fs;

#[derive(Clone)]
struct Sample {
    url: String,
    stratum: String,
    reg_domain: String,
    scheme: String,
    shape: String,
    is_phish: bool,
}

#[derive(Clone)]
struct EvalRow {
    stratum: String,
    shape: String,
    url: String,
    is_phish: bool,
    risk_level: RiskLevel,
    score: f64,
    signals: Vec<String>,
}

#[derive(Default, Clone, Copy)]
struct Counts {
    tp_non_allow: usize,
    tp_warn_plus: usize,
    tp_block_only: usize,
    fn_non_allow: usize,
    fn_warn_plus: usize,
    fn_block_only: usize,
    fp_non_allow: usize,
    fp_warn_plus: usize,
    fp_block_only: usize,
    tn_non_allow: usize,
    tn_warn_plus: usize,
    tn_block_only: usize,
}

impl Counts {
    fn record(&mut self, is_phish: bool, level: RiskLevel) {
        let non_allow = !matches!(level, RiskLevel::Safe);
        let warn_plus = matches!(level, RiskLevel::Medium | RiskLevel::High | RiskLevel::Critical);
        let block_only = matches!(level, RiskLevel::High | RiskLevel::Critical);
        if is_phish {
            if non_allow { self.tp_non_allow += 1; } else { self.fn_non_allow += 1; }
            if warn_plus { self.tp_warn_plus += 1; } else { self.fn_warn_plus += 1; }
            if block_only { self.tp_block_only += 1; } else { self.fn_block_only += 1; }
        } else {
            if non_allow { self.fp_non_allow += 1; } else { self.tn_non_allow += 1; }
            if warn_plus { self.fp_warn_plus += 1; } else { self.tn_warn_plus += 1; }
            if block_only { self.fp_block_only += 1; } else { self.tn_block_only += 1; }
        }
    }
}

#[derive(Serialize)]
struct ProvenanceEntry {
    stratum: String,
    role: String,
    path: String,
    source: String,
    fetch_date: String,
    license: String,
    raw_count: usize,
    after_dedup_count: usize,
    dev_count: usize,
    test_count: usize,
}

fn shape_of(u: &str) -> String {
    let after = u.split_once("://").map(|x| x.1).unwrap_or(u);
    if after.contains('?') {
        "query".into()
    } else if let Some(idx) = after.find('/') {
        if after[idx + 1..].is_empty() { "bare".into() } else { "path".into() }
    } else {
        "bare".into()
    }
}

fn scheme_of(u: &str) -> String {
    if u.starts_with("https://") { "https".into() } else { "http".into() }
}

fn reg_domain_of(u: &str) -> String {
    if let Ok(norm) = pg_url::normalize_url(u) {
        if let Some(rd) = norm.domain_info.registrable_domain {
            return rd;
        }
        return norm.normalized_host;
    }
    u.split_once("://")
        .map(|x| x.1)
        .unwrap_or(u)
        .split('/')
        .next()
        .unwrap_or("")
        .to_lowercase()
}

struct XorShift64(u64);
impl XorShift64 {
    fn next(&mut self) -> u64 {
        let mut x = self.0;
        x ^= x << 13;
        x ^= x >> 7;
        x ^= x << 17;
        self.0 = x;
        x
    }
    fn next_usize(&mut self, bound: usize) -> usize {
        (self.next() % (bound as u64)) as usize
    }
}

fn auc_roc_and_pr(rows: &[EvalRow]) -> (f64, f64) {
    let mut sorted: Vec<(f64, bool)> = rows.iter().map(|r| (r.score, r.is_phish)).collect();
    sorted.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal));
    let total_pos = sorted.iter().filter(|x| x.1).count() as f64;
    let total_neg = sorted.iter().filter(|x| !x.1).count() as f64;
    if total_pos == 0.0 || total_neg == 0.0 {
        return (0.0, 0.0);
    }

    let mut tp = 0.0;
    let mut fp = 0.0;
    let mut prev_fpr = 0.0;
    let mut prev_tpr = 0.0;
    let mut roc_auc = 0.0;
    let mut pr_auc = 0.0;
    let mut prev_rec = 0.0;
    let mut prev_prec = 1.0;

    let mut i = 0;
    while i < sorted.len() {
        let s = sorted[i].0;
        while i < sorted.len() && (sorted[i].0 - s).abs() < 1e-12 {
            if sorted[i].1 { tp += 1.0; } else { fp += 1.0; }
            i += 1;
        }
        let tpr = tp / total_pos;
        let fpr = fp / total_neg;
        let prec = tp / (tp + fp);
        roc_auc += (fpr - prev_fpr) * (tpr + prev_tpr) * 0.5;
        pr_auc += (tpr - prev_rec) * (prec + prev_prec) * 0.5;
        prev_fpr = fpr;
        prev_tpr = tpr;
        prev_rec = tpr;
        prev_prec = prec;
    }
    (roc_auc, pr_auc)
}

fn tpr_at_max_fpr(rows: &[EvalRow], max_fpr: f64) -> (f64, f64, f64) {
    let mut benign_scores: Vec<f64> = rows.iter().filter(|r| !r.is_phish).map(|r| r.score).collect();
    let phish_scores: Vec<f64> = rows.iter().filter(|r| r.is_phish).map(|r| r.score).collect();
    if benign_scores.is_empty() || phish_scores.is_empty() {
        return (0.0, 0.0, 1.0);
    }
    benign_scores.sort_by(|a, b| b.partial_cmp(a).unwrap_or(std::cmp::Ordering::Equal));
    let allowed_fps = ((benign_scores.len() as f64) * max_fpr).floor() as usize;
    let threshold = if allowed_fps == 0 {
        benign_scores[0] + 1e-9
    } else if allowed_fps >= benign_scores.len() {
        0.0
    } else {
        benign_scores[allowed_fps - 1] + 1e-9
    };
    let tp = phish_scores.iter().filter(|&&s| s >= threshold).count();
    let fp = benign_scores.iter().filter(|&&s| s >= threshold).count();
    (
        (tp as f64 / phish_scores.len() as f64) * 100.0,
        (fp as f64 / benign_scores.len() as f64) * 100.0,
        threshold,
    )
}

fn bootstrap_ci<F>(rows: &[EvalRow], n_boot: usize, metric: F) -> (f64, f64)
where
    F: Fn(&[EvalRow]) -> f64,
{
    let mut rng = XorShift64(0x9E37_79B9_7F4A_7C15);
    let mut vals = Vec::with_capacity(n_boot);
    let mut sample = Vec::with_capacity(rows.len());
    for _ in 0..n_boot {
        sample.clear();
        for _ in 0..rows.len() {
            sample.push(rows[rng.next_usize(rows.len())].clone());
        }
        vals.push(metric(&sample));
    }
    vals.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
    let lo = vals[(n_boot as f64 * 0.025) as usize];
    let hi = vals[((n_boot as f64 * 0.975) as usize).min(n_boot - 1)];
    (lo, hi)
}

fn parse_strata_env(var: &str) -> Vec<(String, String)> {
    std::env::var(var)
        .unwrap_or_default()
        .split(',')
        .filter_map(|part| {
            let (k, v) = part.trim().split_once('=')?;
            Some((k.trim().to_string(), v.trim().to_string()))
        })
        .collect()
}

fn scan_rows(scanner: &Scanner<NoModelScoreProvider>, samples: &[Sample]) -> Vec<EvalRow> {
    samples
        .iter()
        .map(|s| {
            if let Ok(res) = scanner.scan_url(&s.url, Some(ScanContext::BrowserClick)) {
                EvalRow {
                    stratum: s.stratum.clone(),
                    shape: s.shape.clone(),
                    url: s.url.clone(),
                    is_phish: s.is_phish,
                    risk_level: res.decision.risk_level,
                    score: res.decision.numeric_score,
                    signals: res
                        .decision
                        .matched_signals
                        .into_iter()
                        .map(|sig| sig.signal_name)
                        .collect(),
                }
            } else {
                EvalRow {
                    stratum: s.stratum.clone(),
                    shape: s.shape.clone(),
                    url: s.url.clone(),
                    is_phish: s.is_phish,
                    risk_level: RiskLevel::Safe,
                    score: 0.0,
                    signals: Vec::new(),
                }
            }
        })
        .collect()
}

fn print_verdict_levels(label: &str, c: &Counts) {
    let p_tot = (c.tp_non_allow + c.fn_non_allow).max(1) as f64;
    let b_tot = (c.fp_non_allow + c.tn_non_allow).max(1) as f64;
    println!("  [{}]", label);
    println!(
        "    NonAllow / PassiveNotice+ (Low+):      TPR={:.2}% ({}/{})  FPR={:.2}% ({}/{})",
        c.tp_non_allow as f64 * 100.0 / p_tot,
        c.tp_non_allow,
        p_tot as usize,
        c.fp_non_allow as f64 * 100.0 / b_tot,
        c.fp_non_allow,
        b_tot as usize
    );
    println!(
        "    WarnWithContinue+ (Medium+):           TPR={:.2}% ({}/{})  FPR={:.2}% ({}/{})",
        c.tp_warn_plus as f64 * 100.0 / p_tot,
        c.tp_warn_plus,
        p_tot as usize,
        c.fp_warn_plus as f64 * 100.0 / b_tot,
        c.fp_warn_plus,
        b_tot as usize
    );
    println!(
        "    BlockWithOverride/NoOverride (High+):  TPR={:.2}% ({}/{})  FPR={:.2}% ({}/{})",
        c.tp_block_only as f64 * 100.0 / p_tot,
        c.tp_block_only,
        p_tot as usize,
        c.fp_block_only as f64 * 100.0 / b_tot,
        c.fp_block_only,
        b_tot as usize
    );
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

fn main() {
    let rules_path = std::env::var("EVAL_RULES_PATH")
        .unwrap_or_else(|_| "rulepacks/samples/base-rules.json".to_string());
    let rules_json = fs::read_to_string(&rules_path).expect("failed to read EVAL_RULES_PATH");
    let ruleset = compile_rules(&rules_json).unwrap();
    let scanner = Scanner::new(
        ScannerConfig::default(),
        PolicyEngine::new(PolicyConfig::default()),
        Some(RuleMatcher::with_ruleset(ruleset)),
        NoModelScoreProvider,
    );

    // Local-only dogfood mode: scan URLs from EVAL_DOGFOOD_FILE offline,
    // print aggregate counts + flagged URLs to stdout only.
    // Never writes URLs to disk unless EVAL_DOGFOOD_WRITE is explicitly set.
    if let Ok(dogfood_path) = std::env::var("EVAL_DOGFOOD_FILE") {
        let content = fs::read_to_string(&dogfood_path).expect("failed to read EVAL_DOGFOOD_FILE");
        let mut total = 0usize;
        let mut safe_n = 0usize;
        let mut low_n = 0usize;
        let mut med_n = 0usize;
        let mut high_n = 0usize;
        let mut crit_n = 0usize;
        let mut flagged_lines: Vec<String> = Vec::new();
        for line in content.lines() {
            let u = line.trim();
            if !(u.starts_with("http://") || u.starts_with("https://")) {
                continue;
            }
            total += 1;
            if let Ok(res) = scanner.scan_url(u, Some(ScanContext::BrowserClick)) {
                match res.decision.risk_level {
                    RiskLevel::Safe => safe_n += 1,
                    RiskLevel::Low => low_n += 1,
                    RiskLevel::Medium => med_n += 1,
                    RiskLevel::High => high_n += 1,
                    RiskLevel::Critical => crit_n += 1,
                }
                if !matches!(res.decision.risk_level, RiskLevel::Safe) {
                    let top_reason = res
                        .decision
                        .reasons
                        .first()
                        .map(|r| r.reason_code.as_str())
                        .unwrap_or("score");
                    let row = format!(
                        "{:?}\t{:?}\t{:.3}\t{}\t{}",
                        res.decision.risk_level,
                        res.decision.action,
                        res.decision.numeric_score,
                        top_reason,
                        u
                    );
                    flagged_lines.push(row);
                }
            }
        }
        println!("=== DOGFOOD LOCAL SCAN (no network, no disk write) ===");
        println!(
            "  Total={total} | Safe={safe_n} | Low={low_n} | Medium={med_n} | High={high_n} | Critical={crit_n}"
        );
        println!("  Flagged (Low+): {}", flagged_lines.len());
        for line in &flagged_lines {
            println!("    {}", line);
        }
        if let Ok(out_path) = std::env::var("EVAL_DOGFOOD_WRITE") {
            if !out_path.trim().is_empty() {
                fs::write(&out_path, flagged_lines.join("\n"))
                    .expect("failed to write EVAL_DOGFOOD_WRITE");
                println!("  Wrote flagged URLs to {}", out_path);
            }
        }
        return;
    }

    // 1. Old 100k set at all verdict levels (if files present)
    if let (Ok(ph_raw), Ok(tr_raw)) = (
        fs::read_to_string("phishing-100k.txt"),
        fs::read_to_string("top-1m.csv"),
    ) {
        let mut old_phish = vec![
            "http://www.amtso.org/check-desktop-phishing-page/".to_string(),
            "http://wicar.org/test/eicar.com".to_string(),
        ];
        for l in ph_raw.lines() {
            let s = l.trim();
            if !s.is_empty() && (s.starts_with("http://") || s.starts_with("https://")) {
                old_phish.push(s.to_string());
                if old_phish.len() == 50_000 { break; }
            }
        }
        let mut old_benign = Vec::new();
        for l in tr_raw.lines().take(50_000) {
            let parts: Vec<&str> = l.split(',').collect();
            if parts.len() == 2 {
                old_benign.push(format!("https://{}", parts[1].trim()));
            }
        }
        let mut old_counts = Counts::default();
        let mut old_domains: HashSet<String> = HashSet::new();
        for u in &old_phish {
            old_domains.insert(reg_domain_of(u));
            let lvl = scanner
                .scan_url(u, Some(ScanContext::BrowserClick))
                .map(|r| r.decision.risk_level)
                .unwrap_or(RiskLevel::Safe);
            old_counts.record(true, lvl);
        }
        for u in &old_benign {
            old_domains.insert(reg_domain_of(u));
            let lvl = scanner
                .scan_url(u, Some(ScanContext::BrowserClick))
                .map(|r| r.decision.risk_level)
                .unwrap_or(RiskLevel::Safe);
            old_counts.record(false, lvl);
        }
        println!("=== ITEM 1: OLD 100k BENCHMARK BY VERDICT LEVEL ===");
        print_verdict_levels("Old 100k (50k http phish + 50k https bare benign)", &old_counts);

        // 2. Fair evaluation strata from env
        let benign_strata = parse_strata_env("EVAL_BENIGN_STRATA");
        let phish_strata = parse_strata_env("EVAL_PHISH_STRATA");
        if benign_strata.is_empty() || phish_strata.is_empty() {
            println!("Set EVAL_BENIGN_STRATA and EVAL_PHISH_STRATA to run fair split.");
            return;
        }

        let dedup_old = std::env::var("EVAL_DEDUP_OLD").map(|v| v == "1").unwrap_or(true);
        let mut all_samples: Vec<Sample> = Vec::new();
        let mut prov_map: BTreeMap<(bool, String), (String, usize, usize)> = BTreeMap::new();

        for (name, path) in benign_strata.iter().map(|(n, p)| (n.clone(), p.clone())) {
            let content = fs::read_to_string(&path).expect("failed reading benign stratum");
            let mut raw_n = 0usize;
            let mut kept_n = 0usize;
            for line in content.lines() {
                let u = line.trim();
                if !(u.starts_with("http://") || u.starts_with("https://")) { continue; }
                raw_n += 1;
                let rd = reg_domain_of(u);
                if dedup_old && old_domains.contains(&rd) { continue; }
                kept_n += 1;
                all_samples.push(Sample {
                    url: u.to_string(),
                    stratum: name.clone(),
                    reg_domain: rd,
                    scheme: scheme_of(u),
                    shape: shape_of(u),
                    is_phish: false,
                });
            }
            prov_map.insert((false, name), (path, raw_n, kept_n));
        }

        let include_openphish = std::env::var("EVAL_INCLUDE_OPENPHISH")
            .map(|v| v == "1")
            .unwrap_or(false);
        if include_openphish {
            eprintln!("WARNING: EVAL_INCLUDE_OPENPHISH=1 is set. OpenPhish terms forbid commercial, detection, and product-development use!");
        }

        for (name, path) in phish_strata.iter().map(|(n, p)| (n.clone(), p.clone())) {
            if !include_openphish
                && (name.eq_ignore_ascii_case("openphish")
                    || path.to_ascii_lowercase().contains("openphish"))
            {
                println!("  [SKIPPED] phish stratum '{}' excluded by default due to OpenPhish non-commercial terms (set EVAL_INCLUDE_OPENPHISH=1 to opt in).", name);
                continue;
            }
            let content = fs::read_to_string(&path).expect("failed reading phish stratum");
            let mut raw_n = 0usize;
            let mut kept_n = 0usize;
            for line in content.lines() {
                let u = line.trim();
                if !(u.starts_with("http://") || u.starts_with("https://")) { continue; }
                raw_n += 1;
                let rd = reg_domain_of(u);
                if dedup_old && old_domains.contains(&rd) { continue; }
                kept_n += 1;
                all_samples.push(Sample {
                    url: u.to_string(),
                    stratum: name.clone(),
                    reg_domain: rd,
                    scheme: scheme_of(u),
                    shape: shape_of(u),
                    is_phish: true,
                });
            }
            prov_map.insert((true, name), (path, raw_n, kept_n));
        }

        println!("\n=== ITEM 4: DEDUP AGAINST OLD 100k REGISTRABLE DOMAINS ===");
        for ((is_p, name), (_path, raw_n, kept_n)) in &prov_map {
            println!(
                "  {} [{}]: raw={} after_dedup={} removed={}",
                if *is_p { "phish" } else { "benign" },
                name,
                raw_n,
                kept_n,
                raw_n - kept_n
            );
        }

        // Fixed-seed dev/test split: assign each registrable_domain atomically, stratified by (is_phish, scheme, shape)
        let mut domain_group: HashMap<String, (bool, String, String)> = HashMap::new();
        for s in &all_samples {
            domain_group
                .entry(s.reg_domain.clone())
                .or_insert_with(|| (s.is_phish, s.scheme.clone(), s.shape.clone()));
        }
        let mut strata_domains: BTreeMap<(bool, String, String), Vec<String>> = BTreeMap::new();
        for (dom, grp) in domain_group {
            strata_domains.entry(grp).or_default().push(dom);
        }
        let mut rng = XorShift64(42);
        let mut is_test_domain: HashSet<String> = HashSet::new();
        for (_grp, mut doms) in strata_domains {
            doms.sort();
            for i in (1..doms.len()).rev() {
                let j = rng.next_usize(i + 1);
                doms.swap(i, j);
            }
            for (i, d) in doms.into_iter().enumerate() {
                if i % 2 == 1 {
                    is_test_domain.insert(d);
                }
            }
        }

        let mut dev_samples = Vec::new();
        let mut test_samples = Vec::new();
        for s in all_samples {
            if is_test_domain.contains(&s.reg_domain) {
                test_samples.push(s);
            } else {
                dev_samples.push(s);
            }
        }

        let dev_rows = scan_rows(&scanner, &dev_samples);
        let test_rows = scan_rows(&scanner, &test_samples);

        let mut test_counts = Counts::default();
        let mut stratum_counts: BTreeMap<(bool, String), Counts> = BTreeMap::new();
        for r in &test_rows {
            test_counts.record(r.is_phish, r.risk_level);
            stratum_counts
                .entry((r.is_phish, r.stratum.clone()))
                .or_default()
                .record(r.is_phish, r.risk_level);
        }

        println!("\n=== ITEM 1 & 2: TEST SPLIT ONLY (n_dev={}, n_test={}) ===", dev_rows.len(), test_rows.len());
        for ((is_p, name), c) in &stratum_counts {
            print_verdict_levels(&format!("TEST {} [{}]", if *is_p { "phish" } else { "benign" }, name), c);
        }

        // 1a: Real-only benign FPR (real_* strata combined) with Wilson 95% CI
        let real_benign: Vec<&EvalRow> = test_rows
            .iter()
            .filter(|r| !r.is_phish && r.stratum.starts_with("real"))
            .collect();
        let rb_n = real_benign.len();
        let rb_low = real_benign.iter().filter(|r| !matches!(r.risk_level, RiskLevel::Safe)).count();
        let rb_med = real_benign.iter().filter(|r| matches!(r.risk_level, RiskLevel::Medium | RiskLevel::High | RiskLevel::Critical)).count();
        let rb_blk = real_benign.iter().filter(|r| matches!(r.risk_level, RiskLevel::High | RiskLevel::Critical)).count();
        let (r1, r1l, r1h) = wilson_ci(rb_low, rb_n);
        let (r2, r2l, r2h) = wilson_ci(rb_med, rb_n);
        let (r3, r3l, r3h) = wilson_ci(rb_blk, rb_n);
        println!("  [TEST benign REAL-ONLY combined (n={})]", rb_n);
        println!("    Low+:       FPR={:.2}% [{:.2}%, {:.2}%] ({}/{})", r1, r1l, r1h, rb_low, rb_n);
        println!("    Medium+:    FPR={:.2}% [{:.2}%, {:.2}%] ({}/{})", r2, r2l, r2h, rb_med, rb_n);
        println!("    BlockOnly:  FPR={:.2}% [{:.2}%, {:.2}%] ({}/{})", r3, r3l, r3h, rb_blk, rb_n);

        // User-facing outcome table (false interruptions per 1,000 benign links with Wilson 95% CIs)
        println!("  -- USER-FACING OUTCOME TABLE (TEST, interruptions per 1,000 benign links) --");
        println!("     Default blockThreshold=High interrupts on BlockOnly; blockThreshold=Medium interrupts on Warn+");
        let mut benign_strata_rows: Vec<(String, usize, usize, usize, usize)> = vec![
            ("REAL-ONLY".to_string(), rb_n, rb_low, rb_med, rb_blk),
        ];
        for ((is_p, name), c) in &stratum_counts {
            if !*is_p {
                let tot = c.fp_non_allow + c.tn_non_allow;
                benign_strata_rows.push((name.clone(), tot, c.fp_non_allow, c.fp_warn_plus, c.fp_block_only));
            }
        }
        for (name, n, lo, md, bk) in benign_strata_rows {
            let (p1, p1l, p1h) = wilson_ci(lo, n);
            let (p2, p2l, p2h) = wilson_ci(md, n);
            let (p3, p3l, p3h) = wilson_ci(bk, n);
            println!(
                "    {:10} (n={:4}): PassiveNotice+={:5.2}/1k [{:.2}, {:.2}] | Warn+(Medium+)={:5.2}/1k [{:.2}, {:.2}] | BlockOnly(High+)={:5.2}/1k [{:.2}, {:.2}]",
                name, n, p1 * 10.0, p1l * 10.0, p1h * 10.0, p2 * 10.0, p2l * 10.0, p2h * 10.0, p3 * 10.0, p3l * 10.0, p3h * 10.0
            );
        }

        // 1b: Pairwise (benign_stratum x phish_stratum) and full mix WITHOUT sso
        let b_names: Vec<String> = stratum_counts.keys().filter(|(p, _)| !*p).map(|(_, n)| n.clone()).collect();
        let p_names: Vec<String> = stratum_counts.keys().filter(|(p, _)| *p).map(|(_, n)| n.clone()).collect();
        println!("  -- Pairwise (Benign x Phishing) AUC & TPR@FPR (TEST) --");
        for bn in &b_names {
            for pn in &p_names {
                let pair: Vec<EvalRow> = test_rows
                    .iter()
                    .filter(|r| (!r.is_phish && &r.stratum == bn) || (r.is_phish && &r.stratum == pn))
                    .cloned()
                    .collect();
                let (ra, pa) = auc_roc_and_pr(&pair);
                let (t01, _, _) = tpr_at_max_fpr(&pair, 0.001);
                let (t10, _, _) = tpr_at_max_fpr(&pair, 0.01);
                println!("    {:10} x {:10}: ROC_AUC={:.4} PR_AUC={:.4} TPR@0.1%={:.2}% TPR@1%={:.2}%", bn, pn, ra, pa, t01, t10);
            }
        }
        let no_sso: Vec<EvalRow> = test_rows.iter().filter(|r| r.is_phish || r.stratum != "sso").cloned().collect();
        let (ns_ra, ns_pa) = auc_roc_and_pr(&no_sso);
        let (ns_t01, _, _) = tpr_at_max_fpr(&no_sso, 0.001);
        let (ns_t10, _, _) = tpr_at_max_fpr(&no_sso, 0.01);
        println!("  [TEST Full Mix WITHOUT sso]: ROC_AUC={:.4} PR_AUC={:.4} TPR@0.1%={:.2}% TPR@1%={:.2}%", ns_ra, ns_pa, ns_t01, ns_t10);

        // 1c: PhishTank recall by first-seen (submission_time) age: <=1d, <=7d, <=30d, older
        if let Ok(pt_csv) = fs::read_to_string("target/phishtank_online.csv") {
            let parse_ymd_days = |ts: &str| -> Option<i64> {
                let d = ts.get(0..10)?;
                let mut parts = d.split('-');
                let y: i64 = parts.next()?.parse().ok()?;
                let m: i64 = parts.next()?.parse().ok()?;
                let day: i64 = parts.next()?.parse().ok()?;
                // Howard Hinnant civil-from-days / days-from-civil
                let y_adj = y - if m <= 2 { 1 } else { 0 };
                let era = if y_adj >= 0 { y_adj } else { y_adj - 399 } / 400;
                let yoe = y_adj - era * 400;
                let m_adj = m + if m > 2 { -3 } else { 9 };
                let doy = (153 * m_adj + 2) / 5 + day - 1;
                let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
                Some(era * 146097 + doe - 719468)
            };

            let mut url_day: HashMap<String, i64> = HashMap::new();
            let mut max_day: i64 = i64::MIN;
            for line in pt_csv.lines().skip(1) {
                let cols: Vec<&str> = line.split(',').collect();
                if cols.len() >= 4 {
                    let u = cols[1].trim_matches('"');
                    let st = cols[3].trim_matches('"');
                    if let Some(d) = parse_ymd_days(st) {
                        if d > max_day {
                            max_day = d;
                        }
                        url_day.insert(u.to_string(), d);
                    }
                }
            }
            let mut le_1d = (0usize, 0usize);
            let mut le_7d = (0usize, 0usize);
            let mut le_30d = (0usize, 0usize);
            let mut older = (0usize, 0usize);
            for r in test_rows.iter().filter(|r| r.is_phish && r.stratum == "phishtank") {
                let is_blk = matches!(r.risk_level, RiskLevel::High | RiskLevel::Critical);
                let age = url_day.get(&r.url).map(|&d| (max_day - d).max(0)).unwrap_or(999);
                if age <= 1 {
                    le_1d.1 += 1;
                    if is_blk { le_1d.0 += 1; }
                }
                if age <= 7 {
                    le_7d.1 += 1;
                    if is_blk { le_7d.0 += 1; }
                }
                if age <= 30 {
                    le_30d.1 += 1;
                    if is_blk { le_30d.0 += 1; }
                } else {
                    older.1 += 1;
                    if is_blk { older.0 += 1; }
                }
            }
            println!("  -- PhishTank TEST BlockOnly Recall by First-Seen Age (cumulative <=1d/<=7d/<=30d vs older) --");
            for (lbl, (tp, tot)) in [
                ("<=1d", le_1d),
                ("<=7d", le_7d),
                ("<=30d (fresh)", le_30d),
                (">30d (older)", older),
            ] {
                println!(
                    "    {:15}: {:.2}% ({}/{})",
                    lbl,
                    tp as f64 * 100.0 / tot.max(1) as f64,
                    tp,
                    tot
                );
            }
        }

        let (roc_auc, pr_auc) = auc_roc_and_pr(&test_rows);
        println!("  ROC AUC = {:.4} | PR AUC = {:.4}", roc_auc, pr_auc);
        for &target_fpr in &[0.0001, 0.001, 0.005, 0.01] {
            let (tpr_v, act_fpr, thr) = tpr_at_max_fpr(&test_rows, target_fpr);
            println!(
                "  TPR at FPR <= {:.2}%: TPR={:.2}% (actual FPR={:.3}%, score>={:.4})",
                target_fpr * 100.0, tpr_v, act_fpr, thr
            );
        }

        let (b_tpr_lo, b_tpr_hi) = bootstrap_ci(&test_rows, 300, |rs| {
            let pos = rs.iter().filter(|r| r.is_phish).count().max(1) as f64;
            let tp = rs.iter().filter(|r| r.is_phish && matches!(r.risk_level, RiskLevel::High | RiskLevel::Critical)).count() as f64;
            tp * 100.0 / pos
        });
        let (b_fpr_lo, b_fpr_hi) = bootstrap_ci(&test_rows, 300, |rs| {
            let neg = rs.iter().filter(|r| !r.is_phish).count().max(1) as f64;
            let fp = rs.iter().filter(|r| !r.is_phish && matches!(r.risk_level, RiskLevel::High | RiskLevel::Critical)).count() as f64;
            fp * 100.0 / neg
        });
        let (roc_lo, roc_hi) = bootstrap_ci(&test_rows, 200, |rs| auc_roc_and_pr(rs).0);
        println!(
            "  Bootstrap 95% CIs (TEST): BlockOnly TPR=[{:.2}%, {:.2}%] | BlockOnly FPR=[{:.2}%, {:.2}%] | ROC_AUC=[{:.4}, {:.4}]",
            b_tpr_lo, b_tpr_hi, b_fpr_lo, b_fpr_hi, roc_lo, roc_hi
        );

        // 5. DEV-only FP diagnosis
        println!("\n=== ITEM 5: DEV-ONLY FP DIAGNOSIS (n_dev={}) ===", dev_rows.len());
        let dev_benign_n = dev_rows.iter().filter(|r| !r.is_phish).count().max(1) as f64;
        let dev_phish_n = dev_rows.iter().filter(|r| r.is_phish).count().max(1) as f64;
        let dev_fps_warn: Vec<&EvalRow> = dev_rows
            .iter()
            .filter(|r| !r.is_phish && matches!(r.risk_level, RiskLevel::Medium | RiskLevel::High | RiskLevel::Critical))
            .collect();
        let dev_tps_warn: Vec<&EvalRow> = dev_rows
            .iter()
            .filter(|r| r.is_phish && matches!(r.risk_level, RiskLevel::Medium | RiskLevel::High | RiskLevel::Critical))
            .collect();
        let dev_fps_block: Vec<&EvalRow> = dev_rows
            .iter()
            .filter(|r| !r.is_phish && matches!(r.risk_level, RiskLevel::High | RiskLevel::Critical))
            .collect();
        println!(
            "  DEV FPs: Warn+={} ({:.2}%), BlockOnly={} ({:.2}%)",
            dev_fps_warn.len(),
            dev_fps_warn.len() as f64 * 100.0 / dev_benign_n,
            dev_fps_block.len(),
            dev_fps_block.len() as f64 * 100.0 / dev_benign_n
        );

        let mut sig_tp: HashMap<String, usize> = HashMap::new();
        let mut sig_fp: HashMap<String, usize> = HashMap::new();
        let mut all_sigs: HashSet<String> = HashSet::new();
        for r in &dev_tps_warn {
            for s in &r.signals {
                *sig_tp.entry(s.clone()).or_default() += 1;
                all_sigs.insert(s.clone());
            }
        }
        for r in &dev_fps_warn {
            for s in &r.signals {
                *sig_fp.entry(s.clone()).or_default() += 1;
                all_sigs.insert(s.clone());
            }
        }
        let mut sig_rows: Vec<(String, usize, usize, f64)> = all_sigs
            .into_iter()
            .map(|s| {
                let fp_c = *sig_fp.get(&s).unwrap_or(&0);
                let tp_c = *sig_tp.get(&s).unwrap_or(&0);
                let fp_rate = fp_c as f64 / dev_benign_n;
                let tp_rate = tp_c as f64 / dev_phish_n;
                let lift = if tp_rate > 0.0 { fp_rate / tp_rate } else { f64::INFINITY };
                (s, tp_c, fp_c, lift)
            })
            .collect();
        sig_rows.sort_by(|a, b| b.2.cmp(&a.2));
        println!("  -- DEV Signal Counts on Warn+ (TP vs FP, FP/TP rate lift) --");
        for (s, tp_c, fp_c, lift) in sig_rows.iter().take(20) {
            println!("    {:36} TP={:5} FP={:5} fp_to_tp_lift={:.2}", s, tp_c, fp_c, lift);
        }

        let mut shape_clusters: BTreeMap<(String, String), usize> = BTreeMap::new();
        for r in &dev_fps_warn {
            let mut sigs = r.signals.clone();
            sigs.sort();
            *shape_clusters.entry((r.shape.clone(), sigs.join("+"))).or_default() += 1;
        }
        let mut cl_vec: Vec<_> = shape_clusters.into_iter().collect();
        cl_vec.sort_by(|a, b| b.1.cmp(&a.1));
        println!("  -- DEV Top 15 FP Clusters (shape | signals) --");
        for ((shp, sigs), cnt) in cl_vec.into_iter().take(15) {
            println!("    {:4} ({:5}) | {}", cnt, shp, sigs);
        }

        // DEV rule-by-rule precision (Item 4)
        let diag_matcher = RuleMatcher::with_ruleset(compile_rules(&rules_json).unwrap());
        let mut rule_tp: HashMap<String, usize> = HashMap::new();
        let mut rule_fp: HashMap<String, usize> = HashMap::new();
        let mut all_rule_ids: HashSet<String> = HashSet::new();
        for s in &dev_samples {
            if let Ok(norm) = pg_url::normalize_url(&s.url) {
                let feats = pg_features::extract_features(&norm, Some(ScanContext::BrowserClick));
                if let Ok(matches) = diag_matcher.match_url(&norm, &feats) {
                    let mut seen_r: HashSet<String> = HashSet::new();
                    for m in matches {
                        let key = format!("{} | {}", m.rule_name, m.description);
                        if seen_r.insert(key.clone()) {
                            all_rule_ids.insert(key.clone());
                            if s.is_phish {
                                *rule_tp.entry(key).or_default() += 1;
                            } else {
                                *rule_fp.entry(key).or_default() += 1;
                            }
                        }
                    }
                }
            }
        }
        let mut r_rows: Vec<(String, usize, usize, f64)> = all_rule_ids
            .into_iter()
            .map(|id| {
                let tp = *rule_tp.get(&id).unwrap_or(&0);
                let fp = *rule_fp.get(&id).unwrap_or(&0);
                let prec = if tp + fp > 0 { tp as f64 * 100.0 / (tp + fp) as f64 } else { 0.0 };
                (id, tp, fp, prec)
            })
            .collect();
        r_rows.sort_by(|a, b| (b.2 + b.1).cmp(&(a.2 + a.1)));
        println!("  -- DEV Rule-by-Rule TP vs FP (raw_tp_share is class-balance dependent; not population precision) --");
        for (id, tp, fp, prec) in r_rows {
            println!("    {:36} TP={:4} FP={:4} raw_tp_share={:6.2}%", id, tp, fp, prec);
        }

        // Write provenance JSON
        let prov_out = std::env::var("EVAL_PROVENANCE_OUT").unwrap_or_else(|_| "target/eval_provenance.json".into());
        let mut entries = Vec::new();
        for ((is_p, name), (path, raw_n, kept_n)) in prov_map {
            let dev_c = dev_samples.iter().filter(|s| s.is_phish == is_p && s.stratum == name).count();
            let test_c = test_samples.iter().filter(|s| s.is_phish == is_p && s.stratum == name).count();
            entries.push(ProvenanceEntry {
                stratum: name,
                role: if is_p { "phishing".into() } else { "benign".into() },
                path,
                source: "env-provided".into(),
                fetch_date: "2026-12-07".into(),
                license: "see-report".into(),
                raw_count: raw_n,
                after_dedup_count: kept_n,
                dev_count: dev_c,
                test_count: test_c,
            });
        }
        fs::write(&prov_out, serde_json::to_string_pretty(&entries).unwrap()).unwrap();
        println!("\nProvenance written to {}", prov_out);

        if std::env::var("EVAL_ASSERT_GATES").ok().as_deref() == Some("1") {
            let pct = |num: usize, den: usize| -> f64 {
                if den == 0 { 0.0 } else { (num as f64) * 100.0 / (den as f64) }
            };
            let real_blk_fpr = pct(rb_blk, rb_n);
            assert!(
                real_blk_fpr <= 0.45,
                "Stratified TEST real-only BlockOnly FPR regressed: {:.2}% > 0.45%",
                real_blk_fpr
            );
            if let Some(c) = stratum_counts.get(&(false, "sso".to_string())) {
                let f = pct(c.fp_block_only, c.fp_block_only + c.tn_block_only);
                assert!(f <= 1.00, "TEST sso BlockOnly FPR regressed: {:.2}% > 1.00%", f);
            }
            if let Some(c) = stratum_counts.get(&(false, "templated".to_string())) {
                let f = pct(c.fp_block_only, c.fp_block_only + c.tn_block_only);
                assert!(f <= 0.50, "TEST templated BlockOnly FPR regressed: {:.2}% > 0.50%", f);
            }
            if let Some(c) = stratum_counts.get(&(true, "phishtank".to_string())) {
                let t = pct(c.tp_block_only, c.tp_block_only + c.fn_block_only);
                assert!(t >= 1.00, "TEST phishtank BlockOnly TPR regressed: {:.2}% < 1.00%", t);
            }
            println!("[OK] All stratified TEST regression gates passed.");
        }
    }
}
