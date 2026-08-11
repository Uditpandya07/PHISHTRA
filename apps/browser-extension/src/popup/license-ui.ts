/**
 * Browser extension popup license management UI.
 *
 * S6_75-T5, T6, T7, T8: Enforcement gate, activation screen, regeneration
 * flow, and license state badge in the popup.
 */

import { LicenseState } from '../shared/license-constants';
import type { LicenseValidationResult } from '../shared/license-constants';
import { LICENSE_MESSAGE_TYPES } from '../shared/license-client';
import { announce, moveFocus } from '../shared/a11y-utils';

// ── Render helpers ─────────────────────────────────────────────────────────

function createElement<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  text?: string
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [key, val] of Object.entries(attrs)) {
    el.setAttribute(key, val);
  }
  if (text !== undefined) {
    if (text.trim().startsWith('<svg')) {
      el.innerHTML = text;
    } else {
      el.textContent = text;
    }
  }
  return el;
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
      if (child.trim().startsWith('<svg')) {
        element.insertAdjacentHTML('beforeend', child);
      } else {
        element.appendChild(document.createTextNode(child));
      }
    } else {
      element.appendChild(child);
    }
  }
  return element;
}

// ── License Badge Component ────────────────────────────────────────────────

/**
 * Renders a small license state badge for the popup header.
 *
 * S6_75-T8: License state UI indicators
 */
export function renderLicenseBadge(
  container: HTMLElement,
  result: LicenseValidationResult,
): void {
  container.innerHTML = '';
  const state = result.state;
  const badge = el('span', {
    class: `license-badge license-badge--${LicenseState.badgeClass(state)}`,
    role: 'status',
    'aria-label': `License status: ${LicenseState.label(state)}. ${result.days_remaining > 0 ? result.days_remaining + ' days remaining.' : ''}`,
  });

  const labelSpan = el('span', { class: 'license-badge__label' });
  labelSpan.textContent = LicenseState.label(state);

  if ((state === LicenseState.TrialActive || state === LicenseState.Licensed) && result.days_remaining > 0) {
    const daysSpan = el('span', { class: 'license-badge__days' });
    daysSpan.textContent = `${result.days_remaining}d`;
    badge.appendChild(labelSpan);
    badge.appendChild(daysSpan);
  } else {
    badge.appendChild(labelSpan);
  }

  container.appendChild(badge);
}

// ── License Warning Banner ─────────────────────────────────────────────────

/**
 * Threshold in days below which we show a nearing-expiry warning banner.
 * When trial or license has 7 or fewer days remaining, a subtle banner
 * is rendered to alert the user.
 */
const EXPIRY_WARNING_THRESHOLD_DAYS = 7;

/**
 * Renders a warning banner when the license is expired or nearing expiry.
 *
 * S6_75-T8: License state UI indicators — warning banner on expiry
 *
 * The banner appears in two scenarios:
 *
 * 1. **Expired / Trial expired** — prominent red/orange banner with
 *    a "Buy License" or "Activate" call to action.
 * 2. **Nearing expiry** — When trial or license has <= 7 days remaining,
 *    a subtle amber banner reminding the user to renew.
 */
export function renderLicenseWarningBanner(
  container: HTMLElement,
  result: LicenseValidationResult,
  onActivate?: () => void,
  onBuy?: () => void,
): void {
  container.innerHTML = '';
  const state = result.state;
  const days = result.days_remaining;

  // ── Case 1: Expired / Trial expired — full banner ──────────────────────
  if (state === LicenseState.TrialExpired || state === LicenseState.Expired) {
    const isTrial = state === LicenseState.TrialExpired;
    const banner = el('div', { class: 'license-warning-banner license-warning-banner--expired' });

    const icon = el('span', { class: 'license-warning-banner__icon' }, isTrial ? '⏰' : '🔴');
    banner.appendChild(icon);

    const text = el('span', { class: 'license-warning-banner__text' });
    text.textContent = isTrial
      ? 'Your free trial has ended. Activate now to continue scanning.'
      : 'Your license has expired. Renew now to continue using Phishtra.';
    banner.appendChild(text);

    if (isTrial && onActivate) {
      const actionBtn = el('button', {
        class: 'license-warning-banner__action',
        'aria-label': isTrial ? 'Activate license' : 'Buy license to continue using Phishtra',
      }, 'Activate');
      actionBtn.addEventListener('click', onActivate);
      banner.appendChild(actionBtn);
    } else if (!isTrial && onBuy) {
      const actionBtn = el('button', {
        class: 'license-warning-banner__action',
        'aria-label': 'Buy a license to continue using Phishtra',
      }, 'Buy License');
      actionBtn.addEventListener('click', onBuy);
      banner.appendChild(actionBtn);
    }

    if (onActivate) {
      const settingsBtn = el('button', {
        class: 'license-warning-banner__action license-warning-banner__action--secondary',
        'aria-label': 'Enter an existing license key to activate',
      }, 'Enter Key');
      settingsBtn.addEventListener('click', onActivate);
      banner.appendChild(settingsBtn);
    }

    container.appendChild(banner);
    return;
  }

  // ── Case 2: Invalid license — banner ───────────────────────────────────
  if (state === LicenseState.Invalid) {
    const banner = el('div', { class: 'license-warning-banner license-warning-banner--expired' });
    const icon = el('span', { class: 'license-warning-banner__icon' }, `<svg class="custom-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="color: #ef4444;"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>`);
    banner.appendChild(icon);
    const text = el('span', { class: 'license-warning-banner__text' });
    text.textContent = 'Your license key is invalid. Please check your key or activate a new one.';
    banner.appendChild(text);
    if (onActivate) {
      const actionBtn = el('button', { class: 'license-warning-banner__action' }, 'Activate');
      actionBtn.addEventListener('click', onActivate);
      banner.appendChild(actionBtn);
    }
    container.appendChild(banner);
    return;
  }

  // ── Case 3: Nearing expiry (≤ 7 days) — subtle warning banner ──────────
  if ((state === LicenseState.TrialActive || state === LicenseState.Licensed)
      && days > 0 && days <= EXPIRY_WARNING_THRESHOLD_DAYS) {
    const isTrial = state === LicenseState.TrialActive;
    const banner = el('div', { class: 'license-warning-banner license-warning-banner--nearing' });

    const icon = el('span', { class: 'license-warning-banner__icon' }, isTrial 
      ? `<svg class="custom-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="color: #f59e0b;"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>` 
      : `<svg class="custom-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="color: #f59e0b;"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>`);
    banner.appendChild(icon);

    const text = el('span', { class: 'license-warning-banner__text' });
    text.textContent = isTrial
      ? `Your free trial ends in ${days} day${days === 1 ? '' : 's'}. Purchase a license to keep scanning.`
      : `Your license expires in ${days} day${days === 1 ? '' : 's'}. Renew to avoid interruption.`;
    banner.appendChild(text);

    if (onBuy) {
      const actionBtn = el('button', {
        class: 'license-warning-banner__action',
        'aria-label': 'Renew your Phishtra license to avoid interruption',
      }, 'Renew');
      actionBtn.addEventListener('click', onBuy);
      banner.appendChild(actionBtn);
    }

    container.appendChild(banner);
    return;
  }

  // ── No banner needed ───────────────────────────────────────────────────
  container.innerHTML = '';
}


// ── License Screen: Show when scanner is locked ────────────────────────────

/**
 * Renders the activation/purchase screen when the user is unlicensed or
 * their trial has expired.
 *
 * S6_75-T6: In-app purchase/activation screen
 */
export function renderActivationScreen(
  container: HTMLElement,
  result: LicenseValidationResult,
  onActivate: (key: string) => void,
  onRegenerate: () => void,
): void {
  container.innerHTML = '';
  container.className = 'license-activation';

  const isTrialExpired = result.state === LicenseState.TrialExpired;
  const isExpired = result.state === LicenseState.Expired;
  const isInvalid = result.state === LicenseState.Invalid;
  const isUnlicensed = result.state === LicenseState.Unlicensed;

  // Heading
  let headingText = 'Activate Phishtra';
  if (isTrialExpired) headingText = 'Trial Ended';
  else if (isExpired) headingText = 'License Expired';
  else if (isInvalid) headingText = 'License Issue';

  container.appendChild(el('h2', { class: 'license-activation__heading' }, headingText));

  // Message
  const msg = el('p', { class: 'license-activation__message' });
  msg.textContent = result.message;
  container.appendChild(msg);

  // S9-T7: Add aria-labels and keyboard navigation to activation buttons
  if (isUnlicensed || isTrialExpired || isExpired) {
    const buyBtn = el('button', {
      class: 'license-activation__btn license-activation__btn--primary',
      'aria-label': 'Purchase a Phishtra license. Opens pricing page in a new tab.',
    }, 'Buy License');
    buyBtn.addEventListener('click', () => {
      window.open('https://phishtra.dev/pricing', '_blank');
    });
    container.appendChild(buyBtn);
  }

  // Activation form: enter license key
  if (isUnlicensed || isInvalid || isTrialExpired || isExpired) {
    const form = el('div', { class: 'license-activation__form' });

    // ── L3.3.1: Input row with copy button ────────────────────────────────
    const inputRow = el('div', { class: 'license-activation__input-row' });

    const input = el('input', {
      type: 'text',
      class: 'license-activation__input',
      placeholder: 'Enter your license key',
      'aria-label': 'License key input. Enter your license key to activate Phishtra.',
      autocomplete: 'off',
    }) as HTMLInputElement;

    // L3.3.1: Copy-to-clipboard button
    const copyBtn = el('button', {
      type: 'button',
      class: 'license-activation__copy-btn',
      'aria-label': 'Copy license key from clipboard',
      title: 'Paste from clipboard',
      disabled: 'true',
    }, '📋');

    // L3.3.1: "Copied!" confirmation tooltip element
    const copyTooltip = el('span', {
      class: 'license-activation__copy-tooltip',
      role: 'status',
      'aria-live': 'polite',
    });
    copyTooltip.textContent = '';

    // L3.3.1: Enable copy button only when input has content
    input.addEventListener('input', () => {
      if (input.value.trim().length > 0) {
        copyBtn.removeAttribute('disabled');
      } else {
        copyBtn.setAttribute('disabled', 'true');
      }
    });

    // L3.3.1: Copy button click handler — copies input value to clipboard
    copyBtn.addEventListener('click', async () => {
      const textToCopy = input.value.trim();
      if (!textToCopy) return;

      try {
        await navigator.clipboard.writeText(textToCopy);
        // Show "Copied!" confirmation
        copyTooltip.textContent = 'Copied!';
        announce('License key copied to clipboard', 'polite');
        // Clear the tooltip after 2 seconds
        setTimeout(() => {
          copyTooltip.textContent = '';
        }, 2000);
      } catch {
        // Clipboard API may fail in some contexts (e.g., HTTP pages)
        // Fall back to select-and-copy instruction
        input.select();
        copyTooltip.textContent = 'Select all and copy (Ctrl+C)';
        setTimeout(() => {
          copyTooltip.textContent = '';
        }, 3000);
      }
    });

    inputRow.appendChild(input);
    inputRow.appendChild(copyBtn);
    inputRow.appendChild(copyTooltip);
    form.appendChild(inputRow);

    // ── L3.3.2: Keyboard shortcut support ─────────────────────────────────
    // Ctrl+V / Cmd+V: Focus the input and paste
    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'v') {
        // Only handle if the activation form is visible and no other input is focused
        const activeEl = document.activeElement;
        const isInputFocused = activeEl instanceof HTMLInputElement || activeEl instanceof HTMLTextAreaElement;
        if (!isInputFocused && form.isConnected) {
          // Focus the license key input so the paste goes there
          e.preventDefault();
          input.focus();
          // The browser's native paste will handle the rest
        }
      }
    });

    const activateBtn = el('button', {
      class: 'license-activation__btn license-activation__btn--secondary',
      disabled: 'true',
      'aria-label': 'Activate Phishtra with the entered license key',
    }, 'Activate');

    // Enable button only when input has content
    input.addEventListener('input', () => {
      if (input.value.trim().length > 0) {
        activateBtn.removeAttribute('disabled');
      } else {
        activateBtn.setAttribute('disabled', 'true');
      }
    });

    // Allow Enter key to submit from input
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !activateBtn.disabled) {
        e.preventDefault();
        activateBtn.click();
      }
    });

    activateBtn.addEventListener('click', async () => {
      const key = input.value.trim();
      if (!key) return;
      activateBtn.disabled = true;
      activateBtn.textContent = 'Activating…';
      announce('Activating license...', 'assertive');
      try {
        onActivate(key);
      } catch {
        activateBtn.disabled = false;
        activateBtn.textContent = 'Activate';
      }
    });

    form.appendChild(activateBtn);
    container.appendChild(form);
  }

  // Regenerate link
  const regenerateLink = el('button', {
    class: 'license-activation__link',
    'aria-label': 'Regenerate a lost license key using your email address',
  }, 'Forgot your key? Regenerate it');
  regenerateLink.addEventListener('click', () => onRegenerate());
  container.appendChild(regenerateLink);

  // Settings link
  const settingsLink = el('button', {
    class: 'license-activation__link',
    'aria-label': 'Open Phishtra settings page',
  }, 'Open Settings');
  settingsLink.addEventListener('click', () => {
    chrome.runtime.openOptionsPage();
  });
  container.appendChild(settingsLink);
}

// ── Regeneration Screen ────────────────────────────────────────────────────

/**
 * Renders the license regeneration screen where the user can enter their
 * email to receive a new license key.
 *
 * S6_75-T7: In-app regeneration flow
 */
export function renderRegenerationScreen(
  container: HTMLElement,
  onBack: () => void,
): void {
  container.innerHTML = '';
  container.className = 'license-regeneration';

  container.appendChild(el('h2', { class: 'license-regeneration__heading' }, 'Regenerate License Key'));

  const msg = el('p', { class: 'license-regeneration__message' });
  msg.textContent = 'Enter the email address you used during purchase, and we will issue a new license key.';
  container.appendChild(msg);

  const form = el('div', { class: 'license-regeneration__form' });

  const emailInput = el('input', {
    type: 'email',
    class: 'license-regeneration__input',
    placeholder: 'your@email.com',
    'aria-label': 'Email address used during purchase. Required to regenerate license key.',
    autocomplete: 'email',
  }) as HTMLInputElement;

  const submitBtn = el('button', {
    class: 'license-regeneration__btn',
    disabled: 'true',
    'aria-label': 'Request license key regeneration via email',
  }, 'Regenerate');

  emailInput.addEventListener('input', () => {
    if (emailInput.value.trim().includes('@')) {
      submitBtn.removeAttribute('disabled');
    } else {
      submitBtn.setAttribute('disabled', 'true');
    }
  });

  // Allow Enter to submit from email input
  emailInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !submitBtn.disabled) {
      e.preventDefault();
      submitBtn.click();
    }
  });

  submitBtn.addEventListener('click', async () => {
    const email = emailInput.value.trim();
    if (!email) return;
    submitBtn.disabled = true;
    submitBtn.textContent = 'Requesting…';
    announce('Requesting license regeneration...', 'polite');

    try {
      const response = await chrome.runtime.sendMessage({
        type: LICENSE_MESSAGE_TYPES.REGENERATE_LICENSE,
        email,
      });

      if (response?.success) {
        container.innerHTML = '';
        container.appendChild(el('h2', {}, 'License Regenerated'));
        const successMsg = el('p', { class: 'license-regeneration__success' });
        successMsg.textContent = response.message || 'Your new license key has been issued. It has been saved automatically.';
        container.appendChild(successMsg);
        announce('License regenerated successfully', 'assertive');

        const backBtn = el('button', {
          class: 'license-activation__btn license-activation__btn--primary',
          'aria-label': 'Return to scanner after license regeneration',
        }, 'Back to Scanner');
        backBtn.addEventListener('click', () => {
          onBack();
          moveFocus(container);
        });
        container.appendChild(backBtn);
        moveFocus(backBtn);
      } else {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Regenerate';
        const errMsg = el('p', { class: 'license-regeneration__error', role: 'alert' });
        errMsg.textContent = response?.message || 'Regeneration failed. Please try again.';
        container.appendChild(errMsg);
        announce('Regeneration failed. Please try again.', 'assertive');
      }
    } catch (err) {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Regenerate';
      const errMsg = el('p', { class: 'license-regeneration__error', role: 'alert' });
      errMsg.textContent = 'Could not contact licensing service. Please check your connection.';
      container.appendChild(errMsg);
      announce('Could not contact licensing service.', 'assertive');
    }
  });

  form.appendChild(emailInput);
  form.appendChild(submitBtn);
  container.appendChild(form);

  // Back link
  const backLink = el('button', {
    class: 'license-activation__link',
    'aria-label': 'Go back to the activation screen',
  }, 'Back');
  backLink.addEventListener('click', () => onBack());
  container.appendChild(backLink);
}

// ── Scanner Locked Overlay ─────────────────────────────────────────────────

/**
 * Shows a full overlay explaining that the scanner is locked and prompting
 * the user to activate their license.
 *
 * S6_75-T5: Enforcement gate
 */
export function renderScannerLockedOverlay(
  container: HTMLElement,
  result: LicenseValidationResult,
): void {
  container.innerHTML = '';
  container.className = 'scanner-locked';

  // Icon area
  const icon = el('div', { class: 'scanner-locked__icon' }, '🔒');
  container.appendChild(icon);

  const headingText =
    result.state === LicenseState.TrialExpired
      ? 'Free Trial Ended'
      : result.state === LicenseState.Expired
        ? 'License Expired'
        : 'Scanner Locked';

  container.appendChild(el('h2', { class: 'scanner-locked__heading' }, headingText));
  container.appendChild(el('p', { class: 'scanner-locked__message' }, result.message));
}
