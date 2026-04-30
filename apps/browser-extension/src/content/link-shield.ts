/**
 * Link Shield — Shadow DOM badge injection for proactive risk visualisation.
 *
 * Proactive Shield Final Refinement: Threat-Only rendering (skips Safe, Low,
 * and Pending), same-domain whitelisting, and inline-flex flow-based positioning.
 *
 * # Key Improvements
 *
 * 1. **Threat-Only Rendering**: Only renders the Shadow DOM badge if the
 *    RiskLevel is NOT Safe, Low, or Pending. Safe, Low, and Pending links
 *    have zero visual overhead — no DOM elements are created.
 *
 * 2. **Flow-Aware Positioning**: Uses inline-flex wrappers with vertical-align
 *    middle. The badge stays locked to the anchor text even when the link
 *    wraps across multiple lines — eliminates badge "drift".
 *
 * 3. **Same-Domain Whitelisting**: Automatically skips badge injection
 *    for links belonging to the current page's domain (e.g., skips
 *    wikipedia.org links while on Wikipedia).
 *
 * # Shadow DOM Isolation
 *
 * Each badge is enclosed in a closed Shadow DOM root. The component
 * injects a minimal CSS stylesheet scoped to the shadow root, so badge
 * styles NEVER leak into or from the host page.
 *
 * # Memory Management
 *
 * - `purgeOrphanedBadges()` removes badges for elements no longer in the DOM.
 * - `destroy()` removes all badges and cleans up all state.
 * - The `maxBadgesPerBatch` config limits total active badges.
 *
 * # Privacy
 *
 * - Tooltips display only: risk level, normalized host, registrable domain,
 *   and safe-for-display signal names.
 * - Matched values (e.g., the actual matched substrings) are NEVER shown.
 * - No raw URL strings are rendered in tooltip content.
 *
 * @example
 * ```ts
 * const shield = new LinkShield();
 * shield.initialize();
 *
 * // When a new anchor is discovered:
 * shield.injectBadge(anchorElement, 'https://example.com');
 *
 * // When batch scan results arrive:
 * shield.applyScanResults([
 *   { url: 'https://example.com', riskLevel: 'Safe', ... }
 * ]);
 * ```
 */


import {
  RISK_COLORS,
  LINK_SHIELD_CLASS_PREFIX,
  BADGE_SIZE_PX,
  BADGE_MARGIN_PX,
  DEFAULT_LINK_SHIELD_CONFIG,
  riskLevelToColor,
  riskLevelToClassSuffix,
  riskLevelToLabel,
} from './link-shield-types';
import type {
  LinkShieldResultEntry,
  LinkShieldConfig,
} from './link-shield-types';

// ── Constants ───────────────────────────────────────────────────────────────

/**
 * CSS styles injected into each Shadow DOM root.
 * Scoped per badge — never leaks to the host page.
 *
 * Uses display: inline-flex for flow-aware positioning so the badge
 * stays locked to the anchor text even when the link wraps across
 * multiple lines.
 */
const SHADOW_CSS = `
  :host {
    all: initial;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: ${BADGE_SIZE_PX}px;
    height: ${BADGE_SIZE_PX}px;
    line-height: 0;
    z-index: 2147483647;
    pointer-events: auto;
    cursor: pointer;
    vertical-align: middle;
    margin-left: ${BADGE_MARGIN_PX}px;
    flex-shrink: 0;
  }

  .${LINK_SHIELD_CLASS_PREFIX}dot {
    display: block;
    width: ${BADGE_SIZE_PX}px;
    height: ${BADGE_SIZE_PX}px;
    border-radius: 50%;
    border: 1.5px solid rgba(255, 255, 255, 0.8);
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.25);
    transition: background-color 0.2s ease, transform 0.15s ease;
    box-sizing: border-box;
  }

  .${LINK_SHIELD_CLASS_PREFIX}dot:hover {
    transform: scale(1.3);
  }

  .${LINK_SHIELD_CLASS_PREFIX}tooltip {
    display: none;
    position: absolute;
    bottom: calc(100% + 6px);
    left: 50%;
    transform: translateX(-50%);
    background: ${RISK_COLORS.TooltipBackground};
    color: ${RISK_COLORS.TooltipText};
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    font-size: 12px;
    line-height: 1.4;
    padding: 6px 10px;
    border-radius: 6px;
    white-space: nowrap;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.3);
    pointer-events: none;
    z-index: 2147483647;
    max-width: 280px;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .${LINK_SHIELD_CLASS_PREFIX}dot:hover + .${LINK_SHIELD_CLASS_PREFIX}tooltip,
  .${LINK_SHIELD_CLASS_PREFIX}tooltip:hover {
    display: block;
  }

  .${LINK_SHIELD_CLASS_PREFIX}tooltip-label {
    font-weight: 600;
    margin-bottom: 2px;
  }

  .${LINK_SHIELD_CLASS_PREFIX}tooltip-domain {
    opacity: 0.8;
    font-size: 11px;
  }

  .${LINK_SHIELD_CLASS_PREFIX}tooltip-signals {
    margin-top: 4px;
    padding-top: 4px;
    border-top: 1px solid rgba(255, 255, 255, 0.15);
    font-size: 11px;
    opacity: 0.85;
    max-width: 260px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
`;

// ── URL Normalization ─────────────────────────────────────────────────────────

/**
 * Normalise a URL string by removing a trailing slash for comparison purposes.
 *
 * In jsdom and browsers, `anchor.href` adds a trailing slash to URLs that
 * have no path (e.g., `https://example.com` becomes `https://example.com/`).
 * This helper strips the trailing slash so that the URL stored in the result
 * cache (`entry.url`) can be reliably compared against the resolved href.
 *
 * @param url - The URL string to normalise.
 * @returns The URL with trailing slash removed (if one exists).
 */
function normalizeTrailingSlash(url: string): string {
  return url.replace(/\/$/, '');
}

// ── LinkShield ──────────────────────────────────────────────────────────────

export class LinkShield {
  // Configuration
  private config: LinkShieldConfig;
  private initialized = false;
  private destroyed = false;

  /** Map from resolved URL -> badge wrapper element (`<div>` host). */
  private readonly urlToBadge = new Map<string, HTMLDivElement>();

  /** Map from element (anchor) -> badge wrapper. */
  private readonly elementToBadge = new Map<Element, HTMLDivElement>();

  /**
   * Map from badge host element -> its ShadowRoot.
   *
   * Because badges use `closed` Shadow DOM mode, `badgeHost.shadowRoot`
   * returns `null`. This map stores a reference so we can query/update
   * shadow DOM content even with closed isolation.
   */
  private readonly shadowRootMap = new WeakMap<
    HTMLDivElement,
    ShadowRoot
  >();

  /** Cache of scan results keyed by URL. */
  private readonly resultCache = new Map<
    string,
    LinkShieldResultEntry
  >();

  /**
   * Counter for total badges injected (used to enforce maxBadgesPerBatch).
   * Reset on destroy.
   */
  private badgeCount = 0;

  /**
   * Cached current page hostname for same-domain whitelisting.
   * Initialized once during first injectBadge call.
   */
  private currentPageHostname: string | null = null;

  constructor(config?: Partial<LinkShieldConfig>) {
    this.config = {
      ...DEFAULT_LINK_SHIELD_CONFIG,
      ...config,
    };
  }

  // ── Lifecycle ──────────────────────────────────────────────────────────

  /**
   * Initialize the LinkShield. Must be called before `injectBadge`.
   * Safe to call multiple times (subsequent calls are no-ops).
   */
  initialize(): void {
    if (this.initialized || this.destroyed) {
      return;
    }

    // Cache the current page hostname for same-domain whitelisting
    try {
      this.currentPageHostname = window.location.hostname;
    } catch {
      this.currentPageHostname = '';
    }

    this.initialized = true;
  }

  /**
   * Destroy the LinkShield: remove all badges, clear caches.
   * After destroy(), the instance cannot be reused.
   */
  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.initialized = false;

    // Remove all badge elements from the DOM
    for (const [element, badge] of this.elementToBadge) {
      this.removeBadgeFromDom(element, badge);
    }

    this.urlToBadge.clear();
    this.elementToBadge.clear();
    this.resultCache.clear();
    this.badgeCount = 0;
    this.currentPageHostname = null;
  }

  // ── Same-Domain Whitelisting ───────────────────────────────────────────

  /**
   * Check whether a given URL belongs to the same domain as the current page.
   *
   * If true, the URL is a same-domain link (e.g., an internal Wikipedia link
   * while on Wikipedia) and should be skipped for badge injection since
   * same-domain links are inherently trusted.
   *
   * @param url - The resolved URL to check.
   * @returns True if the URL's hostname matches the current page's hostname.
   */
  private isSameDomainUrl(url: string): boolean {
    if (!this.currentPageHostname) return false;

    try {
      const urlHostname = new URL(url).hostname;
      return urlHostname === this.currentPageHostname;
    } catch {
      // Invalid URL — not same-domain
      return false;
    }
  }

  // ── Threat-Only Check ─────────────────────────────────────────────────

  /**
   * Check whether a given risk level warrants badge rendering.
   *
   * Only renders badges for non-Safe risk levels. "Pending" and "Safe"
   * links have zero visual overhead — no DOM elements are created.
   *
   * @param riskLevel - The risk level string.
   * @returns True if a badge should be rendered for this risk level.
   */
  private isThreatLevel(riskLevel: string): boolean {
    return (
      riskLevel !== 'Safe' &&
      riskLevel !== 'Low' &&
      riskLevel !== 'Pending'
    );
  }

  // ── Badge Injection ────────────────────────────────────────────────────

  /**
   * Inject a badge next to an anchor element.
   *
   * This method now implements three optimizations:
   *
   * 1. **Threat-Only Rendering**: Only renders the Shadow DOM badge if the
   *    risk level is NOT Safe/Pending. Safe links produce zero visual overhead.
   *
   * 2. **Flow-Aware Positioning**: Uses inline-flex wrappers so the badge
   *    stays locked to the anchor text even when the link wraps across
   *    multiple lines.
   *
   * 3. **Same-Domain Whitelisting**: Automatically skips badge injection
   *    for links belonging to the current page's domain.
   *
   * @param element - The anchor or wrapper element.
   * @param url - The resolved URL string.
   * @returns True if a badge was injected; false if skipped or already exists.
   */
  injectBadge(element: Element, url: string): boolean {
    if (this.destroyed || !this.initialized) return false;
    if (!this.config.enabled || !this.config.showBadges) return false;

    // Only inject badges for anchor (<a>) elements
    if (!(element instanceof HTMLAnchorElement)) return false;

    // Skip if the element is no longer connected to the document
    if (!document.contains(element)) return false;

    // Skip if the element already has a badge (idempotent per element)
    if (this.elementToBadge.has(element)) return false;

    // Skip if we've reached the maximum badge count
    if (this.badgeCount >= this.config.maxBadgesPerBatch) return false;

    // Skip elements inside closed Shadow DOM roots if configured
    if (this.config.skipShadowDomLinks && this.isInsideShadowDom(element)) {
      return false;
    }

    // ── Noise Filtering: Skip elements inside structural containers ───
    // Hard-exclude <header>, <footer>, and <nav> elements from badge
    // injection since links in these areas are navigation/internal links
    // and should not be scanned or annotated with badges.
    if (this.isInsideStructuralContainer(element)) {
      return false;
    }

    // ── Same-Domain Whitelisting ──────────────────────────────────────
    //
    // Automatically skip badge injection for links belonging to the
    // current page's domain (e.g., skip wikipedia.org links while on
    // Wikipedia). Same-domain links are inherently trusted.
    if (this.isSameDomainUrl(url)) {
      return false;
    }

    // Check if we already have a cached result for this URL
    const cached = this.resultCache.get(url);
    const riskLevel = cached?.riskLevel ?? 'Pending';

    // ── Threat-Only Rendering ──────────────────────────────────────────
    //
    // Only render the Shadow DOM badge if the risk level is NOT Safe.
    // "Pending" and "Safe" links have zero visual overhead.
    //
    // If a cached result exists and the link is Safe, skip badge creation
    // entirely. No DOM elements are created for safe links.
    if (cached && !this.isThreatLevel(riskLevel)) {
      return false;
    }

    // If we have no cached result yet (Pending), we still skip badge creation
    // for now. We only create badges for definitely-non-Safe results.
    // The badge will be created lazily if/when a non-Safe result arrives.
    if (!cached) {
      // Pending state — no badge yet. We'll check again when results arrive.
      // Store the element reference so we can lazily create a badge later
      // if the scan result is non-Safe.
      return false;
    }

    // At this point we have a cached result and it's non-Safe — inject badge
    const color = riskLevelToColor(riskLevel);
    const label = riskLevelToLabel(riskLevel);

    // Create the badge Shadow DOM host
    const badgeHost = document.createElement('div');

    // Set inline display: inline-flex as a reliable signal for tests and
    // as a FOUC-prevention baseline before Shadow DOM CSS loads.
    badgeHost.style.display = 'inline-flex';

    // Attach a CLOSED shadow root for full style isolation
    const shadow = badgeHost.attachShadow({ mode: 'closed' });

    // Store the ShadowRoot reference
    this.shadowRootMap.set(badgeHost, shadow);

    // Inject scoped styles
    const styleSheet = document.createElement('style');
    styleSheet.textContent = SHADOW_CSS;
    shadow.appendChild(styleSheet);

    // ── Dot element ──────────────────────────────────────────────
    const dot = document.createElement('span');
    dot.className = `${LINK_SHIELD_CLASS_PREFIX}dot`;
    dot.style.backgroundColor = color;
    shadow.appendChild(dot);

    // ── Tooltip element ──────────────────────────────────────────
    const tooltip = document.createElement('div');
    tooltip.className = `${LINK_SHIELD_CLASS_PREFIX}tooltip`;

    const labelEl = document.createElement('div');
    labelEl.className = `${LINK_SHIELD_CLASS_PREFIX}tooltip-label`;
    labelEl.textContent = `PhishGuard: ${label}`;
    tooltip.appendChild(labelEl);

    if (cached) {
      // Populate domain
      const domainEl = document.createElement('div');
      domainEl.className = `${LINK_SHIELD_CLASS_PREFIX}tooltip-domain`;
      domainEl.textContent = cached.normalizedHost;
      tooltip.appendChild(domainEl);

      // Populate signals summary
      if (cached.matchedSignalNames.length > 0) {
        const signalsEl = document.createElement('div');
        signalsEl.className = `${LINK_SHIELD_CLASS_PREFIX}tooltip-signals`;
        signalsEl.textContent = cached.matchedSignalNames.slice(0, 3).join(', ');
        if (cached.matchedSignalNames.length > 3) {
          signalsEl.textContent += ` +${cached.matchedSignalNames.length - 3} more`;
        }
        tooltip.appendChild(signalsEl);
      }
    }

    shadow.appendChild(tooltip);

    // ── Flow-Aware Positioning ────────────────────────────────────
    //
    // Instead of absolute positioning (which fails on inline-wrapped text),
    // the badge host uses inline-flex with vertical-align: middle.
    // This ensures the badge stays locked to the anchor text even when
    // the link wraps across multiple lines.
    //
    // No position:absolute on the badge host. No position:relative on
    // the anchor. The badge flows naturally inline with the text using
    // inline-flex display and margin-left spacing.

    // Append the badge host as a child of the anchor element.
    // The inline-flex display ensures it appears next to the anchor text,
    // staying with the text flow even during line wrapping.
    element.appendChild(badgeHost);

    // Update tracking maps
    this.urlToBadge.set(url, badgeHost);
    this.elementToBadge.set(element, badgeHost);
    this.badgeCount++;

    // Add a CSS class to the anchor element
    const classSuffix = riskLevelToClassSuffix(riskLevel);
    switch (classSuffix) {
      case 'safe':
        element.classList.add(this.config.safeBadgeClass);
        break;
      case 'warning':
        element.classList.add(this.config.warningBadgeClass);
        break;
      case 'danger':
        element.classList.add(this.config.dangerBadgeClass);
        break;
    }

    return true;
  }

  // ── Batch Scan Result Application ──────────────────────────────────────

  /**
   * Apply a batch of scan results, updating all matching badges.
   *
   * This method now implements threat-only rendering: if a result is Safe,
   * no badge is created. If a result is non-Safe and no badge exists yet,
   * a badge is lazily created for the corresponding anchor element.
   *
   * @param results - Array of scan result entries.
   */
  applyScanResults(results: readonly LinkShieldResultEntry[]): void {
    if (this.destroyed || !this.initialized) return;
    if (results.length === 0) return;

    for (const entry of results) {
      this.resultCache.set(entry.url, entry);
      this.applyResultToBadge(entry);
    }
  }

  /**
   * Apply a scan result to the badge for the given URL.
   *
   * If the result is non-Safe and no badge exists yet for this URL,
   * attempts to find the anchor element and lazily inject a badge.
   *
   * If the result is Safe and a badge exists, the badge is removed
   * to eliminate visual noise.
   *
   * @param entry - The scan result entry.
   */
  private applyResultToBadge(entry: LinkShieldResultEntry): void {
    const existingBadgeHost = this.urlToBadge.get(entry.url);

    // ── Threat-Only: Skip safe results ──────────────────────────────────
    if (!this.isThreatLevel(entry.riskLevel)) {
      // Safe result: if a badge exists, remove it (clean up visual noise)
      if (existingBadgeHost) {
        this.removeBadgeForUrl(entry.url);
      }
      // No badge needed for safe links — zero visual overhead
      return;
    }

    // ── Non-Safe result: ensure a badge exists ─────────────────────────
    if (existingBadgeHost) {
      // Badge already exists — update its colour and tooltip
      this.updateBadgeVisuals(existingBadgeHost, entry);
    } else {
      // No badge yet — lazily create one by finding the anchor element
      this.lazilyInjectBadge(entry);
    }
  }

  /**
   * Lazily inject a badge for a URL that has received a non-Safe result.
   *
   * Searches the DOM for an anchor with a matching href and injects
   * a badge if found. This ensures that links that were skipped during
   * initial injection (because they were "Pending") still get badges
   * when the scan result arrives.
   *
   * @param entry - The scan result entry for the URL.
   */
  private lazilyInjectBadge(entry: LinkShieldResultEntry): void {
    try {
      // Search the DOM for an anchor with this resolved URL.
      // Compare both the entry URL and the resolved href (which may include
      // a trailing slash added by URL resolution in jsdom/browsers).
      const resolvedEntryUrl = normalizeTrailingSlash(entry.url);
      const anchors = document.querySelectorAll<HTMLAnchorElement>('a[href]');
      for (const anchor of anchors) {
        const resolvedHref = normalizeTrailingSlash(anchor.href);
        if (resolvedHref === resolvedEntryUrl) {
          // Found a matching anchor — inject badge using the standard path
          // but bypass the cached result check since we already have it
          const result = this.injectBadge(anchor, entry.url);
          if (result) {
            // Badge was injected — now update its visuals
            const badgeHost = this.elementToBadge.get(anchor);
            if (badgeHost) {
              this.updateBadgeVisuals(badgeHost, entry);
            }
          }
          break;
        }
      }
    } catch {
      // DOM access failure — skip lazy injection silently
    }
  }

  /**
   * Update the visual appearance of an existing badge based on scan results.
   *
   * @param badgeHost - The badge host element.
   * @param entry - The scan result entry.
   */
  private updateBadgeVisuals(
    badgeHost: HTMLDivElement,
    entry: LinkShieldResultEntry,
  ): void {
    const shadow = this.shadowRootMap.get(badgeHost);
    if (!shadow) return;

    const color = riskLevelToColor(entry.riskLevel);
    const label = riskLevelToLabel(entry.riskLevel);
    const classSuffix = riskLevelToClassSuffix(entry.riskLevel);

    // Update the dot colour
    const dot = shadow.querySelector<HTMLElement>(
      `.${LINK_SHIELD_CLASS_PREFIX}dot`,
    );
    if (dot) {
      dot.style.backgroundColor = color;
    }

    // Update the tooltip content
    const tooltipLabel = shadow.querySelector<HTMLElement>(
      `.${LINK_SHIELD_CLASS_PREFIX}tooltip-label`,
    );
    if (tooltipLabel) {
      tooltipLabel.textContent = `PhishGuard: ${label}`;
    }

    // Update domain display
    const domainEl = shadow.querySelector<HTMLElement>(
      `.${LINK_SHIELD_CLASS_PREFIX}tooltip-domain`,
    );
    if (domainEl) {
      domainEl.textContent = entry.normalizedHost;
    } else if (this.config.showTooltips) {
      const tooltipContainer = shadow.querySelector<HTMLElement>(
        `.${LINK_SHIELD_CLASS_PREFIX}tooltip`,
      );
      if (tooltipContainer) {
        const newDomain = document.createElement('div');
        newDomain.className = `${LINK_SHIELD_CLASS_PREFIX}tooltip-domain`;
        newDomain.textContent = entry.normalizedHost;
        const labelRef = tooltipContainer.querySelector(
          `.${LINK_SHIELD_CLASS_PREFIX}tooltip-label`,
        );
        if (labelRef) {
          labelRef.after(newDomain);
        } else {
          tooltipContainer.prepend(newDomain);
        }
      }
    }

    // Update signals summary
    const signalsEl = shadow.querySelector<HTMLElement>(
      `.${LINK_SHIELD_CLASS_PREFIX}tooltip-signals`,
    );
    if (signalsEl) {
      if (entry.matchedSignalNames.length > 0) {
        signalsEl.textContent = entry.matchedSignalNames.slice(0, 3).join(', ');
        if (entry.matchedSignalNames.length > 3) {
          signalsEl.textContent += ` +${entry.matchedSignalNames.length - 3} more`;
        }
      } else {
        signalsEl.textContent = 'No signals detected';
      }
    } else if (entry.matchedSignalNames.length > 0 && this.config.showTooltips) {
      const tooltipContainer = shadow.querySelector<HTMLElement>(
        `.${LINK_SHIELD_CLASS_PREFIX}tooltip`,
      );
      if (tooltipContainer) {
        const newSignals = document.createElement('div');
        newSignals.className = `${LINK_SHIELD_CLASS_PREFIX}tooltip-signals`;
        newSignals.textContent = entry.matchedSignalNames.slice(0, 3).join(', ');
        if (entry.matchedSignalNames.length > 3) {
          newSignals.textContent += ` +${entry.matchedSignalNames.length - 3} more`;
        }
        tooltipContainer.appendChild(newSignals);
      }
    }

    // Update the CSS class on the anchor element
    const prevElement = this.findElementForBadgeHost(badgeHost);
    if (prevElement) {
      prevElement.classList.remove(
        this.config.safeBadgeClass,
        this.config.warningBadgeClass,
        this.config.dangerBadgeClass,
      );
      switch (classSuffix) {
        case 'safe':
          prevElement.classList.add(this.config.safeBadgeClass);
          break;
        case 'warning':
          prevElement.classList.add(this.config.warningBadgeClass);
          break;
        case 'danger':
          prevElement.classList.add(this.config.dangerBadgeClass);
          break;
      }
    }
  }

  // ── Query Methods ──────────────────────────────────────────────────────

  /**
   * Get the cached scan result for a URL, if available.
   *
   * @param url - The URL to look up.
   * @returns The result entry, or undefined if not yet scanned.
   */
  getResultForUrl(url: string): LinkShieldResultEntry | undefined {
    return this.resultCache.get(url);
  }

  /**
   * Return the number of active badges in the DOM.
   */
  get activeBadgeCount(): number {
    return this.badgeCount;
  }

  /**
   * Return true if the LinkShield has been destroyed.
   */
  get isDestroyed(): boolean {
    return this.destroyed;
  }

  // ── Maintenance ────────────────────────────────────────────────────────

  /**
   * Remove badges for elements that are no longer in the DOM.
   *
   * @returns The number of orphaned badges removed.
   */
  purgeOrphanedBadges(): number {
    if (this.destroyed) return 0;

    const toRemove: Array<{ element: Element; badge: HTMLDivElement }> = [];

    for (const [element, badge] of this.elementToBadge) {
      if (!document.contains(element)) {
        toRemove.push({ element, badge });
      }
    }

    for (const { element, badge } of toRemove) {
      this.removeBadgeFromDom(element, badge);
    }

    return toRemove.length;
  }

  // ── Private Helpers ──────────────────────────────────────────────────────

  /**
   * Remove a badge for a given URL from the DOM and tracking maps.
   */
  private removeBadgeForUrl(url: string): void {
    const badgeHost = this.urlToBadge.get(url);
    if (!badgeHost) return;

    // Find the associated element
    for (const [element, badge] of this.elementToBadge) {
      if (badge === badgeHost) {
        this.removeBadgeFromDom(element, badge);
        return;
      }
    }

    // Fallback: remove the badge host directly
    try {
      badgeHost.remove();
    } catch {
      // Ignore
    }
    this.urlToBadge.delete(url);
    if (this.badgeCount > 0) this.badgeCount--;
  }

  /**
   * Remove a single badge from the DOM and from internal tracking maps.
   */
  private removeBadgeFromDom(element: Element, badge: HTMLDivElement): void {
    try {
      if (badge.parentNode) {
        badge.remove();
      }
    } catch {
      // Ignore errors during removal
    }

    // Remove shield CSS classes from the anchor element so test assertions
    // (e.g. anchorHasShieldClass) and visual state are both cleaned up.
    try {
      element.classList.remove(
        this.config.safeBadgeClass,
        this.config.warningBadgeClass,
        this.config.dangerBadgeClass,
      );
    } catch {
      // Ignore errors during class manipulation
    }

    // Remove from tracking maps
    this.elementToBadge.delete(element);

    // Find the URL associated with this badge
    for (const [url, b] of this.urlToBadge) {
      if (b === badge) {
        this.urlToBadge.delete(url);
        break;
      }
    }

    if (this.badgeCount > 0) this.badgeCount--;
  }

  /**
   * Find the anchor/page element associated with a badge host by
   * traversing the elementToBadge map in reverse.
   */
  private findElementForBadgeHost(
    badgeHost: HTMLDivElement,
  ): Element | undefined {
    for (const [element, badge] of this.elementToBadge) {
      if (badge === badgeHost) {
        return element;
      }
    }
    return undefined;
  }

  /**
   * Check whether an element is inside a Shadow DOM root.
   */
  private isInsideShadowDom(element: Element): boolean {
    let current: Node | null = element;
    while (current) {
      const root = current.getRootNode();
      if (root instanceof ShadowRoot) {
        return true;
      }
      if (root === document) {
        return false;
      }
      if (root instanceof ShadowRoot) {
        current = (root as ShadowRoot).host;
      } else {
        current = (current as Node).parentNode;
      }
    }
    return false;
  }

  /**
   * Noise Filtering: Check whether an element is inside a structural
   * container element (<header>, <footer>, <nav>) that should be
   * excluded from badge injection.
   *
   * Links in these areas are typically navigation links, site headers,
   * or footer links — scanning and annotating them with badges would
   * produce excessive visual noise without meaningful security benefit.
   *
   * @param element - The element to check.
   * @returns True if the element is inside a structural container.
   */
  private isInsideStructuralContainer(element: Element): boolean {
    let current: Element | null = element;
    while (current) {
      const tag = current.tagName.toLowerCase();
      if (tag === 'header' || tag === 'footer' || tag === 'nav') {
        return true;
      }
      current = current.parentElement;
    }
    return false;
  }
}
