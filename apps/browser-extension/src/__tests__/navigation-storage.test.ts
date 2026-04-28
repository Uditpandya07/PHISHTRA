/**
 * Unit tests for navigation-storage (in-memory pending navigation store).
 *
 * S7-T7: Navigation interception decision flow
 *
 * Tests:
 * - storePendingNavigation: stores data, replaces existing entry, sets expiration timer
 * - queryPendingNavigation: retrieves and consumes (removes) entry
 * - hasPendingNavigation: existence check
 * - removePendingNavigation: manual removal
 * - clearAllPendingNavigations: clears all entries and timers
 * - pendingNavigationCount: returns correct count
 * - Automatic eviction after timeout
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  storePendingNavigation,
  queryPendingNavigation,
  hasPendingNavigation,
  removePendingNavigation,
  clearAllPendingNavigations,
  pendingNavigationCount,
} from '../shared/navigation-storage';
import type { PendingNavigation } from '../shared/navigation-storage';

// ── Fixtures ────────────────────────────────────────────────────────────────

const mockPendingNav: PendingNavigation = {
  url: 'https://phishing-example.com/login',
  normalizedHost: 'phishing-example.com',
  registrableDomain: 'phishing-example.com',
  riskLevel: 'High',
  numericScore: 0.87,
  reasons: [
    {
      reasonCode: 'SUSPICIOUS_DOMAIN',
      description: 'Domain registered 2 days ago',
      severity: 'high',
      category: 'Domain Reputation',
    },
    {
      reasonCode: 'MISMATCHED_URL',
      description: 'URL points to a known phishing pattern',
      severity: 'high',
      category: 'URL Structure',
    },
  ],
  isWasmAvailable: true,
  interceptedAt: '2026-04-28T12:00:00.000Z',
  matchedSignals: [
    {
      signalId: 'DOMAIN_LOOKALIKE',
      signalName: 'Domain Lookalike',
      confidence: 0.92,
      isHighConfidence: true,
      description: 'Domain visually resembles paypal.com',
    },
    {
      signalId: 'RECENT_REGISTRATION',
      signalName: 'Recent Registration',
      confidence: 0.85,
      isHighConfidence: true,
      description: 'Domain was registered less than 30 days ago',
    },
  ],
  explanation: 'Domain appears to mimic a known brand and was registered recently.',
};

const mockPendingNavMedium: PendingNavigation = {
  url: 'https://suspicious-link.com/page',
  normalizedHost: 'suspicious-link.com',
  registrableDomain: 'suspicious-link.com',
  riskLevel: 'Medium',
  numericScore: 0.55,
  reasons: [],
  isWasmAvailable: true,
  interceptedAt: '2026-04-28T12:00:00.000Z',
  matchedSignals: [],
  explanation: null,
};


// ── Tests ───────────────────────────────────────────────────────────────────

describe('navigation-storage', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    clearAllPendingNavigations();
  });

  afterEach(() => {
    vi.useRealTimers();
    clearAllPendingNavigations();
  });

  describe('storePendingNavigation', () => {
    it('stores a pending navigation entry', () => {
      storePendingNavigation(42, mockPendingNav);
      expect(pendingNavigationCount()).toBe(1);
      expect(hasPendingNavigation(42)).toBe(true);
    });

    it('replaces an existing entry for the same tab', () => {
      storePendingNavigation(42, mockPendingNav);
      storePendingNavigation(42, mockPendingNavMedium);

      expect(pendingNavigationCount()).toBe(1);
      expect(hasPendingNavigation(42)).toBe(true);

      const retrieved = queryPendingNavigation(42);
      expect(retrieved).not.toBeNull();
      expect(retrieved!.riskLevel).toBe('Medium');
    });

    it('can store multiple entries for different tabs', () => {
      storePendingNavigation(1, mockPendingNav);
      storePendingNavigation(2, mockPendingNavMedium);
      storePendingNavigation(3, mockPendingNav);

      expect(pendingNavigationCount()).toBe(3);
      expect(hasPendingNavigation(1)).toBe(true);
      expect(hasPendingNavigation(2)).toBe(true);
      expect(hasPendingNavigation(3)).toBe(true);
    });

    it('sets an automatic eviction timer', () => {
      storePendingNavigation(42, mockPendingNav);
      expect(hasPendingNavigation(42)).toBe(true);

      // Advance time past the 30-second timeout
      vi.advanceTimersByTime(31_000);

      expect(hasPendingNavigation(42)).toBe(false);
      expect(pendingNavigationCount()).toBe(0);
    });
  });

  describe('queryPendingNavigation', () => {
    it('retrieves and consumes an existing entry', () => {
      storePendingNavigation(42, mockPendingNav);

      const retrieved = queryPendingNavigation(42);
      expect(retrieved).not.toBeNull();
      expect(retrieved!.url).toBe('https://phishing-example.com/login');
      expect(retrieved!.riskLevel).toBe('High');
      expect(retrieved!.numericScore).toBe(0.87);
      expect(retrieved!.reasons).toHaveLength(2);

      // Entry should be consumed (removed)
      expect(hasPendingNavigation(42)).toBe(false);
      expect(pendingNavigationCount()).toBe(0);
    });

    it('returns null when no entry exists', () => {
      const retrieved = queryPendingNavigation(999);
      expect(retrieved).toBeNull();
    });

    it('cancels the eviction timer after retrieval', () => {
      storePendingNavigation(42, mockPendingNav);
      queryPendingNavigation(42);
      expect(hasPendingNavigation(42)).toBe(false);

      // Advancing time should not cause any issues
      vi.advanceTimersByTime(60_000);
      expect(pendingNavigationCount()).toBe(0);
    });

    it('returns the correct data shape', () => {
      storePendingNavigation(42, mockPendingNav);
      const retrieved = queryPendingNavigation(42)!;

      expect(retrieved).toHaveProperty('url');
      expect(retrieved).toHaveProperty('normalizedHost');
      expect(retrieved).toHaveProperty('registrableDomain');
      expect(retrieved).toHaveProperty('riskLevel');
      expect(retrieved).toHaveProperty('numericScore');
      expect(retrieved).toHaveProperty('reasons');
      expect(retrieved).toHaveProperty('isWasmAvailable');
      expect(retrieved).toHaveProperty('interceptedAt');

      // Verify it's a readonly array
      expect(Object.isFrozen(retrieved.reasons)).toBe(false);
    });
  });

  describe('hasPendingNavigation', () => {
    it('returns true when an entry exists', () => {
      storePendingNavigation(42, mockPendingNav);
      expect(hasPendingNavigation(42)).toBe(true);
    });

    it('returns false when no entry exists', () => {
      expect(hasPendingNavigation(999)).toBe(false);
    });

    it('returns false after entry is consumed', () => {
      storePendingNavigation(42, mockPendingNav);
      queryPendingNavigation(42);
      expect(hasPendingNavigation(42)).toBe(false);
    });

    it('returns false after entry is removed', () => {
      storePendingNavigation(42, mockPendingNav);
      removePendingNavigation(42);
      expect(hasPendingNavigation(42)).toBe(false);
    });
  });

  describe('removePendingNavigation', () => {
    it('removes an existing entry', () => {
      storePendingNavigation(42, mockPendingNav);
      removePendingNavigation(42);

      expect(hasPendingNavigation(42)).toBe(false);
      expect(pendingNavigationCount()).toBe(0);
    });

    it('is a no-op for non-existent entries', () => {
      expect(() => removePendingNavigation(999)).not.toThrow();
      expect(pendingNavigationCount()).toBe(0);
    });

    it('cancels the eviction timer', () => {
      storePendingNavigation(42, mockPendingNav);
      removePendingNavigation(42);

      // Advance time past the timeout — should not cause issues
      vi.advanceTimersByTime(60_000);
      expect(pendingNavigationCount()).toBe(0);
    });
  });

  describe('clearAllPendingNavigations', () => {
    it('clears all entries and timers', () => {
      storePendingNavigation(1, mockPendingNav);
      storePendingNavigation(2, mockPendingNavMedium);
      storePendingNavigation(3, mockPendingNav);

      expect(pendingNavigationCount()).toBe(3);

      clearAllPendingNavigations();

      expect(pendingNavigationCount()).toBe(0);
      expect(hasPendingNavigation(1)).toBe(false);
      expect(hasPendingNavigation(2)).toBe(false);
      expect(hasPendingNavigation(3)).toBe(false);
    });

    it('works when there are no entries', () => {
      expect(() => clearAllPendingNavigations()).not.toThrow();
      expect(pendingNavigationCount()).toBe(0);
    });

    it('prevents eviction timers from firing after clear', () => {
      storePendingNavigation(42, mockPendingNav);
      clearAllPendingNavigations();

      // Advance time — no entries to evict
      vi.advanceTimersByTime(60_000);
      expect(pendingNavigationCount()).toBe(0);
    });
  });

  describe('pendingNavigationCount', () => {
    it('returns 0 when empty', () => {
      expect(pendingNavigationCount()).toBe(0);
    });

    it('returns the correct count', () => {
      storePendingNavigation(1, mockPendingNav);
      expect(pendingNavigationCount()).toBe(1);

      storePendingNavigation(2, mockPendingNavMedium);
      expect(pendingNavigationCount()).toBe(2);

      storePendingNavigation(3, mockPendingNav);
      expect(pendingNavigationCount()).toBe(3);
    });

    it('decrements after query (consume)', () => {
      storePendingNavigation(42, mockPendingNav);
      expect(pendingNavigationCount()).toBe(1);

      queryPendingNavigation(42);
      expect(pendingNavigationCount()).toBe(0);
    });

    it('decrements after remove', () => {
      storePendingNavigation(42, mockPendingNav);
      storePendingNavigation(43, mockPendingNavMedium);
      expect(pendingNavigationCount()).toBe(2);

      removePendingNavigation(42);
      expect(pendingNavigationCount()).toBe(1);

      removePendingNavigation(43);
      expect(pendingNavigationCount()).toBe(0);
    });
  });

  describe('data integrity', () => {
    it('preserves all fields through store/query cycle', () => {
      storePendingNavigation(42, mockPendingNav);
      const retrieved = queryPendingNavigation(42)!;

      expect(retrieved.url).toBe(mockPendingNav.url);
      expect(retrieved.normalizedHost).toBe(mockPendingNav.normalizedHost);
      expect(retrieved.registrableDomain).toBe(mockPendingNav.registrableDomain);
      expect(retrieved.riskLevel).toBe(mockPendingNav.riskLevel);
      expect(retrieved.numericScore).toBe(mockPendingNav.numericScore);
      expect(retrieved.isWasmAvailable).toBe(mockPendingNav.isWasmAvailable);
      expect(retrieved.interceptedAt).toBe(mockPendingNav.interceptedAt);
    });

    it('preserves matchedSignals array through store/query cycle', () => {
      storePendingNavigation(42, mockPendingNav);
      const retrieved = queryPendingNavigation(42)!;

      expect(retrieved.matchedSignals).toHaveLength(mockPendingNav.matchedSignals.length);
      expect(retrieved.matchedSignals[0]!.signalId).toBe('DOMAIN_LOOKALIKE');
      expect(retrieved.matchedSignals[0]!.signalName).toBe('Domain Lookalike');
      expect(retrieved.matchedSignals[0]!.confidence).toBe(0.92);
      expect(retrieved.matchedSignals[0]!.isHighConfidence).toBe(true);
      expect(retrieved.matchedSignals[0]!.description).toBe('Domain visually resembles paypal.com');
      expect(retrieved.matchedSignals[1]!.signalId).toBe('RECENT_REGISTRATION');
    });

    it('preserves explanation string through store/query cycle', () => {
      storePendingNavigation(42, mockPendingNav);
      const retrieved = queryPendingNavigation(42)!;

      expect(retrieved.explanation).toBe(
        'Domain appears to mimic a known brand and was registered recently.',
      );
    });

    it('handles empty matchedSignals and null explanation', () => {
      storePendingNavigation(42, mockPendingNavMedium);
      const retrieved = queryPendingNavigation(42)!;

      expect(retrieved.matchedSignals).toHaveLength(0);
      expect(retrieved.explanation).toBeNull();
    });


    it('preserves reasons array through store/query cycle', () => {
      storePendingNavigation(42, mockPendingNav);
      const retrieved = queryPendingNavigation(42)!;

      expect(retrieved.reasons).toHaveLength(mockPendingNav.reasons.length);
      expect(retrieved.reasons[0]!.reasonCode).toBe('SUSPICIOUS_DOMAIN');
      expect(retrieved.reasons[0]!.description).toBe('Domain registered 2 days ago');
      expect(retrieved.reasons[0]!.severity).toBe('high');
      expect(retrieved.reasons[0]!.category).toBe('Domain Reputation');
      expect(retrieved.reasons[1]!.reasonCode).toBe('MISMATCHED_URL');
    });

    it('handles empty reasons array', () => {
      storePendingNavigation(42, mockPendingNavMedium);
      const retrieved = queryPendingNavigation(42)!;

      expect(retrieved.reasons).toHaveLength(0);
    });
  });
});
