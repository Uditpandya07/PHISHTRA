use pg_url::{normalize_url, parse_url};
use serde::Deserialize;
use std::fs::File;
use std::io::{BufRead, BufReader};
use std::path::PathBuf;

#[derive(Debug, Deserialize)]
struct Fixture {
    #[serde(default)]
    id: String,
    url: String,
    #[serde(default)]
    expected_category: String,
    #[serde(default)]
    expected_risk: String,
    #[allow(dead_code)]
    #[serde(default)]
    notes: String,
}

fn get_fixture_path(filename: &str) -> PathBuf {
    let mut path = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    path.push("../../test-fixtures/urls");
    path.push(filename);
    path
}

fn run_fixture_test(filename: &str) {
    let path = get_fixture_path(filename);
    let file = File::open(&path).expect(&format!("Failed to open fixture file: {:?}", path));
    let reader = BufReader::new(file);

    for (line_no, line) in reader.lines().enumerate() {
        let line = line.expect("Failed to read line");
        if line.trim().is_empty() {
            continue;
        }

        let fixture: Fixture = serde_json::from_str(&line).expect(&format!(
            "Failed to parse JSON in {} at line {}",
            filename,
            line_no + 1
        ));

        if fixture.expected_category.as_str() == "malformed"
            || fixture.expected_risk.as_str() == "error"
        {
            let _ = parse_url(&fixture.url);
        } else {
            let result = normalize_url(&fixture.url);
            assert!(
                result.is_ok(),
                "Expected successful normalization for {} in {}, got: {:?}",
                fixture.url,
                filename,
                result
            );
        }
    }
}

#[test]
fn test_legitimate_fixtures() {
    run_fixture_test("legitimate.jsonl");
}

#[test]
fn test_phishing_fixtures() {
    run_fixture_test("phishing.jsonl");
}

#[test]
fn test_malformed_fixtures() {
    run_fixture_test("malformed.jsonl");
}

#[test]
fn test_regional_india_fixtures() {
    run_fixture_test("regional-india.jsonl");
}

#[test]
fn test_credentials_fixtures() {
    run_fixture_test("credentials.jsonl");
}

#[test]
fn test_idn_fixtures() {
    run_fixture_test("idn.jsonl");
}

#[test]
fn test_ip_literals_fixtures() {
    run_fixture_test("ip-literals.jsonl");
}

#[test]
fn test_ports_fixtures() {
    run_fixture_test("ports.jsonl");
}

#[test]
fn test_nested_redirects_fixtures() {
    run_fixture_test("nested-redirects.jsonl");
}
