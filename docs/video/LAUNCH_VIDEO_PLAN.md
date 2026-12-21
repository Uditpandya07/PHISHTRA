# Phishtra Product Launch Video — Comprehensive Production Plan

**Benchmark Reference:** EyesOn Studio (`https://eyeson.agency/` & `@Eyeson.Studio` — *Showreel 2026*, *Claude AI*, *PayPal*, *Dropbox*, *Notion*)
**Format:** `1920×1080` (16:9), `60 fps`, `30.0 seconds` (`1800 frames`), rendered to MP4 via **Remotion** (`remotion-dev/remotion`) + interactive local preview at `/#/youtube-promo`.

---

## 1. Visual & Motion Principles Learned from EyesOn Studio

1. **Tight 2–4.5s Beat Cadence:** Zero static slides. Every beat has continuous camera drift (`scale`, `translateY`, `rotateX/Y` perspective) and purposeful spring/cubic-bezier easing.
2. **Monochromatic Brand Discipline + Hard Contrast Cuts:**
   - Primary canvas: Obsidian `#050810`
   - Brand accent: Electric Cyan `#00E1FF` (reserved strictly for active telemetry, scanner beam, and brand lockup)
   - Hard contrast beat: Pure Editorial White `#F8FAFC` (modeled after Claude AI's `"Read it."` and PayPal's `"Security"` beats)
   - Threat state: Alert Crimson `#EF4444` (only for intercepted phishing URLs)
   - Zero rainbow gradients, zero floating neon blobs, zero sparkle icons.
3. **3D Perspective-Tilted UI & Cursor/Scanner Choreography:**
   - Perspective-tilted browser & code windows (`perspective(1400px) rotateX(...) rotateY(...)`) instead of flat screenshots.
   - Vector pointer cursor moving intentionally to a phishing link, triggering a vertical glowing cyan scanner wipe (modeled after Dropbox's light-bar wipe) before navigation completes.
4. **Truthful, Verified Product Claims Only:**
   - Only real Phishtra capabilities and measured benchmarks (`1.14% / 0.00%` BlockOnly / real-web FP on `n_test = 11,860`, `4.12% / 1.40%` at Warn+, `0 bytes` URL telemetry, `pg_core` Rust/WASM). No invented metrics.

---

## 2. Storyboard & Frame-by-Frame Beat Sheet (30s @ 60fps = 1,800 frames)

| Beat | Time | Frames | Visual & Motion Choreography | On-Screen Copy |
|---|---|---|---|---|
| **1. Hook** | `0.0s–4.0s` | `0–240` | Obsidian studio vignette + subtle 1px orbital wireframe ring + blurred threat link pill (`https://xn--pple-43d.com`) rising into crisp focus. | `A single click.` |
| **2. 3D Browser & Scanner Wipe** | `4.0s–9.5s` | `240–570` | 3D perspective-tilted Chromium window showing a deceptive login prompt. Vector cursor glides onto the link; a vertical cyan scanner beam sweeps across before navigation fires -> `BLOCKED` Shield Card (`HOMOGLYPH_SKELETON`, `BRAND_IMPERSONATION`). | `Stopped before it loads.` |
| **3. Hard White Contrast + Pipeline Track** | `9.5s–15.0s` | `570–900` | Sudden hard cut to `#F8FAFC` pure white canvas. Kinetic statement `"Before it loads."` transitions into a horizontal 4-node capability track (`URL Parse` → `Homoglyph` → `Rule Pack` → `DOM Shield`) linked by an animated cyan progress line. | `Before it loads.` / `4 local stages.` |
| **4. 3D WASM Code & Benchmark Beat** | `15.0s–20.5s` | `900–1230` | Pitch-black `#03050a` canvas with 1px wireframe terminal box. Monospace kinetic typing: `pg_core::scan_url(url, ctx)` → `RiskLevel::Critical` + verified held-out benchmark readout (`0 / 1,289` real-web block FPs). | `Runs in browser memory.` |
| **5. Zero-Egress Privacy Shield** | `20.5s–25.5s` | `1230–1530` | Frosted-glass vertical center panel over subtle network grid showing outbound URL telemetry locked at `0 B`. | `Zero URL telemetry.` / `Your browsing stays yours.` |
| **6. Brand Lockup** | `25.5s–30.0s` | `1530–1800` | Radial studio vignette, Phishtra emblem + wordmark scale-in, concise tagline, and `phishtra.com`. | `Phishtra` / `Pre-click phishing defense.` |

---

## 3. Tech Stack (GitHub Open-Source Libraries)
- **`remotion-dev/remotion`** (`remotion`, `@remotion/cli`, `@remotion/player`): Frame-accurate React composition + headless Chromium + FFmpeg MP4 rendering (`1920×1080`, `60fps`, `H.264`).
- **`lucide-react`**: Crisp 1.5px stroke technical iconography.
- **Google Fonts (`Space Grotesk`, `Inter`, `JetBrains Mono`)**: Matches Phishtra's production typography.
