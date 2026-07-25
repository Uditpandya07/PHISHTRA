# Desktop App

Desktop implementation is partially complete with a Tauri backend and a basic React UI shell.

Integration points:

- Shared Rust core directly.
- Tray/menu service.
- Manual scanner.
- Optional clipboard scanning with explicit opt-in.
- Browser native messaging bridge.
- Signed updater.

No HTTPS decryption or local root certificate installation is planned for V1.

