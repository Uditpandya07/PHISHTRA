/**
 * Link Shield — Types and configuration for visual risk badges.
 *
 * S11-T3: Implement "Link Shield" Visual Badges
 *
 * Defines the data model for risk-colored badges injected into page DOM
 * via Shadow DOM, enabling proactive visual warnings for links BEFORE
 * the user interacts with them.
 *
 * # Privacy
 *
 * - Badges display only already-validated risk levels and signal summaries.
 * - No raw URL strings are exposed in tooltip content beyond the
 *   normalized hostname (already validated by the scanner).
 * - Matched values from signals are NEVER rendered in tooltips.
 *
 * # Color Mapping
 *
 * | Risk Level  | Color  | Hex       | Meaning             |
 * |-------------|--------|-----------|---------------------|
 * | Safe        | Green  | #22c55e   | Trusted link        |
 * | Low         | Green  | #22c55e   | Trusted link        |
 * | Medium      | Yellow | #eab308   | Suspicious link     |
 * | High        | Red    | #ef4444   | Dangerous link      |
 * | Critical    | Red    | #dc2626   | Blocked link        |
 * | Unknown     | Gray   | #9ca3af   | Scan pending/error  |
 */

// ── Risk Colors ──────────────────────────────────────────────────────────────

/**
 * Risk color tokens matching the risk levels.
 * These hex values are used for badge backgrounds, borders, and tooltip accents.
 */
export const RISK_COLORS = {
  Safe: '#22c55e' as const,
  Low: '#22c55e' as const,
  Medium: '#eab308' as const,
  High: '#f97316' as const, // Changed to Orange (#f97316)
  Critical: '#dc2626' as const,
  /** Fallback color when scan is pending or an error occurred. */
  Pending: '#9ca3af' as const,
  /** Background tint for the tooltip backdrop. */
  TooltipBackground: '#1f2937' as const,
  /** Text color for tooltip content. */
  TooltipText: '#f9fafb' as const,
} as const;

/**
 * CSS class name prefix for all Link Shield elements.
 * Used to namespace injected elements and avoid collisions with page styles.
 */
export const LINK_SHIELD_CLASS_PREFIX = 'pg-shield-' as const;

// ── Badge Size ──────────────────────────────────────────────────────────────

/**
 * Badge dimensions in pixels.
 */
export const BADGE_SIZE_PX = 18;
export const BADGE_MARGIN_PX = 6;

// ── Types ───────────────────────────────────────────────────────────────────

/**
 * A mapping from a URL (canonical/normalized) to its scan result,
 * used by LinkShield to colour badges after batch scanning completes.
 */
export interface LinkShieldResultEntry {
  /** The normalized URL string (as returned by the scanner). */
  readonly url: string;
  /** The risk level string ("Safe", "Low", "Medium", "High", "Critical"). */
  readonly riskLevel: string;
  /** Numeric risk score (0.0-1.0). */
  readonly numericScore: number;
  /** Human-readable explanation summary (safe for display). */
  readonly explanation: string;
  /** Safe-for-display signal names that contributed to the decision. */
  readonly matchedSignalNames: readonly string[];
  /** The normalized hostname (for tooltip display). */
  readonly normalizedHost: string;
  /** The registrable domain (for tooltip display). */
  readonly registrableDomain: string | null;
}

/**
 * Describes a pending badge — a DOM element (anchor) that has been
 * discovered and queued for scan result delivery but has not yet
 * received its result.
 */
export interface PendingBadge {
  /** The anchor or wrapper element that the badge will be attached to. */
  readonly element: Element;
  /** The resolved URL associated with this element. */
  readonly url: string;
  /** Timestamp (epoch ms) when the element was queued. */
  readonly queuedAt: number;
}

/**
 * Configuration for the LinkShield instance.
 */
export interface LinkShieldConfig {
  /**
   * Master switch: if false, no badges are injected.
   * Defaults to true.
   */
  enabled: boolean;

  /**
   * If true, shows tooltips on hover showing risk signals.
   * Defaults to true.
   */
  showTooltips: boolean;

  /**
   * If true, injects coloured badge dots next to links.
   * Defaults to true.
   */
  showBadges: boolean;

  /**
   * CSS class name appended to anchors that have received a
   * Safe/Low badge, enabling page authors to style safe links.
   * Defaults to 'pg-shield-safe'.
   */
  safeBadgeClass: string;

  /**
   * CSS class name appended to anchors that have received a
   * Medium badge. Defaults to 'pg-shield-warning'.
   */
  warningBadgeClass: string;

  /**
   * CSS class name appended to anchors that have received a
   * High/Critical badge. Defaults to 'pg-shield-danger'.
   */
  dangerBadgeClass: string;

  /**
   * Maximum number of badges to inject in a single batch.
   * Prevents performance issues with pages containing hundreds of links.
   * Defaults to 100.
   */
  maxBadgesPerBatch: number;

  /**
   * Whether to skip injecting badges for links that are already
   * inside a Shadow DOM root (e.g., embedded widgets).
   * Defaults to true.
   */
  skipShadowDomLinks: boolean;
}

/**
 * Default LinkShield configuration.
 */
export const DEFAULT_LINK_SHIELD_CONFIG: LinkShieldConfig = {
  enabled: true,
  showTooltips: true,
  showBadges: true,
  safeBadgeClass: 'pg-shield-safe',
  warningBadgeClass: 'pg-shield-warning',
  dangerBadgeClass: 'pg-shield-danger',
  maxBadgesPerBatch: 100,
  skipShadowDomLinks: true,
} as const;

/**
 * Returns the badge color hex for a given risk level string.
 *
 * @param riskLevel - The risk level from the scanner.
 * @returns The hex color string.
 */
export function riskLevelToColor(riskLevel: string): string {
  switch (riskLevel) {
    case 'Safe':
    case 'Low':
      return RISK_COLORS.Safe;
    case 'Medium':
      return RISK_COLORS.Medium;
    case 'High':
      return RISK_COLORS.High;
    case 'Critical':
      return RISK_COLORS.Critical;
    default:
      return RISK_COLORS.Pending;
  }
}

/**
 * Returns the CSS class suffix for a given risk level.
 *
 * @param riskLevel - The risk level from the scanner.
 * @returns The class suffix ('safe', 'warning', or 'danger').
 */
export function riskLevelToClassSuffix(riskLevel: string): string {
  switch (riskLevel) {
    case 'Safe':
    case 'Low':
      return 'safe';
    case 'Medium':
      return 'warning';
    case 'High':
    case 'Critical':
      return 'danger';
    default:
      return 'pending';
  }
}

/**
 * Returns a human-readable label for a risk level, used in tooltips.
 *
 * @param riskLevel - The risk level from the scanner.
 * @returns A short label (e.g., "Trusted", "Suspicious", "Dangerous").
 */
export function riskLevelToLabel(riskLevel: string): string {
  switch (riskLevel) {
    case 'Safe':
    case 'Low':
      return 'Trusted';
    case 'Medium':
      return 'Suspicious';
    case 'High':
      return 'Dangerous';
    case 'Critical':
      return 'Blocked';
    default:
      return 'Unknown';
  }
}
