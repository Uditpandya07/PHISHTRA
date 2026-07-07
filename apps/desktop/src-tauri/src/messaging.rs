use std::io::{self, Read, Write};
use serde_json::Value;

use pg_core::{Scanner, ScannerConfig, ScanContext};
use pg_policy::PolicyEngine;
use pg_policy::PolicyConfig;
use pg_model::NoModelScoreProvider;

pub fn start_native_messaging_loop() {
    std::thread::spawn(move || {
        let scanner_cfg = ScannerConfig::default();
        let policy_cfg = PolicyConfig::default();
        let policy_engine = PolicyEngine::new(policy_cfg);
        let mut scanner = Scanner::new(
            scanner_cfg,
            policy_engine,
            None,
            NoModelScoreProvider,
        );

        loop {
            // Read 4 bytes for length
            let mut len_buf = [0u8; 4];
            if io::stdin().read_exact(&mut len_buf).is_err() {
                break; // Pipe closed or error
            }

            let len = u32::from_ne_bytes(len_buf) as usize;
            
            // Limit max length to avoid allocating too much memory
            if len > 10 * 1024 * 1024 {
                break; 
            }

            let mut msg_buf = vec![0u8; len];
            if io::stdin().read_exact(&mut msg_buf).is_err() {
                break;
            }

            if let Ok(msg) = String::from_utf8(msg_buf) {
                if let Ok(json) = serde_json::from_str::<Value>(&msg) {
                    // Expect format: {"type": "scan_url", "url": "..."}
                    if let Some(req_type) = json.get("type").and_then(|v| v.as_str()) {
                        if req_type == "scan_url" {
                            if let Some(url) = json.get("url").and_then(|v| v.as_str()) {
                                if let Ok(result) = scanner.scan_url(url, Some(ScanContext::BrowserClick)) {
                                    let mut response = serde_json::json!({
                                        "type": "scan_result",
                                        "result": result
                                    });
                                    if let Some(id) = json.get("id") {
                                        response["id"] = id.clone();
                                    }
                                    let response_str = response.to_string();
                                    let res_len = response_str.len() as u32;
                                    
                                    // Ignore errors writing to stdout since the browser might have closed the pipe
                                    let _ = io::stdout().write_all(&res_len.to_ne_bytes());
                                    let _ = io::stdout().write_all(response_str.as_bytes());
                                    let _ = io::stdout().flush();
                                }
                            }
                        } else if req_type == "sync_rules" {
                            if let Some(rules) = json.get("rules").and_then(|v| v.as_array()) {
                                use pg_rules::{RuleSet, RuleMatcher, UserListMatcher, RuleCategory, CompiledRules};
                                
                                let mut ulm = UserListMatcher::new();
                                for r in rules {
                                    if let (Some(pattern), Some(action)) = (
                                        r.get("pattern").and_then(|v| v.as_str()),
                                        r.get("action").and_then(|v| v.as_str())
                                    ) {
                                        if action == "allow" {
                                            ulm.add_allowlist_exact(pattern.to_string());
                                            ulm.add_allowlist_suffix(format!(".{}", pattern));
                                        } else if action == "block" {
                                            ulm.add_blocklist_exact(pattern.to_string());
                                            ulm.add_blocklist_suffix(format!(".{}", pattern));
                                        }
                                    }
                                }
                                
                                let ruleset = RuleSet {
                                    pack_id: "user-synced-rules".to_string(),
                                    version: "1.0.0".to_string(),
                                    compiled_rules: CompiledRules::new("user-synced-rules", "1.0.0", RuleCategory::UserAllow),
                                    user_list_matcher: ulm,
                                    is_active: true,
                                };
                                
                                let rule_matcher = RuleMatcher::with_ruleset(ruleset);
                                
                                // Recreate scanner with new rules
                                scanner = Scanner::new(
                                    ScannerConfig::default(),
                                    PolicyEngine::new(PolicyConfig::default()),
                                    Some(rule_matcher),
                                    NoModelScoreProvider,
                                );
                            }
                        }
                    }
                }
            }
        }
    });
}
