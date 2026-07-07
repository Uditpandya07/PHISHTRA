use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};
use arboard::Clipboard;

use pg_core::{Scanner, ScannerConfig, ScanContext, RiskLevel};
use pg_policy::PolicyEngine;
use pg_policy::PolicyConfig;
use pg_model::NoModelScoreProvider;

#[cfg(windows)]
use winrt_notification::{Toast, Sound};

pub static CLIPBOARD_SCAN_ENABLED: AtomicBool = AtomicBool::new(false);

#[tauri::command]
pub fn toggle_clipboard_scanner(enabled: bool) {
    CLIPBOARD_SCAN_ENABLED.store(enabled, Ordering::SeqCst);
}

#[tauri::command]
pub fn is_clipboard_scanner_enabled() -> bool {
    CLIPBOARD_SCAN_ENABLED.load(Ordering::SeqCst)
}

pub fn start_clipboard_scanner(app: AppHandle) {
    std::thread::spawn(move || {
        let mut ctx = match Clipboard::new() {
            Ok(c) => c,
            Err(_) => return, // Failed to open clipboard
        };

        let mut last_clipboard_text = String::new();
        let mut notified_urls: HashMap<String, Instant> = HashMap::new();

        let scanner_cfg = ScannerConfig::default();
        let policy_cfg = PolicyConfig::default();
        let policy_engine = PolicyEngine::new(policy_cfg);
        let scanner = Scanner::new(
            scanner_cfg,
            policy_engine,
            None,
            NoModelScoreProvider,
        );

        loop {
            std::thread::sleep(Duration::from_millis(1000));
            
            if !CLIPBOARD_SCAN_ENABLED.load(Ordering::SeqCst) {
                continue;
            }

            // Cleanup expired cache entries (older than 5 mins)
            let now = Instant::now();
            notified_urls.retain(|_, time| now.duration_since(*time) < Duration::from_secs(300));

            if let Ok(text) = ctx.get_text() {
                if text == last_clipboard_text {
                    continue;
                }
                last_clipboard_text = text.clone();

                if text.starts_with("http://") || text.starts_with("https://") {
                    if let Ok(result) = scanner.scan_url(&text, Some(ScanContext::ClipboardPaste)) {
                        if matches!(result.decision.risk_level, RiskLevel::Medium | RiskLevel::High | RiskLevel::Critical) {
                            
                            // Rate limit: 1 notification per URL per 5 mins
                            if !notified_urls.contains_key(&text) {
                                notified_urls.insert(text.clone(), Instant::now());
                                
                                // Emit to frontend
                                let _ = app.emit("clipboard-warning", &result.decision);
                                
                                // OS Native Toast (Windows)
                                #[cfg(windows)]
                                {
                                    let severity = format!("{:?}", result.decision.risk_level);
                                    let _ = Toast::new(Toast::POWERSHELL_APP_ID)
                                        .title(&format!("Phishtra Warning ({})", severity))
                                        .text1("Malicious URL detected in clipboard")
                                        .text2(&text)
                                        .sound(Some(Sound::SMS))
                                        .duration(winrt_notification::Duration::Long)
                                        .show();
                                }
                            }
                        }
                    }
                }
            }
        }
    });
}
