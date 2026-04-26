# iOS App

iOS implementation is deferred until core APIs are stable and platform feasibility is confirmed.

Expected integration points:

- Shared Rust core through C ABI or another approved FFI path.
- Manual scanner.
- Share extension.
- QR scanner.
- Safari extension/content blocker where platform rules permit.
- SMS/MMS filter where platform rules permit.

The app must not claim to read private iMessage or third-party chat app content.

