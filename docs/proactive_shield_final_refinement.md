# Master Refinement Specification v3.0: High-Fidelity Stability

## 1. Objective
Achieve absolute console stability and 100% detection reliability by resolving edge cases in the messaging bridge and deep-nested DOM observation.

---

## 2. Problem Statement
1.  **Persistent Console Noise**: "Uncaught (in promise)" errors continue to appear because Promise-based messaging in Chrome MV3 is unstable when channels are closed abruptly.
2.  **Gmail Detection Gap**: Phishing links like `p@ypal.com` are missed because modern Gmail DOM structures (iframes/nested divs) require more precise observation selectors.
3.  **Initialization Race**: Scan requests arriving before WASM is 100% ready can trigger timeouts or silent failures.

---

## 3. Technical Solution Roadmap

### A. Stable Messaging Bridge (Agent: `AGENT_BROWSER_EXTENSION`)
*   **Target**: `src/content/messenger.ts`
*   **Logic**: Switch `safeSendMessage` from Promises to **Callback-based** `chrome.runtime.sendMessage`.
*   **Logic**: Explicitly check `chrome.runtime.lastError` to swallow channel-closure warnings during navigation.

### B. Gmail Adaptor Audit (Agent: `AGENT_BROWSER_EXTENSION`)
*   **Target**: `src/content/social-adaptors/gmail-adaptor.ts`
*   **Logic**: Update selectors to target `.ii.gt` and `.a3s.aiL` (modern Gmail email bodies).
*   **Logic**: Ensure deep-nested link extraction is robust to Gmail's internal link-wrapping.

### C. Engine Readiness Lock (Agent: `AGENT_CORE_ENGINE`)
*   **Target**: `src/background/index.ts`
*   **Logic**: Implement a "Ready Gate" for all message handlers. Use `await initializePromise` inside the `onMessage` listener to ensure the engine is fully loaded before processing scans.

---

## 4. Implementation Scope

| Component | Target Files | Primary Agent |
| :--- | :--- | :--- |
| **Stable Messenger** | `src/content/messenger.ts` | `AGENT_BROWSER_EXTENSION` |
| **Gmail Reliability** | `src/content/social-adaptors/gmail-adaptor.ts` | `AGENT_BROWSER_EXTENSION` |
| **Engine Readiness** | `src/background/index.ts` | `AGENT_CORE_ENGINE` |
| **Scanner Orchestration** | `src/scanner/ScannerService.ts` | `AGENT_CORE_ENGINE` |

---

## 5. Success Criteria
1.  **Zero Red Text**: Absolute console silence during page load and navigation.
2.  **100% Gmail Detection**: Links like `p@ypal.com` are consistently flagged with red badges.
3.  **Robust Recovery**: Extension remains functional after browser-triggered service worker suspension.
