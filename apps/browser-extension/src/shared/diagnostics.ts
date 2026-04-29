/**
 * Local Crash & Diagnostics Infrastructure
 * S10-T5: Implement local crash/diagnostics infrastructure
 *
 * Catches unhandled exceptions and Promise rejections.
 * Stores up to 10 crash reports locally with redacted context.
 * NO automatic crash reporting to external servers.
 */

export interface CrashReport {
  timestamp: string;
  context: 'background' | 'content';
  message: string;
  stack?: string;
  extensionVersion: string;
  userAgent: string;
}

const MAX_CRASH_REPORTS = 10;
const STORAGE_KEY = 'phishguard_diagnostics_crashes';

/**
 * Removes URLs from strings to prevent accidental PII leakage in crash reports.
 */
function redactUrls(text: string): string {
  if (!text) return text;
  // Match http://, https://, and anything looking like a URL
  const urlRegex = /https?:\/\/[^\s"'<>]+/gi;
  return text.replace(urlRegex, '[REDACTED_URL]');
}

/**
 * Saves a crash report to chrome.storage.local.
 */
async function saveCrashReport(report: CrashReport): Promise<void> {
  try {
    const data = await chrome.storage.local.get(STORAGE_KEY);
    const crashes: CrashReport[] = Array.isArray(data[STORAGE_KEY]) ? data[STORAGE_KEY] : [];
    
    crashes.unshift(report);
    
    // Keep only the last MAX_CRASH_REPORTS
    if (crashes.length > MAX_CRASH_REPORTS) {
      crashes.length = MAX_CRASH_REPORTS;
    }
    
    await chrome.storage.local.set({ [STORAGE_KEY]: crashes });
  } catch (err) {
    console.error('[PhishGuard Diagnostics] Failed to save crash report:', err);
  }
}

/**
 * Global handler for unhandled errors.
 */
function handleGlobalError(context: 'background' | 'content', error: Error | string | Event) {
  let message = 'Unknown error';
  let stack: string | undefined;

  if (error instanceof Error) {
    message = error.message;
    stack = error.stack;
  } else if (error instanceof ErrorEvent) {
    message = error.message;
    if (error.error && error.error.stack) {
      stack = error.error.stack;
    }
  } else if (typeof error === 'string') {
    message = error;
  } else if (error && typeof (error as any).reason !== 'undefined') {
    // Unhandled rejection
    const reason = (error as any).reason;
    if (reason instanceof Error) {
      message = reason.message;
      stack = reason.stack;
    } else {
      message = String(reason);
    }
  }

  const manifest = chrome.runtime.getManifest();
  const version = manifest ? manifest.version : 'unknown';

  const report: CrashReport = {
    timestamp: new Date().toISOString(),
    context,
    message: redactUrls(message),
    stack: stack ? redactUrls(stack) : undefined,
    extensionVersion: version,
    userAgent: navigator.userAgent,
  };

  saveCrashReport(report);
}

/**
 * Initialize diagnostics listeners.
 * Call this as early as possible in the script.
 *
 * @param context The execution context where this is running.
 */
export function initDiagnostics(context: 'background' | 'content'): void {
  self.addEventListener('error', (event) => {
    handleGlobalError(context, event);
  });

  self.addEventListener('unhandledrejection', (event) => {
    handleGlobalError(context, event);
  });
}

/**
 * Retrieve the saved crash reports.
 */
export async function getCrashReports(): Promise<CrashReport[]> {
  try {
    const data = await chrome.storage.local.get(STORAGE_KEY);
    return Array.isArray(data[STORAGE_KEY]) ? data[STORAGE_KEY] : [];
  } catch {
    return [];
  }
}

/**
 * Clear the saved crash reports.
 */
export async function clearCrashReports(): Promise<void> {
  try {
    await chrome.storage.local.remove(STORAGE_KEY);
  } catch {
    // Ignore
  }
}
