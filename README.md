# Phishtra Public Showcase

This repository is a public GitHub Pages showcase for a private commercial cybersecurity project. The product is an anti-phishing protection system with a Chrome browser extension and Android app, but the real source code and proprietary detection implementation are not published here.

The website is designed for recruiters, internship applications, investors, and technical reviewers who need to understand the product direction, architecture, UX quality, and engineering seriousness without exposing sensitive internals.

## Run locally

No backend or build step is required.

Open `index.html` directly in a browser, or serve the folder with any static server:

```powershell
python -m http.server 8080
```

Then visit `http://localhost:8080`.

## Deploy with GitHub Pages

1. Push `index.html`, `styles.css`, `script.js`, `README.md`, and the `assets/` folder to the public repository.
2. In GitHub, open **Settings > Pages**.
3. Set the source to the repository branch and root folder.
4. Save and wait for GitHub Pages to publish the site.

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
