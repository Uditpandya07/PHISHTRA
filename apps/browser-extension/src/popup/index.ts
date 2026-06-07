/**
 * Popup entry point.
 *
 * S6_75-T5, T6, T7, T8: License enforcement gate, activation UI,
 * regeneration flow, license state badge, and warning banner on expiry.
 *
 * S9-T1: Implement popup URL scanner — Integrates the PopupScanner
 * component for manual URL entry, scanning, result display, and
 * allow/block actions.
 */

import { LicenseState } from '../shared/license-constants';
import type { LicenseValidationResult } from '../shared/license-constants';
import { activateLicense } from '../shared/license-client';

import {
  renderLicenseBadge,
  renderLicenseWarningBanner,
  renderActivationScreen,
  renderRegenerationScreen,
  renderScannerLockedOverlay,
} from './license-ui';
import { PopupScanner } from './popup-scanner';
import { announce, moveFocus } from '../shared/a11y-utils';

// ── DOM refs ───────────────────────────────────────────────────────────────

const appEl: HTMLElement = document.getElementById('app')!;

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

/** The PopupScanner instance, created once the license gate passes. */
let popupScanner: PopupScanner | null = null;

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
    // S9-T7: Add role alertdialog for screen reader announcement
    appEl.setAttribute('role', 'alert');
    renderScannerLockedOverlay(appEl, state.licenseResult);

    // S9-T7: Announce scanner locked state to screen readers
    const headingText =
      state.licenseResult.state === LicenseState.TrialExpired
        ? 'Free trial ended. Scanner is locked.'
        : state.licenseResult.state === LicenseState.Expired
          ? 'License expired. Scanner is locked.'
          : 'Scanner locked. Please activate your license.';
    announce(headingText, 'assertive');

    // Add an "Activate" action button for locked states
    const activateBtn = document.createElement('button');
    activateBtn.className = 'scanner-locked__activate-btn';
    activateBtn.textContent = 'Activate License';
    activateBtn.setAttribute('aria-label', 'Activate your PhishGuard license to start scanning');
    activateBtn.addEventListener('click', () => {
      state.currentView = 'activation';
      announce('Opening activation screen', 'polite');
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
      buyBtn.setAttribute('aria-label', 'Purchase a PhishGuard license. Opens pricing page in a new tab.');
      buyBtn.addEventListener('click', () => {
        window.open('https://phishguard.dev/pricing', '_blank');
      });
      appEl.appendChild(buyBtn);
    }

    // Move focus to the first button
    moveFocus(appEl.querySelector('button') as HTMLElement);

    return;
  }

  // ── S9-T1: Scanner is active — use PopupScanner ──────────────────────────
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

  const dashboard = document.createElement('section');
  dashboard.className = 'popup-dashboard';
  dashboard.setAttribute('aria-label', 'Protection dashboard');
  dashboard.innerHTML = `
    <div class="popup-dashboard__status">
      <div class="popup-dashboard__orb" aria-hidden="true"></div>
      <div class="popup-dashboard__copy">
        <p class="popup-dashboard__eyebrow">Live protection</p>
        <h2>PhishGuard is watching this browser session.</h2>
      </div>
      <span class="popup-dashboard__state">Active</span>
    </div>
    <div class="popup-dashboard__site" id="current-site-card">
      <span class="popup-dashboard__site-label">Current site</span>
      <strong class="popup-dashboard__site-host">Reading active tab</strong>
      <span class="popup-dashboard__site-url">Local analysis only</span>
    </div>
    <div class="popup-dashboard__trust-grid" aria-label="Privacy guarantees">
      <span>Local AI</span>
      <span>No tracking</span>
      <span>Offline first</span>
    </div>
  `;
  appEl.appendChild(dashboard);
  void hydrateCurrentSiteCard();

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

  // ── Threats on This Page Section ─────────────────────────────────────────
  // browser_content_read.md §5.7: Add Popup "Threats on This Page" Section
  // Shows a summary of all proactively-detected threats on the current page.
  const threatsContainer = document.createElement('div');
  threatsContainer.id = 'threats-on-page';
  threatsContainer.className = 'threats-on-page';
  appEl.appendChild(threatsContainer);

  // Query the background for threats on the current tab
  queryThreatsForCurrentTab(threatsContainer);

  // ── S9-T1: PopupScanner — Scanner input, scan, and result display ────────
  const scannerContainer = document.createElement('div');
  scannerContainer.id = 'popup-scanner';
  scannerContainer.className = 'popup-scanner-shell';
  appEl.appendChild(scannerContainer);

  // Initialize and render the PopupScanner
  popupScanner = new PopupScanner(scannerContainer);
  popupScanner.render();

  // License info footer
  const footer = document.createElement('div');
  footer.className = 'scanner-active__footer';

  const licenseLink = document.createElement('button');
  licenseLink.className = 'scanner-active__license-link';
  licenseLink.textContent = 'Manage License';
  licenseLink.setAttribute('aria-label', 'Open PhishGuard settings page to manage your license');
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

// ── Threats on This Page ────────────────────────────────────────────────────
// browser_content_read.md §5.7: Add Popup "Threats on This Page" Section

/**
 * Query the background service worker for threats detected on the current tab
 * and render them in the threats container.
 *
 * Uses chrome.tabs.query to get the current active tab, then sends a message
 * to the background to retrieve the threat count and details.
 */
async function queryThreatsForCurrentTab(container: HTMLElement): Promise<void> {
  try {
    // Get the current active tab
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const currentTab = tabs[0];
    if (!currentTab?.id) {
      renderNoThreats(container);
      return;
    }

    // Send a message to the background to get threat info for this tab
    // The background tracks threat counts in tabThreatCounts map
    chrome.runtime.sendMessage(
      { type: '__phishguard_get_tab_threats__', tabId: currentTab.id },
      (response: { threatCount: number; threats: Array<{ url: string; riskLevel: string; normalizedHost: string }> } | undefined) => {
        if (chrome.runtime.lastError || !response) {
          renderNoThreats(container);
          return;
        }

        if (response.threatCount > 0 && response.threats.length > 0) {
          renderThreatsSummary(container, response.threatCount, response.threats);
        } else {
          renderNoThreats(container);
        }
      },
    );
  } catch {
    renderNoThreats(container);
  }
}

async function hydrateCurrentSiteCard(): Promise<void> {
  const card = document.getElementById('current-site-card');
  if (!card) return;

  const hostEl = card.querySelector('.popup-dashboard__site-host');
  const urlEl = card.querySelector('.popup-dashboard__site-url');
  if (!hostEl || !urlEl) return;

  try {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const url = tabs[0]?.url;
    if (!url) {
      hostEl.textContent = 'No readable tab';
      urlEl.textContent = 'Open a webpage to see live context';
      return;
    }

    const parsed = new URL(url);
    hostEl.textContent = parsed.hostname || parsed.protocol.replace(':', '');
    urlEl.textContent = parsed.protocol === 'chrome:' || parsed.protocol === 'edge:'
      ? 'Browser page - scanning unavailable'
      : 'Ready for local URL intelligence';
  } catch {
    hostEl.textContent = 'Current tab protected';
    urlEl.textContent = 'Live context unavailable';
  }
}

/**
 * Render a summary of detected threats on the current page.
 * If there are more than 5 threats, a clickable "+N more" link is shown
 * that opens the settings page with the full threats list.
 */
function renderThreatsSummary(
  container: HTMLElement,
  threatCount: number,
  threats: Array<{ url: string; riskLevel: string; normalizedHost: string }>,
): void {
  container.innerHTML = `
    <div class="threats-on-page__kicker">Current tab analysis</div>
    <div class="threats-on-page__header">
      <span class="threats-on-page__icon">⚠️</span>
      <span class="threats-on-page__count">${threatCount} threat${threatCount > 1 ? 's' : ''} detected</span>
    </div>
    <ul class="threats-on-page__list">
      ${threats.slice(0, 5).map(t => `
        <li class="threats-on-page__item threats-on-page__item--${t.riskLevel.toLowerCase()}">
          <span class="threats-on-page__risk-badge">${t.riskLevel}</span>
          <span class="threats-on-page__domain">${t.normalizedHost}</span>
        </li>
      `).join('')}
    </ul>
    ${threats.length > 5 ? `<button class="threats-on-page__more-btn" data-threats-count="${threats.length - 5}">+${threats.length - 5} more</button>` : ''}
  `;

  // ── Click handler for "+N more" button ──────────────────────────────
  const moreBtn = container.querySelector('.threats-on-page__more-btn');
  if (moreBtn) {
    moreBtn.addEventListener('click', () => {
      // Store the full threats data in chrome.storage.local so the
      // settings page can display them
      chrome.storage.local.set(
        { __phishguard_threats_detail__: threats },
        () => {
          // Open the settings page with a query param to show threats detail
          chrome.runtime.openOptionsPage();
        },
      );
    });
  }
}


/**
 * Render a "no threats" message when no phishing URLs are detected.
 */
function renderNoThreats(container: HTMLElement): void {
  container.innerHTML = `
    <div class="threats-on-page__kicker">Current tab analysis</div>
    <div class="threats-on-page__header threats-on-page__header--safe">
      <span class="threats-on-page__icon">✅</span>
      <span class="threats-on-page__count">No threats detected on this page</span>
    </div>
  `;
}

// ── Init ───────────────────────────────────────────────────────────────────

async function init(): Promise<void> {
  // License gate temporarily bypassed — always allow scanning
  state.canScan = true;
  state.licenseResult = {
    state: LicenseState.Licensed,
    days_remaining: 365,
    product_tier: 'pro',
    message: 'PhishGuard is active.',
  };
  renderLicensePopup();
}

init().catch((err) => {
  console.error('[PhishGuard] Popup init error:', err);
  appEl.innerHTML =
    '<p class="error">Failed to load popup. Please try again.</p>';
});


