use pg_core::context::ScanContext;
use pg_core::models::ScannerConfig;
use pg_core::Scanner;
use pg_model::NoModelScoreProvider;
use pg_policy::{PolicyConfig, PolicyEngine, RiskLevel};
use pg_rules::compiler::compile_rules;
use pg_rules::matcher::RuleMatcher;
use std::fs;
use std::time::Instant;

#[test]
fn test_live_global_datasets_evaluation() {
    println!("\n=======================================================");
    println!("   PHISHTRA LIVE GLOBAL THREAT BENCHMARK (LIVE FEEDS)  ");
    println!("=======================================================");

    // 1. Load Heuristic Rules
    let rulepack_path = concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../rulepacks/samples/base-rules.json"
    );
    let rules_json = fs::read_to_string(rulepack_path).expect("Failed to read base-rules.json");
    let ruleset = compile_rules(&rules_json).expect("Failed to compile rules");
    let rule_matcher = RuleMatcher::with_ruleset(ruleset);

    // 2. Initialize Scanner
    let config = ScannerConfig::default();
    let policy = PolicyEngine::new(PolicyConfig::default());
    let scanner = Scanner::new(config, policy, Some(rule_matcher), NoModelScoreProvider);
    let context = ScanContext::BrowserClick;

    // Helper evaluation lambda
    let evaluate = |name: &str, urls: &[String], expect_malicious: bool| -> (usize, usize, usize, f64) {
        let mut caught = 0;
        let mut allowed = 0;
        let start = Instant::now();

        for url in urls {
            if let Ok(result) = scanner.scan_url(url, Some(context.clone())) {
                let is_flagged = result.decision.risk_level == RiskLevel::Medium
                    || result.decision.risk_level == RiskLevel::High
                    || result.decision.risk_level == RiskLevel::Critical;
                if is_flagged {
                    caught += 1;
                } else {
                    allowed += 1;
                }
            } else {
                allowed += 1;
            }
        }
        let duration = start.elapsed();
        let total = urls.len();
        let rate = if total > 0 { (caught as f64 / total as f64) * 100.0 } else { 0.0 };

        println!("-------------------------------------------------------");
        println!("FEED: {}", name);
        println!("  Total URLs Evaluated   : {}", total);
        println!("  Evaluation Duration    : {:.2?}", duration);
        if expect_malicious {
            println!("  Correctly Caught (TP)  : {}", caught);
            println!("  Missed Threats   (FN)  : {}", allowed);
            println!("  Catch Rate       (TPR) : {:.2}%", rate);
            println!("  Miss Rate        (FNR) : {:.2}%", 100.0 - rate);
        } else {
            println!("  Correctly Allowed (TN) : {}", allowed);
            println!("  False Alarms      (FP) : {}", caught);
            println!("  Specificity       (TNR): {:.2}%", 100.0 - rate);
            println!("  False Positive    (FPR): {:.2}%", rate);
        }
        (total, caught, allowed, rate)
    };

    // 3. AMTSO Standard Test Suite
    let amtso_urls = vec![
        "http://www.amtso.org/check-desktop-phishing-page/".to_string(),
        "https://check-desktop-phishing.amtso.org/".to_string(),
        "http://wicar.org/test/eicar.com".to_string(),
        "http://wicar.org/test/malware.exe".to_string(),
    ];
    let (amtso_tot, amtso_caught, _, amtso_tpr) = evaluate("1. AMTSO Official Industry Benchmark", &amtso_urls, true);

    // 4. Live OpenPhish Zero-Day Feed
    let openphish_path = concat!(env!("CARGO_MANIFEST_DIR"), "/../../scratch/live_feeds/openphish_live.txt");
    let mut openphish_urls = Vec::new();
    if let Ok(content) = fs::read_to_string(openphish_path) {
        openphish_urls = content.lines().map(|s| s.trim().to_string()).filter(|s| !s.is_empty()).collect();
    }
    let (op_tot, op_caught, _, op_tpr) = evaluate("2. OpenPhish Live Zero-Day Feed (Freshly Captured)", &openphish_urls, true);

    // 5. Live Phishing.Database (10,000 active threats)
    let pdb_path = concat!(env!("CARGO_MANIFEST_DIR"), "/../../scratch/live_feeds/phishing_db_live.txt");
    let mut pdb_urls = Vec::new();
    if let Ok(content) = fs::read_to_string(pdb_path) {
        pdb_urls = content.lines().take(10_000).map(|s| s.trim().to_string()).filter(|s| !s.is_empty()).collect();
    }
    let (pdb_tot, pdb_caught, _, pdb_tpr) = evaluate("3. Phishing.Database Active Global Threats (10k Sample)", &pdb_urls, true);

    // 6. Fresh Tranco Top 1M Benign Feed (10,000 fresh global domains)
    let tranco_path = concat!(env!("CARGO_MANIFEST_DIR"), "/../../scratch/live_feeds/tranco_live.txt");
    let mut tranco_urls = Vec::new();
    if let Ok(content) = fs::read_to_string(tranco_path) {
        tranco_urls = content.lines().take(10_000).map(|s| s.trim().to_string()).filter(|s| !s.is_empty()).collect();
    }
    let (tranco_tot, tranco_fp, tranco_tn, tranco_fpr) = evaluate("4. Tranco Top 1M Live Benign Feed (10k Sample)", &tranco_urls, false);

    // Summary Overall
    let total_malicious = amtso_tot + op_tot + pdb_tot;
    let total_caught_malicious = amtso_caught + op_caught + pdb_caught;
    let overall_tpr = (total_caught_malicious as f64 / total_malicious as f64) * 100.0;
    let overall_fnr = 100.0 - overall_tpr;

    let overall_tn = tranco_tn as f64;
    let overall_fp = tranco_fp as f64;
    let overall_fpr = tranco_fpr;

    let total_all = (total_malicious + tranco_tot) as f64;
    let correct_all = (total_caught_malicious + tranco_tn) as f64;
    let overall_accuracy = (correct_all / total_all) * 100.0;
    let precision = (total_caught_malicious as f64 / (total_caught_malicious + tranco_fp) as f64) * 100.0;
    let f1 = 2.0 * (precision * overall_tpr) / (precision + overall_tpr);

    println!("\n=======================================================");
    println!("             OVERALL LIVE BENCHMARK METRICS            ");
    println!("=======================================================");
    println!(" Total Live URLs Scanned   : {}", total_all);
    println!(" Total Ground-Truth Threats: {}", total_malicious);
    println!(" Total Ground-Truth Benign : {}", tranco_tot);
    println!("-------------------------------------------------------");
    println!(" Overall Accuracy          : {:.2}%", overall_accuracy);
    println!(" Overall Precision         : {:.2}%", precision);
    println!(" Overall Catch Rate (TPR)  : {:.2}%", overall_tpr);
    println!(" Overall Miss Rate  (FNR)  : {:.2}%", overall_fnr);
    println!(" Overall False Alarm (FPR) : {:.2}%", overall_fpr);
    println!(" Overall F1 Score          : {:.2}%", f1);
    println!("=======================================================\n");

    let live_report = serde_json::json!({
        "timestamp": "2026-11-24",
        "total_urls_scanned": total_all,
        "datasets": {
            "amtso": { "total": amtso_tot, "tpr": amtso_tpr },
            "openphish_live": { "total": op_tot, "tpr": op_tpr },
            "phishing_db_live": { "total": pdb_tot, "tpr": pdb_tpr },
            "tranco_live_benign": { "total": tranco_tot, "fpr": tranco_fpr }
        },
        "overall": {
            "accuracy": overall_accuracy,
            "precision": precision,
            "true_positive_rate": overall_tpr,
            "false_negative_rate": overall_fnr,
            "false_positive_rate": overall_fpr,
            "f1_score": f1
        }
    });

    let report_path = concat!(env!("CARGO_MANIFEST_DIR"), "/../../live_accuracy_report.json");
    fs::write(report_path, serde_json::to_string_pretty(&live_report).unwrap()).expect("Failed to write live_accuracy_report.json");
    println!("Structured live benchmark report saved to live_accuracy_report.json");
}
