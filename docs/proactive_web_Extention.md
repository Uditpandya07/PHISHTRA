# Roadmap: PhishGuard Proactive Web Extension

This document outlines the specific sprints and tasks required to transition the PhishGuard Browser Extension from a reactive navigation interceptor to a proactive, real-time shielding model.

---

## 1. Core Objective
Transform the extension to detect and visually flag phishing threats **as they appear on the screen** (in emails, chat messages, or search results) before the user even moves their mouse to click.

---

## 2. Sprint-by-Sprint Implementation

### **Sprint A: Real-time DOM Link Discovery**
*Focus: Background discovery and high-volume link extraction.*
*   **SA-T1: MutationObserver Integration**
    *   **Agent:** `browser-extension` (Content Script)
    *   **Task:** Implement a persistent observer that detects newly added `<a>` tags and text-based URLs in the DOM (e.g., when a new message pops up in WhatsApp, or as soon as a user opens an email).
*   **SA-T2: WASM Batch Scan FFI**
    *   **Agent:** `pg-core` / `pg-ffi` (Rust)
    *   **Task:** Add a `scan_batch` endpoint to the WASM core to allow processing 50+ URLs in a single call without serialisation overhead.
*   **SA-T3: Viewport-Only Scanning**
    *   **Agent:** `browser-extension` (Content Script)
    *   **Task:** Use the Intersection Observer API to only scan links that are currently visible to the user, preventing performance lag on long pages.

### **Sprint B: "Link Shield" Visual Feedback**
*Focus: UI/UX for proactive warnings.*
*   **SB-T1: Shadow DOM Status Badges**
    *   **Agent:** `browser-extension` (Content Script)
    *   **Task:** Inject mini "Shield" icons (Green/Red/Yellow) next to discovered links. Use Shadow DOM to prevent the website's CSS from breaking our badges.
*   **SB-T2: Proactive Tooltips**
    *   **Agent:** `browser-extension` (Content Script)
    *   **Task:** Show a "PhishGuard Analysis" tooltip when the user hovers over a flagged link, explaining the matched signals (e.g., "LeetSpeak Detected").
*   **SB-T3: Click-Prevention Layer**
    *   **Agent:** `browser-extension` (Content Script)
    *   **Task:** Automatically disable clicks on `CRITICAL` risk links, forcing the user to click "Confirm" in a PhishGuard modal to proceed.

### **Sprint C: Specialized App Adaptors (The "Social" Layer)**
*Focus: Deep integration with high-risk communication platforms.*
*   **SC-T1: WhatsApp Web Adaptor**
    *   **Agent:** `browser-extension` (Adaptor Service)
    *   **Task:** Custom selectors to read links inside encrypted chat bubbles as they are decrypted and rendered.
*   **SC-T2: Gmail/Outlook Web Adaptor**
    *   **Agent:** `browser-extension` (Adaptor Service)
    *   **Task:** Scan incoming email bodies and "pre-scan" links hidden behind tracking redirectors (e.g., `link.email-service.com/click?...`).
*   **SC-T3: Slack/Telegram Web Adaptor**
    *   **Agent:** `browser-extension` (Adaptor Service)
    *   **Task:** Handling real-time message streams in enterprise messaging apps.

### **Sprint D: Predictive Hover Intent**
*Focus: Reducing latency through user behavior prediction.*
*   **SD-T1: Hover-Triggered Deep Scan**
    *   **Agent:** `browser-extension` / `ScannerService`
    *   **Task:** If a link hasn't been scanned yet, trigger a high-priority "Deep Scan" as soon as the user's mouse enters the link's proximity.
*   **SD-T2: Result Prefetching**
    *   **Agent:** `ScannerService`
    *   **Task:** Prefetch risk metadata for the top 5 links on a page based on visibility and previous user behavior.

---

## 3. Agent Ownership Matrix

| Agent | Responsibility |
| :--- | :--- |
| **`pg-core` (Rust)** | High-speed batch evaluation and semantic rule matching. |
| **`pg-features` (Rust)** | URL normalization and LeetSpeak pattern extraction from raw text. |
| **`browser-extension`** | DOM Observation, Site-specific adaptors, and the Shield UI layer. |
| **`pg-explain` (Rust)** | Generating user-friendly reasons for why a specific link on a page was flagged. |

---

## 4. Quality Gates & Metrics
*   **Latency:** Batch scan of 20 links must complete in under **150ms**.
*   **UI Stability:** Zero layout shifts on the host website when PhishGuard badges are injected.
*   **Accuracy:** Proactive "Link Shield" must maintain a <0.1% False Positive rate on major brand domains.
