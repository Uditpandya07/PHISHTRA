/**
 * Settings page entry point.
 *
 * Integrates the license management section into the settings page.
 * S6_75-T5, T6, T7, T8: License state display, activation, regeneration,
 * and deactivation in settings.
 *
 * S10-T6: User Rules management (view/remove allow/block domains).
 *
 * Threats Detail View: When the user clicks "+N more" in the popup,
 * the full threats list is stored in chrome.storage.local and the
 * settings page is opened. This module checks for that stored data
 * and renders a full threats detail section at the top of the page.
 */

import { mountLicenseSettings } from './license-settings';
import { buildHistoryViewPanel } from './history-view-ui';
import { buildDiagnosticsPanel } from './diagnostics-ui';
import { mountUserRulesPanel } from './user-rules-ui';

const appEl: HTMLElement = document.getElementById('app')!;

// ── Threats Detail Types ────────────────────────────────────────────────────

interface ThreatDetail {
  url: string;
  riskLevel: string;
  normalizedHost: string;
}

// ── Threats Detail View ─────────────────────────────────────────────────────

/**
 * Check for stored threats detail data and render the threats detail view
 * if present. Clears the stored data after rendering to prevent showing
 * stale data on subsequent visits.
 */
async function checkAndRenderThreatsDetail(): Promise<void> {
  try {
    const data = await chrome.storage.local.get('__phishguard_threats_detail__');
    const threats: ThreatDetail[] | undefined = data.__phishguard_threats_detail__;

    if (!threats || threats.length === 0) return;

    // Clear the stored data so it doesn't show again on next visit
    await chrome.storage.local.remove('__phishguard_threats_detail__');

    renderThreatsDetailSection(appEl, threats);
  } catch {
    // Silently ignore — threats detail is a best-effort feature
  }
}

/**
 * Render the full threats detail section at the top of the settings page.
 * Shows all unsafe URLs with risk level, URL, and threat pattern info.
 */
function renderThreatsDetailSection(
  container: HTMLElement,
  threats: ThreatDetail[],
): void {
  const section = document.createElement('div');
  section.className = 'settings-section threats-detail';
  section.id = 'threats-detail-section';

  // ── Header ──────────────────────────────────────────────────────────
  const header = document.createElement('div');
  header.className = 'threats-detail__header';

  const icon = document.createElement('span');
  icon.className = 'threats-detail__icon';
  icon.textContent = '⚠️';

  const title = document.createElement('h2');
  title.className = 'threats-detail__title';
  title.textContent = `Unsafe URLs Detected (${threats.length})`;

  const closeBtn = document.createElement('button');
  closeBtn.className = 'threats-detail__close-btn';
  closeBtn.textContent = '✕';
  closeBtn.setAttribute('aria-label', 'Dismiss threats detail view');
  closeBtn.addEventListener('click', () => {
    section.remove();
  });

  header.appendChild(icon);
  header.appendChild(title);
  header.appendChild(closeBtn);
  section.appendChild(header);

  // ── Description ─────────────────────────────────────────────────────
  const desc = document.createElement('p');
  desc.className = 'threats-detail__desc';
  desc.textContent = 'The following unsafe URLs were detected on the page you were viewing. Each entry shows the risk level, the full URL, and the domain where the threat was found.';
  section.appendChild(desc);

  // ── Threats List ────────────────────────────────────────────────────
  const list = document.createElement('div');
  list.className = 'threats-detail__list';

  for (const threat of threats) {
    const riskClass = threat.riskLevel.toLowerCase();

    const item = document.createElement('div');
    item.className = `threats-detail__item threats-detail__item--${riskClass}`;

    // Risk level badge
    const badge = document.createElement('span');
    badge.className = `threats-detail__badge threats-detail__badge--${riskClass}`;
    badge.textContent = threat.riskLevel;

    // URL display
    const urlEl = document.createElement('div');
    urlEl.className = 'threats-detail__url';

    const urlLink = document.createElement('a');
    urlLink.className = 'threats-detail__url-link';
    urlLink.href = threat.url;
    urlLink.textContent = threat.url;
    urlLink.target = '_blank';
    urlLink.rel = 'noopener noreferrer';
    urlLink.title = threat.url;

    const hostEl = document.createElement('span');
    hostEl.className = 'threats-detail__host';
    hostEl.textContent = `Domain: ${threat.normalizedHost}`;

    urlEl.appendChild(urlLink);
    urlEl.appendChild(hostEl);

    // Timestamp (when this data was viewed — the threats were detected
    // on the page at the time the popup was opened)
    const timeEl = document.createElement('span');
    timeEl.className = 'threats-detail__time';
    timeEl.textContent = new Date().toLocaleString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

    item.appendChild(badge);
    item.appendChild(urlEl);
    item.appendChild(timeEl);
    list.appendChild(item);
  }

  section.appendChild(list);

  // ── Footer note ─────────────────────────────────────────────────────
  const footer = document.createElement('p');
  footer.className = 'threats-detail__footer';
  footer.textContent = 'These threats were detected by PhishGuard\'s proactive scanner on the page you were viewing. The URLs shown are the actual unsafe links found.';
  section.appendChild(footer);

  // Insert at the top of the settings page (after the title)
  const titleEl = container.querySelector('.settings-page__title');
  if (titleEl) {
    titleEl.insertAdjacentElement('afterend', section);
  } else {
    container.prepend(section);
  }

  // Scroll to the threats detail section
  section.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ── Init ────────────────────────────────────────────────────────────────────

async function init(): Promise<void> {
  appEl.innerHTML =
    '<h1 class="settings-page__title">PhishGuard Settings</h1>';

  // ── Check for threats detail data from popup ─────────────────────────
  await checkAndRenderThreatsDetail();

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


