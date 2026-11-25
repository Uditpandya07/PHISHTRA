import React, { useState } from 'react';
import { Lock, Zap, ArrowRight, ShieldCheck, UserCheck, ShieldAlert, Sun, Moon } from 'lucide-react';
import { setActiveTheme } from '../shared/theme-utils';
import { PhishtraBrandLogo, PhishtraBrandHeader } from '../shared/PhishtraLogo';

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
        {/* Progress tracker with official brand sigil */}
        <div className="onboarding-progress">
          <div className="onboarding-progress__brand">
            <PhishtraBrandLogo size={22} variant="purple" glow />
            <span style={{ color: 'var(--pg-sand-beige, #fbf7ee)', letterSpacing: '0.08em', fontWeight: 800 }}>PHISHTRA</span>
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
                <PhishtraBrandLogo size={46} variant="emerald" glow />
              </div>
              <h2>Zero-Trust Local Anti-Phishing</h2>
              <p>Phishtra evaluates target destinations locally in WebAssembly before malicious scripts can harvest your credentials.</p>
            </div>

            <div className="onboarding-features-list">
              <div className="onboarding-feature-item">
                <span className="onboarding-feature-item__num">01</span>
                <div>
                  <h4>100% Offline Scanning</h4>
                  <p>All heuristics and rule models run entirely on device. No browsing logs or private URLs leave your machine.</p>
                </div>
              </div>
              <div className="onboarding-feature-item">
                <span className="onboarding-feature-item__num">02</span>
                <div>
                  <h4>Sub-2ms Interception</h4>
                  <p>Local WebAssembly engine inspects links instantly, preempting attacks before pages finish loading.</p>
                </div>
              </div>
              <div className="onboarding-feature-item">
                <span className="onboarding-feature-item__num">03</span>
                <div>
                  <h4>Heuristic Diagnostics</h4>
                  <p>When threats are intercepted, Phishtra prints an in-depth diagnostic breakdown with verifiable risk signals.</p>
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
                <Lock size={44} className="text-purple" />
              </div>
              <h2>Permissions & Sandboxing</h2>
              <p>Phishtra only requests the minimal browser permissions necessary to protect your active sessions.</p>
            </div>

            <div className="onboarding-permission-grid">
              <div className="onboarding-permission-card">
                <h4>Host Permissions</h4>
                <p>Required to intercept malicious navigation requests and inject non-blocking threat indicators into links.</p>
              </div>
              <div className="onboarding-permission-card">
                <h4>Local Storage</h4>
                <p>Stores custom allow/block rules and cryptographic override tokens completely locally in your browser storage.</p>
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
                <Zap size={44} className="text-purple" />
              </div>
              <h2>Security HUD & Toolkit</h2>
              <p>Everything you need to monitor, inspect, and manage link safety is accessible right from your toolbar.</p>
            </div>

            <div className="onboarding-features-list">
              <div className="onboarding-feature-item">
                <div className="onboarding-feature-item__badge-icon">Inspect</div>
                <div>
                  <h4>Popup Scanner</h4>
                  <p>Test suspicious URLs instantly from the toolbar popup HUD without triggering browser navigation.</p>
                </div>
              </div>
              <div className="onboarding-feature-item">
                <div className="onboarding-feature-item__badge-icon">Policy</div>
                <div>
                  <h4>Custom User Rules</h4>
                  <p>Add persistent trusted domain exemptions or enforce strict enterprise blocks on suspicious TLDs.</p>
                </div>
              </div>
              <div className="onboarding-feature-item">
                <div className="onboarding-feature-item__badge-icon">Telemetry</div>
                <div>
                  <h4>Audit Stream</h4>
                  <p>Review threat telemetry, signed rulepacks, and diagnostic crash logs in the Command Center.</p>
                </div>
              </div>
            </div>

            <div className="onboarding-actions">
              <button className="pg-btn-secondary" onClick={() => setStep(2)}>Back</button>
              <button className="pg-btn-primary" onClick={() => setStep(4)}>
                Inspect Simulation <ArrowRight size={16} />
              </button>
            </div>
          </div>
        )}

        {/* Step 4: Demo block scenario */}
        {step === 4 && (
          <div className="onboarding-screen animate-stagger-2">
            <div className="onboarding-screen__header">
              <div className="onboarding-screen__orb-glow">
                <PhishtraBrandLogo size={46} variant="coral" glow />
              </div>
              <h2>Interception Simulation</h2>
              <p>Experience how Phishtra intercepts deceptive links in real time.</p>
            </div>

            <div className="onboarding-demo-card">
              <div className="onboarding-demo-card__browser-bar">
                <span /><span /><span />
              </div>
              <div className="onboarding-demo-card__content">
                <div className="onboarding-demo-card__url text-coral">
                  https://secure-bank-login.verify-identity.com/session
                </div>
                <div className="onboarding-demo-card__verdict">
                  <div>
                    <strong style={{ color: 'var(--pg-sand-beige, #fbf7ee)' }}>Brand Impersonation & Lookalike Domain</strong>
                    <div style={{ fontSize: '12px', color: 'var(--pg-sand-muted, #d5c7b3)', marginTop: '4px' }}>Target: Financial Services &middot; Risk: 98%</div>
                  </div>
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
                <PhishtraBrandLogo size={46} variant="emerald" glow />
              </div>
              <h2>Phishtra Shield Active</h2>
              <p>Your browser is now safeguarded with on-device heuristics and zero cloud tracking.</p>
            </div>

            <div className="onboarding-ready-box">
              <div className="onboarding-ready-item">&check; Realtime WebAssembly Heuristics Ready</div>
              <div className="onboarding-ready-item">&check; Threat Topology Analyzer Configured</div>
              <div className="onboarding-ready-item">&check; Local Offline Rules Engine Armed</div>
              <div className="onboarding-ready-item">&check; Zero Cloud Leakage: 100% On-Device</div>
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
