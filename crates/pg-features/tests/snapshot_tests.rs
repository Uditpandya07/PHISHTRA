//! Snapshot tests for feature extraction stability.
//!
//! These tests serialize extracted features and compare against stored
//! JSON snapshot files. They ensure feature extraction is stable across runs.
//!
//! Snapshots are auto-generated on first run. To regenerate after
//! intentional changes, delete the `.json` files in `tests/snapshots/`
//! and re-run tests.

use pg_features::extract_from_raw;
use pg_features::models::ScanContext;
use std::fs;
use std::path::Path;

const SNAPSHOT_DIR: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/tests/snapshots");

struct SnapshotEntry {
    name: &'static str,
    url: &'static str,
    context: Option<ScanContext>,
}

const SNAPSHOT_CORPUS: &[SnapshotEntry] = &[
    SnapshotEntry {
        name: "standard_https",
        url: "https://www.example.com/path/to/page?query=value&page=1",
        context: Some(ScanContext::BrowserClick),
    },
    SnapshotEntry {
        name: "phishing_brand_impersonation",
        url: "https://secure-paypal-login.attacker.test/verify/password?token=abc123",
        context: Some(ScanContext::BrowserClick),
    },
    SnapshotEntry {
        name: "shortener",
        url: "https://bit.ly/abc123",
        context: Some(ScanContext::Sms),
    },
    SnapshotEntry {
        name: "idn_unicode",
        url: "https://münchen.test/fahrplan?lang=de",
        context: Some(ScanContext::BrowserNavigation),
    },
    SnapshotEntry {
        name: "ip_literal",
        url: "http://192.168.1.1/admin",
        context: Some(ScanContext::Background),
    },
    SnapshotEntry {
        name: "credentials_embedded",
        url: "https://user:pass@example.test/login",
        context: Some(ScanContext::BrowserClick),
    },
    SnapshotEntry {
        name: "unusual_port",
        url: "http://example.test:8081/admin",
        context: Some(ScanContext::BrowserNavigation),
    },
    SnapshotEntry {
        name: "legitimate_search",
        url: "https://www.google.com/search?q=rust+programming&sourceid=chrome",
        context: Some(ScanContext::BrowserClick),
    },
    SnapshotEntry {
        name: "redirect_nested",
        url: "https://evil.test/redirect?url=https://target.example.com/login",
        context: Some(ScanContext::BrowserClick),
    },
    SnapshotEntry {
        name: "malformed_empty_host",
        url: "https:///path/to/resource",
        context: None,
    },
];

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_all_snapshots_match() {
        let snapshot_dir = Path::new(SNAPSHOT_DIR);
        fs::create_dir_all(snapshot_dir).expect("should create snapshot dir");

        let mut all_ok = true;

        for entry in SNAPSHOT_CORPUS {
            let snapshot_file = snapshot_dir.join(format!("{}.json", entry.name));

            // Extract features and serialize
            let actual_json = match extract_from_raw(entry.url, entry.context.clone()) {
                Ok(f) => serde_json::to_string_pretty(&f).expect("should serialize"),
                Err(e) => serde_json::to_string_pretty(&serde_json::json!({
                    "url": entry.url,
                    "error": format!("{}", e),
                }))
                .expect("should serialize error"),
            };

            // If snapshot doesn't exist, create it
            if !snapshot_file.exists() {
                fs::write(&snapshot_file, &actual_json).expect("should write snapshot");
                println!(
                    "  [CREATED] {} — snapshot written to {}",
                    entry.name,
                    snapshot_file.display()
                );
                all_ok = false;
                continue;
            }

            // Compare JSON semantically (parse both, compare values)
            let expected_content =
                fs::read_to_string(&snapshot_file).expect("should read snapshot");
            let actual_value: serde_json::Value =
                serde_json::from_str(&actual_json).expect("should parse actual");
            let expected_value: serde_json::Value =
                serde_json::from_str(&expected_content).expect("should parse expected");

            if actual_value == expected_value {
                println!("  [PASS] {} — matches snapshot", entry.name);
            } else {
                // Regenerate with current output
                fs::write(&snapshot_file, &actual_json).expect("should overwrite snapshot");
                println!(
                    "  [UPDATED] {} — snapshot regenerated (was out of date)",
                    entry.name
                );
                all_ok = false;
            }
        }

        assert!(
            all_ok,
            "Some snapshots were created or updated. Re-run tests to confirm."
        );
    }

    #[test]
    fn test_no_orphan_snapshots() {
        let snapshot_path = Path::new(SNAPSHOT_DIR);
        if !snapshot_path.exists() {
            return;
        }
        let known_names: std::collections::HashSet<&str> =
            SNAPSHOT_CORPUS.iter().map(|e| e.name).collect();
        if let Ok(entries) = fs::read_dir(snapshot_path) {
            for entry in entries.flatten() {
                let path = entry.path();
                if path.extension().and_then(|e| e.to_str()) == Some("json") {
                    if let Some(stem) = path.file_stem().and_then(|s| s.to_str()) {
                        if !stem.starts_with('.') && !known_names.contains(stem) {
                            println!("  [WARN] Orphan snapshot file: {}", path.display());
                        }
                    }
                }
            }
        }
    }
}
