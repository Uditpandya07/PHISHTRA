/**
 * Google Analytics 4 (GA4) helper for Phishtra Web Dashboard.
 * Reads Measurement ID from VITE_GA_MEASUREMENT_ID (e.g. G-XXXXXXXXXX).
 */

declare global {
  interface Window {
    dataLayer: unknown[];
    gtag: (...args: unknown[]) => void;
  }
}

const GA_ID = ((import.meta as any).env?.VITE_GA_MEASUREMENT_ID as string | undefined) || 'G-68XZXTPF8Y';
let initialized = false;

export function initGA(): void {
  if (initialized || !GA_ID || typeof window === 'undefined') return;
  initialized = true;

  const existingScript = document.querySelector<HTMLScriptElement>(
    `script[src*="googletagmanager.com/gtag/js?id=${encodeURIComponent(GA_ID)}"]`,
  );
  if (!existingScript) {
    const script = document.createElement('script');
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA_ID)}`;
    document.head.appendChild(script);
  }

  window.dataLayer = window.dataLayer || [];
  if (typeof window.gtag !== 'function') {
    window.gtag = function gtag() {
      // gtag.js requires `arguments` objects in dataLayer; plain Arrays are ignored.
      // eslint-disable-next-line prefer-rest-params
      window.dataLayer.push(arguments);
    };
  }
  window.gtag('js', new Date());
  window.gtag('config', GA_ID, { send_page_view: false });
}

export function trackPageView(path: string): void {
  if (!GA_ID || typeof window === 'undefined' || typeof window.gtag !== 'function') return;
  window.gtag('event', 'page_view', {
    page_path: path,
    page_location: window.location.href,
    page_title: document.title,
  });
}
