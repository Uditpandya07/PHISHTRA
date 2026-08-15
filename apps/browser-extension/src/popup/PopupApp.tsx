import React, { useState, useEffect, useRef } from 'react';
import {
  Settings, Sun, Moon, ArrowLeft, AlertTriangle,
  CheckCircle, Lock, AlertOctagon
} from 'lucide-react';
import { getActiveTheme, setActiveTheme } from '../shared/theme-utils';
import { LicenseState } from '../shared/license-constants';
import type { LicenseValidationResult } from '../shared/license-constants';
import { activateLicense } from '../shared/license-client';
import { SCAN_MESSAGE_TYPES } from '../shared/messages';
import type { ScanUrlResponse } from '../shared/messages';
import { addUserRule, removeUserRule, getUserRuleForDomain } from '../storage/user-rules';
import { ThreatTopologyMap } from './ThreatTopologyMap';
import { SettingsApp } from '../settings/SettingsApp';

interface ThreatDetail {
  url: string;
  riskLevel: string;
  normalizedHost: string;
}

export const PopupApp: React.FC = () => {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [view, setView] = useState<'scanner' | 'settings' | 'activation' | 'regeneration'>('scanner');

  // Licensing State
  const [licenseResult, setLicenseResult] = useState<LicenseValidationResult | null>(null);
  const [canScan, setCanScan] = useState(true);
  const [licenseKey, setLicenseKey] = useState('');
  const [activationError, setActivationError] = useState<string | null>(null);

  // Tab/Scan State
  const [currentTabHost, setCurrentTabHost] = useState('Reading active tab...');
  const [currentTabUrl, setCurrentTabUrl] = useState('Local analysis only');
  const [tabThreatCount, setTabThreatCount] = useState(0);
  const [tabThreats, setTabThreats] = useState<ThreatDetail[]>([]);

  // Manual Scan Input State
  const [scanInput, setScanInput] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [scanState, setScanState] = useState<'input' | 'loading' | 'result' | 'error'>('input');
  const [scanResult, setScanResult] = useState<ScanUrlResponse | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);

  // Rule states for scanned domain
  const [isAllowed, setIsAllowed] = useState(false);
  const [isBlocked, setIsBlocked] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

  // Focus management
  const inputRef = useRef<HTMLInputElement>(null);

  // Initialize theme, license, tab info, and keydown listeners
  useEffect(() => {
    // Load theme
    getActiveTheme().then((t) => {
      setTheme(t);
      // Ensure theme is applied to body
      const body = document.body;
      if (t === 'light') {
        body.classList.add('light-theme');
      } else {
        body.classList.remove('light-theme');
      }
    });

    // Load License State (Bypassed by default per index.ts init)
    setLicenseResult({
      state: LicenseState.Licensed,
      days_remaining: 365,
      product_tier: 'pro',
      message: 'Phishtra is active.',
    });
    setCanScan(true);

    // Get current tab details
    if (typeof chrome !== 'undefined' && chrome.tabs && chrome.tabs.query) {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        const activeTab = tabs && tabs[0];
        if (activeTab && activeTab.url) {
          try {
            const parsed = new URL(activeTab.url);
            setCurrentTabHost(parsed.hostname || parsed.protocol.replace(':', ''));
            setCurrentTabUrl(parsed.protocol === 'chrome:' || parsed.protocol === 'edge:'
              ? 'Browser page - scanning unavailable'
              : 'Ready for local URL intelligence'
            );

            // Get tab threats from background
            if (activeTab.id) {
              chrome.runtime.sendMessage(
                { type: '__phishtra_get_tab_threats__', tabId: activeTab.id },
                (response) => {
                  if (response && response.threatCount > 0) {
                    setTabThreatCount(response.threatCount);
                    setTabThreats(response.threats || []);
                  }
                }
              );
            }
          } catch {
            setCurrentTabHost('Current tab protected');
            setCurrentTabUrl('Live context unavailable');
          }
        }
      });
    }

    // Keyboard backspace to go back from settings to scanner
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Backspace' && view === 'settings') {
        // Only trigger backspace navigation if not typing in inputs
        const target = e.target as HTMLElement;
        if (target.tagName !== 'INPUT' && target.tagName !== 'TEXTAREA') {
          e.preventDefault();
          setView('scanner');
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [view]);

  // Sync allow/block rule states on result changes
  useEffect(() => {
    if (scanResult?.result?.decision) {
      const decision = scanResult.result.decision;
      const domain = decision.registrable_domain || decision.normalized_host;
      if (domain) {
        getUserRuleForDomain(domain).then((rule) => {
          setIsAllowed(rule === 'allow');
          setIsBlocked(rule === 'block');
        });
      }
    }
  }, [scanResult]);

  // Handle manual scanning
  const handleScanSubmit = async (url: string) => {
    const trimmed = url.trim();
    if (!trimmed) {
      setValidationError('Please enter a URL to scan.');
      return;
    }

    // Quick validation
    const validUrlPattern = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//i;
    if (!validUrlPattern.test(trimmed)) {
      setValidationError('Please enter a full URL starting with a scheme (e.g., http:// or https://).');
      return;
    }

    try {
      new URL(trimmed);
    } catch {
      setValidationError('The entered text is not a valid URL.');
      return;
    }

    setValidationError(null);
    setScanState('loading');
    setScanError(null);

    // Perform scan via background script
    if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
      chrome.runtime.sendMessage({
        type: SCAN_MESSAGE_TYPES.SCAN_URL,
        version: '1.0',
        payload: {
          url: trimmed,
          context: 1, // BROWSER_CLICK / POPUP
          tabId: -1,
          extractedAt: new Date().toISOString()
        }
      }, (response: ScanUrlResponse) => {
        if (chrome.runtime.lastError) {
          setScanState('error');
          setScanError(chrome.runtime.lastError.message || 'Runtime communication error.');
          return;
        }

        if (response && response.success && response.result) {
          setScanResult(response);
          setScanState('result');
        } else {
          setScanState('error');
          setScanError(response?.error || 'The scan returned no result.');
        }
      });
    } else {
      // Offline mock for testing environments
      setTimeout(() => {
        setScanState('error');
        setScanError('Background runtime unavailable.');
      }, 1000);
    }
  };

  const handleToggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    setActiveTheme(next);
  };

  const handleAllowRule = async () => {
    if (!scanResult?.result?.decision) return;
    const decision = scanResult.result.decision;
    const domain = decision.registrable_domain || decision.normalized_host;
    if (!domain) return;

    try {
      if (isAllowed) {
        await removeUserRule(domain);
        setIsAllowed(false);
        setActionFeedback('Domain removed from allowlist.');
      } else {
        await addUserRule(domain, 'allow');
        setIsAllowed(true);
        setIsBlocked(false);
        setActionFeedback('Domain successfully allowlisted.');
      }
    } catch (e) {
      setActionFeedback('Action failed.');
    }
    setTimeout(() => setActionFeedback(null), 3000);
  };

  const handleBlockRule = async () => {
    if (!scanResult?.result?.decision) return;
    const decision = scanResult.result.decision;
    const domain = decision.registrable_domain || decision.normalized_host;
    if (!domain) return;

    try {
      if (isBlocked) {
        await removeUserRule(domain);
        setIsBlocked(false);
        setActionFeedback('Domain removed from blocklist.');
      } else {
        await addUserRule(domain, 'block');
        setIsBlocked(true);
        setIsAllowed(false);
        setActionFeedback('Domain successfully blocklisted.');
      }
    } catch (e) {
      setActionFeedback('Action failed.');
    }
    setTimeout(() => setActionFeedback(null), 3000);
  };

  // Inline settings license activation handler
  const handleActivateLicense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!licenseKey.trim()) return;

    try {
      const result = await activateLicense(licenseKey.trim());
      if (result.success) {
        setLicenseResult({
          state: result.state,
          days_remaining: result.days_remaining,
          product_tier: result.product_tier,
          message: result.message,
        });
        setCanScan(LicenseState.canScan(result.state));
        setView('scanner');
      } else {
        setActivationError(result.message);
      }
    } catch (err) {
      setActivationError(err instanceof Error ? err.message : 'Activation failed');
    }
  };

  return (
    <div className={`popup-root ${theme}-theme`}>
      {/* Header */}
      <header className="popup-header">
        <div className="popup-header__left">
          {view !== 'scanner' && (
            <button
              className="popup-header__back-btn"
              onClick={() => setView('scanner')}
              aria-label="Go back to scanner"
            >
              <ArrowLeft className="popup-header__icon" />
            </button>
          )}
          <img src="../assets/icons/icon-128.png" alt="Phishtra Logo" className="popup-header__logo" style={{ width: '24px', height: '24px' }} />
          <h1 className="popup-header__title">PHISHTRA</h1>
        </div>

        <div className="popup-header__right">
          {/* Theme switcher */}
          <button
            className="popup-header__theme-toggle"
            onClick={handleToggleTheme}
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
          >
            {theme === 'dark' ? <Sun className="popup-header__icon" /> : <Moon className="popup-header__icon" />}
          </button>

          {/* Active Protection State */}
          <div className="popup-header__badge-wrapper">
            <span className="popup-header__badge-dot" />
            <span className="popup-header__badge-text">Live HUD</span>
          </div>

          {/* Settings gear */}
          <button
            className={`popup-header__settings-btn ${view === 'settings' ? 'active' : ''}`}
            onClick={() => setView(view === 'settings' ? 'scanner' : 'settings')}
            aria-label="Toggle settings"
          >
            <Settings className="popup-header__icon" />
          </button>
        </div>
      </header>

      {/* Main Body views */}
      <main className="popup-body">
        {view === 'settings' ? (
          <div className="popup-settings-inline">
            <div className="popup-settings-inline__header">
              <h3>Options Panel</h3>
              <button className="popup-settings-inline__back" onClick={() => setView('scanner')}>
                <ArrowLeft size={14} /> Back
              </button>
            </div>
            <SettingsApp isInline={true} />
          </div>
        ) : !canScan ? (
          <div className="popup-locked-overlay">
            <Lock className="popup-locked-overlay__icon" size={48} />
            <h2>Scanner Locked</h2>
            <p className="popup-locked-overlay__text">
              {licenseResult?.state === LicenseState.TrialExpired
                ? 'Your trial has ended. Please activate your Phishtra license to unlock.'
                : 'License expired. Enter a new license key to restore full protection.'}
            </p>
            <button className="pg-btn-primary" onClick={() => setView('activation')}>
              Activate License
            </button>
            {(licenseResult?.state === LicenseState.TrialExpired || licenseResult?.state === LicenseState.Expired) && (
              <button className="pg-btn-secondary" onClick={() => window.open('https://phishtra.dev/pricing', '_blank')}>
                Buy License
              </button>
            )}
          </div>
        ) : view === 'activation' ? (
          <div className="popup-activation">
            <h3>Activate License</h3>
            <form onSubmit={handleActivateLicense} className="popup-activation__form">
              <input
                type="text"
                placeholder="Enter license key"
                value={licenseKey}
                onChange={(e) => setLicenseKey(e.target.value)}
                className="popup-activation__input"
                aria-label="License key input"
              />
              {activationError && <p className="popup-activation__error">{activationError}</p>}
              <div className="popup-activation__actions">
                <button type="submit" className="pg-btn-primary">Activate</button>
                <button type="button" className="pg-btn-secondary" onClick={() => setView('scanner')}>Cancel</button>
              </div>
            </form>
          </div>
        ) : (
          /* Scanner View */
          <div className="popup-scanner-view">
            {/* Live tab protection card */}
            <div className="popup-dashboard glass-panel animate-stagger-2">
              <div className="popup-dashboard__status">
                <div className="popup-dashboard__orb" />
                <div className="popup-dashboard__copy">
                  <p className="popup-dashboard__eyebrow">Realtime Interceptor</p>
                  <h2>{currentTabHost}</h2>
                </div>
                <span className="popup-dashboard__state">{currentTabUrl}</span>
              </div>
            </div>

            {/* Proactive Threat counts */}
            {tabThreatCount > 0 ? (
              <div className="threats-on-page glass-panel animate-stagger-3">
                <div className="threats-on-page__header">
                  <AlertTriangle size={18} className="text-crimson" />
                  <span className="threats-on-page__count">{tabThreatCount} proactive threat{tabThreatCount > 1 ? 's' : ''} detected</span>
                </div>
                <ul className="threats-on-page__list">
                  {tabThreats.slice(0, 3).map((t, idx) => (
                    <li key={`threat-${idx}`} className={`threats-on-page__item threats-on-page__item--${t.riskLevel.toLowerCase()}`}>
                      <span className="threats-on-page__risk-badge">{t.riskLevel}</span>
                      <span className="threats-on-page__domain">{t.normalizedHost}</span>
                    </li>
                  ))}
                </ul>
                {tabThreats.length > 3 && (
                  <button
                    className="threats-on-page__more-btn"
                    onClick={() => {
                      chrome.storage.local.set({ __phishtra_threats_detail__: tabThreats }, () => {
                        chrome.runtime.openOptionsPage();
                      });
                    }}
                  >
                    +{tabThreats.length - 3} more details
                  </button>
                )}
              </div>
            ) : (
              <div className="threats-on-page threats-on-page--safe glass-panel animate-stagger-3">
                <div className="threats-on-page__header threats-on-page__header--safe">
                  <CheckCircle size={16} className="text-emerald" />
                  <span className="threats-on-page__count">Zero threats found on active tab</span>
                </div>
              </div>
            )}

            {/* Manual Scan Input Area */}
            <div className="popup-scanner-input-container">
              {scanState === 'input' && (
                <div className="popup-scanner__input-area">
                  <div className="popup-scanner__input-wrapper">
                    <input
                      ref={inputRef}
                      type="text"
                      className={`popup-scanner__input ${validationError ? 'popup-scanner__input--error' : ''}`}
                      placeholder="Enter a URL to check..."
                      value={scanInput}
                      onChange={(e) => {
                        setScanInput(e.target.value);
                        if (validationError) setValidationError(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleScanSubmit(scanInput);
                        if (e.key === 'Escape') setScanInput('');
                      }}
                    />
                    {validationError && <p className="popup-scanner__input-error">{validationError}</p>}
                  </div>
                  <button
                    className="popup-scanner__scan-btn pg-btn-primary"
                    onClick={() => handleScanSubmit(scanInput)}
                    disabled={!scanInput.trim()}
                  >
                    Inspect
                  </button>
                </div>
              )}

              {/* Scanning status animation */}
              {scanState === 'loading' && (
                <div className="popup-scanner__loading">
                  <div className="popup-scanner__radar-container">
                    <div className="popup-scanner__radar-ring ring-1" />
                    <div className="popup-scanner__radar-ring ring-2" />
                    <div className="popup-scanner__radar-ring ring-3" />
                    <div className="popup-scanner__spinner" />
                  </div>
                  <p className="popup-scanner__loading-text">Performing local diagnostics...</p>
                </div>
              )}

              {/* Scan Error state */}
              {scanState === 'error' && (
                <div className="popup-scanner__error">
                  <AlertOctagon size={32} className="popup-scanner__error-icon" />
                  <h3>Inspection Failed</h3>
                  <p className="popup-scanner__error-message">{scanError}</p>
                  <button className="pg-btn-primary" onClick={() => handleScanSubmit(scanInput)}>
                    Try Again
                  </button>
                  <button className="popup-scanner__scan-again-btn" onClick={() => setScanState('input')}>
                    ← Try another URL
                  </button>
                </div>
              )}

              {/* Scan Results view */}
              {scanState === 'result' && scanResult?.result?.decision && (
                <div className="popup-scanner__result animate-stagger-1">
                  {/* Score gauge and badge */}
                  <div className={`popup-scanner__result-header popup-scanner__result-header--${scanResult.result.decision.risk_level.toLowerCase()}`}>
                    <span className={`popup-scanner__risk-badge popup-scanner__risk-badge--${scanResult.result.decision.risk_level.toLowerCase()}`}>
                      {scanResult.result.decision.risk_level}
                    </span>
                    <span className="popup-scanner__risk-score">
                      {Math.round(scanResult.result.decision.numeric_score * 100)}% Threat Index
                    </span>
                  </div>

                  <div className="popup-scanner__gauge-container">
                    <div
                      className={`popup-scanner__gauge-fill popup-scanner__gauge-fill--${scanResult.result.decision.risk_level.toLowerCase()}`}
                      style={{ width: `${Math.max(5, Math.round(scanResult.result.decision.numeric_score * 100))}%` }}
                    />
                  </div>

                  {/* Domain summary */}
                  <div className="popup-scanner__domain-summary">
                    <span>Host:</span>
                    <strong>{scanResult.result.decision.normalized_host}</strong>
                  </div>

                  {/* Threat Topology Map (CINEMATIC SUGGESTION 2) */}
                  <ThreatTopologyMap
                    domain={scanResult.result.decision.normalized_host}
                    score={scanResult.result.decision.numeric_score}
                    riskLevel={scanResult.result.decision.risk_level}
                    signals={scanResult.result.decision.matched_signals || []}
                  />

                  {/* Explanation description */}
                  <p className={`popup-scanner__explanation popup-scanner__explanation--${scanResult.result.decision.risk_level.toLowerCase()}`}>
                    {scanResult.result.decision.reasons?.map((r) => r.description).join('; ') ||
                      (scanResult.result.decision.risk_level === 'Safe' || scanResult.result.decision.risk_level === 'Low'
                        ? 'URL verified locally as safe. No malicious brand impersonation detected.'
                        : 'Suspicious signals matched. Caution advised before entering credentials.')}
                  </p>

                  {/* Rules Actions */}
                  <div className="popup-scanner__actions">
                    <button
                      className={`popup-scanner__action-btn ${isAllowed ? 'popup-scanner__action-btn--allow-remove' : 'popup-scanner__action-btn--allow'}`}
                      onClick={handleAllowRule}
                    >
                      {isAllowed ? 'Remove Allow' : 'Allow Domain'}
                    </button>
                    <button
                      className={`popup-scanner__action-btn ${isBlocked ? 'popup-scanner__action-btn--block-remove' : 'popup-scanner__action-btn--block'}`}
                      onClick={handleBlockRule}
                    >
                      {isBlocked ? 'Remove Block' : 'Block Domain'}
                    </button>
                  </div>

                  {actionFeedback && <p className="popup-scanner__action-feedback">{actionFeedback}</p>}

                  <button className="popup-scanner__scan-again-btn" onClick={() => { setScanState('input'); setScanInput(''); }}>
                    ← Inspect another URL
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
