import React, { useState, useEffect } from 'react';
import { ShieldAlert, KeyRound, Clock, AlertOctagon } from 'lucide-react';
import { getActiveTheme } from '../shared/theme-utils';
import { PhishtraBrandLogo, PhishtraBrandHeader } from '../shared/PhishtraLogo';

export const WarningApp: React.FC = () => {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  
  // Scanned Tab Context
  const [url, setUrl] = useState('');
  const [riskLevel, setRiskLevel] = useState('Critical');
  const [displayHost, setDisplayHost] = useState('');
  const [riskScore, setRiskScore] = useState('N/A');
  const [explanation, setExplanation] = useState('Critical security risk detected. Access has been blocked.');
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
      if (scoreEl) setRiskScore(scoreEl.textContent?.trim() || 'N/A');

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

    // Start observer
    observer.observe(appEl, { childList: true, subtree: true });

    // Initial check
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
    // Sync to hidden input
    const hiddenChk = document.getElementById('chk-understand') as HTMLInputElement | null;
    if (hiddenChk) {
      hiddenChk.checked = checked;
      // Trigger change event to notify vanilla index.ts
      hiddenChk.dispatchEvent(new Event('change', { bubbles: true }));
    }
  };

  const handleTextConfirmInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setConfirmTextInput(val);
    // Sync to hidden input
    const hiddenTxt = document.getElementById('txt-confirm') as HTMLInputElement | null;
    if (hiddenTxt) {
      hiddenTxt.value = val;
      // Trigger input event to notify vanilla index.ts
      hiddenTxt.dispatchEvent(new Event('input', { bubbles: true }));
    }
  };

  const isSevereRisk = riskLevel === 'High' || riskLevel === 'Critical';

  return (
    <div className={`warning-root ${theme}-theme`}>
      {/* Official Phishtra Top Nav Banner */}
      <div className="warning-brand-nav">
        <PhishtraBrandHeader size={32} subtitle="Zero-Trust Endpoint Interception Engine" badge="DEFENSE ACTIVE" />
      </div>

      {/* Threat Status Alert Strip */}
      <div className="warning-hud-bar">
        <span className="warning-hud-bar__ping" />
        <span className="warning-hud-bar__title">PHISHTRA INTERCEPT &nbsp;·&nbsp; DECEPTIVE DESTINATION BLOCKED</span>
      </div>

      <div className="warning-hud-card glass-panel">
        {isLoading ? (
          <div className="warning-hud-card__loading">
            <PhishtraBrandLogo size={48} variant="purple" glow />
            <div className="warning-hud-card__radar-line" />
            <p>Gathering WebAssembly threat indicators...</p>
          </div>
        ) : (
          <div className="warning-hud-content">
            
            {/* Risk Title Indicator with Official Coral Sigil */}
            <div className="warning-hud-header">
              <div className="warning-hud-header__icon-wrap">
                <PhishtraBrandLogo size={44} variant="coral" glow />
              </div>
              <div className="warning-hud-header__text">
                <span className="risk-level-badge">{riskLevel.toUpperCase()} THREAT LEVEL</span>
                <h2>Navigation Intercepted</h2>
              </div>
            </div>

            {/* Destination URL */}
            <div className="warning-destination-hud">
              <p className="label">TARGET HOSTNAME:</p>
              <h3 className="host text-coral">{displayHost}</h3>
              <p className="url">{url}</p>
            </div>

            {/* Risk score */}
            <div className="warning-hud-score">
              <span>Risk Severity Index:</span>
              <strong className="text-coral">{riskScore}</strong>
            </div>

            {/* Explanation box */}
            <div className="warning-hud-explanation">
              <p>{explanation}</p>
            </div>

            {/* Matched heuristics list */}
            {signals.length > 0 && (
              <div className="warning-hud-signals">
                <h4>Matched Indicators ({signals.length})</h4>
                <ul>
                  {signals.map((sig, idx) => (
                    <li key={`sig-${idx}`}>{sig}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Interaction States */}
            {!inTokenPhase && !isTokenExpired ? (
              <div className="warning-hud-actions">
                {/* 1. Go back button */}
                <button className="pg-btn-primary warning-hud-btn" onClick={triggerGoBack}>
                  ← Return to Safety (Recommended)
                </button>

                {/* 2. Severe overrides */}
                {isSevereRisk && (
                  <div className="warning-hud-override-form">
                    <p className="instruction">Enterprise security override &mdash; confirm deliberate intent:</p>
                    
                    <label className="override-checkbox-label">
                      <input 
                        type="checkbox" 
                        checked={isCheckboxChecked}
                        onChange={handleCheckboxChange}
                      />
                      <span>I understand this destination may harvest credentials or deploy malware.</span>
                    </label>

                    <div className="divider-or"><span>or</span></div>

                    <label className="override-text-label">
                      <span>Type "continue" to proceed:</span>
                      <input 
                        type="text" 
                        placeholder="Type 'continue'"
                        value={confirmTextInput}
                        onChange={handleTextConfirmInput}
                        className="override-text-input"
                      />
                    </label>

                    {cooldown !== null && (
                      <div className="radial-timer-glow">
                        <Clock size={16} />
                        <span>Override lock releases in {cooldown}s</span>
                      </div>
                    )}

                    <button 
                      className="pg-btn-secondary warning-hud-btn--danger"
                      disabled={continueBtnDisabled}
                      onClick={triggerContinue}
                    >
                      Bypass Security Shield &rarr;
                    </button>
                  </div>
                )}

                {/* Medium risk direct override */}
                {!isSevereRisk && (
                  <button className="pg-btn-secondary" onClick={triggerContinue}>
                    Continue Anyway &rarr;
                  </button>
                )}
              </div>
            ) : isTokenExpired ? (
              <div className="warning-hud-token-expired">
                <AlertOctagon size={42} className="text-coral" />
                <h3>Cryptographic Token Expired</h3>
                <p>The 30-second override validity window has closed. You must re-initialize the cooldown process to bypass.</p>
                <button className="pg-btn-primary" onClick={triggerRetry}>
                  Restart Cooldown Flow
                </button>
              </div>
            ) : (
              /* Token phase active */
              <div className="warning-hud-token-active">
                <KeyRound size={42} className="text-purple" />
                <h3>Confirm Decrypt Override</h3>
                <p className="token-id-text">Session Token: <code>{tokenId}</code></p>
                
                <div className="token-timer-gauge">
                  <div className="token-timer-gauge__text">
                    Override Countdown: <strong className="text-purple">{tokenTimeLeft}s</strong>
                  </div>
                </div>

                <div className="warning-hud-token-actions">
                  <button className="pg-btn-primary" onClick={triggerConfirmOverride}>
                    Confirm Override Connection
                  </button>
                  <button className="pg-btn-secondary" onClick={triggerGoBack}>
                    Return to Safety
                  </button>
                </div>
              </div>
            )}

          </div>
        )}
      </div>
    </div>
  );
};
