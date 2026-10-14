use pg_core::context::ScanContext;
use pg_core::models::ScannerConfig;
use pg_core::Scanner;
use pg_model::NoModelScoreProvider;
use pg_policy::{PolicyConfig, PolicyEngine, RiskLevel};
use pg_rules::compiler::compile_rules;
use pg_rules::matcher::RuleMatcher;
use std::collections::HashMap;
use std::fs;
use std::time::Instant;

#[test]
#[ignore]
fn run_fp_fn_diagnosis() {
    let rulepack_path = concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../apps/browser-extension/assets/packs/sample-rules.json"
    );
    let base_rulepack_path = concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../rulepacks/samples/base-rules.json"
    );

    for (pack_name, rpath) in [
        ("extension-sample-rules.json", rulepack_path),
        ("base-rules.json", base_rulepack_path),
    ] {
        println!("\n=======================================================");
        println!("DIAGNOSING PACK: {}", pack_name);
        println!("=======================================================");
        let rules_json = fs::read_to_string(rpath).expect("read rulepack");
        let ruleset = compile_rules(&rules_json).expect("compile rules");
        let matcher = RuleMatcher::with_ruleset(ruleset);
        let scanner = Scanner::new(
            ScannerConfig::default(),
            PolicyEngine::new(PolicyConfig::default()),
            Some(matcher),
            NoModelScoreProvider,
        );

        let real_world_benign = [
            "https://uditpandya07.github.io/",
            "https://uditpandya07.github.io/support",
            "https://uditpandya07.github.io/projects/auth-app",
            "https://my-awesome-portfolio.vercel.app/",
            "https://docs-app.vercel.app/support",
            "https://react-router.github.io/en/main",
            "https://vitejs.dev/guide/",
            "https://apps.example.com/",
            "https://team.company.com/",
            "https://stack.company.com/",
            "https://blog.maple.com/",
            "https://accounts.google.com/signin",
            "https://github.com/login",
            "https://www.paypal.com/signin",
            "https://apply.university.edu/",
            "https://metadata-docs.netlify.app/",
            "https://my-cool-app.pages.dev/update",
            "https://docs.python.org/3/library/urllib.html",
            "https://stackoverflow.com/questions/12345/login-issue",
            "https://en.wikipedia.org/wiki/PayPal",
        ];

        println!("\n--- Real-World Benign Spot Check ---");
        for url in &real_world_benign {
            if let Ok(res) = scanner.scan_url(url, Some(ScanContext::BrowserClick)) {
                if res.decision.risk_level >= RiskLevel::Medium {
                    let sigs: Vec<String> = res
                        .decision
                        .matched_signals
                        .iter()
                        .map(|s| format!("{}({:.2})", s.signal_name, s.confidence))
                        .collect();
                    println!(
                        "  [FP!] {} -> {:?} ({:.2}) signals={:?}",
                        url, res.decision.risk_level, res.decision.numeric_score, sigs
                    );
                } else {
                    println!(
                        "  [OK ] {} -> {:?} ({:.2})",
                        url, res.decision.risk_level, res.decision.numeric_score
                    );
                }
            }
        }

        // Check top-1m.csv FPs
        let top1m_path = concat!(env!("CARGO_MANIFEST_DIR"), "/../../top-1m.csv");
        if let Ok(content) = fs::read_to_string(top1m_path) {
            let mut fp_reasons: HashMap<String, usize> = HashMap::new();
            let mut fp_examples: Vec<String> = Vec::new();
            let mut total = 0;
            let mut fp = 0;
            let t0 = Instant::now();
            for line in content.lines().take(5000) {
                if let Some((_, dom)) = line.split_once(',') {
                    let url = format!("https://{}", dom.trim());
                    total += 1;
                    if let Ok(res) = scanner.scan_url(&url, Some(ScanContext::BrowserClick)) {
                        if res.decision.risk_level >= RiskLevel::Medium {
                            fp += 1;
                            for s in &res.decision.matched_signals {
                                *fp_reasons.entry(s.signal_name.clone()).or_insert(0) += 1;
                            }
                            if fp_examples.len() < 25 {
                                let sigs: Vec<String> = res
                                    .decision
                                    .matched_signals
                                    .iter()
                                    .map(|s| s.signal_name.clone())
                                    .collect();
                                fp_examples.push(format!("{} -> {:?} ({:.2}) {:?}", url, res.decision.risk_level, res.decision.numeric_score, sigs));
                            }
                        }
                    }
                }
            }
            println!("\n--- Top-1M Benign (5k sample, {:?}) ---", t0.elapsed());
            println!("  FP: {} / {} ({:.2}%)", fp, total, (fp as f64 / total as f64) * 100.0);
            let mut sorted_reasons: Vec<_> = fp_reasons.into_iter().collect();
            sorted_reasons.sort_by(|a, b| b.1.cmp(&a.1));
            println!("  Top FP signals: {:?}", &sorted_reasons[..sorted_reasons.len().min(10)]);
            for ex in fp_examples {
                println!("    {}", ex);
            }
        }

        // Check OpenPhish live FNs
        let op_path = concat!(env!("CARGO_MANIFEST_DIR"), "/../../scratch/live_feeds/openphish_live.txt");
        if let Ok(content) = fs::read_to_string(op_path) {
            let mut total = 0;
            let mut tp = 0;
            let mut fn_examples: Vec<String> = Vec::new();
            let t0 = Instant::now();
            for url in content.lines().map(|l| l.trim()).filter(|l| !l.is_empty()) {
                total += 1;
                if let Ok(res) = scanner.scan_url(url, Some(ScanContext::BrowserClick)) {
                    if res.decision.risk_level >= RiskLevel::Medium {
                        tp += 1;
                    } else if fn_examples.len() < 30 {
                        fn_examples.push(format!("{} -> {:?} ({:.2})", url, res.decision.risk_level, res.decision.numeric_score));
                    }
                }
            }
            println!("\n--- OpenPhish Live ({} URLs, {:?}) ---", total, t0.elapsed());
            println!("  TP: {} / {} ({:.2}%)", tp, total, (tp as f64 / total as f64) * 100.0);
            println!("  Sample FN URLs:");
            for ex in fn_examples {
                println!("    {}", ex);
            }
        }

        // Check Phishing-100k FNs (2k sample)
        let p100k_path = concat!(env!("CARGO_MANIFEST_DIR"), "/../../phishing-100k.txt");
        if let Ok(content) = fs::read_to_string(p100k_path) {
            let mut total = 0;
            let mut tp = 0;
            let mut fn_examples: Vec<String> = Vec::new();
            let t0 = Instant::now();
            for url in content.lines().map(|l| l.trim()).filter(|l| l.starts_with("http")).take(2000) {
                total += 1;
                if let Ok(res) = scanner.scan_url(url, Some(ScanContext::BrowserClick)) {
                    if res.decision.risk_level >= RiskLevel::Medium {
                        tp += 1;
                    } else if fn_examples.len() < 25 {
                        fn_examples.push(format!("{} -> {:?} ({:.2})", url, res.decision.risk_level, res.decision.numeric_score));
                    }
                }
            }
            println!("\n--- Phishing-100k (2k sample, {:?}) ---", t0.elapsed());
            println!("  TP: {} / {} ({:.2}%)", tp, total, (tp as f64 / total as f64) * 100.0);
            println!("  Sample FN URLs:");
            for ex in fn_examples {
                println!("    {}", ex);
            }
        }
    }
}
