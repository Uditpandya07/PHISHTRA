/**
 * Desktop frontend entry point.
 *
 * S6_75-T5, T6, T7, T8: License enforcement gate, activation UI,
 * regeneration flow, and license state badge integrated into the
 * desktop frontend.
 *
 * Communicates with the Tauri Rust backend via @tauri-apps/api invoke().
 */

import { invoke } from '@tauri-apps/api/core';

// ── DOM refs ───────────────────────────────────────────────────────────────

const appEl: HTMLElement = (() => {
  const el = document.getElementById('app');
  if (!el) throw new Error('Root #app element not found');
  return el;
})();

// ── Types (mirror Rust definitions from license.rs) ────────────────────────

type LicenseStateName =
  | 'Unlicensed'
  | 'TrialActive'
  | 'TrialExpired'
  | 'Licensed'
  | 'Expired'
  | 'Invalid';

interface LicenseValidationResult {
  state: LicenseStateName;
  days_remaining: number;
  product_tier: string | null;
  message: string;
}

interface ActivationResult {
  success: boolean;
  license_key: string;
  product_tier: string;
  state: LicenseStateName;
  days_remaining: number;
  message: string;
}

interface RegenerateResult {
  success: boolean;
  new_license_key: string | null;
  message: string;
}

type View = 'scanner' | 'activation' | 'regeneration';

interface AppState {
  licenseResult: LicenseValidationResult | null;
  canScan: boolean;
  currentView: View;
}

const state: AppState = {
  licenseResult: null,
  canScan: false,
  currentView: 'scanner',
};

// ── Constants ──────────────────────────────────────────────────────────────

/** Days before expiry to start showing the warning banner. */
const EXPIRY_WARNING_THRESHOLD_DAYS = 7;

// ── Helpers ────────────────────────────────────────────────────────────────

function canScan(stateName: LicenseStateName): boolean {
  return stateName === 'TrialActive' || stateName === 'Licensed';
}

function isLocked(stateName: LicenseStateName): boolean {
  return !canScan(stateName);
}

function label(stateName: LicenseStateName): string {
  switch (stateName) {
    case 'Unlicensed':   return 'Unlicensed';
    case 'TrialActive':  return 'Trial Active';
    case 'TrialExpired': return 'Trial Expired';
    case 'Licensed':     return 'Licensed';
    case 'Expired':      return 'Expired';
    case 'Invalid':      return 'Invalid';
  }
}

function badgeClass(stateName: LicenseStateName): string {
  switch (stateName) {
    case 'Licensed':     return 'badge-success';
    case 'TrialActive':  return 'badge-info';
    case 'Unlicensed':
    case 'TrialExpired':
    case 'Expired':      return 'badge-warning';
    case 'Invalid':      return 'badge-error';
  }
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  ...children: (HTMLElement | string)[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  for (const [key, val] of Object.entries(attrs)) {
    element.setAttribute(key, val);
  }
  for (const child of children) {
    if (typeof child === 'string') {
      element.appendChild(document.createTextNode(child));
    } else {
      element.appendChild(child);
    }
  }
  return element;
}

// ── Render ─────────────────────────────────────────────────────────────────

function renderApp(): void {
  if (!state.licenseResult) {
    appEl.innerHTML = '<p class="error">No license state available.</p>';
    return;
  }

  switch (state.currentView) {
    case 'activation':
      renderActivationView();
      break;
    case 'regeneration':
      renderRegenerationView();
      break;
    default:
      renderScannerView();
      break;
  }
}

// ── T8: License Warning Banner ─────────────────────────────────────────────

/**
 * Renders a warning banner when the license is expired or nearing expiry.
 *
 * S6_75-T8: License state UI indicators — warning banner on expiry.
 *
 * Three cases:
 * 1. Expired / Trial expired -> red banner with action button
 * 2. Invalid -> red banner prompting user to check their key
 * 3. Nearing expiry (<= 7 days) -> amber banner reminding user to renew
 */
function renderLicenseWarningBanner(
  container: HTMLElement,
  result: LicenseValidationResult,
  onActivate?: () => void,
  onBuy?: () => void,
): void {
  container.innerHTML = '';
  const s = result.state;
  const days = result.days_remaining;

  // ── Case 1: Expired / Trial expired ──────────────────────────────────────
  if (s === 'TrialExpired' || s === 'Expired') {
    const isTrial = s === 'TrialExpired';
    const banner = el('div', { class: 'license-warning-banner license-warning-banner--expired' });

    const icon = el('span', { class: 'license-warning-banner__icon' }, isTrial ? '\u23F0' : '\uD83D\uDD34');
    banner.appendChild(icon);

    const text = el('span', { class: 'license-warning-banner__text' });
    text.textContent = isTrial
      ? 'Your free trial has ended. Activate now to continue scanning.'
      : 'Your license has expired. Renew now.';
    banner.appendChild(text);

    if (isTrial && onActivate) {
      const btn = el('button', { class: 'license-warning-banner__action' }, 'Activate');
      btn.addEventListener('click', onActivate);
      banner.appendChild(btn);
    } else if (!isTrial && onBuy) {
      const btn = el('button', { class: 'license-warning-banner__action' }, 'Buy');
      btn.addEventListener('click', onBuy);
      banner.appendChild(btn);
    }

    container.appendChild(banner);
    return;
  }

  // ── Case 2: Invalid license ──────────────────────────────────────────────
  if (s === 'Invalid') {
    const banner = el('div', { class: 'license-warning-banner license-warning-banner--expired' });
    const icon = el('span', { class: 'license-warning-banner__icon' }, '\u26A0\uFE0F');
    banner.appendChild(icon);
    const text = el('span', { class: 'license-warning-banner__text' });
    text.textContent = 'Your license key is invalid. Check your key or activate a new one.';
    banner.appendChild(text);
    if (onActivate) {
      const btn = el('button', { class: 'license-warning-banner__action' }, 'Activate');
      btn.addEventListener('click', onActivate);
      banner.appendChild(btn);
    }
    container.appendChild(banner);
    return;
  }

  // ── Case 3: Nearing expiry (<= 7 days) ───────────────────────────────────
  if ((s === 'TrialActive' || s === 'Licensed')
      && days > 0 && days <= EXPIRY_WARNING_THRESHOLD_DAYS) {
    const isTrial = s === 'TrialActive';
    const banner = el('div', { class: 'license-warning-banner license-warning-banner--nearing' });

    const icon = el('span', { class: 'license-warning-banner__icon' }, isTrial ? '\u23F3' : '\uD83D\uDFE1');
    banner.appendChild(icon);

    const text = el('span', { class: 'license-warning-banner__text' });
    text.textContent = isTrial
      ? `Your free trial ends in ${days} day${days === 1 ? '' : 's'}. Purchase to keep scanning.`
      : `Your license expires in ${days} day${days === 1 ? '' : 's'}. Renew to avoid interruption.`;
    banner.appendChild(text);

    if (onBuy) {
      const btn = el('button', { class: 'license-warning-banner__action' }, 'Renew');
      btn.addEventListener('click', onBuy);
      banner.appendChild(btn);
    }

    container.appendChild(banner);
    return;
  }

  // ── No banner needed ─────────────────────────────────────────────────────
}

// ── T5 / T8: Scanner View (or locked overlay) ──────────────────────────────

function renderScannerView(): void {
  const result = state.licenseResult!;

  if (!state.canScan) {
    renderScannerLocked();
    return;
  }

  // Active scanner view with license badge
  appEl.innerHTML = '';
  appEl.className = 'scanner-active';

  // Header with badge
  const header = el('div', { class: 'scanner-active__header' });
  const title = el('h1', {}, 'PhishGuard');
  header.appendChild(title);

  const badge = el('span', {
    class: `license-badge license-badge--${badgeClass(result.state)}`,
  });
  badge.textContent = label(result.state);
  if ((result.state === 'TrialActive' || result.state === 'Licensed') && result.days_remaining > 0) {
    const days = el('span', { class: 'license-badge__days' }, `${result.days_remaining}d`);
    badge.appendChild(days);
  }
  header.appendChild(badge);
  appEl.appendChild(header);

  // T8: Warning banner for expired / nearing-expiry
  const warningContainer = el('div', { class: 'scanner-active__warning' });
  renderLicenseWarningBanner(warningContainer, result, () => {
    state.currentView = 'activation';
    renderApp();
  }, () => {
    window.open('https://phishguard.dev/pricing', '_blank');
  });
  appEl.appendChild(warningContainer);

  // Status message
  const msg = el('p', { class: 'scanner-active__message' }, result.message);
  appEl.appendChild(msg);

  // Placeholder scan input (future Sprint 17 scanner UI)
  const scanSection = el('div', { class: 'scanner-active__input-area' });
  const input = el('input', {
    type: 'text',
    class: 'scanner-active__input',
    placeholder: 'Enter a URL to scan\u2026',
  }) as HTMLInputElement;
  const scanBtn = el('button', { class: 'scanner-active__scan-btn', disabled: 'true' }, 'Scan');
  input.addEventListener('input', () => {
    scanBtn.disabled = !input.value.trim();
  });
  scanSection.appendChild(input);
  scanSection.appendChild(scanBtn);
  appEl.appendChild(scanSection);

  // Footer with license management link
  const footer = el('div', { class: 'scanner-active__footer' });
  const manageLink = el('button', { class: 'scanner-active__license-link' }, 'Manage License');
  manageLink.addEventListener('click', () => {
    state.currentView = 'activation';
    renderApp();
  });
  footer.appendChild(manageLink);
  appEl.appendChild(footer);
}

// ── T5: Scanner locked overlay ─────────────────────────────────────────────

function renderScannerLocked(): void {
  const result = state.licenseResult!;
  appEl.innerHTML = '';
  appEl.className = 'scanner-locked';

  const icon = el('div', { class: 'scanner-locked__icon' }, '\uD83D\uDD12');
  appEl.appendChild(icon);

  const headingText =
    result.state === 'TrialExpired'
      ? 'Free Trial Ended'
      : result.state === 'Expired'
        ? 'License Expired'
        : 'Scanner Locked';

  appEl.appendChild(el('h2', { class: 'scanner-locked__heading' }, headingText));
  appEl.appendChild(el('p', { class: 'scanner-locked__message' }, result.message));

  // License badge
  const badge = el('span', {
    class: `license-badge license-badge--${badgeClass(result.state)}`,
  }, label(result.state));
  if ((result.state === 'TrialActive' || result.state === 'Licensed') && result.days_remaining > 0) {
    const days = el('span', { class: 'license-badge__days' }, `${result.days_remaining}d`);
    badge.appendChild(days);
  }
  appEl.appendChild(badge);

  // Activate button
  const activateBtn = el('button', { class: 'scanner-locked__activate-btn' }, 'Activate License');
  activateBtn.addEventListener('click', () => {
    state.currentView = 'activation';
    renderApp();
  });
  appEl.appendChild(activateBtn);

  // Buy button for trial-expired / expired
  if (result.state === 'TrialExpired' || result.state === 'Expired') {
    const buyBtn = el('button', { class: 'scanner-locked__buy-btn' }, 'Buy License');
    buyBtn.addEventListener('click', () => {
      window.open('https://phishguard.dev/pricing', '_blank');
    });
    appEl.appendChild(buyBtn);
  }

  // Regenerate link
  const regenLink = el('button', { class: 'license-activation__link' }, 'Lost your key? Regenerate it');
  regenLink.addEventListener('click', () => {
    state.currentView = 'regeneration';
    renderApp();
  });
  appEl.appendChild(regenLink);
}

// ── T6: Activation View ────────────────────────────────────────────────────

function renderActivationView(): void {
  const result = state.licenseResult!;
  appEl.innerHTML = '';
  appEl.className = 'license-activation';

  const isTrialExpired = result.state === 'TrialExpired';
  const isExpired = result.state === 'Expired';
  const isInvalid = result.state === 'Invalid';
  const isUnlicensed = result.state === 'Unlicensed';

  let headingText = 'Activate PhishGuard';
  if (isTrialExpired) headingText = 'Trial Ended';
  else if (isExpired) headingText = 'License Expired';
  else if (isInvalid) headingText = 'License Issue';

  appEl.appendChild(el('h2', { class: 'license-activation__heading' }, headingText));

  const msg = el('p', { class: 'license-activation__message' });
  msg.textContent = result.message;
  appEl.appendChild(msg);

  // Buy button for unlicensed / trial-expired / expired
  if (isUnlicensed || isTrialExpired || isExpired) {
    const buyBtn = el('button', {
      class: 'license-activation__btn license-activation__btn--primary',
    }, 'Buy License');
    buyBtn.addEventListener('click', () => {
      window.open('https://phishguard.dev/pricing', '_blank');
    });
    appEl.appendChild(buyBtn);
  }

  // Activation form
  if (isUnlicensed || isInvalid || isTrialExpired || isExpired) {
    const form = el('div', { class: 'license-activation__form' });
    const input = el('input', {
      type: 'text',
      class: 'license-activation__input',
      placeholder: 'Enter your license key',
    }) as HTMLInputElement;
    const activateBtn = el('button', {
      class: 'license-activation__btn license-activation__btn--secondary',
      disabled: 'true',
    }, 'Activate');

    input.addEventListener('input', () => {
      if (input.value.trim()) {
        activateBtn.removeAttribute('disabled');
      } else {
        activateBtn.setAttribute('disabled', 'true');
      }
    });

    activateBtn.addEventListener('click', async () => {
      const key = input.value.trim();
      if (!key) return;
      activateBtn.disabled = true;
      activateBtn.textContent = 'Activating\u2026';

      try {
        const result = await invoke<ActivationResult>('activate_license_cmd', {
          license_key: key,
        });

        if (result.success) {
          await refreshLicenseState();
          state.currentView = 'scanner';
          renderApp();
        } else {
          activateBtn.disabled = false;
          activateBtn.textContent = 'Activate';
          showError(form, result.message);
        }
      } catch (err) {
        activateBtn.disabled = false;
        activateBtn.textContent = 'Activate';
        showError(form, err instanceof Error ? err.message : 'Activation failed');
      }
    });

    form.appendChild(input);
    form.appendChild(activateBtn);
    appEl.appendChild(form);
  }

  // Regenerate link
  const regenLink = el('button', { class: 'license-activation__link' }, 'Forgot your key? Regenerate it');
  regenLink.addEventListener('click', () => {
    state.currentView = 'regeneration';
    renderApp();
  });
  appEl.appendChild(regenLink);

  // Back link
  const backLink = el('button', { class: 'license-activation__link' }, 'Back to Scanner');
  backLink.addEventListener('click', () => {
    state.currentView = 'scanner';
    renderApp();
  });
  appEl.appendChild(backLink);
}

// ── T7: Regeneration View ──────────────────────────────────────────────────

function renderRegenerationView(): void {
  appEl.innerHTML = '';
  appEl.className = 'license-regeneration';

  appEl.appendChild(el('h2', { class: 'license-regeneration__heading' }, 'Regenerate License Key'));
  appEl.appendChild(el('p', { class: 'license-regeneration__message' },
    'Enter the email address you used during purchase, and we will issue a new license key.'));

  const form = el('div', { class: 'license-regeneration__form' });
  const emailInput = el('input', {
    type: 'email',
    class: 'license-regeneration__input',
    placeholder: 'your@email.com',
  }) as HTMLInputElement;

  const submitBtn = el('button', {
    class: 'license-regeneration__btn',
    disabled: 'true',
  }, 'Regenerate');

  emailInput.addEventListener('input', () => {
    if (emailInput.value.trim().includes('@')) {
      submitBtn.removeAttribute('disabled');
    } else {
      submitBtn.setAttribute('disabled', 'true');
    }
  });

  submitBtn.addEventListener('click', async () => {
    const email = emailInput.value.trim();
    if (!email) return;
    submitBtn.disabled = true;
    submitBtn.textContent = 'Requesting\u2026';

    try {
      const result = await invoke<RegenerateResult>('regenerate_license_cmd', { email });

      if (result.success) {
        appEl.innerHTML = '';
        appEl.className = 'license-regeneration';
        appEl.appendChild(el('h2', {}, 'License Regenerated'));
        const successMsg = el('p', { class: 'license-regeneration__success' });
        successMsg.textContent = result.message || 'Your new license key has been issued. It has been saved automatically.';
        appEl.appendChild(successMsg);

        const backBtn = el('button', {
          class: 'license-activation__btn license-activation__btn--primary',
        }, 'Back to Scanner');
        backBtn.addEventListener('click', async () => {
          await refreshLicenseState();
          state.currentView = 'scanner';
          renderApp();
        });
        appEl.appendChild(backBtn);
      } else {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Regenerate';
        showError(form, result.message);
      }
    } catch (err) {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Regenerate';
      showError(form, err instanceof Error ? err.message : 'Could not contact licensing service.');
    }
  });

  form.appendChild(emailInput);
  form.appendChild(submitBtn);
  appEl.appendChild(form);

  const backLink = el('button', { class: 'license-activation__link' }, 'Back');
  backLink.addEventListener('click', () => {
    state.currentView = 'scanner';
    renderApp();
  });
  appEl.appendChild(backLink);
}

// ── Helpers ────────────────────────────────────────────────────────────────

function showError(container: HTMLElement, message: string): void {
  let errEl = container.querySelector('.error') as HTMLElement | null;
  if (!errEl) {
    errEl = document.createElement('p');
    errEl.className = 'error';
    container.appendChild(errEl);
  }
  errEl.textContent = message;
}

async function refreshLicenseState(): Promise<void> {
  try {
    const [canScanResult, licenseResult] = await Promise.all([
      invoke<[boolean, LicenseStateName, LicenseValidationResult]>('check_scan_allowed'),
      invoke<LicenseValidationResult>('get_license_state'),
    ]);
    state.canScan = canScanResult[0];
    state.licenseResult = licenseResult;
  } catch (err) {
    console.error('[PhishGuard] Failed to refresh license state:', err);
  }
}

// ── Init ───────────────────────────────────────────────────────────────────

async function init(): Promise<void> {
  try {
    const [canScanResult, licenseResult] = await Promise.all([
      invoke<[boolean, LicenseStateName, LicenseValidationResult]>('check_scan_allowed'),
      invoke<LicenseValidationResult>('get_license_state'),
    ]);
    state.canScan = canScanResult[0];
    state.licenseResult = licenseResult;
  } catch (err) {
    console.error('[PhishGuard] Init error:', err);
    appEl.innerHTML = '<p class="error">Failed to load license state. Please try again.</p>';
    return;
  }

  renderApp();
}

init();
