# Phishtra Desktop Agent & Native Messaging Host

The **Phishtra Desktop Agent** provides OS-level anti-phishing protection and Native Messaging IPC bridge services across Windows, macOS, and Linux. Built with Tauri, React, and native Rust bindings, the desktop application serves as an administrative control panel, background tray agent, and Chrome/Edge native host coordinator.

---

## 🛠️ Architecture & Components

```
+-------------------------------------------------------------------+
|                        Native Browsers                            |
|             (Chrome / Microsoft Edge / Brave / Vivaldi)           |
+--------------------------------─┬─────────────────────────────────+
                                  │
                                  │ Standard I/O Native Messaging IPC
                                  v
+-------------------------------------------------------------------+
|               Phishtra Native Messaging Host                      |
|                (Windows Registry / Manifest IPC)                  |
+--------------------------------─┬─────────────────────────────────+
                                  │
                                  v
+-------------------------------------------------------------------+
|                       Phishtra Desktop Tray                       |
|               (Tauri App + System Tray Controller)                |
+--------------------------------─┬─────────────────────────────────+
                                  │
                                  v
+-------------------------------------------------------------------+
|                   Shared Rust Core (`pg-core`)                    |
|             (Local Threat Matrix & Rulepack Engine)               |
+-------------------------------------------------------------------+
```

---

## 💻 Native Messaging Host Registration

The Desktop agent registers standard Native Messaging IPC manifests in the OS Registry to allow browser extensions to delegate heavy rulepack computations directly to the local daemon.

### Windows Registration Script
```powershell
# Run PowerShell host registration
.\scripts\register-native-host.ps1
```
This configures:
- `HKCU:\Software\Google\Chrome\NativeMessagingHosts\com.phishtra.native_host`
- `HKCU:\Software\Microsoft\Edge\NativeMessagingHosts\com.phishtra.native_host`

---

## ⚡ Features & Capabilities

1. **Native IPC Proxy**: Processes length-prefixed JSON payloads over stdin/stdout with sub-millisecond round-trip times.
2. **Opt-in Clipboard Monitor**: Intercepts copied URLs and provides instant desktop notifications for detected threat domains.
3. **System Tray Control**: Silent background monitoring with real-time status indicators and pause options.
4. **Local Rulepack Distribution**: Automatically synchronizes compressed rulepacks across local desktop browser profiles.

---

## 🚀 Development & Build Instructions

```powershell
# Install Node dependencies
npm install

# Run in development mode with Tauri
npm run tauri dev

# Build production desktop installer
npm run tauri build
```
