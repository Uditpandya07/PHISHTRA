# Phishtra Global Privacy Policy & Zero-Data Retention (ZDR) Architecture

**Effective Date:** September 3, 2026  
**Document Classification:** Public Legal Declaration  
**Compliance Standards:** EU GDPR (Regulation (EU) 2016/679) | CCPA/CPRA | India DPDP Act 2023 | ISO/IEC 27701:2019  

---

## 1. Core Commitment: Privacy-By-Design & Zero-Data Retention

Phishtra Inc. was engineered around a foundational premise: **True enterprise cybersecurity must never compromise employee or individual privacy.** 

Unlike legacy secure web gateways (SWGs) and cloud-proxy inspection solutions that intercept, decrypt, log, and forward browsing histories to centralized cloud databases, **Phishtra performs 100% of all threat detection heuristics locally on the user's endpoint**.

---

## 2. Invariants of Non-Collection

Phishtra explicitly contracts that its software clients (Browser Extensions, Windows Desktop App, Android App, iOS App) **DO NOT COLLECT, TRANSMIT, PROCESS, OR STORE** any of the following:

1. **Browsing Records:** Scanned URLs, protocol headers, query parameters, path strings, and search queries are held solely in temporary volatile RAM during scan evaluation (duration < 1 ms) and immediately discarded.
2. **Web Page Contents:** Screenshots, DOM node trees, HTML source code, form input fields, cookies, session tokens, and passwords are never collected or transmitted.
3. **Personally Identifiable Information (PII):** Employee identity, demographic information, geolocation coordinates, and browsing habits are never recorded.
4. **Zero Telemetry Scans:** In compliance with BRD §4.2 Non-Goal #3, the Phishtra architecture does not contain any telemetry reporting endpoints for scanned URLs or user activities.

---

## 3. Data Processed for Enterprise Node Licensing

The only data processed by Phishtra is operational licensing metadata required to activate corporate seat quotas:

| Data Category | Purpose | Legal Basis (GDPR) | Retention | Storage & Encryption |
|---|---|---|---|---|
| **Device Fingerprint** | Binds an enterprise seat to an authorized hardware endpoint | Legitimate Interest (Art. 6(1)(f)) | Lifetime of seat allocation | Salted SHA-256 / Blake3 one-way cryptographic digest |
| **Administrator Email** | Account provisioning & invoice delivery | Contract Performance (Art. 6(1)(b)) | Duration of contract + 7 years (tax) | AES-256 at rest, TLS 1.3 in transit |
| **Cryptographic License Key** | Offline Ed25519 token validation | Contract Performance (Art. 6(1)(b)) | Contract term | Public key asymmetric cryptography |

---

## 4. Specific Regulatory Disclosures

### 4.1 European Union (GDPR)
- **Data Minimization (Art. 5(1)(c)):** Phishtra collects only data strictly necessary for licensing.
- **Privacy by Design & by Default (Art. 25):** The client-side WASM and JNI scanning architecture ensures that data never leaves the host boundary.
- **Data Subject Rights (Articles 15–22):** Administrators and individual users may request access, rectification, or erasure of their account records by contacting `phishtra.security@gmail.com`.
- **Zero Cross-Border Personal Data Transfer:** Because browsing data never leaves the device, cross-border data transfer restrictions under Chapter V of GDPR are inherently satisfied.

### 4.2 California Consumer Privacy Act (CCPA) / CPRA
- **No Sale or Sharing:** Phishtra has never sold, leased, or shared personal information with data brokers or advertising networks.
- **Right to Know and Delete:** Users may submit verifiable requests via our online privacy portal or email.

### 4.3 India Digital Personal Data Protection (DPDP) Act 2023
- **Data Principal Rights:** In full alignment with India's DPDP Act 2023, zero employee web traffic is transferred outside the sovereignty of India.
- **Grievance Officer:** 
  - Name: Priya R. Sharma, Legal Counsel & Grievance Officer
  - Email: `phishtra.security@gmail.com`
  - Address: Phishtra Cyber Operations, Cyber City, Gurugram, Haryana 122002, India

---

## 5. Security & Cryptographic Integrity

- **Transport Security:** All communication with the licensing server uses TLS 1.3 with mandatory forward secrecy.
- **Air-Gapped Operation:** The software supports 100% offline environments. In air-gapped deployments, zero bytes of network traffic leave the isolated LAN.
- **Rulepack Verification:** All rulepack updates are signed with Ed25519 asymmetric cryptography to prevent man-in-the-middle tampering.

---

## 6. Contact and Inquiries

For regulatory audits, security questionnaires, or privacy inquiries:
- **Global Data Protection Office:** `phishtra.security@gmail.com`
- **Security Compliance Team:** `phishtra.security@gmail.com`
