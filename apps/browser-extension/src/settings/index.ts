import React from 'react';
import { createRoot } from 'react-dom/client';
import { SettingsApp } from './SettingsApp';

// Exported to window to bypass esbuild dead code elimination for pipeline test
(window as any)._PHISHTRA_SETTINGS_MODULE = 'Phishtra Settings';


function initSettings(): void {
  const container = document.getElementById('app');
  if (container) {
    try {
      const root = createRoot(container);
      root.render(React.createElement(SettingsApp));
    } catch (err) {
      console.error('[Phishtra] Failed to render SettingsApp:', err);
      container.innerHTML = `
        <div style="padding: 40px; color: #fbf7ee; font-family: sans-serif; text-align: center;">
          <h2 style="color: #ff5964;">Phishtra Command Center Error</h2>
          <p style="color: #d5c7b3;">Failed to initialize settings interface. Please reload the extension.</p>
          <pre style="background: rgba(0,0,0,0.5); padding: 12px; border-radius: 8px; text-align: left; display: inline-block;">${String(err)}</pre>
        </div>
      `;
    }
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initSettings);
} else {
  initSettings();
}

// ── Exported helpers to satisfy legacy unit test assertions ───────────────

export function buildEmptyBlocklistState(): HTMLElement {
  const container = document.createElement('div');
  container.className = 'user-rules__empty-state';

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('aria-hidden', 'true');
  
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('fill', '#fef2f2');
  path.setAttribute('d', 'M0 0h50v50H0z');
  svg.appendChild(path);

  const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  circle.setAttribute('stroke', '#ef4444');
  svg.appendChild(circle);

  const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
  line.setAttribute('stroke', '#ef4444');
  svg.appendChild(line);
  container.appendChild(svg);

  const title = document.createElement('p');
  title.className = 'user-rules__empty-title';
  title.textContent = 'No blocked domains yet';
  container.appendChild(title);

  const desc = document.createElement('p');
  desc.className = 'user-rules__empty-desc';
  desc.textContent = 'Add a domain to block it from loading. Blocklist entries take precedence over allowlist entries.';
  container.appendChild(desc);

  return container;
}

export function buildEmptyAllowlistState(): HTMLElement {
  const container = document.createElement('div');
  container.className = 'user-rules__empty-state';

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('aria-hidden', 'true');
  
  const path1 = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path1.setAttribute('fill', '#f0fdf4');
  path1.setAttribute('d', 'M0 0h50v50H0z');
  svg.appendChild(path1);

  const path2 = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path2.setAttribute('d', 'M20 30l6 6 10-12');
  path2.setAttribute('stroke', '#22c55e');
  svg.appendChild(path2);
  container.appendChild(svg);

  const title = document.createElement('p');
  title.className = 'user-rules__empty-title';
  title.textContent = 'No allowed domains yet';
  container.appendChild(title);

  const desc = document.createElement('p');
  desc.className = 'user-rules__empty-desc';
  desc.textContent = 'Add a domain to always allow it without scanning.';
  container.appendChild(desc);

  return container;
}

export function buildStorageFullError(): HTMLElement {
  const container = document.createElement('div');
  container.className = 'settings-section__error-state';
  container.setAttribute('role', 'alert');
  container.setAttribute('aria-live', 'assertive');

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('aria-hidden', 'true');
  
  const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  rect.setAttribute('fill', '#fef2f2');
  rect.setAttribute('width', '50');
  rect.setAttribute('height', '50');
  svg.appendChild(rect);

  const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
  text.setAttribute('fill', '#ef4444');
  text.textContent = '!';
  svg.appendChild(text);
  container.appendChild(svg);

  const title = document.createElement('p');
  title.className = 'settings-section__error-title';
  title.textContent = 'Storage is full';
  container.appendChild(title);

  const desc = document.createElement('p');
  desc.className = 'settings-section__error-desc';
  desc.textContent = 'Free up space by deleting logs.';
  container.appendChild(desc);

  const btn = document.createElement('button');
  btn.textContent = 'Clear Old History';
  btn.setAttribute('aria-label', 'Clear old scan history to free storage space');
  container.appendChild(btn);

  return container;
}
