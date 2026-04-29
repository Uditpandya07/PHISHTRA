# PhishGuard Finalization Task Progress

## Phase 1: WASM Brain Hydration
- [x] Bundle comprehensive sample-rules.json as extension asset (16 rules)
- [x] Add `load_rules_json` to WasmModuleExports + wrapper in wasm-loader.ts
- [x] Export `loadRulesJsonWasm` from wasm/index.ts
- [x] Fix ScannerService to load 16-rule pack via `loadRulesJsonWasm`
- [ ] **Step 5**: Pre-warm WASM + packs eagerly in background startup

## Phase 2: Navigation Preemption
- [x] NavigationInterceptor has fast-path domain cache ✓
- [ ] **Step 6**: Domain-aware cache pre-warming on startup (pre-seed cache with known brands)

## Phase 3: Advanced Heuristics (LeetSpeak & Homograph)
- [x] LeetNormalizer + Homograph detection ✓
- [x] sample-rules.json has brand_impersonation + LeetSpeak rules ✓
- [x] compile_rules compiles brand_impersonation into BrandEntry ✓
- [ ] **Step 7**: Add `suspicious_obfuscation` signal in policy engine

## Phase 4: Warning Page Linting
- [ ] **Step 8**: Fix Promise handling errors in warning/index.ts

## Phase 5: Build & Verification
- [ ] **Step 9**: Verify Rust compilation
- [ ] **Step 10**: End-to-end verification
