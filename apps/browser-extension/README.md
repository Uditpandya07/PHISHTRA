# Browser Extension

Browser MVP shell for Chrome and Edge first, with Firefox and Safari evaluated later.

Expected responsibilities:

- Load the shared WASM detection core.
- Inspect supported browser navigations and link interactions.
- Show warning and override flows.
- Store settings, local history, and user allow/block lists locally.

This shell intentionally contains no external URL lookup, analytics, or telemetry dependency.

