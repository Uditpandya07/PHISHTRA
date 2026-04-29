/**
 * PhishGuard AI Onboarding Experience
 * S10-T4: First-install onboarding / privacy screen
 */

document.addEventListener('DOMContentLoaded', () => {
  const btnNext1 = document.getElementById('btn-next-1');
  const btnNext2 = document.getElementById('btn-next-2');
  const btnBack2 = document.getElementById('btn-back-2');
  const btnBack3 = document.getElementById('btn-back-3');
  const btnFinish = document.getElementById('btn-finish');

  const screenWelcome = document.getElementById('screen-welcome');
  const screenPermissions = document.getElementById('screen-permissions');
  const screenTour = document.getElementById('screen-tour');

  function showScreen(screenEl: HTMLElement | null) {
    if (!screenEl) return;
    document.querySelectorAll('.screen').forEach((el) => el.classList.remove('active'));
    screenEl.classList.add('active');
    
    // Focus management for accessibility
    const firstFocusable = screenEl.querySelector('button');
    if (firstFocusable) {
      (firstFocusable as HTMLElement).focus();
    }
  }

  // Event Listeners
  btnNext1?.addEventListener('click', () => showScreen(screenPermissions));
  btnNext2?.addEventListener('click', () => showScreen(screenTour));
  btnBack2?.addEventListener('click', () => showScreen(screenWelcome));
  btnBack3?.addEventListener('click', () => showScreen(screenPermissions));

  btnFinish?.addEventListener('click', async () => {
    try {
      await chrome.storage.local.set({ hasSeenOnboarding: true });
    } catch (err) {
      console.warn('[PhishGuard] Failed to save onboarding state:', err);
    }
    
    // Close the current tab
    if (chrome.tabs) {
      const currentTab = await chrome.tabs.getCurrent();
      if (currentTab?.id) {
        chrome.tabs.remove(currentTab.id);
      } else {
        window.close();
      }
    } else {
      window.close();
    }
  });

  // Dummy privacy policy handler
  const linkPrivacy = document.getElementById('link-privacy');
  linkPrivacy?.addEventListener('click', (e) => {
    e.preventDefault();
    alert('PhishGuard AI Privacy Policy:\n\nWe do not collect, transmit, or sell any of your browsing data. All analysis is performed entirely offline on your device.');
  });
});
