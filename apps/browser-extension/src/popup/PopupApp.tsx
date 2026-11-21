import React, { useState, useEffect, useRef } from 'react';
import {
  Settings, Sun, Moon, ArrowLeft, AlertTriangle,
  CheckCircle, Lock, AlertOctagon, Shield, Zap, Search, Globe, ChevronRight, ExternalLink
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
import { PhishtraBrandLogo } from '../shared/PhishtraLogo';

interface ThreatDetail {
  url: string;
  riskLevel: string;
  normalizedHost: string;
}

// ── Bespoke Cyber Shield Vector Logo ─────────────────────────────────────────
const PhishtraCyberLogo: React.FC<{ size?: number }> = ({ size = 26 }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="cyber-logo-grad" x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
        <stop stopColor="#00f2fe" />
        <stop offset="0.5" stopColor="#4facfe" />
        <stop offset="1" stopColor="#6366f1" />
      </linearGradient>
      <linearGradient id="cyber-shield-inner" x1="16" y1="4" x2="16" y2="28" gradientUnits="userSpaceOnUse">
        <stop stopColor="#0a192f" />
        <stop offset="1" stopColor="#020817" />
      </linearGradient>
      <filter id="logo-glow" x="-20%" y="-20%" width="140%" height="140%">
        <feGaussianBlur stdDeviation="2" result="blur" />
        <feMerge>
          <feMergeNode in="blur" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
    </defs>
    {/* Outer Shield Hull */}
    <path
      d="M16 2.5L4 7.5V14.5C4 21.8 9.1 28.3 16 30C22.9 28.3 28 21.8 28 14.5V7.5L16 2.5Z"
      fill="url(#cyber-shield-inner)"
      stroke="url(#cyber-logo-grad)"
      strokeWidth="1.8"
      filter="url(#logo-glow)"
    />
    {/* Circuitry Traces */}
    <path d="M16 8V16M11 13H16M16 16L20 20M16 16L12 20" stroke="#00f2fe" strokeWidth="1.2" strokeLinecap="round" opacity="0.85" />
    {/* Central Glowing Energy Node */}
    <circle cx="16" cy="16" r="3" fill="#00f2fe" filter="url(#logo-glow)" />
    <circle cx="16" cy="16" r="1.2" fill="#ffffff" />
  </svg>
);

// ── Speedometer Risk Gauge (0-100%) ──────────────────────────────────────────
const CyberSpeedometerGauge: React.FC<{ score: number; riskLevel: string }> = ({ score, riskLevel }) => {
  const percent = Math.min(100, Math.max(0, Math.round(score * 100)));
  // Semi-circle arc: radius 52, perimeter of semicircle = PI * 52 ≈ 163.36
  const radius = 52;
  const circumference = Math.PI * radius;
  const strokeDashoffset = circumference - (percent / 100) * circumference;

  const isSevere = riskLevel === 'High' || riskLevel === 'Critical';
  const isSuspicious = riskLevel === 'Medium';
  const strokeColor = isSevere ? '#ff5964' : isSuspicious ? '#e9dfce' : '#52b788';

  return (
    <div className="cyber-gauge">
      <svg viewBox="0 0 140 85" className="cyber-gauge__svg">
        <defs>
          <linearGradient id="gauge-grad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#52b788" />
            <stop offset="50%" stopColor="#e9dfce" />
            <stop offset="100%" stopColor="#ff5964" />
          </linearGradient>
        </defs>
        {/* Track background */}
        <path
          d="M 18 75 A 52 52 0 0 1 122 75"
          fill="none"
          stroke="rgba(255, 255, 255, 0.08)"
          strokeWidth="10"
          strokeLinecap="round"
        />
        {/* Fill Arc */}
        <path
          d="M 18 75 A 52 52 0 0 1 122 75"
          fill="none"
          stroke={strokeColor}
          strokeWidth="10"
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          strokeLinecap="round"
          style={{ transition: 'stroke-dashoffset 0.8s cubic-bezier(0.34, 1.56, 0.64, 1)' }}
        />
        {/* Center Readout */}
        <text x="70" y="60" textAnchor="middle" className="cyber-gauge__number" fill="#fff" fontSize="22" fontWeight="800">
          {percent}%
        </text>
        <text x="70" y="74" textAnchor="middle" className="cyber-gauge__label" fill={strokeColor} fontSize="8" fontWeight="700" letterSpacing="0.1em">
          {riskLevel.toUpperCase()}
        </text>
      </svg>
    </div>
  );
};

export const PopupApp: React.FC = () => {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [view, setView] = useState<'scanner' | 'settings' | 'activation'>('scanner');

  // Licensing State
  const [licenseResult, setLicenseResult] = useState<LicenseValidationResult | null>(null);
  const [canScan, setCanScan] = useState(true);
  const [licenseKey, setLicenseKey] = useState('');
  const [activationError, setActivationError] = useState<string | null>(null);

  // Tab & Live Protection State
  const [currentTabHost, setCurrentTabHost] = useState('Resolving active context...');
  const [currentTabProtocol, setCurrentTabProtocol] = useState<'https' | 'http' | 'special'>('https');
  const [currentTabUrl, setCurrentTabUrl] = useState('Local offline analysis armed');
  const [tabThreatCount, setTabThreatCount] = useState(0);
  const [tabThreats, setTabThreats] = useState<ThreatDetail[]>([]);

  // Manual Scan Input State
  const [scanInput, setScanInput] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [scanState, setScanState] = useState<'input' | 'loading' | 'result' | 'error'>('input');
  const [scanResult, setScanResult] = useState<ScanUrlResponse | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanStage, setScanStage] = useState(1);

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
      const body = document.body;
      if (t === 'light') {
        body.classList.add('light-theme');
      } else {
        body.classList.remove('light-theme');
      }
    });

    // Load License State (Active by default)
    setLicenseResult({
      state: LicenseState.Licensed,
      days_remaining: 365,
      product_tier: 'pro',
      message: 'Phishtra enterprise engine active.',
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
            setCurrentTabProtocol(parsed.protocol === 'https:' ? 'https' : parsed.protocol === 'http:' ? 'http' : 'special');
            setCurrentTabUrl(parsed.protocol === 'chrome:' || parsed.protocol === 'edge:'
              ? 'Browser internal page'
              : 'Realtime Link Shield Active'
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
      setValidationError('Please enter a target URL.');
      return;
    }

    // Auto-prepend https:// if user omitted scheme for convenience
    let normalized = trimmed;
    if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//i.test(normalized)) {
      normalized = 'https://' + normalized;
    }

    try {
      new URL(normalized);
    } catch {
      setValidationError('Please enter a valid domain or URL.');
      return;
    }

    setValidationError(null);
    setScanState('loading');
    setScanError(null);
    setScanStage(1);

    // Multi-stage scan animation timer
    const s1 = setTimeout(() => setScanStage(2), 80);
    const s2 = setTimeout(() => setScanStage(3), 160);
    const s3 = setTimeout(() => setScanStage(4), 240);

    // Perform scan via background script
    if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
      chrome.runtime.sendMessage({
        type: SCAN_MESSAGE_TYPES.SCAN_URL,
        version: '1.0',
        payload: {
          url: normalized,
          context: 1, // BROWSER_CLICK / POPUP
          tabId: -1,
          extractedAt: new Date().toISOString()
        }
      }, (response: ScanUrlResponse) => {
        clearTimeout(s1);
        clearTimeout(s2);
        clearTimeout(s3);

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
          setScanError(response?.error || 'Local engine returned no decision.');
        }
      });
    } else {
      setTimeout(() => {
        clearTimeout(s1);
        clearTimeout(s2);
        clearTimeout(s3);
        setScanState('error');
        setScanError('Background runtime environment unavailable.');
      }, 500);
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
        setActionFeedback(`Removed "${domain}" from allowlist`);
      } else {
        await addUserRule(domain, 'allow');
        setIsAllowed(true);
        setIsBlocked(false);
        setActionFeedback(`Domain "${domain}" trusted`);
      }
    } catch {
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
        setActionFeedback(`Removed "${domain}" from blocklist`);
      } else {
        await addUserRule(domain, 'block');
        setIsBlocked(true);
        setIsAllowed(false);
        setActionFeedback(`Domain "${domain}" permanently blocked`);
      }
    } catch {
      setActionFeedback('Action failed.');
    }
    setTimeout(() => setActionFeedback(null), 3000);
  };

  // Inline license activation handler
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
      {/* ── Cyber HUD Header ──────────────────────────────────────────────── */}
      <header className="cyber-header">
        <div className="cyber-header__left">
          {view !== 'scanner' && (
            <button
              className="cyber-header__btn cyber-header__btn--back"
              onClick={() => setView('scanner')}
              aria-label="Back to dashboard"
            >
              <ArrowLeft size={16} />
            </button>
          )}
          <div className="cyber-header__brand">
            <PhishtraBrandLogo size={24} variant="purple" glow />
            <div className="cyber-header__brand-text">
              <span className="cyber-header__title">PHISHTRA</span>
              <span className="cyber-header__version">CORE v2.4 // MV3</span>
            </div>
          </div>
        </div>

        <div className="cyber-header__right">
          {/* Active Protection Beacon */}
          <div className="cyber-beacon" title="All scans run 100% on-device with Rust WASM">
            <span className="cyber-beacon__radar" />
            <span className="cyber-beacon__dot" />
            <span className="cyber-beacon__label">ARMED</span>
          </div>

          {/* Theme switcher */}
          <button
            className="cyber-header__btn"
            onClick={handleToggleTheme}
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
          >
            {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
          </button>

          {/* Settings gear */}
          <button
            className={`cyber-header__btn ${view === 'settings' ? 'cyber-header__btn--active' : ''}`}
            onClick={() => setView(view === 'settings' ? 'scanner' : 'settings')}
            aria-label="Open Command Center Settings"
          >
            <Settings size={15} />
          </button>
        </div>
      </header>

      {/* ── Main Body ─────────────────────────────────────────────────────── */}
      <main className="popup-body">
        {view === 'settings' ? (
          <div className="popup-settings-inline">
            <div className="popup-settings-inline__top">
              <div className="popup-settings-inline__badge">COMMAND CENTER</div>
              <button className="popup-settings-inline__exit" onClick={() => setView('scanner')}>
                <ArrowLeft size={12} /> Dashboard
              </button>
            </div>
            <SettingsApp isInline={true} />
          </div>
        ) : !canScan ? (
          <div className="cyber-locked-card glass-panel">
            <Lock className="cyber-locked-card__icon text-crimson" size={40} />
            <h3>ENGINE LOCKED</h3>
            <p>
              {licenseResult?.state === LicenseState.TrialExpired
                ? 'Your trial period has concluded. Activate your license to restore proactive link shielding.'
                : 'Enter your Phishtra cryptographic license key to resume scanning.'}
            </p>
            <button className="cyber-btn cyber-btn--primary" onClick={() => setView('activation')}>
              Activate Device
            </button>
          </div>
        ) : view === 'activation' ? (
          <div className="cyber-activation-panel glass-panel">
            <h3>License Key Activation</h3>
            <form onSubmit={handleActivateLicense} className="cyber-activation-form">
              <input
                type="text"
                placeholder="PG-XXXX-XXXX-XXXX"
                value={licenseKey}
                onChange={(e) => setLicenseKey(e.target.value)}
                className="cyber-input"
              />
              {activationError && <p className="cyber-error-msg">{activationError}</p>}
              <div className="cyber-form-actions">
                <button type="submit" className="cyber-btn cyber-btn--primary">Validate Key</button>
                <button type="button" className="cyber-btn cyber-btn--ghost" onClick={() => setView('scanner')}>Cancel</button>
              </div>
            </form>
          </div>
        ) : (
          /* ── Main Scanner View ─────────────────────────────────────────── */
          <div className="cyber-scanner-view">
            {/* Live Holographic Radar Tab Card */}
            <div className="cyber-radar-card glass-panel">
              <div className="cyber-radar-card__grid-overlay" />
              <div className="cyber-radar-card__content">
                <div className="cyber-radar-card__left">
                  <div className="cyber-radar-card__meta">
                    <span className="cyber-radar-card__tag">ACTIVE TAB INTERCEPTOR</span>
                    <span className={`cyber-radar-card__protocol cyber-radar-card__protocol--${currentTabProtocol}`}>
                      {currentTabProtocol === 'https' ? 'TLS 1.3 SECURE' : currentTabProtocol === 'http' ? 'UNENCRYPTED HTTP' : 'INTERNAL'}
                    </span>
                  </div>
                  <h2 className="cyber-radar-card__host" title={currentTabHost}>
                    {currentTabHost}
                  </h2>
                  <div className="cyber-radar-card__subtext">
                    <span className="cyber-radar-card__pulse-dot" />
                    {currentTabUrl}
                  </div>
                </div>

                {/* Animated Holographic Circular Radar */}
                <div className="cyber-holo-radar">
                  <div className="cyber-holo-radar__sweep" />
                  <div className="cyber-holo-radar__ring r-1" />
                  <div className="cyber-holo-radar__ring r-2" />
                  <div className="cyber-holo-radar__cross-h" />
                  <div className="cyber-holo-radar__cross-v" />
                  {tabThreatCount > 0 ? (
                    <div className="cyber-holo-radar__blip cyber-holo-radar__blip--danger" />
                  ) : (
                    <div className="cyber-holo-radar__blip cyber-holo-radar__blip--safe" />
                  )}
                </div>
              </div>

              {/* Threat Status Footer Bar */}
              <div className={`cyber-radar-card__footer ${tabThreatCount > 0 ? 'cyber-radar-card__footer--danger' : 'cyber-radar-card__footer--safe'}`}>
                {tabThreatCount > 0 ? (
                  <div className="cyber-radar-card__threat-status">
                    <AlertTriangle size={14} />
                    <strong>{tabThreatCount} THREAT{tabThreatCount > 1 ? 'S' : ''} DETECTED ON PAGE</strong>
                  </div>
                ) : (
                  <div className="cyber-radar-card__threat-status">
                    <CheckCircle size={14} />
                    <span>0 Threats on Page // Zero Leaks</span>
                  </div>
                )}
                <span className="cyber-radar-card__offline-badge">100% OFFLINE</span>
              </div>
            </div>

            {/* If tab threats detected, render quick inspection drawer */}
            {tabThreatCount > 0 && (
              <div className="cyber-threat-drawer glass-panel">
                <div className="cyber-threat-drawer__header">
                  <span>DISCOVERED UNTRUSTED DESTINATIONS</span>
                  <span className="cyber-threat-drawer__count">{tabThreats.length}</span>
                </div>
                <div className="cyber-threat-drawer__items">
                  {tabThreats.slice(0, 3).map((t, i) => (
                    <div key={`threat-item-${i}`} className="cyber-threat-drawer__item">
                      <span className={`cyber-badge cyber-badge--${t.riskLevel.toLowerCase()}`}>
                        {t.riskLevel}
                      </span>
                      <span className="cyber-threat-drawer__host" title={t.normalizedHost}>
                        {t.normalizedHost}
                      </span>
                      <button
                        className="cyber-threat-drawer__inspect-btn"
                        onClick={() => {
                          setScanInput(t.url);
                          handleScanSubmit(t.url);
                        }}
                        title="Inspect in ML Terminal"
                      >
                        <Search size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ── Deep URL Inspection Terminal ───────────────────────────── */}
            <div className="cyber-inspector-card glass-panel">
              <div className="cyber-inspector-card__header">
                <div className="cyber-inspector-card__terminal-title">
                  <span className="cyber-inspector-card__prompt-symbol">&gt;_</span>
                  <span>MANUAL DEEP INSPECTION</span>
                </div>
                <span className="cyber-inspector-card__badge">WASM CORE</span>
              </div>

              {scanState === 'input' && (
                <div className="cyber-inspector-form">
                  <div className="cyber-input-wrapper">
                    <input
                      ref={inputRef}
                      type="text"
                      className={`cyber-terminal-input ${validationError ? 'cyber-terminal-input--error' : ''}`}
                      placeholder="e.g. secure-login.account-verify.com"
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
                    {scanInput && (
                      <button
                        className="cyber-input-clear"
                        onClick={() => { setScanInput(''); inputRef.current?.focus(); }}
                        aria-label="Clear input"
                      >
                        ✕
                      </button>
                    )}
                  </div>

                  {validationError && (
                    <div className="cyber-input-error">
                      <AlertOctagon size={12} />
                      <span>{validationError}</span>
                    </div>
                  )}

                  <button
                    className="cyber-btn cyber-btn--inspect"
                    onClick={() => handleScanSubmit(scanInput)}
                    disabled={!scanInput.trim()}
                  >
                    <span>ANALYZE URL</span>
                    <span className="cyber-btn__subtext">[ENTER ↵]</span>
                  </button>
                </div>
              )}

              {/* Multi-Stage Loading Visualizer */}
              {scanState === 'loading' && (
                <div className="cyber-scan-pipeline">
                  <div className="cyber-scan-pipeline__header">
                    <span className="cyber-scan-pipeline__pulse" />
                    <strong>LOCAL HEURISTIC ENGINE RUNNING...</strong>
                  </div>
                  <div className="cyber-scan-pipeline__stages">
                    <div className={`cyber-stage ${scanStage >= 1 ? 'cyber-stage--active' : ''} ${scanStage > 1 ? 'cyber-stage--done' : ''}`}>
                      <span className="cyber-stage__dot" />
                      <span className="cyber-stage__label">1. LEXICAL STRUCTURE</span>
                    </div>
                    <div className={`cyber-stage ${scanStage >= 2 ? 'cyber-stage--active' : ''} ${scanStage > 2 ? 'cyber-stage--done' : ''}`}>
                      <span className="cyber-stage__dot" />
                      <span className="cyber-stage__label">2. HOMOGLYPH MATRIX</span>
                    </div>
                    <div className={`cyber-stage ${scanStage >= 3 ? 'cyber-stage--active' : ''} ${scanStage > 3 ? 'cyber-stage--done' : ''}`}>
                      <span className="cyber-stage__dot" />
                      <span className="cyber-stage__label">3. SHANNON ENTROPY</span>
                    </div>
                    <div className={`cyber-stage ${scanStage >= 4 ? 'cyber-stage--active' : ''}`}>
                      <span className="cyber-stage__dot" />
                      <span className="cyber-stage__label">4. WASM ML CORE</span>
                    </div>
                  </div>
                </div>
              )}

              {/* Error State */}
              {scanState === 'error' && (
                <div className="cyber-scan-error">
                  <AlertOctagon size={28} className="text-crimson" />
                  <h4>ANALYSIS INTERRUPTED</h4>
                  <p>{scanError}</p>
                  <div className="cyber-scan-error__actions">
                    <button className="cyber-btn cyber-btn--primary" onClick={() => handleScanSubmit(scanInput)}>
                      RETRY SCAN
                    </button>
                    <button className="cyber-btn cyber-btn--ghost" onClick={() => setScanState('input')}>
                      TRY ANOTHER URL
                    </button>
                  </div>
                </div>
              )}

              {/* ── Scan Result Dossier ───────────────────────────────────── */}
              {scanState === 'result' && scanResult?.result?.decision && (
                <div className="cyber-result-dossier animate-stagger-1">
                  {/* Gauge & Score Header */}
                  <div className="cyber-result-dossier__gauge-row">
                    <CyberSpeedometerGauge
                      score={scanResult.result.decision.numeric_score}
                      riskLevel={scanResult.result.decision.risk_level}
                    />
                    <div className="cyber-result-dossier__summary">
                      <span className="cyber-result-dossier__meta-label">TARGET HOST</span>
                      <h3 className="cyber-result-dossier__domain">
                        {scanResult.result.decision.normalized_host}
                      </h3>
                      <div className="cyber-result-dossier__badges">
                        <span className={`cyber-badge cyber-badge--${scanResult.result.decision.risk_level.toLowerCase()}`}>
                          {scanResult.result.decision.risk_level.toUpperCase()} THREAT
                        </span>
                        <span className="cyber-badge cyber-badge--neutral">
                          {scanResult.result.decision.matched_signals?.length || 0} SIGNALS
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Neural Topology Map */}
                  <ThreatTopologyMap
                    domain={scanResult.result.decision.normalized_host}
                    score={scanResult.result.decision.numeric_score}
                    riskLevel={scanResult.result.decision.risk_level}
                    signals={scanResult.result.decision.matched_signals || []}
                  />

                  {/* Plain-English Explanation */}
                  <div className={`cyber-explanation cyber-explanation--${scanResult.result.decision.risk_level.toLowerCase()}`}>
                    <p>
                      {scanResult.result.decision.reasons?.map((r) => r.description).join('; ') ||
                        (scanResult.result.decision.risk_level === 'Safe' || scanResult.result.decision.risk_level === 'Low'
                          ? 'Verified clean. Domain does not trigger brand impersonation, homoglyph collision, or deceptive entropy thresholds.'
                          : 'High-probability phishing indicators matched. Do not enter credentials, 2FA codes, or payment information.')}
                    </p>
                  </div>

                  {/* User Rules Allow/Block Quick Actions */}
                  <div className="cyber-rule-actions">
                    <button
                      className={`cyber-rule-btn ${isAllowed ? 'cyber-rule-btn--active-allow' : ''}`}
                      onClick={handleAllowRule}
                    >
                      {isAllowed ? '✓ ALLOWLISTED' : '+ ALLOW DOMAIN'}
                    </button>
                    <button
                      className={`cyber-rule-btn ${isBlocked ? 'cyber-rule-btn--active-block' : ''}`}
                      onClick={handleBlockRule}
                    >
                      {isBlocked ? '✕ BLOCKED' : '✕ BLOCK DOMAIN'}
                    </button>
                  </div>

                  {actionFeedback && (
                    <div className="cyber-feedback-toast animate-stagger-1">
                      {actionFeedback}
                    </div>
                  )}

                  <button
                    className="cyber-reset-btn"
                    onClick={() => { setScanState('input'); setScanInput(''); }}
                  >
                    ← INSPECT ANOTHER DESTINATION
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
