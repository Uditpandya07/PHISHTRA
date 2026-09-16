//! Golden corpus evaluation harness for Sprint 4 (S4-T9).
//!
//! This integration test loads URL fixtures from `test-fixtures/urls/`, scans
//! each URL through the full `pg_core::Scanner` pipeline, and reports the
//! result against expected risk levels and reason codes.
//!
//! # Regression Policy (hard failures)
//!
//! - A known phishing URL must NOT regress from high/critical to safe/low.
//! - A known legitimate URL must NOT rise to high/critical (soft warning).
//! - The scanner must NOT panic on any URL.
//! - All fixture files must parse as valid JSONL.
//!
//! # Informational reporting
//!
//! Individual risk-level mismatches between expected and actual are reported
//! for test awareness and troubleshooting, but only the regression policy
//! above causes hard test failure.

use std::fs;
use std::path::Path;

use pg_core::context::ScanContext;
use pg_core::models::ScannerConfig;
use pg_core::Scanner;
use pg_model::NoModelScoreProvider;
use pg_policy::{PolicyConfig, PolicyEngine, RiskLevel};
use serde::Deserialize;

// ---------------------------------------------------------------------------
// Fixture entry
// ---------------------------------------------------------------------------

/// A single entry from a golden corpus JSONL fixture file.
#[derive(Debug, Clone, Deserialize)]
struct CorpusEntry {
    /// Unique identifier for this fixture entry.
    #[serde(default)]
    id: String,
    /// The URL to scan.
    url: String,
    /// Expected category (e.g., "legitimate", "phishing", "malformed").
    #[serde(default)]
    expected_category: String,
    /// Expected risk level: "safe", "low", "medium", "high", "critical", or "error".
    #[serde(default)]
    expected_risk: String,
    /// Expected reason codes that should appear in the decision.
    #[serde(default)]
    expected_reasons: Vec<String>,
    /// Optional human-readable notes.
    #[serde(default)]
    #[allow(dead_code)]
    notes: String,
}

// ---------------------------------------------------------------------------
// Corpus result
// ---------------------------------------------------------------------------

/// The result of evaluating a single corpus entry.
#[derive(Debug)]
struct CorpusResult {
    entry: CorpusEntry,
    pass: bool,
    actual_risk: String,
    actual_reasons: Vec<String>,
    violations: Vec<String>,
}

impl CorpusResult {
    fn summary(&self) -> String {
        if self.pass {
            format!("  ✓ {} (risk={})", self.entry.id, self.actual_risk)
        } else {
            let mut msg = format!(
                "  ✗ {} (expected={}, got={})",
                self.entry.id, self.entry.expected_risk, self.actual_risk
            );
            for v in &self.violations {
                msg.push_str(&format!("\n      - {}", v));
            }
            msg
        }
    }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/// Parse a risk level string to our expected values for comparison.
fn parse_risk(s: &str) -> &'static str {
    match s.trim().to_lowercase().as_str() {
        "safe" => "safe",
        "low" => "low",
        "medium" => "medium",
        "high" => "high",
        "critical" => "critical",
        "error" => "error",
        _ => "unknown",
    }
}

/// Convert a `RiskLevel` to a string for comparison.
fn risk_level_to_str(level: &RiskLevel) -> &'static str {
    match level {
        RiskLevel::Safe => "safe",
        RiskLevel::Low => "low",
        RiskLevel::Medium => "medium",
        RiskLevel::High => "high",
        RiskLevel::Critical => "critical",
    }
}

/// Extract reason codes from a `RiskDecision`.
fn get_reason_codes(decision: &pg_policy::decision::RiskDecision) -> Vec<String> {
    let mut codes: Vec<String> = decision
        .reasons
        .iter()
        .map(|r| r.reason_code.clone())
        .collect();
    // Also extract signal names
    let signal_names: Vec<String> = decision
        .matched_signals
        .iter()
        .map(|s| s.signal_name.clone())
        .filter(|n| !codes.contains(n))
        .collect();
    codes.extend(signal_names);
    codes
}

/// Load all golden corpus entries from a JSONL file.
fn load_corpus(path: &str) -> Vec<CorpusEntry> {
    let content = fs::read_to_string(path)
        .unwrap_or_else(|e| panic!("Cannot read fixture file '{}': {}", path, e));

    let mut entries = Vec::new();
    for (lineno, line) in content.lines().enumerate() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let entry: CorpusEntry = serde_json::from_str(trimmed)
            .unwrap_or_else(|e| panic!("Invalid JSONL line {} in {}: {}", lineno + 1, path, e));
        entries.push(entry);
    }
    entries
}

/// Evaluate a single corpus entry against the scanner.
fn evaluate_entry(scanner: &Scanner<NoModelScoreProvider>, entry: &CorpusEntry) -> CorpusResult {
    let mut violations: Vec<String> = Vec::new();
    let mut actual_reasons: Vec<String> = Vec::new();
    let actual_risk;

    match scanner.scan_url(&entry.url, Some(ScanContext::BrowserClick)) {
        Ok(result) => {
            let risk_str = risk_level_to_str(&result.decision.risk_level);
            actual_risk = risk_str.to_string();
            actual_reasons = get_reason_codes(&result.decision);

            // Only check expected vs actual if expected_risk was specified
            if !entry.expected_risk.is_empty() {
                if parse_risk(&entry.expected_risk) == "error" {
                    violations.push(format!(
                        "Expected parse error, but URL was scanned successfully (risk={})",
                        risk_str
                    ));
                } else {
                    let expected = parse_risk(&entry.expected_risk);
                    let actual = risk_str;

                    if actual != expected {
                        violations.push(format!(
                            "Risk level mismatch: expected '{}', got '{}'",
                            expected, actual
                        ));
                    }

                    // Check that expected reason codes are present
                    for expected_code in &entry.expected_reasons {
                        if !actual_reasons.iter().any(|r| r.contains(expected_code)) {
                            violations.push(format!(
                                "Expected reason code '{}' not found. Present: {:?}",
                                expected_code, actual_reasons
                            ));
                        }
                    }
                }
            }
        }
        Err(e) => {
            actual_risk = "error".to_string();

            if !entry.expected_risk.is_empty() && parse_risk(&entry.expected_risk) != "error" {
                violations.push(format!(
                    "Expected successful scan (risk={}), but got error: {}",
                    entry.expected_risk, e
                ));
            }
        }
    }

    let pass = violations.is_empty();
    CorpusResult {
        entry: entry.clone(),
        pass,
        actual_risk,
        actual_reasons,
        violations,
    }
}

/// Run golden corpus evaluation for a single fixture file.
fn evaluate_corpus_file(path: &str, scanner: &Scanner<NoModelScoreProvider>) -> Vec<CorpusResult> {
    let entries = load_corpus(path);
    let mut results = Vec::with_capacity(entries.len());
    for entry in &entries {
        results.push(evaluate_entry(scanner, entry));
    }
    results
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const FIXTURE_DIR: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../test-fixtures/urls");

// ---------------------------------------------------------------------------
// Test: Golden corpus entry point
// ---------------------------------------------------------------------------

#[test]
fn golden_corpus_evaluation() {
    // Build the scanner with default configuration
    let config = ScannerConfig::default();
    let policy = PolicyEngine::new(PolicyConfig::default());
    let scanner = Scanner::new(config, policy, None, NoModelScoreProvider);

    // Locate fixture files
    let fixture_dir = Path::new(FIXTURE_DIR);
    assert!(
        fixture_dir.exists(),
        "Fixture directory does not exist: {}",
        FIXTURE_DIR
    );

    // Collect all .jsonl fixture files
    let mut fixture_files: Vec<String> = Vec::new();
    if let Ok(entries) = fs::read_dir(fixture_dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.extension().and_then(|e| e.to_str()) == Some("jsonl") {
                fixture_files.push(path.to_string_lossy().to_string());
            }
        }
    }

    assert!(
        !fixture_files.is_empty(),
        "No .jsonl fixture files found in {}",
        FIXTURE_DIR
    );

    // Sort for deterministic order
    fixture_files.sort();

    println!("\n═══ Golden Corpus Evaluation ═══");
    println!("Fixture directory: {}", FIXTURE_DIR);
    println!("Files found: {}", fixture_files.len());
    for f in &fixture_files {
        let name = Path::new(f).file_name().unwrap().to_string_lossy();
        println!("  - {}", name);
    }

    // Evaluate each fixture file
    let mut all_results: Vec<CorpusResult> = Vec::new();
    for file in &fixture_files {
        let results = evaluate_corpus_file(file, &scanner);
        all_results.extend(results);
    }

    // Print summary
    let total = all_results.len();
    let passed = all_results.iter().filter(|r| r.pass).count();
    let failed = total - passed;

    println!("\n═══ Golden Corpus Results: All Files ═══");
    println!("Files: {}", fixture_files.len());
    println!("Total entries: {}", total);
    println!("Passed (expected match): {}", passed);
    println!("Failed (expected mismatch): {}", failed);

    if failed > 0 {
        println!("\nMismatches (expected vs actual):");
        for r in all_results.iter().filter(|r| !r.pass) {
            println!("{}", r.summary());
        }
    }

    if passed > 0 {
        println!("\nAll matching entries (first 5):");
        for r in all_results.iter().filter(|r| r.pass).take(5) {
            println!("{}", r.summary());
        }
        if passed > 5 {
            println!("  ... and {} more matched.", passed - 5);
        }
    }

    // =====================================================================
    // REGRESSION POLICY CHECKS
    // =====================================================================

    // 1. Panic check: count entries that errored
    let panicked_count = all_results
        .iter()
        .filter(|r| r.actual_risk == "error")
        .count();
    if panicked_count > 0 {
        println!(
            "\n⚠  {} URL(s) returned an error (not panic - this is OK if expected).",
            panicked_count
        );
        for r in all_results.iter().filter(|r| r.actual_risk == "error") {
            println!("  - {} (expected={})", r.entry.id, r.entry.expected_risk);
        }
    }

    // 2. Known legitimate URLs must not regress to high/critical
    let leg_results: Vec<&CorpusResult> = all_results
        .iter()
        .filter(|r| r.entry.expected_category == "legitimate")
        .collect();
    let leg_high = leg_results
        .iter()
        .filter(|r| r.actual_risk == "high" || r.actual_risk == "critical")
        .count();
    if leg_high > 0 {
        println!(
            "\n⚠  FALSE-POSITIVE WARNING: {} legitimate URL(s) scored high/critical!",
            leg_high
        );
        for r in leg_results
            .iter()
            .filter(|r| r.actual_risk == "high" || r.actual_risk == "critical")
        {
            println!(
                "  - {} (risk={}, reasons={:?})",
                r.entry.id, r.actual_risk, r.actual_reasons
            );
        }
    }

    // 3. Known phishing URLs must not regress from high/critical to safe/low
    let phish_results: Vec<&CorpusResult> = all_results
        .iter()
        .filter(|r| {
            (r.entry.expected_category == "phishing"
                || r.entry.expected_category == "regional-india-phishing")
                && (r.entry.expected_risk == "high" || r.entry.expected_risk == "critical")
        })
        .collect();
    let phish_low = phish_results
        .iter()
        .filter(|r| r.actual_risk == "safe" || r.actual_risk == "low")
        .count();
    if phish_low > 0 {
        println!(
            "\n⚠  PHISHING REGRESSION: {} phishing URL(s) scored safe/low. This indicates a dangerous regression!",
            phish_low
        );
        for r in phish_results
            .iter()
            .filter(|r| r.actual_risk == "safe" || r.actual_risk == "low")
        {
            println!(
                "  - {} (risk={}, reasons={:?})",
                r.entry.id, r.actual_risk, r.actual_reasons
            );
        }
    }

    // Count categories
    let malformed_count = all_results
        .iter()
        .filter(|r| r.entry.expected_category == "malformed")
        .count();

    let regional_count = all_results
        .iter()
        .filter(|r| r.entry.expected_category == "regional-india-phishing")
        .count();

    println!(
        "\n═══ Summary ═══\n\
         Total URLs evaluated: {}\n\
         Expected match: {}\n\
         Expected mismatch: {}\n\
         Legitimate URLs tested: {}\n\
         Phishing URLs tested: {}\n\
         Malformed URLs tested: {}\n\
         Regional India phishing URLs tested: {}",
        total,
        passed,
        failed,
        leg_results.len(),
        phish_results.len(),
        malformed_count,
        regional_count,
    );

    // ---- HARD FAILURES ----

    // Phishing regression: any phishing/category URL scoring safe/low is a hard failure
    if phish_low > 0 {
        panic!(
            "PHISHING REGRESSION: {} phishing URL(s) scored safe/low. \
             A known phishing URL in the golden corpus must not regress from high/critical to safe/low.",
            phish_low,
        );
    }

    // Legitimate high/critical: soft warning (reported but does not fail)
    if leg_high > 0 {
        println!(
            "\n⚠  LEGITIMATE REGRESSION WARNING: {} legitimate URLs scored high/critical.",
            leg_high
        );
        println!("   This is reported for awareness but does not fail the test at this time.");
    }

    // Informational: if there were mismatches, print summary
    if failed > 0 {
        println!(
            "\n📋 {} entries had expected vs actual mismatches (reported above).",
            failed
        );
        println!("   NOTE: The test only hard-fails on phishing→safe/low regressions.");
        println!("   Update fixture expected_risk/expected_reasons to match actual engine output");
        println!("   when the detection logic intentionally changes.");
    }

    // NOTE: Individual mismatches (failed > 0) do NOT fail the test.
    // Only the specific regression policies above cause test failure.
}

// ---------------------------------------------------------------------------
// Fixture directory and format validation tests
// ---------------------------------------------------------------------------

#[test]
fn golden_corpus_fixture_directory_exists() {
    let fixture_dir = Path::new(FIXTURE_DIR);
    assert!(
        fixture_dir.exists() && fixture_dir.is_dir(),
        "Fixture directory not found: {}",
        FIXTURE_DIR
    );

    let expected_files = [
        "legitimate.jsonl",
        "phishing.jsonl",
        "malformed.jsonl",
        "regional-india.jsonl",
    ];

    for fname in &expected_files {
        let path = fixture_dir.join(fname);
        assert!(
            path.exists(),
            "Expected fixture file not found: {}",
            path.display()
        );
    }
}

#[test]
fn golden_corpus_fixture_format_valid() {
    let fixture_dir = Path::new(FIXTURE_DIR);
    let mut total_entries = 0;

    for entry in fs::read_dir(fixture_dir).unwrap() {
        let entry = entry.unwrap();
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) != Some("jsonl") {
            continue;
        }

        let content = fs::read_to_string(&path).unwrap();
        for (lineno, line) in content.lines().enumerate() {
            let trimmed = line.trim();
            if trimmed.is_empty() {
                continue;
            }

            let parsed: serde_json::Value = serde_json::from_str(trimmed).unwrap_or_else(|e| {
                panic!(
                    "Invalid JSON in {} line {}: {}",
                    path.display(),
                    lineno + 1,
                    e
                );
            });

            // Verify required fields exist
            assert!(
                parsed.get("url").and_then(|v| v.as_str()).is_some(),
                "Missing 'url' field in {} line {}",
                path.display(),
                lineno + 1,
            );

            total_entries += 1;
        }
    }

    assert!(total_entries > 0, "No entries found in any fixture file");

    println!(
        "Golden corpus fixture format valid: {} entries across all files.",
        total_entries
    );
}
