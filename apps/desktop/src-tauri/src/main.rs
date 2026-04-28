// Prevents an additional console window on Windows in release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod license;

use std::path::PathBuf;
use std::sync::Mutex;
use license::LicenseManager;

/// Determine the platform-appropriate storage directory for license state.
///
/// On Windows: %APPDATA%\phishguard
/// On Linux/macOS: ~/.local/share/phishguard
/// Fallback: current working directory
fn get_storage_dir() -> PathBuf {
    #[cfg(target_os = "windows")]
    {
        if let Ok(appdata) = std::env::var("APPDATA") {
            return PathBuf::from(appdata).join("phishguard");
        }
    }

    #[cfg(not(target_os = "windows"))]
    {
        // Prefer XDG_DATA_HOME, fall back to ~/.local/share
        if let Ok(xdg) = std::env::var("XDG_DATA_HOME") {
            return PathBuf::from(xdg).join("phishguard");
        }
        if let Ok(home) = std::env::var("HOME") {
            return PathBuf::from(home).join(".local/share/phishguard");
        }
    }

    // Fallback: current directory
    std::env::current_dir().unwrap_or_else(|_| PathBuf::from("."))
}

/// Registers all Tauri commands and starts the application.
///
/// S6_75-T5: 30-day trial enforcement gate (persistent across restarts)
/// S6_75-T6: Activation flow
/// S6_75-T7: Regeneration flow
/// S6_75-T8: License state UI indicators
fn main() {
    // CRITICAL FIX: Pass a persistent storage directory so the trial counter
    // and license key survive app restarts. Previously, `new()` used `now()`
    // as the trial start, resetting the 30-day clock on every restart.
    let storage_dir = get_storage_dir();
    let license_manager = Mutex::new(LicenseManager::new(storage_dir));

    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .manage(license_manager)
        .invoke_handler(tauri::generate_handler![
            // T5: Enforcement gate
            license::check_scan_allowed,
            license::validate_license_cmd,
            // T6: Activation
            license::activate_license_cmd,
            // T7: Regeneration
            license::regenerate_license_cmd,
            // T8: License state indicators
            license::get_license_state,
            license::remove_license,
        ])
        .run(tauri::generate_context!())
        .expect("error while running PhishGuard Desktop");
}


