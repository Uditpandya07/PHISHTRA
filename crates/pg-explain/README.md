# pg-explain — Threat Explanation & Redaction Engine

`pg-explain` converts numeric threat scores, vector matches, and rule IDs into localized, user-comprehensible threat explanations while redacting PII and sensitive URL query tokens.

---

## 🛠️ Key Capabilities

- **Human-Readable Reason Codes**: Translates threat vectors (e.g., `RULE_HOMOGRAPH_BRAND_MIMIC`, `HIGH_SHANNON_ENTROPY`) into plain language warning descriptions.
- **PII & Credentials Redaction**: Redacts passwords, access tokens, email addresses, and session IDs from URLs prior to UI display or local log persistence.
- **Template Synthesis**: Localized Handlebars templates for browser warning interstitials and mobile notification cards.

---

## 🧪 Usage Example

```rust
use pg_explain::{ExplainEngine, ThreatContext};

let engine = ExplainEngine::new();
let explanation = engine.explain(&threat_context, "en-US");
println!("Threat Summary: {}", explanation.summary);
println!("Sanitized URL: {}", explanation.redacted_url);
```
