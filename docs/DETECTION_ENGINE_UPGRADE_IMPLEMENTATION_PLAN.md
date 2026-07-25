# Phishtra Detection Engine Upgrade Implementation Plan

## Purpose

This document defines the recommended implementation plan for upgrading Phishtra's detection engine while preserving the product's core privacy and offline-first guarantees.

The plan is based on the current Phishtra codebase structure and corrects the risks in the external analyst proposal, especially around live network calls, Android privacy boundaries, browser extension feasibility, and frozen shared-core API contracts.

## Core Principle

No runtime scoring path may make a live external network request.

New detection signals must be one of:

1. Derived locally from the URL, page, or device context.
2. Derived from data shipped in signed update packs.
3. Observed passively from platform events already available to Phishtra.

Do not add live `HEAD`, WHOIS, Certificate Transparency, reputation API, screenshot upload, telemetry, or remote model calls to URL scoring.

## Non-Negotiable Constraints

- Scanning must remain local-only and deterministic.
- No scanned URL, browsing history, credential value, screenshot, or page content may be uploaded.
- Rule, model, policy, brand, visual, and threat-intelligence data must be distributed only through signed update packs.
- Android must not inspect encrypted HTTPS content or install a root certificate.
- Android Accessibility usage must remain URL-focused and must not capture passwords, keystrokes, or general screen content.
- Browser extension changes must preserve current performance guardrails around DOM scanning and navigation interception.
- Additive API changes are preferred. Breaking `pg-core` frozen API types requires a version bump and documented migration path.

## Recommended Roadmap

## Sprint 0: Baseline, Policy Lock, and Architecture Contract

### Goal

Establish the guardrails before adding advanced signals.

### Deliverables

- Document the current scan pipeline:
  - `pg-core`
  - `pg-features`
  - `pg-rules`
  - `pg-policy`
  - `pg-ffi`
  - browser extension
  - Android scanner/VPN surfaces
- Confirm privacy gates for:
  - no external network calls in scan path,
  - no telemetry from scan results,
  - no raw credentials or query secrets in logs,
  - no Android screen/input capture beyond current URL-only scope.
- Benchmark current scanner latency:
  - single URL scan,
  - 50 URL batch scan,
  - browser navigation interception,
  - Android JNI scan.
- Define new signal categories without breaking the frozen public API:
  - behavioral,
  - visual,
  - domain age,
  - certificate,
  - model.
- Decide that new detection details flow through existing `matched_signals` and `DecisionReason` structures unless a versioned API change is explicitly approved.

### Exit Criteria

- Baseline performance numbers are recorded.
- No-network privacy tests pass.
- Compatibility rule is documented: additive fields only unless `PG_CORE_API_VERSION` is bumped.

## Sprint 1: Rule-Pack v2 / Multi-Asset Pack Format

### Goal

Create the data transport foundation for all advanced offline signals.

### Deliverables

- Extend signed pack support to carry multiple asset classes:
  - rules,
  - policy config,
  - model weights,
  - brand metadata,
  - visual hashes,
  - structural fingerprints,
  - NRD/CT snapshots.
- Add independent asset versioning inside signed packs.
- Add pack size budget and compatibility checks.
- Add rollback tests for multi-asset packs.
- Keep Ed25519 verification mandatory before activation.

### Design Notes

Do not force every update into one large pack. Support separate signed packs by type, because NRD snapshots, rules, and model weights may update at different cadences.

### Exit Criteria

- Existing rule packs still load.
- New v2 packs verify, stage, activate, and rollback.
- Browser extension and native FFI ignore unknown asset types safely.

## Sprint 2: Offline Brand Registry v2

### Goal

Improve brand impersonation detection without screenshots or ML.

### Deliverables

- Expand brand schema beyond `brand_name`, `keywords`, and `official_domains`.
- Add:
  - regional aliases,
  - known auth domains,
  - legitimate SSO/payment domains,
  - high-value target tier,
  - fuzzy token variants,
  - generic login template exclusions.
- Add local allowlist support for legitimate cross-origin auth flows.
- Keep this data pack-driven.

### Rationale

DOM credential-flow, visual matching, and model scoring all need a stronger brand/auth reference model. This should come before heavier detection layers.

### Exit Criteria

- Existing brand rules still compile.
- Legitimate Google, Microsoft, SSO, payment, and enterprise login flows do not become false positives.
- Regional India brand test coverage improves without broad false-positive regression.

## Sprint 3: Browser DOM Credential-Flow Signal

### Goal

Catch clean-infrastructure phishing pages that lexical URL checks miss.

### Scope

Browser extension only. Do not attempt an Android equivalent in this sprint.

### Deliverables

- Add a content-script credential-flow detector that inspects:
  - password/email inputs,
  - form `action`,
  - submit target,
  - observed `fetch`, `XMLHttpRequest`, or `sendBeacon` destination during submit.
- Detect risk when credential submission targets:
  - a different registrable domain,
  - a raw IP address,
  - a suspicious or newly unknown domain from local data,
  - a domain not in the brand/auth allowlist.
- Do not record field values.
- Do not log passwords, emails, or form payloads.
- Send only structured booleans and domain-level metadata to the background scanner.
- Feed this signal into policy as a local risk signal, not just a UI overlay.

### Constraints

- Reuse existing DOM scanner/batcher patterns.
- Do not introduce multiple competing `MutationObserver` loops.
- Do not store form contents.
- Do not increase navigation timeout failures.

### Exit Criteria

- Detects cloned login pages on clean hosting.
- False positives stay under the agreed threshold on OAuth, SSO, payment, and enterprise login flows.
- Privacy tests confirm no credential values are stored or transmitted.

## Sprint 4: Offline NRD/CT Snapshot Signal

### Goal

Add domain freshness detection without live WHOIS or Certificate Transparency queries.

### Deliverables

- Build an offline/server-side ingestion pipeline outside the client scan path.
- Generate compact signed snapshots containing:
  - newly registered domains,
  - recently issued certificate domains,
  - approximate age buckets.
- Use a Bloom filter, compressed set, or other compact encoding if raw lists are too large.
- Add local lookup support in the detection engine.
- Add policy scoring:
  - domain younger than 7 days: strong suspicion,
  - domain younger than 30 days: moderate suspicion,
  - domain age combines with login, brand, redirect, and credential-flow signals.

### Policy Rule

Domain age alone should not block. It should amplify other suspicious signals.

### Exit Criteria

- Lookup is local and fast.
- Pack size stays within mobile storage and bandwidth budget.
- False-positive behavior is measured, especially for legitimate new startups, campaign pages, and landing pages.

## Sprint 5: Passive Redirect Intelligence

### Goal

Improve redirect detection without violating the offline policy.

### Explicit Replacement for Live Redirect Following

Do not implement live `HEAD` or `GET` redirect-chain following in `pg-core`.

Use:

- browser-observed redirect chains from platform navigation events where available,
- static redirector unwrapping for known services,
- query-parameter redirect target extraction,
- local redirector rule packs,
- Android DNS/SNI observations already available from the VPN path.

### Deliverables

- Store temporary, local-only redirect chain metadata per browser navigation.
- Score the final observed destination when the browser provides it.
- Score suspicious mismatch between clicked/displayed URL and final committed domain.
- Add explanation text such as:
  - "This link passed through a redirector and ended on an unrelated domain."

### Exit Criteria

- No live network call is introduced.
- Redirect abuse test set improves.
- No added blocking latency from network requests.

## Sprint 6: Structural Login Fingerprints

### Goal

Catch clone pages using DOM structure without screenshots.

### Deliverables

- Generate local structural fingerprints from login pages:
  - form count,
  - input types,
  - field order,
  - submit button placement,
  - label patterns,
  - DOM shape hash.
- Compare against signed brand structural fingerprints.
- Add generic-template exclusion list.
- Gate scoring behind credential-flow or login-form presence.

### Rationale

Structural fingerprints are cheaper, more privacy-friendly, and easier to run than screenshot perceptual hashing.

### Exit Criteria

- Detects cloned login pages where domain signals are clean.
- Generic login templates do not trigger blocking by themselves.
- Runs cheaply in the browser extension.

## Sprint 7: Visual Similarity, Experimental and Gated

### Goal

Add pHash/dHash visual similarity only where privacy and performance are acceptable.

### Scope

- Browser extension experimental first.
- Android out of scope unless separately approved.

### Deliverables

- Use local-only screenshot or rendered element capture if the browser permission model allows it.
- Hash image data in memory.
- Discard image bytes immediately.
- Compare only the hash against a signed brand corpus.
- Trigger only when:
  - page has a credential form,
  - domain is not official for the claimed brand,
  - user is on a top-level page,
  - CPU/battery budget allows.
- Add explicit privacy tests:
  - no image persistence,
  - no image upload,
  - no image logging.

### Risks

- May require additional browser permission such as page capture.
- Store review may scrutinize screenshot access.
- User disclosure may need updating.

### Exit Criteria

- Feature flag is off by default until privacy and performance sign-off.
- Measurable recall lift on visual clone corpus.
- Screenshot bytes are never stored beyond transient memory.

## Sprint 8: On-Device Model Scoring, Advisory First

### Goal

Use ML to generalize beyond hand-authored rules without allowing it to dominate decisions initially.

### Deliverables

- Wire `pg-model` into the actual `pg-core::Scanner` scan path.
- Feed model output into policy as a `Model` signal.
- Start with a lightweight classical model:
  - logistic regression,
  - gradient boosted trees,
  - or compact feature-weight model.
- Avoid ONNX Runtime unless size and performance justify it.
- Ship model weights through signed pack v2.
- Use extracted features and local signals only.
- Do not use raw URLs, credential values, screenshots, or telemetry.

### Initial Policy

- Model output is advisory.
- It may raise Low to Medium, or Medium to High, when supported by other signals.
- It should not create Critical by itself in the first release.

### Exit Criteria

- Recall improves on held-out clean-infrastructure phishing tests.
- Legitimate corpus false positives do not regress.
- Inference is deterministic across platforms.
- Model rollback works.

## Sprint 9: Android VPN/SNI Hardening and Cert Signal

### Goal

Improve Android network-level protection without HTTPS decryption.

### Deliverables

- Keep Android scope passive:
  - DNS query domain,
  - TLS SNI,
  - ECH/QUIC/DoH bypass handling already present,
  - certificate metadata only if available without MITM.
- Do not inspect encrypted HTTPS content.
- Do not add root certificate or MITM behavior.
- Add local domain-age/CT snapshot lookup to SNI/domain events.
- Use cert freshness only where reliably available.

### Exit Criteria

- No Google Play policy conflict.
- No packet payload logging.
- Battery impact is measured.
- Existing VPN lifecycle tests still pass.

## Sprint 10: Cross-Platform Policy Tuning

### Goal

Make the new signals coherent across platform surfaces.

### Deliverables

- Retune `pg-policy` scoring with new signal weights.
- Define signal combination rules:
  - credential-flow plus brand mismatch is strong,
  - NRD plus credential-flow is strong,
  - visual match plus unrelated domain is strong,
  - NRD alone is weak,
  - ML alone is advisory,
  - generic structure alone is weak.
- Update explanations:
  - "This page asks for credentials and submits them to an unrelated domain."
  - "This domain appears newly registered and is hosting a login page."
  - "This page visually resembles a known brand login page but is not on an official domain."
- Preserve user allowlist behavior, while critical official block and malware rules still override user allowlist.

### Exit Criteria

- Warning explanations are clear.
- User-facing reasons are not overly technical.
- False-positive audit passes.

## Sprint 11: Adversarial Validation

### Goal

Prove that the upgraded engine closes the intended detection gaps before commercial launch.

### Test Sets

- Clean-infrastructure phishing:
  - GitHub Pages,
  - Cloudflare Pages,
  - Firebase,
  - Vercel,
  - Netlify.
- Simulated AiTM-style flows in a legal lab environment.
- Brand clone pages.
- Redirector abuse.
- Fresh-domain phishing.
- Legitimate SSO/payment corpus.
- Regional India banking, UPI, government, and utility scam corpus.

### Metrics

- Recall uplift versus current baseline.
- False-positive rate.
- p95 scan latency.
- Browser navigation timeout rate.
- Android battery delta.
- Pack size.
- Rollback reliability.

### Exit Criteria

- Go/no-go report is written.
- Launch-blocking false positives are fixed.
- Feature flags are set appropriately.

## Recommended Implementation Order

1. Rule-pack v2.
2. Brand/auth registry v2.
3. Browser DOM credential-flow signal.
4. Offline NRD/CT snapshot.
5. Passive redirect intelligence.
6. Structural fingerprints.
7. Advisory ML.
8. Visual hashing only after privacy and performance sign-off.

## Explicit Non-Goals

- No live redirect-chain following from `pg-core`.
- No live WHOIS, CT, or reputation lookups during scoring.
- No Android credential-form inspection across arbitrary apps.
- No HTTPS MITM, root certificate installation, or encrypted-content inspection.
- No screenshot upload or remote visual analysis.
- No model inference through a remote service.
- No telemetry-based retraining loop from user browsing data.

## Final Position

This plan preserves Phishtra's core promise: private, offline, explainable phishing detection.

It meaningfully upgrades detection against clean-infrastructure phishing, fresh domains, credential clones, and targeted impersonation while avoiding the dangerous parts of the external plan: live redirect requests, broad Android credential inspection, premature screenshot hashing, and overconfident ML blocking.
