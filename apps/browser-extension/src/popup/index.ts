/**
 * Popup entry point.
 *
 * S6_75-T5, T6, T7, T8: License enforcement gate, activation UI,
 * regeneration flow, license state badge, and warning banner on expiry.
 */

import { LicenseState } from '../shared/license-constants';
import type { LicenseValidationResult } from '../shared/license-constants';
import { checkScanAllowed, activateLicense, LICENSE_MESSAGE_TYPES } from '../shared/license-client';
import {
  renderLicenseBadge,
  renderLicenseWarningBanner,
  renderActivationScreen,
  renderRegenerationScreen,
  renderScannerLockedOverlay,
} from './license-ui';

// ── DOM refs ───────────────────────────────────────────────────────────────

const appEl = document.getElementById('app');
if (!appEl) throw new Error('Popup root #app element not found');

// ── State ──────────────────────────────────────────────────────────────────

interface PopupState {
  licenseResult: LicenseValidationResult | null;
  canScan: boolean;
  currentView: 'scanner' | 'activation' | 'regeneration';
}

const state: PopupState = {
  licenseResult: null,
  canScan: false,
  currentView: 'scanner',
};

// ── Render ─────────────────────────────────────────────────────────────────

function renderLicensePopup(): void {
  if (!state.licenseResult) return;

  if (state.currentView === 'activation') {
    renderActivationScreen(appEl, state.licenseResult, handleActivate, () => {
      state.currentView = 'regeneration';
      renderLicensePopup();
    });
    return;
  }

  if (state.currentView === 'regeneration') {
    renderRegenerationScreen(appEl, () => {
      state.currentView = 'scanner';
      renderLicensePopup();
    });
    return;
  }

  // Default: scanner view
  if (!state.canScan) {
    renderScannerLockedOverlay(appEl, state.licenseResult);

    // Add an "Activate" action button for locked states
    const activateBtn = document.createElement('button');
    activateBtn.className = 'scanner-locked__activate-btn';
    activateBtn.textContent = 'Activate License';
    activateBtn.addEventListener('click', () => {
      state.currentView = 'activation';
      renderLicensePopup();
    });
    appEl.appendChild(activateBtn);

    // Add a "Buy License" button for trial-expired/expired
    if (
      state.licenseResult.state === LicenseState.TrialExpired ||
      state.licenseResult.state === LicenseState.Expired
    ) {
      const buyBtn = document.createElement('button');
      buyBtn.className = 'scanner-locked__buy-btn';
      buyBtn.textContent = 'Buy License';
      buyBtn.addEventListener('click', () => {
        window.open('https://phishguard.dev/pricing', '_blank');
      });
      appEl.appendChild(buyBtn);
    }

    return;
  }

  // ── S6_75-T8: Scanner is active — show scan UI with badge & warning banner ──
  appEl.innerHTML = '';
  appEl.className = 'scanner-active';

  // Header with badge
  const header = document.createElement('div');
  header.className = 'scanner-active__header';

  const title = document.createElement('h1');
  title.textContent = 'PhishGuard';
  header.appendChild(title);

  const badgeContainer = document.createElement('div');
  badgeContainer.id = 'license-badge';
  header.appendChild(badgeContainer);
  appEl.appendChild(header);

  // Render badge
  const badgeEl = document.getElementById('license-badge');
  if (badgeEl) {
    renderLicenseBadge(badgeEl, state.licenseResult);
  }

  // ── S6_75-T8: Warning banner for expired / nearing-expiry ─────────────────
  const warningContainer = document.createElement('div');
  warningContainer.id = 'license-warning-banner';
  warningContainer.style.marginBottom = '12px';
  appEl.appendChild(warningContainer);

  if (state.licenseResult) {
    renderLicenseWarningBanner(
      warningContainer,
      state.licenseResult,
      // onActivate: navigate to activation screen
      () => {
        state.currentView = 'activation';
        renderLicensePopup();
      },
      // onBuy: open pricing page
      () => {
        window.open('https://phishguard.dev/pricing', '_blank');
      },
    );
  }

  // Scan input area (placeholder for future Sprint 9 scanner UI)
  const scanSection = document.createElement('div');
  scanSection.className = 'scanner-active__input-area';

  const input = document.createElement('input');
  input.type = 'text';
  input.placeholder = 'Enter a URL to scan…';
  input.className = 'scanner-active__input';
  scanSection.appendChild(input);

  const scanBtn = document.createElement('button');
  scanBtn.className = 'scanner-active__scan-btn';
  scanBtn.textContent = 'Scan';
  scanBtn.disabled = true;
  scanSection.appendChild(scanBtn);
  appEl.appendChild(scanSection);

  // Enable scan button when input is non-empty
  input.addEventListener('input', () => {
    scanBtn.disabled = !input.value.trim();
  });

  // License info footer
  const footer = document.createElement('div');
  footer.className = 'scanner-active__footer';

  const licenseLink = document.createElement('button');
  licenseLink.className = 'scanner-active__license-link';
  licenseLink.textContent = 'Manage License';
  licenseLink.addEventListener('click', () => {
    chrome.runtime.openOptionsPage();
  });
  footer.appendChild(licenseLink);
  appEl.appendChild(footer);
}

// ── Handlers ───────────────────────────────────────────────────────────────

async function handleActivate(key: string): Promise<void> {
  try {
    const result = await activateLicense(key);
    if (result.success) {
      state.licenseResult = {
        state: result.state,
        days_remaining: result.days_remaining,
        product_tier: result.product_tier,
        message: result.message,
      };
      state.canScan = LicenseState.canScan(result.state);
      state.currentView = 'scanner';
      renderLicensePopup();
    } else {
      // Show error inline on activation screen
      const errorEl = appEl.querySelector('.license-activation__error') as HTMLElement | null;
      if (errorEl) {
        errorEl.textContent = result.message;
      } else {
        const err = document.createElement('p');
        err.className = 'license-activation__error';
        err.textContent = result.message;
        appEl.appendChild(err);
      }
    }
  } catch (err) {
    const errEl = appEl.querySelector('.license-activation__error') as HTMLElement | null;
    const msg = err instanceof Error ? err.message : 'Activation failed';
    if (errEl) {
      errEl.textContent = msg;
    } else {
      const errP = document.createElement('p');
      errP.className = 'license-activation__error';
      errP.textContent = msg;
      appEl.appendChild(errP);
    }
  }
}

// ── Init ───────────────────────────────────────────────────────────────────

async function init(): Promise<void> {
  const { canScan, result } = await checkScanAllowed();
  state.canScan = canScan;
  state.licenseResult = result;
  renderLicensePopup();
}

init().catch((err) => {
  console.error('[PhishGuard] Popup init error:', err);
  appEl.innerHTML =
    '<p class="error">Failed to load license state. Please try again.</p>';
});
