/**
 * User Rules — persistent storage for allowlist and blocklist domains.
 *
 * S8-T7: Implement local allow/block actions
 *
 * Allows users to always allow or always block specific domains.
 * Blocklist entries have higher precedence than allowlist entries.
 *
 * All data is stored exclusively in chrome.storage.local — never transmitted.
 */
import { readFromStorage, writeToStorage } from './index';

// ── Constants ──────────────────────────────────────────────────────────────

/** Storage key for the user rules array. */
export const USER_RULES_STORAGE_KEY = 'phishguard_user_rules';

// ── Types ──────────────────────────────────────────────────────────────────

export interface UserRule {
  /** The domain (normalized host) this rule applies to. */
  readonly domain: string;
  /** The action to take ('allow' or 'block'). */
  readonly action: 'allow' | 'block';
  /** ISO 8601 timestamp of when the rule was created. */
  readonly createdAt: string;
}

// ── In-Memory Cache ────────────────────────────────────────────────────────

let _rulesCache: UserRule[] | null = null;

// ── Storage Sync ───────────────────────────────────────────────────────────
// S10-T6: Listen for storage changes to keep in-memory cache in sync.
// Without this, rules added via the popup are invisible to the background
// script until the service worker restarts.

/**
 * Initialize the chrome.storage.onChanged listener that synchronises the
 * in-memory rule cache with external writes (e.g. from the popup).
 *
 * Safe to call multiple times — the listener registration is idempotent
 * (Chrome deduplicates identical listeners).
 */
let _syncInitialized = false;

export function initUserRulesSync(): void {
  if (_syncInitialized) return;
  _syncInitialized = true;

  chrome.storage.onChanged.addListener(
    (
      changes: Record<string, chrome.storage.StorageChange>,
      areaName: 'sync' | 'local' | 'managed' | 'session',
    ) => {
      if (areaName !== 'local') return;

      const change = changes[USER_RULES_STORAGE_KEY];
      if (!change) return;

      // Update the in-memory cache from the new stored value
      const newValue = change.newValue as UserRule[] | undefined;
      _rulesCache = Array.isArray(newValue) ? newValue : [];
    },
  );
}

// ── Public API ─────────────────────────────────────────────────────────────

/**
 * Load user rules from chrome.storage.local into the in-memory cache.
 */
export async function loadUserRules(): Promise<void> {
  try {
    const stored = await readFromStorage<UserRule[]>(USER_RULES_STORAGE_KEY);
    _rulesCache = Array.isArray(stored) ? stored : [];
  } catch {
    _rulesCache = [];
  }
}

/**
 * Get all user rules.
 */
export async function getUserRules(): Promise<UserRule[]> {
  if (_rulesCache === null) {
    await loadUserRules();
  }
  return [...(_rulesCache ?? [])];
}

/**
 * Add or update a user rule for a domain.
 * Blocklist entries have higher precedence, but the implementation plan specifies
 * "allow action adds domain to user allowlist; block action adds to user blocklist;
 * blocklist entries have higher precedence than allowlist".
 * We can ensure precedence at evaluation time, and keep both, or we can just 
 * overwrite. Let's allow one rule per domain, but if they want both? Usually one overrides the other.
 * The prompt says "blocklist entries have higher precedence than allowlist", implying
 * both could exist (e.g., example.com is allowed, but sub.example.com is blocked).
 * Let's just store exact domain matches and overwrite if it's the exact same domain.
 * 
 * @param domain - The domain to apply the rule to.
 * @param action - 'allow' or 'block'.
 */
export async function addUserRule(domain: string, action: 'allow' | 'block'): Promise<void> {
  if (_rulesCache === null) {
    await loadUserRules();
  }

  // Remove existing rule for the exact same domain and action type?
  // Actually, if we add 'allow', we should remove 'block' for that domain? No, let's just 
  // allow multiple entries or overwrite exact domain.
  // Overwrite exact domain to keep it clean.
  _rulesCache = _rulesCache?.filter((r) => r.domain !== domain) ?? [];

  _rulesCache.push({
    domain,
    action,
    createdAt: new Date().toISOString(),
  });

  await writeToStorage(USER_RULES_STORAGE_KEY, _rulesCache);
}

/**
 * Remove a user rule for a domain.
 * 
 * @param domain - The domain to remove.
 */
export async function removeUserRule(domain: string): Promise<void> {
  if (_rulesCache === null) {
    await loadUserRules();
  }

  _rulesCache = _rulesCache?.filter((r) => r.domain !== domain) ?? [];
  await writeToStorage(USER_RULES_STORAGE_KEY, _rulesCache);
}

/**
 * Clear all user rules.
 */
export async function clearUserRules(): Promise<void> {
  _rulesCache = [];
  await writeToStorage(USER_RULES_STORAGE_KEY, _rulesCache);
}

/**
 * Evaluate user rules for a given domain.
 * 
 * Returns 'block' if there is a blocklist match.
 * Returns 'allow' if there is an allowlist match and no blocklist match.
 * Returns null if no rules match.
 * 
 * Blocklist has higher precedence than allowlist.
 * 
 * @param domain - The domain to check.
 * @returns 'block', 'allow', or null.
 */
export async function getUserRuleForDomain(domain: string): Promise<'allow' | 'block' | null> {
  if (_rulesCache === null) {
    await loadUserRules();
  }

  if (!_rulesCache) return null;

  // Find all matching rules for this exact domain
  // (In the future, this could be expanded to support suffix matching for subdomains)
  const matches = _rulesCache.filter((r) => r.domain === domain || domain.endsWith('.' + r.domain));

  if (matches.length === 0) return null;

  // Blocklist has higher precedence
  const hasBlock = matches.some((r) => r.action === 'block');
  if (hasBlock) return 'block';

  const hasAllow = matches.some((r) => r.action === 'allow');
  if (hasAllow) return 'allow';

  return null;
}
