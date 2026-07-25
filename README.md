# Phishtra Public Showcase

This repository is a public GitHub Pages showcase for a private commercial cybersecurity project. The product is an anti-phishing protection system with a Chrome browser extension and Android app, but the real source code and proprietary detection implementation are not published here.

The website is designed for recruiters, internship applications, investors, and technical reviewers who need to understand the product direction, architecture, UX quality, and engineering seriousness without exposing sensitive internals.

## Run locally

The web dashboard is built with React, Vite, and Three.js.

```powershell
cd apps/web-dashboard
npm install
npm run dev
```

Then visit `http://localhost:5173`.

## Deploy

The web dashboard can be deployed as a static site after building:

```powershell
cd apps/web-dashboard
npm run build
```
The static files will be in the `dist` directory.

## Replace branding and assets

- Product name: replace `Phishtra` in `index.html`, `README.md`, and visible copy.
- Logo: replace `assets/logo.png`.
- Screenshots: replace files under `assets/screenshots/` with real captures using the same filenames.
- Contact links: update the GitHub, LinkedIn, email, and demo video links in the resume/interview section.

## Screenshot status

The Chrome extension development build was verified with `npm run build:dev` from `apps/browser-extension` after a Windows file-lock permission issue was resolved by rerunning with elevated permissions.

Android tooling is present and an AVD named `Pixel_9_Pro` exists, but no emulator/device was connected during this pass. Real Android screenshots were not captured.

The gallery currently uses polished placeholder images with the requested filenames:

- `assets/screenshots/popup.png`
- `assets/screenshots/warning.png`
- `assets/screenshots/onboarding.png`
- `assets/screenshots/settings.png`
- `assets/screenshots/android-home.png`
- `assets/screenshots/android-warning.png`
- `assets/screenshots/android-onboarding.png`
- `assets/screenshots/android-settings.png`

These placeholders are safe to replace with real product screenshots later.

## Security disclosure boundary

This showcase intentionally avoids publishing private source code, exact detection algorithms, proprietary rules, internal datasets, API keys, internal APIs, and sensitive implementation details. Security claims are intentionally conservative; the product is under active development and does not claim perfect phishing protection.
