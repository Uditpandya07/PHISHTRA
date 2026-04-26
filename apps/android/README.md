# Android App

Android implementation is deferred until the browser MVP and shared core are stable.

Expected integration points:

- Shared Rust core through JNI or another approved FFI path.
- Manual scanner.
- Share target.
- QR scanner.
- Notification scanning after explicit user permission.
- Optional local VPN/DNS protection if approved.

No telemetry, analytics, crash-reporting, ad-attribution, or external URL-scoring SDKs are allowed in the app shell.

