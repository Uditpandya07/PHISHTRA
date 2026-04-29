/**
 * Settings page entry point.
 *
 * Integrates the license management section into the settings page.
 * S6_75-T5, T6, T7, T8: License state display, activation, regeneration,
 * and deactivation in settings.
 *
 * S10-T6: User Rules management (view/remove allow/block domains).
 */

import { mountLicenseSettings } from './license-settings';
import { buildHistoryViewPanel } from './history-view-ui';
import { buildDiagnosticsPanel } from './diagnostics-ui';
import { mountUserRulesPanel } from './user-rules-ui';

const appEl: HTMLElement = document.getElementById('app')!;

async function init(): Promise<void> {
  appEl.innerHTML =
    '<h1 class="settings-page__title">PhishGuard Settings</h1>';

  // License section
  const licenseSection = document.createElement('div');
  licenseSection.id = 'license-settings-section';
  appEl.appendChild(licenseSection);
  await mountLicenseSettings(licenseSection);

  // ── S10-T6: User Rules section ────────────────────────────────────────
  const userRulesWrapper = document.createElement('div');
  userRulesWrapper.className = 'settings-section';

  const userRulesHeader = document.createElement('div');
  userRulesHeader.className = 'settings-section__header';

  const userRulesIcon = document.createElement('span');
  userRulesIcon.className = 'settings-section__icon';
  userRulesIcon.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path><polyline points="9 12 11 14 15 10"></polyline></svg>';

  const userRulesTitle = document.createElement('h3');
  userRulesTitle.className = 'settings-section__title';
  userRulesTitle.textContent = 'User Rules (Allow / Block)';

  const userRulesCollapseIcon = document.createElement('span');
  userRulesCollapseIcon.className = 'settings-section__collapse-icon';
  userRulesCollapseIcon.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>';

  userRulesHeader.appendChild(userRulesIcon);
  userRulesHeader.appendChild(userRulesTitle);
  userRulesHeader.appendChild(userRulesCollapseIcon);

  const userRulesContent = document.createElement('div');
  userRulesContent.className = 'settings-section__content';

  userRulesHeader.addEventListener('click', () => {
    userRulesWrapper.classList.toggle('settings-section--collapsed');
  });

  userRulesWrapper.appendChild(userRulesHeader);
  userRulesWrapper.appendChild(userRulesContent);
  appEl.appendChild(userRulesWrapper);

  await mountUserRulesPanel(userRulesContent);

  // ── History section ───────────────────────────────────────────────────
  const historyWrapper = document.createElement('div');
  historyWrapper.className = 'settings-section settings-section--collapsed';

  const header = document.createElement('div');
  header.className = 'settings-section__header';

  const icon = document.createElement('span');
  icon.className = 'settings-section__icon';
  icon.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>';

  const title = document.createElement('h3');
  title.className = 'settings-section__title';
  title.textContent = 'Scan History';

  const collapseIcon = document.createElement('span');
  collapseIcon.className = 'settings-section__collapse-icon';
  collapseIcon.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>';

  header.appendChild(icon);
  header.appendChild(title);
  header.appendChild(collapseIcon);

  const content = document.createElement('div');
  content.className = 'settings-section__content';

  header.addEventListener('click', () => {
    historyWrapper.classList.toggle('settings-section--collapsed');
  });

  historyWrapper.appendChild(header);
  historyWrapper.appendChild(content);
  appEl.appendChild(historyWrapper);

  const historyPanel = await buildHistoryViewPanel();
  content.appendChild(historyPanel);

  // ── Diagnostics section ───────────────────────────────────────────────
  const diagWrapper = document.createElement('div');
  diagWrapper.className = 'settings-section settings-section--collapsed';

  const diagHeader = document.createElement('div');
  diagHeader.className = 'settings-section__header';

  const diagIcon = document.createElement('span');
  diagIcon.className = 'settings-section__icon';
  diagIcon.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 12h-4l-3 9L9 3l-3 9H2"></path></svg>';

  const diagTitle = document.createElement('h3');
  diagTitle.className = 'settings-section__title';
  diagTitle.textContent = 'Diagnostics & Logs';

  const diagCollapseIcon = document.createElement('span');
  diagCollapseIcon.className = 'settings-section__collapse-icon';
  diagCollapseIcon.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>';

  diagHeader.appendChild(diagIcon);
  diagHeader.appendChild(diagTitle);
  diagHeader.appendChild(diagCollapseIcon);

  const diagContent = document.createElement('div');
  diagContent.className = 'settings-section__content';

  diagHeader.addEventListener('click', () => {
    diagWrapper.classList.toggle('settings-section--collapsed');
  });

  diagWrapper.appendChild(diagHeader);
  diagWrapper.appendChild(diagContent);
  appEl.appendChild(diagWrapper);

  const diagPanel = await buildDiagnosticsPanel();
  diagContent.appendChild(diagPanel);
}

void init().catch((err) => {
  console.error('[PhishGuard] Settings init error:', err);
  appEl.innerHTML += '<p class="error">Failed to load settings. Please try again.</p>';
});
