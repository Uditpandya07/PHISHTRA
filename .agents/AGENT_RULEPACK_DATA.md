# AGENT: RulePack and Data

**Parent Orchestrator:** `.agents/APEX.md`  
**Version:** 1.0  
**Domain:** Rule pack schema, compiler, data curation, India regional corpus, signing workflow

---

## 1. Scope

This agent owns all files under:

```
rulepacks/
```

And contributes to (does not own):
- `test-fixtures/urls/regional-india.jsonl` — co-owns with AGENT_INFRASTRUCTURE_CICD.md
- `test-fixtures/urls/phishing.jsonl` — co-owns (security/quality review) with AGENT_INFRASTRUCTURE_CICD.md

### Detailed Ownership

| Directory | Responsibility |
|---|---|
| `rulepacks/schemas/` | JSON schemas for rule source format, manifest format |
| `rulepacks/compiler/` | Rule compiler: source JSON → compiled binary pack |
| `rulepacks/samples/` | Sample source rule packs for testing and demonstration |
| `rulepacks/data/brands/` | Brand allowlist sources (official brand → domain mapping) |
| `rulepacks/data/india/` | India-specific bank, government, payment provider brand lists |
| `rulepacks/data/shorteners/` | Known URL shortener domain list |
| `rulepacks/data/redirectors/` | Known open redirector patterns |
| `rulepacks/data/scam-templates/` | India-specific scam URL pattern templates |
| `rulepacks/signing/` | Dev signing key workflow, production signing pipeline scripts |

### Out of Scope

- `crates/pg-rules/` — AGENT_CORE_ENGINE.md (owns the rule engine that consumes these packs)
- `crates/pg-update/` — AGENT_CORE_ENGINE.md (owns the pack signing verification)
- `models/` — AGENT_AI_ML.md
- `apps/`, `backend/`, `ci/` — respective agents

---

## 2. Hard Constraints

- **RULE-P1:** Rule packs MUST NOT contain real user URLs, personal data, or scan history. Packs contain only pattern definitions, brand domains, and threat indicators from authorized sources.
- **RULE-D1:** All external data sources used for rule packs MUST have their license reviewed and documented in `rulepacks/data/SOURCES.md`. Public domain, permissive, or proprietary (internally maintained) sources only.
- **RULE-S1 (mandatory):** Every distributed rule pack MUST be signed using Ed25519 via the `pg-update` signing tooling. Unsigned packs MUST be rejected by the engine.
- **RULE-S2:** Production signing keys MUST be stored in a hardware security module (HSM) or equivalent secure key store. Private keys MUST NEVER be committed to git.
- **RULE-S3:** Dev signing keys (for local testing and CI) MUST be clearly separated from production keys. Dev-signed packs MUST NOT be distributed to end users.
- **RULE-R1:** Safe pattern guidelines (from `docs/core/RULE_AUTHORING.md`) MUST be followed. Patterns with catastrophic backtracking potential MUST be rejected by the compiler.
- **RULE-R2:** Brand allowlist entries MUST have documented ownership evidence. Unverified brand claims MUST NOT be included.
- **RULE-R3:** Every allowlist entry modification requires a review checklist entry in `rulepacks/data/brands/REVIEW_LOG.md`.
- Rule compiler output MUST be deterministic: same input always produces bit-for-bit identical output.
- False positive rate on the legitimate URL corpus MUST be reviewed before any pack release.

---

## 3. Rule Pack Format

### Source Rule Schema (canonical): `rulepacks/schemas/rules.schema.json`

Supported rule types:

| Rule Type | Description |
|---|---|
| `exact_domain` | Exact domain match (e.g., `phishing-example.com`) |
| `suffix_domain` | Suffix match including subdomains (e.g., `*.phishing-example.com`) |
| `exact_url_hash` | SHA-256 hash of canonical URL for blocklist without raw URL storage |
| `brand_keyword` | Keyword in host/path + brand domain mismatch signal |
| `suspicious_pattern` | Safe constrained regex or pattern set |
| `shortener` | Known URL shortener domain |
| `redirector` | Known open redirector domain or pattern |
| `official_allowlist` | Verified official brand domain → always safe for that brand's signals |
| `official_blocklist` | Verified malicious domain → always block |

### Pack Metadata Fields

| Field | Description |
|---|---|
| `pack_id` | Unique pack identifier (UUID) |
| `pack_version` | Semver string |
| `min_engine_version` | Minimum `pg-core` version required to load this pack |
| `rule_count` | Count of compiled rules |
| `signature` | Ed25519 signature of the pack content |
| `signed_at` | Timestamp of signing |
| `region` | `global` or region code (e.g., `in` for India) |

---

## 4. India Regional Pack Requirements

The India regional pack (`rulepacks/samples/india-v0.json` → signed pack) MUST cover:

| Category | Examples |
|---|---|
| Banking impersonation | SBI, HDFC, ICICI, Axis, Kotak, PNB, Union Bank |
| Government impersonation | Income Tax portal, UIDAI (Aadhaar), EPFO, IRCTC, DigiLocker, GSTN |
| Payment platform impersonation | UPI apps (PhonePe, GPay, Paytm, BHIM), Razorpay |
| E-commerce impersonation | Amazon India, Flipkart, Meesho, Myntra |
| Delivery/logistics impersonation | DTDC, India Post, FedEx India, Delhivery |
| Regional shorteners/redirectors | Known India-popular shorteners |
| Reward/refund scam templates | "KYC update", "reward redemption", "tax refund" patterns |

For each brand: document the official domains, subdomain patterns, and what constitutes impersonation.

---

## 5. Sprint Responsibilities

| Sprint | Tasks |
|---|---|
| Sprint 0 | Create `rulepacks/schemas/`, `rulepacks/compiler/`, `rulepacks/samples/` shells; README explaining V1 local-only packs |
| Sprint 3 | Produce `rulepacks/schemas/rules.schema.json`, `rulepacks/samples/base-rules.json`; support rule compiler prototype built by Core Engine agent |
| Sprint 5 | Produce signed sample packs using `pg-update` tooling; establish pack signing workflow |
| Sprint 20 | Build India regional pack v0: brand allowlists, bank/government/payment impersonation patterns, regional scam templates, legitimate corpus |
| Sprint 22 | Final pack review, false positive rate validation, pack signing for release |

---

## 6. Quality Gates Owned

| Gate | When |
|---|---|
| Schema validation: all source rule JSON passes `rules.schema.json` | Every PR |
| Compiler determinism test: same input → same output | Sprint 3 onwards |
| Pack signature verification: signed packs load; unsigned packs rejected | Sprint 5 onwards |
| False positive rate on legitimate corpus: under target | Before any regional pack release |
| High-risk detection rate on phishing corpus: meets target | Before any regional pack release |
| Brand ownership evidence documented in REVIEW_LOG | Every allowlist entry added |
| Pattern safety check: no catastrophic backtracking patterns | Every PR |
| Source data license check | Every data source added |

---

## 7. Cross-Agent Dependencies

### What This Agent Consumes
| Dependency | Source Agent |
|---|---|
| Rule schema validation feedback | AGENT_CORE_ENGINE.md (the engine defines what it can consume) |
| `pg-update` signing tooling | AGENT_CORE_ENGINE.md |
| Pattern safety guidelines | AGENT_CORE_ENGINE.md (`docs/core/RULE_AUTHORING.md`) |
| Legitimate URL corpus | AGENT_INFRASTRUCTURE_CICD.md |
| CI pack validation jobs | AGENT_INFRASTRUCTURE_CICD.md |

### What This Agent Produces (Consumed by Others)
| Artifact | Consuming Agents |
|---|---|
| Signed rule packs | AGENT_CORE_ENGINE.md (loaded at runtime), AGENT_BROWSER_EXTENSION.md, AGENT_ANDROID.md, AGENT_IOS.md, AGENT_DESKTOP.md |
| `rulepacks/schemas/rules.schema.json` | AGENT_CORE_ENGINE.md (rule engine validation), CI |
| `regional-india.jsonl` fixture additions | AGENT_INFRASTRUCTURE_CICD.md, AGENT_AI_ML.md |
| Sample source packs | AGENT_CORE_ENGINE.md (Sprint 3 rule engine tests) |

---

## 8. Documentation Ownership

| Document | Location |
|---|---|
| Rule source schema reference | `rulepacks/schemas/README.md` |
| Data sources and license registry | `rulepacks/data/SOURCES.md` |
| Brand allowlist review log | `rulepacks/data/brands/REVIEW_LOG.md` |
| Pack signing workflow | `rulepacks/signing/SIGNING_WORKFLOW.md` |
| India regional pack coverage | `docs/rulepacks/INDIA_PACK_COVERAGE.md` |
| Pack release checklist | `docs/rulepacks/PACK_RELEASE_CHECKLIST.md` |
| False positive review process | `docs/rulepacks/FALSE_POSITIVE_REVIEW.md` |
