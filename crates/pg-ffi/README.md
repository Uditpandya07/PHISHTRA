# pg-ffi — Foreign Function Interface Layer (JNI & WASM)

`pg-ffi` exposes C-compatible dynamic library interfaces (`libpg_ffi.so` / `pg_ffi.dll`) and WebAssembly bindings (`pg_ffi.wasm`) for integration into Android Kotlin/Java, C/C++ native hosts, and Browser JavaScript contexts.

---

## 🌐 Supported Target Bindings

### 1. Android Java Native Interface (JNI)
- Function exports under `Java_com_phishtra_scanner_RustBridge_*`.
- Automatic JVM UTF-8 string conversion with safety boundaries.
- Native memory allocation helpers (`free_native_memory`).

### 2. WebAssembly (`wasm-bindgen`)
- ESM module exports for Manifest V3 extension service workers.
- Zero-copy `Uint8Array` buffer passing for rulepack loading.

---

## 🛠️ Compilation Targets

```bash
# Build Android Shared Object (.so) for aarch64
cargo ndk -t arm64-v8a build --release -p pg-ffi

# Build WebAssembly binary via wasm-pack
wasm-pack build crates/pg-ffi --target web --out-dir ../../apps/browser-extension/src/wasm
```
