# Browser Extension

Fully optimized Manifest V3 extension for Chrome and Edge.

Responsibilities:
- Loads the shared WASM detection core.
- Inspects supported browser navigations and link interactions.
- Shows warning and override flows via interstitial blocking pages.
- Stores settings, local history, and user allow/block lists locally.
- Implements `DomScanner`, `DomBatcher`, and chunked messaging for peak performance.

This shell intentionally contains no external URL lookup, analytics, or telemetry dependency.

