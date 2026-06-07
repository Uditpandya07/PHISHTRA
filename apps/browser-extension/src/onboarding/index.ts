/**
 * PhishGuard AI Onboarding Experience
 * S10-T4: First-install onboarding / privacy screen
 */

document.addEventListener('DOMContentLoaded', () => {
  const btnNext1 = document.getElementById('btn-next-1');
  const btnNext2 = document.getElementById('btn-next-2');
  const btnNext3 = document.getElementById('btn-next-3');
  const btnNext4 = document.getElementById('btn-next-4');
  const btnBack2 = document.getElementById('btn-back-2');
  const btnBack3 = document.getElementById('btn-back-3');
  const btnBack4 = document.getElementById('btn-back-4');
  const btnBack5 = document.getElementById('btn-back-5');
  const btnFinish = document.getElementById('btn-finish');

  const screenWelcome = document.getElementById('screen-welcome');
  const screenPermissions = document.getElementById('screen-permissions');
  const screenTour = document.getElementById('screen-tour');
  const screenDemo = document.getElementById('screen-demo');
  const screenReady = document.getElementById('screen-ready');

  function showScreen(screenEl: HTMLElement | null, step: number) {
    if (!screenEl) return;
    document.querySelectorAll('.screen').forEach((el) => el.classList.remove('active'));
    screenEl.classList.add('active');

    document.querySelectorAll('.progress-dot').forEach((el, index) => {
      el.classList.toggle('active', index + 1 === step);
      el.classList.toggle('complete', index + 1 < step);
    });

    const progressText = document.getElementById('progress-text');
    if (progressText) {
      progressText.textContent = `Step ${step} of 5`;
    }
    
    // Focus management for accessibility
    const firstFocusable = screenEl.querySelector('button');
    if (firstFocusable) {
      (firstFocusable as HTMLElement).focus();
    }
  }

  // Event Listeners
  btnNext1?.addEventListener('click', () => showScreen(screenPermissions, 2));
  btnNext2?.addEventListener('click', () => showScreen(screenTour, 3));
  btnNext3?.addEventListener('click', () => showScreen(screenDemo, 4));
  btnNext4?.addEventListener('click', () => showScreen(screenReady, 5));
  btnBack2?.addEventListener('click', () => showScreen(screenWelcome, 1));
  btnBack3?.addEventListener('click', () => showScreen(screenPermissions, 2));
  btnBack4?.addEventListener('click', () => showScreen(screenTour, 3));
  btnBack5?.addEventListener('click', () => showScreen(screenDemo, 4));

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
