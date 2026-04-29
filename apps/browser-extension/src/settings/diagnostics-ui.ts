import { getCrashReports, clearCrashReports } from '../shared/diagnostics';

/**
 * Builds the Diagnostics UI panel for the Settings page.
 */
export async function buildDiagnosticsPanel(): Promise<HTMLElement> {
  const container = document.createElement('div');
  container.className = 'diagnostics-panel';

  const desc = document.createElement('p');
  desc.className = 'settings-section__desc';
  desc.textContent = 'Export local crash reports and system diagnostics for troubleshooting. PhishGuard does not automatically send this data anywhere; it remains on your device until you export it.';
  container.appendChild(desc);

  const actionsRow = document.createElement('div');
  actionsRow.className = 'settings-actions';

  const btnExport = document.createElement('button');
  btnExport.className = 'settings-actions__btn settings-actions__btn--primary';
  btnExport.textContent = 'Export Diagnostics (JSON)';
  
  const btnClear = document.createElement('button');
  btnClear.className = 'settings-actions__btn settings-actions__btn--secondary';
  btnClear.textContent = 'Clear Crash Logs';

  actionsRow.appendChild(btnExport);
  actionsRow.appendChild(btnClear);
  container.appendChild(actionsRow);

  const feedback = document.createElement('p');
  feedback.className = 'settings-section__success';
  feedback.style.display = 'none';
  container.appendChild(feedback);

  btnExport.addEventListener('click', async () => {
    try {
      const crashes = await getCrashReports();
      const manifest = chrome.runtime.getManifest();
      
      const configData = await chrome.storage.local.get(null);
      // Ensure we don't leak arbitrary large history if it's huge, but
      // for diagnostics, the requirement is "redacted context". History is safe
      // but maybe we just exclude it to be extremely safe, or just provide crashes.
      // The task says "produces a JSON file with redacted info".
      
      const diagnosticsObj = {
        extensionVersion: manifest ? manifest.version : 'unknown',
        userAgent: navigator.userAgent,
        timestamp: new Date().toISOString(),
        settings: {
          scanEnabled: configData.scanEnabled,
          autoScanLinks: configData.autoScanLinks,
          userRulesCount: Array.isArray(configData.userRules) ? configData.userRules.length : 0,
        },
        recentCrashes: crashes,
      };

      const blob = new Blob([JSON.stringify(diagnosticsObj, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      
      const a = document.createElement('a');
      a.href = url;
      a.download = `phishguard-diagnostics-${new Date().toISOString().split('T')[0]}.json`;
      a.click();
      
      URL.revokeObjectURL(url);
      
      feedback.textContent = 'Diagnostics exported successfully.';
      feedback.style.display = 'block';
      setTimeout(() => { feedback.style.display = 'none'; }, 3000);
    } catch (err) {
      console.error('[PhishGuard Diagnostics] Export failed:', err);
      feedback.textContent = 'Failed to export diagnostics.';
      feedback.className = 'settings-section__error';
      feedback.style.display = 'block';
    }
  });

  btnClear.addEventListener('click', async () => {
    try {
      await clearCrashReports();
      feedback.textContent = 'Crash logs cleared.';
      feedback.className = 'settings-section__success';
      feedback.style.display = 'block';
      setTimeout(() => { feedback.style.display = 'none'; }, 3000);
    } catch (err) {
      console.error('[PhishGuard Diagnostics] Clear failed:', err);
    }
  });

  return container;
}
