# scripts/generator/section4_extension.py
"""Section 4.3: Browser Extension (Manifest V3)."""

from .common import code_block

def generate_section4_extension() -> str:
    return f"""---

### 4.3 Browser Extension (`apps/browser-extension/`)

The Phishtra Browser Extension is a Manifest V3 implementation engineered for Chrome, Edge, Brave, Firefox, and Safari. It provides zero-telemetry pre-click interception, dynamic in-page DOM link badges, and interstitial threat warnings.

```
apps/browser-extension/
├── manifest.json               # Manifest V3 extension configuration
├── vite.config.ts              # Vite multi-entry compilation bundle config
├── package.json                # Extension NPM dependencies
├── src/
│   ├── background/             # Background Service Worker
│   │   ├── index.ts            # Master service worker, WASM orchestrator & scan router
│   │   ├── navigation-interceptor.ts # chrome.webNavigation top-level navigation interceptor
│   │   └── native-bridge.ts    # Native messaging host bridge
│   ├── content/                # Content Script Subsystem (Injected on <all_urls>)
│   │   ├── index.ts            # 3-Phase lifecycle coordinator & scanner entry
│   │   ├── dom-scanner.ts      # Consolidated MutationObserver & IntersectionObserver
│   │   ├── dom-batcher.ts      # requestAnimationFrame UI write scheduler
│   │   ├── link-shield.ts      # Shadow DOM badge injection engine
│   │   ├── proactive-observer.ts # In-page link and text URL monitor
│   │   ├── debouncer.ts        # Dynamic event debouncer (25ms window)
│   │   ├── messenger.ts        # IPC bridge to background worker with chunking
│   │   ├── url-extractor.ts    # Anchor and link target parser
│   │   ├── text-url-extractor.ts # Raw text regex URL extractor
│   │   ├── seen-url-set.ts     # In-memory deduplication set
│   │   ├── threat-dialog.ts    # Shadow DOM modal dialog for high-risk warnings
│   │   ├── toast-notification.ts # Non-blocking risk toast alerts
│   │   └── social-adaptors/    # App-specific message parsers (WhatsApp, Gmail, Telegram)
│   ├── wasm/                   # WebAssembly Detection Core Integration
│   │   ├── wasm-loader.ts      # Binary .wasm fetcher, instantiateStreaming & glue
│   │   └── wasm-types.ts       # TypeScript interfaces matching Rust WASM signatures
│   ├── packs/                  # Rule Pack Management
│   │   ├── pack-loader.ts      # Bundled and indexedDB pack loader
│   │   └── pack-verifier.ts    # Client-side pack manifest validator
│   ├── shared/                 # Shared Extension Utilities
│   │   ├── messages.ts         # Complete typed message contract catalog
│   │   ├── license-client.ts   # Trial and license validation client
│   │   ├── override-token.ts   # Cryptographic ephemeral override token manager
│   │   ├── navigation-storage.ts # Pending navigation state store
│   │   └── diagnostics.ts      # Startup diagnostics & self-test suite
│   ├── storage/                # Local Storage Adapters
│   │   ├── user-rules.ts       # Local domain allowlist/blocklist
│   │   └── override-log.ts     # Local user override audit log
│   ├── scanner/                # Scanner Service Facade
│   │   ├── ScannerService.ts   # High-level scan coordinator
│   │   └── scan-history.ts     # Local scan history persistence
│   ├── popup/                  # Browser Action Popup UI (React & Canvas)
│   ├── warning/                # Interstitial Blocking Warning Page
│   └── settings/               # Options & Settings Management UI
```

---

#### 4.3.1 Manifest V3 Architecture & Permissions (`manifest.json`)
The extension requests minimal permissions strictly aligned with security scanning:
- `storage`: Preserves local settings, scan history, user allow/block lists, and offline rule packs.
- `webNavigation`: Enables pre-click interception on `onBeforeNavigate` to halt page loading before malicious code executes.
- `notifications`: Displays OS-level desktop warnings when high-risk URLs are encountered in background tabs.
- `downloads`: Intercepts malicious download URLs before disk commit.
- `alarms`: Schedules periodic offline rulepack update checks.
- `nativeMessaging`: Bridges with the local desktop agent when installed.
- `host_permissions: ["<all_urls>"]`: Necessary to inspect URLs on all visited web domains.
- `content_security_policy`: Configured with `script-src 'self' 'wasm-unsafe-eval'; object-src 'self'` to permit WebAssembly memory execution in Manifest V3.

---

#### 4.3.2 Content Script 3-Phase Lifecycle & Performance Guards
To prevent UI stutter and browser lag on complex dynamic pages, the content script initializes in three phased tiers:
1. **Phase 1 (Immediate at `document_idle`)**:
   - Initializes `LinkShield` and registers callback listeners with `chrome.runtime`.
   - Mounts `ProactiveAlert` notification containers.
   - Extracts current page URL and visible anchor elements.
2. **Phase 2 (Idle +1s delay)**:
   - Mounts `DomScanner`, attaching a unified `MutationObserver` to `document.body` with node batching.
   - Attaches `IntersectionObserver` to defer scanning of out-of-viewport links until scrolled into view.
3. **Phase 3 (Idle +3s delay)**:
   - Attaches specialized `SocialAdaptorManager` observers (e.g., WhatsApp Web chat bubbles, Gmail thread messages, Telegram Web frames).
4. **Layout Decoupling (`DomBatcher`)**:
   - All badge DOM node insertions (`appendChild`) and CSS mutations are scheduled into a singleton queue processed during the browser's `requestAnimationFrame` pulse, preventing layout thrashing.

---

#### 4.3.3 Message Contracts & Communication Topology (`src/shared/messages.ts`)
All inter-context messages between Content Script, Background Worker, Popup, Warning Interstitial, and Options Page conform to strict TypeScript interfaces.

##### Full Source Code Injection: `apps/browser-extension/src/shared/messages.ts`
{code_block("apps/browser-extension/src/shared/messages.ts", "typescript")}

---

#### 4.3.4 WebAssembly Detection Core Integration (`src/wasm/`)
- **`wasm-loader.ts`**: Fetches the compiled WebAssembly binary `pg_ffi_bg.wasm`, initializes memory pages, configures the panic hook via `init_panic_hook()`, and loads bundled rule packs.
- **`wasm-types.ts`**: Declares TypeScript typings corresponding to the Rust types exported by `pg-ffi`.

##### Full Source Code Injection: `apps/browser-extension/src/wasm/wasm-types.ts`
{code_block("apps/browser-extension/src/wasm/wasm-types.ts", "typescript")}

##### Full Source Code Injection: `apps/browser-extension/src/wasm/wasm-loader.ts`
{code_block("apps/browser-extension/src/wasm/wasm-loader.ts", "typescript")}
"""

