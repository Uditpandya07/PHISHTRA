# No-Network Privacy Test Plan

To enforce Phishtra's strict Offline-First architecture, we must guarantee that the core engine and its host applications make **zero** external network connections during URL evaluation.

## Test Procedures

### 1. Browser Extension
- Run Playwright/Puppeteer with a custom network interceptor.
- Navigate to 50 URLs from the test corpus.
- **Assertion**: The `chrome.webRequest` or Playwright interceptor must log 0 outbound requests originating from the extension's background service worker, except for a one-time licensing/update check on boot.

### 2. Android
- Deploy the APK to an Android Emulator.
- Configure `iptables` to block and log all outbound traffic from the app's UID.
- Execute the UI test suite that scans URLs.
- **Assertion**: The iptables log must show 0 dropped or accepted outbound packets during the scanning phase.

### 3. iOS
- Deploy the app to a physical device.
- Route the device traffic through a proxy like Charles or Proxyman.
- Perform QR scans and SMS filter simulations.
- **Assertion**: The proxy logs must show 0 outbound requests originating from the `com.phishtra` app group.

### 4. Desktop
- Run the scanner binary under `strace -e network` (Linux) or Wireshark (Windows/Mac).
- **Assertion**: No `connect()` syscalls to external IP addresses should be observed.
