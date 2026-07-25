# Phishtra Web Dashboard

## Overview
This application serves as the public marketing showcase and web dashboard for Phishtra. It features a complex, responsive single-page application (SPA) built with React, Vite, and Three.js (via `@react-three/fiber`) for rich 3D elements and animations.

## Tech Stack
- **Framework:** React 19 + TypeScript
- **Build Tool:** Vite
- **3D Engine:** Three.js + `@react-three/fiber` + `@react-three/drei`
- **Animations:** GSAP, Framer Motion
- **State Management:** Zustand

## Running Locally

To run the development server:

```bash
npm install
npm run dev
```

The application will be available at `http://localhost:5173`.

## Building for Production

To create a static production build:

```bash
npm run build
```

The output will be generated in the `dist` directory, which can be served by any static file server.
