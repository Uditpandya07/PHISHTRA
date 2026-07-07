use std::env;
use std::fs;
use std::path::PathBuf;

#[cfg(target_os = "windows")]
use winreg::enums::*;
#[cfg(target_os = "windows")]
use winreg::RegKey;

const MANIFEST_NAME: &str = "com.phishtra.desktop";

pub fn install_manifest() {
    let exe_path = env::current_exe().unwrap_or_default();
    if exe_path.as_os_str().is_empty() {
        return;
    }

    // A simple Native Messaging manifest
    let manifest_json = format!(
        r#"{{
  "name": "{}",
  "description": "Phishtra Desktop Proactive Scanner",
  "path": "{}",
  "type": "stdio",
  "allowed_origins": [
    "chrome-extension://PHISHTRA_CHROME_EXTENSION_ID_HERE/",
    "chrome-extension://PHISHTRA_EDGE_EXTENSION_ID_HERE/"
  ]
}}"#,
        MANIFEST_NAME,
        exe_path.display().to_string().replace("\\", "\\\\")
    );

    let manifest_path = if let Some(dir) = exe_path.parent() {
        let path = dir.join(format!("{}.json", MANIFEST_NAME));
        if fs::write(&path, manifest_json).is_ok() {
            path
        } else {
            return;
        }
    } else {
        return;
    };

    #[cfg(target_os = "windows")]
    register_windows_registry(&manifest_path);
}

#[cfg(target_os = "windows")]
fn register_windows_registry(manifest_path: &PathBuf) {
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    
    // Chrome
    let chrome_path = format!("Software\\Google\\Chrome\\NativeMessagingHosts\\{}", MANIFEST_NAME);
    if let Ok((key, _)) = hkcu.create_subkey(&chrome_path) {
        let _ = key.set_value("", &manifest_path.display().to_string());
    }

    // Edge
    let edge_path = format!("Software\\Microsoft\\Edge\\NativeMessagingHosts\\{}", MANIFEST_NAME);
    if let Ok((key, _)) = hkcu.create_subkey(&edge_path) {
        let _ = key.set_value("", &manifest_path.display().to_string());
    }
}
