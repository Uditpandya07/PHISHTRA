/**
 * Unit tests for the Link Shield (S11-T3).
 *
 * S11-T3: Implement "Link Shield" Visual Badges
 *
 * Tests:
 * - Badge injection via Shadow DOM (anchor elements only)
 * - Badge lifecycle: pending → colour update → removal
 * - Layout shift prevention (position: absolute)
 * - Risk colour mapping (green/yellow/red)
 * - Tooltip content and redaction
 * - Apply scan results batch update
 * - Destroy and cleanup
 * - Edge cases: destroyed anchor, duplicate anchor, malformed URL, hidden anchors
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { LinkShield } from '../link-shield';
import {
  type LinkShieldResultEntry,
} from '../link-shield-types';


// ── Helpers ────────────────────────────────────────────────────────────────

/**
 * Create a mock anchor element with a given href.
 *
 * The anchor is appended to the document body so that `document.body.contains`
 * checks pass.
 */
function createAnchor(href: string, text?: string): HTMLAnchorElement {
  const anchor = document.createElement('a');
  anchor.href = href;
  anchor.textContent = text ?? href;
  anchor.setAttribute('data-test-anchor', 'true');
  document.body.appendChild(anchor);
  return anchor;
}

/**
 * Locate the badge Shadow DOM host that is a child of the given anchor.
 * The implementation appends a `<div>` badge host inside each anchor.
 */
function getBadgeHost(anchor: HTMLAnchorElement): HTMLDivElement | null {
  // The badge host is a direct child <div> of the anchor element
  for (let i = 0; i < anchor.children.length; i++) {
    const child = anchor.children[i] as HTMLDivElement;
    // The badge host has a 'closed' shadow root, so shadowRoot is null or not accessible
    // But we can identify it by style attributes set by injectBadge
    if (child.style.position === 'absolute') {
      return child;
    }
  }
  // Try finding by the CSS position absolute style
  const allChildren = anchor.querySelectorAll(':scope > div');
  for (const child of allChildren) {
    const div = child as HTMLDivElement;
    if (div.style.position === 'absolute') {
      return div;
    }
  }
  return null;
}

/**
 * Check if a badge host div has a particular risk colour on its child dot.
 * Since shadow DOM is closed, we verify via the anchor's CSS classes
 * that are added by injectBadge / updateBadgeForUrl.
 */
function anchorHasShieldClass(
  anchor: HTMLAnchorElement,
  className: string,
): boolean {
  return anchor.classList.contains(className);
}

/**
 * Create a minimal result entry for testing using the
 * casing that riskLevelToColor expects (PascalCase).
 */
function makeResult(
  overrides: Partial<LinkShieldResultEntry> & { url: string },
): LinkShieldResultEntry {
  // Default to PascalCase risk level strings matching riskLevelToColor()
  const riskLevel = overrides.riskLevel ?? 'Safe';

  const numericScore =
    overrides.numericScore ??
    (riskLevel === 'High' || riskLevel === 'Critical' ? 80 : riskLevel === 'Medium' ? 50 : 10);

  return {
    url: overrides.url,
    riskLevel,
    numericScore,
    explanation: overrides.explanation ?? 'No risk detected.',
    matchedSignalNames: overrides.matchedSignalNames ?? [],
    normalizedHost: overrides.normalizedHost ?? new URL(overrides.url).hostname,
    registrableDomain: overrides.registrableDomain ?? null,
  };
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe('LinkShield', () => {
  let shield: LinkShield;

  beforeEach(() => {
    shield = new LinkShield();
    shield.initialize();
  });

  afterEach(() => {
    shield.destroy();
    // Clean up any remaining test anchors
    document.body
      .querySelectorAll('[data-test-anchor]')
      .forEach((el) => el.remove());
  });

  // ── Initialization ──────────────────────────────────────────────────────

  describe('initialize', () => {
    it('should set initialized state', () => {
      expect(shield.isDestroyed).toBe(false);
    });

    it('should be idempotent when called multiple times', () => {
      // Call initialize again — this should be a no-op
      shield.initialize();
      // After a second init, the instance should still be usable
      const anchor = createAnchor('https://example.com');
      const result = shield.injectBadge(anchor, 'https://example.com');
      expect(result).toBe(true);
      anchor.remove();
    });
  });

  // ── Badge Injection ─────────────────────────────────────────────────────

  describe('injectBadge', () => {
    it('should inject a pending badge next to an anchor element', () => {
      const anchor = createAnchor('https://example.com');
      const result = shield.injectBadge(anchor, 'https://example.com');
      expect(result).toBe(true);

      // The anchor should have a direct child div (the badge host)
      const badgeHost = getBadgeHost(anchor);
      expect(badgeHost).not.toBeNull();
      expect(badgeHost!.style.position).toBe('absolute');
    });

    it('should NOT inject a badge for non-anchor elements', () => {
      const div = document.createElement('div');
      document.body.appendChild(div);
      const result = shield.injectBadge(div, 'https://example.com');
      expect(result).toBe(false);
      document.body.removeChild(div);
    });

    it('should NOT inject a badge if the anchor is no longer in the DOM', () => {
      const anchor = createAnchor('https://example.com');
      anchor.remove(); // Remove from DOM right away

      const result = shield.injectBadge(anchor, 'https://example.com');
      expect(result).toBe(false);
    });

    it('should return false for a duplicate anchor (same element)', () => {
      const anchor = createAnchor('https://example.com');
      shield.injectBadge(anchor, 'https://example.com');
      const result = shield.injectBadge(anchor, 'https://example.com');
      expect(result).toBe(false); // Already has a badge
    });

    it('should be able to inject badges for different anchors with the same URL', () => {
      const anchor1 = createAnchor('https://example.com');
      const anchor2 = createAnchor('https://example.com');

      shield.injectBadge(anchor1, 'https://example.com');
      shield.injectBadge(anchor2, 'https://example.com');

      expect(getBadgeHost(anchor1)).not.toBeNull();
      expect(getBadgeHost(anchor2)).not.toBeNull();
    });

    it('should set position: absolute on the badge host', () => {
      const anchor = createAnchor('https://example.com');
      shield.injectBadge(anchor, 'https://example.com');

      const badgeHost = getBadgeHost(anchor);
      expect(badgeHost!.style.position).toBe('absolute');
    });

    it('should make the anchor relatively positioned', () => {
      const anchor = createAnchor('https://example.com');
      // Ensure initial position is 'static' (default for anchors)
      anchor.style.position = 'static';
      shield.injectBadge(anchor, 'https://example.com');

      // The anchor should now be relatively positioned
      expect(anchor.style.position).toBe('relative');
    });

    it('should not change position of already-positioned anchors', () => {
      const anchor = createAnchor('https://example.com');
      anchor.style.position = 'fixed';

      shield.injectBadge(anchor, 'https://example.com');
      expect(anchor.style.position).toBe('fixed');
    });

    it('should handle multiple anchors with different URLs', () => {
      const anchor1 = createAnchor('https://example.com');
      const anchor2 = createAnchor('https://phishing.com');
      const anchor3 = createAnchor('https://safe-site.org');

      const r1 = shield.injectBadge(anchor1, 'https://example.com');
      const r2 = shield.injectBadge(anchor2, 'https://phishing.com');
      const r3 = shield.injectBadge(anchor3, 'https://safe-site.org');

      expect(r1).toBe(true);
      expect(r2).toBe(true);
      expect(r3).toBe(true);
      expect(getBadgeHost(anchor1)).not.toBeNull();
      expect(getBadgeHost(anchor2)).not.toBeNull();
      expect(getBadgeHost(anchor3)).not.toBeNull();
    });

    it('should handle anchors without getBoundingClientRect', () => {
      const anchor = createAnchor('https://example.com');
      // Temporarily break getBoundingClientRect
      const orig = anchor.getBoundingClientRect;
      (anchor as any).getBoundingClientRect = undefined;

      const result = shield.injectBadge(anchor, 'https://example.com');
      expect(result).toBe(true);

      // Restore
      anchor.getBoundingClientRect = orig;
    });

    it('should return false when disabled via config', () => {
      const disabledShield = new LinkShield({ enabled: false });
      disabledShield.initialize();
      const anchor = createAnchor('https://example.com');
      const result = disabledShield.injectBadge(anchor, 'https://example.com');
      expect(result).toBe(false);
      anchor.remove();
    });

    it('should return false when showBadges is false', () => {
      const noBadgeShield = new LinkShield({ showBadges: false });
      noBadgeShield.initialize();
      const anchor = createAnchor('https://example.com');
      const result = noBadgeShield.injectBadge(anchor, 'https://example.com');
      expect(result).toBe(false);
      anchor.remove();
    });
  });

  // ── Badge Colours (Risk Mapping) ────────────────────────────────────────

  describe('badge colours via CSS classes', () => {
    it('should add safe CSS class for Safe risk level', () => {
      const anchor = createAnchor('https://safe.example.com');
      shield.injectBadge(anchor, 'https://safe.example.com');

      const results: LinkShieldResultEntry[] = [
        makeResult({
          url: 'https://safe.example.com',
          riskLevel: 'Safe',
          numericScore: 5,
        }),
      ];
      shield.applyScanResults(results);

      expect(anchorHasShieldClass(anchor, 'pg-shield-safe')).toBe(true);
      expect(anchorHasShieldClass(anchor, 'pg-shield-warning')).toBe(false);
      expect(anchorHasShieldClass(anchor, 'pg-shield-danger')).toBe(false);
    });

    it('should add safe CSS class for Low risk level', () => {
      const anchor = createAnchor('https://low.example.com');
      shield.injectBadge(anchor, 'https://low.example.com');

      const results: LinkShieldResultEntry[] = [
        makeResult({
          url: 'https://low.example.com',
          riskLevel: 'Low',
          numericScore: 20,
        }),
      ];
      shield.applyScanResults(results);

      expect(anchorHasShieldClass(anchor, 'pg-shield-safe')).toBe(true);
    });

    it('should add warning CSS class for Medium risk level', () => {
      const anchor = createAnchor('https://medium.example.com');
      shield.injectBadge(anchor, 'https://medium.example.com');

      const results: LinkShieldResultEntry[] = [
        makeResult({
          url: 'https://medium.example.com',
          riskLevel: 'Medium',
          numericScore: 50,
          matchedSignalNames: ['suspicious_path'],
        }),
      ];
      shield.applyScanResults(results);

      expect(anchorHasShieldClass(anchor, 'pg-shield-warning')).toBe(true);
      expect(anchorHasShieldClass(anchor, 'pg-shield-safe')).toBe(false);
      expect(anchorHasShieldClass(anchor, 'pg-shield-danger')).toBe(false);
    });

    it('should add danger CSS class for High risk level', () => {
      const anchor = createAnchor('https://phish.example.com');
      shield.injectBadge(anchor, 'https://phish.example.com');

      const results: LinkShieldResultEntry[] = [
        makeResult({
          url: 'https://phish.example.com',
          riskLevel: 'High',
          numericScore: 85,
          matchedSignalNames: ['brand_impersonation', 'suspicious_domain'],
        }),
      ];
      shield.applyScanResults(results);

      expect(anchorHasShieldClass(anchor, 'pg-shield-danger')).toBe(true);
      expect(anchorHasShieldClass(anchor, 'pg-shield-safe')).toBe(false);
      expect(anchorHasShieldClass(anchor, 'pg-shield-warning')).toBe(false);
    });

    it('should add danger CSS class for Critical risk level', () => {
      const anchor = createAnchor('https://critical.example.com');
      shield.injectBadge(anchor, 'https://critical.example.com');

      const results: LinkShieldResultEntry[] = [
        makeResult({
          url: 'https://critical.example.com',
          riskLevel: 'Critical',
          numericScore: 95,
          matchedSignalNames: ['malware_download', 'brand_impersonation'],
        }),
      ];
      shield.applyScanResults(results);

      expect(anchorHasShieldClass(anchor, 'pg-shield-danger')).toBe(true);
    });

    it('should transition from pending (no class) to final colour CSS class', () => {
      const anchor = createAnchor('https://test.example.com');
      shield.injectBadge(anchor, 'https://test.example.com');

      // Initially no shield class (pending state)
      expect(anchorHasShieldClass(anchor, 'pg-shield-safe')).toBe(false);
      expect(anchorHasShieldClass(anchor, 'pg-shield-warning')).toBe(false);
      expect(anchorHasShieldClass(anchor, 'pg-shield-danger')).toBe(false);

      // Apply result → should become safe
      const results: LinkShieldResultEntry[] = [
        makeResult({
          url: 'https://test.example.com',
          riskLevel: 'Safe',
        }),
      ];
      shield.applyScanResults(results);

      expect(anchorHasShieldClass(anchor, 'pg-shield-safe')).toBe(true);
    });
  });

  // ── Apply Scan Results (Batch Update) ──────────────────────────────────

  describe('applyScanResults', () => {
    it('should update multiple badges from a batch scan result', () => {
      const safe = createAnchor('https://safe.example.com');
      const phish = createAnchor('https://phish.example.com');
      const medium = createAnchor('https://medium.example.com');

      shield.injectBadge(safe, 'https://safe.example.com');
      shield.injectBadge(phish, 'https://phish.example.com');
      shield.injectBadge(medium, 'https://medium.example.com');

      const results: LinkShieldResultEntry[] = [
        makeResult({
          url: 'https://safe.example.com',
          riskLevel: 'Safe',
        }),
        makeResult({
          url: 'https://phish.example.com',
          riskLevel: 'High',
          numericScore: 90,
          matchedSignalNames: ['brand_impersonation'],
        }),
        makeResult({
          url: 'https://medium.example.com',
          riskLevel: 'Medium',
          numericScore: 55,
          matchedSignalNames: ['suspicious_path'],
        }),
      ];
      shield.applyScanResults(results);

      expect(anchorHasShieldClass(safe, 'pg-shield-safe')).toBe(true);
      expect(anchorHasShieldClass(phish, 'pg-shield-danger')).toBe(true);
      expect(anchorHasShieldClass(medium, 'pg-shield-warning')).toBe(true);
    });

    it('should ignore results for URLs without badges', () => {
      // No badge injected for this URL — should not crash
      const results: LinkShieldResultEntry[] = [
        makeResult({
          url: 'https://unknown.example.com',
          riskLevel: 'High',
        }),
      ];

      expect(() => {
        shield.applyScanResults(results);
      }).not.toThrow();
    });

    it('should handle an empty results array gracefully', () => {
      expect(() => {
        shield.applyScanResults([]);
      }).not.toThrow();
    });

    it('should cache results and apply them to subsequently injected badges', () => {
      // First add a cached result
      const results: LinkShieldResultEntry[] = [
        makeResult({
          url: 'https://precached.example.com',
          riskLevel: 'High',
          numericScore: 90,
          matchedSignalNames: ['brand_impersonation'],
          normalizedHost: 'precached.example.com',
        }),
      ];
      shield.applyScanResults(results);

      // Now inject a badge for the same URL — it should immediately show danger
      const anchor = createAnchor('https://precached.example.com');
      shield.injectBadge(anchor, 'https://precached.example.com');

      expect(anchorHasShieldClass(anchor, 'pg-shield-danger')).toBe(true);
    });

    it('should NOT expose matched values in CSS classes on the anchor', () => {
      const anchor = createAnchor('https://phish.example.com');
      shield.injectBadge(anchor, 'https://phish.example.com');

      const results: LinkShieldResultEntry[] = [
        makeResult({
          url: 'https://phish.example.com',
          riskLevel: 'High',
          numericScore: 90,
          matchedSignalNames: ['brand_impersonation', 'suspicious_domain'],
        }),
      ];
      shield.applyScanResults(results);

      // The anchor should have the danger class but no data attributes with matched values
      expect(anchorHasShieldClass(anchor, 'pg-shield-danger')).toBe(true);
      expect(anchor.hasAttribute('data-matched-values')).toBe(false);
      expect(anchor.hasAttribute('data-risk-level')).toBe(false);
    });
  });

  // ── Destroy / Cleanup ──────────────────────────────────────────────────

  describe('destroy', () => {
    it('should set isDestroyed to true', () => {
      shield.destroy();
      expect(shield.isDestroyed).toBe(true);
    });

    it('should remove badges from the DOM', () => {
      const anchor = createAnchor('https://example.com');
      shield.injectBadge(anchor, 'https://example.com');
      expect(getBadgeHost(anchor)).not.toBeNull();

      shield.destroy();

      // The badge host div should no longer be a child of the anchor
      expect(getBadgeHost(anchor)).toBeNull();
    });

    it('should be idempotent when called multiple times', () => {
      shield.destroy();
      expect(() => {
        shield.destroy();
      }).not.toThrow();
    });

    it('should prevent further badge injection', () => {
      shield.destroy();
      const anchor = createAnchor('https://example.com');
      const result = shield.injectBadge(anchor, 'https://example.com');
      expect(result).toBe(false);
    });

    it('should not crash when applyScanResults is called after destroy', () => {
      shield.destroy();
      const results: LinkShieldResultEntry[] = [
        makeResult({
          url: 'https://example.com',
          riskLevel: 'Safe',
        }),
      ];

      expect(() => {
        shield.applyScanResults(results);
      }).not.toThrow();
    });

    it('should reset the active badge count to 0', () => {
      const anchor = createAnchor('https://example.com');
      shield.injectBadge(anchor, 'https://example.com');
      expect(shield.activeBadgeCount).toBe(1);

      shield.destroy();
      expect(shield.activeBadgeCount).toBe(0);
    });
  });

  // ── Edge Cases ──────────────────────────────────────────────────────────

  describe('edge cases', () => {
    it('should handle URLs with special characters', () => {
      const url = 'https://example.com/path?query=value&token=abc123&redirect=true';
      const anchor = createAnchor(url);
      const result = shield.injectBadge(anchor, url);
      expect(result).toBe(true);

      const results: LinkShieldResultEntry[] = [
        makeResult({
          url: url,
          riskLevel: 'Medium',
          numericScore: 45,
          matchedSignalNames: ['suspicious_redirect'],
          normalizedHost: 'example.com',
        }),
      ];
      shield.applyScanResults(results);

      expect(anchorHasShieldClass(anchor, 'pg-shield-warning')).toBe(true);
    });

    it('should handle anchors that are moved in the DOM', () => {
      const anchor = createAnchor('https://example.com');
      shield.injectBadge(anchor, 'https://example.com');

      // Move the anchor to a different position
      const newParent = document.createElement('div');
      document.body.appendChild(newParent);
      newParent.appendChild(anchor);

      // Badge should still exist and be updatable
      const results: LinkShieldResultEntry[] = [
        makeResult({
          url: 'https://example.com',
          riskLevel: 'Safe',
        }),
      ];
      shield.applyScanResults(results);

      expect(anchorHasShieldClass(anchor, 'pg-shield-safe')).toBe(true);

      document.body.removeChild(newParent);
    });

    it('should respect maxBadgesPerBatch limit', () => {
      const limitedShield = new LinkShield({ maxBadgesPerBatch: 2 });
      limitedShield.initialize();

      const a1 = createAnchor('https://example.com/1');
      const a2 = createAnchor('https://example.com/2');
      const a3 = createAnchor('https://example.com/3');

      expect(limitedShield.injectBadge(a1, 'https://example.com/1')).toBe(true);
      expect(limitedShield.injectBadge(a2, 'https://example.com/2')).toBe(true);
      expect(limitedShield.injectBadge(a3, 'https://example.com/3')).toBe(false);

      limitedShield.destroy();
      a1.remove();
      a2.remove();
      a3.remove();
    });

    it('should purge orphaned badges for removed anchors', () => {
      const anchor = createAnchor('https://example.com');
      shield.injectBadge(anchor, 'https://example.com');
      expect(shield.activeBadgeCount).toBe(1);

      anchor.remove(); // Remove from DOM without calling destroy
      const purged = shield.purgeOrphanedBadges();

      expect(purged).toBe(1);
      expect(shield.activeBadgeCount).toBe(0);
    });

    it('should not crash when purging on destroyed shield', () => {
      shield.destroy();
      const purged = shield.purgeOrphanedBadges();
      expect(purged).toBe(0);
    });

    it('should return cached results via getResultForUrl', () => {
      const entry: LinkShieldResultEntry = makeResult({
        url: 'https://example.com',
        riskLevel: 'High',
        numericScore: 85,
        matchedSignalNames: ['brand_impersonation'],
        normalizedHost: 'example.com',
      });
      shield.applyScanResults([entry]);

      const cached = shield.getResultForUrl('https://example.com');
      expect(cached).not.toBeUndefined();
      expect(cached!.riskLevel).toBe('High');
      expect(cached!.matchedSignalNames).toContain('brand_impersonation');
    });

    it('should return undefined for unscanned URLs via getResultForUrl', () => {
      const cached = shield.getResultForUrl('https://unscanned.example.com');
      expect(cached).toBeUndefined();
    });
  });
});
