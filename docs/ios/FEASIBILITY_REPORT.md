# iOS Feasibility Report

## Safari Web Extension
### Overview
Apple provides the Safari Web Extension framework for iOS 15+. This allows developers to bundle browser extensions directly within the host iOS app container. It utilizes the standard WebExtensions API (manifest.json, background scripts, content scripts).

### App Store Guidelines
According to Apple's App Store Review Guidelines, Safari Web Extensions are explicitly allowed as long as they function primarily within Safari and clearly state their privacy implications. We cannot use Private APIs, and the extension must accurately disclose its capabilities in the App Store Privacy Labels.

### Limitations
- The extension runs in a sandbox and has limited CPU/memory resources compared to the host app.
- Loading a large database (like the Rust `pg-core` engine) purely in WASM within the iOS Safari extension background script could hit memory limits (typically 50MB-100MB on iOS).

### Recommendation
**Include in Scope (Deferred to Sprint 19)**: The Safari Web Extension is highly feasible. However, rather than running the heavy Rust engine in the extension via WASM, we should consider sending scan requests from the Safari extension to the Host App via App Groups (Shared UserDefaults or Darwin Notifications), allowing the native Host App to perform the heavy lifting, or using a very stripped-down rule matcher if App Groups IPC proves too slow.

---

## SMS/MMS Message Filter
### Overview
iOS provides the `ILMessageFilterExtension` API (IdentityLookup framework) to filter incoming SMS and MMS messages from unknown senders.

### Functionality
The extension can parse incoming message bodies (which contain URLs) and return a classification: `none`, `junk`, `promotion`, or `transaction`.

### Privacy and App Store Guidelines
- The extension **only** receives messages from senders who are *not* in the user's Contacts.
- The extension cannot read iMessage content (blue bubbles).
- The App Store strongly enforces that the app description accurately reflects that it filters unknown SMS messages only. Attempting to claim it protects iMessage or WhatsApp will result in rejection.

### Network Constraints
`ILMessageFilterExtension` can make network requests to a specified server to determine classification. However, since our architecture strictly enforces an **Offline-First Rule**, the extension *must* perform its checks locally. Given the strict memory limits for `ILMessageFilterExtension` (usually ~6MB-15MB), loading the full `pg-core` ruleset may crash the extension.

### Recommendation
**Include with Limitations (Deferred to Sprint 19)**: The SMS filter is technically feasible for SMS messages from unknown senders. To respect memory bounds, we must serialize a heavily compressed, high-priority blocklist (e.g., top 10,000 malicious domains) via App Groups specifically tailored for the SMS extension, rather than instantiating the full Rust policy engine.

---

## Final Recommendation for iOS MVP
The MVP for iOS should proceed with the Host App Scanner (implemented in Sprint 18). Both Safari and SMS Extensions should be scheduled for Sprint 19. They are technically viable under Apple's guidelines, provided we use App Groups for IPC and adhere to memory limitations.
