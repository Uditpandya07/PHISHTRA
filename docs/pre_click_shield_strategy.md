# PhishGuard Strategy: Pre-Click & Multi-Platform Shield

## 1. Executive Summary
The current PhishGuard implementation is **Reactive**, triggering interception only after a user initiates a navigation. To eliminate race conditions and provide "real-time" protection, PhishGuard must shift to a **Proactive** model that scans URLs as they are delivered to the device (messages, notifications, and DOM rendering) before a user interaction occurs.

---

## 2. Technical Audit: Current vs. Required State

| Component | Current State (Reactive) | Future State (Proactive) |
| :--- | :--- | :--- |
| **Detection Hook** | `webNavigation.onBeforeNavigate` | **DOM Observer** + **Batch Scanning API** |
| **Context** | Single URL on navigation | Full page/message scanning (multi-link) |
| **Social Media** | No specific handling | **WhatsApp/Gmail Web Adaptors** |
| **OS Integration** | None | **Notification Listener Service** |

---

## 3. Refactoring Requirements

### **Phase 1: Extension Proactivity (Browser Level)**
*   **File: `apps/browser-extension/src/content/index.ts`**
    *   **Refactor:** Implement a `MutationObserver` that watches for new `<a>` tags or text containing `http(s)://`.
    *   **New Feature:** `LinkShield` — Injects a status icon (Green/Red) next to links in real-time.
*   **File: `apps/browser-extension/src/scanner/ScannerService.ts`**
    *   **Refactor:** Implement `scanBatch(urls: string[])`. The current singleton WASM scanner needs to handle parallel requests without blocking the Service Worker.
*   **File: `crates/pg-ffi/src/wasm.rs`**
    *   **Refactor:** Add a `batch_scan` export to Rust to allow high-performance analysis of multiple URLs in a single WASM call.

### **Phase 2: Social Media Adaptors**
*   **New Directory: `apps/browser-extension/src/adaptors/`**
    *   **Files:** `whatsapp.ts`, `gmail.ts`, `telegram.ts`.
    *   **Logic:** Custom selectors to read message bubbles and "pre-scan" links before the user even hovers over them.

---

## 4. Agent Ownership & Scope

| Agent | Ownership Scope |
| :--- | :--- |
| **`pg-core` (Rust)** | Optimizing the `Scanner` for batch performance and multi-threaded evaluation (where WASM allows). |
| **`pg-features` (Rust)** | Improving metadata extraction from raw text to find "hidden" links in non-standard formats. |
| **`browser-extension`** | DOM Observation, UI Injection (Pre-click warnings), and Social Media adaptors. |
| **`mobile-app`** | (Sprint 12) Implementing the Notification Listener and Device-level proxy. |

---

## 5. Implementation Plan Updates

### **Sprint 11: Active Content Scanning**
- **S11-T1:** Implement `MutationObserver` in Content Scripts for real-time link discovery.
- **S11-T2:** Build the `LinkShield` UI (mini-badges next to detected URLs).
- **S11-T3:** Create specialized adaptors for **WhatsApp Web** and **Gmail** to intercept "as-received" messages.
- **S11-T4:** Add WASM `batch_scan` support to optimize page-wide scanning.

### **Sprint 12: OS-Level Integration & Notifications**
- **S12-T1:** (Desktop) Implement background "Link Listener" for system-wide shortcuts.
- **S12-T2:** (Mobile) Notification Interceptor for Android (Accessibility Service).
- **S12-T3:** (Mobile) SMS/Messaging app deep-link interception.

---

## 6. Risk Assessment
*   **Performance:** Scanning every link on a page (like a Google Search result page) could lag the browser. 
    *   *Mitigation:* Use a "View-port based scanner" that only scans links visible on the user's screen.
*   **Privacy:** Reading DOM content for links.
    *   *Mitigation:* Ensure scanning remains 100% local (WASM) and never uploads message text to any server.
