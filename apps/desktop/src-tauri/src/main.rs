// Prevents an additional console window on Windows in release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod license;

use license::LicenseManager;
use std::path::PathBuf;
use std::sync::Mutex;
use sysinfo::Networks;

/// Determine the platform-appropriate storage directory for license state.
fn get_storage_dir() -> PathBuf {
    #[cfg(target_os = "windows")]
    {
        if let Ok(appdata) = std::env::var("APPDATA") {
            return PathBuf::from(appdata).join("Phishtra");
        }
    }

    #[cfg(not(target_os = "windows"))]
    {
        if let Ok(xdg) = std::env::var("XDG_DATA_HOME") {
            return PathBuf::from(xdg).join("Phishtra");
        }
        if let Ok(home) = std::env::var("HOME") {
            return PathBuf::from(home).join(".local/share/Phishtra");
        }
    }

    std::env::current_dir().unwrap_or_else(|_| PathBuf::from("."))
}

struct TelemetryState {
    sys: Mutex<sysinfo::System>,
    networks: Mutex<Networks>,
    prev_rx: Mutex<u64>,
    prev_tx: Mutex<u64>,
    active_threats: Mutex<u32>,
    background_scans: Mutex<u32>,
    files_scanned: Mutex<u32>,
}

#[tauri::command]
fn get_system_metrics(state: tauri::State<TelemetryState>) -> serde_json::Value {
    let mut sys = state.sys.lock().unwrap();
    let mut networks = state.networks.lock().unwrap();
    let mut prev_rx = state.prev_rx.lock().unwrap();
    let mut prev_tx = state.prev_tx.lock().unwrap();
    let active_threats = *state.active_threats.lock().unwrap();
    let background_scans = *state.background_scans.lock().unwrap();
    let files_scanned = *state.files_scanned.lock().unwrap();

    sys.refresh_cpu_usage();
    sys.refresh_memory();
    networks.refresh_list();
    networks.refresh();

    let cpu_load = sys.global_cpu_info().cpu_usage();
    let memory_used = sys.used_memory();
    let total_memory = sys.total_memory();

    let mut disk_used = 0;
    let mut total_disk = 0;
    let disks = sysinfo::Disks::new_with_refreshed_list();
    for disk in &disks {
        total_disk += disk.total_space();
        disk_used += disk.total_space() - disk.available_space();
    }

    let mut current_rx = 0;
    let mut current_tx = 0;
    for (_, network) in networks.iter() {
        current_rx += network.total_received();
        current_tx += network.total_transmitted();
    }

    let network_rx = (current_rx.saturating_sub(*prev_rx)) / 1500;
    let network_tx = (current_tx.saturating_sub(*prev_tx)) / 1500;
    *prev_rx = current_rx;
    *prev_tx = current_tx;

    serde_json::json!({
        "cpu_load": cpu_load,
        "memory_used": memory_used,
        "total_memory": total_memory,
        "disk_used": disk_used,
        "total_disk": total_disk,
        "network_rx": network_rx,
        "network_tx": network_tx,
        "active_threats": active_threats,
        "background_scans": background_scans,
        "files_scanned": files_scanned,
    })
}

#[derive(serde::Serialize)]
struct ScanResult {
    file_path: String,
    hash: String,
    size: u64,
    entropy: f64,
    suspicious: bool,
    reasons: Vec<String>,
}

fn scan_text_for_threats(
    text: &str,
    scanner: &pg_core::Scanner<pg_model::NoModelScoreProvider>,
) -> Option<String> {
    let url_regex = regex::Regex::new(r"https?://[^\s]+").unwrap();
    let mut highest_risk_reason = None;

    for cap in url_regex.captures_iter(text) {
        if let Some(url_match) = cap.get(0) {
            let url_str = url_match.as_str();

            if url_str.contains("localhost")
                || url_str.contains("127.0.0.1")
                || url_str.contains("0.0.0.0")
            {
                continue;
            }

            if let Ok(result) = scanner.scan_url(url_str, None) {
                use pg_policy::RiskLevel;
                if result.decision.risk_level == RiskLevel::Critical
                    || result.decision.risk_level == RiskLevel::High
                {
                    return Some(format!(
                        "Master Algorithm detected malicious URL: {}",
                        url_str
                    ));
                }
            }
        }
    }

    let lower_text = text.to_lowercase();
    let phishing_keywords = [
        "login",
        "verify your account",
        "update your password",
        "bank",
        "paypal",
        "secure server",
        "account suspended",
        "click here to verify",
        "urgent action required",
        "credential",
    ];
    let has_links = lower_text.contains("http://") || lower_text.contains("https://");
    let mut threat_score = 0;
    for keyword in &phishing_keywords {
        if lower_text.contains(keyword) {
            threat_score += 1;
        }
    }
    if has_links && threat_score >= 2 {
        Some("Multiple phishing keywords found in combination with web links. This resembles a credential harvesting page.".to_string())
    } else {
        highest_risk_reason
    }
}

#[tauri::command]
fn scan_file_cmd(
    path: String,
    app: tauri::AppHandle,
    state: tauri::State<TelemetryState>,
    scanner_state: tauri::State<std::sync::Arc<pg_core::Scanner<pg_model::NoModelScoreProvider>>>,
) -> Result<ScanResult, String> {
    use std::fs::File;
    use std::io::Read;

    let mut file = File::open(&path).map_err(|e| e.to_string())?;
    let mut buffer = Vec::new();
    file.read_to_end(&mut buffer).map_err(|e| e.to_string())?;

    let size = buffer.len() as u64;
    let hash = blake3::hash(&buffer).to_string();

    let mut counts = [0usize; 256];
    for &byte in &buffer {
        counts[byte as usize] += 1;
    }

    let mut entropy = 0.0;
    let len = buffer.len() as f64;
    if len > 0.0 {
        for &count in &counts {
            if count > 0 {
                let p = (count as f64) / len;
                entropy -= p * p.log2();
            }
        }
    }

    let mut suspicious = false;
    let mut reasons = Vec::new();

    let ext = std::path::Path::new(&path)
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_lowercase();

    let is_compressed =
        ext == "zip" || ext == "pdf" || ext == "png" || ext == "jpg" || ext == "gz" || ext == "mp4";
    let is_large_file = size > 50 * 1024 * 1024; // 50 MB

    if entropy > 7.5 && !is_compressed && !is_large_file {
        suspicious = true;
        reasons.push(format!("High entropy ({:.2}) detected in a small file, indicating possible packing or encryption commonly used by malware payloads.", entropy));
    } else {
        if let Ok(text) = std::str::from_utf8(&buffer) {
            if let Some(reason) = scan_text_for_threats(text, &scanner_state) {
                suspicious = true;
                reasons.push(reason);
            }
        }
    }

    {
        let mut files_scanned = state.files_scanned.lock().unwrap();
        *files_scanned += 1;
    }

    if suspicious {
        {
            let mut active_threats = state.active_threats.lock().unwrap();
            *active_threats += 1;
        }

        use tauri::Emitter;
        let file_name = std::path::Path::new(&path)
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("Unknown File")
            .to_string();

        let _ = app.emit(
            "threat-detected",
            serde_json::json!({
                "target": file_name,
                "reasons": reasons,
            }),
        );
    }

    Ok(ScanResult {
        file_path: path,
        hash,
        size,
        entropy,
        suspicious,
        reasons,
    })
}

#[derive(serde::Serialize)]
struct UrlScanResultDto {
    url: String,
    risk_level: String,
    risk_score: f64,
    action: String,
    reasons: Vec<String>,
    matched_rules: Vec<String>,
    features: std::collections::HashMap<String, String>,
}

#[tauri::command]
async fn scan_url_cmd(
    url: String,
    scanner: tauri::State<'_, std::sync::Arc<pg_core::Scanner<pg_model::NoModelScoreProvider>>>,
    telemetry: tauri::State<'_, TelemetryState>,
) -> Result<UrlScanResultDto, String> {
    {
        let mut bg_scans = telemetry.background_scans.lock().unwrap();
        *bg_scans += 1;
    }

    match scanner.scan_url(&url, None) {
        Ok(result) => {
            let risk_str = result.decision.risk_level.label();
            let action_str = result.decision.action.label();

            let reasons: Vec<String> = result
                .decision
                .reasons
                .iter()
                .map(|r| r.reason_code.clone())
                .collect();

            let matched_rules: Vec<String> =
                vec![format!("Rules Evaluated: {}", result.rule_match_count)];

            let mut features = std::collections::HashMap::new();
            features.insert("url_length".to_string(), url.len().to_string());
            features.insert("num_dots".to_string(), url.matches('.').count().to_string());
            features.insert(
                "has_https".to_string(),
                url.starts_with("https://").to_string(),
            );

            if result.decision.risk_level == pg_policy::RiskLevel::High
                || result.decision.risk_level == pg_policy::RiskLevel::Critical
            {
                let mut threats = telemetry.active_threats.lock().unwrap();
                *threats += 1;
            }

            Ok(UrlScanResultDto {
                url,
                risk_level: risk_str.to_string(),
                risk_score: result.decision.numeric_score,
                action: action_str.to_string(),
                reasons,
                matched_rules,
                features,
            })
        }
        Err(e) => Err(format!("Scan error: {:?}", e)),
    }
}

fn main() {
    let storage_dir = get_storage_dir();
    let license_manager = Mutex::new(LicenseManager::new(storage_dir));

    let scanner_config = pg_core::ScannerConfig::default();
    let policy_config = pg_policy::PolicyConfig::default();
    let policy_engine = pg_policy::PolicyEngine::new(policy_config);

    // Load the master rulepack
    let rules_json = include_str!("../../../../rulepacks/samples/base-rules.json");
    let ruleset = pg_rules::compile_rules(rules_json).expect("Failed to compile base rules");
    let rule_matcher = pg_rules::RuleMatcher::with_ruleset(ruleset);

    let scanner = pg_core::Scanner::new(
        scanner_config,
        policy_engine,
        Some(rule_matcher),
        pg_model::NoModelScoreProvider,
    );
    let shared_scanner = std::sync::Arc::new(scanner);

    let telemetry_state = TelemetryState {
        sys: Mutex::new(sysinfo::System::new_all()),
        networks: Mutex::new(Networks::new_with_refreshed_list()),
        prev_rx: Mutex::new(0),
        prev_tx: Mutex::new(0),
        active_threats: Mutex::new(0),
        background_scans: Mutex::new(0),
        files_scanned: Mutex::new(0),
    };

    tauri::Builder::default()
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_shell::init())
        .manage(license_manager)
        .manage(telemetry_state)
        .manage(shared_scanner)
        .setup(|app| {
            let app_handle = app.handle().clone();
            std::thread::spawn(move || {
                let mut clipboard = arboard::Clipboard::new().unwrap();
                let mut last_clipboard = String::new();
                loop {
                    std::thread::sleep(std::time::Duration::from_secs(3));
                    if let Ok(text) = clipboard.get_text() {
                        if text != last_clipboard {
                            last_clipboard = text.clone();
                            if text.contains("http://") || text.contains("https://") {
                                use tauri::Manager;
                                let state = app_handle.state::<TelemetryState>();
                                let scanner = app_handle.state::<std::sync::Arc<
                                    pg_core::Scanner<pg_model::NoModelScoreProvider>,
                                >>();
                                {
                                    let mut bg_scans = state.background_scans.lock().unwrap();
                                    *bg_scans += 1;
                                }

                                if let Some(reason) = scan_text_for_threats(&text, &scanner) {
                                    {
                                        let mut active_threats =
                                            state.active_threats.lock().unwrap();
                                        *active_threats += 1;
                                    }
                                    use tauri::Emitter;
                                    let _ = app_handle.emit(
                                        "threat-detected",
                                        serde_json::json!({
                                            "target": "Clipboard Text",
                                            "reasons": [reason],
                                        }),
                                    );
                                } else {
                                    use tauri::Emitter;
                                    let _ = app_handle.emit(
                                        "clipboard-url-detected",
                                        serde_json::json!({ "url": text }),
                                    );
                                }
                            }
                        }
                    }
                }
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_system_metrics,
            scan_file_cmd,
            scan_url_cmd,
            license::check_scan_allowed,
            license::validate_license_cmd,
            license::activate_license_cmd,
            license::regenerate_license_cmd,
            license::get_license_state,
            license::remove_license,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Phishtra Desktop");
}
