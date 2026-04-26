# PhishGuard AI Business Requirements Document

**Version:** 1.0  
**Date:** April 26, 2026  
**Status:** Draft for product and engineering review  
**Related Document:** `TECHNICAL_ARCHITECTURE_DOCUMENT.md`  

---

## 1. Executive Summary

PhishGuard AI is a standalone, privacy-first anti-phishing product for individual users. It helps users identify and avoid malicious or spoofed URLs before they open them, submit credentials, download malware, or make payments on fraudulent websites.

The product will be available as:

- Browser extensions for Chrome, Edge, Firefox, and Safari.
- Android and iOS mobile apps.
- Desktop apps/background services for Windows, macOS, and Linux.

The product must work locally on the user's device. It must not depend on third-party threat-intelligence APIs, cloud URL scoring, remote analytics, account systems, or server-side scanning. The only expected network connection is for signed product updates, rule-pack updates, model-pack updates, and application-store distribution.

The first commercial wedge is a browser extension and Android app for individual users who receive phishing links through browsers, SMS, email, chat notifications, QR codes, copied links, and payment flows. The product should differentiate through local privacy, explicit warning UX, regional scam intelligence, and simple language that helps users understand risk before proceeding.

---

## 2. Business Problem

Phishing attacks increasingly arrive through legitimate-looking messages, emails, advertisements, QR codes, social media posts, payment links, and chat notifications. Attackers impersonate banks, government agencies, ecommerce companies, delivery services, employers, social networks, and support teams. Users often click because the message looks urgent, familiar, or official.

Once clicked, malicious links may:

- Steal login credentials, OTPs, UPI PINs, card details, or personal identity information.
- Install malware, spyware, ransomware, or unwanted applications.
- Redirect users to fake payment or refund flows.
- Trick users into granting browser, app, notification, accessibility, or device permissions.
- Impersonate official bank, government, telecom, courier, ecommerce, or social platforms.

Existing antivirus and browser protections reduce some risk, but gaps remain:

- Protection is fragmented across browsers, email, SMS, chat notifications, QR codes, and copied links.
- Many tools rely on cloud lookups or opaque reputation systems.
- Warnings often do not explain why a link is risky.
- Mobile and regional phishing are not consistently covered.
- Users need protection at the moment of click, not only after a page loads.

---

## 3. Product Vision

PhishGuard AI should become a trusted local safety layer for everyday users. It should sit quietly on the user's device, inspect risky links locally, and intervene only when a link appears suspicious or dangerous.

The product experience should feel like:

- "This link was checked on my device."
- "The warning tells me exactly what is wrong."
- "I can still proceed if I consciously accept the risk."
- "The app does not upload my messages, links, or browsing history."
- "It understands scams and trusted institutions globally."


---

## 4. Goals and Non-Goals

### 4.1 Goals

1. Detect and warn users about phishing, spoofed, suspicious, and malware-related URLs.
2. Work locally without external URL-scoring APIs or cloud scanning.
3. Provide clear warnings that explain risk in plain language.
4. Block high-risk links by default and require deliberate manual override.
5. Support browser, Android, iOS, and desktop form factors through separate platform apps.
6. Share the core detection logic across platforms to reduce duplicated engineering.
7. Support signed offline rule/model updates.
8. Protect user privacy by avoiding collection of URLs, messages, notification text, or browsing history.
9. Support regional scam patterns, starting with India-focused banks, government services, payment flows, and common fraud templates.
10. Use dependencies and libraries compatible with open-sourcing the product, with attribution where required.

### 4.2 Non-Goals

1. No real-time cloud URL lookup.
2. No integration with VirusTotal, Safe Browsing APIs, WHOIS APIs, OpenPhish APIs, PhishTank APIs, or other external threat APIs from the client product.
3. No Firebase, Crashlytics, remote analytics SDKs, ad attribution SDKs, or telemetry SDKs in production builds.
4. No user account requirement for V1.
5. No family dashboard or server-managed device dashboard for V1.
6. No enterprise API for V1.
7. No HTTPS traffic decryption or local root-certificate installation for V1.
8. No claim of reading private chat content where the operating system does not expose it.
9. No guarantee that every link click in every mobile app can be intercepted.
10. No GPL/AGPL client dependency unless explicitly approved after legal review.

---

## 5. Target Users

### 5.1 Primary Users

**Everyday individual internet users**

- Receive links through email, SMS, chat apps, social media, search results, and QR codes.
- May not understand domain names, spoofing, punycode, or URL shorteners.
- Need simple and decisive warnings.

**Mobile-first users**

- Use Android or iOS as their primary computing device.
- Receive scams through SMS, WhatsApp/Telegram notifications, payment apps, QR codes, and copied links.
- Need low-friction protection that does not require technical configuration.

**Older or less technical users**

- More vulnerable to urgency-based and authority-based scams.
- Need large text, plain language, voice/accessibility support later, and fewer configuration choices.

**Privacy-conscious users**

- Avoid tools that upload browsing or message data.
- Value local-only analysis and open-source transparency.

### 5.2 Secondary Users

**Families and caregivers**

- Want to help less technical family members avoid scams.
- V1 should support local device protection; cloud family management is out of scope.

**Power users**

- Want custom allowlists/blocklists and local diagnostics.
- May help report false positives manually.

---

## 6. Market Need and Positioning

### 6.1 Market Need

Phishing remains a large and persistent threat. Public security reports from APWG and FBI IC3 show high volumes of phishing attacks, spoofing, fraud, and reported losses. Attackers continue to target financial institutions, ecommerce, SaaS/webmail, delivery services, government portals, and payment flows.

The user pain is simple: a link may look legitimate, but the user cannot easily know whether it is safe before clicking.

### 6.2 Competitive Context

Existing protections include:

- Browser safe-browsing features.
- Antivirus web protection.
- Email spam/phishing filters.
- OS-level SMS filtering and app-store protections.
- Bank and payment-app fraud warnings.

PhishGuard AI should not try to replace all security tools. It should occupy a focused niche:

- Local, privacy-first link inspection.
- Explainable warnings.
- Strong browser and Android protection.
- Regional scam intelligence.
- Open-source-friendly architecture.
- No dependence on external scoring services.

### 6.3 Differentiation

| Differentiator | Business Value |
|---|---|
| Local-only scanning | Builds trust with privacy-conscious users |
| Clear explanations | Reduces warning fatigue and improves user decisions |
| Cross-platform product family | Meets users where links are received |
| Regional scam patterns | Improves relevance for India-first launch |
| Manual override with friction | Preserves user agency while reducing accidental clicks |
| Open-source-compatible stack | Supports transparency and community trust |

---

## 7. Product Scope

### 7.1 In Scope for V1 Product Family

- URL scan and risk classification.
- Browser extension warning and blocking flow.
- Android notification URL scanning with user permission.
- Android share-target scanner.
- Android QR-code scanner.
- Android optional local VPN/DNS domain blocking.
- iOS Safari extension/content blocker.
- iOS SMS/MMS filtering for unknown senders where supported by the platform.
- iOS share extension and QR/paste scanner.
- Desktop tray app and local scanner.
- Desktop clipboard scanner with explicit opt-in.
- Desktop browser companion integration.
- User allowlist and blocklist.
- Local scan history with retention controls.
- Signed rule/model/policy updates.
- Offline diagnostics export controlled by the user.
- Regional language support after core MVP stabilization.

### 7.2 Out of Scope for V1

- Cloud dashboard.
- Cloud analytics.
- User accounts.
- Family management across devices.
- Enterprise administration.
- Remote policy management.
- Real-time threat-intelligence API calls.
- Reading private chat messages inside WhatsApp, Telegram, iMessage, Signal, or other app sandboxes.
- Full HTTPS URL inspection outside browser integration.

---

## 8. User Journeys

### 8.1 Browser Link Click

1. User clicks a link in a web page, email web client, web chat, or search result.
2. Browser extension extracts the destination URL.
3. Product scans URL locally.
4. If safe, navigation continues.
5. If medium risk, user sees a warning and can continue.
6. If high/critical risk, navigation is blocked first.
7. User can override only after a deliberate confirmation.
8. The decision is stored locally according to retention settings.

### 8.2 Android Notification Link

1. User receives a notification containing a URL.
2. If notification access is enabled, PhishGuard extracts visible URL text locally.
3. Product scans the link locally.
4. If risky, user receives a warning notification.
5. If the user later opens the link, Android local VPN/DNS protection may block the destination domain where possible.

### 8.3 QR Code Scan

1. User opens PhishGuard QR scanner.
2. Product extracts the URL from the QR code.
3. Product scans URL locally before opening.
4. User sees safe, warning, or block decision.

### 8.4 Share to PhishGuard

1. User shares a suspicious link from another app to PhishGuard.
2. Product scans locally.
3. User sees result, reasons, and recommended action.

### 8.5 Desktop Clipboard Protection

1. User opts in to clipboard protection.
2. Product scans copied URLs locally.
3. Product warns if copied URL appears risky.
4. User can disable clipboard scanning at any time.

---

## 9. Functional Requirements

### 9.1 URL Detection and Classification

| ID | Requirement | Priority |
|---|---|---|
| FR-001 | Product shall extract URLs from supported sources: browser clicks, pasted links, shared links, QR scans, SMS where supported, notifications where permitted, and clipboard where opted in. | Must |
| FR-002 | Product shall normalize URLs before scoring. | Must |
| FR-003 | Product shall detect suspicious domains, subdomains, paths, query parameters, redirects, URL shorteners, and IP-literal links. | Must |
| FR-004 | Product shall detect brand impersonation using local brand and domain allowlists. | Must |
| FR-005 | Product shall detect typosquatting and homograph/punycode risk. | Must |
| FR-006 | Product shall classify each URL as safe, low, medium, high, or critical risk. | Must |
| FR-007 | Product shall generate human-readable reasons for risky classifications. | Must |
| FR-008 | Product shall support offline ML scoring (classical lexical model) as one signal in the decision policy. | Must |
| FR-009 | Product should support universal scam pattern packs covering global phishing patterns. | Should |

### 9.2 Warning and Blocking

| ID | Requirement | Priority |
|---|---|---|
| FR-010 | Product shall allow safe links without unnecessary interruption. | Must |

| FR-011 | Product shall show passive or lightweight notice for low-risk links. | Should |
| FR-012 | Product shall show an interstitial warning for medium-risk links. | Must |
| FR-013 | Product shall block high-risk and critical-risk links by default. | Must |
| FR-014 | Product shall provide manual override for high-risk links after deliberate user confirmation. | Must |
| FR-015 | Product shall make warnings explicit about credential theft, OTP theft, payment fraud, identity theft, malware, or ransomware where relevant. | Must |
| FR-016 | Product shall show the actual destination domain prominently. | Must |
| FR-017 | Product shall allow users to add trusted domains to a local allowlist. | Should |
| FR-018 | Product shall allow users to add domains or URLs to a local blocklist. | Should |

### 9.3 Browser Extension

| ID | Requirement | Priority |
|---|---|---|
| FR-019 | Browser extension shall support Chrome and Edge for MVP. | Must |
| FR-020 | Browser extension should support Firefox after Chrome/Edge stabilization. | Should |
| FR-021 | Browser extension should support Safari where platform APIs permit. | Should |
| FR-022 | Browser extension shall inspect main-frame navigation URLs. | Must |
| FR-023 | Browser extension shall provide a warning page or modal before risky navigation. | Must |
| FR-024 | Browser extension shall provide a popup URL scanner. | Must |
| FR-025 | Browser extension shall provide context-menu scan action. | Should |

### 9.4 Android App

| ID | Requirement | Priority |
|---|---|---|
| FR-026 | Android app shall provide manual URL paste scanner. | Must |
| FR-027 | Android app shall provide share-target link scanning. | Must |
| FR-028 | Android app shall provide QR-code scanning. | Must |
| FR-029 | Android app shall scan notification URLs only after explicit notification-access permission. | Must |
| FR-030 | Android app should provide optional local VPN/DNS domain blocking. | Should |
| FR-031 | Android app shall avoid invasive accessibility-based interception in V1 unless separately approved. | Must |

### 9.5 iOS App

| ID | Requirement | Priority |
|---|---|---|
| FR-032 | iOS app shall provide manual URL paste scanner. | Must |
| FR-033 | iOS app shall provide share extension scanning. | Must |
| FR-034 | iOS app shall provide QR-code scanning. | Must |
| FR-035 | iOS app should support Safari extension/content blocker. | Should |
| FR-036 | iOS app should support SMS/MMS filtering for unknown senders where permitted. | Should |
| FR-037 | iOS app shall not claim to read private iMessage or third-party chat app content. | Must |

### 9.6 Desktop App

| ID | Requirement | Priority |
|---|---|---|
| FR-038 | Desktop app shall support Windows first (x86_64; ARM64 evaluation deferred). | Must |
| FR-039 | Desktop app should support macOS and Linux after Windows MVP. | Could |
| FR-040 | Desktop app shall provide tray/menu bar controls. | Must |
| FR-041 | Desktop app shall provide manual URL scanner. | Must |

| FR-042 | Desktop app should provide clipboard scanning with explicit opt-in. | Should |
| FR-043 | Desktop app should integrate with browser extension using native messaging. | Should |
| FR-044 | Desktop app should provide optional local DNS/proxy domain blocking. | Could |

### 9.7 Updates

| ID | Requirement | Priority |
|---|---|---|
| FR-045 | Product shall support signed application updates. | Must |
| FR-046 | Product shall support signed rule, model, and policy pack updates. | Must |
| FR-047 | Product shall verify update signatures before activation. | Must |
| FR-048 | Product shall retain previous known-good packs for rollback. | Should |
| FR-049 | Product shall not send scanned URLs or message content during update checks. | Must |

### 9.8 Privacy and Local Data

| ID | Requirement | Priority |
|---|---|---|
| FR-050 | Product shall process URL scans locally by default. | Must |
| FR-051 | Product shall store scan history locally only. | Must |
| FR-052 | Product shall allow users to clear local history. | Must |
| FR-053 | Product shall allow users to disable scan history. | Should |
| FR-054 | Product shall generate diagnostics only after user action. | Must |
| FR-055 | Product shall redact sensitive fields in diagnostics by default. | Must |

---

## 10. Non-Functional Requirements

### 10.1 Privacy

- No production build shall upload scanned URLs.
- No production build shall upload message bodies, notification text, browsing history, clipboard contents, or QR scan contents.
- No production build shall include third-party analytics or crash-reporting SDKs.
- Permissions must be optional, explainable, and revocable.

### 10.2 Security

- All update packs must be signed and verified locally.
- Update-signing keys must be separated from application-signing keys.
- Product must fail closed if an update pack signature is invalid.
- Product must avoid HTTPS decryption in V1.
- Product must not store raw notification content.

### 10.3 Performance

| Metric | Target |
|---|---|
| Browser URL decision latency | p95 under 150 ms after warmup |
| Native URL decision latency | p95 under 100 ms |
| Android app cold start | Under 3 seconds on mid-range devices |
| Desktop tray app startup | Under 3 seconds |
| Idle CPU usage | Near zero when no scan/update is running |
| Android idle memory | Under 80 MB |
| Desktop idle memory | Under 120 MB |

### 10.4 Reliability

- Product should not block normal browsing if local engine fails, except for known critical blocklist matches already loaded into platform rules.
- Product should retain the last known-good rule/model pack.
- Product should survive interrupted updates.
- Product should work offline with the most recently installed packs.

### 10.5 Accessibility and Localization

- Warning UI must meet WCAG AA contrast expectations.
- Warnings must not rely only on color.
- Text must be understandable by non-technical users.
- Regional languages should be added after V1 core flows stabilize.
- Large text and screen reader support are required for warnings and primary actions.

### 10.6 Licensing

- Dependencies must be compatible with open-sourcing the product.
- Preferred licenses: MIT, Apache-2.0, BSD, ISC, MPL-2.0 where acceptable.
- GPL/AGPL dependencies are not allowed in client-distributed code unless separately approved.
- Attribution requirements must be tracked.

---

## 11. MVP Definition

### 11.1 Browser MVP

The browser MVP is the first release candidate.

Must include:

- Chrome/Edge extension.
- Local URL scanner.
- Local rules and policy pack.
- WASM or native equivalent detection core.
- Warning page for medium/high/critical risk.
- Manual override for high-risk warnings.
- Local allowlist/blocklist.
- Popup paste scanner.
- Signed update-pack support.
- No cloud URL lookup.

MVP success criteria:

- Extension passes store review.
- Detection latency p95 under 150 ms after warmup.
- False positive rate under 0.5% on curated legitimate corpus.
- Detection rate above 95% on curated phishing corpus.
- No critical security issues in release build.
- User testing shows warnings are understandable to non-technical users.

### 11.2 Android MVP

Must include:

- Manual scanner.
- Share-target scanner.
- QR scanner.
- Notification URL scanning with explicit permission.
- Local warning history.
- Signed pack updates.
- No remote analytics or URL upload.

Should include:

- Optional local VPN/DNS domain blocking.

### 11.3 iOS MVP

Must include:

- Manual scanner.
- Share extension.
- QR scanner.

Should include:

- Safari extension/content blocker.
- SMS/MMS filter for unknown senders.

### 11.4 Desktop MVP

Must include:

- Windows tray app.
- Manual scanner.
- Local history and settings.
- Signed updates.

Should include:

- Browser native messaging integration.
- Clipboard scanning with explicit opt-in.

---

## 12. Roadmap

### Phase 0: Product and Architecture Alignment

Duration: 2-4 weeks

Deliverables:

- Final BRD approval.
- Final TAD approval.
- Privacy model.
- Threat model.
- Dependency/license policy.
- UX warning copy and design principles.
- Curated phishing and legitimate URL evaluation corpus.

Exit criteria:

- Offline-first scope approved.
- No external API dependency remains in V1 requirements.
- Platform limitations documented.

### Phase 1: Browser Extension MVP

Duration: 8-12 weeks

Deliverables:

- Chrome/Edge extension.
- Shared detection core.
- Local rule/model pack format.
- Signed update-pack mechanism.
- Warning and override flow.
- Local settings and allow/block list.
- Test suite and release checklist.

Exit criteria:

- Store submission-ready build.
- p95 scan latency under 150 ms.
- No critical dependency CVEs.
- False positive target met on curated corpus.

### Phase 2: Android App

Duration: 10-14 weeks

Deliverables:

- Android app with scanner, share target, QR scanner, notification scanning.
- Rust shared core integration.
- Local settings and history.
- Optional local VPN/DNS blocking if feasibility is confirmed.

Exit criteria:

- Google Play submission-ready build.
- Permission UX validated with users.
- Battery and memory targets met.

### Phase 3: Desktop Companion

Duration: 8-12 weeks

Deliverables:

- Windows desktop tray app.
- Local scanner.
- Optional clipboard scanner.
- Browser companion/native messaging integration.
- Signed desktop updater.

Exit criteria:

- Stable installer.
- Low idle resource usage.
- Browser integration tested.

### Phase 4: iOS Product

Duration: 8-12 weeks

Deliverables:

- iOS scanner app.
- Share extension.
- QR scanner.
- Safari extension/content blocker if approved.
- SMS/MMS filter if approved.

Exit criteria:

- App Store submission-ready build.
- Platform claims reviewed and accurate.

### Phase 5: Regional Intelligence and Localization

Duration: ongoing after MVP

Deliverables:

- India-focused brand allowlists and impersonation patterns.
- Hindi and selected regional language warning strings.
- Regional scam templates.
- Localized onboarding and permission explanations.

---

## 13. KPI Framework

Because the product is standalone and privacy-first, success measurement must avoid hidden telemetry. KPIs should be measured through app-store data, opt-in beta programs, support data, local benchmark testing, synthetic corpora, user studies, and voluntary diagnostics exports.

### 13.1 Product Quality KPIs

| Metric | Target | Measurement Method |
|---|---|---|
| Phishing detection rate | Above 95% | Curated test corpus |
| False positive rate | Under 0.5% | Curated legitimate corpus |
| Browser scan latency | p95 under 150 ms | Local benchmark |
| Native scan latency | p95 under 100 ms | Local benchmark |
| Crash rate | Under 0.5% in beta | Opt-in beta and store signals |
| Critical CVEs | 0 at release | Dependency scanning |
| Warning comprehension | Above 80% users understand risk | User testing |

### 13.2 Privacy and Trust KPIs

| Metric | Target | Measurement Method |
|---|---|---|
| Production URL uploads | 0 | Architecture review and network tests |
| Third-party telemetry SDKs | 0 | Dependency review |
| Permission acceptance after explanation | Above 60% for optional Android notification access | User testing/beta survey |
| Privacy policy clarity | Above 80% comprehension in user test | User testing |

### 13.3 Adoption KPIs

| Metric | Browser MVP Target | Android Target | Desktop/iOS Target |
|---|---|---|---|
| Store approval | Approved | Approved | Approved |
| First-month installs | 10K-50K | 25K-100K | 5K-25K |
| Store rating | Above 4.2 | Above 4.2 | Above 4.0 |
| Support tickets per 10K installs | Under 75/month | Under 100/month | Under 100/month |
| Uninstall reasons understood | Top reasons collected through voluntary surveys | Same | Same |

### 13.4 Business KPIs

| Metric | Target |
|---|---|
| MVP launch readiness | Browser MVP released before expanding to mobile |
| Open-source readiness | License scan clean before public release |
| Regional readiness | India-focused pack available before paid launch |
| Conversion to paid tier | To be evaluated only after free product trust is validated |
| User trust signal | Positive reviews mentioning privacy, clarity, or usefulness |

---

## 14. Monetization Considerations

The product should first build trust. A privacy-first security product can lose credibility if monetization appears to require data collection.

Potential monetization options:

- Free core scanner and browser protection.
- Paid premium for regional language packs, advanced scam packs, QR/history tools, desktop companion, and priority updates.
- One-time lifetime license for privacy-conscious users.
- Optional paid family bundle later, implemented without cloud management unless explicitly re-scoped.

Monetization must not depend on selling user data, tracking browsing, or showing targeted ads.

---

## 15. Compliance and Policy Considerations

- Privacy policy must clearly state local processing and update-only network behavior.
- App-store listings must avoid overclaiming system-wide interception.
- Android notification permission copy must clearly explain what is read and what is not uploaded.
- iOS claims must respect platform limits for SMS, Safari, iMessage, and third-party chat apps.
- Data retention must be user-controllable.
- Open-source license attribution must be included in product settings or documentation.

---

## 16. Risks and Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Offline-only detection misses new phishing domains | User harm | Frequent signed updates, strong heuristics, regional packs |
| False positives block legitimate bank/government sites | Loss of trust | Strong allowlist, conservative thresholds, local user allowlist |
| App-store rejection due to permissions or claims | Launch delay | Platform-specific scope review and accurate wording |
| Android notification permission adoption is low | Reduced mobile coverage | Explain value clearly; keep scanner/share/QR useful without permission |
| iOS limitations reduce perceived usefulness | Lower iOS adoption | Position iOS around Safari, SMS, share, QR, and paste scanning |
| Warning fatigue | Users override too often | Tiered warnings and concrete explanations |
| Update channel compromise | Severe security risk | Strong signing, key separation, rollback, security audits |
| License incompatibility | Blocks open-source release | License scanning and approval gate |

---

## 17. Acceptance Criteria

The BRD is satisfied for V1 when:

1. A browser MVP can scan and warn on phishing URLs locally.
2. The product has no dependency on external URL-scoring APIs.
3. The product has no production telemetry SDKs.
4. Update packs are signed and verified.
5. High-risk links are blocked by default with deliberate override.
6. Warnings explain risk in plain language.
7. Users can manage local allowlists, blocklists, and history.
8. Platform limitations are clearly communicated in product copy.
9. Dependency license review passes for open-source release.
10. Product quality targets are met on curated test corpora.

---

## 18. Open Questions

1. Should the first public launch be Chrome-only or Chrome plus Edge?
2. Should Android local VPN/DNS blocking be included in the first Android release or released after notification/share/QR flows?
3. Which Indian banks, government services, telecom providers, delivery companies, and payment brands should be included in the first regional allowlist?
4. Should beta builds include opt-in diagnostics export, and how should consent be worded?
5. What premium features can be offered without weakening the privacy-first promise?
6. What name and visual identity should be finalized before store submissions?

---

## 19. Conclusion

PhishGuard AI has a clear standalone product opportunity if it stays focused: local link inspection, explainable warnings, browser-first execution, Android companion coverage, and honest platform-specific scope.

The revised BRD intentionally removes cloud backend assumptions from the earlier roadmap. The product should not be built as an API-driven security service. It should be built as a local protection layer with signed updates, strong privacy guarantees, and enough user clarity that even non-technical users can make safer decisions before clicking.
