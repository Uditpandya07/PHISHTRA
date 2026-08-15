import React, { useState } from 'react';
import { Lock, Zap, ArrowRight, ShieldCheck, UserCheck, ShieldAlert, Sun, Moon } from 'lucide-react';
import { setActiveTheme } from '../shared/theme-utils';

export const OnboardingApp: React.FC = () => {
  const [step, setStep] = useState(1);
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  const applyThemeToBody = (t: 'dark' | 'light') => {
    const body = document.body;
    if (t === 'light') {
      body.classList.add('light-theme');
    } else {
      body.classList.remove('light-theme');
    }
  };

  const handleToggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    setActiveTheme(next);
    applyThemeToBody(next);
  };

  const handleFinish = async () => {
    try {
      await chrome.storage.local.set({ hasSeenOnboarding: true });
    } catch (err) {
      console.warn('[Phishtra] Failed to save onboarding state:', err);
    }
    
    if (typeof chrome !== 'undefined' && chrome.tabs) {
      const currentTab = await chrome.tabs.getCurrent();
      if (currentTab?.id) {
        chrome.tabs.remove(currentTab.id);
      } else {
        window.close();
      }
    } else {
      window.close();
    }
  };

  const handlePrivacyAlert = (e: React.MouseEvent) => {
    e.preventDefault();
    alert('Phishtra Privacy Policy:\n\nWe do not collect, transmit, or sell any of your browsing data. All analysis is performed entirely offline on your device.');
  };

  return (
    <div className={`onboarding-root ${theme}-theme`}>
      {/* Dynamic Theme toggle in onboarding */}
      <button 
        className="onboarding-theme-toggle" 
        onClick={handleToggleTheme}
        aria-label="Toggle theme"
      >
        {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
      </button>

      <div className="onboarding-hud glass-panel animate-stagger-1">
        {/* Progress tracker */}
        <div className="onboarding-progress">
          <div className="onboarding-progress__brand">
            <img src="../assets/icons/icon-128.png" alt="Phishtra Logo" style={{ width: '16px', height: '16px', animation: 'pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite' }} />
            <span>PHISHTRA</span>
          </div>
          <div className="onboarding-progress__track">
            {[1, 2, 3, 4, 5].map((i) => (
              <span 
                key={`dot-${i}`} 
                className={`onboarding-progress__dot ${i === step ? 'active' : ''} ${i < step ? 'complete' : ''}`} 
              />
            ))}
          </div>
          <span className="onboarding-progress__text">Step {step} of 5</span>
        </div>

        {/* Step 1: Welcome Screen */}
        {step === 1 && (
          <div className="onboarding-screen animate-stagger-2">
            <div className="onboarding-screen__header">
              <div className="onboarding-screen__orb-glow">
                <ShieldCheck size={48} className="text-cyan" />
              </div>
              <h2>Real-time Phishing Interception</h2>
              <p>Phishtra evaluates target destinations locally in WebAssembly before they can compromise your credentials.</p>
            </div>

            <div className="onboarding-features-list">
              <div className="onboarding-feature-item">
                <span className="onboarding-feature-item__num">01</span>
                <div>
                  <h4>100% Offline Scanning</h4>
                  <p>URL heuristics run locally. No browsing logs or data are uploaded for analysis.</p>
                </div>
              </div>
              <div className="onboarding-feature-item">
                <span className="onboarding-feature-item__num">02</span>
                <div>
                  <h4>Zero Interception Delay</h4>
                  <p>Local WebAssembly modules compile instantly, blocking vectors before they render.</p>
                </div>
              </div>
              <div className="onboarding-feature-item">
                <span className="onboarding-feature-item__num">03</span>
                <div>
                  <h4>Heuristic Diagnostics</h4>
                  <p>When blocked, Phishtra prints a diagnostic dashboard listing signals and scores.</p>
                </div>
              </div>
            </div>

            <div className="onboarding-actions">
              <button className="pg-btn-primary" onClick={() => setStep(2)}>
                Continue <ArrowRight size={16} />
              </button>
            </div>
          </div>
        )}

        {/* Step 2: Permissions explanation */}
        {step === 2 && (
          <div className="onboarding-screen animate-stagger-2">
            <div className="onboarding-screen__header">
              <div className="onboarding-screen__orb-glow">
                <Lock size={48} className="text-cyan" />
              </div>
              <h2>Permissions & Purpose</h2>
              <p>We restrict extension capability to absolute essentials needed to safeguard your browser session.</p>
            </div>

            <div className="onboarding-permission-grid">
              <div className="onboarding-permission-card">
                <h4>Host Permissions</h4>
                <p>Required to inspect page requests and block phishing links before browser loading completes.</p>
              </div>
              <div className="onboarding-permission-card">
                <h4>Local Storage</h4>
                <p>Saves your custom overrides, allowlists/blocklists, and threat logs safely on this machine.</p>
              </div>
            </div>

            <div className="onboarding-actions">
              <button className="pg-btn-secondary" onClick={() => setStep(1)}>Back</button>
              <button className="pg-btn-primary" onClick={() => setStep(3)}>
                Continue <ArrowRight size={16} />
              </button>
            </div>
          </div>
        )}

        {/* Step 3: Security Tour */}
        {step === 3 && (
          <div className="onboarding-screen animate-stagger-2">
            <div className="onboarding-screen__header">
              <div className="onboarding-screen__orb-glow">
                <Zap size={48} className="text-cyan" />
              </div>
              <h2>Heuristics Console</h2>
              <p>A quick tour of the controls available in your new dashboard.</p>
            </div>

            <div className="onboarding-features-list">
              <div className="onboarding-feature-item">
                <div className="onboarding-feature-item__badge-icon">Scan</div>
                <div>
                  <h4>Local Checker</h4>
                  <p>Paste domains directly into the extension popup HUD to scan without navigating.</p>
                </div>
              </div>
              <div className="onboarding-feature-item">
                <div className="onboarding-feature-item__badge-icon">Override</div>
                <div>
                  <h4>User Rules</h4>
                  <p>Add persistent allowlist overrides for false-positives, or force blocks on suspicious domains.</p>
                </div>
              </div>
              <div className="onboarding-feature-item">
                <div className="onboarding-feature-item__badge-icon">Logs</div>
                <div>
                  <h4>Audit Stream</h4>
                  <p>Inspect diagnostic logs, public rules verification, and total blocks in Settings.</p>
                </div>
              </div>
            </div>

            <div className="onboarding-actions">
              <button className="pg-btn-secondary" onClick={() => setStep(2)}>Back</button>
              <button className="pg-btn-primary" onClick={() => setStep(4)}>
                Inspect Demo <ArrowRight size={16} />
              </button>
            </div>
          </div>
        )}

        {/* Step 4: Demo block scenario */}
        {step === 4 && (
          <div className="onboarding-screen animate-stagger-2">
            <div className="onboarding-screen__header">
              <div className="onboarding-screen__orb-glow">
                <ShieldAlert size={48} className="text-crimson" />
              </div>
              <h2>Interception Simulation</h2>
              <p>How Phishtra behaves when a phishing link is triggered.</p>
            </div>

            <div className="onboarding-demo-card">
              <div className="onboarding-demo-card__browser-bar">
                <span /><span /><span />
              </div>
              <div className="onboarding-demo-card__content">
                <div className="onboarding-demo-card__url text-crimson">
                  https://secure-bank-login.verify-identity.com/session
                </div>
                <div className="onboarding-demo-card__verdict">
                  <strong>Brand Impersonation & Lexical Heuristic Triggered</strong>
                  <span className="onboarding-demo-card__tag">BLOCKED</span>
                </div>
              </div>
            </div>

            <div className="onboarding-actions">
              <button className="pg-btn-secondary" onClick={() => setStep(3)}>Back</button>
              <button className="pg-btn-primary" onClick={() => setStep(5)}>
                Continue <ArrowRight size={16} />
              </button>
            </div>
          </div>
        )}

        {/* Step 5: Protection Active */}
        {step === 5 && (
          <div className="onboarding-screen animate-stagger-2">
            <div className="onboarding-screen__header">
              <div className="onboarding-screen__orb-glow">
                <UserCheck size={48} className="text-cyan" />
              </div>
              <h2>Active & Guarded</h2>
              <p>Phishtra is successfully initialized on this browser profile.</p>
            </div>

            <div className="onboarding-ready-box">
              <div className="onboarding-ready-item">✓ Realtime Wasm interception enabled</div>
              <div className="onboarding-ready-item">✓ Threat topology mapping configured</div>
              <div className="onboarding-ready-item">✓ Local rules database active</div>
              <div className="onboarding-ready-item">✓ Privacy assurance: 100% offline</div>
            </div>

            <div className="onboarding-actions">
              <button className="pg-btn-secondary" onClick={() => setStep(4)}>Back</button>
              <button className="pg-btn-primary" onClick={handleFinish}>
                Start Safe Browsing
              </button>
            </div>

            <div className="onboarding-footer">
              By launching, you acknowledge Phishtra's{' '}
              <a href="#" onClick={handlePrivacyAlert}>privacy-first architecture</a>.
            </div>
          </div>
        )}

      </div>
    </div>
  );
};
