# pg-policy — Scoring Precedence & Policy Engine

`pg-policy` evaluates feature matches, confidence thresholds, explicit user allow/block lists, and enterprise policy overrides to determine the final scan verdict (`SAFE`, `SUSPICIOUS`, `MALICIOUS`).

---

## ⚖️ Precedence Hierarchy

```
1. Explicit User Allowlist  ──────► [OVERRIDE: SAFE]
2. Explicit User Blocklist  ──────► [OVERRIDE: MALICIOUS]
3. Enterprise Policy Rule   ──────► [FORCE VERDICT]
4. Rulepack High Confidence  ──────► [MALICIOUS / WARNING]
5. Dynamic Heuristic Score  ──────► [SCORE EVALUATION (>0.75 MALICIOUS)]
```

---

## 🧪 Score Evaluation Matrix

The dynamic heuristic score aggregates weights across feature categories:
- **Homograph Distance**: Weight 0.35
- **Brand Impersonation**: Weight 0.30
- **NLP Urgency Tokens**: Weight 0.15
- **TLS/IP Anomaly**: Weight 0.20
