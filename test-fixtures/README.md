# Test Fixtures

Shared test fixtures for parser, feature, rule, policy, pack, and UI tests.

Fixtures must not contain real user URLs, personal data, or real financial credentials. Use public examples, reserved domains (`.test`, `.example`), or intentionally synthetic entries.

---

## URL Fixture Schema

### Sprint 0 Placeholder Schema (current)

All `.jsonl` files in `urls/` use this schema during Sprints 0–3:

```jsonc
{
  "id": "unique-fixture-id",
  "url": "https://example.test/path",
  "expected_category": "legitimate | phishing | malformed | regional-india-phishing",
  "notes": "Human-readable description of what this fixture tests."
}
```

> **Important for Sprint 1+ engineers:** `expected_category` is a Sprint 0 placeholder.
> It will be upgraded to the full `RiskDecision`-aligned schema in Sprint 4 (task S4-T9)
> when the golden corpus harness is introduced.

### Target Schema (Sprint 4+)

```jsonc
{
  "id": "unique-fixture-id",
  "url": "https://example.test/path",
  "expected_risk": "safe | low | medium | high | critical",
  "expected_reasons": ["brand_impersonation", "credential_path"],
  "notes": "Human-readable description."
}
```

Do **not** add `expected_risk` or `expected_reasons` to fixture files until the
`pg-policy` crate and golden corpus harness are implemented in Sprint 4.

---

## Directory Map

| Path | Contents | Managed From Sprint |
|---|---|---|
| `urls/legitimate.jsonl` | Known-safe synthetic URLs | Sprint 0 (placeholder schema) |
| `urls/phishing.jsonl` | Known-phishing synthetic URLs | Sprint 0 (placeholder schema) |
| `urls/malformed.jsonl` | Malformed/edge-case URLs for parser robustness | Sprint 0 (placeholder schema) |
| `urls/regional-india.jsonl` | India-focused scam patterns | Sprint 0 (placeholder schema) |
| `rules/sample-rules.json` | Sample rule JSON for rule engine tests | Sprint 0 |
| `packs/valid/` | Valid signed pack fixtures | Sprint 5 |
| `packs/invalid/` | Invalid/corrupted/unsigned pack fixtures | Sprint 5 |
| `ui/warnings.md` | Warning copy review document | Sprint 0 |
