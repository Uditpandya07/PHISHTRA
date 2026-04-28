/**
 * License management section for the extension settings page.
 *
 * S6_75-T5, T6, T7, T8: Enforcement gate view, activation, regeneration,
 * and license state badge/indicators in the settings page.
 */

import { LicenseState } from '../shared/license-constants';
import type { LicenseValidationResult } from '../shared/license-constants';
import {
  checkScanAllowed,
  validateLicense,
  activateLicense,
  regenerateLicense,
  removeStoredLicenseKey,
  clearLicenseCache,
  LICENSE_MESSAGE_TYPES,
} from '../shared/license-client';

// ── Element helpers ────────────────────────────────────────────────────────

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

function div(className: string, ...children: (HTMLElement | string)[]): HTMLDivElement {
  return el('div', { class: className }, ...children);
}

function h3(text: string): HTMLHeadingElement {
  return el('h3', { class: 'settings-section__title' }, text);
}

function p(text: string): HTMLParagraphElement {
  return el('p', { class: 'settings-section__desc' }, text);
}

function btn(text: string, className = '', disabled = false): HTMLButtonElement {
  const attrs: Record<string, string> = { class: className };
  if (disabled) attrs.disabled = 'true';
  return el('button', attrs, text);
}

// ── License Settings Renderer ──────────────────────────────────────────────

/**
 * Builds and mounts the license management section onto a container element.
 */
export async function mountLicenseSettings(container: HTMLElement): Promise<void> {
  container.innerHTML = '';
  container.appendChild(el('h2', { class: 'settings-page__title' }, 'License'));

  const section = div('settings-section');
  container.appendChild(section);

  // Show loading state
  section.appendChild(p('Checking license status…'));

  try {
    const { state, result } = await renderLicenseStatus(section);
    renderLicenseActions(section, state, result);
  } catch (err) {
    section.innerHTML = '';
    section.appendChild(
      el('p', { class: 'settings-section__error' }, 'Failed to load license status.'),
    );
  }
}

// ── License Status Display ─────────────────────────────────────────────────

async function renderLicenseStatus(
  section: HTMLElement,
): Promise<{ state: LicenseState; result: LicenseValidationResult }> {
  const { state, result } = await checkScanAllowed();
  section.innerHTML = '';

  // Status indicator
  const statusRow = div('license-status');

  const badge = el('span', {
    class: `license-status__badge license-status__badge--${LicenseState.badgeClass(state)}`,
  });
  badge.textContent = LicenseState.label(state);
  statusRow.appendChild(badge);

  const detailText = result.message;
  const detail = el('span', { class: 'license-status__detail' }, detailText);
  statusRow.appendChild(detail);

  section.appendChild(statusRow);

  // Show additional info for trial/licensed states
  if (state === LicenseState.TrialActive && result.days_remaining > 0) {
    const trialInfo = div('license-status__info');
    trialInfo.appendChild(
      p(`Your 30-day free trial expires in ${result.days_remaining} day(s).`),
    );
    section.appendChild(trialInfo);
  }

  if (state === LicenseState.Licensed && result.days_remaining > 0) {
    const licenseInfo = div('license-status__info');
    licenseInfo.appendChild(
      p(`License expires in ${result.days_remaining} day(s).`),
    );
    if (result.product_tier) {
      licenseInfo.appendChild(
        p(`Tier: ${result.product_tier}`),
      );
    }
    section.appendChild(licenseInfo);
  }

  if (state === LicenseState.Licensed) {
    const refreshBtn = btn('Refresh Status', 'license-action__btn');
    refreshBtn.addEventListener('click', async () => {
      await clearLicenseCache();
      const sectionParent = section.parentElement;
      if (sectionParent) {
        await mountLicenseSettings(sectionParent);
      }
    });
    section.appendChild(refreshBtn);
  }

  return { state, result };
}

// ── License Action Buttons ─────────────────────────────────────────────────

function renderLicenseActions(
  section: HTMLElement,
  state: LicenseState,
  result: LicenseValidationResult,
): void {
  const actions = div('license-actions');

  // Buy License (for unlicensed, trial expired, expired)
  if (
    state === LicenseState.Unlicensed ||
    state === LicenseState.TrialExpired ||
    state === LicenseState.Expired
  ) {
    const buyBtn = btn('Buy License', 'license-action__btn license-action__btn--primary');
    buyBtn.addEventListener('click', () => {
      window.open('https://phishguard.dev/pricing', '_blank');
    });
    actions.appendChild(buyBtn);
  }

  // Activation form
  if (
    state === LicenseState.Unlicensed ||
    state === LicenseState.Invalid ||
    state === LicenseState.Expired ||
    state === LicenseState.TrialExpired
  ) {
    const activateForm = div('license-activate-form');
    activateForm.appendChild(h3('Activate License Key'));

    const inputRow = div('license-activate-form__row');
    const input = el('input', {
      type: 'text',
      class: 'license-activate-form__input',
      placeholder: 'Enter your license key',
    }) as HTMLInputElement;

    const activateBtn = btn('Activate', 'license-action__btn license-action__btn--secondary');
    activateBtn.disabled = true;

    input.addEventListener('input', () => {
      activateBtn.disabled = !input.value.trim();
    });

    activateBtn.addEventListener('click', async () => {
      const key = input.value.trim();
      if (!key) return;
      activateBtn.disabled = true;
      activateBtn.textContent = 'Activating…';

      try {
        const result = await activateLicense(key);
        if (result.success) {
          // Re-render the entire section with new state
          const parent = section.parentElement;
          if (parent) {
            await mountLicenseSettings(parent);
          }
        } else {
          activateBtn.disabled = false;
          activateBtn.textContent = 'Activate';
          const errEl = activateForm.querySelector('.error') as HTMLElement | null;
          if (errEl) {
            errEl.textContent = result.message;
          } else {
            const errP = document.createElement('p');
            errP.className = 'error';
            errP.textContent = result.message;
            activateForm.appendChild(errP);
          }
        }
      } catch (err) {
        activateBtn.disabled = false;
        activateBtn.textContent = 'Activate';
        const errMsg = err instanceof Error ? err.message : 'Activation failed';
        const errP = document.createElement('p');
        errP.className = 'error';
        errP.textContent = errMsg;
        activateForm.appendChild(errP);
      }
    });

    inputRow.appendChild(input);
    inputRow.appendChild(activateBtn);
    activateForm.appendChild(inputRow);
    actions.appendChild(activateForm);
  }

  // Regeneration section
  const regenerateSection = div('license-regenerate-section');
  regenerateSection.appendChild(h3('Lost Your License Key?'));

  const emailRow = div('license-regenerate-section__row');
  const emailInput = el('input', {
    type: 'email',
    class: 'license-regenerate-section__input',
    placeholder: 'Enter your purchase email',
  }) as HTMLInputElement;

  const regenerateBtn = btn('Regenerate', 'license-action__btn');
  regenerateBtn.disabled = true;

  emailInput.addEventListener('input', () => {
    regenerateBtn.disabled = !emailInput.value.trim().includes('@');
  });

  regenerateBtn.addEventListener('click', async () => {
    const email = emailInput.value.trim();
    if (!email) return;
    regenerateBtn.disabled = true;
    regenerateBtn.textContent = 'Regenerating…';

    try {
      const result = await regenerateLicense(email);
      if (result.success) {
        const parent = section.parentElement;
        if (parent) {
          await mountLicenseSettings(parent);
        }
      } else {
        regenerateBtn.disabled = false;
        regenerateBtn.textContent = 'Regenerate';
        const errP = document.createElement('p');
        errP.className = 'error';
        errP.textContent = result.message;
        regenerateSection.appendChild(errP);
      }
    } catch (err) {
      regenerateBtn.disabled = false;
      regenerateBtn.textContent = 'Regenerate';
      const errMsg = err instanceof Error ? err.message : 'Regeneration failed';
      const errP = document.createElement('p');
      errP.className = 'error';
      errP.textContent = errMsg;
      regenerateSection.appendChild(errP);
    }
  });

  emailRow.appendChild(emailInput);
  emailRow.appendChild(regenerateBtn);
  regenerateSection.appendChild(emailRow);
  actions.appendChild(regenerateSection);

  // Deactivate / Remove license
  if (state === LicenseState.Licensed) {
    const deactivateRow = div('license-deactivate');
    const deactivateBtn = btn('Remove License Key', 'license-action__btn license-action__btn--danger');
    deactivateBtn.addEventListener('click', async () => {
      if (!confirm('Are you sure you want to remove your license key? You will need to re-enter it to activate again.')) return;

      await removeStoredLicenseKey();
      await clearLicenseCache();
      const parent = section.parentElement;
      if (parent) {
        await mountLicenseSettings(parent);
      }
    });
    deactivateRow.appendChild(deactivateBtn);
    actions.appendChild(deactivateRow);
  }

  section.appendChild(actions);
}
