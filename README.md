# Phishtra

**On-device anti-phishing protection that inspects links, lookalike domains, and credential forms in local WebAssembly and Rust before a page loads.** Visited URLs, page DOM signals, and form inputs stay inside browser or device memory—never uploaded to remote inspection servers.

[![Phishtra pre-click warning interstitial blocking a homoglyph login page](docs/screenshots/launch-intercept.jpg)](apps/web-dashboard/public/phishtra-launch.mp4)

**Launch Film (1080p60 MP4):** [Watch / Download `phishtra-launch.mp4`](apps/web-dashboard/public/phishtra-launch.mp4) · **API:** `backend/licensing-service` (FastAPI) · **Extension:** `apps/browser-extension` (Manifest V3 + WASM) · **Web:** `apps/web-dashboard` (React + Vite)

---

## Contents

- [How protection works](#how-protection-works)
- [Product surfaces](#product-surfaces)
- [Architecture](#architecture)
- [Licensing and privacy boundary](#licensing-and-privacy-boundary)
- [Repository layout](#repository-layout)
- [Running it locally](#running-it-locally)
- [Testing and evaluation](#testing-and-evaluation)
- [Deployment](#deployment)
- [License](#license)

---

## How protection works

Every navigation and form submission is evaluated locally in client memory. The licensing backend manages accounts, device bindings, and signed rule-pack distribution—it never receives browsing URLs.

```mermaid
flowchart LR
    A["Link Click or<br/>Navigation"] --> B["pg-url<br/><sub>normalize &amp; IDN/Punycode<br/>registrable domain</sub>"]
    B --> C["pg-features<br/><sub>homoglyphs, entropy,<br/>brand &amp; DOM flags</sub>"]
    C --> D["pg-rules<br/><sub>signed local pack<br/>&amp; user allow/blocklist</sub>"]
    D --> E["pg-policy<br/><sub>precedence &amp;<br/>risk threshold</sub>"]
    E --> F{"Verdict"}
    F -- "Safe / Notice" --> G["Load Page<br/><sub>0 B URL telemetry sent</sub>"]
    F -- "Warn / Block" --> H["Interstitial Shield<br/><sub>explainable signals<br/>&amp; override option</sub>"]

    classDef stop fill:#3a2523,stroke:#d8524a,color:#f2f4f5
    classDef gate fill:#2a3136,stroke:#9fbad4,color:#f2f4f5
    class H stop
    class F gate
```

### Pre-click and DOM inspection sequence

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant B as Browser Extension (MV3)
    participant W as pg-core (Rust / WASM)
    participant P as Signed Local Rule Pack

    U->>B: Clicks link or submits password form
    B->>W: scan_url(url, context)
    W->>P: Match allowlist, blocklist &amp; structural rules
    P-->>W: Matched rule IDs &amp; signal scores
    W-->>B: Verdict + RiskLevel + redacted reasons
    alt High / Critical Risk
        B-->>U: Render Warning Interstitial before load
    else Safe
        B-->>U: Allow navigation (no remote lookup)
    end
```

---

## Product surfaces

| Surface | Path | What it does |
|---|---|---|
| **Browser Extension** | `apps/browser-extension` | Manifest V3 extension for Chrome, Edge, Brave, and Opera. Runs the compiled Rust/WASM `pg-core` scanner, download guard (`chrome.downloads`), custom user rules, and shadow-DOM warning interstitial. |
| **Web Dashboard &amp; Portal** | `apps/web-dashboard` | Public landing site, interactive Threat Lab (`/#/threat-lab`), User Portal (`/#/portal` for licenses, device unbinding, custom domain rules, and billing), and Admin Console (`/#/admin`). |
| **Launch Video Studio** | `apps/launch-video` | Remotion (`1920x1080`, `60fps`) project generating `phishtra-launch.mp4` for `/#/youtube-promo`. |
| **Android Client** | `apps/android` | Kotlin native client integrating `pg-ffi` via JNI for on-device link and VPN/DNS inspection. |
| **iOS Client** | `apps/ios` | Swift client wrapping `pg_ffi` C/Swift bindings (`CoreScanner.swift`). |
| **Desktop Host** | `apps/desktop` | Native desktop companion and host integration. |
| **Licensing Service** | `backend/licensing-service` | FastAPI + SQLite/SQLAlchemy service handling registration, Google OAuth, SVG CAPTCHA + email OTP, 3-tier plans (`developer_trial`, `pro_shield`, `enterprise_fleet`), Stripe checkout/webhooks, and support tickets. |

<table>
<tr>
<td width="50%"><img src="docs/screenshots/launch-threat-hook.jpg" alt="Modern phishing attack vectors: homoglyph lookalikes, 2FA proxy kits, and credential harvesters"><br><sub><b>Threat landscape.</b> Lookalike domains and 2FA proxy kits bypass static blocklists.</sub></td>
<td width="50%"><img src="docs/screenshots/launch-intercept.jpg" alt="Phishtra pre-click warning interstitial blocking a deceptive login page"><br><sub><b>Pre-click intercept.</b> Risk score, matched signals, and safe exit before page load.</sub></td>
</tr>
<tr>
<td><img src="docs/screenshots/launch-pipeline.jpg" alt="Four-stage local detection pipeline and proof cards"><br><sub><b>Local pipeline.</b> URL parsing, homoglyph skeleton math, rule packs, and DOM form shields.</sub></td>
<td><img src="docs/screenshots/launch-privacy.jpg" alt="Legacy cloud extensions vs Phishtra on-device WASM comparison"><br><sub><b>Zero URL telemetry.</b> 0 B outbound browsing data vs. remote cloud lookups.</sub></td>
</tr>
<tr>
<td><img src="docs/screenshots/launch-ecosystem.jpg" alt="Supported Chromium browsers and Phishtra User Portal"><br><sub><b>Browser &amp; portal.</b> Ready on Chrome, Edge, Brave, and Opera with custom domain policies.</sub></td>
<td><img src="docs/screenshots/launch-lockup.jpg" alt="Phishtra launch film brand lockup"><br><sub><b>Launch film.</b> Rendered at 1920x1080 60fps with Remotion (<code>apps/launch-video</code>).</sub></td>
</tr>
</table>

---

## Architecture

```mermaid
flowchart LR
    subgraph Clients
        EXT["Browser Extension<br/><sub>TypeScript · MV3 · WASM</sub>"]
        WEB["Web Dashboard<br/><sub>React 19 · Vite 8</sub>"]
        MOB["Android &amp; iOS<br/><sub>Kotlin JNI · Swift FFI</sub>"]
    end

    subgraph RustCore["Local Detection Core (crates/)"]
        CORE["pg-core<br/><sub>scan pipeline orchestrator</sub>"]
        URL["pg-url &amp; pg-features<br/><sub>IDN skeletons · entropy · DOM flags</sub>"]
        POL["pg-rules &amp; pg-policy<br/><sub>rule matcher · action precedence</sub>"]
        UPD["pg-update<br/><sub>Ed25519 verification · rollback</sub>"]
    end

    subgraph Backend["Licensing Backend (backend/licensing-service)"]
        API["FastAPI<br/><sub>auth · licenses · payments · support</sub>"]
        DB[("SQLite / SQLAlchemy<br/><sub>users · licenses · devices</sub>")]
    end

    EXT -->|in-memory| CORE
    MOB -->|FFI / JNI| CORE
    CORE --> URL --> POL
    EXT -->|Ed25519 packs| UPD
    WEB -->|REST /api/v1| API
    EXT -->|activate / validate key| API
    API --> DB
```

### Rust workspace crates

| Crate | Purpose |
|---|---|
| `pg-core` | Main `Scanner` pipeline orchestrating URL parsing, feature extraction, rule matching, policy evaluation, and `eval_harness`. |
| `pg-url` | URL canonicalization, `psl`-based registrable domain (`eTLD+1`) extraction, and IDN/Punycode handling. |
| `pg-features` | Lexical, homoglyph/brand impersonation, Shannon entropy, obfuscation, and optional `PageSignals` feature extractors. |
| `pg-rules` | JSON rule-pack compiler and fast runtime matcher. |
| `pg-model` | Score provider interface (currently `NoModelScoreProvider` deterministic baseline; no live ML model shipped yet). |
| `pg-policy` | Verdict precedence (`Safe`, `Low`, `Medium`, `High`, `Critical`) and user allowlist/blocklist overrides. |
| `pg-explain` | Human-readable threat explanations and telemetry redaction. |
| `pg-update` | Signed pack verification (`Ed25519`), atomic swap, and rollback persistence. |
| `pg-ffi` | WASM (`wasm-bindgen`), Android JNI, and C/Swift FFI bindings. |
| `pg-license` | Local license key format and entitlement helpers. |
| `pg-storage` | Local storage adapters and caching. |

---

## Licensing and privacy boundary

```mermaid
stateDiagram-v2
    [*] --> developer_trial: 7-day trial (1 device)
    [*] --> pro_shield: Stripe checkout (5 devices)
    [*] --> enterprise_fleet: Admin / volume issue (50 devices)
    developer_trial --> active_bound: activate + bind hardware hash
    pro_shield --> active_bound: activate up to 5 devices
    enterprise_fleet --> active_bound: activate up to 50 devices
    active_bound --> unbound: user unbinds device
    active_bound --> revoked: admin pause / revoke
```

- **Zero URL telemetry:** Browsing URLs, page contents, and form values are never sent to `backend/licensing-service`.
- **What the licensing API stores:** Account metadata, hashed passwords/OTP state, license keys, bound device fingerprints, support tickets, and client IP addresses for trial rate-limiting and audit logs.
- **Signed rule packs:** Rule-pack updates are verified with Ed25519 signatures before loading, with fail-closed rollback on invalid signatures.

---

## Repository layout

```
apps/
  android/               Kotlin Android client + JNI bridge
  browser-extension/     Chrome / Chromium Manifest V3 extension + Vitest suite
  desktop/               Desktop host agent
  ios/                   Swift iOS client + C FFI header
  launch-video/          Remotion 1080p60 product launch video
  web-dashboard/         React + Vite public site, User Portal & Admin Console
backend/
  licensing-service/     FastAPI licensing, auth, Stripe & SMTP service + pytest suite
crates/
  pg-core/               Detection pipeline, CI gate & eval_harness
  pg-url/                URL parser & PSL domain extractor
  pg-features/           Homoglyph, brand, entropy & DOM signal extractors
  pg-rules/              Rule-pack compiler & matcher
  pg-policy/             Risk precedence & decision engine
  pg-model/              Score provider trait (NoModelScoreProvider)
  pg-explain/            Redacted explanation builder
  pg-update/             Signed pack staging & rollback
  pg-ffi/                WASM, JNI & C FFI exports
  pg-license/            License helpers
  pg-storage/            Storage adapters
docs/                    Architecture, eval provenance, legal, ML & video specs
```

---

## Running it locally

**Prerequisites:** Rust toolchain, Node.js 20+, and Python 3.12 (for the licensing API).

**Web dashboard**

```powershell
cd apps/web-dashboard
npm install
npm run dev                  # http://127.0.0.1:5173
```

**Browser extension**

```powershell
cd apps/browser-extension
npm install
npm run build                # load apps/browser-extension/dist in chrome://extensions
```

**Licensing API**

```powershell
cd backend/licensing-service
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn src.main:app --reload --port 8080
```

**Launch video (Remotion)**

```powershell
cd apps/launch-video
npm install
npx remotion render src/index.ts PhishtraLaunch out/phishtra-launch.mp4
```

---

## Testing and evaluation

```powershell
# Rust core tests (offline)
cargo test --workspace --offline

# Browser extension typecheck & unit tests
cd apps/browser-extension && npx tsc --noEmit && npm test

# Web dashboard typecheck & build
cd apps/web-dashboard && npx tsc --noEmit && npm run build

# Licensing API tests
cd backend/licensing-service && pytest
```

> **Regression-only CI gate:** `cargo test -p pg-core --test ci_fixture_gate` runs on 200 synthetic first-party URLs in `crates/pg-core/tests/fixtures/` solely to catch code regressions. **Do not cite CI fixture numbers externally as detection performance.**
>
> **Held-out evaluation:** See [`docs/eval/DATA_SOURCES.md`](docs/eval/DATA_SOURCES.md) for license provenance and instructions to run `cargo run -p pg-core --release --example eval_harness` against local PhishTank and real-web benign strata (`1.14%` BlockOnly TPR / `0.00%` real-web BlockOnly FPR on `n_test = 11,860`, `4.12%` / `1.40%` at `Warn+`).

---

## Deployment

- **Web dashboard:** Deployed via AWS Amplify (`apps/web-dashboard/amplify.yml`), pointed at the HTTPS licensing API via `VITE_API_URL`.
- **Licensing API:** Packaged via `backend/licensing-service/Dockerfile` and run behind Caddy HTTPS reverse proxy with a persistent SQLite volume (`/app/data/phishtra.db`). Secrets (`PG_LICENSING_SECRET_KEY`, `PG_LICENSING_ADMIN_API_KEY`, `PG_LICENSING_GOOGLE_CLIENT_ID`, `SMTP_*`, Stripe keys) are injected via container environment variables and never committed; the service refuses to start without the first two. Set `PG_LICENSING_TRUSTED_PROXIES` to Caddy's address so that rate limits and free trials see real client IPs.

---

## License

Commercial Proprietary Software. All rights reserved by Phishtra Security Engineering.
