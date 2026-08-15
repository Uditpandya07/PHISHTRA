/**
 * Theme persistence and apply utilities for Phishtra browser extension.
 */

export type Theme = 'dark' | 'light';

const THEME_KEY = 'phishtra_theme';

/**
 * Get the current active theme from chrome.storage.local or fallback to system preference.
 */
export async function getActiveTheme(): Promise<Theme> {
  if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
    const res = await chrome.storage.local.get(THEME_KEY);
    if (res[THEME_KEY] === 'light' || res[THEME_KEY] === 'dark') {
      return res[THEME_KEY] as Theme;
    }
  } else {
    const local = localStorage.getItem(THEME_KEY);
    if (local === 'light' || local === 'dark') {
      return local as Theme;
    }
  }

  // System preference fallback
  if (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches) {
    return 'light';
  }
  return 'dark';
}

/**
 * Set the current active theme in storage.
 */
export async function setActiveTheme(theme: Theme): Promise<void> {
  if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
    await chrome.storage.local.set({ [THEME_KEY]: theme });
  } else {
    localStorage.setItem(THEME_KEY, theme);
  }
  applyTheme(theme);
}

/**
 * Apply the theme class to the body element.
 */
export function applyTheme(theme: Theme): void {
  if (typeof document === 'undefined') return;
  const body = document.body;
  if (theme === 'light') {
    body.classList.add('light-theme');
  } else {
    body.classList.remove('light-theme');
  }
}

/**
 * Toggle the theme and return the new theme.
 */
export async function toggleTheme(): Promise<Theme> {
  const current = await getActiveTheme();
  const next: Theme = current === 'dark' ? 'light' : 'dark';
  await setActiveTheme(next);
  return next;
}
