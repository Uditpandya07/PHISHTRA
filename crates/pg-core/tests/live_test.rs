use pg_core::context::ScanContext;
use pg_core::models::ScannerConfig;
use pg_core::Scanner;
use pg_model::NoModelScoreProvider;
use pg_policy::{PolicyConfig, PolicyEngine, RiskLevel};
use pg_rules::compiler::compile_rules;
use pg_rules::matcher::RuleMatcher;
use reqwest::blocking::Client;
use std::fs;
use std::time::{Duration, Instant};

#[test]
#[ignore]
fn test_live_threat_evaluation() {
    println!("=======================================================");
    println!("   PHISHTRA ENTERPRISE EVALUATION SUITE (v2.0)");
    println!("=======================================================");

    // 1. Load Rulepack
    println!("Loading heuristic rules from base-rules.json...");
    let rulepack_path = concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../rulepacks/samples/base-rules.json"
    );
    let rules_json = fs::read_to_string(rulepack_path).expect("Failed to read base-rules.json");
    let ruleset = compile_rules(&rules_json).expect("Failed to compile rules");
    let rule_matcher = RuleMatcher::with_ruleset(ruleset);
    println!("✅ Rules loaded and compiled successfully.\n");

    let client = Client::builder()
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64)")
        .build()
        .unwrap();

    // 2. Fetch Zero-Day Feeds
    println!("Fetching Zero-Day Intelligence Feeds...");

    let mut openphish_urls = Vec::new();
    if let Ok(content) = std::fs::read_to_string("../../phishing-100k.txt")
        .or_else(|_| std::fs::read_to_string("phishing-100k.txt"))
    {
        openphish_urls = content
            .lines()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty() && s.starts_with("http"))
            .take(100_000)
            .collect();
    }
    if openphish_urls.is_empty() {
        if let Ok(response) = client.get("https://raw.githubusercontent.com/mitchellkrogza/Phishing.Database/master/phishing-links-ACTIVE.txt").send() {
            if let Ok(text) = response.text() {
                openphish_urls = text.lines()
                    .map(|s| s.trim().to_string())
                    .filter(|s| !s.is_empty() && s.starts_with("http"))
                    .take(100_000)
                    .collect();
            }
        }
    }

    let mut urlhaus_urls = Vec::new();
    if let Ok(response) = client
        .get("https://urlhaus.abuse.ch/downloads/text_recent/")
        .send()
    {
        if let Ok(text) = response.text() {
            urlhaus_urls = text
                .lines()
                .filter(|s| !s.starts_with('#'))
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty() && s.starts_with("http"))
                .take(5000)
                .collect();
        }
    }

    println!(
        "Fetched {} Massive Phish and {} URLhaus URLs.\n",
        openphish_urls.len(),
        urlhaus_urls.len()
    );

    // 3. AMTSO Industry Standard Test Kit
    let amtso_urls = vec![
        "http://www.amtso.org/check-desktop-phishing-page/".to_string(),
        "http://www.amtso.org/check-desktop-malware/".to_string(),
        "http://wicar.org/test/eicar.com".to_string(),
        "http://wicar.org/test/malware.exe".to_string(),
    ];

    // 4. False Positive / Safe Baseline (Top 100k Enterprise & Tech Domains)
    let mut safe_urls = Vec::new();
    if let Ok(content) = std::fs::read_to_string("../../top-1m.csv") {
        safe_urls = content
            .lines()
            .take(100_000)
            .filter_map(|line| {
                let parts: Vec<&str> = line.split(',').collect();
                if parts.len() == 2 {
                    Some(format!("http://{}", parts[1].trim()))
                } else {
                    None
                }
            })
            .collect();
    }

    if safe_urls.is_empty() {
        println!("Failed to load top-1m.csv, using fallback safe URLs...");
        safe_urls = vec![
            "https://www.google.com/".to_string(),
            "https://github.com/".to_string(),
            "https://www.microsoft.com/en-us/".to_string(),
        ];
    }

    println!("Initializing Phishtra Scanner...");
    let config = ScannerConfig::default();
    let policy = PolicyEngine::new(PolicyConfig::default());
    let scanner = Scanner::new(config, policy, Some(rule_matcher), NoModelScoreProvider);
    let context = ScanContext::BrowserClick;

    println!("Starting Enterprise Evaluation Suite...\n");

    let mut evaluate_feed = |name: &str, urls: &[String], is_safe_feed: bool| {
        let mut caught = 0;
        let mut missed = 0;

        for url in urls {
            let result_res = scanner.scan_url(url, Some(context.clone()));
            if let Ok(result) = result_res {
                let is_malicious = result.decision.risk_level != RiskLevel::Safe
                    && result.decision.risk_level != RiskLevel::Low;
                if is_malicious {
                    caught += 1;
                    if is_safe_feed {
                        println!("❌ FALSE POSITIVE: {} was blocked!", url);
                        println!("   Reasons: {:?}", result.decision.reasons);
                    }
                } else {
                    missed += 1;
                    if !is_safe_feed && urls.len() < 10 {
                        println!("⚠️ INDUSTRY TEST MISSED: {}", url);
                    }
                }
            } else {
                missed += 1; // Error during scan counts as a miss
            }
        }

        let rate = if urls.is_empty() {
            0.0
        } else {
            (caught as f64 / urls.len() as f64) * 100.0
        };
        (name.to_string(), urls.len(), caught, missed, rate)
    };

    let (_, _, amtso_tp, amtso_fn, amtso_rate) =
        evaluate_feed("AMTSO Compliance", &amtso_urls, false);
    let (_, _, fp_caught, fp_safe, fp_rate) =
        evaluate_feed("False Positive Baseline", &safe_urls, true);

    let (_, op_total, op_tp, op_fn, op_rate) =
        evaluate_feed("Massive Phishing (100k+)", &openphish_urls, false);
    let (_, uh_total, uh_tp, uh_fn, uh_rate) =
        evaluate_feed("URLhaus Zero-Day", &urlhaus_urls, false);

    let zero_day_total = op_total + uh_total;
    let zero_day_caught = op_tp + uh_tp;
    let zero_day_rate = if zero_day_total > 0 {
        (zero_day_caught as f64 / zero_day_total as f64) * 100.0
    } else {
        0.0
    };

    println!("=======================================================");
    println!("              ENTERPRISE REPORT");
    println!("=======================================================");

    println!("[PILLAR 1] False Positive Resilience");
    println!("   Safe Domains Tested : {}", safe_urls.len());
    println!("   Correctly Allowed   : {}", fp_safe);
    println!("   False Positives     : {}", fp_caught);
    println!("   FP Rate             : {:.2}% (Goal: 0.00%)", fp_rate);
    println!();

    println!("[PILLAR 2] Industry Compliance (AMTSO/WICAR)");
    println!(
        "   Tests Passed        : {} / {}",
        amtso_tp,
        amtso_urls.len()
    );
    println!("   Compliance Score    : {:.2}%", amtso_rate);
    println!();

    println!("[PILLAR 3] Zero-Day Efficacy");
    println!(
        "   Phishing.Database   : {:.2}% (Caught {}/{})",
        op_rate, op_tp, op_total
    );
    println!(
        "   URLhaus (Malware)   : {:.2}% (Caught {}/{})",
        uh_rate, uh_tp, uh_total
    );
    println!("   Combined Efficacy   : {:.2}%", zero_day_rate);
    println!("=======================================================\n");
}
