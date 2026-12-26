# Phishtra Enterprise End User License Agreement (EULA) & Master Services Agreement

**Effective Date:** September 3, 2026  
**Document Version:** 2.4-Enterprise  
**Governing Standard:** NIST SP 800-53 / ISO/IEC 27001:2022 / CIS Benchmarks  

---

## 1. Parties and Preamble

This Enterprise End User License Agreement (&ldquo;Agreement&rdquo;) is a legally binding contract entered into by and between:
1. **Phishtra Inc.**, a Delaware corporation having its principal place of business at 100 Cyberway Suite 400, Wilmington, DE 19801 (&ldquo;Licensor&rdquo; or &ldquo;Phishtra&rdquo;); and
2. **The Customer / Licensee** (&ldquo;Licensee&rdquo; or &ldquo;Enterprise Customer&rdquo;), meaning the legal corporate entity, government agency, or educational institution on whose behalf this Agreement is executed.

---

## 2. Software Grant and Scope of License

### 2.1 License Grant
Subject to the terms and conditions of this Agreement, Licensor grants to Licensee a non-exclusive, non-transferable, revocable (solely for material breach), worldwide license to:
- Install, configure, and execute the Phishtra Endpoint Agents (Desktop Windows App, Browser Extensions for Chrome/Edge/Firefox/Safari, Android APK/AAB, and iOS application and extensions) across enterprise endpoints up to the contracted Seat Quota.
- Access the Enterprise Licensing and Administration Service for seat provisioning, air-gapped cryptographic token validation, and rulepack update synchronization.

### 2.2 Air-Gap & Offline Resilience
The core detection software operates 100% autonomously on client devices without requiring active network connectivity or server roundtrips during threat evaluation. Offline licenses with cryptographic Ed25519 token signatures are explicitly licensed for air-gapped, defense, SCADA, and classified operational environments.

---

## 3. Zero-Data Retention & Privacy Warranty

Licensor expressly warrants that:
1. **No External URL Exfiltration:** The software shall never transmit, mirror, upload, or mirror scanned URLs, query strings, IP addresses, credentials, or visited hostnames to Licensor or any third party.
2. **No Domestic or Cross-Border Telemetry:** Scans execute deterministically within volatile in-memory buffers on the local host.
3. **No Commercial Data Monetization:** Licensor does not collect, sell, lease, or share end-user data under any circumstances.

---

## 4. Permitted and Prohibited Uses

### 4.1 Permitted Uses
- Deployment via enterprise Mobile Device Management (MDM) systems (Microsoft Intune, Jamf Pro, VMware Workspace ONE, Google Workspace Endpoint).
- Deployment via Windows Active Directory Group Policy Objects (GPO), Microsoft Endpoint Configuration Manager (SCCM), or MSI deployment scripts.
- Creation of internal corporate custom whitelist and blacklist rules.

### 4.2 Prohibited Uses
Licensee shall not:
- Decompile, disassemble, or reverse-engineer binary compiled rulepacks (`.pack` files) or cryptographic license token validation routines, except as expressly authorized by mandatory law.
- Rent, lease, sublicense, or operate the software as a multi-tenant commercial security service bureau without prior written consent.
- Modify or tamper with Ed25519 public key verification or hardware device binding routines.

---

## 5. Support, SLA, and Update Services

### 5.1 Service Level Agreement (SLA)
- **Licensing Cloud Uptime:** 99.99% availability per calendar month.
- **Endpoint Inspection Availability:** 100% uptime guaranteed by endpoint-local execution (independent of external cloud health).
- **Critical Vulnerability Patching:** Response time under 24 hours for verified high-severity zero-day bypasses.

### 5.2 Rulepack Maintenance
Licensor continuously distributes cryptographically signed threat rulepacks containing updated signatures for emerging phishing kits (e.g., Evilginx, Tycoon 2FA bypass, Muraena) and regional impersonation vectors.

---

## 6. Intellectual Property Rights

Licensor retains all right, title, and interest in and to the Phishtra software, core Rust engines (`pg-core`, `pg-policy`, `pg-model`, `pg-features`, `pg-rules`), documentation, algorithms, neural network weights, and trademark assets. No ownership is transferred to Licensee.

---

## 7. Limitation of Liability and Indemnification

### 7.1 Intellectual Property Indemnification
Licensor agrees to defend, indemnify, and hold harmless Licensee from and against any third-party claims alleging that the software infringes any valid patent, copyright, or trade secret, provided Licensee gives prompt written notice of such claim.

### 7.2 Consequential Damages Waiver
IN NO EVENT SHALL EITHER PARTY BE LIABLE FOR ANY INDIRECT, SPECIAL, INCIDENTAL, PUNITIVE, OR CONSEQUENTIAL DAMAGES ARISING OUT OF THIS AGREEMENT, REGARDLESS OF THE THEORY OF LIABILITY.

### 7.3 Liability Cap
EACH PARTY&rsquo;S AGGREGATE LIABILITY UNDER THIS AGREEMENT SHALL BE STRICTLY LIMITED TO THE FEES PAID OR PAYABLE BY LICENSEE UNDER THE APPLICABLE ORDER IN THE TWELVE (12) MONTH PERIOD PRECEDING THE EVENT GIVING RISE TO LIABILITY.

---

## 8. Export Compliance & Governing Law

This Agreement is governed by the laws of the State of Delaware, United States, without regard to conflict of laws principles. The parties submit to the exclusive jurisdiction of the state and federal courts located in Wilmington, Delaware. Both parties agree to comply with all applicable United States and international export control regulations (EAR/ITAR).

---
*For questions regarding this EULA or enterprise customized master agreements, contact: phishtra.security@gmail.com.*
