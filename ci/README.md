# CI

Continuous integration scripts and configuration live here.

CI must protect:

- Core tests.
- Fixture validity.
- License safety.
- No telemetry dependencies.
- No accidental network-dependent scanner behavior.

## Scripts

| Script | Purpose |
|---|---|
| `scripts/validate-fixtures.ps1` | Validates JSON and JSONL fixture syntax. |
| `scripts/check-licenses.ps1` | Placeholder blocked-license marker check. |
| `scripts/check-no-telemetry-deps.ps1` | Checks app/core package files for obvious telemetry dependency markers. |
| `scripts/check-no-network-scanner.ps1` | Checks app/core code for obvious external scanner/network markers. |
| `scripts/check-doc-links.ps1` | Validates local markdown links. |
| `scripts/run-core-tests.ps1` | Runs Rust formatting and workspace tests when `cargo` is available. |
