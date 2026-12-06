# Models

Offline model workspaces live here.

V1 does not depend on cloud scoring. Any model artifact exported from this folder must run locally on the client and be distributed through signed model packs.

## Current Artifacts (`models/export/`)

- `models/export/model.onnx` (`44,972` bytes, `OnnxMLTools 1.16.0`, `float_input: [0, 47]`) and `models/export/trees.json` (`150` XGBoost trees) are **untracked/gitignored legacy artifacts with no provenance** (no training script, dataset manifest, license record, or evaluation report in the repository).
- **Schema mismatch**: `model.onnx` expects a `47`-element float input vector (`f0..f46`), whereas `trees.json` references feature indices up to `f36` and `pg-features` (`UrlFeatures`) has no documented 47-column feature-vector mapping (`docs/ml/FEATURE_VECTOR_SPEC.md` does not exist).
- **Not wired into V1**: `pg-core` runs with `NoModelScoreProvider` (`crates/pg-model/src/lib.rs`). Neither `model.onnx` nor `trees.json` is loaded or used by the scanner.
