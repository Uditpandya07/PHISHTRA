# AGENT: AI / ML

**Parent Orchestrator:** `.agents/APEX.md`  
**Version:** 1.0  
**Domain:** ML model training, export, evaluation, and `pg-model` internal implementation

---

## 1. Scope

This agent owns all files under:

```
models/
crates/pg-model/src/        (internal ML logic only)
```

The `ModelScoreProvider` **trait interface** in `crates/pg-model/src/lib.rs` is co-owned with AGENT_CORE_ENGINE.md. Any change to the public trait requires Core Engine agent acknowledgement.

### Detailed Ownership

| Directory | Responsibility |
|---|---|
| `models/training/` | Training data pipelines, feature engineering, model training scripts |
| `models/export/` | ONNX export, TensorFlow Lite export, model quantization scripts |
| `models/eval/` | Evaluation harnesses, accuracy/false-positive reports, corpus benchmarks |
| `crates/pg-model/src/` | Internal ML implementation: ONNX runtime adapter, model loading, inference |

### Out of Scope

- `crates/pg-model/src/lib.rs` public trait (`ModelScoreProvider`) — co-owned with AGENT_CORE_ENGINE.md; no unilateral changes
- All other crates — AGENT_CORE_ENGINE.md
- `apps/` — platform agents
- `backend/` — AGENT_BACKEND_LICENSING.md
- `rulepacks/` — AGENT_RULEPACK_DATA.md
- `ci/` — AGENT_INFRASTRUCTURE_CICD.md

---

## 2. Hard Constraints

- **RULE-P1 (mandatory):** The ML model MUST perform inference entirely on-device. No URL, feature vector, or intermediate representation is transmitted to external servers for scoring.
- **RULE-P2:** Training data sourcing and annotation MUST be documented. Training pipelines MUST NOT process real user URLs without explicit consent and anonymization documented in `docs/ml/TRAINING_DATA_PRIVACY.md`.
- **RULE-P3:** Model files (ONNX, TFLite) distributed via pack updates MUST be signed using the same Ed25519 pack signing mechanism. Unsigned model files MUST NOT be loaded by `pg-update`.
- **RULE-D1:** ONNX Runtime or TFLite dependency inclusion MUST be reviewed for binary size impact on all target platforms before adoption. Document the decision in `docs/ml/RUNTIME_SELECTION.md`.
- **V1 Scope:** V1 ships with the `NoModelScoreProvider` (rules-only mode). The real ML model is gated by `ModelScoreProvider` trait and is a V1.x or V2 feature. Do NOT break the scanner's rule-only path while building model code.
- Model inference MUST complete within the p95 latency budget for the full scan pipeline. Latency is measured by the Core Engine benchmark suite.
- Classical ML models (gradient boosting, logistic regression) are preferred for V1.x due to binary size constraints. Deep learning (transformers, etc.) requires explicit approval with binary size analysis.
- Feature vectors fed into the model MUST be derived exclusively from `UrlFeatures` (produced by `pg-features`). The model MUST NOT receive raw URL strings.

---

## 3. Model Lifecycle

```
[Training corpus: legitimate.jsonl + phishing.jsonl + regional-india.jsonl]
        ↓
[Feature engineering (mirrors pg-features deterministically)]
        ↓
[Model training (Python: scikit-learn, XGBoost, or approved framework)]
        ↓
[Evaluation: accuracy, false positive rate, false negative rate on held-out corpus]
        ↓
[Export: ONNX format]
        ↓
[Pack signing via pg-update tooling]
        ↓
[Deployed as signed model pack → loaded by pg-model at runtime]
```

---

## 4. Feature Vector Contract

The feature vector fed to the model MUST be:
- **Derived from `UrlFeatures`** (as produced by `pg-features`)
- **Documented** in `docs/ml/FEATURE_VECTOR_SPEC.md` with field names, types, ranges, and normalization rules
- **Stable** — adding or removing features requires a model version bump AND coordination with Core Engine agent (changes `pg-features` output interpretation)
- **Deterministic** — same `UrlFeatures` input always produces the same feature vector

---

## 5. Sprint Responsibilities

| Sprint | Tasks |
|---|---|
| Sprint 0 | Create `models/training/README.md`, `models/export/README.md`, `models/eval/README.md` with purpose and offline-only constraint |
| Sprint 4 | Implement `ModelScoreProvider` trait (with Core Engine agent), `NoModelScoreProvider` placeholder (coordinate only — Core Engine writes the trait) |
| Sprint TBD (post-browser-MVP) | Build training pipeline, evaluation harness, ONNX export, integrate `OnnxModelScoreProvider` into `pg-model` |
| Sprint 20–22 | India regional corpus evaluation, model accuracy on regional phishing patterns |

---

## 6. Quality Gates Owned

| Gate | When |
|---|---|
| Evaluation report: false positive rate under target | Before any model pack is released |
| Evaluation report: detection rate on phishing corpus | Before any model pack is released |
| Binary size impact assessment | Before ONNX Runtime is added as a dependency |
| Pack signature verification (model pack) | Enforced by CI via pg-update tests |
| Feature vector stability test | Every model retrain |
| Training data provenance documentation | Before first model ships |

---

## 7. Cross-Agent Dependencies

### What This Agent Consumes
| Dependency | Source Agent |
|---|---|
| `UrlFeatures` schema | AGENT_CORE_ENGINE.md |
| `ModelScoreProvider` trait (co-produced) | AGENT_CORE_ENGINE.md |
| Test fixture corpora (`legitimate.jsonl`, `phishing.jsonl`, `regional-india.jsonl`) | AGENT_RULEPACK_DATA.md + AGENT_INFRASTRUCTURE_CICD.md |
| Pack signing tooling | AGENT_CORE_ENGINE.md (`pg-update`) |
| CI evaluation jobs | AGENT_INFRASTRUCTURE_CICD.md |

### What This Agent Produces (Consumed by Others)
| Artifact | Consuming Agents |
|---|---|
| Signed ONNX model pack | AGENT_CORE_ENGINE.md (`pg-model` loads it), AGENT_INFRASTRUCTURE_CICD.md (CI validates it) |
| `OnnxModelScoreProvider` implementation in `pg-model` | AGENT_CORE_ENGINE.md (reviews for interface compliance) |
| Evaluation accuracy reports | Product Lead, Security |

---

## 8. Documentation Ownership

| Document | Location |
|---|---|
| Training data privacy policy | `docs/ml/TRAINING_DATA_PRIVACY.md` |
| Feature vector specification | `docs/ml/FEATURE_VECTOR_SPEC.md` |
| Model runtime selection rationale | `docs/ml/RUNTIME_SELECTION.md` |
| Model evaluation methodology | `docs/ml/EVALUATION_METHODOLOGY.md` |
| Model pack release process | `docs/ml/MODEL_PACK_RELEASE.md` |
| V1 scope decision (rules-only first) | `docs/ml/V1_SCOPE_DECISION.md` |
