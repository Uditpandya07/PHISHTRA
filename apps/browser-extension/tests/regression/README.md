# Regression Test Suite (Sprint 5, Task 5.4)

This directory contains the full regression test suite for the Phishtra browser extension. The suite validates that no regressions have been introduced by the mid-term performance changes or any subsequent fixes.

## Test Coverage

### Sprint 5.4.a: Core Detection Pipeline (Sprint 0)
- Phase 2 initialises immediately (not deferred)
- `scheduleIdleCallback` has synchronous fallback after 3 retries
- `DomBatcher.scheduleSync()` executes immediately for critical updates
- `applyResultToBadge()` uses `scheduleSync()` for badge colour updates
- Singleton `ToastNotification` instance
- `DomBatcher.reset()` called during initialisation
- Fresh `SeenUrlSet` for each page load
- Console diagnostics showing pipeline progress

### Sprint 5.4.b: Shield Badge & Toast (Sprint 1)
- Badges created for all anchor URLs during extraction (Pending state)
- Badge colour updated immediately when scan results arrive
- Badge click opens threat dialog with latest result
- Toast shows URL name in message
- Toast fires on every threat detection (not just click)
- Toasts deduplicated per unique URL per page load

### Sprint 5.4.c: Threat Dialog (Sprint 2)
- Singleton `ThreatDialog` instance
- Shield icon (🛡️) after each URL
- Risk level with colour coding in dialog
- Numeric score (0-100) in dialog
- Normalized host / registrable domain in dialog
- Explanation of why URL was flagged
- Matched signal names in dialog

### Sprint 5.4.d: Social Platform Detection (Sprint 3)
- Comprehensive social iframe allowlist
- No hard delays in Gmail/WhatsApp/Telegram adaptors
- Social adaptors use shared DomScanner

### Sprint 5.4.e: Performance Validation (Sprint 4)
- Phase 1 + Phase 2 combined initialisation < 50ms
- Layout recalculations < 10 on page load
- Toast notification without UI blocking
- Threat dialog opens within 16ms
- Background chunking works with 200+ URLs
- Edge cases: 0 links, 500+ links, SPA navigation, iframes, extension update, tab backgrounded, rapid scroll, dynamic content, offline

### Sprint 5.4.f: Cross-Browser Compatibility
- MV3-compatible manifest for Chrome, Firefox, and Edge
- No Firefox-unsupported APIs without fallback
- Uses `chrome.runtime.getURL()` for dynamic URLs

### Sprint 5.4.g: Privacy Invariants
- No external network requests during scanning
- No URL upload to external servers (RULE-P1)
- URLs stay within WASM boundary (RULE-P3)
- No network calls when scanning is disabled

### Sprint 5.4.h: End-to-End Pipeline
- Real-time URL detection (2-5ms)
- Threat shield after each unsafe URL
- Toast notification with URL name
- Dialog explaining threat on shield click
- No lag — smooth browsing experience
- Works on Gmail, WhatsApp Web, Telegram Web
- Works in iframes on social platforms
- No memory leaks

## Running Tests

```bash
# Run regression test suite
npm run test:regression

# Run with E2E config
npx vitest run --config vitest.e2e.config.ts tests/regression/regression-suite.test.ts

# Run all tests (unit + privacy + regression + cross-browser)
npm run test:all
```

## CI Integration

The regression test suite runs in CI via `.github/workflows/cross-browser-tests.yml` as the `regression-tests` job.

## Validation Checklist

All items in the [Sprint 5 Validation Checklist](../../../../docs/final_extension.md#11-validation-checklist) must pass:

- [ ] 5.1: Works on Chrome
- [ ] 5.2: Works on Firefox
- [ ] 5.3: Works on Edge
- [ ] 5.4: All regression tests pass
