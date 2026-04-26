# Enhancement Recommendations: BRD, TAD & Implementation Plan Alignment Review

**Review Date:** April 26, 2026  
**Documents Reviewed:**
- `BUSINESS_REQUIREMENTS_DOCUMENT.md` (BRD) v1.0
- `TECHNICAL_ARCHITECTURE_DOCUMENT.md` (TAD) v1.0
- `IMPLEMENTATION_PLAN.md` v1.0

---

## Summary

The three documents are **substantially aligned** on the core principles: offline-first, privacy-first, Rust shared core, browser MVP priority, signed update packs, and explainable warnings. No fundamental contradictions were found.

**Review Status:** All 20 gaps have been reviewed. Decisions have been incorporated into the BRD, TAD, and Implementation Plan documents. The table below shows the current status of each item.

---

## Decision Log

| # | Issue | Decision | Status |
|---|---|---|---|
| 1 | ML Strategy Ambiguity | **Option B:** V1 includes classical ML. Sprint 4.5 added for `pg-model` with trained lexical model. `models/training/` pipeline sprint added. | ✅ Resolved & Documented |
| 2 | Android VPN/DNS Scope | **Content scanning only.** No traffic monitoring. App scans URLs extracted from notifications, clipboard, QR codes, and shared content after receipt. VPN/DNS traffic monitoring excluded from V1. | ✅ Resolved & Documented |
| 3 | Crash Visibility Strategy | **No user crash data collected.** Internal QC environment used for simulation and testing. Production crash visibility achieved through beta feedback, store signals, and voluntary diagnostics. | ✅ Resolved & Documented |
| 4 | Desktop Linux Scope | **Deferred to V2.** Windows-only for desktop V1. Updated BRD FR-039 from "should" to "could" for Linux/macOS. | ✅ Resolved & Documented |
| 5 | Browser Pack Updates | **Option C:** Ship packs through app-store extension updates. Bundled with app updates (less frequent but simpler, no external service needed). | ✅ Resolved & Documented |
| 6 | iOS Safari Extension | **Decision by Sprint 18.** User will evaluate feasibility and approve/decline before Sprint 18 completes. | 🔄 Pending (Decision by Sprint 18) |
| 7 | Security/Privacy Hardening Sprints | **All three added:** Sprint 10b (Browser hardening), Sprint 14b (Android hardening), Sprint 22 expanded (Cross-platform security audit). | ✅ Resolved & Documented |
| 8 | Pricing/Monetization | **30-day free trial, then one-time fee.** Scan history report shown to user at trial end to demonstrate value. No cloud data upload. | ✅ Resolved & Documented |
| 9 | Scan History Data Model | **Kept on device.** Stores: normalized host, registrable domain, risk level, action, timestamp, reason codes. Full raw URLs not stored. User can generate report locally. | ✅ Resolved & Documented |
| 10 | Onboarding Flow | **Implemented across all platforms.** Desktop includes 30-45 second educational video before permission prompts. Browser and Android also include permission education. | ✅ Resolved & Documented |
| 11 | DNR Rule Limits | **No artificial limits.** Rules will be as comprehensive as possible within Manifest V3 constraints. | ✅ Resolved & Documented |
| 12 | UniFFI License Compatibility | **Agreed.** Needs formal review. Alternative: hand-written JNI/C ABI if MPL-2.0 is rejected. | ⏳ To Review |
| 13 | idna Crate Security Testing | **Agreed.** Added explicit IDN security test requirements (homograph pairs, Unicode normalization, mixed-script domains, version pinning, CVE monitoring). | ✅ Resolved & Documented |
| 14 | Incident Response Plan | **Deferred to Sprint 10.** Will be addressed before public release. | 🔄 Pending (Sprint 10) |
| 15 | Browser Multi-Version Testing | **Agreed.** Test matrix: Chrome stable + beta, Edge stable, Firefox stable (when supported), Safari stable (when supported). | ✅ Resolved & Documented |
| 16 | Android Fragmentation Testing | **Agreed.** Minimum SDK, target SDK, manufacturer-specific behavior notes defined. | ✅ Resolved & Documented |
| 17 | Desktop-Browser Integration Planning | **Agreed.** Brought to earlier sprint. Native messaging protocol defined in Sprint 7 alongside extension scaffold. | ✅ Resolved & Documented |
| 18 | Regional Pack Timing | **Scope changed.** App is universal (not India-focused). Sprint 20 converted to universal scam pack covering global patterns. | ✅ Resolved & Documented |
| 19 | Documentation Link Maintenance | **Deferred.** Decision postponed to a later date. | 🔄 Pending |
| 20 | Windows ARM64 | **Agreed.** ARM64 support to be decided: either V1 or deferred. Rust core cross-compilation to `aarch64-pc-windows-msvc` to be evaluated. | ✅ Resolved & Documented |


---

## 🔴 Critical Alignment Gaps

### 1. ML Model Strategy Ambiguity (V1 vs. V2)

| Document | Stance |
|---|---|
| **BRD** (FR-008) | "Product **should** support offline ML scoring as one signal in the decision policy." |
| **TAD** (§6.5) | "Primary model: gradient-boosted tree or logistic model... Avoid large transformer models in browser V1." Recommends `tract` or ONNX Runtime. |
| **Implementation Plan** (§Sprint 4) | "ModelScoreProvider trait and NoModelScoreProvider implementation so future model work can plug in." No dedicated ML model training/export sprint exists. |

**Gap:** The BRD says ML is a "should" (indicating V1 intent). The TAD gives specific ML recommendations. But the Implementation Plan explicitly implements only a **no-op placeholder** and defers all ML work. This means V1 ships with rules-only detection — which contradicts the BRD's expectation.

**Recommendation:** Decide and document explicitly:
- **Option A:** V1 is rules-only (update BRD FR-008 to "could" or "V2"). Add an explicit sprint for ML model training and integration.
- **Option B:** V1 includes classical ML (add Sprint 4.5 or extend Sprint 4 to implement `pg-model` with a trained lexical model). Add a `models/training/` pipeline sprint.

**Affected Documents:** BRD (FR-008), TAD (§6.5), Implementation Plan (§Sprint 4, §12 Open Decision #5)

---

### 2. Android Local VPN/DNS: Scope Mismatch

| Document | Stance |
|---|---|
| **BRD** (FR-030) | "Android app **should** provide optional local VPN/DNS domain blocking." |
| **TAD** (§7.2) | Lists local VPN/DNS as a core responsibility. |
| **Implementation Plan** (§Sprint 12, §Open Decision #6) | "Research and prototype optional local VPN/DNS blocking... **Include only if approved.** " |

**Gap:** The BRD and TAD present local VPN/DNS as a committed "should" feature. The Implementation Plan downgrades it to a research task with uncertain delivery. This creates a scope expectation mismatch.

**Recommendation:** Align the three documents:
- Either commit to VPN/DNS in V1 Android (update Implementation Plan) — requiring dedicated VPN/DNS sprint tasks with testing, battery profiling, and store policy review
- Or explicitly defer it to V2 (update BRD FR-030 to "could" and TAD to "research only for V1")

**Affected Documents:** BRD (FR-030), TAD (§7.2), Implementation Plan (§Sprint 12, §Open Decision #6)

---

### 3. Production Crash Visibility Strategy Missing

| Document | Stance |
|---|---|
| **BRD** (§4.2 Non-Goal #3) | "No Firebase, Crashlytics, remote analytics SDKs... in production builds." |
| **TAD** (§15) | "App crashes recorded locally where platform permits." |
| **Implementation Plan** | No dedicated crash-reporting strategy or mechanism defined anywhere. |

**Gap:** The product will have **zero visibility into production crashes**. The BRD correctly prohibits third-party crash SDKs, but neither the TAD nor Implementation Plan defines how the team will know about crashes, diagnose them, or prioritize fixes. This is a significant quality risk.

**Recommendation:** Add a crash-reporting design decision:
- **Browser:** Use browser extension error logging to local storage + optional voluntary upload flow
- **Android:** Use `Application.getAndroidProcess().getMyPid()` + local crash log with user-consented export
- **Desktop:** Write crash dumps locally; include in diagnostics export
- Define a crash review process using voluntary diagnostics, beta feedback, and store crash data where available

**Affected Documents:** TAD (§15), Implementation Plan (add Sprint 10/14/17 crash handling tasks)

---

## 🟡 Moderate Alignment Gaps

### 4. Desktop Linux: Vague Scope, No Sprint Time

| Document | Stance |
|---|---|
| **BRD** (FR-039) | "Desktop app **should** support macOS and Linux after Windows MVP." |
| **TAD** (§7.4) | Lists "Ubuntu LTS and other major Linux distributions where feasible." |
| **Implementation Plan** (§Sprint 15) | "Add Windows-first build configuration." No Linux sprint, installer, or exit criteria defined. |

**Gap:** Linux is mentioned but never planned. No Linux installer requirements, testing criteria, or distribution method (Snap, Flatpak, .deb, AppImage) is decided.

**Recommendation:** Either commit to Linux scope with concrete sprint tasks (installer, testing, CI), or update BRD FR-039 to "could" and set a V2 expectation.

**Affected Documents:** BRD (FR-039), TAD (§7.4), Implementation Plan (§Sprint 15-17)

---

### 5. Browser Extension Production Updates Without a Backend

| Document | Stance |
|---|---|
| **BRD** (FR-045-049) | Signed rule/model/policy pack updates required. |
| **TAD** (§8.3) | Defines update manifest, Ed25519 signatures, staging, rollback. |
| **Implementation Plan** (§Sprint 5, §Sprint 9) | Sprint 5 builds `pg-update` crate. Sprint 9 has "update-pack import/activation UI for local testing." |

**Gap:** The Implementation Plan only creates a **dev/test UI** for manual pack import. In production, how does a browser extension discover, download, and verify new packs without a backend service? MV3 extensions cannot arbitrarily fetch binaries. The update channel architecture is defined in TAD but never implemented for browser.

**Recommendation:** Define the production update mechanism:
- **Option A:** Bundle base packs with extension; use extension's built-in update mechanism (`update_url` in manifest) for pack updates
- **Option B:** Use a minimal update service (static file hosting + signed manifest) — but BRD prohibits "cloud services"
- **Option C:** Ship packs through app-store extension updates (less frequent but simpler)
- Document the decision and update Implementation Plan Sprint 10 or add a new sprint for production update infrastructure

**Affected Documents:** TAD (§8.3), Implementation Plan (§Sprint 5, §9, §10)

---

### 6. iOS Safari Extension Commitment Level

| Document | Stance |
|---|---|
| **BRD** (FR-035) | "iOS app **should** support Safari extension/content blocker." |
| **TAD** (§7.3) | "V1 iOS recommendation: Safari extension/content blocker." But also notes "Network Extension entitlement feasibility needs research." |
| **Implementation Plan** (§Sprint 19) | "Implement Safari extension/content blocker **if approved.** " |

**Gap:** The BRD's "should" and the TAD's recommendation imply inclusion. The Implementation Plan's "if approved" introduces uncertainty. The approval criteria are undefined — who approves, based on what?

**Recommendation:** Define the approval gate:
- What specific platform research is needed (Apple entitlement review, store policy check, technical prototype?)
- Who makes the decision and by when (before Sprint 18 ends?)
- Update BRD or Implementation Plan to reflect the actual commitment level

**Affected Documents:** BRD (FR-035), TAD (§7.3), Implementation Plan (§Sprint 19)

---

### 7. No Dedicated Security / Privacy Review Sprint

| Document | Stance |
|---|---|
| **BRD** (§17 Acceptance Criteria) | Requires security review, license scan, privacy validation. |
| **TAD** (§9, §10) | Defines security and privacy architecture. |
| **Implementation Plan** | Security/privacy mentioned in Definition of Done and CI gates, but no dedicated sprint for pen testing, threat model validation, privacy model audit, or security review. |

**Gap:** Security and privacy tasks are distributed as subtasks across sprints (e.g., pack signing in Sprint 5, diagnostics in Sprint 6). There is no dedicated hardening phase where the full system is reviewed end-to-end. This risks late discovery of systemic issues.

**Recommendation:** Add one or more dedicated hardening sprints:
- **Sprint 10b (after Browser MVP hardening):** Browser extension security review, permission scope review, store policy review, privacy architecture review
- **Sprint 14b (after Android hardening):** Android security review, permission UX audit, data flow review
- **Sprint 22 (Cross-Platform):** Full system security audit, pen testing, privacy model validation, threat model update

**Affected Documents:** Implementation Plan (add hardening sprints between current Sprints 10/14 and 22)

---

### 8. Pricing/Monetization Not Reflected in Architecture

| Document | Stance |
|---|---|
| **BRD** (§14) | Discusses free core + paid premium model. |
| **TAD** | No mention of feature tiers or monetization. |
| **Implementation Plan** | No mention of feature tiers or monetization. |

**Gap:** Architecture decisions determine what can be monetized. If the shared core contains all features, platform apps can't differentiate between free and paid. If premium features are added later, architecture rework may be needed.

**Recommendation:** Even if monetization is post-MVP, document architectural guardrails:
- Define which features are free (core URL scanning, browser protection) vs. potentially premium (regional packs, advanced history, desktop companion)
- Ensure the pack system can support entitlement-gated features
- Add an architecture decision record (ADR) for monetization strategy

**Affected Documents:** TAD (add §Monetization Architecture), Implementation Plan (add note in §12 Open Decisions)

---

## 🔵 Minor Gaps & Improvement Suggestions

### 9. Scan History Privacy: What Gets Stored?

**Issue:** BRD (FR-055) says "redact sensitive fields in diagnostics." But what exactly is stored in scan history? The raw URL? Only the domain? Only risk level? This isn't defined in TAD or Implementation Plan.

**Recommendation:** Define the scan history data model explicitly:
- Store: normalized host, registrable domain, risk level, action taken, timestamp, reason codes
- Do NOT store: full raw URL, query parameters, fragment, user credentials
- Add a privacy note in TAD §8.1 and implement in `pg-storage`

---

### 10. Onboarding Flow Not Addressed

**Issue:** The product requires multiple permissions (notification access, clipboard, VPN, etc.). The BRD describes user journeys but not onboarding. Neither TAD nor Implementation Plan has an onboarding sprint or UX design for first-run experience.

**Recommendation:** Add onboarding as a design requirement and Implementation Plan task:
- Browser: welcome screen explaining privacy, local processing, permissions
- Android: permission education sequence (notification, QR camera, clipboard)
- Desktop: first-launch setup, opt-in prompts

---

### 11. Manifest V3 DNR Rule Limit Strategy Missing

**Issue:** TAD (§7.1) notes DNR rule limits exist. But no document specifies:
- How many DNR rules will be allocated for static vs. dynamic vs. session
- How rule priority is determined when packs exceed limits
- What falls back to WASM-only scanning vs. DNR

**Recommendation:** Define DNR budget allocation:
- Document static rule limit (Chrome: 30K static + 5K dynamic + 5K session)
- Define rule priority tiers (critical → DNR static, high-confidence → DNR dynamic, rest → WASM)
- Add DNR budget monitoring to CI

---

### 12. UniFFI License Compatibility Not Reviewed

**Issue:** TAD recommends UniFFI (MPL-2.0) for Rust bridge on Android/iOS. BRD (§10.6) says "GPL/AGPL dependencies are not allowed." MPL-2.0 is a weak copyleft — it's generally considered compatible with proprietary/OSS distribution if the MPL files remain under MPL. But this needs explicit approval.

**Recommendation:** Add a license compatibility note for UniFFI MPL-2.0 in DEPENDENCY_POLICY.md. Alternatives if MPL-2.0 is rejected: hand-written JNI/C ABI.

---

### 13. idna Crate Security Testing

**Issue:** The `idna` Rust crate has had parsing behavior changes and past CVEs related to Unicode domain handling. The Implementation Plan doesn't call out specific IDN/punycode security testing needs beyond basic functionality.

**Recommendation:** Add explicit IDN security test requirements:
- Test with known malicious homograph pairs (e.g., "paypal.com" with Cyrillic 'а')
- Test Unicode normalization edge cases (NFKC vs. NFC)
- Test very long IDN labels
- Test mixed-script domain handling
- Pin the `idna` crate version and add CVE monitoring

---

### 14. Incident Response / Vulnerability Disclosure Plan

**Issue:** BRD (§16) lists "Update channel compromise" as a risk. TAD mentions key separation. But there is no incident response plan documented — what happens if a signed pack is compromised? How are vulnerabilities disclosed? SECURITY.md exists but is a placeholder.

**Recommendation:** Define:
- Vulnerability disclosure policy (email, PGP key, response SLA)
- Incident response playbook for pack compromise (key rotation, revocation, forced update)
- Security contact in SECURITY.md
- Add a sprint task to finalize SECURITY.md content

---

### 15. Browser Multi-Version Testing Strategy Missing

**Issue:** Implementation Plan has extensive test requirements but doesn't address testing across browser versions (Chrome stable/beta/canary, Edge, Firefox, Safari). Browser extension APIs differ between versions and sometimes break between updates.

**Recommendation:** Define browser test matrix:
- Chrome: latest stable + beta
- Edge: latest stable
- Firefox: latest stable (when supported)
- Safari: latest stable (when supported)
- Add cross-browser CI where practical

---

### 16. Android Fragmentation Testing Missing

**Issue:** Android spans multiple OS versions (Android 10-15+), manufacturers (Samsung, Xiaomi, Oppo, etc.), and custom ROMs. Notification behavior, VPN behavior, and QR scanning vary. No test strategy addresses this.

**Recommendation:** Define Android test device/emulator matrix:
- Minimum SDK version (API level to support)
- Target SDK version
- Manufacturer-specific behavior notes (Samsung notification handling, Xiaomi battery optimization)
- Add device farm or emulator CI where practical

---

### 17. Desktop Browser Integration Not Planned from Start

**Issue:** TAD describes browser extension ↔ desktop native messaging integration. But the browser extension is architected in Sprints 7-10 as standalone, and desktop native messaging is built in Sprint 16. The extension may need architectural changes later to support desktop bridging.

**Recommendation:** Plan the browser-desktop bridge message contract early (Sprint 7):
- Define the native messaging protocol spec (even if desktop isn't built yet)
- Ensure the extension's scan service can route through either WASM (standalone) or native messaging (desktop-connected)
- Add a feature flag or config for desktop integration mode

---

### 18. Regional Pack Timing Disconnect

**Issue:** BRD Phase 5 positions regional intelligence as "ongoing after MVP." Implementation Plan Sprint 20 schedules it after iOS (Phase 5). But India-focus is mentioned as a key differentiator throughout all documents. If India specialization is critical for market positioning, it should not be the last sprint.

**Recommendation:** Move or parallelize regional pack work:
- Start India brand allowlist curation during Phase 0 (Product Alignment)
- Build regional corpus during Sprint 0/Fixture creation
- Release regional pack as early as Sprint 10 (alongside browser MVP) or Sprint 14 (alongside Android MVP)
- Position as a strength, not an afterthought

---

### 19. Documentation Link Maintenance

**Issue:** Some BRD sections reference external URLs (APWG, FBI IC3 in BRD §6.1, TAD §20). These are useful for context but may become stale. No document refresh cadence is defined.

**Recommendation:** Add a document maintenance policy:
- Annual review of external references
- Update statistics if cited data is more than 12 months old
- Add "Last Reviewed" date to all docs

---

### 20. Missing: Windows ARM64 Support

**Issue:** TAD targets Windows 10/11 but doesn't specify x86_64 vs. ARM64. With the rise of Snapdragon X laptops and Surface Pro ARM, ignoring ARM64 may limit desktop adoption.

**Recommendation:** Decide and document:
- Is ARM64 supported at V1 or deferred?
- If supported, ensure Rust core cross-compiles to `aarch64-pc-windows-msvc`
- Add ARM64 CI or at least manual build verification

---

## Summary Table

| # | Issue | Severity | Primary Document to Fix |
|---|---|---|---|
| 1 | ML Strategy Ambiguity (V1 placeholder vs. BRD expectation) | 🔴 Critical | BRD (FR-008), Implementation Plan |
| 2 | Android VPN/DNS committed vs. research-only | 🔴 Critical | BRD (FR-030), Implementation Plan |
| 3 | No crash visibility strategy | 🔴 Critical | TAD, Implementation Plan |
| 4 | Desktop Linux unscheduled despite "should" | 🟡 Moderate | BRD (FR-039), Implementation Plan |
| 5 | Browser pack updates have no production mechanism | 🟡 Moderate | Implementation Plan (§Sprint 10) |
| 6 | iOS Safari extension commitment level unclear | 🟡 Moderate | BRD (FR-035), Implementation Plan |
| 7 | No dedicated security/privacy review sprint | 🟡 Moderate | Implementation Plan |
| 8 | Pricing/model not reflected in architecture | 🟡 Moderate | TAD, Implementation Plan |
| 9 | Scan history data model undefined | 🔵 Minor | TAD, pg-storage |
| 10 | Onboarding flow absent from all documents | 🔵 Minor | All three |
| 11 | DNR rule limit strategy not defined | 🔵 Minor | TAD, Implementation Plan |
| 12 | UniFFI license compatibility unapproved | 🔵 Minor | DEPENDENCY_POLICY.md |
| 13 | idna crate security testing requirements missing | 🔵 Minor | Implementation Plan (§Sprint 1) |
| 14 | Incident response / vulnerability disclosure plan missing | 🔵 Minor | SECURITY.md |
| 15 | Browser multi-version test matrix undefined | 🔵 Minor | Implementation Plan |
| 16 | Android fragmentation test strategy undefined | 🔵 Minor | Implementation Plan |
| 17 | Desktop-browser integration planned too late | 🔵 Minor | Implementation Plan (§Sprint 7) |
| 18 | Regional pack timing may be too late for market positioning | 🔵 Minor | Implementation Plan (§Sprint 20) |
| 19 | Documentation refresh cadence undefined | 🔵 Minor | All three |
| 20 | Windows ARM64 support undecided | 🔵 Minor | TAD (§7.4) |

---

## Conclusion

The BRD, TAD, and Implementation Plan form a **well-structured, consistent foundation** for building PhishGuard AI. The core design decisions — offline-first, Rust shared core, browser MVP priority, signed updates, explainable warnings — are correctly aligned across all three documents.

The most critical improvements are:

1. **Decide the ML strategy** — rules-only V1 or classical ML V1 — and align BRD FR-008 with the Implementation Plan accordingly.
2. **Commit or defer Android VPN/DNS** — the current mismatch between "should provide" and "research only" will cause scope issues.
3. **Define crash visibility** — without it, production quality will be invisible.
4. **Add security/privacy hardening sprints** — distributed subtasks risk missing systemic issues.
5. **Define the production update mechanism for browser extension packs** — current plan only covers dev/test workflows.

These enhancements would strengthen the documents' alignment and reduce execution risk without changing the product's core vision.
