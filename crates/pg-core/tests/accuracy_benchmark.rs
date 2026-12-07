use pg_core::context::ScanContext;
use pg_core::models::ScannerConfig;
use pg_core::Scanner;
use pg_model::NoModelScoreProvider;
use pg_policy::{PolicyConfig, PolicyEngine, RiskLevel};
use pg_rules::compiler::compile_rules;
use pg_rules::matcher::RuleMatcher;
use std::fs;
use std::io::{BufWriter, Write};
use std::time::Instant;

#[test]
fn test_accuracy_and_false_positive_negative_rates() {
    println!("\n=======================================================");
    println!("     PHISHTRA DETECTION ENGINE BENCHMARK SUITE");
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

    // 3. Load Datasets
    let phishing_path = concat!(env!("CARGO_MANIFEST_DIR"), "/../../phishing-100k.txt");
    let top1m_path = concat!(env!("CARGO_MANIFEST_DIR"), "/../../top-1m.csv");

    let sample_size = 50000;

    println!("[*] Loading Ground Truth Phishing URLs (PhishTank/OpenPhish/AMTSO)...");
    let mut phishing_urls: Vec<String> = Vec::new();
    // Include AMTSO test URLs
    phishing_urls.push("http://www.amtso.org/check-desktop-phishing-page/".to_string());
    phishing_urls.push("http://wicar.org/test/eicar.com".to_string());

    if let Ok(content) = fs::read_to_string(phishing_path) {
        let loaded: Vec<String> = content
            .lines()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty() && (s.starts_with("http://") || s.starts_with("https://")))
            .take(sample_size - 2)
            .collect();
        phishing_urls.extend(loaded);
    }
    println!("  -> Loaded {} Phishing URLs", phishing_urls.len());

    println!("[*] Loading Ground Truth Benign URLs (Tranco/Alexa Top 1M)...");
    let mut benign_urls: Vec<String> = Vec::new();
    if let Ok(content) = fs::read_to_string(top1m_path) {
        let loaded: Vec<String> = content
            .lines()
            .take(sample_size)
            .filter_map(|line| {
                let parts: Vec<&str> = line.split(',').collect();
                if parts.len() == 2 {
                    Some(format!("https://{}", parts[1].trim()))
                } else {
                    None
                }
            })
            .collect();
        benign_urls.extend(loaded);
    }
    println!("  -> Loaded {} Benign URLs\n", benign_urls.len());

    let shard_spec: Option<(usize, usize)> = std::env::var("ACCURACY_SHARD")
        .ok()
        .filter(|s| !s.trim().is_empty())
        .map(|s| {
            let parts: Vec<&str> = s.trim().split('/').collect();
            assert_eq!(parts.len(), 2, "ACCURACY_SHARD must be i/N");
            let idx: usize = parts[0].parse().expect("invalid shard index");
            let total: usize = parts[1].parse().expect("invalid shard total");
            assert!(total >= 1 && idx < total, "ACCURACY_SHARD out of range");
            (idx, total)
        });

    let (phishing_urls, benign_urls) = if let Some((shard_idx, shard_total)) = shard_spec {
        println!("[*] Sharding enabled: {}/{}", shard_idx, shard_total);
        let p: Vec<String> = phishing_urls
            .into_iter()
            .enumerate()
            .filter(|(i, _)| i % shard_total == shard_idx)
            .map(|(_, u)| u)
            .collect();
        let b: Vec<String> = benign_urls
            .into_iter()
            .enumerate()
            .filter(|(i, _)| i % shard_total == shard_idx)
            .map(|(_, u)| u)
            .collect();
        (p, b)
    } else {
        (phishing_urls, benign_urls)
    };

    // 4. Benchmark Phishing Dataset (Ground Truth = MALICIOUS)
    println!("[*] Evaluating Phishing URLs...");
    let dump_path = std::env::var("ACCURACY_DUMP_CSV").ok().filter(|s| !s.trim().is_empty());
    let mut dump_writer = dump_path.as_ref().map(|p| {
        let file = fs::File::create(p).expect("Failed to create ACCURACY_DUMP_CSV file");
        let mut w = BufWriter::new(file);
        writeln!(w, "ground_truth,url,verdict,risk_level,numeric_score").unwrap();
        w
    });

    let csv_escape = |s: &str| -> String {
        if s.contains(',') || s.contains('"') || s.contains('\n') || s.contains('\r') {
            format!("\"{}\"", s.replace('"', "\"\""))
        } else {
            s.to_string()
        }
    };

    let start_phish = Instant::now();
    let mut true_positives = 0;
    let mut false_negatives = 0;

    for url in &phishing_urls {
        if let Ok(result) = scanner.scan_url(url, Some(context.clone())) {
            let is_flagged = result.decision.risk_level == RiskLevel::Medium
                || result.decision.risk_level == RiskLevel::High
                || result.decision.risk_level == RiskLevel::Critical;
            if is_flagged {
                true_positives += 1;
            } else {
                false_negatives += 1;
            }
            if let Some(w) = dump_writer.as_mut() {
                writeln!(
                    w,
                    "phishing,{},{},{:?},{:.6}",
                    csv_escape(url),
                    if is_flagged { "flagged" } else { "allowed" },
                    result.decision.risk_level,
                    result.decision.numeric_score
                )
                .unwrap();
            }
        } else {
            false_negatives += 1;
            if let Some(w) = dump_writer.as_mut() {
                writeln!(w, "phishing,{},error,Error,0.000000", csv_escape(url)).unwrap();
            }
        }
    }
    let phish_duration = start_phish.elapsed();

    // 5. Benchmark Benign Dataset (Ground Truth = SAFE)
    println!("[*] Evaluating Benign URLs...");
    let start_benign = Instant::now();
    let mut true_negatives = 0;
    let mut false_positives = 0;

    for url in &benign_urls {
        if let Ok(result) = scanner.scan_url(url, Some(context.clone())) {
            let is_flagged = result.decision.risk_level == RiskLevel::Medium
                || result.decision.risk_level == RiskLevel::High
                || result.decision.risk_level == RiskLevel::Critical;
            if is_flagged {
                false_positives += 1;
            } else {
                true_negatives += 1;
            }
            if let Some(w) = dump_writer.as_mut() {
                writeln!(
                    w,
                    "benign,{},{},{:?},{:.6}",
                    csv_escape(url),
                    if is_flagged { "flagged" } else { "allowed" },
                    result.decision.risk_level,
                    result.decision.numeric_score
                )
                .unwrap();
            }
        } else {
            true_negatives += 1; // Parse error or clean treated as safe
            if let Some(w) = dump_writer.as_mut() {
                writeln!(w, "benign,{},error,Error,0.000000", csv_escape(url)).unwrap();
            }
        }
    }
    if let Some(w) = dump_writer.as_mut() {
        w.flush().unwrap();
    }
    let benign_duration = start_benign.elapsed();

    // 6. Calculate Confusion Matrix Metrics
    let total_phish = phishing_urls.len() as f64;
    let total_benign = benign_urls.len() as f64;
    let total_scanned = total_phish + total_benign;

    let tp = true_positives as f64;
    let fn_count = false_negatives as f64;
    let tn = true_negatives as f64;
    let fp = false_positives as f64;

    let tpr = (tp / total_phish) * 100.0;           // Sensitivity / Recall
    let fnr = (fn_count / total_phish) * 100.0;     // Miss Rate
    let tnr = (tn / total_benign) * 100.0;          // Specificity
    let fpr = (fp / total_benign) * 100.0;          // False Alarm Rate

    let accuracy = ((tp + tn) / total_scanned) * 100.0;
    let precision = if tp + fp > 0.0 { (tp / (tp + fp)) * 100.0 } else { 0.0 };
    let f1_score = if precision + tpr > 0.0 {
        2.0 * (precision * tpr) / (precision + tpr)
    } else {
        0.0
    };

    let total_time = phish_duration + benign_duration;
    let avg_scan_time_us = (total_time.as_micros() as f64) / total_scanned;

    println!("\n=======================================================");
    println!("               CONFUSION MATRIX & METRICS              ");
    println!("=======================================================");
    println!(" Total URLs Scanned       : {:.0}", total_scanned);
    println!(" Total Scan Duration      : {:.2?}", total_time);
    println!(" Average Scan Latency     : {:.2} µs / URL ({:.3} ms)", avg_scan_time_us, avg_scan_time_us / 1000.0);
    println!(" Throughput               : {:.0} URLs / second", total_scanned / total_time.as_secs_f64());
    println!("-------------------------------------------------------");
    println!(" True Positives  (TP)     : {} (Phishing correctly caught)", true_positives);
    println!(" True Negatives  (TN)     : {} (Benign correctly allowed)", true_negatives);
    println!(" False Positives (FP)     : {} (Benign incorrectly blocked)", false_positives);
    println!(" False Negatives (FN)     : {} (Phishing missed)", false_negatives);
    println!("-------------------------------------------------------");
    println!(" Accuracy                 : {:.2}%", accuracy);
    println!(" True Positive Rate (TPR) : {:.2}% (Recall / Catch Rate)", tpr);
    println!(" False Negative Rate(FNR) : {:.2}% (Miss Rate)", fnr);
    println!(" True Negative Rate (TNR) : {:.2}% (Specificity)", tnr);
    println!(" False Positive Rate(FPR) : {:.2}% (False Alarm Rate)", fpr);
    println!(" Precision                : {:.2}%", precision);
    println!(" F1 Score                 : {:.2}%", f1_score);
    println!("=======================================================\n");

    // Write structured report to JSON
    let report_json = serde_json::json!({
        "sample_size": total_scanned,
        "phishing_samples": total_phish,
        "benign_samples": total_benign,
        "metrics": {
            "accuracy_percent": accuracy,
            "true_positive_rate_percent": tpr,
            "false_negative_rate_percent": fnr,
            "true_negative_rate_percent": tnr,
            "false_positive_rate_percent": fpr,
            "precision_percent": precision,
            "f1_score_percent": f1_score,
            "avg_latency_microseconds": avg_scan_time_us,
            "throughput_urls_per_sec": total_scanned / total_time.as_secs_f64()
        },
        "confusion_matrix": {
            "true_positives": true_positives,
            "true_negatives": true_negatives,
            "false_positives": false_positives,
            "false_negatives": false_negatives
        }
    });

    if shard_spec.is_none() {
        let report_path = concat!(env!("CARGO_MANIFEST_DIR"), "/../../accuracy_report.json");
        fs::write(report_path, serde_json::to_string_pretty(&report_json).unwrap()).expect("Failed to write accuracy_report.json");
        println!("Structured report saved to accuracy_report.json");

        // Legacy 100k corpus sanity floor (after narrowing suspicious_redirect_mismatch).
        // Authoritative regression gates live in the stratified TEST split
        // (`eval_harness` with `EVAL_ASSERT_GATES=1`).
        assert!(
            tpr >= 32.0,
            "True positive rate regressed: {:.2}% < 32.00%",
            tpr
        );
        assert!(
            fpr <= 0.95,
            "False positive rate regressed: {:.2}% > 0.95%",
            fpr
        );
    }
}
