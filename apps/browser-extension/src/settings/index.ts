/**
 * Settings page entry point.
 *
 * Integrates the license management section into the settings page.
 * S6_75-T5, T6, T7, T8: License state display, activation, regeneration,
 * and deactivation in settings.
 */

import { mountLicenseSettings } from './license-settings';

const appEl = document.getElementById('app');
if (!appEl) throw new Error('Settings root #app element not found');

async function init(): Promise<void> {
  appEl.innerHTML =
    '<h1 class="settings-page__title">PhishGuard Settings</h1>';

  // License section
  const licenseSection = document.createElement('div');
  licenseSection.id = 'license-settings-section';
  appEl.appendChild(licenseSection);

  await mountLicenseSettings(licenseSection);
}

init().catch((err) => {
  console.error('[PhishGuard] Settings init error:', err);
  appEl.innerHTML += '<p class="error">Failed to load settings. Please try again.</p>';
});
