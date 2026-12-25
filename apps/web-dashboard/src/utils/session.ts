import { API_BASE_URL } from '../api';

export const INACTIVITY_TIMEOUT_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

const LAST_ACTIVE_KEY = 'lastActiveAt';
let inflightRefresh: Promise<boolean> | null = null;

export function markSessionActive(): void {
  if (localStorage.getItem('isLoggedIn') === 'true' && localStorage.getItem('token')) {
    localStorage.setItem(LAST_ACTIVE_KEY, String(Date.now()));
  }
}

/** Admins sign in separately and have no customer account behind their session. */
export function isAdminSession(): boolean {
  return (localStorage.getItem('userEmail') || '').toLowerCase() === 'admin@phishtra.com';
}

export function clearSession(): void {
  localStorage.removeItem('token');
  localStorage.removeItem('refreshToken');
  localStorage.removeItem('isLoggedIn');
  localStorage.removeItem('userEmail');
  localStorage.removeItem('fullName');
  localStorage.removeItem(LAST_ACTIVE_KEY);
  window.dispatchEvent(new Event('auth-change'));
}

export function decodeJwtExpMs(token: string | null): number | null {
  if (!token) return null;
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = decodeURIComponent(
      atob(base64)
        .split('')
        .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
        .join(''),
    );
    const payload = JSON.parse(json);
    return typeof payload.exp === 'number' ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}

export function isJwtExpired(token: string | null, skewMs = 15_000): boolean {
  const expMs = decodeJwtExpMs(token);
  if (expMs === null) return true;
  return expMs <= Date.now() + skewMs;
}

export function isInactiveTimedOut(): boolean {
  const raw = localStorage.getItem(LAST_ACTIVE_KEY);
  if (!raw) return false;
  const last = Number(raw);
  if (!Number.isFinite(last)) return false;
  return Date.now() - last > INACTIVITY_TIMEOUT_MS;
}

/**
 * Synchronous session check for UI rendering (navbar, portals).
 * Clears stale localStorage state immediately if the user was inactive
 * past INACTIVITY_TIMEOUT_MS or if their token expired with no valid refresh token.
 */
export function isSessionValidSync(): boolean {
  const loggedIn = localStorage.getItem('isLoggedIn') === 'true';
  const token = localStorage.getItem('token');
  const refreshToken = localStorage.getItem('refreshToken');

  if (!loggedIn || !token) {
    if (loggedIn || localStorage.getItem('userEmail')) {
      clearSession();
    }
    return false;
  }

  if (isInactiveTimedOut()) {
    clearSession();
    return false;
  }

  const tokenExpired = isJwtExpired(token);
  if (tokenExpired) {
    if (refreshToken && !isJwtExpired(refreshToken)) {
      return true;
    }
    clearSession();
    return false;
  }

  return true;
}

/**
 * Validates and silently refreshes the session if the user has been active
 * within INACTIVITY_TIMEOUT_MS. Returns true if a valid session remains.
 */
export async function ensureValidSession(): Promise<boolean> {
  if (!isSessionValidSync()) return false;

  if (inflightRefresh) return inflightRefresh;

  inflightRefresh = (async () => {
    try {
      const token = localStorage.getItem('token');
      const refreshToken = localStorage.getItem('refreshToken');
      const expMs = decodeJwtExpMs(token);
      const timeRemaining = expMs !== null ? expMs - Date.now() : 0;

      // Admin session: refresh access_token if expired or < 15 minutes remaining
      if (refreshToken) {
        if (timeRemaining <= 15 * 60 * 1000) {
          const resp = await fetch(`${API_BASE_URL}/api/v1/auth/refresh`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ refresh_token: refreshToken }),
          });
          if (!resp.ok) {
            clearSession();
            return false;
          }
          const data = await resp.json();
          if (!data.access_token) {
            clearSession();
            return false;
          }
          localStorage.setItem('token', data.access_token);
          if (data.refresh_token) {
            localStorage.setItem('refreshToken', data.refresh_token);
          }
          markSessionActive();
          window.dispatchEvent(new Event('auth-change'));
        } else {
          markSessionActive();
        }
        return true;
      }

      // User session: slide 7-day token if < 6 days remaining (i.e., > 24h since issue)
      if (token && timeRemaining < 6 * 24 * 60 * 60 * 1000) {
        const resp = await fetch(`${API_BASE_URL}/api/v1/users/session/refresh`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
        });
        if (resp.ok) {
          const data = await resp.json();
          if (data.access_token) {
            localStorage.setItem('token', data.access_token);
            window.dispatchEvent(new Event('auth-change'));
          }
        } else if (resp.status === 401) {
          clearSession();
          return false;
        }
      }

      markSessionActive();
      return true;
    } catch {
      // Network offline: keep local session valid if token/refreshToken hasn't expired
      markSessionActive();
      return true;
    }
  })().finally(() => {
    // Not inside the function: it can end before the assignment above has happened.
    inflightRefresh = null;
  });

  return inflightRefresh;
}
