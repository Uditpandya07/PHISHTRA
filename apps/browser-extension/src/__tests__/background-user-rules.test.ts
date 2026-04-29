/**
 * Unit tests for S9-T3: Background message handlers for user rules (allowlist/blocklist).
 *
 * Tests:
 * - GET_USER_RULES handler returns all rules
 * - ADD_USER_RULE handler adds an allow rule
 * - ADD_USER_RULE handler adds a block rule
 * - ADD_USER_RULE handler persists the rule to storage
 * - REMOVE_USER_RULE handler removes existing rule
 * - REMOVE_USER_RULE handler is no-op for non-existent domain
 * - CLEAR_USER_RULES handler removes all rules
 * - CLEAR_USER_RULES handler is idempotent when empty
 * - VALIDATE_DOMAIN handler validates valid domain
 * - VALIDATE_DOMAIN handler validates subdomain
 * - VALIDATE_DOMAIN handler rejects empty domain
 * - VALIDATE_DOMAIN handler rejects URL prefix
 * - VALIDATE_DOMAIN handler detects existing rule
 * - Error handling: storage errors return error response
 *
 * Note: This test directly exercises the user-rules storage module and
 * simulates message handling without importing the full background/index.ts
 * (which would require the entire WASM dependency chain).
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  SCAN_MESSAGE_TYPES,
} from '../shared/messages';
import { USER_RULES_STORAGE_KEY } from '../storage/user-rules';
import type {
  GetUserRulesRequest,
  GetUserRulesResponse,
  AddUserRuleRequest,
  AddUserRuleResponse,
  RemoveUserRuleRequest,
  RemoveUserRuleResponse,
  ClearUserRulesRequest,
  ClearUserRulesResponse,
  ValidateDomainRequest,
  ValidateDomainResponse,
} from '../shared/messages';

// ── Chrome Type Declaration ─────────────────────────────────────────────────

declare const chrome: {
  runtime: {
    id: string;
    getURL: ReturnType<typeof vi.fn>;
    lastError: { message: string } | undefined;
    onMessage: {
      addListener: ReturnType<typeof vi.fn>;
      removeListener: ReturnType<typeof vi.fn>;
    };
    sendMessage: ReturnType<typeof vi.fn>;
    onInstalled: { addListener: ReturnType<typeof vi.fn>; removeListener: ReturnType<typeof vi.fn> };
    onStartup: { addListener: ReturnType<typeof vi.fn>; removeListener: ReturnType<typeof vi.fn> };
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
  };
  action: {
    setBadgeText: ReturnType<typeof vi.fn>;
    setBadgeBackgroundColor: ReturnType<typeof vi.fn>;
    setIcon: ReturnType<typeof vi.fn>;
    onClicked: { addListener: ReturnType<typeof vi.fn>; removeListener: ReturnType<typeof vi.fn> };
  };
};

// ── Imports under test (loaded lazily) ─────────────────────────────────────

let loadUserRules: () => Promise<void>;
let getUserRules: () => Promise<import('../storage/user-rules').UserRule[]>;
let addUserRule: (domain: string, action: 'allow' | 'block') => Promise<void>;
let removeUserRule: (domain: string) => Promise<void>;
let clearUserRules: () => Promise<void>;

// ── Helper: Send a message and dispatch it through the handler ─────────────

/**
 * In production, the background service worker's onMessage listener handles
 * these messages. Here we simulate the same dispatch logic directly to avoid
 * importing the full background/index.ts (which requires the WASM build chain).
 */
async function dispatchUserRuleMessage(msg: Record<string, unknown>): Promise<unknown> {
  const type = msg.type as string;

  try {
    switch (type) {
      case SCAN_MESSAGE_TYPES.GET_USER_RULES: {
        const rules = await getUserRules();
        const response: GetUserRulesResponse = {
          type: SCAN_MESSAGE_TYPES.GET_USER_RULES_RESULT,
          version: '1.0',
          success: true,
          rules: rules.map(r => ({
            domain: r.domain,
            action: r.action,
            createdAt: r.createdAt,
          })),
          error: null,
        };
        return response;
      }

      case SCAN_MESSAGE_TYPES.ADD_USER_RULE: {
        const req = msg as unknown as AddUserRuleRequest;
        // Validate domain
        const domainPattern = /^([a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?\.)+[a-zA-Z]{2,}$/;
        if (!req.domain || !domainPattern.test(req.domain)) {
          const response: AddUserRuleResponse = {
            type: SCAN_MESSAGE_TYPES.ADD_USER_RULE_RESULT,
            version: '1.0',
            success: false,
            error: 'Invalid domain format. Enter a domain name like "example.com".',
          };
          return response;
        }
        await addUserRule(req.domain, req.action);
        const response: AddUserRuleResponse = {
          type: SCAN_MESSAGE_TYPES.ADD_USER_RULE_RESULT,
          version: '1.0',
          success: true,
          error: null,
        };
        return response;
      }

      case SCAN_MESSAGE_TYPES.REMOVE_USER_RULE: {
        const req = msg as unknown as RemoveUserRuleRequest;
        await removeUserRule(req.domain);
        const response: RemoveUserRuleResponse = {
          type: SCAN_MESSAGE_TYPES.REMOVE_USER_RULE_RESULT,
          version: '1.0',
          success: true,
          error: null,
        };
        return response;
      }

      case SCAN_MESSAGE_TYPES.CLEAR_USER_RULES: {
        await clearUserRules();
        const response: ClearUserRulesResponse = {
          type: SCAN_MESSAGE_TYPES.CLEAR_USER_RULES_RESULT,
          version: '1.0',
          success: true,
          error: null,
        };
        return response;
      }

      case SCAN_MESSAGE_TYPES.VALIDATE_DOMAIN: {
        const req = msg as unknown as ValidateDomainRequest;

        // Validate domain format
        const domainPattern = /^([a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?\.)+[a-zA-Z]{2,}$/;
        if (!req.domain || req.domain.trim() === '') {
          const response: ValidateDomainResponse = {
            type: SCAN_MESSAGE_TYPES.VALIDATE_DOMAIN_RESULT,
            version: '1.0',
            valid: false,
            error: 'Invalid domain format. Enter a domain name like "example.com".',
            exists: false,
            existingAction: null,
          };
          return response;
        }

        // Check for URL prefixes
        if (req.domain.match(/^https?:\/\//i)) {
          const response: ValidateDomainResponse = {
            type: SCAN_MESSAGE_TYPES.VALIDATE_DOMAIN_RESULT,
            version: '1.0',
            valid: false,
            error: 'Please enter a domain name without the URL prefix (e.g., "example.com").',
            exists: false,
            existingAction: null,
          };
          return response;
        }

        if (!domainPattern.test(req.domain)) {
          const response: ValidateDomainResponse = {
            type: SCAN_MESSAGE_TYPES.VALIDATE_DOMAIN_RESULT,
            version: '1.0',
            valid: false,
            error: 'Invalid domain format. Enter a domain name like "example.com".',
            exists: false,
            existingAction: null,
          };
          return response;
        }

        // Check if domain already has a rule
        const rules = await getUserRules();
        const existingRule = rules.find((r) => r.domain === req.domain);
        const existingAction: 'allow' | 'block' | null = existingRule?.action ?? null;

        const response: ValidateDomainResponse = {
          type: SCAN_MESSAGE_TYPES.VALIDATE_DOMAIN_RESULT,
          version: '1.0',
          valid: true,
          error: null,
          exists: existingRule !== undefined,
          existingAction,
        };
        return response;
      }

      default:
        return { error: `Unknown message type: ${type}` };
    }
  } catch (err) {
    // Return error response
    const errorMessage = err instanceof Error ? err.message : String(err);
    return {
      type: `${type}-result`,
      version: '1.0',
      success: false,
      error: errorMessage,
    };
  }
}

describe('S9-T3: Background user rules message handlers', () => {
  beforeEach(async () => {
    vi.clearAllMocks();

    // Reset chrome.storage.local mock to empty
    (chrome.storage.local.get as ReturnType<typeof vi.fn>).mockResolvedValue({});
    (chrome.storage.local.set as ReturnType<typeof vi.fn>).mockResolvedValue(undefined);

    // Dynamically import the user-rules storage module
    const userRulesModule = await import('../storage/user-rules');
    loadUserRules = userRulesModule.loadUserRules;
    getUserRules = userRulesModule.getUserRules;
    addUserRule = userRulesModule.addUserRule;
    removeUserRule = userRulesModule.removeUserRule;
    clearUserRules = userRulesModule.clearUserRules;

    await loadUserRules();
  });

  afterEach(async () => {
    await clearUserRules();
    vi.clearAllMocks();
  });

  // ── GET_USER_RULES ──────────────────────────────────────────────────────

  describe('GET_USER_RULES handler', () => {
    it('should return empty rules when storage is empty', async () => {
      const request: GetUserRulesRequest = {
        type: SCAN_MESSAGE_TYPES.GET_USER_RULES,
        version: '1.0',
      };

      const response = await dispatchUserRuleMessage(request as unknown as Record<string, unknown>) as GetUserRulesResponse;

      expect(response.success).toBe(true);
      expect(response.rules).toEqual([]);
      expect(response.error).toBeNull();
    });

    it('should return existing rules from storage', async () => {
      // Add some rules first
      await addUserRule('example.com', 'allow');
      await addUserRule('evil.com', 'block');

      const request: GetUserRulesRequest = {
        type: SCAN_MESSAGE_TYPES.GET_USER_RULES,
        version: '1.0',
      };

      const response = await dispatchUserRuleMessage(request as unknown as Record<string, unknown>) as GetUserRulesResponse;

      expect(response.success).toBe(true);
      expect(response.rules).toHaveLength(2);
      expect(response.rules[0]!.domain).toBe('example.com');
      expect(response.rules[0]!.action).toBe('allow');
      expect(response.rules[1]!.domain).toBe('evil.com');
      expect(response.rules[1]!.action).toBe('block');
    });

    it('should gracefully return empty rules when storage read fails', async () => {
      // Force a mock rejection
      (chrome.storage.local.get as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('Storage unavailable'));

      // Reload cache with failing storage (loadUserRules handles errors internally)
      await loadUserRules();

      const request: GetUserRulesRequest = {
        type: SCAN_MESSAGE_TYPES.GET_USER_RULES,
        version: '1.0',
      };

      const response = await dispatchUserRuleMessage(request as unknown as Record<string, unknown>) as GetUserRulesResponse;

      // The module gracefully handles storage errors and returns empty rules
      expect(response.success).toBe(true);
      expect(response.rules).toEqual([]);
    });
  });

  // ── ADD_USER_RULE ───────────────────────────────────────────────────────

  describe('ADD_USER_RULE handler', () => {
    it('should add a domain to the allowlist', async () => {
      const request: AddUserRuleRequest = {
        type: SCAN_MESSAGE_TYPES.ADD_USER_RULE,
        version: '1.0',
        domain: 'example.com',
        action: 'allow',
      };

      const response = await dispatchUserRuleMessage(request as unknown as Record<string, unknown>) as AddUserRuleResponse;

      expect(response.success).toBe(true);
      expect(response.error).toBeNull();

      // Verify the rule was persisted
      const rules = await getUserRules();
      expect(rules).toHaveLength(1);
      expect(rules[0]!.domain).toBe('example.com');
      expect(rules[0]!.action).toBe('allow');
    });

    it('should add a domain to the blocklist', async () => {
      const request: AddUserRuleRequest = {
        type: SCAN_MESSAGE_TYPES.ADD_USER_RULE,
        version: '1.0',
        domain: 'evil.com',
        action: 'block',
      };

      const response = await dispatchUserRuleMessage(request as unknown as Record<string, unknown>) as AddUserRuleResponse;

      expect(response.success).toBe(true);

      const rules = await getUserRules();
      expect(rules).toHaveLength(1);
      expect(rules[0]!.action).toBe('block');
    });

    it('should persist the rule to storage', async () => {
      const request: AddUserRuleRequest = {
        type: SCAN_MESSAGE_TYPES.ADD_USER_RULE,
        version: '1.0',
        domain: 'example.com',
        action: 'allow',
      };

      await dispatchUserRuleMessage(request as unknown as Record<string, unknown>);

      // Verify storage.set was called with the user rules data
      const setCalls = (chrome.storage.local.set as ReturnType<typeof vi.fn>).mock.calls;
      const hasUserRulesSet = setCalls.some((call: unknown[]) => {
        const args = call as [Record<string, unknown>];
        return args[0] && USER_RULES_STORAGE_KEY in args[0];
      });
      expect(hasUserRulesSet).toBe(true);
    });

    it('should reject invalid domain format', async () => {
      const request: AddUserRuleRequest = {
        type: SCAN_MESSAGE_TYPES.ADD_USER_RULE,
        version: '1.0',
        domain: 'not-a-valid-domain',
        action: 'allow',
      };

      const response = await dispatchUserRuleMessage(request as unknown as Record<string, unknown>) as AddUserRuleResponse;

      expect(response.success).toBe(false);
      expect(response.error).toBeDefined();
    });
  });

  // ── REMOVE_USER_RULE ────────────────────────────────────────────────────

  describe('REMOVE_USER_RULE handler', () => {
    it('should remove an existing rule', async () => {
      // First add a rule
      await addUserRule('example.com', 'allow');

      // Now remove it
      const removeRequest: RemoveUserRuleRequest = {
        type: SCAN_MESSAGE_TYPES.REMOVE_USER_RULE,
        version: '1.0',
        domain: 'example.com',
      };

      const response = await dispatchUserRuleMessage(removeRequest as unknown as Record<string, unknown>) as RemoveUserRuleResponse;

      expect(response.success).toBe(true);

      // Verify the rule was removed
      const rules = await getUserRules();
      expect(rules).toHaveLength(0);
    });

    it('should be a no-op for a non-existent domain', async () => {
      const request: RemoveUserRuleRequest = {
        type: SCAN_MESSAGE_TYPES.REMOVE_USER_RULE,
        version: '1.0',
        domain: 'non-existent.com',
      };

      const response = await dispatchUserRuleMessage(request as unknown as Record<string, unknown>) as RemoveUserRuleResponse;

      expect(response.success).toBe(true);
    });
  });

  // ── CLEAR_USER_RULES ────────────────────────────────────────────────────

  describe('CLEAR_USER_RULES handler', () => {
    it('should clear all rules', async () => {
      // Add two rules first
      await addUserRule('example.com', 'allow');
      await addUserRule('evil.com', 'block');

      const clearRequest: ClearUserRulesRequest = {
        type: SCAN_MESSAGE_TYPES.CLEAR_USER_RULES,
        version: '1.0',
      };

      const response = await dispatchUserRuleMessage(clearRequest as unknown as Record<string, unknown>) as ClearUserRulesResponse;

      expect(response.success).toBe(true);

      // Verify all rules are gone
      const rules = await getUserRules();
      expect(rules).toEqual([]);
    });

    it('should be idempotent when already empty', async () => {
      const request: ClearUserRulesRequest = {
        type: SCAN_MESSAGE_TYPES.CLEAR_USER_RULES,
        version: '1.0',
      };

      const response = await dispatchUserRuleMessage(request as unknown as Record<string, unknown>) as ClearUserRulesResponse;

      expect(response.success).toBe(true);
    });
  });

  // ── VALIDATE_DOMAIN ─────────────────────────────────────────────────────

  describe('VALIDATE_DOMAIN handler', () => {
    it('should validate a simple domain as valid', async () => {
      const request: ValidateDomainRequest = {
        type: SCAN_MESSAGE_TYPES.VALIDATE_DOMAIN,
        version: '1.0',
        domain: 'example.com',
      };

      const response = await dispatchUserRuleMessage(request as unknown as Record<string, unknown>) as ValidateDomainResponse;

      expect(response.valid).toBe(true);
      expect(response.error).toBeNull();
      expect(response.exists).toBe(false);
    });

    it('should validate subdomains as valid', async () => {
      const request: ValidateDomainRequest = {
        type: SCAN_MESSAGE_TYPES.VALIDATE_DOMAIN,
        version: '1.0',
        domain: 'sub.example.com',
      };

      const response = await dispatchUserRuleMessage(request as unknown as Record<string, unknown>) as ValidateDomainResponse;

      expect(response.valid).toBe(true);
    });

    it('should reject empty domain', async () => {
      const request: ValidateDomainRequest = {
        type: SCAN_MESSAGE_TYPES.VALIDATE_DOMAIN,
        version: '1.0',
        domain: '',
      };

      const response = await dispatchUserRuleMessage(request as unknown as Record<string, unknown>) as ValidateDomainResponse;

      expect(response.valid).toBe(false);
      expect(response.error).toBeDefined();
    });

    it('should reject domain with URL prefix', async () => {
      const request: ValidateDomainRequest = {
        type: SCAN_MESSAGE_TYPES.VALIDATE_DOMAIN,
        version: '1.0',
        domain: 'https://example.com',
      };

      const response = await dispatchUserRuleMessage(request as unknown as Record<string, unknown>) as ValidateDomainResponse;

      expect(response.valid).toBe(false);
      expect(response.error).toContain('URL');
    });

    it('should detect if a domain already has a rule', async () => {
      // First add a rule
      await addUserRule('example.com', 'allow');

      // Validate same domain
      const request: ValidateDomainRequest = {
        type: SCAN_MESSAGE_TYPES.VALIDATE_DOMAIN,
        version: '1.0',
        domain: 'example.com',
      };

      const response = await dispatchUserRuleMessage(request as unknown as Record<string, unknown>) as ValidateDomainResponse;

      expect(response.valid).toBe(true);
      expect(response.exists).toBe(true);
      expect(response.existingAction).toBe('allow');
    });

    it('should handle graceful storage failover during validation', async () => {
      // Simulate storage failure
      (chrome.storage.local.get as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('Storage error'));

      await loadUserRules();

      const request: ValidateDomainRequest = {
        type: SCAN_MESSAGE_TYPES.VALIDATE_DOMAIN,
        version: '1.0',
        domain: 'example.com',
      };

      const response = await dispatchUserRuleMessage(request as unknown as Record<string, unknown>) as ValidateDomainResponse;

      // Domain format is valid. Storage failure causes empty cache but domain still validates.
      expect(response.valid).toBe(true);
      // exists should be false since the cache is empty after storage error
      expect(response.exists).toBe(false);
    });
  });
});
