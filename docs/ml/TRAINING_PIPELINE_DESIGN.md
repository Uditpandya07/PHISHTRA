# Reproducible Offline ML Training Pipeline Design

## 1. Goals & Constraints
- **Zero train/serve skew**: All feature extraction MUST run through Rust `pg-features` (`extract_features` + a versioned `UrlFeatures::to_feature_vector(schema_version) -> Vec<f32>`). Python training scripts MUST NOT re-implement URL parsing, PSL lookups, or lexical/entropy math.
- **Zero data leakage & temporal split**: Training, validation (dev), and held-out test splits MUST be separated by **chronological fetch timestamp** (oldest -> train, middle -> dev, newest -> test) AND **deduplicated by registrable domain** across splits so no domain appears in more than one split.
- **100% local delivery**: Exported models ship as signed `ModelPack` bundles (`pg-update` Ed25519 manifest + SHA-256 checksums + `min_core_version` / rollback protection).

## 2. Pipeline Stages
1. **Dataset Ingestion & Provenance**:
   - Record `source`, `fetch_date`, `license` (commercial-permissible check), `scheme` distribution, and `shape` distribution into a `provenance.json` manifest.
   - Benign sources: Common Crawl / public crawl URLs on Tranco domains (paths + queries, not bare domains) + realistic OAuth/SSO flows.
   - Phishing sources: Multiple independent feeds (e.g. OpenPhish, CERT.PL, PhishTank) with realistic `https://` share.
2. **Rust Feature Export (`pg-features`)**:
   - Define a frozen `FEATURE_SCHEMA_VERSION = 1` and `FEATURE_VECTOR_SPEC.md` mapping every index `0..K-1` directly to `UrlFeatures` fields (domain, lexical, tokens, security, redirect, homograph, and optional `PageSignals`).
   - Run a Rust CLI (`pg-feature-export`) reading `(label, url, timestamp)` JSONL and writing Parquet/CSV of `(label, registrable_domain, timestamp, f_0..f_{K-1})` so training sees the exact same `f32` values as WASM/JNI/FFI at runtime.
3. **Training & Calibration (Python)**:
   - Train bounded-depth GBDT (XGBoost/LightGBM) on the temporal `train` split with monotonic/regularized constraints; tune operating thresholds on `dev` targeting `FPR <= 0.1%` and `<= 0.5%` at `BlockWithOverride` (`High+`).
   - Verify no `missing_https` shortcutting by auditing feature importance and evaluating scheme-normalized splits.
4. **Offline Evaluation Gate (`test` split only)**:
   - Export trees/ONNX and evaluate in Rust (`pg-model` pure-Rust tree evaluator) on the held-out `test` split: report ROC AUC, PR AUC, TPR at `FPR <= 0.01% / 0.1% / 0.5% / 1%`, and bootstrap 95% CIs.
5. **Signed `ModelPack` Packaging**:
   - Bundle the serialized tree/model artifact + `schema_version` + `min_core_version` into a `.signed.pack` with Ed25519 signature and SHA-256 checksum via `pg-update`.
