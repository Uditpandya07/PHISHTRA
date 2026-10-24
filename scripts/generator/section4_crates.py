# scripts/generator/section4_crates.py
"""Section 4.1: Shared Rust Core Crates."""

from .common import code_block

def generate_section4_crates() -> str:
    return f"""---

## 4. COMPREHENSIVE MODULE-BY-MODULE DEEP DIVE

### 4.1 Shared Rust Core Workspace (`crates/`)

The shared Rust detection core consists of 11 modular crates compiled with `edition = "2021"`, `#![forbid(unsafe_code)]` (except the FFI bridge), and aggressive release profile LTO (`lto = true`, `opt-level = 'z'`, `panic = 'abort'`, `strip = true`).

```
crates/
├── pg-core/       # Top-level scan orchestrator and batch pipeline
├── pg-url/        # RFC-compliant URL parser, IDN punycode converter, eTLD+1 extractor
├── pg-features/   # Multi-dimensional lexical, homograph, entropy & brand feature extraction
├── pg-rules/      # Compiled binary rulepack matchers, suffix trees, complexity guards
├── pg-model/      # Offline statistical ML inference adapter (classical GBDT)
├── pg-policy/     # Priority precedence resolver, risk threshold aggregator & action engine
├── pg-explain/    # Plain-language explanation templates and token redaction
├── pg-update/     # Signed update package installer, Ed25519 validator, rollback engine
├── pg-storage/    # Storage adapter traits, in-memory cache, and user override records
├── pg-ffi/        # WebAssembly (wasm-bindgen), Android JNI, and C-ABI export surface
└── pg-license/    # Client-side hardware fingerprinter, trial status cache & licensing client
```

---

#### 4.1.1 `pg-core` (Detection Orchestrator)
- **File Path**: `crates/pg-core/src/scanner.rs`, `crates/pg-core/src/models.rs`, `crates/pg-core/src/context.rs`, `crates/pg-core/src/errors.rs`
- **Purpose**: Acts as the master orchestrator coordinating URL parsing, feature extraction, rule evaluation, ML inferencing, policy resolution, and explanation formatting.
- **Core Methods & Functions**:
  - `Scanner::new(config: ScannerConfig, policy: PolicyEngine, rule_matcher: Option<RuleMatcher>, model_provider: M) -> Self`: Constructs scanner instance.
  - `Scanner::scan_url(&self, input: &str, context: Option<ScanContext>) -> Result<ScanResult, ScanError>`:
    - *Parameters*: `input` (raw URL string, max 8192 chars), `context` (optional origin signal: BrowserClick, QrCode, Notification, etc.).
    - *Returns*: `Result<ScanResult, ScanError>`.
    - *Side Effects*: None (pure in-memory evaluation).
  - `Scanner::scan_batch(&self, batch: &BatchScanInput) -> BatchScanResult`:
    - *Parameters*: `batch` (list of URLs and numeric contexts).
    - *Returns*: `BatchScanResult` with independent per-URL outcomes.
- **State Changes**: None. Stateless execution per scan.

##### Full Source Code Injection: `crates/pg-core/src/models.rs`
{code_block("crates/pg-core/src/models.rs", "rust")}

##### Full Source Code Injection: `crates/pg-core/src/scanner.rs`
{code_block("crates/pg-core/src/scanner.rs", "rust")}

---

#### 4.1.2 `pg-url` (URL Parser & Canonicalizer)
- **File Path**: `crates/pg-url/src/parser.rs`, `crates/pg-url/src/normalize.rs`, `crates/pg-url/src/domain.rs`, `crates/pg-url/src/idn.rs`, `crates/pg-url/src/redirect.rs`, `crates/pg-url/src/models.rs`
- **Purpose**: Normalizes arbitrary, potentially obfuscated URL strings into canonical form. Performs percent-decoding, punycode IDN conversion (`idna` crate), query parameter sorting, default port stripping, and eTLD+1 extraction.
- **Core Methods & Functions**:
  - `parse_url(input: &str) -> Result<ParsedUrl, UrlError>`: Splits URL into scheme, authority, path, query pairs, and fragment. Strips passwords from logs.
  - `normalize_url(input: &str) -> Result<NormalizedUrl, UrlError>`: Produces deterministic normalized host, path, and sorted query pairs.
  - `domain::extract_etld_plus_one(host: &str) -> DomainInfo`: Extracts registrable domain, TLD, and public suffix using public suffix list rules.
  - `idn::to_ascii(host: &str) -> Result<String, UrlError>`: Converts Unicode domain to ASCII punycode.
  - `redirect::extract_redirect_target(url: &NormalizedUrl) -> Option<String>`: Identifies nested redirect query parameters (`?url=`, `?target=`, `?dest=`).

##### Full Source Code Injection: `crates/pg-url/src/models.rs`
{code_block("crates/pg-url/src/models.rs", "rust")}

##### Full Source Code Injection: `crates/pg-url/src/parser.rs`
{code_block("crates/pg-url/src/parser.rs", "rust")}

##### Full Source Code Injection: `crates/pg-url/src/normalize.rs`
{code_block("crates/pg-url/src/normalize.rs", "rust")}

---

#### 4.1.3 `pg-features` (Feature Extraction Engine)
- **File Path**: `crates/pg-features/src/models.rs`, `crates/pg-features/src/lexical.rs`, `crates/pg-features/src/domain.rs`, `crates/pg-features/src/tokens.rs`, `crates/pg-features/src/brands.rs`, `crates/pg-features/src/homograph.rs`, `crates/pg-features/src/leet_normalizer.rs`
- **Purpose**: Extracts multi-dimensional structural, lexical, statistical, and homograph features from normalized URLs for downstream rule and model scoring.
- **Core Methods & Functions**:
  - `extract_features(url: &NormalizedUrl, context: Option<ScanContext>) -> UrlFeatures`: Master feature extractor. Computes domain features, lexical metrics, token matches, redirect signals, homograph confusable counts, and context tags.
  - `math::entropy::calculate_entropy(data: &[u8]) -> f64`: Calculates Shannon entropy of path and domain strings.
  - `leet_normalizer::normalize(input: &str) -> String`: Translates leetspeak substitutions (e.g. `p@ypa1` -> `paypal`, `0` -> `o`, `1` -> `l`).
  - `homograph::detect_confusables(host: &str) -> HomographFeatures`: Detects Cyrillic, Greek, or mixed-script confusable characters imitating Latin brand names.

##### Full Source Code Injection: `crates/pg-features/src/models.rs`
{code_block("crates/pg-features/src/models.rs", "rust")}

---

#### 4.1.4 `pg-rules` (Rule Compiler & Matcher)
- **File Path**: `crates/pg-rules/src/models.rs`, `crates/pg-rules/src/compiler.rs`, `crates/pg-rules/src/matcher.rs`, `crates/pg-rules/src/schema.rs`
- **Purpose**: Compiles JSON rule packs into immutable in-memory lookup structures (exact domain sets, suffix trees, URL hashes, brand tables, regex matchers) and executes fast matching.
- **Core Methods & Functions**:
  - `compile_rules(rules_json: &str) -> Result<CompiledRules, RuleError>`: Parses and compiles JSON rule packs into fast matcher structures.
  - `RuleMatcher::new() -> Self` & `RuleMatcher::activate(&mut self, rules: CompiledRules)`: Activates a compiled ruleset into the live matcher.
  - `RuleMatcher::match_url(&self, url: &NormalizedUrl, features: &UrlFeatures) -> Result<Vec<MatchResult>, RuleError>`: Matches URL against all active exact, suffix, hash, brand, and pattern rules.

##### Full Source Code Injection: `crates/pg-rules/src/models.rs`
{code_block("crates/pg-rules/src/models.rs", "rust")}

##### Full Source Code Injection: `crates/pg-rules/src/compiler.rs`
{code_block("crates/pg-rules/src/compiler.rs", "rust")}

---

#### 4.1.5 `pg-model` (Offline ML Inference Adapter)
- **File Path**: `crates/pg-model/src/lib.rs`
- **Purpose**: Provides trait abstractions and execution engines for offline statistical machine learning models (Gradient Boosted Decision Trees / GBDT).
- **Core Methods & Functions**:
  - `trait ModelScoreProvider`: Defines `score(&self, features: &UrlFeatures) -> Result<f64, ModelError>`.
  - `struct NoModelScoreProvider`: Default zero-overhead provider returning `0.0` when running in rules-only mode.

---

#### 4.1.6 `pg-policy` (Precedence & Risk Decision Engine)
- **File Path**: `crates/pg-policy/src/decision.rs`, `crates/pg-policy/src/precedence.rs`, `crates/pg-policy/src/scoring.rs`, `crates/pg-policy/src/config.rs`
- **Purpose**: Resolves conflicting rule matches, ML probabilities, and context signals into a single authoritative `RiskDecision` (`RiskLevel`, `RiskAction`, `numeric_score`).
- **Core Methods & Functions**:
  - `PolicyEngine::new(config: PolicyConfig) -> Self`: Initializes policy engine with configurable thresholds.
  - `PolicyEngine::evaluate(&self, raw_url: &str, features: &UrlFeatures, rule_matches: Vec<MatchResult>) -> RiskDecision`: Executes strict precedence ladder. User blocks take highest precedence; user allows bypass warnings unless critical malware is present; official signed rules override brand heuristics.

##### Full Source Code Injection: `crates/pg-policy/src/decision.rs`
{code_block("crates/pg-policy/src/decision.rs", "rust")}

##### Full Source Code Injection: `crates/pg-policy/src/precedence.rs`
{code_block("crates/pg-policy/src/precedence.rs", "rust")}

---

#### 4.1.7 `pg-explain` (Warning Copy & Redaction Engine)
- **File Path**: `crates/pg-explain/src/reasons.rs`, `crates/pg-explain/src/templates.rs`, `crates/pg-explain/src/redact.rs`, `crates/pg-explain/src/models.rs`
- **Purpose**: Generates plain-language warning copy explaining *why* a URL was blocked or warned, while redacting sensitive tokens (passwords, session keys, PII) from display.
- **Core Methods & Functions**:
  - `generate_explanation(decision: &RiskDecision, features: &UrlFeatures, locale: &str) -> ExplanationResult`: Produces localized plain-language explanation strings.
  - `redact_url(url: &str) -> String`: Redacts embedded passwords, auth tokens, and session identifiers from URLs prior to logging or UI display.

##### Full Source Code Injection: `crates/pg-explain/src/reasons.rs`
{code_block("crates/pg-explain/src/reasons.rs", "rust")}

---

#### 4.1.8 `pg-update` (Cryptographic Pack Manager)
- **File Path**: `crates/pg-update/src/manifest.rs`, `crates/pg-update/src/verification.rs`, `crates/pg-update/src/staging.rs`, `crates/pg-update/src/activation.rs`, `crates/pg-update/src/rollback.rs`
- **Purpose**: Downloads, verifies, stages, activates, and rolls back Ed25519-signed rule packs, models, and localization bundles.
- **Core Methods & Functions**:
  - `verify_pack(pack_bytes: &[u8], public_key_hex: &str) -> Result<SignedManifest, UpdateError>`: Verifies Ed25519 signature and SHA-256 resource checksums.
  - `stage_pack(manifest: &SignedManifest, files: &[ResourceFile], stage_dir: &Path) -> Result<(), UpdateError>`: Unpacks resources into staging directory.
  - `activate_pack(stage_dir: &Path, active_dir: &Path) -> Result<(), UpdateError>`: Atomically swaps staged pack into active production directory.
  - `rollback(active_dir: &Path, backup_dir: &Path) -> Result<(), UpdateError>`: Restores previous known-good pack if active pack fails health checks.

##### Full Source Code Injection: `crates/pg-update/src/manifest.rs`
{code_block("crates/pg-update/src/manifest.rs", "rust")}

---

#### 4.1.9 `pg-storage` (Local Storage Models & In-Memory Adapter)
- **File Path**: `crates/pg-storage/src/models.rs`, `crates/pg-storage/src/adapter.rs`, `crates/pg-storage/src/in_memory.rs`
- **Purpose**: Provides data models and in-memory caching adapters for local settings, scan history, user allow/block rules, and override audit logs.
- **Core Methods & Functions**:
  - `UserRule::new(domain: String, action: UserRuleAction) -> Self`: Instantiates user override rule.
  - `InMemoryStorage::new()`: Provides fast, thread-safe in-memory store implementing `StorageAdapter`.

##### Full Source Code Injection: `crates/pg-storage/src/models.rs`
{code_block("crates/pg-storage/src/models.rs", "rust")}

---

#### 4.1.10 `pg-ffi` (FFI, WASM, and JNI Bridge Layer)
- **File Path**: `crates/pg-ffi/src/wasm.rs`, `crates/pg-ffi/src/android_jni.rs`, `crates/pg-ffi/src/ffi.rs`
- **Purpose**: Exposes the shared Rust detection core to external runtimes: WebAssembly (`wasm-bindgen`) for the browser extension, JNI for Android, and C-ABI for iOS and Tauri.
- **Exported Symbols**:
  - **WASM (`src/wasm.rs`)**:
    - `init_scanner() -> Result<(), JsValue>`
    - `load_pack(pack_json: &str) -> Result<(), JsValue>`
    - `load_rules_json(rules_json: &str) -> Result<(), JsValue>`
    - `scan_url(input: &str, context: u8) -> JsValue`
    - `scan_batch_wasm(batch_json: &str) -> JsValue`
    - `pg_version() -> String`
  - **JNI (`src/android_jni.rs`)**:
    - `Java_com_phishtra_scanner_RustBridge_nInitScanner`
    - `Java_com_phishtra_scanner_RustBridge_nScanUrl`
    - `Java_com_phishtra_scanner_RustBridge_nScanBatch`
    - `Java_com_phishtra_scanner_RustBridge_nVersion`
    - `Java_com_phishtra_scanner_RustBridge_nFreeString`
  - **C-ABI (`src/ffi.rs`)**:
    - `pg_init_scanner() -> i32`
    - `pg_scan_url(input: *const c_char, context: u8) -> *mut c_char`
    - `pg_scan_batch(batch_json: *const c_char) -> *mut c_char`
    - `pg_free_string(ptr: *mut c_char)`
    - `pg_version() -> *mut c_char`

##### Full Source Code Injection: `crates/pg-ffi/src/wasm.rs`
{code_block("crates/pg-ffi/src/wasm.rs", "rust")}

##### Full Source Code Injection: `crates/pg-ffi/src/android_jni.rs`
{code_block("crates/pg-ffi/src/android_jni.rs", "rust")}

##### Full Source Code Injection: `crates/pg-ffi/src/ffi.rs`
{code_block("crates/pg-ffi/src/ffi.rs", "rust")}

---

#### 4.1.11 `pg-license` (Client-Side Licensing Engine)
- **File Path**: `crates/pg-license/src/types.rs`, `crates/pg-license/src/client.rs`, `crates/pg-license/src/device.rs`, `crates/pg-license/src/cache.rs`
- **Purpose**: Calculates hardware fingerprints on client machines, caches trial validation status, and queries the remote licensing service.
- **Core Methods & Functions**:
  - `generate_device_fingerprint() -> String`: Generates platform-specific hardware fingerprint hashed via SHA-256.
  - `LicenseClient::validate(license_key: &str) -> Result<LicenseValidationResult, LicenseError>`: Submits validation payload to cloud licensing service.

##### Full Source Code Injection: `crates/pg-license/src/types.rs`
{code_block("crates/pg-license/src/types.rs", "rust")}
"""

