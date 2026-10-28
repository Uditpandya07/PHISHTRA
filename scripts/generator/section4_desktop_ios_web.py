# scripts/generator/section4_desktop_ios_web.py
"""Section 4.5 - 4.7: Desktop Agent, iOS Companion, and Web Dashboard."""

from .common import code_block

def generate_section4_desktop_ios_web() -> str:
    return f"""---

### 4.5 Desktop Native Host Agent (`apps/desktop/`)

The Desktop Agent is a native operating system security host built on Tauri v2 (Rust backend) with a React 18 / Tailwind CSS frontend. It provides system tray integration, file entropy analysis, clipboard threat monitoring, and hardware telemetry.

```
apps/desktop/
├── package.json                # Frontend UI dependencies (React, Vite, Lucide)
├── tauri.conf.json             # Tauri application configuration
├── src/                        # React Frontend (Vite SPA)
│   ├── main.tsx                # Frontend entry point
│   ├── App.tsx                 # Master view router
│   ├── styles.css              # Global styles & cyberpunk theme
│   └── components/             # Views (ScannerView, DashboardView, ThreatIntelView)
└── src-tauri/                  # Rust Tauri Core Engine
    ├── Cargo.toml              # Desktop dependencies (tauri, sysinfo, blake3, pg-core)
    ├── src/
    │   ├── main.rs             # Tauri command handlers & clipboard monitor thread
    │   ├── license.rs          # Desktop license manager & trial storage
    │   ├── clipboard.rs        # Clipboard access wrapper
    │   ├── messaging.rs        # Native host messaging IPC
    │   └── tray.rs             # OS system tray icon & menu
```

#### 4.5.1 Tauri Backend Architecture (`src-tauri/src/main.rs`)
- **Tauri Commands**:
  - `get_system_metrics(state: tauri::State<TelemetryState>) -> serde_json::Value`: Queries CPU load, RAM usage, total disk space, and network RX/TX bandwidth via `sysinfo`.
  - `scan_file_cmd(path: String, ...) -> Result<ScanResult, String>`: Analyzes file bytes, calculates Blake3 hash, computes Shannon byte entropy, and scans ASCII text strings for phishing URLs.
  - `scan_url_cmd(url: String, ...) -> Result<UrlScanResultDto, String>`: Evaluates URLs using the bundled `pg-core` engine and updates telemetry counters.
  - License commands: `check_scan_allowed`, `validate_license_cmd`, `activate_license_cmd`, `regenerate_license_cmd`, `get_license_state`.
- **Background Clipboard Watcher**:
  Spawns a dedicated thread that checks OS clipboard contents every 3 seconds (`std::thread::sleep(Duration::from_secs(3))`). If a URL is copied, it evaluates threat indicators and emits a Tauri event (`threat-detected` or `clipboard-url-detected`) to the webview.

##### Full Source Code Injection: `apps/desktop/src-tauri/src/main.rs`
{code_block("apps/desktop/src-tauri/src/main.rs", "rust")}

---

### 4.6 iOS Native Companion (`apps/ios/`)

The iOS application provides Apple ecosystem integration utilizing Swift 5.10+, SwiftUI, and the iOS NetworkExtension and IdentityLookup frameworks.

```
apps/ios/
├── Package.swift               # Swift package manifest
├── Phishtra.xcodeproj          # Xcode project configuration
├── Phishtra/                   # Main iOS Application Shell
│   ├── PhishtraApp.swift       # SwiftUI @main entry point
│   ├── Services/
│   │   ├── CoreScanner.swift   # Swift wrapper around pg-core C-ABI
│   │   └── LicenseService.swift # Local trial tracker & licensing client
│   ├── Views/                  # SwiftUI UI screens (ScannerView, HistoryView, etc.)
│   └── Bridging/
│       ├── pg_ffi.h            # C-ABI header bindings for pg-core
│       └── module.modulemap    # Clang module map
├── SafariExtension/            # Safari Web Extension (Manifest V3)
│   └── SafariWebExtensionHandler.swift
├── MessageFilterExtension/     # SMS / MMS Phishing Filter
│   └── MessageFilterExtension.swift
└── ShareExtension/             # iOS Share Sheet Target
    └── ShareViewController.swift
```

#### 4.6.1 Swift FFI Bridge (`CoreScanner.swift`)
- **File Path**: `apps/ios/Phishtra/Services/CoreScanner.swift`
- **Purpose**: Provides a thread-safe Swift singleton (`CoreScanner.shared`) that bundles `rules.pack`, calls `pg_init_scanner()`, and executes asynchronous URL scans using `pg_scan_url`.

##### Full Source Code Injection: `apps/ios/Phishtra/Services/CoreScanner.swift`
{code_block("apps/ios/Phishtra/Services/CoreScanner.swift", "swift")}

---

### 4.7 Executive Web Dashboard & Marketing Showcase (`apps/web-dashboard/`)

The Web Dashboard (`apps/web-dashboard`) is a high-fidelity interactive showcase and telemetry visualizer built with React 18, Vite, Three.js, React Three Fiber (`@react-three/fiber`), and Framer Motion.

```
apps/web-dashboard/
├── package.json                # Dependencies (react, three, @react-three/fiber, framer-motion)
├── vite.config.ts              # Vite development & build setup
├── src/
│   ├── main.tsx                # Application mounting entry point
│   ├── App.tsx                 # Route coordinator
│   ├── api.ts                  # Axios client connecting to backend licensing service
│   ├── pages/                  # Top-level views
│   │   ├── Landing.tsx         # Public marketing page with 3D Cyber Core
│   │   ├── DashboardOverview.tsx # Telemetry metrics & real-time threat feed
│   │   ├── UserPortal.tsx      # Self-service user license & custom rules management
│   │   ├── LicenseManager.tsx  # Admin portal for key generation & revocation
│   │   ├── DiagnosticsHub.tsx  # Real-time backend system diagnostics runner
│   │   └── RealEmailApp.tsx    # Live interactive simulated phishing demonstration
│   └── components/
│       ├── scenes/             # 3D interactive graphics (Three.js & Canvas)
│       └── landing/            # Feature bento grids, pricing cards, interactive cockpit
```
"""

