# Phishtra - Browser Extension

## Description

**Protect yourself from phishing, scams, and malicious sites — entirely offline.**

Phishtra is a privacy-first browser extension that intercepts and blocks dangerous links before they load. Unlike traditional antivirus software that sends your browsing history to the cloud, Phishtra performs all URL analysis locally on your device. What happens in your browser stays in your browser.

### Features
*   **Real-time Interception**: Instantly catches brand impersonations, typosquatting, and malicious URLs the moment you click them.
*   **100% Offline Analysis**: Powered by an embedded WebAssembly engine, your data never leaves your computer.
*   **Manual Scanning**: Not sure about a link? Click the Phishtra icon to safely scan any URL without visiting the page.
*   **Custom Rules**: Full control over what gets blocked. Add your trusted domains to the Allowlist or block entire networks instantly.
*   **Detailed Insights**: When a page is blocked, we explain exactly *why* (e.g., suspicious characters, untrusted domains) so you can make informed decisions.

### Permissions Explanation
We believe in full transparency. Phishtra requires the following permissions to keep you safe:
*   **`host permissions` (<all_urls>)**: Necessary to monitor and intercept navigation requests across all websites before a dangerous page can load.
*   **`storage`**: Used exclusively to save your offline scan history, custom Allow/Block rules, and extension settings locally on your machine.
*   **`activeTab`**: Lets the popup inspect the tab you are actively using when you ask Phishtra to scan the current page.
*   **`webNavigation`**: Lets Phishtra evaluate top-level navigations and redirect high-risk destinations to a local warning page.
*   **`notifications`**: Used for local license/trial reminders and high-risk download warnings.
*   **`downloads`**: Lets Phishtra cancel downloads from known malicious domains before the file is saved.
*   **`alarms`**: Schedules local trial/license expiry checks without background polling.

### Privacy Policy
Phishtra collects **zero** browsing data. We do not track you, we do not log your activity, and we do not transmit any telemetry to our servers. 
Read our full Privacy Policy at: [https://phishguard.dev/privacy](https://phishguard.dev/privacy)

---

## Store Assets Checklist (Included in this directory)

- [x] `icon-128.png` (128x128px) - High-resolution extension icon.
- [x] `promo-tile.png` (440x280px) - Promotional marquee image for the store listing.
- [x] `screenshot-1-popup.png` (1280x800px) - Manual URL scanner interface.
- [x] `screenshot-2-warning.png` (1280x800px) - Red warning screen intercepting a malicious link.
- [x] `screenshot-3-settings.png` (1280x800px) - User settings and preferences.
- [x] `screenshot-4-history.png` (1280x800px) - Local scan history log.
- [x] `screenshot-5-rules.png` (1280x800px) - Custom allowlist/blocklist rules.
- [x] `screenshot-6-onboarding.png` (1280x800px) - First-install welcome & privacy explanation.
