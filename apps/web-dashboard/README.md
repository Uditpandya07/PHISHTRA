# Phishtra Executive Web Dashboard & Threat Lab Showcase

The **Phishtra Web Dashboard** is a high-performance, responsive web showcase and administrative telemetry interface. Built with React 19, TypeScript, Vite, Framer Motion, and `@react-three/fiber`, the dashboard demonstrates Phishtra's detection capabilities through interactive threat labs, 3D viewport scenes, and simulated attack cockpits.

---

## 🎨 Architectural & Visual Highlights

- **GPU-Accelerated 3D Visualizations**: Uses Three.js and `@react-three/fiber` for rendering dynamic `CyberShield3DHero`, radar console sweeps, and interactive particle fields.
- **Lenis Smooth Scroll & Particle Throttling**: Employs requestAnimationFrame hardware-aligned smooth scrolling (`lerp: 0.1`) and canvas rendering loops throttled for 60 FPS fluidity.
- **Interactive Threat Cockpits**:
  - `CyberRadarConsole.tsx`: Real-time streaming threat feed with automated classification tags.
  - `PhishtraCockpitMockup.tsx`: Interactive URL detonator and live heuristics inspector.
  - `DemoReel.tsx`: Interactive video showcase covering Android, browser, and enterprise email threat scenarios.
  - `RealEmailApp.tsx`: Mock enterprise inbox showcasing pre-click url warning cards and header analysis.

---

## 🛠️ Key Component Breakdown

```
apps/web-dashboard/src/
├── components/
│   ├── animations/         # Magnetic interactions, Page transitions, Particle overlays
│   ├── landing/            # BackgroundAtmosphere, StickyPillars, ThreatMarqueeManifesto
│   └── scenes/v3/          # CyberShield3DHero, CyberRadarConsole, PhishtraCockpitMockup
├── layouts/                # PublicLayout, Header navigation, Glassmorphism navbar
├── pages/                  # DashboardOverview, DemoReel, RealEmailApp, AndroidMailDemo
├── store/                  # Zustand state stores (auth, threat feeds, modal states)
└── styles/                 # Custom CSS variables, Aurora background shaders, glass utilities
```

---

## 🚀 Development & Build Workflow

```powershell
# Install node dependencies
npm install

# Start development server with HMR
npm run dev

# Run ESLint & TypeScript validation
npm run lint

# Build optimized production bundle
npm run build
```

The production output will be generated in `dist/` ready for static deployment.
