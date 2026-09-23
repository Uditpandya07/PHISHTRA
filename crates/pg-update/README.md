# pg-update — Differential Rulepack Staging & Rollback Engine

`pg-update` handles atomic, cryptographically verified updates of local threat rulepacks. It supports differential delta patches, ED25519 public key verification, staging area validation, and instant rollback protection.

---

## 🔒 Security Lifecycle

```
    Remote Delta Package (.pack.delta)
                   │
                   ▼
    ┌─────────────────────────────┐
    │ ED25519 Signature Check     │  Verify cryptographic signature against compiled public key
    └──────────────┬──────────────┘
                   │
                   ▼
    ┌─────────────────────────────┐
    │  Staging Area Validation    │  Parse and test pack integrity in isolated memory arena
    └──────────────┬──────────────┘
                   │
                   ▼
    ┌─────────────────────────────┐
    │  Atomic Swap & Rollback     │  Promote staged pack to active memory; keep previous version backup
    └─────────────────────────────┘
```

---

## 🧪 Safety Rules

- **Zero Unsigned Loading**: Packs failing signature verification are rejected immediately.
- **Rollback Recovery**: If a newly loaded rulepack panics during initial scan test execution, the engine automatically rolls back to the previous known-good baseline.
