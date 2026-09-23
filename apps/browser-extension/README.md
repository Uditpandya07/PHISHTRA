# Phishtra Manifest V3 Browser Extension

The **Phishtra Browser Extension** is a zero-trust, Manifest V3 security extension for Google Chrome, Microsoft Edge, Brave, and Chromium-based browsers. It delivers sub-millisecond pre-click URL inspection, dynamic DOM mutation scanning, homograph domain detection, and interactive shadow DOM warning banners without relying on remote API servers or tracking services.

---

## ⚡ Core Engine Architecture

```
+-----------------------------------------------------------------------+
|                            Browser Page                               |
|              (DOM Mutations, Hover Events, Pre-Click Links)           |
+----------------──────────────────┬────────────────────────────────────+
                                   │
                                   v
+-----------------------------------------------------------------------+
|                            Content Script                             |
|          (DOMBatcher, Spatial Viewport Scanning, Shadow Overlay)      |
+----------------──────────────────┬────────────────────────────────────+
                                   │ Chrome Extension Messaging IPC
                                   v
+-----------------------------------------------------------------------+
|                      MV3 Background Service Worker                    |
|       (WASM Module (`pg_ffi.wasm`), Local Storage, Rules Cache)       |
+--------------------------------────────────────-----------------------+
```

---

## 🛡️ Key Performance & Security Innovations

1. **`DomBatcher` Chunked Processing**: Prevents main-thread layout thrashing by queueing and batching DOM node additions in 16ms animation frames.
2. **Local WASM Rule Engine**: Compiles `pg-core` into WebAssembly (`pg_ffi.wasm`) executing in the isolated Service Worker context.
3. **Pre-Click Link Interceptor**: Listens to `pointerover` and `focus` events on anchor elements to analyze destination URLs before the user clicks.
4. **Shadow DOM Warning Overlay**: Injects encapsulated UI warning banners that cannot be tampered with or overridden by hostile page scripts.

---

## 🚀 Build & Packaging Instructions

```powershell
# Install dependencies
npm install

# Build production Chrome MV3 package
npm run build

# Build development package with source maps
npm run build:dev

# Run automated integration tests
npm test
```

The output bundle is generated in `dist/` ready to be loaded via `chrome://extensions` -> **Load Unpacked**.
