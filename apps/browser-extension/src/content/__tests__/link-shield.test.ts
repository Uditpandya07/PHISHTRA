/**
 * Unit tests for the Link Shield (S11-T3 + Proactive Shield Optimization).
 *
 * Proactive Shield Optimization tests:
 * - Threat-Only Rendering: only non-Safe risk levels get badges.
 * - Same-Domain Whitelisting: internal links (same domain) skip badges.
 * - Flow-Aware Positioning: inline-flex instead of absolute positioning.
 * - Lazy Badge Injection: badges are created on-demand when non-Safe results arrive.
 *
 * S11-T3: Implement "Link Shield" Visual Badges
 *
 * Tests:
 * - Badge injection via Shadow DOM (threat-only)
 * - Badge lifecycle: lazily created → colour update → removal
 * - Flow-aware positioning (display: inline-flex)
 * - Risk colour mapping (green/yellow/red)
 * - Same-domain whitelisting
 * - Apply scan results batch update with lazy injection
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
 *
 * With the new flow-aware positioning, badges use display: inline-flex
 * instead of position: absolute.
 */
function getBadgeHost(anchor: HTMLAnchorElement): HTMLDivElement | null {
  // The badge host is a direct child <div> of the anchor element.
  // It has a 'closed' shadow root and inline-flex display.
  const allChildren = anchor.querySelectorAll(':scope > div');
  for (const child of allChildren) {
    const div = child as HTMLDivElement;
    if (div.style.display === 'inline-flex') {
      return div;
    }
  }
  return null;
}

/**
 * Check if a badge host div has a particular risk colour on its child dot.
 * Since shadow DOM is closed, we verify via the anchor's CSS classes.
 */
function anchorHasShieldClass(
  anchor: HTMLAnchorElement,
  className: string,
): boolean {
  return anchor.classList.contains(className);
}

/**
 * Create a minimal result entry for testing.
 */
function makeResult(
  overrides: Partial<LinkShieldResultEntry> & { url: string },
): LinkShieldResultEntry {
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

/**
 * Stub window.location.hostname for same-domain tests.
 * The LinkShield caches window.location.hostname during initialize(),
 * so we need to set it before creating the shield.
 */
let originalLocationHostname: PropertyDescriptor | undefined;

function setPageHostname(hostname: string): void {
  // Override the hostname property on the location object
  Object.defineProperty(window, 'location', {
    value: { hostname },
    configurable: true,
    writable: true,
  });
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe('LinkShield (Proactive Shield Optimization)', () => {
  let shield: LinkShield;

  beforeEach(() => {
    // Default to a non-matching hostname for general tests
    setPageHostname('current-page.example.com');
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
      shield.initialize();
      // For threat-only, injectBadge with no cached result returns false
      // So we need to pre-cache a non-Safe result first
      const results: LinkShieldResultEntry[] = [
        makeResult({
          url: 'https://example.com',
          riskLevel: 'Medium',
          numericScore: 50,
        }),
      ];
      shield.applyScanResults(results);

      const anchor = createAnchor('https://example.com');
      const result = shield.injectBadge(anchor, 'https://example.com');
      expect(result).toBe(true);
      anchor.remove();
    });
  });

  // ── Threat-Only Rendering ───────────────────────────────────────────────

  describe('threat-only rendering', () => {
    it('should inject a badge for a non-Safe cached result (Medium)', () => {
      const results: LinkShieldResultEntry[] = [
        makeResult({
          url: 'https://suspicious.example.com',
          riskLevel: 'Medium',
          numericScore: 50,
          matchedSignalNames: ['suspicious_path'],
        }),
      ];
      shield.applyScanResults(results);

      const anchor = createAnchor('https://suspicious.example.com');
      const result = shield.injectBadge(anchor, 'https://suspicious.example.com');
      expect(result).toBe(true);

      // The anchor should have a direct child div (the badge host)
      const badgeHost = getBadgeHost(anchor);
      expect(badgeHost).not.toBeNull();
      expect(badgeHost!.style.display).toBe('inline-flex');
    });

    it('should NOT inject a badge for Safe links (zero visual overhead)', () => {
      const results: LinkShieldResultEntry[] = [
        makeResult({
          url: 'https://safe.example.com',
          riskLevel: 'Safe',
        }),
      ];
      shield.applyScanResults(results);

      const anchor = createAnchor('https://safe.example.com');
      const result = shield.injectBadge(anchor, 'https://safe.example.com');
      expect(result).toBe(false); // No badge — no visual noise
      expect(getBadgeHost(anchor)).toBeNull();
    });

    it('should NOT inject a badge for Low risk links (treated as safe)', () => {
      const results: LinkShieldResultEntry[] = [
        makeResult({
          url: 'https://low.example.com',
          riskLevel: 'Low',
          numericScore: 15,
        }),
      ];
      shield.applyScanResults(results);

      const anchor = createAnchor('https://low.example.com');
      const result = shield.injectBadge(anchor, 'https://low.example.com');
      expect(result).toBe(false);
      expect(getBadgeHost(anchor)).toBeNull();
    });

    it('should NOT inject a badge for pending links (no cached result yet)', () => {
      const anchor = createAnchor('https://pending.example.com');
      const result = shield.injectBadge(anchor, 'https://pending.example.com');
      expect(result).toBe(false); // Pending — no badge until scan completes
      expect(getBadgeHost(anchor)).toBeNull();
    });

    it('should inject a badge for High risk cached result', () => {
      const results: LinkShieldResultEntry[] = [
        makeResult({
          url: 'https://danger.example.com',
          riskLevel: 'High',
          numericScore: 85,
          matchedSignalNames: ['brand_impersonation'],
        }),
      ];
      shield.applyScanResults(results);

      const anchor = createAnchor('https://danger.example.com');
      const result = shield.injectBadge(anchor, 'https://danger.example.com');
      expect(result).toBe(true);
      expect(getBadgeHost(anchor)).not.toBeNull();
    });

    it('should inject a badge for Critical risk cached result', () => {
      const results: LinkShieldResultEntry[] = [
        makeResult({
          url: 'https://critical.example.com',
          riskLevel: 'Critical',
          numericScore: 95,
          matchedSignalNames: ['malware'],
        }),
      ];
      shield.applyScanResults(results);

      const anchor = createAnchor('https://critical.example.com');
      const result = shield.injectBadge(anchor, 'https://critical.example.com');
      expect(result).toBe(true);
    });
  });

  // ── Same-Domain Whitelisting ────────────────────────────────────────────

  describe('same-domain whitelisting', () => {
    it('should skip badge injection for same-domain URLs', () => {
      setPageHostname('wikipedia.org');
      const sameDomainShield = new LinkShield();
      sameDomainShield.initialize();

      const results: LinkShieldResultEntry[] = [
        makeResult({
          url: 'https://wikipedia.org/wiki/Main_Page',
          riskLevel: 'High',
          numericScore: 85,
        }),
      ];
      sameDomainShield.applyScanResults(results);

      const anchor = createAnchor('https://wikipedia.org/wiki/Main_Page');
      const result = sameDomainShield.injectBadge(anchor, 'https://wikipedia.org/wiki/Main_Page');
      expect(result).toBe(false); // Same domain — skipped
      expect(getBadgeHost(anchor)).toBeNull();

      sameDomainShield.destroy();
    });

    it('should inject badge for cross-domain URLs even on same-domain pages', () => {
      setPageHostname('wikipedia.org');
      const sameDomainShield = new LinkShield();
      sameDomainShield.initialize();

      const results: LinkShieldResultEntry[] = [
        makeResult({
          url: 'https://evil-phishing.com/login',
          riskLevel: 'High',
          numericScore: 90,
          matchedSignalNames: ['brand_impersonation'],
        }),
      ];
      sameDomainShield.applyScanResults(results);

      const anchor = createAnchor('https://evil-phishing.com/login');
      const result = sameDomainShield.injectBadge(anchor, 'https://evil-phishing.com/login');
      expect(result).toBe(true); // Cross-domain — badge injected
      expect(getBadgeHost(anchor)).not.toBeNull();

      sameDomainShield.destroy();
    });

    it('should handle www subdomain correctly for same-domain check', () => {
      setPageHostname('www.example.com');
      const sdShield = new LinkShield();
      sdShield.initialize();

      const results: LinkShieldResultEntry[] = [
        makeResult({
          url: 'https://www.example.com/page',
          riskLevel: 'Critical',
          numericScore: 95,
        }),
      ];
      sdShield.applyScanResults(results);

      const anchor = createAnchor('https://www.example.com/page');
      const result = sdShield.injectBadge(anchor, 'https://www.example.com/page');
      expect(result).toBe(false); // Same domain — skipped

      sdShield.destroy();
    });

    it('should treat different subdomains as cross-domain', () => {
      setPageHostname('en.wikipedia.org');
      const sdShield = new LinkShield();
      sdShield.initialize();

      const results: LinkShieldResultEntry[] = [
        makeResult({
          url: 'https://fr.wikipedia.org/page',
          riskLevel: 'Medium',
          numericScore: 50,
        }),
      ];
      sdShield.applyScanResults(results);

      const anchor = createAnchor('https://fr.wikipedia.org/page');
      const result = sdShield.injectBadge(anchor, 'https://fr.wikipedia.org/page');
      expect(result).toBe(true); // Different subdomain — allowed

      sdShield.destroy();
    });
  });

  // ── Flow-Aware Positioning ──────────────────────────────────────────────

  describe('flow-aware positioning', () => {
    it('should use inline-flex display on the badge host', () => {
      const results: LinkShieldResultEntry[] = [
        makeResult({
          url: 'https://suspicious.example.com',
          riskLevel: 'Medium',
          numericScore: 55,
        }),
      ];
      shield.applyScanResults(results);

      const anchor = createAnchor('https://suspicious.example.com');
      shield.injectBadge(anchor, 'https://suspicious.example.com');

      const badgeHost = getBadgeHost(anchor);
      expect(badgeHost).not.toBeNull();
      expect(badgeHost!.style.display).toBe('inline-flex');
    });

    it('should NOT set position absolute on the badge host', () => {
      const results: LinkShieldResultEntry[] = [
        makeResult({
          url: 'https://test.example.com',
          riskLevel: 'High',
          numericScore: 85,
        }),
      ];
      shield.applyScanResults(results);

      const anchor = createAnchor('https://test.example.com');
      shield.injectBadge(anchor, 'https://test.example.com');

      const badgeHost = getBadgeHost(anchor);
      expect(badgeHost).not.toBeNull();
      expect(badgeHost!.style.position).not.toBe('absolute');
    });

    it('should NOT change the anchor position to relative', () => {
      const results: LinkShieldResultEntry[] = [
        makeResult({
          url: 'https://flow.example.com',
          riskLevel: 'High',
          numericScore: 80,
        }),
      ];
      shield.applyScanResults(results);

      const anchor = createAnchor('https://flow.example.com');
      anchor.style.position = 'static';
      shield.injectBadge(anchor, 'https://flow.example.com');

      // With flow-aware positioning, the anchor position stays unchanged
      expect(anchor.style.position).toBe('static');
    });
  });

  // ── Lazy Badge Injection via applyScanResults ──────────────────────────

  describe('lazy badge injection via applyScanResults', () => {
    it('should lazily inject a badge when a non-Safe result arrives for a pending URL', () => {
      // 1. No badge for pending URL
      const anchor = createAnchor('https://lazy.example.com');
      const initialResult = shield.injectBadge(anchor, 'https://lazy.example.com');
      expect(initialResult).toBe(false); // Pending — no badge
      expect(getBadgeHost(anchor)).toBeNull();

      // 2. Now apply a non-Safe result — should lazily inject
      const results: LinkShieldResultEntry[] = [
        makeResult({
          url: 'https://lazy.example.com',
          riskLevel: 'High',
          numericScore: 90,
          matchedSignalNames: ['brand_impersonation'],
          normalizedHost: 'lazy.example.com',
        }),
      ];
      shield.applyScanResults(results);

      // The badge should now exist
      expect(getBadgeHost(anchor)).not.toBeNull();
      expect(anchorHasShieldClass(anchor, 'pg-shield-danger')).toBe(true);
    });

    it('should NOT inject a badge when a Safe result arrives for a pending URL', () => {
      const anchor = createAnchor('https://safe-lazy.example.com');
      shield.injectBadge(anchor, 'https://safe-lazy.example.com');
      expect(getBadgeHost(anchor)).toBeNull();

      // Safe result — no badge created
      const results: LinkShieldResultEntry[] = [
        makeResult({
          url: 'https://safe-lazy.example.com',
          riskLevel: 'Safe',
        }),
      ];
      shield.applyScanResults(results);

      expect(getBadgeHost(anchor)).toBeNull(); // Still no badge
    });

    it('should remove existing badge when a Safe result updates a non-Safe URL', () => {
      const results: LinkShieldResultEntry[] = [
        makeResult({
          url: 'https://update.example.com',
          riskLevel: 'High',
          numericScore: 85,
          matchedSignalNames: ['suspicious'],
        }),
      ];
      shield.applyScanResults(results);

      const anchor = createAnchor('https://update.example.com');
      shield.injectBadge(anchor, 'https://update.example.com');
      expect(getBadgeHost(anchor)).not.toBeNull();
      expect(anchorHasShieldClass(anchor, 'pg-shield-danger')).toBe(true);

      // Now update with a Safe result — badge should be removed
      const safeResult: LinkShieldResultEntry[] = [
        makeResult({
          url: 'https://update.example.com',
          riskLevel: 'Safe',
          normalizedHost: 'update.example.com',
        }),
      ];
      shield.applyScanResults(safeResult);

      // Badge should be gone — zero visual noise for safe links
      expect(getBadgeHost(anchor)).toBeNull();
      expect(anchorHasShieldClass(anchor, 'pg-shield-danger')).toBe(false);
    });
  });

  // ── Badge Colours (Risk Mapping) ────────────────────────────────────────

  describe('badge colours via CSS classes', () => {
    it('should add warning CSS class for Medium risk level', () => {
      const results: LinkShieldResultEntry[] = [
        makeResult({
          url: 'https://medium.example.com',
          riskLevel: 'Medium',
          numericScore: 50,
          matchedSignalNames: ['suspicious_path'],
        }),
      ];
      shield.applyScanResults(results);

      const anchor = createAnchor('https://medium.example.com');
      shield.injectBadge(anchor, 'https://medium.example.com');

      expect(anchorHasShieldClass(anchor, 'pg-shield-warning')).toBe(true);
      expect(anchorHasShieldClass(anchor, 'pg-shield-safe')).toBe(false);
      expect(anchorHasShieldClass(anchor, 'pg-shield-danger')).toBe(false);
    });

    it('should add danger CSS class for High risk level', () => {
      const results: LinkShieldResultEntry[] = [
        makeResult({
          url: 'https://phish.example.com',
          riskLevel: 'High',
          numericScore: 85,
          matchedSignalNames: ['brand_impersonation', 'suspicious_domain'],
        }),
      ];
      shield.applyScanResults(results);

      const anchor = createAnchor('https://phish.example.com');
      shield.injectBadge(anchor, 'https://phish.example.com');

      expect(anchorHasShieldClass(anchor, 'pg-shield-danger')).toBe(true);
      expect(anchorHasShieldClass(anchor, 'pg-shield-safe')).toBe(false);
      expect(anchorHasShieldClass(anchor, 'pg-shield-warning')).toBe(false);
    });

    it('should add danger CSS class for Critical risk level', () => {
      const results: LinkShieldResultEntry[] = [
        makeResult({
          url: 'https://critical.example.com',
          riskLevel: 'Critical',
          numericScore: 95,
          matchedSignalNames: ['malware_download', 'brand_impersonation'],
        }),
      ];
      shield.applyScanResults(results);

      const anchor = createAnchor('https://critical.example.com');
      shield.injectBadge(anchor, 'https://critical.example.com');

      expect(anchorHasShieldClass(anchor, 'pg-shield-danger')).toBe(true);
    });

    it('should transition from no badge to final colour via lazy injection', () => {
      const anchor = createAnchor('https://test.example.com');
      // Initially no badge (pending)
      expect(shield.injectBadge(anchor, 'https://test.example.com')).toBe(false);
      expect(getBadgeHost(anchor)).toBeNull();

      // Apply result — should lazily inject and show danger
      const results: LinkShieldResultEntry[] = [
        makeResult({
          url: 'https://test.example.com',
          riskLevel: 'High',
          numericScore: 90,
        }),
      ];
      shield.applyScanResults(results);

      expect(getBadgeHost(anchor)).not.toBeNull();
      expect(anchorHasShieldClass(anchor, 'pg-shield-danger')).toBe(true);
    });
  });

  // ── Apply Scan Results (Batch Update) ──────────────────────────────────

  describe('applyScanResults', () => {
    it('should update multiple badges from a batch scan result', () => {
      const phish = createAnchor('https://phish.example.com');
      const medium = createAnchor('https://medium.example.com');
      const critical = createAnchor('https://critical.example.com');

      // Pre-cache results — applyScanResults will lazily inject badges
      // when it finds matching anchor elements in the DOM.
      const preloadResults: LinkShieldResultEntry[] = [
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
        makeResult({
          url: 'https://critical.example.com',
          riskLevel: 'Critical',
          numericScore: 98,
          matchedSignalNames: ['malware'],
        }),
      ];
      shield.applyScanResults(preloadResults);

      // Lazy injection should have created badges and added CSS classes.
      // No additional injectBadge call is needed.
      expect(anchorHasShieldClass(phish, 'pg-shield-danger')).toBe(true);
      expect(anchorHasShieldClass(medium, 'pg-shield-warning')).toBe(true);
      expect(anchorHasShieldClass(critical, 'pg-shield-danger')).toBe(true);

      // Badge hosts should be present in the DOM under each anchor
      expect(getBadgeHost(phish)).not.toBeNull();
      expect(getBadgeHost(medium)).not.toBeNull();
      expect(getBadgeHost(critical)).not.toBeNull();
    });

    it('should lazily inject badges for non-Safe results without pre-existing badges', () => {
      const phish = createAnchor('https://phish.example.com');
      const medium = createAnchor('https://medium.example.com');

      // No badge for pending URLs
      shield.injectBadge(phish, 'https://phish.example.com');
      shield.injectBadge(medium, 'https://medium.example.com');

      // Now apply scan results — should lazily inject badges
      const results: LinkShieldResultEntry[] = [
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

      expect(getBadgeHost(phish)).not.toBeNull();
      expect(getBadgeHost(medium)).not.toBeNull();
      expect(anchorHasShieldClass(phish, 'pg-shield-danger')).toBe(true);
      expect(anchorHasShieldClass(medium, 'pg-shield-warning')).toBe(true);
    });

    it('should ignore results for URLs without badges', () => {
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

      // Now inject a badge for the same URL — should immediately show danger
      const anchor = createAnchor('https://precached.example.com');
      shield.injectBadge(anchor, 'https://precached.example.com');

      expect(anchorHasShieldClass(anchor, 'pg-shield-danger')).toBe(true);
    });

    it('should NOT expose matched values in CSS classes on the anchor', () => {
      const results: LinkShieldResultEntry[] = [
        makeResult({
          url: 'https://phish.example.com',
          riskLevel: 'High',
          numericScore: 90,
          matchedSignalNames: ['brand_impersonation', 'suspicious_domain'],
        }),
      ];
      shield.applyScanResults(results);

      const anchor = createAnchor('https://phish.example.com');
      shield.injectBadge(anchor, 'https://phish.example.com');

      expect(anchorHasShieldClass(anchor, 'pg-shield-danger')).toBe(true);
      expect(anchor.hasAttribute('data-matched-values')).toBe(false);
      expect(anchor.hasAttribute('data-risk-level')).toBe(false);
    });
  });

  // ── Non-Anchor Elements ──────────────────────────────────────────────────

  describe('non-anchor elements', () => {
    it('should NOT inject a badge for non-anchor elements', () => {
      const results: LinkShieldResultEntry[] = [
        makeResult({
          url: 'https://example.com',
          riskLevel: 'High',
          numericScore: 85,
        }),
      ];
      shield.applyScanResults(results);

      const div = document.createElement('div');
      document.body.appendChild(div);
      const result = shield.injectBadge(div, 'https://example.com');
      expect(result).toBe(false);
      document.body.removeChild(div);
    });
  });

  // ── Destroy / Cleanup ──────────────────────────────────────────────────

  describe('destroy', () => {
    it('should set isDestroyed to true', () => {
      shield.destroy();
      expect(shield.isDestroyed).toBe(true);
    });

    it('should remove badges from the DOM', () => {
      const results: LinkShieldResultEntry[] = [
        makeResult({
          url: 'https://example.com',
          riskLevel: 'High',
          numericScore: 85,
        }),
      ];
      shield.applyScanResults(results);

      const anchor = createAnchor('https://example.com');
      shield.injectBadge(anchor, 'https://example.com');
      expect(getBadgeHost(anchor)).not.toBeNull();

      shield.destroy();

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
      const results: LinkShieldResultEntry[] = [
        makeResult({
          url: 'https://example.com',
          riskLevel: 'High',
          numericScore: 85,
        }),
      ];
      shield.applyScanResults(results);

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

      const anchor = createAnchor(url);
      const result = shield.injectBadge(anchor, url);
      expect(result).toBe(true);

      expect(anchorHasShieldClass(anchor, 'pg-shield-warning')).toBe(true);
    });

    it('should handle anchors that are moved in the DOM', () => {
      const results: LinkShieldResultEntry[] = [
        makeResult({
          url: 'https://example.com',
          riskLevel: 'Medium',
          numericScore: 50,
          matchedSignalNames: ['suspicious'],
        }),
      ];
      shield.applyScanResults(results);

      const anchor = createAnchor('https://example.com');
      shield.injectBadge(anchor, 'https://example.com');

      // Move the anchor to a different position
      const newParent = document.createElement('div');
      document.body.appendChild(newParent);
      newParent.appendChild(anchor);

      // Badge should still exist and be updatable
      const updateResults: LinkShieldResultEntry[] = [
        makeResult({
          url: 'https://example.com',
          riskLevel: 'High',
          numericScore: 90,
        }),
      ];
      shield.applyScanResults(updateResults);

      expect(anchorHasShieldClass(anchor, 'pg-shield-danger')).toBe(true);

      document.body.removeChild(newParent);
    });

    it('should respect maxBadgesPerBatch limit', () => {
      const limitedShield = new LinkShield({ maxBadgesPerBatch: 2 });
      limitedShield.initialize();

      const results: LinkShieldResultEntry[] = [
        makeResult({ url: 'https://example.com/1', riskLevel: 'High', numericScore: 85 }),
        makeResult({ url: 'https://example.com/2', riskLevel: 'High', numericScore: 85 }),
        makeResult({ url: 'https://example.com/3', riskLevel: 'High', numericScore: 85 }),
      ];
      limitedShield.applyScanResults(results);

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
      const results: LinkShieldResultEntry[] = [
        makeResult({
          url: 'https://example.com',
          riskLevel: 'High',
          numericScore: 85,
        }),
      ];
      shield.applyScanResults(results);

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
