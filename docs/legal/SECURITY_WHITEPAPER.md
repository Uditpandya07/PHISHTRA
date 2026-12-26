# Phishtra Enterprise Security Architecture & Compliance Whitepaper

**Document Version:** 2.4-Technical  
**Target Audience:** Chief Information Security Officers (CISOs), Enterprise Security Architects, Compliance Auditors  
**Security Classification:** Public Technical Specification  

---

## 1. Executive Security Summary

Phishtra represents a new paradigm in client-side phishing mitigation. Traditional Secure Web Gateways (SWGs) and DNS firewalls create critical security vulnerabilities:
1. **Privacy & Compliance Exposure:** Decrypting and inspecting employee HTTPS traffic exposes corporate credentials, medical history (HIPAA), and PII to third-party cloud aggregators.
2. **Single Point of Failure:** Cloud outages directly disrupt end-user connectivity.
3. **Latency:** Network round-trips to distant cloud proxies add 80–300 ms to page load times.

Phishtra solves these challenges through **Local Deterministic Zero-Trust Execution**:
- The detection engine is authored in memory-safe **Rust** (`crates/*`).
- It compiles to **WebAssembly (WASM)** for browsers, **JNI** for Android, **C-ABI** for iOS, and a native **Tauri** desktop binary for Windows.
- Heuristic and probabilistic evaluations execute in `< 1 ms` in memory without initiating external network connections.

---

## 2. Core Detection Pipeline & Algorithmic Foundations

```text
Incoming Target (URL / File / QR Code)
       │
       ▼
┌────────────────────────────────────────────────────────┐
│ Phase 1: Normalization & Lexical Decomposition         │
│ - pg-url: RFC 3986 URL parsing & canonicalization       │
│ - IDN / Punycode resolution, Homograph mapping         │
│ - Multi-layer redirect path unrolling                  │
└───────────────────────┬────────────────────────────────┘
                        │
                        ▼
┌────────────────────────────────────────────────────────┐
│ Phase 2: Feature Extraction (pg-features)              │
│ - Leet-speak normalization & brand impersonation trees │
│ - Token entropy, suspicious TLDs, IP literal check     │
│ - Shannon entropy & Blake3 cryptographic digests       │
└───────────────────────┬────────────────────────────────┘
                        │
                        ▼
┌────────────────────────────────────────────────────────┐
│ Phase 3: Signed Rulepack Matching (pg-rules)           │
│ - Ed25519 verified binary rules.pack                   │
│ - Regex, token subset, and brand dictionary rules      │
└───────────────────────┬────────────────────────────────┘
                        │
                        ▼
┌────────────────────────────────────────────────────────┐
│ Phase 4: Probabilistic Aggregation (pg-policy)         │
│ - Noisy-OR Model: P(Threat) = 1 - ∏(1 - p_i)           │
│ - Signal precedence & override requirements            │
│ - Verdict: Allow / Passive Notice / Warn / Block       │
└───────────────────────┬────────────────────────────────┘
                        │
                        ▼
┌────────────────────────────────────────────────────────┐
│ Phase 5: Structured Explainability (pg-explain)        │
│ - Transparent reason codes (e.g., ip_literal_host)     │
│ - Zero-jank 60 FPS badge injection on endpoint        │
└────────────────────────────────────────────────────────┘
```

---

## 3. Cryptographic Framework & Key Management

### 3.1 Ed25519 Digital Signatures
All threat rulepacks distributed to endpoints are signed using an Ed25519 private signing key:
- **Public Key:** `0ad36d3ae16f5f3f1a9ff3a221e4dcaaa59f836a676228129c0a6b620b6038e6`
- **Tamper Protection:** Any altered byte in `rules.pack` causes the cryptographic hash check to fail instantly, reverting the engine safely to bundled immutable base rules.

### 3.2 Blake3 & Shannon Entropy
Binary file analysis uses the Blake3 cryptographic hashing algorithm (yielding 256-bit digests at multiple GB/s throughput) combined with Shannon entropy evaluation:
$$H(X) = -\sum_{i=1}^{n} P(x_i) \log_2 P(x_i)$$
Entropies exceeding 7.2 / 8.0 immediately flag packed or obfuscated malicious payloads.

---

## 4. Compliance & Regulatory Controls Mapping

| Framework | Control | Phishtra Implementation Status |
|---|---|---|
| **SOC 2 Type II** | CC6.1, CC6.6 (Logical Access, Perimeter Security) | Zero-trust endpoint isolation; Ed25519 token authentication. |
| **SOC 2 Type II** | CC6.7 (Transmission Data Protection) | Zero data transmission of user browsing; TLS 1.3 for licensing. |
| **ISO/IEC 27001:2022** | A.8.7 (Protection against malware) | Pre-click heuristic URL and binary entropy detection. |
| **ISO/IEC 27001:2022** | A.8.24 (Use of cryptography) | Ed25519 signatures, Blake3 digests, AES-256 at rest. |
| **HIPAA Security Rule** | 45 CFR § 164.312(a)(1) (Access Control) | Client-side isolation ensures ePHI browsing data is never uploaded. |
| **EU GDPR** | Article 25 (Data Protection by Design) | Absolute zero-telemetry scanner design; data minimization verified by CI. |

---

## 5. Threat Model & Adversarial Hardening

### 5.1 Resistance to Evasion Tactics
1. **Punycode & Homoglyph Attacks:** Resolved via strict Unicode script boundary checking (`pg-url::idn`).
2. **Reverse Proxy Phishing (Evilginx / Tycoon):** Detected via domain entropy, token distance, and brand mismatches regardless of valid SSL certificates on the adversary's domain.
3. **DoH/DoT Bypass Attempts:** On mobile (Android VPN), UDP 53/853 and known DoH endpoints are sinkholed to force standard inspected DNS paths.
4. **Fast-Redirect Chains:** Unrolled and inspected up to depth 5 without executing arbitrary JavaScript.

---
*For enterprise security architecture reviews, reach out to phishtra.security@gmail.com.*
