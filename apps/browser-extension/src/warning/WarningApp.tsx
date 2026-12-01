import React, { useState, useEffect } from 'react';
import { Clock, ShieldAlert, KeyRound, AlertTriangle } from 'lucide-react';
import { getActiveTheme } from '../shared/theme-utils';
import { PhishtraBrandHeader, PhishtraBrandLogo } from '../shared/PhishtraLogo';
import { InterceptionCrosshairIllustration } from '../shared/BespokeIllustrations';
import { DecryptedText } from '../shared/motion-bits';

export const WarningApp: React.FC = () => {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  // Scanned Tab Context
  const [url, setUrl] = useState('');
  const [riskLevel, setRiskLevel] = useState('Critical');
  const [displayHost, setDisplayHost] = useState('');
  const [riskScore, setRiskScore] = useState('90');
  const [explanation, setExplanation] = useState('Critical security risk detected. Access has been intercepted before credentials could be transmitted.');
  const [signals, setSignals] = useState<string[]>([]);

  // UI states (synced from hidden #app DOM)
  const [isLoading, setIsLoading] = useState(true);
  const [cooldown, setCooldown] = useState<number | null>(5);
  const [isCheckboxChecked, setIsCheckboxChecked] = useState(false);
  const [confirmTextInput, setConfirmTextInput] = useState('');
  const [continueBtnDisabled, setContinueBtnDisabled] = useState(true);

  // Token phase states
  const [inTokenPhase, setInTokenPhase] = useState(false);
  const [tokenTimeLeft, setTokenTimeLeft] = useState<string>('30.0');
  const [tokenId, setTokenId] = useState('');
  const [isTokenExpired, setIsTokenExpired] = useState(false);

  // Sync state from hidden DOM (#app)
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

    // Parse URL params
    const params = new URLSearchParams(window.location.search);
    setUrl(params.get('url') || '');
    setRiskLevel(params.get('risk') || 'Critical');

    const appEl = document.getElementById('app');
    if (!appEl) return;

    const observer = new MutationObserver(() => {
      // 1. Loading check
      const loadingEl = appEl.querySelector('.warning-loading');
      setIsLoading(!!loadingEl);

      // 2. Fetch basic metadata
      const hostEl = appEl.querySelector('#display-host');
      if (hostEl) setDisplayHost(hostEl.textContent || '');

      const scoreEl = appEl.querySelector('#risk-score');
      if (scoreEl) setRiskScore(scoreEl.textContent?.trim() || '90');

      const expEl = appEl.querySelector('.warning-explanation p');
      if (expEl) setExplanation(expEl.textContent || '');

      // Signals
      const sigList = appEl.querySelectorAll('.warning-signals li');
      if (sigList.length > 0) {
        const sigs: string[] = [];
        sigList.forEach((li) => {
          sigs.push(li.textContent || '');
        });
        setSignals(sigs);
      }

      // 3. Cooldown logic
      const cooldownEl = appEl.querySelector('#cooldown-count');
      if (cooldownEl) {
        const seconds = parseInt(cooldownEl.textContent || '5', 10);
        setCooldown(isNaN(seconds) ? null : seconds);
      } else {
        setCooldown(null);
      }

      // Check if continue button is enabled in the hidden DOM
      const continueBtn = appEl.querySelector('#btn-continue') as HTMLButtonElement | null;
      if (continueBtn) {
        setContinueBtnDisabled(continueBtn.disabled);
      }

      // 4. Token phase details
      const tokenPhaseEl = appEl.querySelector('.token-countdown');
      const isExpiredEl = appEl.querySelector('.token-countdown__expired');
      setInTokenPhase(!!tokenPhaseEl && !isExpiredEl);
      setIsTokenExpired(!!isExpiredEl);

      const countEl = appEl.querySelector('#token-countdown-count');
      if (countEl) setTokenTimeLeft(countEl.textContent || '30.0');

      const tokenEl = appEl.querySelector('.token-id');
      if (tokenEl) setTokenId(tokenEl.textContent || '');
    });

    observer.observe(appEl, { childList: true, subtree: true });
    setIsLoading(!!appEl.querySelector('.warning-loading'));

    return () => observer.disconnect();
  }, []);

  // Action Triggers: trigger clicks / typing into hidden elements
  const triggerGoBack = () => {
    const btn = document.getElementById('btn-go-back');
    if (btn) btn.click();
  };

  const triggerContinue = () => {
    const btn = document.getElementById('btn-continue');
    if (btn) btn.click();
  };

  const triggerConfirmOverride = () => {
    const btn = document.getElementById('btn-confirm-override');
    if (btn) btn.click();
  };

  const triggerRetry = () => {
    const btn = document.getElementById('btn-retry-override-after-error');
    if (btn) btn.click();
  };

  const handleCheckboxChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const checked = e.target.checked;
    setIsCheckboxChecked(checked);
    const hiddenChk = document.getElementById('chk-understand') as HTMLInputElement | null;
    if (hiddenChk) {
      hiddenChk.checked = checked;
      hiddenChk.dispatchEvent(new Event('change', { bubbles: true }));
    }
  };

  const handleTextConfirmInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setConfirmTextInput(val);
    const hiddenTxt = document.getElementById('txt-confirm') as HTMLInputElement | null;
    if (hiddenTxt) {
      hiddenTxt.value = val;
      hiddenTxt.dispatchEvent(new Event('input', { bubbles: true }));
    }
  };

  const isSevereRisk = riskLevel.toLowerCase() === 'high' || riskLevel.toLowerCase() === 'critical';

  return (
    <div className={`warning-root ${theme}-theme`}>
      {/* Precision Brand Header */}
      <header className="warning-brand-nav">
        <PhishtraBrandHeader size={32} subtitle="Zero-Trust Endpoint Interception Engine" badge="Active Defense" />
      </header>

      {/* Hardware Interception Status Bar */}
      <div className="warning-hud-bar">
        <span className="warning-hud-bar__ping" />
        <span className="warning-hud-bar__title">HARDWARE INTERCEPT &nbsp;·&nbsp; DECEPTIVE DESTINATION BLOCKED</span>
      </div>

      <main className="warning-hud-card">
        {isLoading ? (
          <div className="warning-hud-card__loading">
            <PhishtraBrandLogo size={56} variant="cyan" glow />
            <div className="warning-hud-card__radar-line" />
            <p>Evaluating cryptographic indicators on device...</p>
          </div>
        ) : (
          <div className="warning-hud-content">
            
            {/* Header Hero Area */}
            <div className="warning-hud-header">
              <div className="warning-hud-header__icon-wrap">
                <InterceptionCrosshairIllustration size={80} animated />
              </div>
              <div className="warning-hud-header__text">
                <div className="risk-level-badge">
                  <span className="badge-dot" />
                  <span>{riskLevel.toUpperCase()} THREAT LEVEL</span>
                </div>
                <h2>Navigation Intercepted</h2>
                <p className="warning-subheading">Phishtra halted this connection before credentials or session tokens could be exposed.</p>
              </div>
            </div>

            {/* Target Destination Dossier */}
            <div className="warning-destination-hud">
              <div className="destination-meta-row">
                <span className="label">FLAGGED DESTINATION</span>
                <span className="index-tag">RISK INDEX: <strong>{riskScore}/100</strong></span>
              </div>
              <h3 className="host">
                {displayHost ? (
                  <DecryptedText text={displayHost} speed={25} />
                ) : (
                  'Unknown Host'
                )}
              </h3>
              <p className="url">{url}</p>
            </div>

            {/* Explanation Dossier */}
            <div className="warning-hud-explanation">
              <div className="explanation-title">
                <ShieldAlert size={16} />
                <span>Interception Assessment</span>
              </div>
              <p>{explanation}</p>
            </div>

            {/* Matched Indicators Matrix */}
            {signals.length > 0 && (
              <div className="warning-hud-signals">
                <div className="signals-header">
                  <h4>Telemetry Signals ({signals.length})</h4>
                  <span className="signals-chip-count">WASM Local Match</span>
                </div>
                <ul className="signals-pill-list">
                  {signals.map((sig, idx) => (
                    <li key={`sig-${idx}`} className="signal-pill">
                      <span className="signal-dot" />
                      <span>{sig}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Interaction Hardware Keycap Actions */}
            {!inTokenPhase && !isTokenExpired ? (
              <div className="warning-hud-actions">
                {/* 1. Go back primary button */}
                <button className="pg-key-btn pg-key-btn--safe warning-hud-btn--primary" onClick={triggerGoBack}>
                  <span>← Return to Safety (Recommended)</span>
                  <span className="keycap-hint">Esc</span>
                </button>

                {/* 2. Severe risk override gating */}
                {isSevereRisk && (
                  <div className="warning-hud-override-form">
                    <p className="instruction">Enterprise security override &mdash; deliberate intent required:</p>
                    
                    <label className="override-checkbox-label">
                      <input 
                        type="checkbox" 
                        checked={isCheckboxChecked}
                        onChange={handleCheckboxChange}
                      />
                      <span>I understand this destination may harvest credentials or deploy malware.</span>
                    </label>

                    <div className="divider-or"><span>OR</span></div>

                    <label className="override-text-label">
                      <span>Type "continue" to unlock override:</span>
                      <input 
                        type="text" 
                        placeholder="continue"
                        value={confirmTextInput}
                        onChange={handleTextConfirmInput}
                        className="override-text-input"
                      />
                    </label>

                    {cooldown !== null && (
                      <div className="radial-timer-glow">
                        <Clock size={14} />
                        <span>Override interlock unlocks in {cooldown}s</span>
                      </div>
                    )}

                    <button 
                      className="pg-key-btn pg-key-btn--danger"
                      disabled={continueBtnDisabled}
                      onClick={triggerContinue}
                    >
                      Bypass Security Interlock &rarr;
                    </button>
                  </div>
                )}

                {/* Medium risk direct override */}
                {!isSevereRisk && (
                  <button className="pg-key-btn pg-key-btn--secondary" onClick={triggerContinue}>
                    Continue Anyway &rarr;
                  </button>
                )}
              </div>
            ) : isTokenExpired ? (
              <div className="warning-hud-token-expired">
                <AlertTriangle size={36} color="#e53935" />
                <h3>Cryptographic Interlock Expired</h3>
                <p>The 30-second override validity window has closed. You must re-initialize the cooldown process to bypass.</p>
                <button className="pg-key-btn pg-key-btn--primary" onClick={triggerRetry}>
                  Restart Cooldown Flow
                </button>
              </div>
            ) : (
              /* Token phase active */
              <div className="warning-hud-token-active">
                <KeyRound size={36} color="#00e1ff" />
                <h3>Confirm Decrypt Interlock</h3>
                <p className="token-id-text">Session Token: <code>{tokenId}</code></p>
                
                <div className="token-timer-gauge">
                  <div className="token-timer-gauge__text">
                    Override Countdown: <strong className="text-cyan">{tokenTimeLeft}s</strong>
                  </div>
                </div>

                <div className="warning-hud-token-actions">
                  <button className="pg-key-btn pg-key-btn--safe" onClick={triggerConfirmOverride}>
                    Confirm Override Connection
                  </button>
                  <button className="pg-key-btn pg-key-btn--secondary" onClick={triggerGoBack}>
                    Return to Safety
                  </button>
                </div>
              </div>
            )}

          </div>
        )}
      </main>
    </div>
  );
};
