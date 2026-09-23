# Phishtra Technical Architecture & Data Flow Specification

This document details the high-level technical architecture, memory safety guarantees, and data flows of the Phishtra Zero-Trust Anti-Phishing ecosystem.

---

## 1. System Architecture Overview

Phishtra operates on a **local-first detection architecture**. No raw user browsing URLs, page content, email text, or keystrokes are transmitted to cloud servers. All threat evaluation occurs locally on the user device within compiled Rust micro-modules (`crates/pg-core`).

```
+-------------------------------------------------------------------------------+
|                             Client Protection Interfaces                      |
|                                                                               |
|  [ Browser Extension (MV3) ]   [ Android App (VPN/Service) ]   [ Desktop Host ] |
+----------------───────────────────────┬───────────────────────────────────────+
                                        │
                                        │ Native FFI / WASM IPC
                                        v
+-------------------------------------------------------------------------------+
|                           Rust Core Engine (`pg-core`)                        |
|                                                                               |
|   ┌─────────────┐   ┌─────────────┐   ┌─────────────┐   ┌─────────────┐       |
|   │   pg-url    │   │ pg-features │   │  pg-rules   │   │  pg-policy  │       |
|   └─────────────┘   └─────────────┘   └─────────────┘   └─────────────┘       |
+----------------───────────────────────┬───────────────────────────────────────+
                                        │
                                        v
+-------------------------------------------------------------------------------+
|                            Explanation & UI Overlays                          |
|                                                                               |
|               [ Shadow DOM Overlay ]       [ Threat Badge Floating Card ]     |
+-------------------------------------------------------------------------------+
```

---

## 2. Low-Latency Pipeline Design

1. **Pre-Click Interception**: Anchor tags (`<a>`) are intercepted on mouse hover (`pointerover`) or focus events.
2. **URL Normalization**: `pg-url` strips tracking parameters (`utm_*`, `gclid`), converts IDN homographs from Punycode to Unicode, and canonicalizes hostname paths.
3. **Feature Extraction**:
   - Shannon Entropy calculation over domain label tokens.
   - Levenshtein & Visual Distance comparisons against top brand dictionaries.
   - Heuristic NLP urgency keyword scoring (`verify-login`, `account-suspended`).
4. **Rulepack Match**: Fast Aho-Corasick string matching against compiled, signed `.pack` binary rules.
5. **Verdict Policy Resolution**: `pg-policy` determines final action (PASS, WARN, BLOCK) based on precedence rules.

---

## 3. Threat Model & Privacy Boundary

- **Threat Vectors Mitigated**: Deceptive brand homographs, credential harvest forms, zero-day spear phishing links, malicious notification redirects.
- **Privacy Guarantees**: Zero remote telemetry, zero analytics tracking, fully offline scanner execution.
