/**
 * ProactiveAlert — In-page floating alert for detected phishing URLs.
 *
 * browser_content_read.md §5.5: Add Proactive Alert Popup (In-Page Floating Alert)
 *
 * When the ProactiveObserver or SocialAdaptorManager discovers a High/Critical
 * risk URL in page content, this module shows a non-intrusive floating alert
 * at the top of the page that the user can click to view details.
 *
 * S16: Enhanced with:
 * - Sticky alerts for Critical threats (never auto-dismiss)
 * - Pulsing animation for Critical threats to draw attention
 * - Prominent red ribbon-style banner that spans the full page width
 * - Click-to-open-popup integration
 *
 * Uses Shadow DOM isolation to prevent style leakage.
 *
 * # Privacy
 *
 * - Only the normalized host and risk level are displayed in the alert.
 * - The full URL is never shown in the alert body.
 * - No alert data is persisted or logged.
 */

import { domBatcher } from './dom-batcher';

// ── Types ──────────────────────────────────────────────────────────────────

export interface ProactiveAlertConfig {
  /** Whether proactive alerts are enabled. */
  enabled: boolean;
  /** Minimum risk level to trigger an alert. */
  minRiskLevel: 'Medium' | 'High' | 'Critical';
  /** Auto-dismiss timeout in ms (0 = never auto-dismiss). */
  autoDismissMs: number;
  /** Maximum number of alerts shown per page load. */
  maxAlertsPerPage: number;
  /** Whether Critical alerts should be sticky (never auto-dismiss). */
  stickyCritical: boolean;
  /** Whether to show pulsing animation for Critical alerts. */
  pulseAnimation: boolean;
}

export interface ProactiveAlertDetails {
  /** The original URL that was flagged. */
  url: string;
  /** Risk level string (e.g., "High", "Critical"). */
  riskLevel: string;
  /** Normalized host extracted from the URL. */
  normalizedHost: string;
  /** Human-readable explanation of why the URL was flagged. */
  explanation: string;
  /** Names of matched signals that contributed to the risk decision. */
  matchedSignalNames: string[];
}

// ── Default Configuration ──────────────────────────────────────────────────

const DEFAULT_ALERT_CONFIG: ProactiveAlertConfig = {
  enabled: false,
  minRiskLevel: 'Medium',
  autoDismissMs: 30000, // 30 seconds
  maxAlertsPerPage: 3,
  stickyCritical: true,   // S16: Critical alerts never auto-dismiss
  pulseAnimation: true,   // S16: Pulsing animation for Critical alerts
};


// ── Risk Level Ordering ────────────────────────────────────────────────────

const RISK_ORDER: Record<string, number> = {
  Medium: 2,
  High: 3,
  Critical: 4,
};

// ── ProactiveAlert Class ────────────────────────────────────────────────────

export class ProactiveAlert {
  private config: ProactiveAlertConfig;
  private alertCount = 0;
  private shadowRoot: ShadowRoot | null = null;
  private alertContainer: HTMLDivElement | null = null;
  private dismissTimer: ReturnType<typeof setTimeout> | null = null;
  private hostElement: HTMLDivElement | null = null;

  constructor(config?: Partial<ProactiveAlertConfig>) {
    this.config = { ...DEFAULT_ALERT_CONFIG, ...config };
  }

  /**
   * Show a proactive alert for a detected phishing URL.
   *
   * All DOM operations are scheduled via `DomBatcher.schedule()` (P4) to
   * eliminate layout thrashing when multiple alerts are triggered in quick
   * succession. The alert appears within 1-2 frames of the triggering event.
   *
   * S16: Critical alerts are sticky (never auto-dismiss) and show a pulsing
   * animation to draw the user's attention to the toolbar/ribbon area.
   *
   * Guard rails:
   * - Alert must still appear promptly (within 1-2 frames)
   * - Must handle rapid successive alerts (queue them via DomBatcher)
   *
   * @param details - Details about the detected phishing URL.
   */
  showAlert(details: ProactiveAlertDetails): void {
    if (!this.config.enabled) return;
    if (this.alertCount >= this.config.maxAlertsPerPage) return;

    // Check if the risk level meets the minimum threshold
    const minOrder = RISK_ORDER[this.config.minRiskLevel] ?? 3;
    const alertOrder = RISK_ORDER[details.riskLevel] ?? 0;
    if (alertOrder < minOrder) return;

    this.alertCount++;

    // ── P4: Schedule alert creation via DomBatcher ─────────────────────
    //
    // The alert container creation and rendering are scheduled in the next
    // rAF callback. This ensures that when multiple alerts are triggered
    // simultaneously (e.g., from a batch scan result), all DOM operations
    // are batched into a single layout recalculation.
    //
    // State (details) is captured in the closure. The alert appears within
    // 1-2 frames of the triggering event.
    domBatcher.schedule(() => {
      this.createAlertContainer(details.riskLevel);
      this.renderAlert(details);
      this.startDismissTimer(details.riskLevel);
    });
  }

  /**
   * Dismiss the current alert immediately.
   */
  dismiss(): void {
    if (this.alertContainer) {
      this.alertContainer.style.opacity = '0';
      setTimeout(() => {
        if (this.alertContainer) {
          this.alertContainer.remove();
          this.alertContainer = null;
        }
      }, 300);
    }
    if (this.dismissTimer) {
      clearTimeout(this.dismissTimer);
      this.dismissTimer = null;
    }
  }

  /**
   * Destroy the alert system and remove all DOM elements.
   */
  destroy(): void {
    this.dismiss();
    if (this.hostElement) {
      this.hostElement.remove();
      this.hostElement = null;
    }
    this.shadowRoot = null;
  }

  // ── Private Methods ──────────────────────────────────────────────────

  /**
   * Create the Shadow DOM alert container.
   *
   * S16: For Critical alerts, adds a pulsing CSS animation class to the
   * alert container to draw the user's attention to the toolbar/ribbon area.
   *
   * @param riskLevel - The risk level of the alert (used for styling).
   */
  private createAlertContainer(riskLevel: string): void {
    if (this.alertContainer) return;

    // Create the Shadow DOM host element
    this.hostElement = document.createElement('div');
    this.hostElement.id = 'phishguard-proactive-alert-host';
    document.body.prepend(this.hostElement);

    // Attach closed Shadow DOM for style isolation
    this.shadowRoot = this.hostElement.attachShadow({ mode: 'closed' });

    // Determine if this is a Critical alert for special styling
    const isCritical = riskLevel === 'Critical';

    // Inject styles
    const style = document.createElement('style');
    style.textContent = `
      :host {
        all: initial;
        display: block;
        position: fixed;
        top: 0;
        left: 0;
        right: 0;
        z-index: 2147483647;
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, sans-serif;
        pointer-events: none;
      }
      .alert {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 14px 18px;
        background: #b42318;
        color: white;
        font-size: 14px;
        line-height: 1.4;
        box-shadow: 0 3px 12px rgba(0,0,0,0.3);
        cursor: pointer;
        transition: opacity 0.3s ease, background 0.2s ease;
        pointer-events: auto;
        max-width: 100%;
        box-sizing: border-box;
        border-bottom: 2px solid rgba(255,255,255,0.2);
      }
      .alert:hover {
        background: #912018;
      }
      /* S16: Pulsing animation for Critical alerts */
      .alert.pulse {
        animation: phishguard-pulse 2s ease-in-out infinite;
      }
      @keyframes phishguard-pulse {
        0%, 100% {
          box-shadow: 0 3px 12px rgba(0,0,0,0.3);
          background: #b42318;
        }
        50% {
          box-shadow: 0 3px 20px rgba(180, 35, 24, 0.6);
          background: #d92d20;
        }
      }
      .alert-icon {
        font-size: 22px;
        margin-right: 12px;
        flex-shrink: 0;
      }
      .alert-content {
        flex: 1;
        min-width: 0;
      }
      .alert-title {
        font-weight: 600;
        margin-bottom: 2px;
        font-size: 15px;
      }
      .alert-detail {
        font-size: 12px;
        opacity: 0.9;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .alert-close {
        background: none;
        border: none;
        color: white;
        font-size: 18px;
        cursor: pointer;
        padding: 4px 8px;
        margin-left: 8px;
        opacity: 0.7;
        flex-shrink: 0;
        line-height: 1;
        border-radius: 4px;
      }
      .alert-close:hover {
        opacity: 1;
        background: rgba(255,255,255,0.15);
      }
      .alert-close:focus-visible {
        outline: 2px solid white;
        outline-offset: 2px;
      }
      .alert {
        top: 12px;
        width: min(560px, calc(100vw - 28px));
        margin: 12px auto 0;
        border: 1px solid rgba(255,255,255,0.18);
        border-bottom: 1px solid rgba(255,255,255,0.18);
        border-radius: 14px;
        background:
          linear-gradient(135deg, rgba(180, 35, 24, 0.98), rgba(127, 29, 29, 0.98)),
          #b42318;
        box-shadow: 0 18px 46px rgba(127, 29, 29, 0.32);
      }
      .alert:hover {
        background:
          linear-gradient(135deg, rgba(145, 32, 24, 0.98), rgba(127, 29, 29, 0.98)),
          #912018;
      }
      .alert-icon {
        width: 34px;
        height: 34px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        border-radius: 10px;
        background: rgba(255,255,255,0.13);
        font-size: 18px;
      }
      .alert-title {
        font-weight: 760;
        letter-spacing: 0;
      }
      .alert-detail {
        opacity: 0.82;
      }
      .alert-close {
        width: 32px;
        height: 32px;
      }
      @media (prefers-reduced-motion: reduce) {
        .alert,
        .alert.pulse {
          animation: none;
          transition-duration: 0.01ms;
        }
      }
    `;
    this.shadowRoot.appendChild(style);

    // Create the alert container
    this.alertContainer = document.createElement('div');
    this.alertContainer.className = 'alert';

    // S16: Add pulsing animation class for Critical alerts
    if (isCritical && this.config.pulseAnimation) {
      this.alertContainer.classList.add('pulse');
    }

    this.shadowRoot.appendChild(this.alertContainer);
  }

  private renderAlert(details: ProactiveAlertDetails): void {
    if (!this.alertContainer) return;

    const icon = details.riskLevel === 'Critical' ? '🚨' : '⚠️';
    const signals = details.matchedSignalNames.slice(0, 3).join(', ');

    this.alertContainer.innerHTML = `
      <span class="alert-icon">${icon}</span>
      <div class="alert-content">
        <div class="alert-title">Phishing URL Detected (${details.riskLevel})</div>
        <div class="alert-detail">${this.escapeHtml(details.normalizedHost)} — ${this.escapeHtml(signals || details.explanation)}</div>
      </div>
      <button class="alert-close" id="alert-close" aria-label="Dismiss alert">✕</button>
    `;

    // Click on alert body → open extension popup to show details
    this.alertContainer.onclick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (target.id === 'alert-close' || target.closest('#alert-close')) {
        e.stopPropagation();
        this.dismiss();
        return;
      }

      // Open extension popup to show details
      try {
        chrome.runtime.sendMessage({ type: '__phishguard_open_popup__' });
      } catch {
        // Extension context may be invalid
      }
      this.dismiss();
    };
  }

  /**
   * Start the auto-dismiss timer.
   *
   * S16: Critical alerts are sticky (never auto-dismiss) when
   * `stickyCritical` is enabled. This ensures the user cannot miss
   * the most severe threats.
   *
   * @param riskLevel - The risk level of the alert.
   */
  private startDismissTimer(riskLevel: string): void {
    if (this.dismissTimer) clearTimeout(this.dismissTimer);

    // S16: Critical alerts are sticky — never auto-dismiss
    if (riskLevel === 'Critical' && this.config.stickyCritical) {
      return; // No auto-dismiss for critical threats
    }

    if (this.config.autoDismissMs > 0) {
      this.dismissTimer = setTimeout(() => this.dismiss(), this.config.autoDismissMs);
    }
  }

  /**
   * Escape HTML special characters to prevent XSS in alert content.
   */
  private escapeHtml(text: string): string {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }
}


