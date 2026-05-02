# Cross-Browser Tests (Sprint 5)

This directory contains cross-browser E2E and compatibility tests for the PhishGuard browser extension.

## Test Files

| File | Task | Description |
|------|------|-------------|
| `chrome.e2e.test.ts` | 5.1 | Chrome E2E tests — loads extension, verifies content script injection, badge creation, toast notifications, and threat dialog |
| `firefox.e2e.test.ts` | 5.2 | Firefox compatibility tests — validates MV3 manifest compatibility, API differences, CSP, and polyfill requirements |
| `edge.e2e.test.ts` | 5.3 | Edge compatibility tests — validates Edge Add-ons store requirements, API compatibility, and runtime behaviour |

## Running Tests

```bash
# Run all cross-browser tests
npm run test:cross-browser

# Run specific browser tests
npx vitest run --config vitest.e2e.config.ts tests/cross-browser/chrome.e2e.test.ts
npx vitest run --config vitest.e2e.config.ts tests/cross-browser/firefox.e2e.test.ts
npx vitest run --config vitest.e2e.config.ts tests/cross-browser/edge.e2e.test.ts

# Run using the orchestrator script
node scripts/run-cross-browser-tests.mjs --chrome
node scripts/run-cross-browser-tests.mjs --firefox
node scripts/run-cross-browser-tests.mjs --edge
node scripts/run-cross-browser-tests.mjs --all
```

## CI Integration

The cross-browser tests are run in CI via `.github/workflows/cross-browser-tests.yml`.

Each browser runs in a separate CI job:
- **Chrome**: Uses Puppeteer to load the extension into a headless Chromium instance
- **Firefox**: Validates manifest and API compatibility (requires Firefox-specific runner for full E2E)
- **Edge**: Validates manifest and API compatibility (Chromium-based, same as Chrome)

## Test Coverage

### Chrome (Task 5.1)
- Extension loads without errors
- Content script is injected on page load
- Detection works on test pages (badges appear)
- Background service worker initialises
- Performance meets targets (<500ms to first badge)
- No console errors from extension code

### Firefox (Task 5.2)
- MV3-compatible manifest
- Firefox-specific API compatibility
- Content script configuration compatibility
- CSP compatibility
- Polyfill requirements identified
- web_accessible_resources compatibility

### Edge (Task 5.3)
- Edge-compatible manifest
- Edge API compatibility (Chromium-based)
- Edge Add-ons store requirements
- CSP compatibility
- web_accessible_resources compatibility
- Runtime behaviour (no hardcoded extension IDs)
- Performance expectations

## Prerequisites

- Node.js >= 20
- Chrome/Chromium installed (for Chrome E2E tests)
- Extension built (`npm run build:dev` or `npm run build:prod`)
