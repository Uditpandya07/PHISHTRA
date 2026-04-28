# S6_75-T8: License State UI Indicators ✅ COMPLETE

## Task Definition (line 807 of IMPLEMENTATION_PLAN.md)

> "Add license state UI indicators: Badge/icon in scanner UI showing license status (trial days remaining, licensed, expired); warning banner on expiry"

## Acceptance Criteria
- [x] All four platforms (browser, Android, iOS, desktop) show a color-coded badge with state label + days remaining
- [x] All four platforms show a warning banner when expired/nearing expiry
- [x] Warning banner has contextual CTA buttons (Activate, Buy, Renew)
- [x] Warning banner uses distinct visual styles (red for expired, amber for nearing)
- [x] Warning banner handles all three cases: expired, invalid, nearing-expiry
- [x] Badge shows days remaining for TrialActive and Licensed states
- [x] No banner shown when license is healthy and far from expiry

## Files Implemented

### Browser Extension
| File | Components |
|---|---|
| `apps/browser-extension/src/popup/license-ui.ts` | `renderLicenseBadge()` — color-coded pill with label + days count; `renderLicenseWarningBanner()` — red banner (expired/invalid), amber banner (nearing) |
| `apps/browser-extension/src/popup/license-ui.css` | `.license-badge--*`, `.license-warning-banner--*` CSS classes |
| `apps/browser-extension/src/popup/index.ts` | Integration in scanner view, all three banner cases with Activate/Buy/Renew callbacks |

### Android
| File | Components |
|---|---|
| `apps/android/app/src/main/java/com/phishguard/license/LicenseScreen.kt` | `LicenseBadge()` composable — pill badge with state color + days; `LicenseWarningBanner()` composable — red (expired/invalid), amber (nearing) with CTA buttons; Integrated in `ScannerGate` and `LicenseStatusCard` |

### iOS
| File | Components |
|---|---|
| `apps/ios/PhishGuard/Views/LicenseView.swift` | `LicenseBadge` view — pill badge with state color + days; `LicenseWarningBanner` view — red (expired/invalid), amber (nearing) with CTA buttons; Integrated in `LicenseOverview` |
| `apps/ios/PhishGuard/Views/ScannerGateView.swift` | Warning banner integrated into active scanner view with Activate/Buy/Renew callbacks |

### Desktop
| File | Components |
|---|---|
| `apps/desktop/src/main.ts` | Inline badge rendering with `badgeClass()` for color coding + days count; `renderLicenseWarningBanner()` — red (expired/invalid), amber (nearing) with CTA buttons |
| `apps/desktop/src/styles.css` | `.license-badge--*`, `.license-warning-banner--*` CSS classes |
