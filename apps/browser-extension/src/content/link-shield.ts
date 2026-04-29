/**
 * Link Shield — Shadow DOM badge injection for proactive risk visualisation.
 *
 * S11-T3: Implement "Link Shield" Visual Badges
 *
 * Injects mini safety badges (Green/Red/Yellow coloured dots) next to
 * anchor elements in the page, using Shadow DOM to isolate styles and
 * prevent layout shifts. On hover, a tooltip shows the risk signals.
 *
 * # How It Works
 *
 * 1. The content script calls `injectBadge(element, url)` for each anchor
 *    element discovered by the ProactiveObserver.
 * 2. `injectBadge` creates a Shadow DOM container positioned absolutely
 *    next to the anchor element — no layout shift occurs.
 * 3. The badge starts in a "pending" state (gray dot) until a scan result
 *    arrives for that URL.
 * 4. When `applyScanResults(results)` is called (typically from the batch
 *    scan completion), all pending badges that match a result entry are
 *    updated to their final colour (green/yellow/red).
 * 5. On hover, a tooltip shows the risk label and matched signal names.
 *
 * # Shadow DOM Isolation
 *
 * Each badge is enclosed in a closed Shadow DOM root. The component
 * injects a minimal CSS stylesheet scoped to the shadow root, so badge
 * styles NEVER leak into or from the host page. This is critical for
 * preventing page-author CSS from breaking the badge rendering.
 *
 * # Layout Shift Prevention
 *
 * Badges are injected as absolutely-positioned elements inside a wrapper
 * span that is also absolutely positioned. The anchor element's layout
 * is never affected — its dimensions, margins, and padding remain
 * unchanged. The badge overlays on top of the anchor content.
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
 */
const SHADOW_CSS = `
  :host {
    all: initial;
    display: inline-block;
    position: absolute;
    width: ${BADGE_SIZE_PX}px;
    height: ${BADGE_SIZE_PX}px;
    line-height: 0;
    z-index: 2147483647;
    pointer-events: auto;
    cursor: pointer;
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
  }

  // ── Badge Injection ────────────────────────────────────────────────────

  /**
   * Inject a pending badge next to an anchor element.
   *
   * The badge starts as a gray dot (pending state). Once scan results are
   * applied via `applyScanResults`, the dot changes to its final colour.
   *
   * This method is designed to be called from the ProactiveObserver callback
   * as new anchor elements are discovered. It handles deduplication: if a
   * badge already exists for this URL (on the same element), it is a no-op.
   * If a badge exists for this URL on a *different* element, a new badge is
   * still injected so the user sees badges on all matching links.
   *
   * @param element - The anchor or wrapper element.
   * @param url - The resolved URL string.
   * @returns True if a badge was injected; false if skipped or already exists.
   */
  injectBadge(element: Element, url: string): boolean {
    if (this.destroyed || !this.initialized) return false;
    if (!this.config.enabled || !this.config.showBadges) return false;

    // Only inject badges for anchor (<a>) elements — other elements
    // (e.g., <div>, <span>) are not navigable links and should not
    // receive visual badges.
    if (!(element instanceof HTMLAnchorElement)) return false;

    // Skip if the element is no longer connected to the document.
    // Badges should only be injected for elements actively rendered
    // in the page DOM.
    if (!document.contains(element)) return false;

    // Skip if the element already has a badge (idempotent per element)
    if (this.elementToBadge.has(element)) return false;

    // Skip if we've reached the maximum badge count
    if (this.badgeCount >= this.config.maxBadgesPerBatch) return false;

    // Skip elements inside closed Shadow DOM roots if configured
    if (this.config.skipShadowDomLinks && this.isInsideShadowDom(element)) {
      return false;
    }


    // Check if we already have a cached result for this URL
    const cached = this.resultCache.get(url);
    const riskLevel = cached?.riskLevel ?? 'Pending';
    const color = riskLevelToColor(riskLevel);
    const label = riskLevelToLabel(riskLevel);

    // Create the badge Shadow DOM host
    const badgeHost = document.createElement('div');

    // Attach a CLOSED shadow root for full style isolation
    const shadow = badgeHost.attachShadow({ mode: 'closed' });

    // Store the ShadowRoot reference so we can query/update it later
    // even with closed isolation mode (badgeHost.shadowRoot returns null)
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

    // ── Position the badge absolutely relative to the anchor ────
    // Add style to make the host sit at the top-right of the element
    badgeHost.style.position = 'absolute';
    badgeHost.style.top = `${-BADGE_MARGIN_PX - BADGE_SIZE_PX}px`;
    badgeHost.style.right = `${-BADGE_MARGIN_PX}px`;

    // Ensure the element's CSS position allows us to anchor absolutely
    const computedPosition = window.getComputedStyle(element).position;
    if (
      computedPosition === 'static' ||
      computedPosition === '' ||
      computedPosition === 'sticky'
    ) {
      (element as HTMLElement).style.position = 'relative';
    }

    // Append the badge host to the anchor element
    element.appendChild(badgeHost);

    // Update tracking maps
    this.urlToBadge.set(url, badgeHost);
    this.elementToBadge.set(element, badgeHost);
    this.badgeCount++;

    // Add a CSS class to the anchor element so page authors can style
    // safe/warning/danger links if desired.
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
   * Apply a batch of scan results, updating all matching badges from
   * pending (gray) to their final colour.
   *
   * Call this when the background service worker returns batch scan results
   * for URLs discovered by the ProactiveObserver.
   *
   * @param results - Array of scan result entries.
   */
  applyScanResults(results: readonly LinkShieldResultEntry[]): void {
    if (this.destroyed || !this.initialized) return;
    if (results.length === 0) return;

    for (const entry of results) {
      this.resultCache.set(entry.url, entry);
      this.updateBadgeForUrl(entry);
    }
  }

  /**
   * Update the badge for a single URL based on a new scan result.
   *
   * @param entry - The scan result entry.
   */
  private updateBadgeForUrl(entry: LinkShieldResultEntry): void {
    const badgeHost = this.urlToBadge.get(entry.url);
    if (!badgeHost) return;

    // Use the stored ShadowRoot reference since badges use closed mode
    // (badgeHost.shadowRoot returns null in closed mode)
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
      // Domain element missing — only create if tooltips enabled
      const tooltipContainer = shadow.querySelector<HTMLElement>(
        `.${LINK_SHIELD_CLASS_PREFIX}tooltip`,
      );
      if (tooltipContainer) {
        const newDomain = document.createElement('div');
        newDomain.className = `${LINK_SHIELD_CLASS_PREFIX}tooltip-domain`;
        newDomain.textContent = entry.normalizedHost;
        // Insert after the label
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
      // Signals element missing — only inject if tooltips enabled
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
    // Remove previous shield classes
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
   * Call this periodically (e.g., via MutationObserver) to prevent
   * badge elements from accumulating when links are removed by the page.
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
   * Remove a single badge from the DOM and from internal tracking maps.
   */
  private removeBadgeFromDom(element: Element, badge: HTMLDivElement): void {
    try {
      if (badge.parentNode) {
        badge.remove();
      }
    } catch {
      // Ignore errors during removal (element may already be detached)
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
   * Returns true if any ancestor (up to the document root) is a shadow root host.
   */
  private isInsideShadowDom(element: Element): boolean {
    let current: Node | null = element;
    while (current) {
      const root = current.getRootNode();
      if (root instanceof ShadowRoot) {
        return true;
      }
      // If we've reached the document, stop
      if (root === document) {
        return false;
      }
      // Move to the shadow host if inside a shadow root, or the parent node
      if (root instanceof ShadowRoot) {
        current = (root as ShadowRoot).host;
      } else {
        current = (current as Node).parentNode;
      }
    }
    return false;
  }
}
