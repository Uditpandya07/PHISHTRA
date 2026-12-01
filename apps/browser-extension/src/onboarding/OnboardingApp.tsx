import React, { useState } from 'react';
import { ArrowRight, Sun, Moon, CheckCircle2, KeyRound, ShieldAlert } from 'lucide-react';
import { setActiveTheme } from '../shared/theme-utils';
import { PhishtraBrandLogo, PhishtraFullBrandBanner } from '../shared/PhishtraLogo';
import { activateLicense } from '../shared/license-client';
import {
  BlueprintShieldIllustration,
  OfflineVaultIllustration,
  SignalWaveformIllustration,
  InterceptionCrosshairIllustration,
} from '../shared/BespokeIllustrations';

export const OnboardingApp: React.FC = () => {
  const [step, setStep] = useState(1);
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [userName, setUserName] = useState('');
  const [licenseKey, setLicenseKey] = useState('');
  const [isActivating, setIsActivating] = useState(false);
  const [activationError, setActivationError] = useState<string | null>(null);
  const [isActivated, setIsActivated] = useState(false);
  const [activatedTier, setActivatedTier] = useState<string>('pro');
  const [activatedDays, setActivatedDays] = useState<number>(30);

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

  const handleActivateLicense = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = userName.trim();
    const trimmedKey = licenseKey.trim();

    if (!trimmedName) {
      setActivationError('Please enter your registered Name or Email address.');
      return;
    }
    if (!trimmedKey) {
      setActivationError('Please enter your cryptographic License Key.');
      return;
    }
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(trimmedKey)) {
      setActivationError('Invalid license key format. Expected a UUID (e.g. ea397f57-220a-4ca1-978b-ef453ed61862).');
      return;
    }

    setIsActivating(true);
    setActivationError(null);
    try {
      const res = await activateLicense(trimmedKey, undefined, trimmedName);
      if (res.success) {
        setIsActivated(true);
        setActivatedTier(res.product_tier || 'pro');
        setActivatedDays(res.days_remaining ?? 7);
      } else {
        setActivationError(res.message || 'Verification failed. Name and License Key do not match our records.');
      }
    } catch (err) {
      setActivationError(err instanceof Error ? err.message : 'Unable to reach licensing server. Please verify the service is running.');
    } finally {
      setIsActivating(false);
    }
  };

  return (
    <div className={`onboarding-root ${theme}-theme`}>
      {/* Theme toggle */}
      <button 
        className="onboarding-theme-toggle" 
        onClick={handleToggleTheme}
        aria-label="Toggle theme"
      >
        {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
      </button>

      <div className="onboarding-hud">
        {/* Progress tracker with official brand sigil */}
        <div className="onboarding-progress">
          <div className="onboarding-progress__brand">
            <PhishtraBrandLogo size={24} variant="cyan" glow />
            <span className="brand-text">PHISHTRA</span>
            <span className="brand-sub">OFFLINE PROTECTION</span>
          </div>
          <div className="onboarding-progress__track">
            {[1, 2, 3, 4, 5].map((i) => (
              <span 
                key={`dot-${i}`} 
                className={`onboarding-progress__dot ${i === step ? 'active' : ''} ${i < step ? 'complete' : ''}`} 
              />
            ))}
          </div>
          <span className="onboarding-progress__text">STAGE 0{step} / 05</span>
        </div>

        {/* Step 1: Welcome Screen */}
        {step === 1 && (
          <div className="onboarding-screen">
            <div className="onboarding-screen__hero">
              <BlueprintShieldIllustration size={110} animated />
              <h2>Zero-Trust Local Anti-Phishing</h2>
              <p className="screen-sub">Phishtra evaluates target destinations locally in WebAssembly before malicious scripts can harvest your credentials.</p>
            </div>

            <div className="onboarding-features-list">
              <div className="onboarding-feature-item">
                <span className="onboarding-feature-item__num">01</span>
                <div>
                  <h4>100% Offline Heuristics</h4>
                  <p>All tokenizers, IDN homoglyph analyzers, and feature models execute entirely on-device. No browsing history ever leaves your workstation.</p>
                </div>
              </div>
              <div className="onboarding-feature-item">
                <span className="onboarding-feature-item__num">02</span>
                <div>
                  <h4>Sub-2ms Pre-emptive Interception</h4>
                  <p>Local WebAssembly engine inspects hyperlinks upon click, pre-empting fraudulent navigation before pages finish establishing TCP connections.</p>
                </div>
              </div>
              <div className="onboarding-feature-item">
                <span className="onboarding-feature-item__num">03</span>
                <div>
                  <h4>Cryptographic Dossier Breakdown</h4>
                  <p>When threats are intercepted, Phishtra provides an algorithmic risk index with plain-English indicators and cryptographic override controls.</p>
                </div>
              </div>
            </div>

            <div className="onboarding-actions">
              <button className="pg-key-btn pg-key-btn--primary" onClick={() => setStep(2)}>
                <span>Initialize Tour</span>
                <ArrowRight size={14} />
              </button>
            </div>
          </div>
        )}

        {/* Step 2: Permissions explanation */}
        {step === 2 && (
          <div className="onboarding-screen">
            <div className="onboarding-screen__hero">
              <OfflineVaultIllustration size={110} animated />
              <h2>Zero-Telemetry Sandboxing</h2>
              <p className="screen-sub">Phishtra requires zero external network permissions. Your browsing data remains completely sovereign.</p>
            </div>

            <div className="onboarding-permission-grid">
              <div className="onboarding-permission-card">
                <h4>Host Permissions</h4>
                <p>Required exclusively to intercept navigation toward deceptive URLs and inject non-blocking threat indicators into links inside DOMs.</p>
              </div>
              <div className="onboarding-permission-card">
                <h4>Local Storage</h4>
                <p>Stores custom allow/block rules, signature pack fingerprints, and cryptographic override session tokens strictly in local browser storage.</p>
              </div>
            </div>

            <div className="onboarding-actions">
              <button className="pg-key-btn pg-key-btn--secondary" onClick={() => setStep(1)}>Back</button>
              <button className="pg-key-btn pg-key-btn--primary" onClick={() => setStep(3)}>
                <span>Examine Detection HUD</span>
                <ArrowRight size={14} />
              </button>
            </div>
          </div>
        )}

        {/* Step 3: Security Tour */}
        {step === 3 && (
          <div className="onboarding-screen">
            <div className="onboarding-screen__hero">
              <SignalWaveformIllustration size={110} animated />
              <h2>Real-Time Telemetry Radar</h2>
              <p className="screen-sub">Multi-layered detection pipeline: rule engine, IDN homoglyph normalization, brand impersonation vectors, and offline ML.</p>
            </div>

            <div className="onboarding-features-list">
              <div className="onboarding-feature-item">
                <div className="onboarding-feature-item__badge-icon">SCANNER</div>
                <div>
                  <h4>Toolbar Quick HUD</h4>
                  <p>Inspect suspicious links and domains instantly from the toolbar popup HUD without triggering browser navigation.</p>
                </div>
              </div>
              <div className="onboarding-feature-item">
                <div className="onboarding-feature-item__badge-icon">RULES</div>
                <div>
                  <h4>Custom User Rule Matrix</h4>
                  <p>Define persistent domain exemptions or enforce strict enterprise blocks on high-risk top-level domains.</p>
                </div>
              </div>
              <div className="onboarding-feature-item">
                <div className="onboarding-feature-item__badge-icon">PACKS</div>
                <div>
                  <h4>Signed Offline Signature Packs</h4>
                  <p>Import cryptographically signed rulesets (.pack) to update threat feeds without cloud telemetry or external phone-home.</p>
                </div>
              </div>
            </div>

            <div className="onboarding-actions">
              <button className="pg-key-btn pg-key-btn--secondary" onClick={() => setStep(2)}>Back</button>
              <button className="pg-key-btn pg-key-btn--primary" onClick={() => setStep(4)}>
                <span>View Live Intercept Simulation</span>
                <ArrowRight size={14} />
              </button>
            </div>
          </div>
        )}

        {/* Step 4: Demo block scenario */}
        {step === 4 && (
          <div className="onboarding-screen">
            <div className="onboarding-screen__hero">
              <InterceptionCrosshairIllustration size={110} animated />
              <h2>Deceptive Link Interception</h2>
              <p className="screen-sub">When you encounter a lookalike login domain or credential-harvesting site, Phishtra halts execution immediately.</p>
            </div>

            <div className="onboarding-demo-card">
              <div className="onboarding-demo-card__browser-bar">
                <span /><span /><span />
                <span className="demo-bar-title">SECURITY INTERCEPTION TEST</span>
              </div>
              <div className="onboarding-demo-card__content">
                <div className="onboarding-demo-card__url">
                  https://secure-login.verify-identity.com/session-auth
                </div>
                <div className="onboarding-demo-card__verdict">
                  <div>
                    <strong style={{ color: '#ff5c58', fontFamily: 'var(--pg-font-display)' }}>
                      Brand Impersonation & Lookalike Domain Intercepted
                    </strong>
                    <div style={{ fontSize: '11px', color: '#c4bfb3', marginTop: '4px', fontFamily: 'var(--pg-font-mono)' }}>
                      TARGET: Financial Services &middot; ALGORITHMIC RISK INDEX: 98/100
                    </div>
                  </div>
                  <span className="demo-badge">INTERCEPTED</span>
                </div>
              </div>
            </div>

            <div className="onboarding-actions">
              <button className="pg-key-btn pg-key-btn--secondary" onClick={() => setStep(3)}>Back</button>
              <button className="pg-key-btn pg-key-btn--primary" onClick={() => setStep(5)}>
                <span>Finalize Setup</span>
                <ArrowRight size={14} />
              </button>
            </div>
          </div>
        )}

        {/* Step 5: Mandatory License Verification & Binding */}
        {step === 5 && (
          <div className="onboarding-screen">
            <div className="onboarding-screen__hero">
              <PhishtraFullBrandBanner width={260} />

              {isActivated ? (
                <>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#00e1ff', marginTop: '16px' }}>
                    <CheckCircle2 size={20} />
                    <span style={{ fontFamily: 'var(--pg-font-mono)', fontSize: '12px', fontWeight: 700, letterSpacing: '0.08em' }}>
                      LICENSE BOUND &middot; CORE WASM ENGINE ARMED
                    </span>
                  </div>
                  <h2>You're Protected Offline</h2>
                  <p className="screen-sub">
                    Verified for <strong>{userName}</strong> ({activatedTier.toUpperCase()} TIER, {activatedDays} days). Phishtra is now actively scanning web links locally in WebAssembly.
                  </p>
                  <div className="onboarding-actions" style={{ justifyContent: 'center', marginTop: '20px' }}>
                    <button className="pg-key-btn pg-key-btn--safe" style={{ width: '280px', padding: '14px 24px' }} onClick={handleFinish}>
                      <span>Begin Safe Browsing</span>
                      <ArrowRight size={16} />
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#00e1ff', marginTop: '16px' }}>
                    <KeyRound size={20} />
                    <span style={{ fontFamily: 'var(--pg-font-mono)', fontSize: '12px', fontWeight: 700, letterSpacing: '0.08em' }}>
                      STAGE 05: MANDATORY LICENSE ACTIVATION
                    </span>
                  </div>
                  <h2>Arm Your Defense Engine</h2>
                  <p className="screen-sub">
                    Phishtra remains inactive until you bind your registered Name and License Key.
                  </p>

                  <form onSubmit={handleActivateLicense} style={{ width: '100%', maxWidth: '440px', marginTop: '16px', display: 'flex', flexDirection: 'column', gap: '14px', textAlign: 'left' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '11px', color: '#8e8e93', fontFamily: 'var(--pg-font-mono)', marginBottom: '5px' }}>
                        REGISTERED NAME OR EMAIL *
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="e.g. Alex Morgan or dev@example.com"
                        value={userName}
                        onChange={(e) => setUserName(e.target.value)}
                        style={{
                          width: '100%',
                          padding: '12px 14px',
                          background: '#0d0e10',
                          border: '1px solid rgba(255,255,255,0.14)',
                          borderRadius: '10px',
                          color: '#ffffff',
                          fontFamily: 'var(--pg-font-mono)',
                          fontSize: '13px',
                          outline: 'none',
                        }}
                      />
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '11px', color: '#8e8e93', fontFamily: 'var(--pg-font-mono)', marginBottom: '5px' }}>
                        CRYPTOGRAPHIC LICENSE KEY *
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="UUID License Key (e.g. ea397f57-220a-...)"
                        value={licenseKey}
                        onChange={(e) => setLicenseKey(e.target.value)}
                        style={{
                          width: '100%',
                          padding: '12px 14px',
                          background: '#0d0e10',
                          border: '1px solid rgba(255,255,255,0.14)',
                          borderRadius: '10px',
                          color: '#ffffff',
                          fontFamily: 'var(--pg-font-mono)',
                          fontSize: '13px',
                          outline: 'none',
                        }}
                      />
                    </div>

                    {activationError && (
                      <div style={{
                        background: 'rgba(255, 77, 79, 0.12)',
                        border: '1px solid rgba(255, 77, 79, 0.35)',
                        borderRadius: '8px',
                        padding: '10px 14px',
                        color: '#ff4d4f',
                        fontSize: '12.5px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px'
                      }}>
                        <ShieldAlert size={16} style={{ flexShrink: 0 }} />
                        <span>{activationError}</span>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={isActivating}
                      className="pg-key-btn pg-key-btn--primary"
                      style={{ width: '100%', padding: '12px', marginTop: '4px' }}
                    >
                      <span>{isActivating ? 'Verifying Identity & Key...' : 'Verify & Arm Extension'}</span>
                      <ArrowRight size={16} />
                    </button>

                    <div style={{ textAlign: 'center', marginTop: '4px' }}>
                      <a
                        href="http://localhost:5173/pricing"
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ fontSize: '11.5px', color: '#00e1ff', textDecoration: 'none' }}
                      >
                        Don't have a license? Claim 7-Day Free Developer Trial &rarr;
                      </a>
                    </div>
                  </form>
                </>
              )}
            </div>

            {!isActivated && (
              <div className="onboarding-actions" style={{ justifyContent: 'flex-start', marginTop: '16px' }}>
                <button className="pg-key-btn pg-key-btn--secondary" onClick={() => setStep(4)}>Back</button>
              </div>
            )}
          </div>
        )}

      </div>
    </div>
  );
};
