/**
 * Unit tests for user-rules.ts (S8-T7: Local allow/block actions).
 *
 * S8-T7: Implement local allow/block actions
 *
 * Tests:
 * - loadUserRules / getUserRules lifecycle
 * - addUserRule: adds allow rule for a domain
 * - addUserRule: adds block rule for a domain
 * - addUserRule: overwrites existing rule for same domain
 * - addUserRule: does not affect rules for other domains
 * - removeUserRule: removes a rule for a domain
 * - removeUserRule: no-op for non-existent domain
 * - clearUserRules: removes all rules
 * - getUserRuleForDomain: returns 'block' for blocklisted domain
 * - getUserRuleForDomain: returns 'allow' for allowlisted domain
 * - getUserRuleForDomain: returns null for unlisted domain
 * - getUserRuleForDomain: blocklist has higher precedence than allowlist
 * - getUserRuleForDomain: subdomain matching (domain endsWith)
 * - getUserRuleForDomain: does not match unrelated domain
 * - Persistence: rules survive cache reload
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  loadUserRules,
  getUserRules,
  addUserRule,
  removeUserRule,
  clearUserRules,
  getUserRuleForDomain,
  USER_RULES_STORAGE_KEY,
} from '../storage/user-rules';
import type { UserRule } from '../storage/user-rules';

// The test setup (setup.ts) stubs `chrome` on the global object via
// `vi.stubGlobal`. This declaration provides TypeScript types for the stub.
declare const chrome: {
  runtime: {
    id: string;
    getURL: ReturnType<typeof vi.fn>;
    onMessage: { addListener: ReturnType<typeof vi.fn>; removeListener: ReturnType<typeof vi.fn> };
    onInstalled: { addListener: ReturnType<typeof vi.fn>; removeListener: ReturnType<typeof vi.fn> };
    onStartup: { addListener: ReturnType<typeof vi.fn>; removeListener: ReturnType<typeof vi.fn> };
    sendMessage: ReturnType<typeof vi.fn>;
  };
  storage: {
    local: {
      get: ReturnType<typeof vi.fn>;
      set: ReturnType<typeof vi.fn>;
      remove: ReturnType<typeof vi.fn>;
      clear: ReturnType<typeof vi.fn>;
    };
    sync: {
      get: ReturnType<typeof vi.fn>;
      set: ReturnType<typeof vi.fn>;
      remove: ReturnType<typeof vi.fn>;
      clear: ReturnType<typeof vi.fn>;
    };
  };
  tabs: {
    query: ReturnType<typeof vi.fn>;
    get: ReturnType<typeof vi.fn>;
    sendMessage: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    remove: ReturnType<typeof vi.fn>;
    goBack: ReturnType<typeof vi.fn>;
    onUpdated: { addListener: ReturnType<typeof vi.fn>; removeListener: ReturnType<typeof vi.fn> };
    onActivated: { addListener: ReturnType<typeof vi.fn>; removeListener: ReturnType<typeof vi.fn> };
  };
  webNavigation: {
    onBeforeNavigate: { addListener: ReturnType<typeof vi.fn>; removeListener: ReturnType<typeof vi.fn> };
    onCommitted: { addListener: ReturnType<typeof vi.fn>; removeListener: ReturnType<typeof vi.fn> };
  };
  action: {
    setBadgeText: ReturnType<typeof vi.fn>;
    setBadgeBackgroundColor: ReturnType<typeof vi.fn>;
    setIcon: ReturnType<typeof vi.fn>;
    onClicked: { addListener: ReturnType<typeof vi.fn>; removeListener: ReturnType<typeof vi.fn> };
  };
};

// ── Test Fixtures ──────────────────────────────────────────────────────────

const SAFE_DOMAIN = 'example.com';
const PHISHING_DOMAIN = 'phishing-example.com';
const BANK_DOMAIN = 'secure-bank.com';
const SUBDOMAIN = 'login.phishing-example.com';
const UNRELATED_DOMAIN = 'google.com';

// ── Helper: Reset the in-memory cache by reloading from storage ───────────

/**
 * Reset the cache by calling loadUserRules after clearing storage mock.
 * This simulates a fresh page load / extension restart.
 */
// @ts-ignore
async function resetCache(): Promise<void> {
  // Simulate empty storage
  (chrome.storage.local.get as ReturnType<typeof vi.fn>).mockResolvedValue({});
  await loadUserRules();
}

// ── Tests ─────────────────────────────────────────────────────────────────

describe('UserRules', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    // Set up initial storage mock: empty storage
    (chrome.storage.local.get as ReturnType<typeof vi.fn>).mockResolvedValue({});
    (chrome.storage.local.set as ReturnType<typeof vi.fn>).mockResolvedValue(undefined);
    await loadUserRules();
  });

  afterEach(async () => {
    await clearUserRules();
  });

  // ── loadUserRules / getUserRules ───────────────────────────────────────

  describe('loadUserRules() / getUserRules()', () => {
    it('should load an empty list when storage is empty', async () => {
      const rules = await getUserRules();
      expect(rules).toEqual([]);
    });

    it('should load existing rules from storage', async () => {
      const existingRules: UserRule[] = [
        { domain: SAFE_DOMAIN, action: 'allow', createdAt: '2026-01-01T00:00:00.000Z' },
        { domain: PHISHING_DOMAIN, action: 'block', createdAt: '2026-01-02T00:00:00.000Z' },
      ];
      (chrome.storage.local.get as ReturnType<typeof vi.fn>).mockResolvedValue({
        [USER_RULES_STORAGE_KEY]: existingRules,
      });
      await loadUserRules();

      const rules = await getUserRules();
      expect(rules).toHaveLength(2);
// @ts-ignore
      expect(rules[0].domain).toBe(SAFE_DOMAIN);
// @ts-ignore
      expect(rules[0].action).toBe('allow');
// @ts-ignore
      expect(rules[1].domain).toBe(PHISHING_DOMAIN);
// @ts-ignore
      expect(rules[1].action).toBe('block');
    });

    it('should fall back to empty array when storage has invalid data', async () => {
      (chrome.storage.local.get as ReturnType<typeof vi.fn>).mockResolvedValue({
        [USER_RULES_STORAGE_KEY]: 'not-an-array',
      });
      await loadUserRules();

      const rules = await getUserRules();
      expect(rules).toEqual([]);
    });

    it('should handle storage read errors gracefully', async () => {
      (chrome.storage.local.get as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('Storage error'));
      await loadUserRules();

      const rules = await getUserRules();
      expect(rules).toEqual([]);
    });
  });

  // ── addUserRule ────────────────────────────────────────────────────────

  describe('addUserRule()', () => {
    it('should add an allow rule for a domain', async () => {
      await addUserRule(SAFE_DOMAIN, 'allow');

      const rules = await getUserRules();
      expect(rules).toHaveLength(1);
// @ts-ignore
      expect(rules[0].domain).toBe(SAFE_DOMAIN);
// @ts-ignore
      expect(rules[0].action).toBe('allow');
// @ts-ignore
      expect(rules[0].createdAt).toBeDefined();
    });

    it('should add a block rule for a domain', async () => {
      await addUserRule(PHISHING_DOMAIN, 'block');

      const rules = await getUserRules();
      expect(rules).toHaveLength(1);
// @ts-ignore
      expect(rules[0].domain).toBe(PHISHING_DOMAIN);
// @ts-ignore
      expect(rules[0].action).toBe('block');
    });

    it('should persist to storage on add', async () => {
      await addUserRule(SAFE_DOMAIN, 'allow');

      expect(chrome.storage.local.set).toHaveBeenCalledWith(
        expect.objectContaining({
          [USER_RULES_STORAGE_KEY]: expect.arrayContaining([
            expect.objectContaining({
              domain: SAFE_DOMAIN,
              action: 'allow',
            }),
          ]),
        }),
      );
    });

    it('should overwrite existing rule for the same domain (allow -> block)', async () => {
      await addUserRule(SAFE_DOMAIN, 'allow');
      await addUserRule(SAFE_DOMAIN, 'block');

      const rules = await getUserRules();
      expect(rules).toHaveLength(1);
// @ts-ignore
      expect(rules[0].action).toBe('block');
    });

    it('should overwrite existing rule for the same domain (block -> allow)', async () => {
      await addUserRule(SAFE_DOMAIN, 'block');
      await addUserRule(SAFE_DOMAIN, 'allow');

      const rules = await getUserRules();
      expect(rules).toHaveLength(1);
// @ts-ignore
      expect(rules[0].action).toBe('allow');
    });

    it('should not affect rules for other domains', async () => {
      await addUserRule(SAFE_DOMAIN, 'allow');
      await addUserRule(PHISHING_DOMAIN, 'block');

      const rules = await getUserRules();
      expect(rules).toHaveLength(2);
      expect(rules.find((r) => r.domain === SAFE_DOMAIN)?.action).toBe('allow');
      expect(rules.find((r) => r.domain === PHISHING_DOMAIN)?.action).toBe('block');
    });
  });

  // ── removeUserRule ─────────────────────────────────────────────────────

  describe('removeUserRule()', () => {
    it('should remove an existing rule for a domain', async () => {
      await addUserRule(SAFE_DOMAIN, 'allow');
      await addUserRule(PHISHING_DOMAIN, 'block');

      await removeUserRule(SAFE_DOMAIN);

      const rules = await getUserRules();
      expect(rules).toHaveLength(1);
// @ts-ignore
      expect(rules[0].domain).toBe(PHISHING_DOMAIN);
    });

    it('should be a no-op for a non-existent domain', async () => {
      await addUserRule(SAFE_DOMAIN, 'allow');

      await removeUserRule('non-existent.com');

      const rules = await getUserRules();
      expect(rules).toHaveLength(1);
    });

    it('should persist removal to storage', async () => {
      await addUserRule(SAFE_DOMAIN, 'allow');
      vi.clearAllMocks();
      (chrome.storage.local.set as ReturnType<typeof vi.fn>).mockResolvedValue(undefined);

      await removeUserRule(SAFE_DOMAIN);

      expect(chrome.storage.local.set).toHaveBeenCalledWith(
        expect.objectContaining({
          [USER_RULES_STORAGE_KEY]: [],
        }),
      );
    });

    it('should be idempotent on remove', async () => {
      await addUserRule(SAFE_DOMAIN, 'allow');
      await removeUserRule(SAFE_DOMAIN);
      await removeUserRule(SAFE_DOMAIN); // second remove should not throw

      const rules = await getUserRules();
      expect(rules).toEqual([]);
    });
  });

  // ── clearUserRules ─────────────────────────────────────────────────────

  describe('clearUserRules()', () => {
    it('should remove all rules', async () => {
      await addUserRule(SAFE_DOMAIN, 'allow');
      await addUserRule(PHISHING_DOMAIN, 'block');
      await addUserRule(BANK_DOMAIN, 'allow');

      await clearUserRules();

      const rules = await getUserRules();
      expect(rules).toEqual([]);
    });

    it('should persist clear to storage', async () => {
      await addUserRule(SAFE_DOMAIN, 'allow');
      vi.clearAllMocks();
      (chrome.storage.local.set as ReturnType<typeof vi.fn>).mockResolvedValue(undefined);

      await clearUserRules();

      expect(chrome.storage.local.set).toHaveBeenCalledWith(
        expect.objectContaining({
          [USER_RULES_STORAGE_KEY]: [],
        }),
      );
    });

    it('should be idempotent when already empty', async () => {
      await clearUserRules();
      const rules = await getUserRules();
      expect(rules).toEqual([]);
    });
  });

  // ── getUserRuleForDomain ───────────────────────────────────────────────

  describe('getUserRuleForDomain()', () => {
    it('should return "allow" for an allowlisted domain', async () => {
      await addUserRule(SAFE_DOMAIN, 'allow');
      const result = await getUserRuleForDomain(SAFE_DOMAIN);
      expect(result).toBe('allow');
    });

    it('should return "block" for a blocklisted domain', async () => {
      await addUserRule(PHISHING_DOMAIN, 'block');
      const result = await getUserRuleForDomain(PHISHING_DOMAIN);
      expect(result).toBe('block');
    });

    it('should return null for an unlisted domain', async () => {
      await addUserRule(SAFE_DOMAIN, 'allow');
      const result = await getUserRuleForDomain(UNRELATED_DOMAIN);
      expect(result).toBeNull();
    });

    it('should return null when no rules exist', async () => {
      const result = await getUserRuleForDomain(SAFE_DOMAIN);
      expect(result).toBeNull();
    });

    it('should return "block" when both allow and block exist for the same domain (blocklist precedence)', async () => {
      // When both allow and block rules exist for the same domain,
      // the most recently added one replaces the previous (per addUserRule overwrite).
      // But if the domain is the same, only the latest action is stored.
      // So we test this via subdomain scenario: parent allowed, subdomain blocked.
      await addUserRule('safe-bank.com', 'allow');
      await addUserRule('login.safe-bank.com', 'block');

      const result = await getUserRuleForDomain('login.safe-bank.com');
      // 'login.safe-bank.com' ends with '.safe-bank.com' so it matches the allow rule,
      // but also has an exact match for 'login.safe-bank.com' with block
      expect(result).toBe('block');
    });

    it('should match subdomains via suffix matching', async () => {
      await addUserRule(PHISHING_DOMAIN, 'block');
      const result = await getUserRuleForDomain(SUBDOMAIN);
      expect(result).toBe('block');
    });

    it('should not match unrelated domains', async () => {
      await addUserRule(PHISHING_DOMAIN, 'block');
      const result = await getUserRuleForDomain(UNRELATED_DOMAIN);
      expect(result).toBeNull();
    });

    it('should handle exact domain matches correctly (not matching suffix of different domain)', async () => {
      await addUserRule('ample.com', 'block');
      // 'example.com' ends with '.ample.com'? No, 'ample.com' is not a suffix of 'example.com'
      // 'example.com' does not end with '.ample.com' so it should NOT match
      const result = await getUserRuleForDomain('example.com');
      expect(result).toBeNull();
    });

    it('should prioritize block over allow when subdomain matches both', async () => {
      // Add allow rule for a parent domain and block for a subdomain
      await addUserRule('example.com', 'allow');
      await addUserRule('evil.example.com', 'block');

      // both rules match: 'evil.example.com' ends with '.example.com' so allow matches,
      // and 'evil.example.com' is an exact match for block
      const result = await getUserRuleForDomain('evil.example.com');
      expect(result).toBe('block');
    });

    it('should handle multiple rules and return block correctly', async () => {
      await addUserRule(SAFE_DOMAIN, 'allow');
      await addUserRule(PHISHING_DOMAIN, 'block');
      await addUserRule(BANK_DOMAIN, 'allow');

      const blockResult = await getUserRuleForDomain(PHISHING_DOMAIN);
      expect(blockResult).toBe('block');

      const safeResult = await getUserRuleForDomain(SAFE_DOMAIN);
      expect(safeResult).toBe('allow');
    });
  });

  // ── Persistence Across Cache Reload ────────────────────────────────────

  describe('persistence across cache reload', () => {
    it('should survive a cache reload (simulating extension restart)', async () => {
      // Add rules
      await addUserRule(SAFE_DOMAIN, 'allow');
      await addUserRule(PHISHING_DOMAIN, 'block');

      // Simulate extension restart by clearing cache and reloading
      // The storage mock has been called with the rules, so we need to wire it up
      // to return the data that was set.
      const capturedSetCall = (chrome.storage.local.set as ReturnType<typeof vi.fn>).mock.calls;
      // Get the last set call with the full rules array
      // The implementation calls chrome.storage.local.set({[key]: value}), so
      // lastSetArg[0] = {USER_RULES_STORAGE_KEY: rulesArray}
      if (capturedSetCall.length === 0) {
        throw new Error('Expected at least one set() call');
      }
      const lastCallArgs = capturedSetCall[capturedSetCall.length - 1]!;
      const savedData = lastCallArgs[0] as Record<string, unknown>;
// @ts-ignore
      const savedRules = savedData[USER_RULES_STORAGE_KEY] as UserRule[];

      // Now simulate storage.get returning what was saved
      (chrome.storage.local.get as ReturnType<typeof vi.fn>).mockResolvedValue(savedData);

      // Reload from "storage"
      await loadUserRules();

      const rules = await getUserRules();
      expect(rules).toHaveLength(2);
      expect(rules.find((r) => r.domain === SAFE_DOMAIN)?.action).toBe('allow');
      expect(rules.find((r) => r.domain === PHISHING_DOMAIN)?.action).toBe('block');
    });
  });

  // ── Edge Cases ─────────────────────────────────────────────────────────

  describe('edge cases', () => {
    it('should handle adding and removing the same domain in sequence', async () => {
      await addUserRule(SAFE_DOMAIN, 'block');
      await removeUserRule(SAFE_DOMAIN);
      await addUserRule(SAFE_DOMAIN, 'allow');

      const result = await getUserRuleForDomain(SAFE_DOMAIN);
      expect(result).toBe('allow');
    });

    it('should handle domain names with trailing dots', async () => {
      // Normalize: 'example.com.' is technically valid but for matching,
      // the interceptor should strip trailing dots before calling getUserRuleForDomain.
      // This test verifies that the rule still works for the domain without trailing dot.
      await addUserRule('example.com', 'block');
      const result = await getUserRuleForDomain('example.com');
      expect(result).toBe('block');
    });

    it('should handle IP address domains', async () => {
      await addUserRule('192.168.1.1', 'block');
      const result = await getUserRuleForDomain('192.168.1.1');
      expect(result).toBe('block');
    });

    it('should handle internationalized domain names (IDN)', async () => {
      await addUserRule('xn--mgba3a4f16a.com', 'block');
      const result = await getUserRuleForDomain('xn--mgba3a4f16a.com');
      expect(result).toBe('block');
    });
  });
});
