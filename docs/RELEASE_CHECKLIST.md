# Phishtra Beta Release Checklist

## 1. Installation & Cleanup
- [ ] **Clean Install**: Install using the Windows MSI/NSIS installer on a fresh Windows VM.
- [ ] **App Launch**: Verify that the application launches successfully and the system tray icon appears.
- [ ] **Startup Hook**: Verify that the app starts with Windows if the option was selected during installation.
- [ ] **Upgrade Test**: Install `v1.0.0`, then install `v1.0.1` over it. Verify that user settings, scan history, and allowlists/blocklists are preserved.
- [ ] **Uninstall Cleanup**: Uninstall the application and verify that `%APPDATA%\Phishtra` and native messaging registry keys are properly cleaned up.

## 2. Functionality & Privacy
- [ ] **Scanner Smoke Test**: Scan a known malicious URL (e.g. `tests.phishtra.dev/malware`) and a known safe URL (e.g. `google.com`) and verify the UI result badge.
- [ ] **Clipboard Scanner**: 
  - Ensure it is strictly *opt-in*.
  - Copy a malicious URL and verify that a Windows Toast Notification appears within 2 seconds.
- [ ] **Browser Integration**: Send a scan request from the extension to the Desktop Native Messaging Host and verify the JSON response is valid and timely.
- [ ] **Offline-First Privacy**: Disconnect the machine from the internet and verify that scans still execute properly using the local pg-core SQLite databases.
- [ ] **Golden Corpus**: Run the `npm run test:corpus` to verify no regressions in the accuracy engine.

## 3. Performance & Accessibility
- [ ] **Memory Benchmark**: Ensure idle background memory usage is under 30MB.
- [ ] **CPU Benchmark**: Ensure background tray monitoring consumes ~0% CPU.
- [ ] **Accessibility**: Navigate the Tauri desktop UI fully using a keyboard (Tab/Enter) and verify high-contrast mode compatibility.
