# Android Debug Stabilization Sprint Plan

## Goal

Stabilize the Android app as a realtime system while staying strictly inside
the scope defined by `.agents/AGENT_DEBUG.md`.

The plan follows the dependency order exposed by the audit:

1. Remove known production regressions.
2. Remove blocking work from production paths.
3. Decouple rendering from Accessibility timing.
4. Reduce synchronization aggressiveness.
5. Simplify VPN orchestration into one authoritative packet path.

---

## Sprint 1 — Close Known Regressions

### Objective
Resolve the three agent-confirmed defects that remain unfixed before changing
larger architecture.

### Tasks
1. **SYS-BUG-1 — Overlay service lifecycle**
   - Remove invalid foreground-service declaration from the non-foreground
     badge overlay service.
   - Verify the service no longer claims a foreground-service type without
     calling `startForeground()`.
2. **F3-BUG-3 — Notification scan starvation**
   - Raise the notification scan throughput ceiling so active group chats do
     not silently drop URL scans under ordinary burst traffic.
3. **F1-BUG-5 — Duplicate badge dispatch**
   - Remove the redundant batch update in the pre-scanned accessibility path.

### Deliverables
- Manifest/service lifecycle mismatch removed.
- Notification listener accepts realistic burst traffic.
- Pre-scanned URL path emits one badge batch, not two.

### Quality Tests
- `:app:compileDebugKotlin`
- Unit/regression checks around notification and pre-click flows
- Manual static verification:
  - overlay service has no invalid `foregroundServiceType`
  - one pre-scanned path -> one overlay batch dispatch

---

## Sprint 2 — Remove Production Blocking

### Objective
Eliminate blocking coroutine bridges in production code.

### Tasks
1. Replace `ThreatScorer.persistFeedback()` blocking persistence with async IO.
2. Remove blocking watchdog database lookup by moving health checks to a
   suspend-compatible worker path.
3. Re-audit VPN startup comments and implementations to ensure configuration
   loads remain suspend-based and no stale `runBlocking` assumptions survive.

### Deliverables
- No production `runBlocking` remains in agent-scoped files.
- Persistence and watchdog behavior remain functionally equivalent.

### Quality Tests
- Search gate: zero production `runBlocking` call sites
- `:app:compileDebugKotlin`
- Existing scanner and VPN unit tests

---

## Sprint 3 — Make the Renderer Read-Only

### Objective
Enforce the one-way data flow required by the debug agent:

`Accessibility -> spatial cache -> renderer`

### Tasks
1. Move Accessibility-derived node refresh work out of the render engine.
2. Introduce immutable spatial snapshots as the renderer input contract.
3. Ensure the renderer only interpolates and paints cached coordinates.

### Deliverables
- `RealtimeOverlaySyncEngine` no longer calls Accessibility APIs.
- Renderer consumes snapshot data only.
- Accessibility owns spatial refresh decisions.

### Quality Tests
- Search gate: no Accessibility API usage from render path
- Unit coverage for snapshot interpolation behavior
- Scroll regression test: render loop remains functional without node refreshes

---

## Sprint 4 — Reduce Synchronization Aggressiveness

### Objective
Prefer perceptual stability over pixel-perfect chase behavior.

### Tasks
1. Coalesce scroll/content-change spatial refreshes.
2. Rate-limit expensive refresh work outside rendering.
3. Tune interpolation and invalidation so badges settle calmly instead of
   chasing every transient event.

### Deliverables
- Lower refresh frequency during scroll storms.
- Fewer invalidations without stale badge removal regressions.
- Stable visible motion under fling-heavy screens.

### Quality Tests
- Existing overlay tests
- New timing-focused tests for refresh coalescing
- Manual profiling checklist:
  - no binder work in frame callback
  - bounded refresh count during repeated scroll events

---

## Sprint 5 — Simplify VPN Decision Flow

### Objective
Reduce orchestration ambiguity while preserving current fail-closed behavior.

### Tasks
1. Map every packet decision side path in:
   - `VpnPacketForwarder`
   - `AuthoritativeForwarder`
   - `PhishGuardVpnService`
   - `TcpForwarder`
2. Collapse decisions toward one authoritative sequence:
   - packet
   - domain extraction
   - verdict gate
   - allow or sinkhole
   - forward
3. Remove duplicated or bypass-style branches only where behavior remains
   provably equivalent.

### Deliverables
- Documented authoritative packet path.
- Reduced duplicate decision points.
- Existing DNS/SNI/QUIC/fail-closed behavior preserved.

### Quality Tests
- VPN pipeline integration tests
- Regression suite for DNS, QUIC, SNI, and sinkhole behavior
- Explicit branch-coverage review for verdict gates

---

## Sprint 6 — System Verification and Release Readiness

### Objective
Prove that the stabilization work holds together as one system.

### Tasks
1. Re-run production blocker audit.
2. Re-run overlay architecture audit.
3. Re-run VPN pipeline audit.
4. Produce final residual-risk list and release checklist.

### Deliverables
- Final stabilization report
- Remaining-risk register, if any
- Verified build/test summary

### Quality Tests
- `:app:compileDebugKotlin`
- `:app:testDebugUnitTest`
- Targeted instrumentation/manual verification checklist for:
  - fast scroll
  - notification bursts
  - VPN startup/recovery
  - malicious URL blocking

