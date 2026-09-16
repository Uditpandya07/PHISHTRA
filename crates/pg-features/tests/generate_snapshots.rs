//! Helper binary to generate all snapshot files.
//! Run with: cargo run --manifest-path crates/pg-features/Cargo.toml --example generate_snapshots

use pg_features::extract_from_raw;
use pg_features::models::ScanContext;
use std::fs;
use std::path::Path;

fn main() {
    let snapshot_dir = Path::new(concat!(env!("CARGO_MANIFEST_DIR"), "/tests/snapshots"));
    if !snapshot_dir.exists() {
        fs::create_dir_all(snapshot_dir).expect("should create snapshot dir");
    }

    let entries = vec![
        (
            "standard_https",
            "https://www.example.com/path/to/page?query=value&page=1",
            Some(ScanContext::BrowserClick),
        ),
        (
            "phishing_brand_impersonation",
            "https://secure-paypal-login.attacker.test/verify/password?token=abc123",
            Some(ScanContext::BrowserClick),
        ),
        ("shortener", "https://bit.ly/abc123", Some(ScanContext::Sms)),
        (
            "idn_unicode",
            "https://münchen.test/fahrplan?lang=de",
            Some(ScanContext::BrowserNavigation),
        ),
        (
            "ip_literal",
            "http://192.168.1.1/admin",
            Some(ScanContext::Background),
        ),
        (
            "credentials_embedded",
            "https://user:pass@example.test/login",
            Some(ScanContext::BrowserClick),
        ),
        (
            "unusual_port",
            "http://example.test:8081/admin",
            Some(ScanContext::BrowserNavigation),
        ),
        (
            "legitimate_search",
            "https://www.google.com/search?q=rust+programming&sourceid=chrome",
            Some(ScanContext::BrowserClick),
        ),
        (
            "redirect_nested",
            "https://evil.test/redirect?url=https://target.example.com/login",
            Some(ScanContext::BrowserClick),
        ),
        ("malformed_empty_host", "https:///path/to/resource", None),
    ];

    for (name, url, context) in &entries {
        let snapshot_file = snapshot_dir.join(format!("{}.json", name));
        let features = match extract_from_raw(url, context.clone()) {
            Ok(f) => serde_json::to_string_pretty(&f).expect("should serialize"),
            Err(e) => serde_json::to_string_pretty(&serde_json::json!({
                "url": url,
                "error": format!("{}", e),
                "context": format!("{:?}", context),
            }))
            .expect("should serialize error"),
        };
        fs::write(&snapshot_file, &features).expect("should write snapshot");
        println!("Generated: {}", snapshot_file.display());
    }

    println!("All snapshots generated successfully.");
}
